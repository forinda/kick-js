/**
 * Result decoding walks a field as related rows only where `db.query` nested them (#1197). A column
 * that shares a relation's name, on another table or from a plain `selectFrom`, is left as stored.
 */
import { describe, expect, it } from 'vitest'
import Database from 'better-sqlite3'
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
})
