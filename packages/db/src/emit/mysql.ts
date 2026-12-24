import type { Change, ChangeSet } from '../diff/types'
import type {
  ColumnSnapshot,
  ForeignKeySnapshot,
  IndexSnapshot,
  TableSnapshot,
} from '../snapshot/types'
import { allowsExpressionDefault, isFunctionCall } from './identifiers'
import { primaryKeyOf } from '../snapshot/name'

/** MySQL quotes identifiers with backticks, not double quotes. */
function ident(name: string): string {
  return name
    .split('.')
    .map((part) => '`' + part.replace(/`/g, '``') + '`')
    .join('.')
}

/**
 * Emit MySQL DDL for a change set.
 *
 * MySQL has full `ALTER TABLE` support (unlike SQLite), so this mirrors
 * the Postgres emitter's structure — column/FK/index changes map to direct
 * ALTERs. The MySQL-specific bits:
 * - backtick identifiers + PG→MySQL type mapping;
 * - a single integer PK is emitted inline as `... AUTO_INCREMENT PRIMARY
 *   KEY` (MySQL requires an auto-increment column to be a key);
 * - `alterColumn` uses `MODIFY COLUMN` (MySQL restates the whole column
 *   definition at once, rather than PG's separate SET TYPE / SET DEFAULT
 *   / SET NOT NULL clauses);
 * - `dropForeignKey` uses `DROP FOREIGN KEY` (not `DROP CONSTRAINT`).
 * - PG `ENUM` type changes are PG-only and throw (MySQL enums are inline
 *   column types, not standalone objects).
 */
export function emitMysql(changes: ChangeSet): string {
  // A key being replaced is dropped and added in ONE statement: MySQL refuses
  // `DROP PRIMARY KEY` alone while an AUTO_INCREMENT column depends on it.
  // ponytail: if the old key's only column is itself dropped in between, the
  // key is already gone and the combined DROP fails — edit that migration by hand.
  const replaced = new Set(
    changes
      .filter((c) => c.kind === 'alterPrimaryKey' && c.after.columns.length > 0)
      .map((c) => (c as { table: string }).table),
  )
  return changes
    .map((c) => {
      if (c.kind !== 'alterPrimaryKey') return emitChange(c)
      const t = ident(c.table)
      if (c.after.columns.length === 0) {
        return replaced.has(c.table) ? '' : `ALTER TABLE ${t} DROP PRIMARY KEY;`
      }
      const add = `ADD PRIMARY KEY (${c.after.columns.map(ident).join(', ')})`
      const hadKey = changes.some(
        (d) => d.kind === 'alterPrimaryKey' && d.table === c.table && d.before.columns.length > 0,
      )
      return `ALTER TABLE ${t} ${hadKey ? 'DROP PRIMARY KEY, ' : ''}${add};`
    })
    .filter((s) => s.length > 0)
    .join('\n')
}

function emitChange(change: Change): string {
  switch (change.kind) {
    case 'createSchema':
      // Unreachable through `generate()` — extractSnapshot rejects a declared
      // schema on non-PG dialects first. Kept explicit rather than silently
      // emitting `CREATE SCHEMA`, which on MySQL means CREATE DATABASE.
      throw new Error(
        `kickjs-db: pgSchema() is PostgreSQL-only — cannot emit schema ` +
          `"${change.schema}" for MySQL, where a schema is a database.`,
      )
    case 'createTable':
      return emitCreateTable(change.table)
    case 'dropTable':
      return `DROP TABLE ${ident(change.table.name)};`
    case 'renameTable':
      return `ALTER TABLE ${ident(change.from)} RENAME TO ${ident(change.to)};`
    case 'addColumn':
      return `ALTER TABLE ${ident(change.table)} ADD COLUMN ${emitColumnDecl(change.column)};`
    case 'dropColumn':
      return `ALTER TABLE ${ident(change.table)} DROP COLUMN ${ident(change.column.name)};`
    case 'renameColumn':
      // MySQL 8.0+ supports RENAME COLUMN.
      return `ALTER TABLE ${ident(change.table)} RENAME COLUMN ${ident(change.from)} TO ${ident(change.to)};`
    case 'alterColumn':
      // MySQL restates the full column definition in one MODIFY clause; a
      // serial key keeps its AUTO_INCREMENT, which MODIFY would otherwise drop.
      return `ALTER TABLE ${ident(change.table)} MODIFY COLUMN ${emitColumnDecl(change.after, false, /serial/i.test(change.after.type))};`
    case 'addIndex':
      return emitAddIndex(change.table, change.index)
    case 'dropIndex':
      return `DROP INDEX ${ident(change.index.name)} ON ${ident(change.table)};`
    case 'addForeignKey':
      return emitAddFk(change.table, change.fk)
    case 'dropForeignKey':
      return `ALTER TABLE ${ident(change.table)} DROP FOREIGN KEY ${ident(change.fk.name)};`
    case 'alterPrimaryKey':
      return '' // emitMysql renders the key as a pair
    case 'addCheck':
      return `ALTER TABLE ${ident(change.table)} ADD CONSTRAINT ${ident(change.check.name)} CHECK (${change.check.expression});`
    case 'dropCheck':
      return `ALTER TABLE ${ident(change.table)} DROP CHECK ${ident(change.check.name)};`
    case 'setTableComment':
      return `ALTER TABLE ${ident(change.table)} COMMENT = ${mysqlString(change.to ?? '')};`
    case 'createView':
      return `CREATE VIEW ${ident(change.view.name)} AS\n${change.view.definition};`
    case 'dropView':
      return `DROP VIEW ${ident(change.view.name)};`
    case 'createRole':
    case 'alterRole':
    case 'setRowLevelSecurity':
    case 'createPolicy':
    case 'dropPolicy':
      throw new Error('kickjs-db: row-level security and roles are Postgres-only')
    case 'setColumnComment': {
      // MySQL sets a comment by restating the column; a serial key keeps its
      // AUTO_INCREMENT, which MODIFY would otherwise drop.
      const column = { ...change.column, comment: change.to ?? undefined }
      const decl = emitColumnDecl(column, false, /serial/i.test(column.type))
      return `ALTER TABLE ${ident(change.table)} MODIFY COLUMN ${decl};`
    }
    case 'createEnum':
    case 'dropEnum':
    case 'addEnumValue':
    case 'removeEnumValue':
      throw new Error(
        `kickjs-db: standalone ENUM type changes are PostgreSQL-only and can't be ` +
          `emitted for MySQL. Model the column as an inline MySQL ENUM(...) or a ` +
          `CHECK constraint instead.`,
      )
  }
}

function emitCreateTable(t: TableSnapshot): string {
  const columns = Object.values(t.columns)
  const pkCols = primaryKeyOf(t).columns.map((k) => t.columns[k]!)

  // A single integer PK is emitted inline with AUTO_INCREMENT (when the
  // column is serial) — MySQL requires an auto-increment column to be the
  // key, declared on the column itself.
  const inlinePk = pkCols.length === 1 && /serial/i.test(pkCols[0].type) ? pkCols[0] : null

  const lines = columns.map((c) => emitColumnDecl(c, c === inlinePk))
  if (!inlinePk && pkCols.length > 0) {
    lines.push(`PRIMARY KEY (${pkCols.map((c) => ident(c.name)).join(', ')})`)
  }
  for (const c of t.checks) lines.push(`CONSTRAINT ${ident(c.name)} CHECK (${c.expression})`)
  const comment = t.comment === undefined ? '' : ` COMMENT=${mysqlString(t.comment)}`
  return `CREATE TABLE ${ident(t.name)} (\n  ${lines.join(',\n  ')}\n)${comment};`
}

/** A MySQL string literal: backslashes escape too, unless NO_BACKSLASH_ESCAPES. */
function mysqlString(text: string): string {
  return `'${text.replace(/\\/g, '\\\\').replace(/'/g, "''")}'`
}

function emitColumnDecl(c: ColumnSnapshot, inlinePk = false, autoIncrement = false): string {
  const type = mysqlType(c.type)
  let s = `${ident(c.name)} ${type}`
  if (c.generated) {
    s += ` GENERATED ALWAYS AS (${c.generated.expression}) ${c.generated.stored ? 'STORED' : 'VIRTUAL'}`
  }
  if (!c.nullable) s += ' NOT NULL'
  // A bare TIMESTAMP is NOT NULL DEFAULT '0000-00-00 00:00:00' wherever
  // explicit_defaults_for_timestamp is OFF (MariaDB 10.6's default); saying NULL keeps it nullable.
  else if (type.startsWith('TIMESTAMP')) s += ' NULL'
  if (c.default !== null) s += ` DEFAULT ${mysqlDefault(c.default, c.type, c.defaultSql)}`
  if (inlinePk) s += ' AUTO_INCREMENT PRIMARY KEY'
  else if (autoIncrement) s += ' AUTO_INCREMENT'
  // Always restated: MODIFY COLUMN replaces the whole definition, comment included.
  if (c.comment !== undefined) s += ` COMMENT ${mysqlString(c.comment)}`
  return s
}

function emitAddIndex(table: string, i: IndexSnapshot): string {
  // An expression key is stored in its parentheses — a functional key part.
  const cols = i.columns.map((k) => (k.startsWith('(') ? k : ident(k))).join(', ')
  const using = i.using ? ` USING ${i.using.toUpperCase()}` : ''
  return `CREATE${i.unique ? ' UNIQUE' : ''} INDEX ${ident(i.name)} ON ${ident(table)} (${cols})${using};`
}

const FK_ACTIONS: Record<string, string> = {
  cascade: 'CASCADE',
  restrict: 'RESTRICT',
  set_null: 'SET NULL',
  set_default: 'SET DEFAULT',
  no_action: 'NO ACTION',
}

function emitAddFk(table: string, fk: ForeignKeySnapshot): string {
  const cols = fk.columns.map(ident).join(', ')
  const refCols = fk.refColumns.map(ident).join(', ')
  return (
    `ALTER TABLE ${ident(table)} ADD CONSTRAINT ${ident(fk.name)} ` +
    `FOREIGN KEY (${cols}) REFERENCES ${ident(fk.refTable)} (${refCols}) ` +
    `ON DELETE ${FK_ACTIONS[fk.onDelete]} ON UPDATE ${FK_ACTIONS[fk.onUpdate]};`
  )
}

/**
 * Map a Postgres column type string to a MySQL type.
 */
export function mysqlType(pgType: string): string {
  // An enum's values keep their case.
  const enumMatch = /^\s*enum\s*(\(.*\))\s*$/is.exec(pgType)
  if (enumMatch) return `ENUM${enumMatch[1]}`
  const lower = pgType.toLowerCase().trim()
  const base = lower
    .replace(/\(.*\)/, '')
    .replace(/\[\]$/, '')
    .trim()
  // Preserve an explicit length/precision, e.g. varchar(200) → VARCHAR(200).
  const lenMatch = lower.match(/\(([^)]*)\)/)
  const len = lenMatch ? `(${lenMatch[1]})` : ''

  if (base === 'serial' || base === 'integer' || base === 'int' || base === 'int4') return 'INT'
  if (base === 'bigserial' || base === 'bigint' || base === 'int8') return 'BIGINT'
  if (base === 'smallserial' || base === 'smallint' || base === 'int2') return 'SMALLINT'
  if (base === 'boolean' || base === 'bool') return 'TINYINT(1)'
  if (base === 'real' || base === 'float4') return 'FLOAT'
  if (base === 'double precision' || base === 'float8' || base === 'float') return 'DOUBLE'
  if (base === 'numeric' || base === 'decimal') return `DECIMAL${len || '(10,0)'}`
  if (base === 'money') return 'DECIMAL(19,4)'
  if (base === 'uuid') return 'CHAR(36)'
  if (base === 'varchar' || base === 'character varying') return `VARCHAR${len || '(255)'}`
  if (base === 'char' || base === 'character' || base === 'bpchar') return `CHAR${len || '(1)'}`
  if (base === 'text' || base === 'citext') return 'TEXT'
  if (base === 'json' || base === 'jsonb') return 'JSON'
  if (base === 'timestamp' || base === 'timestamptz') return `TIMESTAMP${len}`
  if (base === 'date') return 'DATE'
  if (base === 'time' || base === 'timetz') return `TIME${len}`
  if (base === 'bytea' || base === 'blob') return 'BLOB'
  // Pass anything else through uppercased with its length (best effort).
  return base.toUpperCase() + len
}

/**
 * Map a Postgres default expression to its MySQL equivalent.
 */
function mysqlDefault(value: unknown, type?: string, sql?: boolean): string {
  if (typeof value === 'boolean') return value ? '1' : '0'
  if (typeof value === 'number' || typeof value === 'bigint') return String(value)
  const str = String(value).trim()
  // MySQL escapes with backslashes too; and a TEXT, JSON or BLOB column takes a
  // default only as an expression: DEFAULT ('{}').
  const literal = (v: string) =>
    type !== undefined && /^(TEXT|JSON|BLOB)$/.test(mysqlType(type))
      ? `(${mysqlString(v)})`
      : mysqlString(v)

  // On a text-like column every default is a literal: '0800' and 'true' stay as written.
  // `.default()` on a text-like column is a value, whatever it looks like
  // (`'now()'` is the string now()); `.defaultSql()` is SQL on any column.
  // `.defaultSql()` is the caller's MySQL SQL, as written.
  // (TEXT, JSON and BLOB take any default only as an expression: DEFAULT (NULL).)
  if (sql) {
    const exprOnly = type !== undefined && /^(TEXT|JSON|BLOB)$/.test(mysqlType(type))
    return !exprOnly && (/^[A-Za-z_]+$/.test(str) || /^-?\d+(\.\d+)?$/.test(str)) ? str : `(${str})`
  }
  // A value on a text-like column, even `NULL` or `CURRENT_TIMESTAMP`.
  if (type !== undefined && !allowsExpressionDefault(type)) return literal(str)
  if (/^true$/i.test(str)) return '1'
  if (/^false$/i.test(str)) return '0'

  // Postgres UUID/`now()` generators → MySQL equivalents.
  if (/^(gen_random_uuid|uuid_generate_v4)\(\)$/i.test(str)) return '(UUID())'
  // A fractional-second column needs the same precision on its CURRENT_TIMESTAMP.
  const fsp = type === undefined ? '' : (/\((\d)\)\s*$/.exec(type)?.[1] ?? '')
  if (/^(now\(\)|CURRENT_TIMESTAMP)$/i.test(str))
    return fsp ? `CURRENT_TIMESTAMP(${fsp})` : 'CURRENT_TIMESTAMP'
  if (/^(CURRENT_DATE|CURRENT_TIME|NULL)$/i.test(str)) return str.toUpperCase()
  if (/^-?\d+(\.\d+)?$/.test(str)) return str

  // Other function calls are expressions, which MySQL takes only in parentheses.
  if (isFunctionCall(str)) return `(${str})`
  return literal(str)
}
