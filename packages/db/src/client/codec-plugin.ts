// Codec plugin — wires CustomColumnBuilder codecs into Kysely.
//
// Two transforms in one plugin:
//
// - `transformQuery` walks the AST for INSERT and UPDATE statements
//   and applies `toDriver(value)` to every ValueNode whose surrounding
//   ColumnNode matches a column in the encoder map. Pass-through for
//   `insert ... select`, `defaultValues`, references, and other
//   non-literal value expressions.
//
// - `transformResult` walks selected rows and applies `fromDriver` per
//   matching column name. Null/undefined pass through so codecs don't
//   need a nullable branch.
//
// Both maps are keyed by COLUMN NAME (not table.column). Two tables
// declaring the same name share a codec — the row shape returned from
// joins doesn't always carry table provenance, so any table-aware
// scheme would degrade silently. Adopters using clashing column names
// across tables with different codecs should declare distinct
// `customType` instances or rename the column.

import type {
  KyselyPlugin,
  PluginTransformQueryArgs,
  PluginTransformResultArgs,
  QueryResult,
  RootOperationNode,
  UnknownRow,
} from 'kysely'
import {
  AliasNode,
  BinaryOperationNode,
  ColumnNode,
  ColumnUpdateNode,
  DeleteQueryNode,
  IdentifierNode,
  OperationNodeTransformer,
  ReferenceNode,
  InsertQueryNode,
  PrimitiveValueListNode,
  RawNode,
  SelectAllNode,
  SelectQueryNode,
  TableNode,
  UpdateQueryNode,
  ValueListNode,
  ValueNode,
  ValuesNode,
  type OperationNode,
  type ValuesItemNode,
} from 'kysely'

import { CustomColumnBuilder } from '../custom-type'
import { SQLITE_DATE_DECODERS, SQLITE_DATE_ENCODERS, fromSqliteBoolean } from './sqlite-dates'
import { sqliteDecimalDecoder } from './sqlite-decimals'
import { sqliteJsonDecoder, sqliteJsonEncoder } from './sqlite-json'
import { dateStringDecoder, nestedDateDecoder } from './nested-dates'
import type { DialectDateOptions } from '../dialect-marker'
import type { ColumnBuilder } from '../dsl/columns/types'
import { unwrapTable, type TableDecl } from '../dsl/table'

/** Map of column name → encoder/decoder. Built once at createDbClient time. */
export type CodecMap = Map<string, (value: unknown) => unknown>

type Decoder = (value: unknown) => unknown

/** A key clones of one builder read differently: it keeps the driver's value. */
const CLASH = Symbol('clash')

/** What a builder's result keys decode with, merged over the clones that share its `queryId`. */
interface QueryOutputs {
  /** Keys a selection names: their decoder, none, or {@link CLASH}. */
  keys: Map<string, Decoder | undefined | typeof CLASH>
  /** Any other key (`*` of an unknown source, raw SQL) is read by name; booleans only if false. */
  skipBooleans: boolean
}

/** The column a selection reads: a reference, or `sql.ref()`'s raw wrapper around one. */
function referencedColumn(node: OperationNode): { table?: string; column: string } | undefined {
  if (
    RawNode.is(node) &&
    node.parameters.length === 1 &&
    node.sqlFragments.every((f) => f === '')
  ) {
    node = node.parameters[0]
  }
  if (!ReferenceNode.is(node) || !ColumnNode.is(node.column)) return undefined
  return { table: node.table?.table.identifier.name, column: node.column.column.name }
}

/**
 * The relation keys a `db.query` call nests, at every depth, by the `queryId` of the query it runs.
 * Set by the relational query builder, which builds a fresh query per call, so the id is never
 * shared. Any other query — the query builder, raw SQL — has no entry and walks nothing: a column
 * named like a relation is decoded as that column.
 */
export const relationWalks = new WeakMap<object, ReadonlySet<string>>()

/** Related rows as `db.query` returns them: an array or object, or JSON text of one. */
function isRelationPayload(value: unknown): boolean {
  if (Array.isArray(value) || isPlainObject(value)) return true
  if (typeof value !== 'string') return false
  const first = value.trimStart()[0]
  return first === '[' || first === '{'
}

