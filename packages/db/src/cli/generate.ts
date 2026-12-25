import { allowsExpressionDefault, isFunctionCall } from '../emit/identifiers'
import path from 'node:path'
import { loadModule } from './load-module'
import { mkdir, readFile, writeFile, readdir } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { existsSync, readFileSync } from 'node:fs'

import { extractSnapshot } from '../snapshot/extract'
import { snapshotTableName } from '../snapshot/name'
import {
  diff,
  findRenameCandidates,
  withTableRenames,
  type DiffOptions,
  type RenameCandidates,
  type RenameHints,
} from '../diff/engine'
import { invertChanges, hasAmbiguousReverse } from '../diff/invert'
import { CompositeEnumReferenceError, type CompositeRef } from '../diff/composite-detect'
import { emitPg } from '../emit/pg'
import { emitSqlite } from '../emit/sqlite'
import { emitMysql } from '../emit/mysql'
import { appendJournalEntry, computeMigrationHash } from '../migrate/journal'
import type { DbConfig } from './config'
import type { ChangeSet } from '../diff/types'
import type { Dialect, SchemaSnapshot } from '../snapshot/types'
import type { Change, RemoveEnumValue } from '../diff/types'

/**
 * Emit migration DDL for the dialect. `from`/`to` are the schema snapshots
 * before/after the changes apply — the SQLite emitter uses them to build
 * table rebuilds (column alters, FK add/drop) it can't express via
 * `ALTER TABLE`. Postgres/MySQL ignore them.
 */
export function emitDdl(
  dialect: Dialect,
  changes: ChangeSet,
  from: SchemaSnapshot,
  to: SchemaSnapshot,
): string {
  switch (dialect) {
    case 'sqlite':
      return emitSqlite(changes, { from, to })
    case 'mysql':
      return emitMysql(changes)
    case 'postgres':
      return emitPg(changes)
  }
}

/** Options for `generate()`. */
export interface GenerateOptions {
  name: string
  config: DbConfig
  cwd: string
  now?: () => Date
  /**
   * When true, skip the schema diff and emit an empty migration shell
   * (up.sql / down.sql with just the generated-by banner, snapshot.json copying
   * the prior schema state). Used for data migrations, seed inserts, or any
   * change the diff engine can't author. Matches knex's `migrate:make`.
   */
  empty?: boolean
  /**
   * Write the migration in TypeScript: a `migration.ts` exporting
   * `up(db)` / `down(db)` instead of SQL, for data changes that need code.
   * Like `empty`, the schema diff is skipped and the snapshot carried over.
   */
  typescript?: boolean
  /**
   * M4.C — generate-time gate for `removeEnumValue` changes. When the
   * diff produces one or more, this callback is invoked once per
   * affected enum to surface PG composite-type references. A non-empty
   * result aborts generate with `CompositeEnumReferenceError` (the
   * rename-recreate USING-cast can't reach into composite fields).
   *
   * Optional: when omitted, generate skips the check (no DB connection
   * required). The CLI wires this for `dialect=postgres` workflows.
   */
  detectCompositeRefs?: (enumName: string) => Promise<readonly CompositeRef[]>
  /** Renames known up front — `--rename-table` / `--rename-column`. */
  renames?: RenameHints
  /**
   * Asked which dropped tables and columns are really renames, when the diff
   * has a drop and an add that could be one. Called first with table
   * candidates, then with column candidates (inside renamed tables too). What
   * it doesn't name is dropped. Without it, only `renames` and the
   * one-drop-one-add guess pair them.
   */
  askRenames?: (candidates: RenameCandidates) => Promise<RenameHints>
  /**
   * Told about each table or column the migration drops that could have been
   * a rename, when `askRenames` isn't given — so a non-interactive run can
   * still warn. `flag` is the `--rename-…` that would keep it.
   */
  onPossibleRename?: (drop: { what: string; flag: string }) => void
  /**
   * Told about each text-like column whose `.default()` looks like a function
   * call (`text().default('uuid()')`). On SQLite and MySQL it used to be
   * evaluated; it's a value now, as on Postgres, and `.defaultSql()` is SQL.
   */
  onCallShapedDefault?: (column: { table: string; column: string; value: string }) => void
}

