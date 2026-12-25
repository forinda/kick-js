import type { Change, ChangeSet } from '../diff/types'
import type {
  CheckSnapshot,
  ColumnSnapshot,
  PolicySnapshot,
  RoleSnapshot,
  TableSnapshot,
} from '../snapshot/types'
import { primaryKeyOf, snapshotTableName } from '../snapshot/name'
import { quoteIdent, quoteLiteral, allowsExpressionDefault, isFunctionCall } from './identifiers'
import { alterTypeAddValue, alterTypeRenameTo, renderAlterType } from './alter-type'

/** Renders a change set as Postgres DDL, one change after another. */
export function emitPg(changes: ChangeSet): string {
  return changes.map(emitChange).join('\n')
}

/**
 * Qualified identifier for a table snapshot. `quoteIdent` splits on `.`, so
 * `billing.invoices` renders `"billing"."invoices"`.
 *
 * Changes that carry `table: string` already hold the qualified snapshot key
 * and need no help; only the two that carry a whole `TableSnapshot` do.
 */
function tableIdent(t: TableSnapshot): string {
  return quoteIdent(snapshotTableName(t))
}

/** Schema portion of a qualified snapshot key, or undefined when bare. */
function schemaOf(qualified: string): string | undefined {
  const dot = qualified.indexOf('.')
  return dot === -1 ? undefined : qualified.slice(0, dot)
}

