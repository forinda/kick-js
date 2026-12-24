/**
 * Result decoding walks a field as related rows only where `db.query` nested them (#1197). A column
 * that shares a relation's name, on another table or from a plain `selectFrom`, is left as stored.
 */
import { describe, expect, it } from 'vitest'
import Database from 'better-sqlite3'
import { sql } from 'kysely'
import {
  boolean,
  createDbClient,
  diff,
  emitSqlite,
  extractSnapshot,
  integer,
  json,
  text,
  relations,
  serial,
  table,
} from '@forinda/kickjs-db'
import { sqliteDialect } from '@forinda/kickjs-db/sqlite'

const users = table('users', { id: serial().primaryKey(), active: boolean() })
const pets = table('pets', { id: serial().primaryKey(), ownerId: integer(), active: boolean() })
const settings = table('settings', { id: serial().primaryKey(), pets: text() })
const userRelations = relations(users, ({ many }) => ({ pets: many(pets) }))
const petRelations = relations(pets, ({ one }) => ({
  owner: one(users, { fields: [pets.ownerId], references: [users.id] }),
}))
const defaultSchema = { users, pets, settings, userRelations, petRelations }

function make(schema: Record<string, unknown> = defaultSchema) {
  const database = new Database(':memory:')
  const empty = { version: 1 as const, dialect: 'sqlite' as const, tables: {} }
  const target = extractSnapshot(schema, 'sqlite')
  database.exec(emitSqlite(diff(empty, target), { from: empty, to: target }))
  return createDbClient({
    schema: schema as typeof defaultSchema,
    dialect: sqliteDialect({ database }),
  })
}

describe('relation keys on SQLite (#1197)', () => {
  it('leaves a column named like a relation as stored', async () => {
    const db = make()
    await db.insertInto('settings').values({ pets: '{"active":1,"count":3}' }).execute()
    const [row] = await db.selectFrom('settings').selectAll().execute()
    // Kysely's ParseJSONResultsPlugin still parses JSON-looking text; what matters is that the
    // relation walk didn't decode it as users' pets (that would turn active into true).
    expect(row!.pets).toEqual({ active: 1, count: 3 })
  })

  it('still decodes rows db.query nests, at every depth', async () => {
    const db = make()
    await db.insertInto('users').values({ active: true }).execute()
    await db.insertInto('pets').values({ ownerId: 1, active: false }).execute()
    const user = await db.query.users.findFirst({ with: { pets: { with: { owner: true } } } })
    expect(user).toEqual({
      id: 1,
      active: true,
      pets: [{ id: 1, ownerId: 1, active: false, owner: { id: 1, active: true } }],
    })
  })

  it('walks a relation even when another table has a json column of that name', async () => {
    const prefs = table('prefs', { id: serial().primaryKey(), pets: json() })
    const db = make({ users, pets, prefs, userRelations, petRelations })
    await db.insertInto('users').values({ active: true }).execute()
    await db.insertInto('pets').values({ ownerId: 1, active: false }).execute()
    const user = await db.query.users.findFirst({ with: { pets: true } })
    expect(user!.pets).toEqual([{ id: 1, ownerId: 1, active: false }])
  })

  it('decodes an aliased expression named like a relation as the column (review)', async () => {
    const prefs = table('prefs', { id: serial().primaryKey(), pets: json() })
    const db = make({ users, pets, prefs, userRelations, petRelations })
    await db
      .insertInto('prefs')
      .values({ pets: { active: 1 } })
      .execute()
    const [row] = await db.selectFrom('prefs').select(sql.ref('pets').as('pets')).execute()
    expect(row!.pets).toEqual({ active: 1 })
  })

  it('writes a json value that looks like a query node (review)', async () => {
    const prefs = table('prefs', { id: serial().primaryKey(), pets: json() })
    const db = make({ users, pets, prefs, userRelations, petRelations })
    await db
      .insertInto('prefs')
      .values({ pets: { kind: 'SelectionNode' } })
      .execute()
    const [row] = await db.selectFrom('prefs').selectAll().execute()
    expect(row!.pets).toEqual({ kind: 'SelectionNode' })
  })

  it('decodes findManyAndCount rows the same as findMany', async () => {
    const db = make()
    await db.insertInto('users').values({ active: true }).execute()
    await db.insertInto('pets').values({ ownerId: 1, active: false }).execute()
    const opts = { with: { pets: { with: { owner: true } } } } as const
    const { data, total } = await db.query.users.findManyAndCount(opts)
    expect(total).toBe(1)
    expect(data).toEqual(await db.query.users.findMany(opts))
    expect(data[0]!.pets[0]!.owner!.active).toBe(true)
  })
})