/** What `generate()` did: whether it wrote a migration, where, and how many changes it holds. */
export interface GenerateResult {
  status: 'created' | 'no-changes'
  migrationDir?: string
  changeCount: number
  empty?: boolean
}

/**
 * Writes a migration for the changes between the last migration's snapshot
 * and the schema: what `kick db generate` runs. Each concurrent index change
 * gets a migration of its own. With `empty` or `typescript`, writes an empty
 * migration that carries the snapshot over.
 *
 * @see https://kickjs.app/guide/database/migrations#generating-a-migration
 */
export async function generate(opts: GenerateOptions): Promise<GenerateResult> {
  const migrationsAbs = path.resolve(opts.cwd, opts.config.migrationsDir)
  const { snapshot: prev, id: previousId } = await readLatestSnapshotEntry(
    migrationsAbs,
    opts.config.dialect,
  )

  if (opts.empty || opts.typescript) {
    return await writeMigration({
      opts,
      migrationsAbs,
      previousId,
      // Empty migrations don't change schema state — keep the prior snapshot
      // so the next diff-based generate stays consistent.
      target: prev,
      upBody: '',
      downBody: '',
      changeCount: 0,
      draft: false,
      empty: true,
      code: opts.typescript ? CODE_MIGRATION_TEMPLATE : undefined,
    })
  }

  const schemaAbs = path.resolve(opts.cwd, opts.config.schemaPath)
  // Fresh: a second generate() in the same process must see the edited schema.
  const schemaModule = await loadModule(schemaAbs, { fresh: true })
  const target = extractSnapshot(schemaModule, opts.config.dialect, { casing: opts.config.casing })
  const renames = await resolveRenames(prev, target, opts)
  const changes = diff(prev, target, renames)
  if (!opts.askRenames && opts.onPossibleRename)
    warnPossibleRenames(prev, target, changes, renames, opts.onPossibleRename)
  if (opts.onCallShapedDefault && target.dialect !== 'postgres') {
    for (const [table, t] of Object.entries(target.tables)) {
      for (const [column, c] of Object.entries(t.columns)) {
        if (
          c.default !== null &&
          !c.defaultSql &&
          !allowsExpressionDefault(c.type) &&
          (isFunctionCall(c.default) || /^(CURRENT_\w+|NULL)$/i.test(c.default))
        ) {
          opts.onCallShapedDefault({ table, column, value: c.default })
        }
      }
    }
  }

  if (changes.length === 0) {
    return { status: 'no-changes', changeCount: 0 }
  }

  await assertNoCompositeReferences(changes, opts.detectCompositeRefs)

  const dialect = opts.config.dialect
  // CONCURRENTLY can't run in a transaction, nor beside another statement
  // (Postgres runs a multi-statement query as one implicit transaction). So
  // each concurrent index change gets a migration of its own, after one
  // holding everything else; each migration records the schema as it leaves it.
  const concurrent = changes.filter(isConcurrentIndexChange)
  const rest = changes.filter((c) => !concurrent.includes(c))
  const stages = [
    ...(rest.length > 0 ? [{ changes: rest, pending: concurrent }] : []),
    ...concurrent.map((c, i) => ({ changes: [c], pending: concurrent.slice(i + 1) })),
  ]

  let from = prev
  let previous = previousId
  let result: GenerateResult | undefined
  for (const [n, { changes: stage, pending }] of stages.entries()) {
    const to = snapshotAfter(target, pending)
    result = await writeMigration({
      opts: n === 0 ? opts : withStageName(opts, n),
      migrationsAbs,
      previousId: previous,
      target: to,
      // up: from -> to. down: invert applied to to -> from.
      upBody: emitDdl(dialect, stage, from, to),
      downBody: emitDdl(dialect, invertChanges(stage), to, from),
      changeCount: stage.length,
      draft: hasAmbiguousReverse(stage),
      empty: false,
      transaction: isConcurrentIndexChange(stage[0]) ? false : undefined,
    })
    from = to
    previous = path.basename(result.migrationDir!)
  }
  return { ...result!, changeCount: changes.length }
}

