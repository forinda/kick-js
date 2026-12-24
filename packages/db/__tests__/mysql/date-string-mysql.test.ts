/** date({ mode: 'string' }) reads back the day written, whatever the pool's timezone (#1195). */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { sharedMysql, type SharedServer } from '../setup/shared-server'
import { createPool, type Pool } from 'mysql2/promise'
import {
  createDbClient,
  date,
  diff,
  emitMysql,
  extractSnapshot,
  integer,
  relations,
  serial,
  table,
} from '@forinda/kickjs-db'
import { mysqlDialect } from '@forinda/kickjs-db/mysql'

const people = table('people', { id: serial().primaryKey(), dob: date({ mode: 'string' }) })
const visits = table('visits', {
  id: serial().primaryKey(),
  personId: integer()
    .notNull()
    .references(() => people.id),
  day: date({ mode: 'string' }).notNull(),
})
const peopleRelations = relations(people, ({ many }) => ({ visits: many(visits) }))
const visitRelations = relations(visits, ({ one }) => ({
  person: one(people, { fields: [visits.personId], references: [people.id] }),
}))
const schema = { people, visits, peopleRelations, visitRelations }

let container: SharedServer
const pools: Pool[] = []
const pool = (timezone?: string) => {
  const p = createPool({
    uri: container.getConnectionUri(),
    multipleStatements: true,
    ...(timezone ? { timezone } : {}),
  })
  pools.push(p)
  return p
}

beforeAll(async () => {
  container = await sharedMysql()
  const empty = { version: 1 as const, dialect: 'mysql' as const, tables: {} }
  await pool().query(emitMysql(diff(empty, extractSnapshot(schema, 'mysql'))))
  await pool().query(
    "INSERT INTO people (dob) VALUES ('2015-03-02'); INSERT INTO visits (personId, day) VALUES (1, '2020-12-31');",
  )
}, 180_000)

afterAll(async () => {
  await Promise.all(pools.map((p) => p.end()))
  await container?.stop()
}, 60_000)

describe("date({ mode: 'string' }) on MySQL", () => {
  for (const timezone of [undefined, 'Z', '+05:00']) {
    it(`reads YYYY-MM-DD with timezone ${timezone ?? "'local'"}, top level and nested`, async () => {
      const db = createDbClient({ schema, dialect: mysqlDialect({ pool: pool(timezone) }) })
      expect((await db.selectFrom('people').select('dob').executeTakeFirstOrThrow()).dob).toBe(
        '2015-03-02',
      )
      const person = await db.query.people.findFirst({ with: { visits: true } })
      expect(person!.dob).toBe('2015-03-02')
      expect(person!.visits[0]!.day).toBe('2020-12-31')
      await db.insertInto('people').values({ dob: '1999-01-01' }).execute()
      const back = await db
        .selectFrom('people')
        .select('dob')
        .where('dob', '=', '1999-01-01')
        .executeTakeFirstOrThrow()
      expect(back.dob).toBe('1999-01-01')
      await db.deleteFrom('people').where('dob', '=', '1999-01-01').execute()
    })
  }
})
