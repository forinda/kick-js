import type { Change, ChangeSet } from '../diff/types'
import type {
  ColumnSnapshot,
  ForeignKeySnapshot,
  IndexSnapshot,
  SchemaSnapshot,
  TableSnapshot,
} from '../snapshot/types'
import { quoteIdent, quoteLiteral, allowsExpressionDefault, isFunctionCall } from './identifiers'
import { primaryKeyOf } from '../snapshot/name'

/**
 * Raised when a change set needs a SQLite table rebuild but the emitter
 * wasn't given the resolved snapshots to build it from (it only has the
 * per-change diff). `generate()` always passes the snapshots, so this only
 * surfaces if `emitSqlite` is called bare with a rebuild-requiring change.
 */
export class SqliteRebuildRequiredError extends Error {
  constructor(detail: string) {
    super(
      `kickjs-db: this SQLite change needs a table rebuild and no resolved ` +
        `schema snapshot was supplied to build it — ${detail}. This is an ` +
        `internal error; report it (generate() passes the snapshots).`,
    )
    this.name = 'SqliteRebuildRequiredError'
  }
}

/**
 * Resolved before/after schema snapshots, threaded in by `generate()` so
 * the emitter can build the 12-step table-rebuild for changes SQLite's
 * `ALTER TABLE` can't express (column type/null/default changes, FK
 * add/drop on an existing table). `to` is the schema *after* the changes
 * apply; `from` is before — their column intersection drives the
 * `INSERT ... SELECT` data copy.
 */
export interface SqliteEmitContext {
  from?: SchemaSnapshot
  to?: SchemaSnapshot
}

/**
 * Emit SQLite DDL for a change set.
 *
 * Most operations map to a direct statement (CREATE/DROP/RENAME TABLE,
 * ADD/DROP/RENAME COLUMN, CREATE/DROP INDEX). The ones SQLite can't `ALTER`
 * directly — `alterColumn`, and foreign-key add/drop on an existing table —
 * are handled by a **table rebuild**: create a new table with the desired
 * shape, copy rows, drop the old, rename, recreate indexes. Foreign keys
 * are folded into `CREATE TABLE` (SQLite has no `ADD CONSTRAINT`).
 */
export function emitSqlite(changes: ChangeSet, ctx: SqliteEmitContext = {}): string {
  const createdTables = new Set<string>()
  for (const c of changes) if (c.kind === 'createTable') createdTables.add(c.table.name)
  // A table this set drops is never rebuilt either. A down migration keeps the
  // key drops of tables in a reference cycle; SQLite can't drop a key, so the
  // DROP TABLEs run with foreign-key checks deferred to commit (below).
  const droppedTables = new Set<string>()
  for (const c of changes) if (c.kind === 'dropTable') droppedTables.add(c.table.name)

  // Tables that need a rebuild (an ALTER SQLite can't express). A table
  // created in this same change set is never rebuilt — its FKs inline into
  // CREATE TABLE directly.
  // A table renamed in this change set is rebuilt under its new name: the
  // RENAME TO runs first, with the other direct statements.
  const renamedTo = new Map<string, string>()
  for (const c of changes) if (c.kind === 'renameTable') renamedTo.set(c.from, c.to)
  const current = (t: string) => renamedTo.get(t) ?? t

  const rebuildTables = new Set<string>()
  for (const c of changes) {
    const t = perTableName(c)
    if (!t || createdTables.has(t) || droppedTables.has(t)) continue
    if (
      // SQLite can't ADD COLUMN a stored generated column.
      (c.kind === 'addColumn' && c.column.generated?.stored) ||
      c.kind === 'alterColumn' ||
      c.kind === 'dropForeignKey' ||
      c.kind === 'addForeignKey' ||
      c.kind === 'alterPrimaryKey' ||
      c.kind === 'addCheck' ||
      c.kind === 'dropCheck'
    ) {
      rebuildTables.add(current(t))
    }
  }

  const out: string[] = []
  // Dropping populated tables that reference each other fails one at a time
  // with foreign_keys on. Deferred, the check runs at commit, when both are
  // gone. Needs the migration's transaction (the default).
  if (changes.some((c) => c.kind === 'dropForeignKey' && droppedTables.has(c.table))) {
    out.push('PRAGMA defer_foreign_keys = ON;')
  }

  // 1. Emit every change that isn't subsumed by a rebuild. Views are created
  //    last, after the rebuilds of the tables they select from.
  for (const c of changes) {
    if (c.kind === 'createView') continue
    const t = perTableName(c)
    if (t && rebuildTables.has(current(t))) continue // folded into the rebuild below
    const sql = emitChange(c)
    if (sql) out.push(sql)
  }

  // 2. Emit one rebuild per affected table, from the resolved `to` snapshot.
  for (const table of rebuildTables) {
    out.push(emitRebuild(table, ctx, changes))
  }

  // 3. Views.
  for (const c of changes) if (c.kind === 'createView') out.push(emitChange(c))

  return out.join('\n')
}