export class CodecPlugin implements KyselyPlugin {
  constructor(
    private encoders: CodecMap,
    private decoders: CodecMap,
    /** Names of `relations()` keys — where `db.query` nests related rows. */
    private relationKeys: ReadonlySet<string> = new Set(),
    /** Built-in encoders applied to comparisons too — see {@link ComparisonEncoder}. */
    private comparisonEncoders: CodecMap = new Map(),
    /** Decoders for nested rows only — dates the driver parses at the top level. */
    private nestedDecoders: CodecMap = new Map(),
    /** The schema's tables and their column names: the sources a column can come from. */
    private tables: ReadonlyMap<string, ReadonlySet<string>> = new Map(),
  ) {
    this.booleans = new Set(
      [...decoders].filter(([, fn]) => fn === fromSqliteBoolean).map(([n]) => n),
    )
  }

  /** Output names with a boolean decoder. */
  private readonly booleans: ReadonlySet<string>
  /** Per query: what its output names stand for (see {@link queryOutputs}). */
  private outputs = new WeakMap<object, QueryOutputs>()

  transformQuery(args: PluginTransformQueryArgs): RootOperationNode {
    let node = args.node
    if (this.decoders.size > 0) this.recordOutputs(args.queryId, this.queryOutputs(node))
    if (this.comparisonEncoders.size > 0) {
      node = new ComparisonEncoder(this.comparisonEncoders).transformNode(node)
    }
    if (this.encoders.size === 0) return node
    if (InsertQueryNode.is(node)) return this.transformInsert(node)
    if (UpdateQueryNode.is(node)) return this.transformUpdate(node)
    return node
  }

  async transformResult(args: PluginTransformResultArgs): Promise<QueryResult<UnknownRow>> {
    if (this.decoders.size === 0 && this.nestedDecoders.size === 0) return args.result
    const outputs = this.outputs.get(args.queryId)
    const walk = this.relationKeys.size > 0 ? relationWalks.get(args.queryId) : undefined
    const rows = args.result.rows.map((row) => this.decodeRow(row, false, outputs, walk))
    return { ...args.result, rows }
  }

  /**
   * Decoders are keyed by column name, so a selection is read by what it selects, in order (a
   * driver keeps the last of two same-named columns): `issued_on as day` decodes as `issued_on`,
   * `count(*) as total` not at all. A column is only taken for the schema's where it can only be
   * that: every source is a schema table, or the reference names one. `total` from a CTE, derived
   * table, UNION or raw SQL isn't the schema's `total`; unaliased, only booleans are held back.
   */
  private queryOutputs(node: RootOperationNode): QueryOutputs {
    let selections: SelectQueryNode['selections']
    let sources: OperationNode[] = []
    let unknownSources = false
    const ctes = new Set<string>()
    if (SelectQueryNode.is(node)) {
      for (const cte of node.with?.expressions ?? []) ctes.add(cte.name.table.table.identifier.name)
      sources = [...(node.from?.froms ?? []), ...(node.joins ?? []).map((j) => j.table)]
      selections = node.selections
    } else if (InsertQueryNode.is(node)) {
      sources = node.into ? [node.into] : []
      selections = node.returning?.selections
    } else if (UpdateQueryNode.is(node)) {
      sources = [...(node.table ? [node.table] : []), ...(node.from?.froms ?? [])]
      selections = node.returning?.selections
    } else if (DeleteQueryNode.is(node)) {
      sources = [...node.from.froms, ...(node.using?.tables ?? [])]
      selections = node.returning?.selections
    } else {
      // Raw SQL and anything else: nothing says where a column came from.
      unknownSources = true
    }
    // Qualifier (alias, else table name) → schema table, for the sources that are one.
    const schemaSources = new Map<string, string>()
    for (const source of sources) {
      const table = AliasNode.is(source) ? source.node : source
      if (!TableNode.is(table)) continue
      const name = table.table.identifier.name
      if (!this.tables.has(name) || ctes.has(name)) continue
      const qualifier =
        AliasNode.is(source) && IdentifierNode.is(source.alias) ? source.alias.name : name
      schemaSources.set(qualifier, name)
    }
    if (SelectQueryNode.is(node)) {
      unknownSources =
        !!node.with || !!node.setOperations?.length || schemaSources.size !== sources.length
    }
    const certain = (table?: string) =>
      !unknownSources || (table !== undefined && schemaSources.has(table))
    const byName = (column: string, sure: boolean) => {
      const decoder = this.decoders.get(column)
      return decoder === fromSqliteBoolean && !sure ? undefined : decoder
    }

    const keys: QueryOutputs['keys'] = new Map()
    for (const { selection } of selections ?? []) {
      if (AliasNode.is(selection) && IdentifierNode.is(selection.alias)) {
        const ref = referencedColumn(selection.node)
        const sure = ref !== undefined && certain(ref.table)
        keys.set(selection.alias.name, sure ? byName(ref.column, true) : undefined)
        continue
      }
      const ref = referencedColumn(selection)
      if (ref) {
        keys.set(ref.column, byName(ref.column, certain(ref.table)))
        continue
      }
      const all = SelectAllNode.is(selection)
      const star =
        ReferenceNode.is(selection) && SelectAllNode.is(selection.column)
          ? selection.table?.table.identifier.name
          : undefined
      if (!all && star === undefined) continue
      // The columns `*` / `t.*` brings, where its sources are schema tables.
      const tables = all
        ? unknownSources || schemaSources.size !== sources.length
          ? undefined
          : [...schemaSources.values()]
        : schemaSources.has(star!)
          ? [schemaSources.get(star!)!]
          : undefined
      if (!tables) {
        // ponytail: unknown columns may replace any earlier key, so those keep the driver's value.
        for (const key of keys.keys()) keys.set(key, undefined)
        continue
      }
      for (const table of tables) {
        for (const column of this.tables.get(table) ?? []) keys.set(column, byName(column, true))
      }
    }
    return { keys, skipBooleans: unknownSources && this.booleans.size > 0 }
  }