function warnPossibleRenames(
  prev: SchemaSnapshot,
  target: SchemaSnapshot,
  changes: ChangeSet,
  { renames = {} }: DiffOptions,
  warn: NonNullable<GenerateOptions['onPossibleRename']>,
): void {
  const options = (to: string[]) => (to.length === 1 ? to[0] : `<${to.join('|')}>`)
  const candidates = findRenameCandidates(
    withTableRenames(prev, target, renames.tables ?? {}),
    target,
  )
  for (const c of candidates.tables) {
    if (!changes.some((x) => x.kind === 'dropTable' && snapshotTableName(x.table) === c.from))
      continue
    warn({ what: `table ${c.from}`, flag: `--rename-table ${c.from}=${options(c.to)}` })
  }
  for (const c of candidates.columns) {
    const dropped = changes.some(
      (x) => x.kind === 'dropColumn' && x.table === c.table && x.column.name === c.from,
    )
    if (!dropped) continue
    warn({
      what: `column ${c.table}.${c.from}`,
      flag: `--rename-column ${c.table}.${c.from}=${options(c.to)}`,
    })
  }
}

export async function resolveRenames(
  prev: SchemaSnapshot,
  target: SchemaSnapshot,
  opts: Pick<GenerateOptions, 'renames' | 'askRenames'>,
): Promise<DiffOptions> {
  const given = opts.renames ?? {}
  if (!opts.askRenames) return { renames: given }

  // A name a flag already claimed isn't offered again; a drop is only left
  // out when a flag named it or nothing is left for it to become.
  const tables = { ...given.tables }
  const claimedTables = new Set(Object.values(tables))
  const tableCandidates = findRenameCandidates(prev, target)
    .tables.filter((c) => !(c.from in tables))
    .map((c) => Object.assign(c, { to: c.to.filter((t) => !claimedTables.has(t)) }))
    .filter((c) => c.to.length > 0)
  if (tableCandidates.length > 0) {
    Object.assign(tables, (await opts.askRenames({ tables: tableCandidates, columns: [] })).tables)
  }

  const columns = { ...given.columns }
  const claimedColumns = new Set(
    Object.entries(columns).map(([key, to]) => `${key.slice(0, key.lastIndexOf('.'))}.${to}`),
  )
  const renamed = withTableRenames(prev, target, tables)
  const columnCandidates = findRenameCandidates(renamed, target)
    .columns.filter((c) => !(`${c.table}.${c.from}` in columns))
    .map((c) =>
      Object.assign(c, { to: c.to.filter((t) => !claimedColumns.has(`${c.table}.${t}`)) }),
    )
    .filter((c) => c.to.length > 0)
  if (columnCandidates.length > 0) {
    Object.assign(
      columns,
      (await opts.askRenames({ tables: [], columns: columnCandidates })).columns,
    )
  }
  return { renames: { tables, columns }, explicitRenames: true }
}

function isConcurrentIndexChange(c: Change): boolean {
  return (c.kind === 'addIndex' || c.kind === 'dropIndex') && c.index.concurrently === true
}

/**
 * `target` with the given concurrent index changes not yet applied: their
 * added indexes taken out, their dropped ones put back.
 */
function snapshotAfter(target: SchemaSnapshot, pending: Change[]): SchemaSnapshot {
  if (pending.length === 0) return target
  const tables = structuredClone(target.tables)
  // Undone latest first, so a rebuild (drop, then add, of one name) ends on the old index.
  for (const c of pending.toReversed()) {
    if (c.kind !== 'addIndex' && c.kind !== 'dropIndex') continue
    const t = tables[c.table]
    const others = t.indexes.filter((i) => i.name !== c.index.name)
    t.indexes = c.kind === 'addIndex' ? others : [...others, c.index]
  }
  return { ...target, tables }
}

