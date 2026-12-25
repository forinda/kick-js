/**
 * The down of an added enum value takes the value out again (#1222), and the
 * rename-recreate that removes a value survives a check constraint comparing
 * the column with a literal.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import pg from 'pg'
import { check, diff, emitPg, extractSnapshot, invertChanges, table, uuid } from '../../src/index'
import { pgEnum } from '../../src/dsl/columns/pg'
import { sharedPostgres, type SharedServer } from '../setup/shared-server'

let container: SharedServer
let pool: pg.Pool

beforeAll(async () => {
  container = await sharedPostgres()
  pool = new pg.Pool({
    host: container.getHost(),
    port: container.getMappedPort(5432),
    user: container.getUsername(),
    password: container.getPassword(),
    database: container.getDatabase(),
  })
  pool.on('error', () => {})
}, 90_000)

afterAll(async () => {
  await pool?.end()
  await container?.stop()
})

beforeEach(async () => {
  await pool.query(`
    DROP TABLE IF EXISTS "feeling" CASCADE;
    DROP TYPE IF EXISTS "mood" CASCADE;
    DROP TYPE IF EXISTS "mood__old" CASCADE;
  `)
})

function schema(...values: [string, ...string[]]) {
  const mood = pgEnum('mood', ...values)
  const feeling = table(
    'feeling',
    { id: uuid().primaryKey(), k: mood().notNull().default('a') },
    () => ({ c: check('k_not_b', `k <> 'b'`) }),
  )
  return extractSnapshot({ mood, feeling }, 'postgres')
}

const labels = async () =>
  (
    await pool.query<{ enumlabel: string }>(
      `SELECT enumlabel FROM pg_enum e JOIN pg_type t ON t.oid = e.enumtypid
       WHERE t.typname = 'mood' ORDER BY e.enumsortorder`,
    )
  ).rows.map((r) => r.enumlabel)

const checks = async () =>
  (
    await pool.query<{ conname: string }>(
      `SELECT conname FROM pg_constraint WHERE conrelid = 'feeling'::regclass AND contype = 'c'`,
    )
  ).rows.map((r) => r.conname)

describe('enum value changes against real PG', () => {
  it('the down of an added value removes it, keeping the check constraint', async () => {
    const prev = schema('a', 'b')
    const next = schema('a', 'b', 'c', 'd')
    await pool.query(emitPg(diff(extractSnapshot({}, 'postgres'), prev)))
    await pool.query(`INSERT INTO feeling (id, k) VALUES (gen_random_uuid(), 'a')`)

    const forward = diff(prev, next)
    await pool.query(emitPg(forward))
    expect(await labels()).toEqual(['a', 'b', 'c', 'd'])

    await pool.query(emitPg(invertChanges(forward)))
    expect(await labels()).toEqual(['a', 'b'])
    expect(await checks()).toEqual(['k_not_b'])
    const { rows } = await pool.query(`SELECT k FROM feeling`)
    expect(rows).toEqual([{ k: 'a' }])
  })

  it('the down fails while a row holds the added value', async () => {
    const prev = schema('a', 'b')
    const next = schema('a', 'b', 'c')
    await pool.query(emitPg(diff(extractSnapshot({}, 'postgres'), prev)))
    const forward = diff(prev, next)
    await pool.query(emitPg(forward))
    await pool.query(`INSERT INTO feeling (id, k) VALUES (gen_random_uuid(), 'c')`)

    await expect(pool.query(`BEGIN; ${emitPg(invertChanges(forward))}`)).rejects.toMatchObject({
      code: '22P02',
    })
    await pool.query('ROLLBACK')
    expect(await labels()).toEqual(['a', 'b', 'c'])
  })

  it('removing a value works with a check constraint on the column', async () => {
    const prev = schema('a', 'b', 'c')
    const next = schema('a', 'b')
    await pool.query(emitPg(diff(extractSnapshot({}, 'postgres'), prev)))
    await pool.query(emitPg(diff(prev, next)))
    expect(await labels()).toEqual(['a', 'b'])
    expect(await checks()).toEqual(['k_not_b'])
  })
})