  /**
   * Clones of one builder share its `queryId`, and their results can't be told apart: keys they
   * read differently keep the driver's value; the others keep each clone's decoder.
   */
  // ponytail: sticky per builder — a clone run later is undecoded for a key that clashed. A fix
  // needs an id per execution, which Kysely doesn't give plugins.
  private recordOutputs(queryId: object, next: QueryOutputs): void {
    for (const [key, decoder] of this.outputs.get(queryId)?.keys ?? []) {
      if (!next.keys.has(key)) next.keys.set(key, decoder)
      else if (next.keys.get(key) !== decoder) next.keys.set(key, CLASH)
    }
    this.outputs.set(queryId, next)
  }

  // ---------------------------- query side ----------------------------

  private transformInsert(node: InsertQueryNode): InsertQueryNode {
    const cols = node.columns
    const values = node.values
    if (!cols || !values) return node
    // Build per-position encoder lookup once. Positions without a
    // matching encoder stay null so the inner loop can early-skip
    // without re-hashing on every row.
    const positional = this.positionalEncoders(cols)
    if (!positional) return node

    if (ValuesNode.is(values)) {
      const items = values.values.map((item) => this.encodeValuesItem(item, positional))
      // Reference equality preserved when no item changed.
      const changed = items.some((item, i) => item !== values.values[i])
      if (!changed) return node
      // ValuesItemNode is the public union ValueListNode | PrimitiveValueListNode;
      // every encodeValuesItem path either returns the original item (already a
      // ValuesItemNode) or rebuilds via the matching factory, so the cast holds.
      return InsertQueryNode.cloneWith(node, {
        values: ValuesNode.create(items as unknown as ReadonlyArray<ValuesItemNode>),
      })
    }

    // SelectQueryNode (insert from select), DefaultInsertValueNode, and
    // any future shape: pass through. We can't safely transform values
    // we didn't read literally.
    return node
  }

  private transformUpdate(node: UpdateQueryNode): UpdateQueryNode {
    const updates = node.updates
    if (!updates || updates.length === 0) return node

    let changed = false
    const next = updates.map((u) => {
      const col = u.column
      if (!ColumnNode.is(col)) return u
      const encoder = this.encoders.get(col.column.name)
      if (!encoder) return u
      const encoded = this.encodeValueNode(u.value, encoder)
      if (encoded === u.value) return u
      changed = true
      return ColumnUpdateNode.create(col, encoded)
    })
    if (!changed) return node
    // Kysely's UpdateQueryNode.cloneWithUpdates APPENDS to existing
    // updates rather than replacing them — wrong semantics for our
    // mutate-in-place flow. Spread directly. `node` is already
    // narrowed to UpdateQueryNode so the override typechecks cleanly.
    return { ...node, updates: next }
  }

  private positionalEncoders(
    cols: ReadonlyArray<ColumnNode>,
  ): Array<((v: unknown) => unknown) | null> | null {
    const out: Array<((v: unknown) => unknown) | null> = Array.from({ length: cols.length })
    let any = false
    for (let i = 0; i < cols.length; i++) {
      const enc = this.encoders.get(cols[i].column.name) ?? null
      out[i] = enc
      if (enc) any = true
    }
    return any ? out : null
  }

