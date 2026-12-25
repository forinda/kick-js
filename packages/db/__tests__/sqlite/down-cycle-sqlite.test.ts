/** A down migration drops populated SQLite tables that reference each other. */
import { afterEach, beforeEach, expect, it } from 'vitest'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import Database from 'better-sqlite3'
import { generate, migrateDown, migrateLatest } from '@forinda/kickjs-db'
import { sqliteAdapter } from '@forinda/kickjs-db/sqlite'

const here = path.dirname(fileURLToPath(import.meta.url))
let dir: string

beforeEach(async () => {
  dir = await mkdtemp(path.join(here, '../fixtures/tmp-down-cycle-'))
})
afterEach(async () => {
  await rm(dir, { recursive: true, force: true })
})

it('rolls back two populated tables that reference each other', async () => {
  await writeFile(
    path.join(dir, 'schema.ts'),
    `import { integer, table } from '@forinda/kickjs-db'
export const a = table('a', { id: integer().primaryKey(), bId: integer().references(() => b.id) })
export const b = table('b', { id: integer().primaryKey(), aId: integer().references(() => a.id) })`,
  )
  const database = new Database(':memory:')
  database.pragma('foreign_keys = ON')
  const migrationsDir = path.join(dir, 'migrations')
  const config = {
    schemaPath: path.join(dir, 'schema.ts'),
    migrationsDir,
    dialect: 'sqlite' as const,
  }
  await generate({ name: 'init', config, cwd: dir })
  const opts = { adapter: sqliteAdapter({ database }), migrationsDir, requireReviewed: false }
  await migrateLatest(opts)
  database.exec(
    `INSERT INTO a VALUES (1, NULL); INSERT INTO b VALUES (1, 1); UPDATE a SET bId = 1;`,
  )

  await migrateDown(opts)

  const left = database
    .prepare(`SELECT name FROM sqlite_master WHERE type = 'table' AND name IN ('a', 'b')`)
    .all()
  expect(left).toEqual([])
})
