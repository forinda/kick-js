/**
 * Runtime wire-up for `db.query.X.findMany({ with })`.
 *
 * `attachQueryNamespace` wraps a `KickDbClient` with a `query`
 * Proxy that materializes a `TableQueryNamespace` on first
 * property access. Each method (`findMany` / `findFirst` /
 * `findUnique`) builds a `CompiledQuery` via the dialect-specific
 * compiler, hands it to the underlying Kysely instance to execute,
 * and returns the rows.
 *
 * The compile + execute split keeps the compiler pure and testable
 * (snapshot SQL fixtures in `query-compile.test.ts`) while the
 * builder owns the I/O.
 */

/* eslint-disable @typescript-eslint/no-explicit-any */

import { abortStrategy } from '../client/wrap'
import type { CompiledQuery, Kysely } from 'kysely'
import type { ResolvedRelations } from './relations'
import type { CompileMode, CompilePgOptions } from './compile-pg'
import type { FindManyOptions, QueryNamespace, TableQueryNamespace } from './types'
import type { TableSnapshot } from '../snapshot/types'
import { RelationalQueryCancelledError } from './errors'
import { relationWalks } from '../client/codec-plugin'

/**
 * Dialect-specific compile function. PG ships `compilePg`;
 * SQLite ships `compileSqlite`; MySQL provides a stub that throws
 * `RelationalQueryNotSupportedError`. The signature matches
 * `compilePg` so swapping compilers is a one-line change.
 *
 * `tables` is the snapshot's table-by-name map; the compiler reads
 * each target's column list to emit explicit selections inside
 * `jsonArrayFrom` / `jsonObjectFrom` (SQLite requires it; PG
 * accepts either form).
 */
export type CompileFn = (
  qb: Kysely<any>,
  table: string,
  options: CompilePgOptions,
  relations: ResolvedRelations,
  tables: Record<string, TableSnapshot>,
  mode: CompileMode,
) => CompiledQuery | Promise<CompiledQuery>

/**
 * Build the per-table query namespace. The Proxy intercepts every
 * property access — adopters writing `db.query.users` get a fresh
 * namespace bound to that table name. The methods close over the
 * shared compiler + relations + tables + Kysely instance so each
 * call is independent.
 */
export function buildQueryNamespace<DB>(
  qb: Kysely<DB>,
  relations: ResolvedRelations,
  tables: Record<string, TableSnapshot>,
  compile: CompileFn,
): QueryNamespace<DB> {
  return new Proxy({} as QueryNamespace<DB>, {
    get(_target, prop) {
      if (typeof prop !== 'string') return undefined
      return makeTableNamespace(qb, prop as never, relations, tables, compile)
    },
  })
}

/** The read's signal: its own, its `timeoutMs`, or whichever fires first. */
function signalOf(opts: FindManyOptions | undefined): AbortSignal | undefined {
  if (opts?.timeoutMs === undefined) return opts?.signal
  const timer = AbortSignal.timeout(opts.timeoutMs)
  return opts.signal ? AbortSignal.any([opts.signal, timer]) : timer
}

function makeTableNamespace<DB, Table extends keyof DB & string>(
  qb: Kysely<DB>,
  table: Table,
  relations: ResolvedRelations,
  tables: Record<string, TableSnapshot>,
  compile: CompileFn,
): TableQueryNamespace<DB, Table> {
  return {
    async findMany(options?: unknown) {
      const opts = (options ?? {}) as FindManyOptions
      const signal = signalOf(opts)
      assertNotAlreadyAborted(signal)
      const compiled = await compile(
        qb as Kysely<any>,
        table,
        opts as CompilePgOptions,
        relations,
        tables,
        'many',
      )
      const rows = await execute(qb, compiled, signal, opts)
      return rows as never
    },

    async findFirst(options?: unknown) {
      const opts = (options ?? {}) as FindManyOptions
      const signal = signalOf(opts)
      assertNotAlreadyAborted(signal)
      const compiled = await compile(
        qb as Kysely<any>,
        table,
        opts as CompilePgOptions,
        relations,
        tables,
        'first',
      )
      const rows = await execute(qb, compiled, signal, opts)
      return (rows[0] ?? null) as never
    },

    async findManyAndCount(options?: unknown) {
      const opts = (options ?? {}) as FindManyOptions
      const signal = signalOf(opts)
      assertNotAlreadyAborted(signal)
      const compileAs = (mode: CompileMode) =>
        compile(qb as Kysely<any>, table, opts as CompilePgOptions, relations, tables, mode)
      const [many, count] = await Promise.all([compileAs('many'), compileAs('count')])
      const [rows, counted] = await Promise.all([
        execute(qb, many, signal, opts),
        execute(qb, count, signal, opts),
      ])
      // pg returns count(*) as a bigint string; SQLite and MySQL as a number.
      const total = Number((counted[0] as { total: number | string | bigint }).total)
      return { data: rows, total } as never
    },

    async findUnique(options: unknown) {
      const opts = options as FindManyOptions
      const signal = signalOf(opts)
      assertNotAlreadyAborted(signal)
      const compiled = await compile(
        qb as Kysely<any>,
        table,
        opts as CompilePgOptions,
        relations,
        tables,
        'unique',
      )
      const rows = await execute(qb, compiled, signal, opts)
      return (rows[0] ?? null) as never
    },
  } as unknown as TableQueryNamespace<DB, Table>
}

