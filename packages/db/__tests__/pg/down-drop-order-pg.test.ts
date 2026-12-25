/** #1209: a generated down.sql drops a child table before its parent, whatever the names. */
import { afterAll, beforeAll, expect, it } from 'vitest'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { sharedPostgres, type SharedServer } from '../setup/shared-server'
import pg from 'pg'
import { generate, migrateDown, migrateLatest } from '@forinda/kickjs-db'
import { pgAdapter } from '@forinda/kickjs-db/pg'

const here = path.dirname(fileURLToPath(import.meta.url))
let container: SharedServer
let pool: pg.Pool
let dir: string

beforeAll(async () => {
  container = await sharedPostgres()
  pool = new pg.Pool({ connectionString: container.getConnectionUri() })
  pool.on('error', () => {})
  dir = await mkdtemp(path.join(here, '../fixtures/tmp-down-drop-order-pg-'))
}, 120_000)

afterAll(async () => {
  await pool?.end()
  await container?.stop()
  if (dir) await rm(dir, { recursive: true, force: true })
}, 60_000)

it('rolls back a parent that sorts after its child', async () => {
  // The child's name sorts first, so it is created first and was dropped last.
  await writeFile(
    path.join(dir, 'schema.ts'),
    `import { table, uuid } from '@forinda/kickjs-db'
export const parent = table('zz_parent_1209', { id: uuid().primaryKey() })
export const child = table('aa_child_1209', {
  id: uuid().primaryKey(),
  parentId: uuid().notNull().references(() => parent.id),
})`,
  )
  const migrationsDir = path.join(dir, 'migrations')
  const config = {
    schemaPath: path.join(dir, 'schema.ts'),
    migrationsDir,
    dialect: 'postgres' as const,
  }
  await generate({ name: 'init', config, cwd: dir })
  const opts = { adapter: pgAdapter({ pool }), migrationsDir, requireReviewed: false }
  await migrateLatest(opts)
  await migrateDown(opts)
  const { rows } = await pool.query(
    `SELECT table_name FROM information_schema.tables WHERE table_name LIKE '%_1209'`,
  )
  expect(rows).toEqual([])
}, 60_000)