  private encodeValuesItem(
    item: OperationNode,
    positional: Array<((v: unknown) => unknown) | null>,
  ): OperationNode {
    if (ValueListNode.is(item)) {
      const next = item.values.map((v, i) => {
        const enc = positional[i]
        if (!enc) return v
        return this.encodeValueNode(v, enc)
      })
      const changed = next.some((v, i) => v !== item.values[i])
      return changed ? ValueListNode.create(next) : item
    }
    if (PrimitiveValueListNode.is(item)) {
      const next = item.values.map((v, i) => {
        const enc = positional[i]
        if (!enc) return v
        return this.encodePrimitive(v, enc)
      })
      const changed = next.some((v, i) => v !== item.values[i])
      return changed ? PrimitiveValueListNode.create(next) : item
    }
    return item
  }

  private encodeValueNode(node: OperationNode, encoder: (v: unknown) => unknown): OperationNode {
    if (!ValueNode.is(node)) return node
    const value = node.value
    if (value === null || value === undefined) return node
    const encoded = encoder(value)
    if (encoded === value) return node
    return ValueNode.create(encoded)
  }

  private encodePrimitive(value: unknown, encoder: (v: unknown) => unknown): unknown {
    if (value === null || value === undefined) return value
    return encoder(value)
  }

  // ---------------------------- result side ----------------------------

  private decodeRow(
    row: UnknownRow,
    nested = false,
    outputs?: QueryOutputs,
    walk?: ReadonlySet<string>,
  ): UnknownRow {
    let mutated = false
    const out: Record<string, unknown> = {}
    for (const key of Object.keys(row)) {
      const value = (row as Record<string, unknown>)[key]
      const decoder = nested
        ? (this.decoders.get(key) ?? this.nestedDecoders.get(key))
        : this.topLevelDecoder(key, outputs)
      // ponytail: one key set per query, not per depth — a nested row's own column named like a
      // relation selected elsewhere in the same query is walked too. Track per depth if that bites.
      if (walk?.has(key) && isRelationPayload(value)) {
        out[key] = this.decodeNested(value, walk)
        mutated = true
      } else if (decoder && value !== null && value !== undefined) {
        out[key] = decoder(value)
        mutated = true
      } else {
        out[key] = value
      }
    }
    return (mutated ? out : row) as UnknownRow
  }

  private topLevelDecoder(key: string, outputs?: QueryOutputs): Decoder | undefined {
    if (outputs?.keys.has(key)) {
      const decoder = outputs.keys.get(key)
      return decoder === CLASH ? undefined : decoder
    }
    const decoder = this.decoders.get(key)
    return decoder === fromSqliteBoolean && outputs?.skipBooleans ? undefined : decoder
  }

  /**
   * Rows `db.query` nested under a relation key: an array (`many`) or an
   * object (`one`) — JSON text on SQLite and MySQL, which the JSON-results
   * plugin would parse later, but the codecs have to run on the parsed rows.
   */
  private decodeNested(value: unknown, walk: ReadonlySet<string>): unknown {
    let parsed = value
    if (typeof value === 'string') {
      try {
        parsed = JSON.parse(value)
      } catch {
        return value
      }
    }
    if (Array.isArray(parsed)) {
      return parsed.map((item) =>
        isPlainObject(item) ? this.decodeRow(item as UnknownRow, true, undefined, walk) : item,
      )
    }
    // Not a relation payload — an ordinary column that happens to share a
    // relation's name. Leave its value exactly as stored.
    return isPlainObject(parsed)
      ? this.decodeRow(parsed as UnknownRow, true, undefined, walk)
      : value
  }
}

const COMPARISONS = new Set(['=', '==', '!=', '<>', '<', '<=', '>', '>=', 'in', 'not in'])

/**
 * Encodes the value side of `column <op> value` comparisons with the
 * column's encoder — so on SQLite `where('day', '=', someDate)` on a
 * `date()` column compares against `'YYYY-MM-DD'`, not a full timestamp.
 * Only the dialect's built-in encoders run here: a custom `toDriver` was
 * never applied to comparisons, and callers pass its driver form there.
 */
class ComparisonEncoder extends OperationNodeTransformer {
  constructor(private readonly encoders: CodecMap) {
    super()
  }

