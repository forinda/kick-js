/** boolean() reads back as a boolean (#1194), and a nullable timestamp stays nullable (#1192). */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { sharedMysql, type SharedServer } from '../setup/shared-server'
import { createPool, type Pool } from 'mysql2/promise'
import {
  boolean,
  createDbClient,
  diff,
  emitMysql,
  extractSnapshot,
  integer,
  relations,
  serial,
  table,
  text,
  timestamptz,
} from '@forinda/kickjs-db'
import { mysqlDialect } from '@forinda/kickjs-db/mysql'
import { sql } from 'kysely'

const owners = table('owners', {
  id: serial().primaryKey(),
  active: boolean().notNull().default(true),
  deletedAt: timestamptz(),
})
const pets = table('pets', {
  id: serial().primaryKey(),
  ownerId: integer()
    .notNull()
    .references(() => owners.id),
  name: text().notNull(),
  vaccinated: boolean(),
})
const ownerRelations = relations(owners, ({ many }) => ({ pets: many(pets) }))
const petRelations = relations(pets, ({ one }) => ({
  owner: one(owners, { fields: [pets.ownerId], references: [owners.id] }),
}))
const schema = { owners, pets, ownerRelations, petRelations }

let container: SharedServer
let pool: Pool

beforeAll(async () => {
  container = await sharedMysql()
  pool = createPool({
    host: container.getHost(),
    port: container.getPort(),
    user: 'root',
    password: container.getRootPassword(),
    database: container.getDatabase(),
    multipleStatements: true,
  })
  const empty = { version: 1 as const, dialect: 'mysql' as const, tables: {} }
  // MariaDB 10.6's default: a bare TIMESTAMP becomes NOT NULL DEFAULT '0000-00-00 00:00:00'.
  // One multi-statement query, so the SET and the DDL share a connection.
  await pool.query(
    'SET SESSION explicit_defaults_for_timestamp = OFF;\n' +
      emitMysql(diff(empty, extractSnapshot(schema, 'mysql'))),
  )
}, 180_000)

afterAll(async () => {
  await pool?.end()
  await container?.stop()
}, 60_000)

describe('MySQL booleans and nullable timestamps', () => {
  it('creates a nullable timestamp as NULL', async () => {
    const [rows] = await pool.query(
      "SELECT IS_NULLABLE AS n FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'owners' AND COLUMN_NAME = 'deletedAt'",
    )
    expect((rows as { n: string }[])[0]!.n).toBe('YES')
  })

  it('reads boolean() as true / false at the top level and in nested rows', async () => {
    const db = createDbClient({ schema, dialect: mysqlDialect({ pool }) })
    await db.insertInto('owners').values({}).execute()
    await db
      .insertInto('pets')
      .values([
        { ownerId: 1, name: 'Rex', vaccinated: true },
        { ownerId: 1, name: 'Tom', vaccinated: false },
        { ownerId: 1, name: 'Kit', vaccinated: null },
      ])
      .execute()

    const owner = await db.selectFrom('owners').selectAll().executeTakeFirstOrThrow()
    expect(owner.active).toBe(true)
    expect(owner.deletedAt).toBe(null)

    const found = await db.query.owners.findFirst({ with: { pets: true } })
    expect(found!.active).toBe(true)
    expect(Object.fromEntries(found!.pets.map((p) => [p.name, p.vaccinated]))).toEqual({
      Rex: true,
      Tom: false,
      Kit: null,
    })

    // An alias that only shares the boolean column's name keeps its value.
    const counted = await db
      .selectFrom('pets')
      .select(sql<number>`count(*)`.as('active'))
      .executeTakeFirstOrThrow()
    expect(counted.active).toBe(3)
    const renamed = await db
      .selectFrom('pets')
      .select('pets.ownerId as vaccinated')
      .executeTakeFirstOrThrow()
    expect(renamed.vaccinated).toBe(1)
    // The column itself, aliased to its own name, is still a boolean.
    const own = await db
      .selectFrom('owners')
      .select('owners.active as active')
      .executeTakeFirstOrThrow()
    expect(own.active).toBe(true)

    // Booleans are decoded only when every source is a schema table: a CTE, a derived table,
    // a UNION or raw SQL could put anything under the name.
    const viaCte = await db
      .with('p', (qb) => qb.selectFrom('pets').select('ownerId as active'))
      .selectFrom('p')
      .select('active')
      .executeTakeFirstOrThrow()
    expect(viaCte.active).toBe(1)
    const viaDerived = await db
      .selectFrom((qb) => qb.selectFrom('pets').select('ownerId as active').as('p'))
      .select('p.active')
      .executeTakeFirstOrThrow()
    expect(viaDerived.active).toBe(1)
    const viaUnion = await db
      .selectFrom('owners')
      .select('active')
      .union(db.selectFrom('pets').select('id as active'))
      .execute()
    expect(viaUnion.map((r) => r.active)).toContain(3)
    const raw = await sql<{ active: number }>`select ownerId as active from pets limit 1`.execute(
      db.qb,
    )
    expect(raw.rows[0]!.active).toBe(1)
    // A join between schema tables still decodes.
    const joined = await db
      .selectFrom('pets')
      .innerJoin('owners', 'owners.id', 'pets.ownerId')
      .select(['owners.active', 'pets.vaccinated'])
      .where('pets.name', '=', 'Rex')
      .executeTakeFirstOrThrow()
    expect(joined).toEqual({ active: true, vaccinated: true })

    const pet = await db.query.pets.findFirst({
      where: (_p, eb) => eb('name', '=', 'Tom'),
      with: { owner: true },
    })
    expect(pet!.vaccinated).toBe(false)
    expect(pet!.owner.active).toBe(true)
  })
})
