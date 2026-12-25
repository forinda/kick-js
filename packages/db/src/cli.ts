/**
 * `@forinda/kickjs-db/cli` — the database command tree as a mountable CLI
 * plugin + the building blocks for a standalone `kickjs-db` bin.
 *
 * Two ways to use it:
 *  1. **As a kickjs-cli plugin** — add `dbCliPlugin` to `kick.config.ts`
 *     `plugins: []`. The host CLI calls `register(program, ctx)` and the
 *     db config is read from `ctx.config.db` (already loaded — no re-parse).
 *  2. **Standalone** — the `kickjs-db` bin builds a commander program,
 *     resolves config from `kickjs-db.config.ts` (or a `kick.config.ts`
 *     `db` block), and calls {@link registerDbCommands} directly. Lets
 *     `npx kickjs-db migrate latest` work without installing kickjs-cli.
 *
 * @module @forinda/kickjs-db/cli
 */

import { existsSync } from 'node:fs'
import { writeFile } from 'node:fs/promises'
import path from 'node:path'
import type { Command } from 'commander'

import { defineCliPlugin, type KickCliPlugin } from '@forinda/kickjs-cli-kit'
import { kickDbTypegen } from './cli-typegen'
import { checkMigrations } from './cli/check'
import { runSeeds } from './cli/seed'
import { removeCasing } from './snapshot/casing'
import { askRenamesInTerminal, confirmInTerminal, parseRenameFlags } from './cli/renames'
import { remoteHost } from './cli/push-target'
import { loadModule } from './cli/load-module'
import { configFileOf, loadDbConfigFile } from './cli/load-config'

export { configFileOf, loadDbConfigFile, readConfigModule } from './cli/load-config'

/** Every folder the runner reads: `migrationsDir`, then `migrationsDirs`. */
function runDirs(config: DbConfig): string | string[] {
  return config.migrationsDirs?.length
    ? [config.migrationsDir, ...config.migrationsDirs]
    : config.migrationsDir
}

/** The folder holding a migration, among every folder the runner reads. */
function folderOf(config: DbConfig, id: string): string {
  const dirs = [config.migrationsDir, ...(config.migrationsDirs ?? [])]
  return dirs.find((d) => existsSync(path.join(d, id))) ?? config.migrationsDir
}

interface GenerateFlags {
  empty?: boolean
  ts?: boolean
  renameTable?: string[]
  renameColumn?: string[]
  interactive?: boolean
}

export { kickDbTypegen } from './cli-typegen'

import {
  detectCompositeReferences,
  generate,
  migrateLatest,
  migrateTenants,
  migrateUp,
  migrateDown,
  migrateRollback,
  migrateStatus,
  pushSchema,
  reviewMigration,
  renderSchemaSource,
  type CompositeQueryRunner,
  type DbConfig,
  type MigrationAdapter,
} from './index'
import type { Dialect } from './snapshot/types'
import type { MigrationAdapterFactory } from './cli/config'
import type { DriftBehavior, DriftIgnore } from './migrate/drift'

/**
 * Authoring shape for the db config — every field optional, defaults
 * applied by {@link resolveKickDbConfig}. This is the same shape as the
 * `db` block in `kick.config.ts`, so a config authored with
 * `defineKickDbConfig` drops straight into either place.
 */
export interface KickDbConfigInput {
  schemaPath?: string
  migrationsDir?: string
  /** Where `kick db seed` finds seed files. Default `db/seeds`. */
  seedsDir?: string
  dialect?: Dialect
  connectionString?: string
  adapter?: MigrationAdapterFactory
  /**
   * How `migrate` reacts to out-of-band schema (drift): `'error'`
   * (default), `'warn'`, or `'ignore'`. The check is dialect-normalised,
   * so SQLite/MySQL's lossy introspection doesn't false-positive.
   */
  driftCheck?: DriftBehavior
  /** Tables and indexes drift leaves out, like runtime-created ones: `{ indexes: /^ix_e_/ }`. */
  driftIgnore?: DriftIgnore
  /** Let unreviewed migrations apply while `NODE_ENV === 'development'`. Default off: review is always required. */
  allowUnreviewedInDev?: boolean
  /** `'snake_case'`: snake_case tables and columns under camelCase keys. Match the client's `casing`. */
  casing?: 'snake_case'
  /** The table migrations are recorded in. Default `kick_migrations`. */
  migrationsTable?: string
  /** Schema- or database-per-tenant: see `kick db migrate latest --tenants`. */
  tenants?: import('./cli/config').TenantsConfig
  /**
   * More migration folders, run with `migrationsDir` as one history ordered by
   * migration id — a package's own migrations, say. `generate` writes to
   * `migrationsDir`.
   */
  migrationsDirs?: string[]
}