function emitChange(change: Change): string {
  switch (change.kind) {
    case 'createSchema':
      // IF NOT EXISTS: the schema may predate this app, and re-running a
      // migration against a partially-applied database must not fail.
      return `CREATE SCHEMA IF NOT EXISTS ${quoteIdent(change.schema)};`
    case 'createTable':
      return emitCreateTable(change.table)
    case 'dropTable':
      return `DROP TABLE ${tableIdent(change.table)};`
    case 'renameTable':
      // PG requires the target of RENAME TO to be unqualified — the table
      // cannot change schema this way (that is ALTER TABLE … SET SCHEMA).
      return `ALTER TABLE ${quoteIdent(change.from)} RENAME TO ${quoteIdent(bareName(change.to))};`
    case 'addColumn':
      return emitAddColumn(change.table, change.column)
    case 'dropColumn':
      return `ALTER TABLE ${quoteIdent(change.table)} DROP COLUMN ${quoteIdent(change.column.name)};`
    case 'renameColumn':
      return `ALTER TABLE ${quoteIdent(change.table)} RENAME COLUMN ${quoteIdent(change.from)} TO ${quoteIdent(change.to)};`
    case 'alterColumn':
      return emitAlterColumn(change.table, change.before, change.after)
    case 'addIndex':
      return emitAddIndex(change.table, change.index)
    case 'dropIndex': {
      // An index lives in its table's schema, and DROP INDEX resolves through
      // search_path — so a bare name would miss (or worse, hit a same-named
      // index in public). CREATE INDEX needs no such qualification: it takes
      // the schema from the qualified table it targets.
      const schema = schemaOf(change.table)
      const name = schema ? `${schema}.${change.index.name}` : change.index.name
      return `DROP INDEX${change.index.concurrently ? ' CONCURRENTLY' : ''} ${quoteIdent(name)};`
    }
    case 'addForeignKey':
      return emitAddFk(change.table, change.fk)
    case 'dropForeignKey':
      return `ALTER TABLE ${quoteIdent(change.table)} DROP CONSTRAINT ${quoteIdent(change.fk.name)};`
    case 'createEnum': {
      const values = change.enum.values.map((v) => quoteLiteral(v)).join(', ')
      return `CREATE TYPE ${quoteIdent(change.enum.name)} AS ENUM (${values});`
    }
    case 'dropEnum':
      return `DROP TYPE ${quoteIdent(change.enum.name)};`
    case 'addEnumValue':
      return renderAlterType(
        alterTypeAddValue(change.enum, change.value, { before: change.before }),
      )
    case 'removeEnumValue':
      return emitRemoveEnumValueRecreate(change)
    case 'alterPrimaryKey': {
      const t = quoteIdent(change.table)
      const out: string[] = []
      if (change.before.columns.length > 0) {
        const name = change.before.name ?? `${bareName(change.table)}_pkey`
        out.push(`ALTER TABLE ${t} DROP CONSTRAINT ${quoteIdent(name)};`)
      }
      if (change.after.columns.length > 0) {
        const name = change.after.name ?? `${bareName(change.table)}_pkey`
        const cols = change.after.columns.map(quoteIdent).join(', ')
        out.push(`ALTER TABLE ${t} ADD CONSTRAINT ${quoteIdent(name)} PRIMARY KEY (${cols});`)
      }
      return out.join('\n')
    }
    case 'addCheck':
      return `ALTER TABLE ${quoteIdent(change.table)} ADD CONSTRAINT ${quoteIdent(change.check.name)} CHECK (${change.check.expression});`
    case 'dropCheck':
      return `ALTER TABLE ${quoteIdent(change.table)} DROP CONSTRAINT ${quoteIdent(change.check.name)};`
    case 'setTableComment':
      return `COMMENT ON TABLE ${quoteIdent(change.table)} IS ${commentLiteral(change.to)};`
    case 'setColumnComment':
      return columnComment(change.table, change.column.name, change.to)
    case 'createView': {
      const v = change.view
      if (!v.materialized) return `CREATE VIEW ${quoteIdent(v.name)} AS\n${v.definition};`
      return [
        `CREATE MATERIALIZED VIEW ${quoteIdent(v.name)} AS\n${v.definition}\nWITH DATA;`,
        ...(v.indexes ?? []).map((i) => emitAddIndex(v.name, i)),
      ].join('\n')
    }
    case 'createRole':
      return emitCreateRole(change.role)
    case 'alterRole': {
      const options = roleOptions(change.role)
      // An attribute removed from the schema is left as the role has it.
      return options ? `ALTER ROLE ${quoteIdent(change.role.name)}${options};` : ''
    }
    case 'setRowLevelSecurity': {
      const t = quoteIdent(change.table)
      const out: string[] = []
      if (!change.from && change.to) out.push(`ALTER TABLE ${t} ENABLE ROW LEVEL SECURITY;`)
      if (change.from && !change.to) out.push(`ALTER TABLE ${t} DISABLE ROW LEVEL SECURITY;`)
      const force = !!change.to?.force
      if (force !== !!change.from?.force) {
        out.push(`ALTER TABLE ${t} ${force ? '' : 'NO '}FORCE ROW LEVEL SECURITY;`)
      }
      return out.join('\n')
    }
    case 'createPolicy':
      return emitCreatePolicy(change.table, change.policy)
    case 'dropPolicy':
      return `DROP POLICY ${quoteIdent(change.policy.name)} ON ${quoteIdent(change.table)};`
    case 'dropView':
      return `DROP ${change.view.materialized ? 'MATERIALIZED VIEW' : 'VIEW'} ${quoteIdent(change.view.name)};`
  }
}

/** Role attributes, as `CREATE ROLE` / `ALTER ROLE` options (attributes left unset are left alone). */
function roleOptions(role: RoleSnapshot): string {
  const flag = (on: boolean | undefined, word: string) =>
    on === undefined ? '' : ` ${on ? '' : 'NO'}${word}`
  return (
    flag(role.login, 'LOGIN') +
    flag(role.createDb, 'CREATEDB') +
    flag(role.createRole, 'CREATEROLE') +
    flag(role.inherit, 'INHERIT') +
    flag(role.bypassRls, 'BYPASSRLS')
  )
}

/** CREATE ROLE only when it's missing: a role is shared by every database on the server. */
function emitCreateRole(role: RoleSnapshot): string {
  return [
    `DO $$ BEGIN`,
    `  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = ${quoteLiteral(role.name)}) THEN`,
    `    CREATE ROLE ${quoteIdent(role.name)}${roleOptions(role)};`,
    `  END IF;`,
    `END $$;`,
  ].join('\n')
}