/**
 * Short-circuit before compile when the caller passes an already-
 * aborted signal — no SQL generated, no DB round trip.
 */
function assertNotAlreadyAborted(signal: AbortSignal | undefined): void {
  if (signal?.aborted) {
    throw new RelationalQueryCancelledError(signal.reason)
  }
}

/**
 * Execute a `CompiledQuery` through Kysely's executor. Goes through
 * the same path Kysely's `.execute()` would — events, plugins, and
 * connection pooling all keep working without bypassing the wrapper.
 *
 * When `signal` is supplied, threads it into Kysely's
 * `executeQuery(q, { signal, inflightQueryAbortStrategy: 'cancel query' })`:
 * on abort the query is cancelled on the server (Postgres
 * `pg_cancel_backend`, MySQL `KILL QUERY`) and Kysely rejects with an
 * AbortError-shaped error, mapped to `RelationalQueryCancelledError`.
 * Every client connection has a `cancelQuery` (a no-op on better-sqlite3,
 * which runs synchronously), so the strategy works on every dialect.
 */
/** Every relation key a `with` clause nests, at any depth. */
function withKeys(clause: FindManyOptions['with'], out = new Set<string>()): Set<string> {
  for (const [key, value] of Object.entries(clause ?? {})) {
    out.add(key)
    if (value && typeof value === 'object') withKeys((value as FindManyOptions).with, out)
  }
  return out
}

async function execute<DB>(
  qb: Kysely<DB>,
  compiled: CompiledQuery,
  signal: AbortSignal | undefined,
  opts: FindManyOptions,
): Promise<unknown[]> {
  // Tells the codec plugin which result keys hold related rows (see `relationWalks`).
  if (opts.with) relationWalks.set(compiled.queryId, withKeys(opts.with))
  try {
    const result = await (
      qb as unknown as {
        executeQuery: (
          q: CompiledQuery,
          opts?: {
            signal?: AbortSignal
            inflightQueryAbortStrategy?: 'cancel query' | 'ignore query'
          },
        ) => Promise<{ rows: unknown[] }>
      }
    ).executeQuery(
      compiled,
      signal ? { signal, inflightQueryAbortStrategy: abortStrategy(qb as Kysely<any>) } : undefined,
    )
    return result.rows
  } catch (err) {
    // Two paths to a cancellation diagnosis:
    //   1. The supplied signal is now aborted — Kysely 0.29 may
    //      throw the abort `reason` verbatim (string, custom value,
    //      or a DOMException), so we can't rely on the err shape.
    //      The signal state is the authoritative signal here.
    //   2. The driver/Kysely path returned an AbortError-shaped
    //      rejection without a kickjs-supplied signal (e.g. the
    //      caller wrapped their own AbortController upstream and
    //      didn't pass it to us — defensive fallback).
    if (signal?.aborted) {
      throw new RelationalQueryCancelledError(signal.reason ?? err)
    }
    if (isAbortError(err)) {
      throw new RelationalQueryCancelledError(err)
    }
    throw err
  }
}

/**
 * Recognise the AbortError shapes the supported dialect drivers
 * throw on cancellation. Kysely 0.29 normalises the spec DOMException
 * shape; the underlying drivers (pg, mysql2, better-sqlite3) carry
 * dialect-specific markers that we keep checking for in case Kysely's
 * normalisation drifts.
 *
 * - DOM standard / Kysely:   err.name === 'AbortError'
 * - node-postgres:           err.code === '57014' (query_canceled SQLSTATE)
 * - mysql2:                  err.code === 'EAGAIN_QUERY_INTERRUPTED'
 * - better-sqlite3:          err.code === 'SQLITE_INTERRUPT'
 */
function isAbortError(err: unknown): boolean {
  if (!(err instanceof Error)) return false
  if (err.name === 'AbortError') return true
  const code = (err as { code?: unknown }).code
  if (typeof code !== 'string') return false
  return code === '57014' || code === 'EAGAIN_QUERY_INTERRUPTED' || code === 'SQLITE_INTERRUPT'
}

/**
 * Type alias used by the client wrap to declare the optional `query`
 * field without importing every helper individually.
 */
export type AttachedQuery<DB> = QueryNamespace<DB>

/**
 * Per-options passthrough type — re-exported for contributors who
 * want to wrap the namespace (testing helpers, query loggers). Most
 * adopters never reach for this.
 */
export type AttachedFindManyOptions<DB, Table extends keyof DB & string> = FindManyOptions<
  DB,
  Table
>