  protected override transformBinaryOperation(node: BinaryOperationNode): BinaryOperationNode {
    const out = super.transformBinaryOperation(node)
    const op = (out.operator as { operator?: string }).operator
    if (!op || !COMPARISONS.has(op.toLowerCase())) return out
    const left = out.leftOperand
    const column =
      ReferenceNode.is(left) && ColumnNode.is(left.column) ? left.column.column.name : undefined
    const encoder = column ? this.encoders.get(column) : undefined
    if (!encoder) return out
    const right = encodeOperand(out.rightOperand, encoder)
    return right === out.rightOperand ? out : BinaryOperationNode.create(left, out.operator, right)
  }
}

function encodeOperand(node: OperationNode, encoder: (v: unknown) => unknown): OperationNode {
  const encode = (v: unknown) => (v === null || v === undefined ? v : encoder(v))
  if (ValueNode.is(node)) {
    const value = encode(node.value)
    return value === node.value ? node : ValueNode.create(value)
  }
  if (PrimitiveValueListNode.is(node)) return PrimitiveValueListNode.create(node.values.map(encode))
  if (ValueListNode.is(node)) {
    return ValueListNode.create(node.values.map((v) => encodeOperand(v, encoder)))
  }
  return node
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return (
    typeof value === 'object' && value !== null && Object.getPrototypeOf(value) === Object.prototype
  )
}

/** Every table in a schema record, with its column names. */
export function collectTableNames(schema: unknown): Map<string, Set<string>> {
  const tables = new Map<string, Set<string>>()
  if (!schema || typeof schema !== 'object') return tables
  for (const exported of Object.values(schema as Record<string, unknown>)) {
    const value = unwrapTable(exported)
    if (value && isTableDecl(value)) tables.set(value.__name, new Set(Object.keys(value.__columns)))
  }
  return tables
}

/** Every relation name declared with `relations()` in a schema record. */
export function collectRelationKeys(schema: unknown): Set<string> {
  const keys = new Set<string>()
  if (!schema || typeof schema !== 'object') return keys
  for (const exported of Object.values(schema as Record<string, unknown>)) {
    const decl = exported as { __isRelations?: boolean; __relations?: Record<string, unknown> }
    if (decl?.__isRelations === true && decl.__relations) {
      for (const name of Object.keys(decl.__relations)) keys.add(name)
    }
  }
  return keys
}

/**
 * Walk a schema record and collect decoders from every column whose
 * builder is a `CustomColumnBuilder` with a `fromDriver` codec set.
 */
export function buildDecoderMap(
  schema: unknown,
  dialect?: string,
  dates?: DialectDateOptions,
): CodecMap {
  const map = collectCodecs(
    schema,
    'fromDriver',
    dialect === 'sqlite'
      ? (type) =>
          SQLITE_DATE_DECODERS[type] ??
          sqliteDecimalDecoder(type) ??
          sqliteJsonDecoder(type) ??
          (type === 'boolean' ? fromSqliteBoolean : undefined)
      : dialect === 'mysql'
        ? // boolean() is TINYINT(1): mysql2 reads it, and JSON_OBJECT nests it, as 1 / 0.
          (type) => (type === 'boolean' ? fromSqliteBoolean : undefined)
        : undefined,
    false,
    // The zone the driver read a date in: mysql2's `timezone`, else local midnight.
    dateStringDecoder(dialect === 'mysql' ? (dates?.timezone ?? 'local') : 'local'),
  )
  if (dialect === 'mysql' && map.size > 0) dropSharedBooleanNames(schema, map)
  return map
}

/**
 * Decoders are keyed by column name, so a boolean decoder would also turn another table's
 * same-named number into true / false, or stand in for a relation of that name. On MySQL
 * such a name keeps its stored value (1 / 0), as before booleans were decoded there.
 */
function dropSharedBooleanNames(schema: unknown, map: CodecMap): void {
  const shared = collectRelationKeys(schema)
  for (const exported of Object.values(schema as Record<string, unknown>)) {
    const value = unwrapTable(exported)
    if (!value || !isTableDecl(value)) continue
    for (const [name, col] of Object.entries(value.__columns)) {
      if (col.toJSON(name).type !== 'boolean') shared.add(name)
    }
  }
  for (const name of shared) if (map.get(name) === fromSqliteBoolean) map.delete(name)
}