function emitCreatePolicy(table: string, p: PolicySnapshot): string {
  const to = p.to.map((r) =>
    r === 'public' || r === 'current_user' || r === 'session_user'
      ? r.toUpperCase()
      : quoteIdent(r),
  )
  let s = `CREATE POLICY ${quoteIdent(p.name)} ON ${quoteIdent(table)} AS ${p.as.toUpperCase()} FOR ${p.command.toUpperCase()} TO ${to.join(', ')}`
  if (p.using) s += ` USING (${p.using})`
  if (p.withCheck) s += ` WITH CHECK (${p.withCheck})`
  return `${s};`
}

function commentLiteral(text: string | null | undefined): string {
  return text == null ? 'NULL' : quoteLiteral(text)
}

function columnComment(table: string, column: string, text: string | null | undefined): string {
  return `COMMENT ON COLUMN ${quoteIdent(`${table}.${column}`)} IS ${commentLiteral(text)};`
}

/**
 * Magic header line that the migration runner detects to gate the
 * apply step behind `confirmEnumDrop`. Kept short + on its own line
 * so a `String.includes` is enough to find it. Any change to this
 * literal must also update the runner's check function.
 */
export const ENUM_DROP_HEADER = '-- KICK ENUM REMOVE'

/**
 * Render the rename-recreate dance for a `pgEnum` value removal.
 *
 *   ALTER TYPE foo RENAME TO foo__old
 *   CREATE TYPE foo AS ENUM (…new value list…)
 *   for each affected column:
 *     ALTER TABLE T ALTER COLUMN C TYPE foo USING C::text::foo
 *   DROP TYPE foo__old
 *
 * No explicit `BEGIN; … COMMIT;` — the runner wraps every up.sql
 * in `applySqlInTx` by default, and PG DDL is transactional, so
 * the four statements either all commit or all roll back. Wrapping
 * here would nest a transaction inside the runner's outer one,
 * which PG accepts (NOTICE-level warning) but commits early on the
 * inner COMMIT, defeating the runner's atomic-apply guarantee.
 *
 * The leading `-- KICK ENUM REMOVE` header is the runner's gate
 * signal — without `confirmEnumDrop`, the runner refuses to apply
 * before any DB write happens.
 */
function emitRemoveEnumValueRecreate(change: {
  enum: string
  removed: readonly string[]
  values: readonly string[]
  affectedColumns: readonly { table: string; column: string; default: string | null }[]
  checks?: readonly { table: string; check: CheckSnapshot }[]
}): string {
  const safeName = sanitizeForLineComment(quoteIdent(change.enum))
  const removedList = change.removed.map((v) => sanitizeForLineComment(quoteLiteral(v))).join(', ')
  const columnsList = change.affectedColumns
    .map((c) => sanitizeForLineComment(`${c.table}.${c.column}`))
    .join(', ')

  const oldTypeName = quoteIdent(`${change.enum}__old`)
  const typeName = quoteIdent(change.enum)
  const oldTypeRawName = `${change.enum}__old`
  const valuesList = change.values.map((v) => quoteLiteral(v)).join(', ')

  const header = [
    ENUM_DROP_HEADER,
    `-- enum: ${safeName}`,
    `-- removed: ${removedList}`,
    `-- columns: ${columnsList || '(none)'}`,
    `--`,
    `-- This migration drops values from a PostgreSQL ENUM type. The`,
    `-- runner refuses to apply it without the --confirm-enum-drop flag`,
    `-- (or \`confirmEnumDrop: true\` in RunnerOptions). Inspect the`,
    `-- column USING clauses below to confirm rows holding a removed`,
    `-- value will fail loudly rather than silently coerce.`,
  ]

  // A check comparing the column with a literal stays bound to the renamed
  // type and breaks the swap: take the checks off around it.
  const checks = change.checks ?? []
  const body: string[] = [
    ...checks.map(
      (c) => `ALTER TABLE ${quoteIdent(c.table)} DROP CONSTRAINT ${quoteIdent(c.check.name)};`,
    ),
    renderAlterType(alterTypeRenameTo(change.enum, oldTypeRawName)),
    `CREATE TYPE ${typeName} AS ENUM (${valuesList});`,
  ]
  for (const col of change.affectedColumns) {
    // M5.A.1 — when the column carries a default, drop it before the
    // type swap and restore it cast through the new type after.
    // Columns without a default emit the bare swap (byte-identical
    // to pre-M5.A.1 output, so existing migration hashes stay valid).
    const tableIdent = quoteIdent(col.table)
    const columnIdent = quoteIdent(col.column)
    if (col.default != null) {
      body.push(`ALTER TABLE ${tableIdent} ALTER COLUMN ${columnIdent} DROP DEFAULT;`)
    }
    body.push(
      `ALTER TABLE ${tableIdent}`,
      `  ALTER COLUMN ${columnIdent} TYPE ${typeName}`,
      `  USING ${columnIdent}::text::${typeName};`,
    )
    if (col.default != null) {
      // Strip any existing `::"<old-enum>"` cast so we don't double-
      // cast through the renamed shadow type. Re-attach the cast
      // through the freshly-created type name.
      const literal = stripDefaultTypeCast(col.default)
      body.push(
        `ALTER TABLE ${tableIdent} ALTER COLUMN ${columnIdent} SET DEFAULT ${literal}::${typeName};`,
      )
    }
  }
  for (const c of checks) {
    body.push(
      `ALTER TABLE ${quoteIdent(c.table)} ADD CONSTRAINT ${quoteIdent(c.check.name)} CHECK (${c.check.expression});`,
    )
  }
  body.push(`DROP TYPE ${oldTypeName};`)

  return [...header, ...body].join('\n')
}