/**
 * Identity helper for type inference — mirrors vite's `defineConfig`.
 * Use it in a standalone `kickjs-db.config.ts` (`export default
 * defineKickDbConfig({ ... })`) or as the value of `kick.config.ts`'s
 * `db` field. Both resolve through {@link resolveKickDbConfig}.
 */
export function defineKickDbConfig(cfg: KickDbConfigInput): KickDbConfigInput {
  return cfg
}

/**
 * Shallow-merge db configs, later wins (vite's `mergeConfig` spirit).
 * Lets a standalone `kickjs-db.config.ts` layer over a project's
 * `kick.config.ts` `db` block, or vice versa.
 */
export function mergeKickDbConfig(
  ...configs: (KickDbConfigInput | undefined)[]
): KickDbConfigInput {
  return Object.assign({}, ...configs.filter(Boolean))
}

/**
 * Apply defaults to a {@link KickDbConfigInput}, yielding a resolved {@link DbConfig}.
 * `envFallback: false` leaves `connectionString` unset rather than reading
 * `DATABASE_URL` — for a named `--config` file, which says its own connection.
 */
export function resolveKickDbConfig(
  block: KickDbConfigInput | undefined,
  opts: { envFallback?: boolean } = {},
): DbConfig {
  const db = block ?? {}
  const env = opts.envFallback === false ? undefined : process.env.DATABASE_URL
  return {
    schemaPath: db.schemaPath ?? 'src/db/schema.ts',
    migrationsDir: db.migrationsDir ?? 'db/migrations',
    seedsDir: db.seedsDir ?? 'db/seeds',
    dialect: db.dialect ?? 'postgres',
    connectionString: db.connectionString ?? env,
    adapter: db.adapter,
    driftCheck: db.driftCheck,
    driftIgnore: db.driftIgnore,
    allowUnreviewedInDev: db.allowUnreviewedInDev,
    casing: db.casing,
    migrationsTable: db.migrationsTable,
    migrationsDirs: db.migrationsDirs,
    tenants: db.tenants,
  }
}

/**
 * Resolve a MigrationAdapter from config:
 *  1. config.adapter() — explicit factory wins.
 *  2. config.connectionString — built-in pgAdapter path; dynamically
 *     imports `./pg` + `pg` so non-PG workflows don't pull pg.
 */
async function resolveAdapter(config: DbConfig): Promise<{
  adapter: MigrationAdapter
  cleanup: () => Promise<void>
}> {
  if (config.adapter) {
    const adapter = await config.adapter()
    return { adapter, cleanup: async () => adapter.close() }
  }
  if (!config.connectionString) {
    throw new Error(
      'kickjs-db: no adapter resolved — set db.connectionString (or DATABASE_URL), or supply a db.adapter() factory',
    )
  }
  const dialect = config.dialect ?? 'postgres'
  if (dialect !== 'postgres') {
    throw new Error(
      `kickjs-db: the built-in CLI adapter only supports postgres (dialect=${dialect}); supply a db.adapter() factory for other dialects`,
    )
  }
  // Dynamic import so we don't hard-require pg unless this path runs.
  const [{ pgAdapter }, pg] = await Promise.all([import('./pg'), import('pg')])
  const pool = new pg.default.Pool({ connectionString: config.connectionString })
  const adapter = pgAdapter({ pool, migrationsTable: config.migrationsTable })
  return {
    adapter,
    cleanup: async () => {
      await adapter.close()
      await pool.end()
    },
  }
}

interface PgQueryRunnerProbe {
  runner: CompositeQueryRunner
  cleanup: () => Promise<void>
}

/**
 * Resolve a pg-protocol query runner for the composite-type check at
 * `generate` time. Only fires for the built-in pgAdapter path
 * (dialect=postgres + connection string, no custom adapter factory).
 */
async function tryResolvePgQueryRunner(config: DbConfig): Promise<PgQueryRunnerProbe | null> {
  if (config.adapter) return null
  if ((config.dialect ?? 'postgres') !== 'postgres') return null
  if (!config.connectionString) return null

  const pg = await import('pg')
  const pool = new pg.default.Pool({ connectionString: config.connectionString })
  return { runner: pool, cleanup: async () => void (await pool.end()) }
}

