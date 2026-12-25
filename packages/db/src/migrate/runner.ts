import { readlinkSync } from 'node:fs'
import { hostname } from 'node:os'
import { parseJournal, hashMigration, type JournalEntry } from './journal'
import {
  MigrationFailedError,
  MigrationLockError,
  MigrationHashError,
  UnreviewedMigrationError,
} from './errors'
import { checkDrift, type DriftBehavior, type DriftIgnore, type DriftLogger } from './drift'
import { enforceEnumDropGate } from './enum-drop-gate'
import { runCodeMigration } from './code-migration'
import { migrationFolders, type MigrationFolder, type MigrationsLocation } from './source'
import type { MigrationAdapter } from './adapter'
import type { SchemaSnapshot } from '../snapshot/types'

/**
 * Options for the migration runner (`migrateLatest()`, `migrateUp()`, `migrateDown()`, ...).
 *
 * @see https://kickjs.app/guide/database/migrations#running-migrations-from-code
 */
export interface RunnerOptions {
  adapter: MigrationAdapter
  /**
   * The migrations folder — or several, run as one history ordered by
   * migration id. Each keeps its own journal and snapshots. Bundled files
   * (`migrationFiles()`) work in place of a folder.
   */
  migrationsDir: MigrationsLocation
  /** When true, refuse to apply migrations whose meta.json.reviewed is false. Default true. */
  requireReviewed?: boolean
  /**
   * Let unreviewed migrations apply while `NODE_ENV === 'development'`. Off by
   * default: review is required everywhere unless the config opts in.
   */
  allowUnreviewedInDev?: boolean
  /** Owner string written into the lock table for diagnostics. */
  owner?: string
  /**
   * Seconds after which a lock nobody has refreshed is taken over. The runner
   * refreshes its lock every quarter of this while it works, so only a holder
   * that died (killed mid-migration, OOM) stops refreshing. Default 600; `0`
   * never takes a lock over — release one by hand with `kick db migrate unlock`.
   */
  lockStaleAfter?: number
  /** Drift detection mode. Default 'error'. */
  driftCheck?: DriftBehavior
  /** Tables and indexes the drift check leaves out — ones the app creates at runtime. */
  driftIgnore?: DriftIgnore
  /** Logger surface for drift warnings. Defaults to console. */
  log?: DriftLogger
  /**
   * Allow migrations carrying the `-- KICK ENUM REMOVE` header to
   * apply. Default `false`. CLI exposes via `--confirm-enum-drop`.
   */
  confirmEnumDrop?: boolean
}

/** What a forward run applied: the migration ids, and their batch (`null` when none ran). */
export interface AppliedSummary {
  applied: string[]
  batch: number | null
}

interface PreparedEntry {
  id: string
  tag: string
  hash: string
  /** The folder it lives in. */
  folder: MigrationFolder
}

interface LocatedEntry extends JournalEntry {
  folder: MigrationFolder
}

/** A migration's file — an error when it's missing. */
async function readRequired(folder: MigrationFolder, id: string, file: string): Promise<string> {
  const text = await folder.read(`${id}/${file}`)
  if (text === undefined)
    throw new Error(`kickjs-db: migration ${id} has no ${file} in ${folder.name}`)
  return text
}

async function readMeta(folder: MigrationFolder, id: string) {
  return JSON.parse(await readRequired(folder, id, 'meta.json')) as {
    reviewed?: boolean
    transaction?: boolean
  }
}

/** The hash of the migration as it is now. */
async function currentHash(folder: MigrationFolder, id: string): Promise<string> {
  return hashMigration(
    await readRequired(folder, id, 'up.sql'),
    await readRequired(folder, id, 'down.sql'),
    await readRequired(folder, id, 'snapshot.json'),
    (await folder.code(id))?.text,
  )
}

/**
 * Every journal entry across the migration folders, each with its folder.
 * One folder keeps its journal's order; several are merged by migration id,
 * which starts with its creation time.
 */
async function readJournals(
  migrationsDir: RunnerOptions['migrationsDir'],
  dialect: SchemaSnapshot['dialect'],
): Promise<LocatedEntry[]> {
  const folders = migrationFolders(migrationsDir)
  const seen = new Map<string, string>()
  const entries: LocatedEntry[] = []
  for (const folder of folders) {
    for (const e of parseJournal(await folder.read('_journal.json'), dialect).entries) {
      const other = seen.get(e.id)
      if (other) {
        throw new Error(`kickjs-db: migration ${e.id} is in both ${other} and ${folder.name}`)
      }
      seen.set(e.id, folder.name)
      entries.push({ ...e, folder })
    }
  }
  return folders.length > 1 ? entries.toSorted((a, b) => a.id.localeCompare(b.id)) : entries
}