/** A later migration from the same generate: one second on, so ids stay ordered. */
function withStageName(opts: GenerateOptions, n: number): GenerateOptions {
  const at = (opts.now?.() ?? new Date()).getTime() + n * 1000
  return { ...opts, name: `${opts.name}_concurrently_${n}`, now: () => new Date(at) }
}

interface WriteMigrationParams {
  opts: GenerateOptions
  migrationsAbs: string
  previousId: string | null
  target: SchemaSnapshot
  upBody: string
  downBody: string
  changeCount: number
  draft: boolean
  empty: boolean
  /** `false` runs the migration outside a transaction. */
  transaction?: false
  /** The `migration.ts` source, for a migration written in TypeScript. */
  code?: string
}

const CODE_MIGRATION_TEMPLATE = `import type { MigrationDb } from '@forinda/kickjs-db'

// Runs inside the migration's transaction. \`db\` is Kysely over the live
// schema — untyped on purpose, since the schema keeps changing after this
// migration is written.
export async function up(db: MigrationDb): Promise<void> {
  // await db.updateTable('users').set({ status: 'active' }).where('status', 'is', null).execute()
}

export async function down(db: MigrationDb): Promise<void> {
  // Reverse up(), or throw if it can't be.
}
`

/**
 * Immutable provenance banner for generated SQL files. Replaces the old
 * mutable `-- REVIEWED: false` marker — review state lives ONLY in
 * `meta.json` (which the integrity hash does not cover), so reviewing a
 * migration never invalidates its journal hash. The old marker invited
 * hand-edits that broke the hash with an opaque mismatch error.
 */
function generatedBanner(): string {
  return `-- Generated by @forinda/kickjs-db v${ownPackageVersion()} — review state lives in meta.json\n`
}

let cachedVersion: string | null = null
function ownPackageVersion(): string {
  if (cachedVersion) return cachedVersion
  // dist layout: dist/*.mjs → '../package.json'; source layout (vitest):
  // src/cli/generate.ts → '../../package.json'. Probe both.
  const here = path.dirname(fileURLToPath(import.meta.url))
  for (const rel of ['../package.json', '../../package.json']) {
    try {
      const pkg = JSON.parse(readFileSync(path.resolve(here, rel), 'utf8')) as {
        name?: string
        version?: string
      }
      if (pkg.name === '@forinda/kickjs-db' && pkg.version) {
        cachedVersion = pkg.version
        return cachedVersion
      }
    } catch {
      // keep probing
    }
  }
  cachedVersion = 'unknown'
  return cachedVersion
}