/**
 * Make a value safe to interpolate into a single-line `--` SQL
 * comment. Identifiers and quoted literals normally don't carry
 * line breaks, but the user-supplied portion (enum name + values)
 * can contain anything an adopter passes to `pgEnum()`. A literal
 * `\n` would terminate the comment early and turn the rest of the
 * line into executable SQL.
 *
 * Scope of the sanitiser:
 * - Line-break code points (`\r`, `\n`, `U+2028`, `U+2029`) collapse
 *   runs to a single space so the comment stays on one line.
 * - C0 control bytes excluding tab (0x00-0x08, 0x0B, 0x0C, 0x0E-0x1F)
 *   plus DEL (0x7F) escape to `\x<hh>`.
 * - Tab (0x09) passes through — visually fine inside a `--` comment.
 *
 * Out of scope on purpose: C1 controls (U+0080-U+009F) and other
 * non-ASCII characters pass through unchanged. Adopters do legitimately
 * pass UTF-8 enum names + values (`'café'`, `'naïve'`); aggressively
 * escaping them would degrade the migration file's readability without
 * adding security — only line terminators can break out of a `--`
 * comment, and those are handled above.
 */
/**
 * Strip a trailing `::"<typename>"` (or `::<typename>`) cast off a
 * default expression. The rename-recreate dance recreates the enum
 * type, so any existing cast in the snapshot defaults points at the
 * about-to-be-renamed shadow type. Re-attach the cast through the
 * freshly-created type at the SET DEFAULT call site.
 *
 * Returns the bare expression (literal, function call, etc.) when no
 * cast was present.
 */
function stripDefaultTypeCast(expr: string): string {
  return expr.replace(/::\s*"?[a-zA-Z_][a-zA-Z0-9_]*"?\s*$/, '').trim()
}

function sanitizeForLineComment(value: string): string {
  // Walk code units rather than regex character classes \u2014 control-char
  // regex literals trip `no-control-regex` lints and confuse some
  // editor analysers with "unreachable" warnings on the second
  // replace. Code-unit iteration is unambiguous: for every char we
  // either pass it through, collapse a line-break to a space, or
  // escape a control byte into `\x<hh>`.
  let out = ''
  let prevWasLineBreak = false
  for (let i = 0; i < value.length; i++) {
    const code = value.charCodeAt(i)
    // Line-break code points \u2192 collapse runs to a single space.
    // Includes \r (0x0D), \n (0x0A), U+2028 (LINE SEPARATOR),
    // U+2029 (PARAGRAPH SEPARATOR).
    const isLineBreak = code === 0x0a || code === 0x0d || code === 0x2028 || code === 0x2029
    if (isLineBreak) {
      if (!prevWasLineBreak) out += ' '
      prevWasLineBreak = true
      continue
    }
    prevWasLineBreak = false
    // Tab (0x09) passes through \u2014 visually fine inside a `--` comment.
    // Other C0 control bytes (0x00-0x08, 0x0B, 0x0C, 0x0E-0x1F) and
    // DEL (0x7F) escape to `\x<hh>` so the migration file stays
    // printable ASCII clean.
    const isControl =
      (code >= 0x00 && code <= 0x08) ||
      code === 0x0b ||
      code === 0x0c ||
      (code >= 0x0e && code <= 0x1f) ||
      code === 0x7f
    if (isControl) {
      out += `\\x${code.toString(16).padStart(2, '0')}`
      continue
    }
    out += value[i]
  }
  return out
}

