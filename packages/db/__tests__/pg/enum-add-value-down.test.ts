/**
 * The down of an added enum value takes the value out again (#1222), and the
 * rename-recreate that removes a value survives a check constraint comparing
 * the column with a literal.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import pg from 'pg'
import { check, diff, emitPg, extractSnapshot, invertChanges, table, uuid } from '../../src/index'
import { pgEnum, policy } from '../../src/pg'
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
    DROP TABLE IF EXISTS "feeling", "allowed", "tagged" CASCADE;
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

  const fromScratch = (s: ReturnType<typeof extractSnapshot>) =>
    pool.query(emitPg(diff(extractSnapshot({}, 'postgres'), s)))

  it('the down covers enum array columns', async () => {
    const at = (...values: [string, ...string[]]) => {
      const mood = pgEnum('mood', ...values)
      const tagged = table('tagged', { id: uuid().primaryKey(), ks: mood().array().notNull() })
      return extractSnapshot({ mood, tagged }, 'postgres')
    }
    await fromScratch(at('a', 'b'))
    await pool.query(`INSERT INTO tagged (id, ks) VALUES (gen_random_uuid(), '{a,b}')`)
    const forward = diff(at('a', 'b'), at('a', 'b', 'c'))
    await pool.query(emitPg(forward))
    await pool.query(emitPg(invertChanges(forward)))
    expect(await labels()).toEqual(['a', 'b'])
    expect((await pool.query(`SELECT ks::text FROM tagged`)).rows).toEqual([{ ks: '{a,b}' }])
  })

  it('the down drops and restores a foreign key between enum columns', async () => {
    const at = (...values: [string, ...string[]]) => {
      const mood = pgEnum('mood', ...values)
      const allowed = table('allowed', { k: mood().primaryKey() })
      const feeling = table('feeling', {
        id: uuid().primaryKey(),
        k: mood()
          .notNull()
          .references(() => allowed.k),
      })
      return extractSnapshot({ mood, allowed, feeling }, 'postgres')
    }
    await fromScratch(at('a', 'b'))
    const forward = diff(at('a', 'b'), at('a', 'b', 'c'))
    await pool.query(emitPg(forward))
    await pool.query(emitPg(invertChanges(forward)))
    expect(await labels()).toEqual(['a', 'b'])
    const { rows } = await pool.query(
      `SELECT count(*)::int AS n FROM pg_constraint WHERE conrelid = 'feeling'::regclass AND contype = 'f'`,
    )
    expect(rows).toEqual([{ n: 1 }])
  })

  it('the down drops and restores a policy on the enum column', async () => {
    const at = (...values: [string, ...string[]]) => {
      const mood = pgEnum('mood', ...values)
      const feeling = table(
        'feeling',
        { id: uuid().primaryKey(), k: mood().notNull() },
        { constraints: () => ({ p: policy('not_b').using(`k <> 'b'`) }) },
      )
      return extractSnapshot({ mood, feeling }, 'postgres')
    }
    await fromScratch(at('a', 'b'))
    const forward = diff(at('a', 'b'), at('a', 'b', 'c'))
    await pool.query(emitPg(forward))
    await pool.query(emitPg(invertChanges(forward)))
    expect(await labels()).toEqual(['a', 'b'])
    const { rows } = await pool.query(
      `SELECT policyname FROM pg_policies WHERE tablename = 'feeling'`,
    )
    expect(rows).toEqual([{ policyname: 'not_b' }])
  })

  it('a removal restores a check as the next schema declares it', async () => {
    const at = (expression: string, ...values: [string, ...string[]]) => {
      const mood = pgEnum('mood', ...values)
      const feeling = table('feeling', { id: uuid().primaryKey(), k: mood().notNull() }, () => ({
        c: check('k_ck', expression),
      }))
      return extractSnapshot({ mood, feeling }, 'postgres')
    }
    // The prior check names the removed value, so it can't come back as it was.
    await fromScratch(at(`k <> 'c'`, 'a', 'b', 'c'))
    await pool.query(emitPg(diff(at(`k <> 'c'`, 'a', 'b', 'c'), at(`k <> 'b'`, 'a', 'b'))))
    expect(await labels()).toEqual(['a', 'b'])
    const { rows } = await pool.query(
      `SELECT pg_get_constraintdef(oid) AS def FROM pg_constraint WHERE conname = 'k_ck'`,
    )
    expect(rows[0].def).toContain(`'b'`)
  })

  it('a removal drops a check the next schema no longer has', async () => {
    const mood3 = pgEnum('mood', 'a', 'b', 'c')
    const prev = extractSnapshot(
      {
        mood: mood3,
        feeling: table('feeling', { id: uuid().primaryKey(), k: mood3().notNull() }, () => ({
          c: check('k_ck', `k <> 'c'`),
        })),
      },
      'postgres',
    )
    const mood2 = pgEnum('mood', 'a', 'b')
    const next = extractSnapshot(
      { mood: mood2, feeling: table('feeling', { id: uuid().primaryKey(), k: mood2().notNull() }) },
      'postgres',
    )
    await fromScratch(prev)
    await pool.query(emitPg(diff(prev, next)))
    expect(await labels()).toEqual(['a', 'b'])
    expect(await checks()).toEqual([])
  })

  it('a removal swaps the prior columns: dropped, renamed, and not the added ones', async () => {
    const mood3 = pgEnum('mood', 'a', 'b', 'c')
    const prev = extractSnapshot(
      {
        mood: mood3,
        feeling: table('feeling', {
          id: uuid().primaryKey(),
          gone: mood3(),
          old: mood3(),
        }),
      },
      'postgres',
    )
    const mood2 = pgEnum('mood', 'a', 'b')
    const next = extractSnapshot(
      {
        mood: mood2,
        feeling: table('feeling', { id: uuid().primaryKey(), renamed: mood2(), added: mood2() }),
      },
      'postgres',
    )
    await fromScratch(prev)
    await pool.query(
      emitPg(diff(prev, next, { renames: { columns: { 'feeling.old': 'renamed' } } })),
    )
    expect(await labels()).toEqual(['a', 'b'])
    const { rows } = await pool.query(
      `SELECT column_name FROM information_schema.columns WHERE table_name = 'feeling' ORDER BY 1`,
    )
    expect(rows.map((r) => r.column_name)).toEqual(['added', 'id', 'renamed'])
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