async function writeMigration(p: WriteMigrationParams): Promise<GenerateResult> {
  const id = formatId(p.opts.now?.() ?? new Date(), p.opts.name)
  const dir = path.join(p.migrationsAbs, id)
  await mkdir(dir, { recursive: true })

  const upHeader = generatedBanner()
  const upHint = p.code
    ? '-- Written in TypeScript: migration.ts runs instead of this file.\n'
    : p.empty
      ? '-- Empty migration — author SQL below (data migration, seed, etc).\n'
      : ''
  const upSql = upHeader + upHint + p.upBody + (p.upBody ? '\n' : '')
  await writeFile(path.join(dir, 'up.sql'), upSql, 'utf8')

  const downHeader = generatedBanner()
  const downDraft = p.draft
    ? '-- DRAFT: ambiguous reverses present (drop column / drop table / type change / enum value added or removed). Audit before applying.\n'
    : ''
  const downHint = p.code
    ? '-- Written in TypeScript: migration.ts runs instead of this file.\n'
    : p.empty
      ? '-- Empty migration — author the reverse SQL here.\n'
      : ''
  const downSql = downHeader + downDraft + downHint + p.downBody + (p.downBody ? '\n' : '')
  await writeFile(path.join(dir, 'down.sql'), downSql, 'utf8')

  await writeFile(path.join(dir, 'snapshot.json'), JSON.stringify(p.target, null, 2) + '\n', 'utf8')
  if (p.code) await writeFile(path.join(dir, 'migration.ts'), p.code, 'utf8')

  await writeFile(
    path.join(dir, 'meta.json'),
    JSON.stringify(
      {
        id,
        name: p.opts.name,
        createdAt: (p.opts.now?.() ?? new Date()).toISOString(),
        reviewed: false,
        dialect: p.opts.config.dialect,
        previousId: p.previousId,
        downIsDraft: p.draft,
        empty: p.empty,
        ...(p.transaction === false ? { transaction: false } : {}),
      },
      null,
      2,
    ) + '\n',
    'utf8',
  )

  // Append to _journal.json so the runner has the canonical applied-order
  // and integrity hash. Hash includes up + down + snapshot, so any later
  // hand-edit of those files will surface as a MigrationHashError at apply.
  const hash = await computeMigrationHash(dir)
  await appendJournalEntry(p.migrationsAbs, p.opts.config.dialect, {
    id,
    tag: p.opts.name,
    hash,
    createdAt: (p.opts.now?.() ?? new Date()).toISOString(),
  })

  return { status: 'created', migrationDir: dir, changeCount: p.changeCount, empty: p.empty }
}

interface LatestEntry {
  snapshot: SchemaSnapshot
  id: string | null
}

export async function readLatestSnapshotEntry(
  migrationsDir: string,
  dialect: Dialect,
): Promise<LatestEntry> {
  const empty: SchemaSnapshot = { version: 1, dialect, tables: {} }
  if (!existsSync(migrationsDir)) {
    return { snapshot: empty, id: null }
  }
  const entries = await readdir(migrationsDir)
  const dirs = entries.filter((e) => /^\d{8}_\d{6}_/.test(e)).toSorted()
  if (dirs.length === 0) {
    return { snapshot: empty, id: null }
  }
  const latest = dirs[dirs.length - 1]
  const file = path.join(migrationsDir, latest, 'snapshot.json')
  const snapshot = JSON.parse(await readFile(file, 'utf8')) as SchemaSnapshot
  return { snapshot, id: latest }
}

/**
 * M4.C gate. Walk the diff for `removeEnumValue` changes; if any are
 * present and the caller supplied a composite-detector, run it once
 * per enum and aggregate the references. Throws
 * `CompositeEnumReferenceError` when any references are found so the
 * operator restructures the composite before the migration is
 * committed to disk.
 */
async function assertNoCompositeReferences(
  changes: readonly Change[],
  detect: ((enumName: string) => Promise<readonly CompositeRef[]>) | undefined,
): Promise<void> {
  if (!detect) return
  const removals = changes.filter((c): c is RemoveEnumValue => c.kind === 'removeEnumValue')
  if (removals.length === 0) return

  const allRefs: CompositeRef[] = []
  // Detect once per distinct enum — multiple removals on the same enum
  // collapse into a single check; the caller probably batched them.
  const seen = new Set<string>()
  for (const r of removals) {
    if (seen.has(r.enum)) continue
    seen.add(r.enum)
    const refs = await detect(r.enum)
    allRefs.push(...refs)
  }
  if (allRefs.length > 0) {
    throw new CompositeEnumReferenceError(allRefs)
  }
}

function formatId(date: Date, name: string): string {
  const pad = (n: number) => n.toString().padStart(2, '0')
  const ts =
    date.getUTCFullYear().toString() +
    pad(date.getUTCMonth() + 1) +
    pad(date.getUTCDate()) +
    '_' +
    pad(date.getUTCHours()) +
    pad(date.getUTCMinutes()) +
    pad(date.getUTCSeconds())
  const slug = name.replace(/[^a-z0-9]+/gi, '_').toLowerCase()
  return `${ts}_${slug}`
}