/**
 * Walk a schema record and collect encoders from every column whose
 * builder is a `CustomColumnBuilder` with a `toDriver` codec set.
 */
export function buildEncoderMap(schema: unknown, dialect?: string): CodecMap {
  return collectCodecs(
    schema,
    'toDriver',
    dialect === 'sqlite'
      ? (type) => SQLITE_DATE_ENCODERS[type] ?? sqliteJsonEncoder(type)
      : undefined,
  )
}

/** Decoders for nested rows: dates the dialect's driver parses only at the top level. */
export function buildNestedDecoderMap(
  schema: unknown,
  dialect?: string,
  dates?: DialectDateOptions,
): CodecMap {
  // Always walked: a column's `mode` applies to nested rows on every dialect.
  return collectCodecs(schema, 'fromDriver', nestedDateDecoder(dialect, dates), true)
}

/** Encoders for comparisons: the dialect's built-ins only, never a custom `toDriver`. */
export function buildComparisonEncoderMap(schema: unknown, dialect?: string): CodecMap {
  if (dialect !== 'sqlite') return new Map()
  return collectCodecs(schema, 'toDriver', (type) => SQLITE_DATE_ENCODERS[type], true)
}

/** Reads a bigint / numeric column as its `mode` asks, whatever the driver returned. */
const MODE_DECODERS: Record<string, ((value: unknown) => unknown) | undefined> = {
  bigint: (v) => (v == null || typeof v === 'bigint' ? v : BigInt(v as string | number)),
  number: (v) => (v == null ? v : Number(v)),
  string: (v) => (v == null ? v : String(v)),
}

function modeDecoder(
  col: ColumnBuilder,
  name: string,
  dateString: (value: unknown) => unknown,
): ((value: unknown) => unknown) | undefined {
  const mode = col.__state().mode
  if (!mode) return undefined
  return mode === 'string' && col.toJSON(name).type === 'date' ? dateString : MODE_DECODERS[mode]
}

function collectCodecs(
  schema: unknown,
  key: 'toDriver' | 'fromDriver',
  /** The codec for a built-in column type this dialect's driver doesn't convert, by column type. */
  builtins?: (type: string) => ((value: unknown) => unknown) | undefined,
  builtinsOnly = false,
  /** `date({ mode: 'string' })`'s decoder; local midnight unless the dialect says otherwise. */
  dateString: (value: unknown) => unknown = dateStringDecoder('local'),
): CodecMap {
  const out: CodecMap = new Map()
  if (!schema || typeof schema !== 'object') return out

  // Track which table first claimed each column name so a collision can
  // name both sides. Codecs are keyed by column name (see the file
  // header for why a table-aware scheme can't work on the decode path);
  // a same-named column with a DIFFERENT codec in another table would
  // otherwise silently corrupt one of them. First-write-wins +
  // a loud warning makes the clash debuggable instead of invisible.
  const owner = new Map<string, string>()

  for (const exported of Object.values(schema as Record<string, unknown>)) {
    const value = unwrapTable(exported)
    if (!value || !isTableDecl(value)) continue
    const tableName = value.__name
    for (const [colName, col] of Object.entries(value.__columns)) {
      const fn =
        col instanceof CustomColumnBuilder
          ? builtinsOnly
            ? undefined
            : (col[key] as ((v: unknown) => unknown) | undefined)
          : ((key === 'fromDriver' ? modeDecoder(col, colName, dateString) : undefined) ??
            builtins?.(col.toJSON(colName).type))
      if (!fn) continue

      const existing = out.get(colName)
      if (existing === undefined) {
        out.set(colName, fn)
        owner.set(colName, tableName)
      } else if (existing !== fn) {
        // Same codec instance shared across tables (existing === fn) is
        // the common, safe case and stays quiet. Only a genuinely
        // different codec function triggers the warning.
        console.warn(
          `[kickjs-db] customType codec conflict: column '${colName}' maps to different ` +
            `${key} codecs in tables '${owner.get(colName)}' and '${tableName}'. Codecs are ` +
            `keyed by column name, so the first ('${owner.get(colName)}') wins and the other ` +
            `is ignored — rename the column or share a single customType instance.`,
        )
      }
    }
  }
  return out
}

function isTableDecl(value: unknown): value is TableDecl<string, Record<string, ColumnBuilder>> {
  return (
    typeof value === 'object' &&
    value !== null &&
    (value as { __isTable?: boolean }).__isTable === true
  )
}
