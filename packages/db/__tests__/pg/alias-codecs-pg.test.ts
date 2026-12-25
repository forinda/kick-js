/**
 * A column renamed in `select()` decodes with that column's codec, and a
 * selection aliased to another column's name doesn't take that column's codec (#1215).
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { sharedPostgres, type SharedServer } from '../setup/shared-server'
import pg from 'pg'
import { sql } from 'kysely'
import {
  bigint,
  createDbClient,
  date,
  diff,
  emitPg,
  extractSnapshot,
  table,
  uuid,
} from '@forinda/kickjs-db'
import { pgDialect } from '@forinda/kickjs-db/pg'

const invoice = table('invoice', {
  id: uuid().primaryKey().defaultRandom(),
  issued_on: date({ mode: 'string' }).notNull(),
  total: bigint({ mode: 'number' }).notNull(),
})
const schema = { invoice }

let container: SharedServer
let pool: pg.Pool

beforeAll(async () => {
  container = await sharedPostgres()
  pool = new pg.Pool({ connectionString: container.getConnectionUri() })
  pool.on('error', () => {})
  const empty = { version: 1 as const, dialect: 'postgres' as const, tables: {} }
  await pool.query(emitPg(diff(empty, extractSnapshot(schema, 'postgres'))))
}, 120_000)

afterAll(async () => {
  await pool?.end()
  await container?.stop()
}, 60_000)

beforeEach(async () => {
  await pool.query('DELETE FROM invoice')
  await pool.query(`INSERT INTO invoice (issued_on, total) VALUES ('2026-01-04', 500)`)
})

const client = () => createDbClient({ schema, dialect: pgDialect({ pool }) })

describe('aliased selections on Postgres', () => {
  it('decodes a renamed column like the column, and nothing else by its alias', async () => {
    const db = client()
    const row = await db
      .selectFrom('invoice')
      .select([
        'issued_on',
        'issued_on as day',
        'total',
        'invoice.total as amount',
        sql<string>`'x'`.as('total_label'),
      ])
      .executeTakeFirstOrThrow()
    expect(row).toMatchObject({ issued_on: '2026-01-04', day: '2026-01-04', total: 500 })
    expect(row.amount).toBe(500)

    // An alias that names another column: the selection's own column decides.
    const swapped = await db
      .selectFrom('invoice')
      .select(['issued_on as total', sql<string>`'500'`.as('issued_on')])
      .executeTakeFirstOrThrow()
    expect(swapped).toEqual({ total: '2026-01-04', issued_on: '500' })

    const returned = await db
      .updateTable('invoice')
      .set({ total: 600 })
      .returning(['total as amount'])
      .executeTakeFirstOrThrow()
    expect(returned.amount).toBe(600)
  }, 30_000)

  it('reads a key by the selection the driver keeps: the last one of that name', async () => {
    const db = client()
    const bare = await db
      .selectFrom('invoice')
      .select(['issued_on as total', 'total'])
      .executeTakeFirstOrThrow()
    expect(bare.total).toBe(500)
    const all = await db
      .selectFrom('invoice')
      .select('issued_on as total')
      .selectAll()
      .executeTakeFirstOrThrow()
    expect(all.total).toBe(500)
  }, 30_000)

  it("doesn't take a schema codec for a derived table's output name", async () => {
    const db = client()
    const derived = db.selectFrom('invoice').select(['id', 'issued_on as total']).as('s')
    const row = await db.selectFrom(derived).select('s.total as t').executeTakeFirstOrThrow()
    expect(typeof row.t).not.toBe('number')

    // A reference naming the schema table still decodes, next to a derived source.
    const joined = await db
      .selectFrom('invoice')
      .innerJoin(derived, 's.id', 'invoice.id')
      .select(['invoice.total as amount', 's.total as other'])
      .executeTakeFirstOrThrow()
    expect(joined.amount).toBe(500)
    expect(typeof joined.other).not.toBe('number')

    // `s.*` brings only `id` and `total` from `s`: an earlier `label` keeps its value.
    const star = await db
      .selectFrom(db.selectFrom('invoice').select('id').as('s'))
      .select(sql<string>`'label'`.as('total'))
      .selectAll('s')
      .executeTakeFirstOrThrow()
    expect(star.total).toBe('label')
  }, 30_000)

  it('keeps an alias decoded through sql.ref', async () => {
    const row = await client()
      .selectFrom('invoice')
      .select(sql.ref<number>('total').as('amount'))
      .executeTakeFirstOrThrow()
    expect(row.amount).toBe(500)
  }, 30_000)

  it("doesn't cross-decode clones of one builder run at once", async () => {
    const db = client()
    const base = db.selectFrom('invoice')
    const [renamed, plain] = await Promise.all([
      base.select('issued_on as total').executeTakeFirstOrThrow(),
      base.select('total').executeTakeFirstOrThrow(),
    ])
    expect(typeof renamed.total).not.toBe('number')
    expect([500, '500']).toContain(plain.total)

    // A clash across a clone that doesn't select the key is still a clash.
    const three = db.selectFrom('invoice')
    const [first, , third] = await Promise.all([
      three.select('issued_on as total').executeTakeFirstOrThrow(),
      three.select((eb) => eb.fn.countAll<number>().as('n')).executeTakeFirstOrThrow(),
      three.select('total').executeTakeFirstOrThrow(),
    ])
    expect(typeof first.total).not.toBe('number')
    expect([500, '500']).toContain(third.total)

    // Pages and their count share a builder; their keys don't clash, so both decode.
    const page = db.selectFrom('invoice')
    const [rows, [{ n }]] = await Promise.all([
      page.select(['issued_on as day', 'total']).execute(),
      page.select((eb) => eb.fn.countAll<number>().as('n')).execute(),
    ])
    expect(rows[0]).toEqual({ day: '2026-01-04', total: 500 })
    expect(Number(n)).toBe(1)
  }, 30_000)
})