/** The table a per-table change targets, or null for table-level changes. */
function perTableName(change: Change): string | null {
  switch (change.kind) {
    case 'addColumn':
    case 'dropColumn':
    case 'renameColumn':
    case 'alterColumn':
    case 'addIndex':
    case 'dropIndex':
    case 'addForeignKey':
    case 'dropForeignKey':
    case 'alterPrimaryKey':
    case 'addCheck':
    case 'dropCheck':
      return change.table
    default:
      return null
  }
}

function emitChange(change: Change): string {
  switch (change.kind) {
    case 'createSchema':
      // Unreachable through `generate()` — extractSnapshot rejects a declared
      // schema on non-PG dialects first. SQLite has no CREATE SCHEMA at all;
      // the nearest thing is an ATTACH alias, a connection-time concern.
      throw new Error(
        `kickjs-db: pgSchema() is PostgreSQL-only — cannot emit schema ` +
          `"${change.schema}" for SQLite, which has no schemas (only ATTACH).`,
      )
    case 'createTable':
      return emitCreateTable(change.table.name, change.table)
    case 'dropTable':
      return `DROP TABLE ${quoteIdent(change.table.name)};`
    case 'renameTable':
      return `ALTER TABLE ${quoteIdent(change.from)} RENAME TO ${quoteIdent(change.to)};`
    case 'addColumn':
      return `ALTER TABLE ${quoteIdent(change.table)} ADD COLUMN ${emitColumnDecl(change.column)};`
    case 'dropColumn':
      return `ALTER TABLE ${quoteIdent(change.table)} DROP COLUMN ${quoteIdent(change.column.name)};`
    case 'renameColumn':
      return `ALTER TABLE ${quoteIdent(change.table)} RENAME COLUMN ${quoteIdent(change.from)} TO ${quoteIdent(change.to)};`
    case 'addIndex':
      return emitAddIndex(change.table, change.index)
    case 'dropIndex':
      return `DROP INDEX ${quoteIdent(change.index.name)};`
    case 'addForeignKey':
    case 'dropForeignKey':
    case 'alterColumn':
    case 'alterPrimaryKey':
    case 'addCheck':
    case 'dropCheck':
      // Key, CHECK, FK and column changes never emit a standalone statement:
      // new-table FKs inline into CREATE TABLE, existing-table FK + column
      // changes are subsumed by the table rebuild.
      return ''
    case 'setTableComment':
    case 'setColumnComment':
      // SQLite stores no comments.
      return ''
    case 'createView':
      return `CREATE VIEW ${quoteIdent(change.view.name)} AS\n${change.view.definition};`
    case 'dropView':
      return `DROP VIEW ${quoteIdent(change.view.name)};`
    case 'createRole':
    case 'alterRole':
    case 'setRowLevelSecurity':
    case 'createPolicy':
    case 'dropPolicy':
      throw new Error('kickjs-db: row-level security and roles are Postgres-only')
    case 'createEnum':
    case 'dropEnum':
    case 'addEnumValue':
    case 'removeEnumValue':
      throw new Error(
        `kickjs-db: enum changes are PostgreSQL-only and can't be emitted for SQLite. ` +
          `Model the constrained set with a CHECK constraint or a lookup table instead.`,
      )
  }
}

/**
 * The SQLite-recommended safe table mutation: create the new table, copy
 * the rows that survive (column intersection of old + new), drop the old,
 * rename, and recreate indexes.
 *
 * Works for tables without inbound foreign-key references (the common
 * case for a column type/default change). Tables referenced by other
 * tables' FKs would need `PRAGMA foreign_keys=OFF` outside the migration
 * transaction — out of scope here.
 */