/** The folder holding an applied migration. */
async function folderOf(id: string, opts: RunnerOptions): Promise<MigrationFolder> {
  const entry = (await readJournals(opts.migrationsDir, opts.adapter.dialect)).find(
    (e) => e.id === id,
  )
  if (!entry) throw new Error(`kickjs-db: migration ${id} is applied but in no migrations folder`)
  return entry.folder
}

/**
 * Where this process's pids mean something: the host, and on Linux its pid
 * namespace too — two containers can share a hostname but not pids. `null`
 * when the namespace can't be read, so no pid is trusted.
 */
function pidSpace(): string | null {
  if (process.platform !== 'linux') return hostname()
  try {
    return `${hostname()}:${readlinkSync('/proc/self/ns/pid')}`
  } catch {
    return null
  }
}

/**
 * The default lock owner: `<pid>@<pid space>@<time>`, so a later run in the
 * same pid space can tell whether the holder is still alive.
 */
function defaultOwner(): string {
  return `${process.pid}@${pidSpace() ?? hostname()}@${new Date().toISOString()}`
}

/**
 * True when `holder` is a default owner from this pid space whose process has
 * exited — a dev server stopped mid-migration. Anything else (a custom owner,
 * another host or container, a live process) is left to the lock's own rules.
 */
function heldByDeadProcess(holder: string): boolean {
  const match = /^(\d+)@([^@]+)@\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.exec(holder)
  const space = pidSpace()
  if (!match || space === null || match[2] !== space) return false
  try {
    process.kill(Number(match[1]), 0)
    return false
  } catch (err) {
    // EPERM: it exists, under another user.
    return (err as NodeJS.ErrnoException).code === 'ESRCH'
  }
}

/** Take the lock — releasing first one left by a process on this machine that has exited. */
async function acquire(
  opts: RunnerOptions,
  owner: string,
  staleAfter: number | undefined,
  recoverDead: boolean,
): Promise<boolean> {
  const { adapter } = opts
  if (await adapter.acquireLock(owner, staleAfter)) return true
  if (!recoverDead) return false
  const holder = await adapter.lockHolder?.()
  if (!holder || !heldByDeadProcess(holder)) return false
  ;(opts.log ?? console).warn(
    `kickjs-db: releasing the migration lock held by ${holder}, a process on this machine that has exited.`,
  )
  // Only that holder's: a run that took the lock meanwhile keeps it.
  await adapter.releaseLock(holder)
  return adapter.acquireLock(owner, staleAfter)
}

async function withLock<T>(opts: RunnerOptions, fn: () => Promise<T>): Promise<T> {
  const owner = opts.owner ?? defaultOwner()
  const staleAfter = opts.lockStaleAfter ?? 600
  if (!Number.isInteger(staleAfter) || staleAfter < 0) {
    throw new Error('kickjs-db: lockStaleAfter must be a whole number of seconds, 0 or more')
  }
  const { adapter } = opts
  const takeOver = staleAfter > 0 && adapter.refreshLock !== undefined
  // `lockStaleAfter: 0` means only `unlock` releases a lock — a dead holder's too.
  const got = await acquire(opts, owner, takeOver ? staleAfter : undefined, staleAfter > 0)
  if (!got) {
    throw new MigrationLockError(
      takeOver
        ? `Another process holds the migration lock and refreshed it within the last ${staleAfter}s. If none is running, it is taken over once that long has passed, or release it now with \`kick db migrate unlock\`.`
        : 'Another process holds the migration lock. If none is running — a deploy was killed mid-migration — release it with `kick db migrate unlock`.',
    )
  }
  // A heartbeat, so a long migration's lock never looks stale. A refresh that
  // fails is retried on the next beat; the migration itself carries on. One
  // that finds the lock gone means another run presumed this one dead.
  let lost = false
  const beat = takeOver
    ? setInterval(
        () => {
          void adapter.refreshLock!(owner).then(
            (held) => {
              if (held || lost) return
              lost = true
              ;(opts.log ?? console).warn(
                `kickjs-db: another run took over the migration lock (unrefreshed for ${staleAfter}s) while this one was still migrating. Raise lockStaleAfter if migrations run that long.`,
              )
            },
            () => {},
          )
        },
        Math.max(1, Math.floor(staleAfter / 4)) * 1000,
      )
    : undefined
  beat?.unref?.()
  try {
    return await fn()
  } finally {
    clearInterval(beat)
    // Only our own: a lock another run took over is theirs to release.
    await adapter.releaseLock(owner)
  }
}