function printStatusTable(status: Awaited<ReturnType<typeof migrateStatus>>): void {
  if (status.length === 0) {
    console.log('No migrations.')
    return
  }
  console.table(
    status.map((s) => ({
      id: s.id,
      state: s.state,
      batch: s.batch ?? '-',
      reviewed: s.reviewed,
      applied: s.appliedAt ?? '-',
    })),
  )
}

/** A config source — resolved lazily so each command reads fresh config. */
export type DbConfigResolver = () => DbConfig | Promise<DbConfig>

/**
 * Attach the db commands (`generate`, `migrate *`, `introspect`) onto a
 * commander command. `parent` is the command they hang off — the plugin
 * passes a `db` subcommand (so `kick db generate`), the standalone bin
 * passes the root program (so `kickjs-db generate`). `getConfig` supplies
 * the resolved {@link DbConfig} — under kickjs-cli from `ctx.config.db`,
 * standalone from `kickjs-db.config.ts`.
 */
export function registerDbCommands(parent: Command, fallback: DbConfigResolver): void {
  parent.option(
    '-c, --config <file>',
    'Db config file for this run, instead of the db block (or KICK_DB_CONFIG)',
  )
  // A named file replaces the config for the run: nothing of the db block
  // leaks in (its adapter() would beat the file's connectionString).
  const getConfig = async (): Promise<DbConfig> => {
    const file = configFileOf(parent.opts())
    if (!file) return fallback()
    const input = await loadDbConfigFile(file)
    // stderr: stdout stays the command's own output (`introspect --json`).
    console.error(`db config: ${file}`)
    // Not DATABASE_URL: an unset STAGING_URL in the file mustn't quietly
    // become whatever database DATABASE_URL points at.
    return resolveKickDbConfig(input, { envFallback: false })
  }
  parent
    .command('generate <name>')
    .description('Generate a new migration from schema diff')
    .option(
      '-e, --empty',
      'Skip schema diff and create an empty migration shell (data migration, seed, freeform SQL)',
    )
    .option(
      '--rename-table <old=new>',
      'Treat a dropped table as renamed (repeatable)',
      (v: string, all: string[] = []) => [...all, v],
    )
    .option(
      '--rename-column <table.old=new>',
      'Treat a dropped column as renamed (repeatable)',
      (v: string, all: string[] = []) => [...all, v],
    )
    .option('--no-interactive', "Don't ask which drops are renames, even in a terminal")
    .option(
      '--ts',
      'Write the migration in TypeScript — a migration.ts with up(db) / down(db) — for data changes that need code',
    )
    .action(async (name: string, opts: GenerateFlags) => {
      const cwd = process.cwd()
      const config = await getConfig()

      const probe = await tryResolvePgQueryRunner(config)
      const detectCompositeRefs = probe
        ? (enumName: string) => detectCompositeReferences(probe.runner, enumName)
        : undefined

      try {
        const renames = parseRenameFlags(opts.renameTable, opts.renameColumn)
        // Asked only in a terminal; in CI, name renames with the flags.
        const askRenames =
          opts.interactive !== false && process.stdin.isTTY ? askRenamesInTerminal : undefined
        const result = await generate({
          name,
          config,
          cwd,
          empty: opts.empty,
          typescript: opts.ts,
          detectCompositeRefs,
          renames,
          askRenames,
          onPossibleRename: askRenames
            ? undefined
            : (drop) =>
                console.warn(
                  `Warning: ${drop.what} will be dropped. If it was renamed, generate again with ` +
                    `${drop.flag} — the data goes with a drop.`,
                ),
          onCallShapedDefault: (d) =>
            console.warn(
              `Warning: ${d.table}.${d.column} has .default('${d.value}'), which is the text ` +
                `${d.value}, not a call — for SQL the database evaluates, use .defaultSql('${d.value}').`,
            ),
        })
        if (result.status === 'no-changes') {
          console.log('No schema changes detected.')
          return
        }
        if (result.empty) {
          console.log(
            opts.ts
              ? `Created migration ${result.migrationDir} (write up() and down() in migration.ts).`
              : `Created empty migration ${result.migrationDir} (author up.sql + down.sql).`,
          )
          return
        }
        const plural = result.changeCount === 1 ? '' : 's'
        console.log(
          `Created migration ${result.migrationDir} (${result.changeCount} change${plural}).`,
        )
      } finally {
        await probe?.cleanup()
      }
    })

  parent
    .command('check')
    .description(
      'Fail if the schema has changes no migration covers, or a migration is unreviewed or edited (no database needed — for CI)',
    )
    .action(async () => {
      const config = await getConfig()
      const r = await checkMigrations({ config, cwd: process.cwd() })
      if (r.unmigratedChanges > 0) {
        const plural = r.unmigratedChanges === 1 ? '' : 's'
        console.error(
          `The schema has ${r.unmigratedChanges} change${plural} no migration covers — run \`kick db generate <name>\`.`,
        )
      }
      for (const id of r.unreviewed) {
        console.error(`${id} is not reviewed — read it, then \`kick db migrate review ${id}\`.`)
      }
      for (const id of r.modified) {
        console.error(
          `${id} was edited after it was reviewed — review it again, or revert the edit.`,
        )
      }
      if (r.ok) console.log('Migrations are in step with the schema.')
      else process.exitCode = 1
    })

  parent
    .command('push')
    .description(
      'Make the database match the schema with no migration file — for prototyping; refused on a database with migrations applied',
    )
    .option(
      '--rename-table <old=new>',
      'Treat a dropped table as renamed (repeatable)',
      (v: string, all: string[] = []) => [...all, v],
    )
    .option(
      '--rename-column <table.old=new>',
      'Treat a dropped column as renamed (repeatable)',
      (v: string, all: string[] = []) => [...all, v],
    )
    .option('--no-interactive', "Don't ask about renames or data loss, even in a terminal")
    .option('--accept-data-loss', 'Apply changes that drop tables, columns or enum values')
    .option('-y, --yes', 'Push to a remote database without asking')
    .action(
      async (
        opts: Omit<GenerateFlags, 'empty' | 'ts'> & { acceptDataLoss?: boolean; yes?: boolean },
      ) => {
        const config = await getConfig()
        const interactive = opts.interactive !== false && process.stdin.isTTY
        // Push is for a prototyping database. A remote host is a hint it isn't one
        // (NODE_ENV is often unset in a shell, so it can't be the only guard).
        const remote = remoteHost(config.connectionString)
        if (remote && !opts.yes) {
          const ok = interactive
            ? await confirmInTerminal(
                `Push changes the database at ${remote} without a migration file. Continue?`,
              )
            : false
          if (!ok) {
            throw new Error(
              `kickjs-db: refusing to push to ${remote} — push is for a local prototyping database. Pass --yes if this is one.`,
            )
          }
        }
        const schema = await loadModule(path.resolve(process.cwd(), config.schemaPath), {
          fresh: true,
        })
        const { adapter, cleanup } = await resolveAdapter(config)
        try {
          const r = await pushSchema({
            adapter,
            schema,
            casing: config.casing,
            renames: parseRenameFlags(opts.renameTable, opts.renameColumn),
            askRenames: interactive ? askRenamesInTerminal : undefined,
            confirmDataLoss: opts.acceptDataLoss
              ? async () => true
              : interactive
                ? (losses) =>
                    confirmInTerminal(
                      `This loses data:\n${losses.map((l) => `  - ${l}`).join('\n')}\nApply it?`,
                    )
                : undefined,
          })
          const plural = r.changeCount === 1 ? '' : 's'
          console.log(
            r.status === 'no-changes'
              ? 'The database already matches the schema.'
              : `Pushed ${r.changeCount} change${plural}.`,
          )
        } finally {
          await cleanup()
        }
      },
    )

  parent
    .command('seed [names...]')
    .description(
      'Run the seed files in db/seeds (or only those named), in name order — no migration tracking, so make them safe to re-run',
    )
    .action(async (names: string[]) => {
      const config = await getConfig()
      const dir = path.resolve(process.cwd(), config.seedsDir ?? 'db/seeds')
      try {
        const { ran } = await runSeeds({ dir, names })
        console.log(
          ran.length === 0 ? `No seeds in ${dir}.` : `Ran ${ran.length} seed(s): ${ran.join(', ')}`,
        )
      } catch (err) {
        console.error(err instanceof Error ? err.message : String(err))
        process.exitCode = 1
      }
      // A seed imports the app's own client, whose pool would keep the
      // command alive; it's done, so exit once output is flushed.
      process.stderr.write('', () =>
        process.stdout.write('', () => process.exit(process.exitCode ?? 0)),
      )
    })

  // ── migrate runner subcommands ─────────────────────────────────────────
  const migrate = parent.command('migrate').description('Migration runner subcommands')

  migrate
    .command('latest')
    .description('Apply all pending migrations in a new batch')
    .option(
      '--confirm-enum-drop',
      'Allow migrations carrying the `-- KICK ENUM REMOVE` header to apply',
      false,
    )
    .option('--tenants', "Migrate every tenant's schema or database (the db config's tenants)")
    .action(async (opts: { confirmEnumDrop?: boolean; tenants?: boolean }) => {
      const config = await getConfig()
      if (opts.tenants) {
        if (!config.tenants) {
          throw new Error(
            'kick db migrate latest --tenants needs a `tenants: { list, adapter }` db config',
          )
        }
        const r = await migrateTenants({
          tenants: config.tenants.list,
          adapterFor: config.tenants.adapter,
          concurrency: config.tenants.concurrency,
          migrationsDir: runDirs(config),
          driftCheck: config.driftCheck,
          driftIgnore: config.driftIgnore,
          allowUnreviewedInDev: config.allowUnreviewedInDev,
          confirmEnumDrop: opts.confirmEnumDrop,
          onTenant: (t) =>
            console.log(
              t.error
                ? `✗ ${t.tenant}: ${t.error instanceof Error ? t.error.message : String(t.error)}`
                : `✓ ${t.tenant}: ${t.summary!.applied.length === 0 ? 'up to date' : t.summary!.applied.join(', ')}`,
            ),
        })
        console.log(`${r.results.length - r.failed.length} migrated, ${r.failed.length} failed`)
        if (r.failed.length > 0) process.exitCode = 1
        return
      }
      const { adapter, cleanup } = await resolveAdapter(config)
      try {
        const r = await migrateLatest({
          adapter,
          migrationsDir: runDirs(config),
          driftCheck: config.driftCheck,
          driftIgnore: config.driftIgnore,
          allowUnreviewedInDev: config.allowUnreviewedInDev,
          confirmEnumDrop: opts.confirmEnumDrop,
        })
        console.log(
          r.applied.length === 0
            ? 'No pending migrations.'
            : `Applied batch ${r.batch}: ${r.applied.join(', ')}`,
        )
      } finally {
        await cleanup()
      }
    })

  migrate
    .command('up')
    .description('Apply the next single pending migration, or every one up to --to')
    .option(
      '--to <migration>',
      'Apply pending migrations up to and including this one (id or name)',
    )
    .option(
      '--confirm-enum-drop',
      'Allow migrations carrying the `-- KICK ENUM REMOVE` header to apply',
      false,
    )
    .action(async (opts: { confirmEnumDrop?: boolean; to?: string }) => {
      const config = await getConfig()
      const { adapter, cleanup } = await resolveAdapter(config)
      try {
        const r = await migrateUp({
          adapter,
          migrationsDir: runDirs(config),
          driftCheck: config.driftCheck,
          driftIgnore: config.driftIgnore,
          allowUnreviewedInDev: config.allowUnreviewedInDev,
          confirmEnumDrop: opts.confirmEnumDrop,
          to: opts.to,
        })
        console.log(
          r.applied.length === 0
            ? 'No pending migrations.'
            : `Applied ${r.applied.join(', ')} (batch ${r.batch})`,
        )
      } finally {
        await cleanup()
      }
    })

  migrate
    .command('down')
    .description('Reverse the most recent applied migration, or every one after --to')
    .option(
      '--to <migration>',
      'Reverse every migration applied after this one (id or name), which stays',
    )
    .action(async (opts: { to?: string }) => {
      const config = await getConfig()
      const { adapter, cleanup } = await resolveAdapter(config)
      try {
        const r = await migrateDown({
          adapter,
          migrationsDir: runDirs(config),
          driftCheck: config.driftCheck,
          driftIgnore: config.driftIgnore,
          allowUnreviewedInDev: config.allowUnreviewedInDev,
          to: opts.to,
        })
        console.log(
          r.reversedAll.length > 0
            ? `Reversed ${r.reversedAll.join(', ')}.`
            : 'Nothing to reverse.',
        )
      } finally {
        await cleanup()
      }
    })

  migrate
    .command('rollback')
    .description('Reverse the entire last batch as a single unit, or with --all every migration')
    .option('--all', 'Reverse every applied migration, newest first')
    .action(async (opts: { all?: boolean }) => {
      const config = await getConfig()
      const { adapter, cleanup } = await resolveAdapter(config)
      try {
        const r = await migrateRollback({
          adapter,
          migrationsDir: runDirs(config),
          driftCheck: config.driftCheck,
          driftIgnore: config.driftIgnore,
          allowUnreviewedInDev: config.allowUnreviewedInDev,
          all: opts.all,
        })
        console.log(
          r.reversed.length === 0
            ? 'Nothing to roll back.'
            : opts.all
              ? `Rolled back every migration: ${r.reversed.join(', ')}`
              : `Rolled back batch ${r.batch}: ${r.reversed.join(', ')}`,
        )
      } finally {
        await cleanup()
      }
    })

  migrate
    .command('status')
    .description('Print applied + pending migrations')
    .action(async () => {
      const config = await getConfig()
      const { adapter, cleanup } = await resolveAdapter(config)
      try {
        printStatusTable(await migrateStatus({ adapter, migrationsDir: runDirs(config) }))
      } finally {
        await cleanup()
      }
    })

  migrate
    .command('unlock')
    .description(
      'Release the migration lock left by a run that was killed mid-migration (make sure none is running)',
    )
    .action(async () => {
      const config = await getConfig()
      const { adapter, cleanup } = await resolveAdapter(config)
      try {
        await adapter.releaseLock()
        console.log('Released the migration lock.')
      } finally {
        await cleanup()
      }
    })

  migrate
    .command('review <id>')
    .description('Mark a migration reviewed (flips meta.json; migrates legacy -- REVIEWED markers)')
    .action(async (id: string) => {
      // No adapter/DB needed — review only touches the migration files.
      const config = await getConfig()
      const r = await reviewMigration(folderOf(config, id), id)
      console.log(
        r.alreadyReviewed
          ? `${r.id} was already reviewed — recorded its current contents as reviewed.`
          : `Reviewed ${r.id} — it can now be applied.`,
      )
    })

  // ── kick db introspect ─────────────────────────────────────────────────
  parent
    .command('introspect')
    .description('Generate a TypeScript schema file from a live database')
    .option('--out <path>', 'Output file (defaults to db.schemaPath from config)')
    .option('--json', 'Print the raw SchemaSnapshot JSON to stdout instead of writing TS source')
    .action(async (opts: { out?: string; json?: boolean }) => {
      const config = await getConfig()
      const { adapter, cleanup } = await resolveAdapter(config)
      try {
        const snapshot = await adapter.introspect()
        if (opts.json) {
          console.log(JSON.stringify(snapshot, null, 2))
          return
        }
        const out = opts.out ?? config.schemaPath
        // With casing, the database's snake_case names become camelCase keys.
        const source = config.casing === 'snake_case' ? removeCasing(snapshot) : snapshot
        await writeFile(out, renderSchemaSource(source), 'utf8')
        const n = Object.keys(snapshot.tables).length
        console.log(`Wrote ${out} (${n} table${n === 1 ? '' : 's'}).`)
      } finally {
        await cleanup()
      }
    })
}