function emitRebuild(table: string, ctx: SqliteEmitContext, changes: ChangeSet): string {
  const next = ctx.to?.tables[table]
  if (!next) {
    throw new SqliteRebuildRequiredError(`no resolved snapshot for table '${table}'`)
  }
  // A renamed table is found under its old name in `from`. Its RENAME TO has
  // already run; a column rename is folded in here, so the copy reads the
  // old column into the new one.
  const renamedFrom = changes.find((c) => c.kind === 'renameTable' && c.to === table)
  const prev =
    ctx.from?.tables[table] ??
    (renamedFrom?.kind === 'renameTable' ? ctx.from?.tables[renamedFrom.from] : undefined)
  const oldName = new Map<string, string>()
  for (const c of changes) {
    if (c.kind !== 'renameColumn') continue
    const owner =
      c.table === table ||
      changes.some((r) => r.kind === 'renameTable' && r.from === c.table && r.to === table)
    if (owner) oldName.set(c.to, c.from)
  }

  // Copy columns present in BOTH old and new (added columns get their
  // default; dropped columns are simply not selected).
  const newCols = Object.keys(next.columns)
  const source = (c: string) => oldName.get(c) ?? c
  // A generated column can't be written; the new table computes it.
  const common = (prev ? newCols.filter((c) => source(c) in prev.columns) : newCols).filter(
    (c) => !next.columns[c].generated,
  )
  const colList = common.map(quoteIdent).join(', ')
  const selectList = common.map((c) => quoteIdent(source(c))).join(', ')

  const tmp = `_kick_new_${table}`
  const lines: string[] = [
    emitCreateTable(tmp, next),
    common.length > 0
      ? `INSERT INTO ${quoteIdent(tmp)} (${colList})\n  SELECT ${selectList} FROM ${quoteIdent(table)};`
      : `-- (no columns survive the rebuild; nothing to copy)`,
    `DROP TABLE ${quoteIdent(table)};`,
    `ALTER TABLE ${quoteIdent(tmp)} RENAME TO ${quoteIdent(table)};`,
  ]
  for (const idx of next.indexes) lines.push(emitAddIndex(table, idx))
  return lines.join('\n')
}

function emitCreateTable(name: string, t: TableSnapshot): string {
  const columns = Object.values(t.columns)
  const pkCols = primaryKeyOf(t).columns.map((k) => t.columns[k]!)

  // A single integer PK becomes the rowid alias only when declared inline
  // as `INTEGER PRIMARY KEY`; composite/non-integer PKs use a table clause.
  const inlinePk =
    pkCols.length === 1 && sqliteType(pkCols[0].type) === 'INTEGER' ? pkCols[0] : null

  const lines = columns.map((c) => emitColumnDecl(c, c === inlinePk))
  if (!inlinePk && pkCols.length > 0) {
    lines.push(`PRIMARY KEY (${pkCols.map((c) => quoteIdent(c.name)).join(', ')})`)
  }
  for (const fk of t.foreignKeys) lines.push(emitInlineFk(fk))
  for (const c of t.checks) lines.push(`CONSTRAINT ${quoteIdent(c.name)} CHECK (${c.expression})`)

  return `CREATE TABLE ${quoteIdent(name)} (\n  ${lines.join(',\n  ')}\n);`
}

function emitColumnDecl(c: ColumnSnapshot, inlinePk = false): string {
  let s = `${quoteIdent(c.name)} ${sqliteType(c.type)}`
  if (c.generated) {
    s += ` GENERATED ALWAYS AS (${c.generated.expression}) ${c.generated.stored ? 'STORED' : 'VIRTUAL'}`
  }
  if (inlinePk) {
    s += ' PRIMARY KEY'
    if (/serial/i.test(c.type)) s += ' AUTOINCREMENT'
  }
  if (!c.nullable && !inlinePk) s += ' NOT NULL'
  if (c.default !== null) s += ` DEFAULT ${sqliteDefault(c.default, c.type, c.defaultSql)}`
  return s
}

function emitAddIndex(table: string, i: IndexSnapshot): string {
  // An expression key is stored in its parentheses, which is how SQL takes it.
  const cols = i.columns.map((k) => (k.startsWith('(') ? k : quoteIdent(k))).join(', ')
  const where = i.where ? ` WHERE ${i.where}` : ''
  return `CREATE${i.unique ? ' UNIQUE' : ''} INDEX ${quoteIdent(i.name)} ON ${quoteIdent(table)} (${cols})${where};`
}