/**
 * Verify pending entries. A reviewed migration must still match the hash
 * `review` recorded — an edit after review is refused (MigrationHashError).
 * An unreviewed one is refused when `requireReviewed` (UnreviewedMigrationError);
 * otherwise (`allowUnreviewedInDev` in development) it applies as it stands, edits included, and is
 * recorded with its current hash.
 */
async function verifyPending(pending: PreparedEntry[], requireReviewed: boolean): Promise<void> {
  for (const entry of pending) {
    const meta = await readMeta(entry.folder, entry.id)
    const actualHash = await currentHash(entry.folder, entry.id)
    if (meta.reviewed === true) {
      if (actualHash !== entry.hash) throw new MigrationHashError(entry.id, entry.hash, actualHash)
    } else if (requireReviewed) {
      throw new UnreviewedMigrationError(entry.id)
    } else {
      entry.hash = actualHash
    }
  }
}

async function applyEntry(entry: PreparedEntry, batch: number, opts: RunnerOptions): Promise<void> {
  const upSql = await readRequired(entry.folder, entry.id, 'up.sql')
  const meta = await readMeta(entry.folder, entry.id)
  const useTx = meta.transaction !== false

  // Enum-drop gate runs before any DB write so the runner can refuse
  // a destructive migration without partial application.
  enforceEnumDropGate(entry.id, upSql, opts.confirmEnumDrop ?? false)

  const record = {
    id: entry.id,
    name: entry.tag,
    hash: entry.hash,
    batch,
    direction: 'up' as const,
  }
  const { adapter } = opts
  try {
    const code = await entry.folder.code(entry.id)
    if (code) {
      await runCodeMigration(code, entry.id, 'up', adapter, useTx, { record })
      return
    }
    if (useTx && adapter.applyMigrationInTx) {
      // The row commits with the migration — a crash can't leave one without the other.
      await adapter.applyMigrationInTx(upSql, { record })
      return
    }
    if (useTx) {
      await adapter.applySqlInTx(upSql)
    } else {
      await adapter.applySqlNoTx(upSql)
    }
  } catch (err) {
    throw new MigrationFailedError(entry.id, err)
  }
  await adapter.recordApplied(record)
}

/** Review is required unless turned off, or skipped in development with `allowUnreviewedInDev`. */
function reviewRequired(opts: RunnerOptions): boolean {
  return (
    opts.requireReviewed ?? !(opts.allowUnreviewedInDev && process.env.NODE_ENV === 'development')
  )
}

async function runForward(opts: RunnerOptions, pending: PreparedEntry[]): Promise<AppliedSummary> {
  if (pending.length === 0) {
    return { applied: [], batch: null }
  }

  const requireReviewed = reviewRequired(opts)
  await verifyPending(pending, requireReviewed)

  const applied = await opts.adapter.listApplied()
  const nextBatch = (applied.length === 0 ? 0 : Math.max(...applied.map((r) => r.batch))) + 1

  const ids: string[] = []
  for (const entry of pending) {
    await applyEntry(entry, nextBatch, opts)
    ids.push(entry.id)
  }
  return { applied: ids, batch: nextBatch }
}

async function listPending(opts: RunnerOptions): Promise<PreparedEntry[]> {
  const entries = await readJournals(opts.migrationsDir, opts.adapter.dialect)
  const applied = await opts.adapter.listApplied()
  const appliedIds = new Set(applied.map((r) => r.id))
  // A migration the database has applied but no folder holds anymore: the
  // folders and the database disagree, so stop before building on that.
  const known = new Set(entries.map((e) => e.id))
  const missing = [...appliedIds].filter((id) => !known.has(id))
  if (missing.length > 0) {
    throw new Error(
      `kickjs-db: ${missing.join(', ')} ${missing.length === 1 ? 'is' : 'are'} applied but in no migrations folder — ` +
        `restore the folder, list every folder in migrationsDir (it takes an array), ` +
        `or remove the row from the migrations table if it was deleted on purpose`,
    )
  }
  return entries
    .filter((e) => !appliedIds.has(e.id))
    .map((e) => ({ id: e.id, tag: e.tag, hash: e.hash, folder: e.folder }))
}