/**
 * Read the `db` block off a host CLI config object. The kit types
 * `ctx.config` as `unknown`; the db block is structurally a
 * {@link KickDbConfigInput}.
 */
function dbBlockOf(config: unknown): KickDbConfigInput | undefined {
  return (config as { db?: KickDbConfigInput } | null)?.db
}

/**
 * The database CLI plugin. Mount it in `kick.config.ts`:
 *
 * ```ts
 * import { defineConfig } from '@forinda/kickjs-cli'
 * import { dbCliPlugin } from '@forinda/kickjs-db/cli'
 *
 * export default defineConfig({ plugins: [dbCliPlugin] })
 * ```
 *
 * `kick db generate|migrate|introspect` then read config from the
 * `db` block of the same `kick.config.ts`.
 */
export const dbCliPlugin: KickCliPlugin = defineCliPlugin({
  name: 'kick/db',
  register(program, ctx) {
    const db = program.command('db').description('Database commands (kickjs-db)')
    registerDbCommands(db, () => resolveKickDbConfig(dbBlockOf(ctx.config)))
  },
  // Mounting the plugin also wires `.kickjs/types/kick__db.d.ts` generation
  // into `kick typegen` — db commands + db types from one opt-in plugin.
  typegens: [kickDbTypegen()],
})