const FK_ACTIONS: Record<string, string> = {
  cascade: 'CASCADE',
  restrict: 'RESTRICT',
  set_null: 'SET NULL',
  set_default: 'SET DEFAULT',
  no_action: 'NO ACTION',
}

function emitInlineFk(fk: ForeignKeySnapshot): string {
  const cols = fk.columns.map(quoteIdent).join(', ')
  const refCols = fk.refColumns.map(quoteIdent).join(', ')
  return (
    `FOREIGN KEY (${cols}) REFERENCES ${quoteIdent(fk.refTable)} (${refCols}) ` +
    `ON DELETE ${FK_ACTIONS[fk.onDelete]} ON UPDATE ${FK_ACTIONS[fk.onUpdate]}`
  )
}

/** Map a Postgres column type string to a SQLite affinity type. */
export function sqliteType(pgType: string): string {
  const base = pgType
    .toLowerCase()
    .replace(/\(.*\)/, '')
    .replace(/\[\]$/, '')
    .trim()

  if (/^(serial|bigserial|smallserial|big|small)?int(eger|2|4|8)?$/.test(base)) return 'INTEGER'
  if (base === 'serial' || base === 'bigserial' || base === 'smallserial') return 'INTEGER'
  if (base === 'boolean' || base === 'bool') return 'INTEGER'
  if (/^(real|float4|float8|double precision|float)$/.test(base)) return 'REAL'
  if (/^(numeric|decimal|money)$/.test(base)) return 'NUMERIC'
  if (base === 'bytea' || base === 'blob') return 'BLOB'
  return 'TEXT'
}

/** A random version-4 UUID in canonical 8-4-4-4-12 form — SQLite has no uuid function. */
const SQLITE_UUID_V4 =
  "(lower(hex(randomblob(4)) || '-' || hex(randomblob(2)) || '-4' || substr(hex(randomblob(2)), 2) || '-' || " +
  "substr('89ab', 1 + (abs(random()) % 4), 1) || substr(hex(randomblob(2)), 2) || '-' || hex(randomblob(6))))"

/**
 * The current time with milliseconds — CURRENT_TIMESTAMP has whole seconds,
 * so rows inserted within one second tied on `ORDER BY createdAt`. Same
 * `YYYY-MM-DD HH:MM:SS.SSS` shape kick/db writes for a `Date`.
 */
const SQLITE_NOW = "(strftime('%Y-%m-%d %H:%M:%f', 'now'))"

/** Map a Postgres default expression to its SQLite equivalent. */
function sqliteDefault(value: unknown, type?: string, sql?: boolean): string {
  if (typeof value === 'boolean') return value ? '1' : '0'
  if (typeof value === 'number' || typeof value === 'bigint') return String(value)
  const str = String(value).trim()

  // On a text-like column every default is a literal: '0800' and 'true' stay as written.
  // `.default()` on a text-like column is a value, whatever it looks like
  // (`'now()'` is the string now()); `.defaultSql()` is SQL on any column.
  // `.defaultSql()` is the caller's SQLite SQL, as written.
  if (sql) return /^[A-Za-z_]+$/.test(str) || /^-?\d+(\.\d+)?$/.test(str) ? str : `(${str})`
  // A value on a text-like column, even `NULL` or `CURRENT_TIMESTAMP`.
  if (type !== undefined && !allowsExpressionDefault(type)) return quoteLiteral(str)
  if (/^true$/i.test(str)) return '1'
  if (/^false$/i.test(str)) return '0'
  if (/^(gen_random_uuid|uuid_generate_v4)\(\)$/i.test(str)) return SQLITE_UUID_V4
  if (/^(now\(\)|CURRENT_TIMESTAMP)$/i.test(str)) return SQLITE_NOW
  if (/^(CURRENT_DATE|CURRENT_TIME|NULL)$/i.test(str)) return str.toUpperCase()
  if (/^-?\d+(\.\d+)?$/.test(str)) return str
  // A function call is an expression, which SQLite takes only in parentheses.
  if (isFunctionCall(str)) return `(${str})`
  return quoteLiteral(str)
}