function mergeSnapshots(a: SchemaSnapshot, b: SchemaSnapshot): SchemaSnapshot {
  const merged: SchemaSnapshot = { ...a, tables: { ...a.tables, ...b.tables } }
  if (a.enums || b.enums) merged.enums = { ...a.enums, ...b.enums }
  if (a.schemas || b.schemas)
    merged.schemas = [...new Set([...(a.schemas ?? []), ...(b.schemas ?? [])])].toSorted()
  return merged
}

async function maybeCheckDrift(opts: RunnerOptions): Promise<void> {
  const behavior = opts.driftCheck ?? 'error'
  if (behavior === 'ignore') return
  const applied = await opts.adapter.listApplied()
  if (applied.length === 0) return // nothing to compare against
  // The schema the migrations expect: per folder, the snapshot of its most
  // recently applied migration — merged when there are several folders, each
  // owning its own tables.
  const appliedIds = new Set(applied.map((r) => r.id))
  const latestPerDir = new Map<MigrationFolder, string>()
  for (const e of await readJournals(opts.migrationsDir, opts.adapter.dialect)) {
    if (appliedIds.has(e.id)) latestPerDir.set(e.folder, e.id)
  }
  let expected: SchemaSnapshot | undefined
  try {
    for (const [folder, id] of latestPerDir) {
      const snap = JSON.parse(await readRequired(folder, id, 'snapshot.json')) as SchemaSnapshot
      expected = expected ? mergeSnapshots(expected, snap) : snap
    }
  } catch {
    return // snapshot missing — diagnostic, not fatal here
  }
  if (!expected) return
  const live = await opts.adapter.introspect()
  await checkDrift(live, expected, behavior, opts.log, opts.driftIgnore)
}

/**
 * Applies every pending migration as one batch, under the migration lock.
 * Checks drift first, and refuses unreviewed or edited migrations as
 * `requireReviewed` says.
 *
 * @see https://kickjs.app/guide/database/migrations#running-migrations-from-code
 */
export async function migrateLatest(opts: RunnerOptions): Promise<AppliedSummary> {
  await opts.adapter.ensureMigrationTables()
  return withLock(opts, async () => {
    await maybeCheckDrift(opts)
    const pending = await listPending(opts)
    return runForward(opts, pending)
  })
}

/**
 * A migration named by its full id (`20261003_120000_add_users`) or its name
 * (`add_users`).
 */
function isNamed(id: string, name: string, target: string): boolean {
  return id === target || name === target
}

/**
 * Apply the next pending migration — or, with `to`, every pending one up to
 * and including that migration.
 */
export async function migrateUp(opts: RunnerOptions & { to?: string }): Promise<AppliedSummary> {
  await opts.adapter.ensureMigrationTables()
  return withLock(opts, async () => {
    await maybeCheckDrift(opts)
    const pending = await listPending(opts)
    if (opts.to === undefined) return runForward(opts, pending.slice(0, 1))
    const at = pending.findIndex((e) => isNamed(e.id, e.tag, opts.to!))
    if (at === -1) {
      throw new Error(`kickjs-db: no pending migration named '${opts.to}' to migrate up to`)
    }
    return runForward(opts, pending.slice(0, at + 1))
  })
}

/** What `migrateDown()` reversed. */
export interface ReversedSummary {
  /** The last migration reversed, or null when there was none. */
  reversed: string | null
  /** Every migration reversed, in the order it happened. */
  reversedAll: string[]
}

async function applyReverse(id: string, opts: RunnerOptions): Promise<void> {
  const folder = await folderOf(id, opts)
  const downSql = await readRequired(folder, id, 'down.sql')
  const meta = await readMeta(folder, id)
  const requireReviewed = reviewRequired(opts)
  if (requireReviewed && meta.reviewed !== true) {
    throw new UnreviewedMigrationError(id)
  }
  const useTx = meta.transaction !== false
  const { adapter } = opts
  const code = await folder.code(id)
  if (code) {
    await runCodeMigration(code, id, 'down', adapter, useTx, { remove: id })
    return
  }
  if (useTx && adapter.applyMigrationInTx) {
    await adapter.applyMigrationInTx(downSql, { remove: id })
    return
  }
  if (useTx) {
    await adapter.applySqlInTx(downSql)
  } else {
    await adapter.applySqlNoTx(downSql)
  }
  await adapter.removeApplied(id)
}