function emitAddColumn(table: string, c: ColumnSnapshot): string {
  const add = `ALTER TABLE ${quoteIdent(table)} ADD COLUMN ${emitColumnDecl(c)};`
  return c.comment === undefined ? add : `${add}\n${columnComment(table, c.name, c.comment)}`
}

function emitAlterColumn(table: string, before: ColumnSnapshot, after: ColumnSnapshot): string {
  const stmts: string[] = []
  const t = quoteIdent(table)
  const c = quoteIdent(after.name)

  // A generated column changes in place where Postgres can: a new
  // expression (17+), or back to a plain column keeping its values. Anything
  // else — becoming generated, stored ↔ virtual — re-creates the column,
  // which holds only computed values anyway. ponytail: an index on it is
  // dropped with it and not re-created; declare it again under a new name.
  const g = before.generated
  const h = after.generated
  if (g?.expression !== h?.expression || g?.stored !== h?.stored) {
    if (g && h && g.stored === h.stored) {
      stmts.push(`ALTER TABLE ${t} ALTER COLUMN ${c} SET EXPRESSION AS (${h.expression});`)
    } else if (g && !h) {
      stmts.push(`ALTER TABLE ${t} ALTER COLUMN ${c} DROP EXPRESSION;`)
      before = { ...before, generated: undefined }
    } else {
      return `ALTER TABLE ${t} DROP COLUMN ${c};\n${emitAddColumn(table, after)}`
    }
  }

  const typeChanged = before.type !== after.type
  const nullChanged = before.nullable !== after.nullable
  // A value becoming SQL (or back) is a change even with the same text.
  const defaultChanged =
    before.default !== after.default || !before.defaultSql !== !after.defaultSql
  const losingNotNull = !before.nullable && after.nullable

  if (typeChanged) {
    stmts.push(`ALTER TABLE ${t} ALTER COLUMN ${c} TYPE ${after.type} USING ${c}::${after.type};`)
  }

  if (before.identity !== after.identity) {
    const kind = after.identity === 'always' ? 'ALWAYS' : 'BY DEFAULT'
    stmts.push(
      !after.identity
        ? `ALTER TABLE ${t} ALTER COLUMN ${c} DROP IDENTITY;`
        : before.identity
          ? `ALTER TABLE ${t} ALTER COLUMN ${c} SET GENERATED ${kind};`
          : `ALTER TABLE ${t} ALTER COLUMN ${c} ADD GENERATED ${kind} AS IDENTITY;`,
    )
  }

  // Default precedes nullable when loosening (DROP DEFAULT before DROP NOT NULL keeps
  // each interim state valid). Otherwise nullable precedes default (SET NOT NULL before
  // SET DEFAULT lets the default apply on the now-required column).
  const emitDefault = () => {
    if (!defaultChanged) return
    stmts.push(
      after.default === null
        ? `ALTER TABLE ${t} ALTER COLUMN ${c} DROP DEFAULT;`
        : `ALTER TABLE ${t} ALTER COLUMN ${c} SET DEFAULT ${formatDefault(after.default, after.type, after.defaultSql)};`,
    )
  }
  const emitNullable = () => {
    if (!nullChanged) return
    stmts.push(
      `ALTER TABLE ${t} ALTER COLUMN ${c} ${after.nullable ? 'DROP NOT NULL' : 'SET NOT NULL'};`,
    )
  }

  if (losingNotNull) {
    emitDefault()
    emitNullable()
  } else {
    emitNullable()
    emitDefault()
  }

  return stmts.join('\n')
}

