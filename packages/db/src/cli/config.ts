import path from 'node:path'
import { pathToFileURL } from 'node:url'
import type { Dialect } from '../snapshot/types'
import type { MigrationAdapter } from '../migrate/adapter'
import type { DriftBehavior, DriftIgnore } from '../migrate/drift'

export type MigrationAdapterFactory = () => MigrationAdapter | Promise<MigrationAdapter>

/**
 * The `db` block of `kick.config.ts`: where the schema and migrations live, the dialect, and how to connect.
 *
 * @see https://kickjs.app/guide/database/cli#config-fields
 */
export interface DbConfig {
  schemaPath: string
  migrationsDir: string
  /** Where `kick db seed` finds seed files. Default `db/seeds`. */
  seedsDir?: string
  dialect: Dialect
  /**
   * How `kick db migrate` reacts when the live DB has schema not recorded
   * in the migrations (someone ran DDL out of band): `'error'` (default —
   * refuse), `'warn'` (log + continue), `'ignore'` (skip the check). The
   * check is dialect-normalised, so SQLite/MySQL's lossy introspection
   * doesn't false-positive.
   */
  driftCheck?: DriftBehavior
  /** Tables and indexes drift leaves out, like runtime-created ones: `{ indexes: /^ix_e_/ }`. */
  driftIgnore?: DriftIgnore
  /** Let unreviewed migrations apply while `NODE_ENV === 'development'`. Default off. */
  allowUnreviewedInDev?: boolean
  /**
   * `'snake_case'`: migrations name tables and columns in snake_case while
   * the schema's keys stay camelCase. Pass the same `casing` to `createDbClient`.
   */
  casing?: 'snake_case'
  /**
   * The table migrations are recorded in (default `kick_migrations`) — for
   * the built-in Postgres adapter. An `adapter()` factory passes it itself:
   * `pgAdapter({ pool, migrationsTable })`.
   */
  migrationsTable?: string
  /** More migration folders, run with `migrationsDir` as one history. */
  migrationsDirs?: string[]
  /**
   * Postgres connection string for the built-in pgAdapter path. Read from
   * `db.connectionString` in kick.config.ts, or falls back to the
   * DATABASE_URL env var. The CLI uses this when no `adapter` factory is
   * provided.
   */
  connectionString?: string
  /**
   * Escape hatch: a factory returning a fully-constructed MigrationAdapter.
   * Takes precedence over `connectionString` when both are set. Use this
   * for non-default adapter wiring (custom pool, neon-serverless, etc).
   */
  adapter?: MigrationAdapterFactory
  /**
   * Schema- or database-per-tenant: the tenants, and the adapter for one —
   * what `kick db migrate latest --tenants` runs with.
   */
  tenants?: TenantsConfig
}

export interface TenantsConfig {
  /** Every tenant's id — typically read from the central database. */
  list: () => readonly string[] | Promise<readonly string[]>
  /** The migration adapter for one tenant (closed after it's migrated). */
  adapter: (tenantId: string) => MigrationAdapter | Promise<MigrationAdapter>
  /** Tenants migrated at once. Default 1. */
  concurrency?: number
}

/**
 * Loads a config file and returns part of its `db` block with defaults filled
 * in: `schemaPath` (`src/db/schema.ts`), `migrationsDir` (`db/migrations`),
 * `seedsDir` (`db/seeds`), `dialect` (Postgres) and `connectionString`
 * (`DATABASE_URL`), plus `adapter`, `driftCheck` and `driftIgnore` as given.
 * Other fields (`casing`, `migrationsTable`, `migrationsDirs`, `tenants`) are
 * not copied.
 */
export async function resolveDbConfig(opts: { configPath: string }): Promise<DbConfig> {
  const abs = path.resolve(opts.configPath)
  const mod = await import(pathToFileURL(abs).href)
  const cfg = mod.default ?? mod
  const db = cfg?.db ?? {}
  return {
    schemaPath: db.schemaPath ?? 'src/db/schema.ts',
    migrationsDir: db.migrationsDir ?? 'db/migrations',
    seedsDir: db.seedsDir ?? 'db/seeds',
    dialect: db.dialect ?? 'postgres',
    connectionString: db.connectionString ?? process.env.DATABASE_URL,
    adapter: db.adapter,
    driftCheck: db.driftCheck,
    driftIgnore: db.driftIgnore,
    allowUnreviewedInDev: db.allowUnreviewedInDev,
  }
}