/**
 * Reverse the most recent migration — or, with `to`, every one applied after
 * that migration, which stays applied.
 */
export async function migrateDown(opts: RunnerOptions & { to?: string }): Promise<ReversedSummary> {
  await opts.adapter.ensureMigrationTables()
  return withLock(opts, async () => {
    const applied = await opts.adapter.listApplied()
    if (applied.length === 0) return { reversed: null, reversedAll: [] }
    // Sort by batch then appliedAt so 'most recent' is unambiguous even if
    // two migrations share a batch number (same `migrate latest` run).
    const sorted = [...applied].toSorted((a, b) =>
      a.batch !== b.batch
        ? a.batch - b.batch
        : // Applied in the same second (SQLite's resolution): the id says which ran first.
          a.appliedAt.localeCompare(b.appliedAt) || a.id.localeCompare(b.id),
    )
    let targets = sorted.slice(-1)
    if (opts.to !== undefined) {
      const at = sorted.findIndex((r) => isNamed(r.id, r.name, opts.to!))
      if (at === -1) {
        throw new Error(`kickjs-db: no applied migration named '${opts.to}' to migrate down to`)
      }
      targets = sorted.slice(at + 1)
    }
    const reversedAll: string[] = []
    for (const row of targets.toReversed()) {
      await applyReverse(row.id, opts)
      reversedAll.push(row.id)
    }
    return { reversed: reversedAll.at(-1) ?? null, reversedAll }
  })
}

/** What `migrateRollback()` reversed: the migration ids, and the batch. */
export interface RollbackSummary {
  reversed: string[]
  batch: number | null
}

/** One migration as `migrateStatus()` reports it: its state, batch and review state. */
export interface StatusEntry {
  id: string
  tag: string
  hash: string
  state: 'applied' | 'pending'
  batch: number | null
  appliedAt: string | null
  reviewed: boolean
}

/**
 * Lists every migration in the journal(s) with its state (applied or pending),
 * batch, applied time and review state. Creates the migrations tables if they
 * are missing; changes nothing else.
 *
 * @see https://kickjs.app/guide/database/cli#migrate-status
 */
export async function migrateStatus(
  opts: Pick<RunnerOptions, 'adapter' | 'migrationsDir'>,
): Promise<StatusEntry[]> {
  await opts.adapter.ensureMigrationTables()
  const journal = await readJournals(opts.migrationsDir, opts.adapter.dialect)
  const applied = await opts.adapter.listApplied()
  const byId = new Map(applied.map((r) => [r.id, r]))

  const entries: StatusEntry[] = []
  for (const e of journal) {
    const row = byId.get(e.id)
    let reviewed = false
    try {
      reviewed = (await readMeta(e.folder, e.id)).reviewed === true
    } catch {
      // Missing meta.json — treat as un-reviewed; the runner will refuse to
      // apply anyway. Don't fail status output for diagnostic purposes.
    }
    entries.push({
      id: e.id,
      tag: e.tag,
      hash: e.hash,
      state: row ? 'applied' : 'pending',
      batch: row?.batch ?? null,
      appliedAt: row?.appliedAt ?? null,
      reviewed,
    })
  }
  return entries
}

/** Reverse the last batch — or, with `all`, every applied migration. */
export async function migrateRollback(
  opts: RunnerOptions & { all?: boolean },
): Promise<RollbackSummary> {
  await opts.adapter.ensureMigrationTables()
  return withLock(opts, async () => {
    const applied = await opts.adapter.listApplied()
    if (applied.length === 0) return { reversed: [], batch: null }

    const lastBatch = Math.max(...applied.map((r) => r.batch))
    // Reverse-applied order so teardown matches dependencies (drop FK before
    // drop table etc).
    const targets = applied
      .filter((r) => opts.all || r.batch === lastBatch)
      .toSorted((a, b) =>
        a.batch !== b.batch
          ? a.batch - b.batch
          : // Applied in the same second (SQLite's resolution): the id says which ran first.
            a.appliedAt.localeCompare(b.appliedAt) || a.id.localeCompare(b.id),
      )
      .toReversed()

    const reversed: string[] = []
    for (const row of targets) {
      await applyReverse(row.id, opts)
      reversed.push(row.id)
    }
    return { reversed, batch: lastBatch }
  })
}