function emitAddIndex(table: string, i: import('../snapshot/types').IndexSnapshot): string {
  // An expression key is stored in its parentheses, which is how SQL takes it.
  const keys = i.columns
    .map((k) => {
      const key = k.startsWith('(') ? k : quoteIdent(k)
      const op = i.opclasses?.[k]
      return op ? `${key} ${op}` : key
    })
    .join(', ')
  let sql = `CREATE${i.unique ? ' UNIQUE' : ''} INDEX${i.concurrently ? ' CONCURRENTLY' : ''} ${quoteIdent(i.name)} ON ${quoteIdent(table)}`
  if (i.using) sql += ` USING ${i.using}`
  sql += ` (${keys})`
  if (i.include?.length) sql += ` INCLUDE (${i.include.map(quoteIdent).join(', ')})`
  if (i.where) sql += ` WHERE ${i.where}`
  return `${sql};`
}

const FK_ACTIONS: Record<string, string> = {
  cascade: 'CASCADE',
  restrict: 'RESTRICT',
  set_null: 'SET NULL',
  set_default: 'SET DEFAULT',
  no_action: 'NO ACTION',
}

function emitAddFk(table: string, fk: import('../snapshot/types').ForeignKeySnapshot): string {
  const cols = fk.columns.map(quoteIdent).join(', ')
  const refCols = fk.refColumns.map(quoteIdent).join(', ')
  return (
    `ALTER TABLE ${quoteIdent(table)} ADD CONSTRAINT ${quoteIdent(fk.name)} ` +
    `FOREIGN KEY (${cols}) REFERENCES ${quoteIdent(fk.refTable)} (${refCols}) ` +
    `ON DELETE ${FK_ACTIONS[fk.onDelete]} ON UPDATE ${FK_ACTIONS[fk.onUpdate]};`
  )
}

function emitCreateTable(t: TableSnapshot): string {
  const cols = Object.values(t.columns).map(emitColumnDecl)
  const pk = primaryKeyOf(t).columns.map(quoteIdent)
  const lines = [...cols]
  if (pk.length > 0) {
    const named = t.primaryKey?.name ? `CONSTRAINT ${quoteIdent(t.primaryKey.name)} ` : ''
    lines.push(`${named}PRIMARY KEY (${pk.join(', ')})`)
  }
  for (const c of t.checks) lines.push(`CONSTRAINT ${quoteIdent(c.name)} CHECK (${c.expression})`)
  const out = [`CREATE TABLE ${tableIdent(t)} (\n  ${lines.join(',\n  ')}\n);`]
  if (t.comment !== undefined)
    out.push(`COMMENT ON TABLE ${tableIdent(t)} IS ${commentLiteral(t.comment)};`)
  for (const c of Object.values(t.columns)) {
    if (c.comment !== undefined) out.push(columnComment(snapshotTableName(t), c.name, c.comment))
  }
  return out.join('\n')
}

/** Strip any schema qualifier: `billing.invoices` → `invoices`. */
function bareName(qualified: string): string {
  const dot = qualified.indexOf('.')
  return dot === -1 ? qualified : qualified.slice(dot + 1)
}

function emitColumnDecl(c: ColumnSnapshot): string {
  let s = `${quoteIdent(c.name)} ${c.type}`
  if (c.generated) {
    s += ` GENERATED ALWAYS AS (${c.generated.expression}) ${c.generated.stored ? 'STORED' : 'VIRTUAL'}`
  }
  if (c.identity) s += ` GENERATED ${c.identity === 'always' ? 'ALWAYS' : 'BY DEFAULT'} AS IDENTITY`
  if (!c.nullable) s += ' NOT NULL'
  if (c.default !== null) s += ` DEFAULT ${formatDefault(c.default, c.type, c.defaultSql)}`
  return s
}

/**
 * Types on which a bare expression default is legitimate.
 *
 * Stated as an allow-list rather than its complement, because the complement is
 * open-ended: every enum, domain and extension type an adopter declares lands
 * outside it. Listing the types that *do* take expressions — `defaultNow()` on
 * the temporal builders, `defaultRandom()` on uuid, `nextval(...)` on the
 * integer family, plain numeric and boolean literals — means a type the
 * emitter has never heard of gets its default quoted, which is the safe answer.
 *
 * Arrays are decided by their element type, so `integer[]` keeps the integer
 * rule and `text[]` keeps the text one.
 */

