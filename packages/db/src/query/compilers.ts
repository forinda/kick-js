/**
 * Dispatch helper that selects the right relational-query compiler
 * for the runtime dialect detected by `createDbClient`. After M4.A.3
 * all three dialects ship real compilers — the throw-stub is
 * retired.
 *
 *   - PG     → `compilePg`     (kysely/helpers/postgres)
 *   - SQLite → `compileSqlite` (kysely/helpers/sqlite)
 *   - MySQL  → `compileMysql`  (kysely/helpers/mysql)
 */

import { compilePg } from './compile-pg'
import { compileSqlite } from './compile-sqlite'
import { sql } from 'kysely'
import { compileMariadb } from './compile-mariadb'
import { compileMysql } from './compile-mysql'
import type { CompileFn } from './builder'

/**
 * Pick a compiler by dialect tag. Used by `createDbClient` after it
 * detects the dialect from the Kysely instance's class name.
 */
export function pickCompiler(dialect: 'postgres' | 'sqlite' | 'mysql'): CompileFn {
  switch (dialect) {
    case 'postgres':
      return compilePg as CompileFn
    case 'sqlite':
      return compileSqlite as CompileFn
    case 'mysql':
      return compileMysql as CompileFn
  }
}

/**
 * MySQL or MariaDB, told apart by `select version()` on the first relational query and remembered for
 * the client. They need different JSON shapes — see `compile-mariadb.ts`. The probe runs on the
 * caller's connection (a transaction's, inside one), so it never waits on a second pool connection;
 * only the answer is cached, so a failed probe is simply asked again next time.
 */
export function mysqlCompiler(): CompileFn {
  let compile: CompileFn | undefined
  return async (...args) => {
    if (!compile) {
      const { rows } = await sql<{ v: string }>`select version() as v`.execute(args[0])
      compile = (/mariadb/i.test(rows[0]?.v ?? '') ? compileMariadb : compileMysql) as CompileFn
    }
    return compile(...args)
  }
}