/**
 * Render a column default as SQL.
 *
 * The column's type decides how, because the value's own shape cannot. A
 * default of `ACTIVE` on a varchar column looks exactly like a SQL keyword,
 * and emitting it bare produced `DEFAULT ACTIVE` — invalid SQL (#646). The
 * same applies to a status column defaulting to `PENDING`, and to any text
 * default that reads as a number (`0800`) or a boolean (`true`).
 *
 * This is not hypothetical for round-trips: `kick db introspect` strips the
 * quotes and the cast off `'ACTIVE'::text`, so the snapshot legitimately holds
 * the bare word and only the type says how to put it back. Enum columns are the
 * sharpest case — an enum label is *always* a literal, and one spelled `ACTIVE`
 * or `1` reads as a keyword or a number to any value-shaped heuristic.
 */
/**
 * A value with an explicit cast, passed through as SQL: a quoted literal, a
 * function call or an array literal, then `::` and a type name —
 * `'{}'::jsonb`, `now()::date`, `gen_random_uuid()::text`, `ARRAY[]::text[]`.
 * Anything else holding `::` (`std::string`) is a string.
 */
function isCast(str: string): boolean {
  const at = str.lastIndexOf('::')
  // A type name: plain or quoted parts, an optional (n) or (p, s), array brackets.
  const type =
    /^(?:"(?:[^"]|"")+"|[A-Za-z_][\w$]*)(?:\.(?:"(?:[^"]|"")+"|[A-Za-z_][\w$]*))?(?:\s*\(\s*\d+(?:\s*,\s*\d+)?\s*\))?(?:\[\])*$/
  if (at === -1 || !type.test(str.slice(at + 2).trim())) return false
  const value = str.slice(0, at)
  return (
    /^'(?:[^'\\]|'')*'$/.test(value) ||
    isFunctionCall(value) ||
    /^ARRAY\[(?:\s*(?:'(?:[^'\\]|'')*'|-?\d+(?:\.\d+)?)\s*,?)*\]$/i.test(value) ||
    // A cast of a cast: 'x'::text::citext.
    isCast(value)
  )
}

export function formatDefault(value: unknown, type?: string, sql?: boolean): string {
  // `.defaultSql()`: SQL to evaluate, as written.
  if (sql) return String(value)
  // Defensive: a snapshot authored before defaults were normalised to
  // strings (or hand-edited) may carry a raw boolean/number. Coerce so
  // `quoteLiteral` (String.prototype.replace) never sees a non-string.
  if (typeof value === 'boolean') return value ? 'true' : 'false'
  if (typeof value === 'number' || typeof value === 'bigint') return String(value)
  const str = String(value)
  // A value with an explicit cast is SQL the caller composed —
  // `'active'::"status"` from the enum recreate path, `'{}'::jsonb` from
  // introspection, `now()::date` — and is passed through whatever the column
  // type is. Only those shapes: any `::` let `std::string` out as SQL.
  // A text column's `.default()` is a value even when it looks like a cast.
  if (type !== undefined && /^(text|varchar|char|character|citext)\b/i.test(type)) {
    return quoteLiteral(str)
  }
  if (isCast(str)) return str
  // Unknown type included: quoting a value that wanted to be an expression is
  // wrong but valid, while the reverse is a syntax error.
  if (type === undefined || !allowsExpressionDefault(type)) return quoteLiteral(str)
  // SQL keywords pass through bare.
  if (/^[A-Z_]+$/.test(str)) return str // CURRENT_TIMESTAMP, CURRENT_DATE, NULL, etc.
  // SQL function calls pass through bare: NOW(), gen_random_uuid(), etc.
  if (isFunctionCall(str)) return str
  if (/^-?\d+(\.\d+)?$/.test(str)) return str // numeric
  if (str === 'true' || str === 'false') return str // boolean literal
  return quoteLiteral(str)
}
