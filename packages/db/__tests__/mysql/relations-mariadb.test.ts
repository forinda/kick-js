/**
 * Relational queries on MariaDB (#1193): it has no `CAST(… AS JSON)` and won't let a derived table
 * reference the outer row, so `db.query` aggregates in the correlated subquery there instead.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { MariaDbContainer, type StartedMariaDbContainer } from '@testcontainers/mariadb'
import { createPool, type Pool } from 'mysql2/promise'
import {
  boolean,
  createDbClient,
  desc,
  diff,
  emitMysql,
  extractSnapshot,
  integer,
  primaryKey,
  relations,
  serial,
  table,
  text,
} from '@forinda/kickjs-db'
import { mysqlDialect } from '@forinda/kickjs-db/mysql'

const students = table('students', { id: serial().primaryKey(), name: text().notNull() })
const invoices = table('invoices', {
  id: serial().primaryKey(),
  studentId: integer()
    .notNull()
    .references(() => students.id),
  amount: integer().notNull(),
  paid: boolean().notNull(),
})
const lines = table('lines', {
  id: serial().primaryKey(),
  invoiceId: integer()
    .notNull()
    .references(() => invoices.id),
})
const tags = table('tags', { id: serial().primaryKey(), name: text().notNull() })
const studentTags = table(
  'student_tags',
  {
    studentId: integer()
      .notNull()
      .references(() => students.id),
    tagId: integer()
      .notNull()
      .references(() => tags.id),
  },
  (t) => ({ pk: primaryKey().on(t.studentId, t.tagId) }),
)
const studentRelations = relations(students, ({ many }) => ({
  invoices: many(invoices),
  tags: many(tags, { through: studentTags }),
}))
const invoiceRelations = relations(invoices, ({ one, many }) => ({
  student: one(students, { fields: [invoices.studentId], references: [students.id] }),
  lines: many(lines),
}))
const schema = { students, invoices, lines, tags, studentTags, studentRelations, invoiceRelations }

let container: StartedMariaDbContainer
let pool: Pool
const db = () => createDbClient({ schema, dialect: mysqlDialect({ pool }) })

beforeAll(async () => {
  container = await new MariaDbContainer('mariadb:10.6').start()
  pool = createPool({ uri: container.getConnectionUri(), multipleStatements: true })
  const empty = { version: 1 as const, dialect: 'mysql' as const, tables: {} }
  const target = extractSnapshot(schema, 'mysql')
  await pool.query(emitMysql(diff(empty, target), { from: empty, to: target }))
  await pool.query(`
    insert into students (name) values ('Ann'), ('Ben');
    insert into invoices (studentId, amount, paid) values (1, 10, 1), (1, 30, 0), (1, 20, 1);
    insert into \`lines\` (invoiceId) values (2), (2);
    insert into tags (name) values ('x');
    insert into student_tags (studentId, tagId) values (1, 1);
  `)
}, 180_000)

afterAll(async () => {
  await pool?.end()
  await container?.stop()
})

describe('relational queries on MariaDB (#1193)', () => {
  it('reads a to-many relation, ordered and limited, with a nested relation', async () => {
    const ann = await db().query.students.findFirst({
      where: (_s, eb) => eb('name', '=', 'Ann'),
      with: {
        invoices: {
          orderBy: (_i, eb) => desc(eb.ref('amount')),
          limit: 2,
          with: { lines: true },
        },
      },
    })
    expect(ann!.invoices.map((i) => [i.amount, i.paid, i.lines.length])).toEqual([
      [30, false, 2],
      [20, true, 0],
    ])
  })

  it('pages with an offset, and returns [] for no rows', async () => {
    const [ann, ben] = await db().query.students.findMany({
      orderBy: (_s, eb) => eb.ref('id'),
      with: { invoices: { orderBy: (_i, eb) => eb.ref('amount'), limit: 1, offset: 1 } },
    })
    expect(ann!.invoices.map((i) => i.amount)).toEqual([20])
    expect(ben!.invoices).toEqual([])
  })

  it('reads a to-one and a many-to-many relation', async () => {
    const invoice = await db().query.invoices.findFirst({
      where: (_i, eb) => eb('amount', '=', 30),
      with: { student: { with: { tags: true } } },
    })
    expect(invoice!.student).toEqual({ id: 1, name: 'Ann', tags: [{ id: 1, name: 'x' }] })
  })

  it('detects the server inside a transaction on a one-connection pool', async () => {
    const single = createPool({ uri: container.getConnectionUri(), connectionLimit: 1 })
    try {
      const client = createDbClient({ schema, dialect: mysqlDialect({ pool: single }) })
      const names = await client.transaction(async (tx) =>
        (await tx.query.students.findMany({ with: { invoices: true } })).map((s) => s.name),
      )
      expect(names.toSorted()).toEqual(['Ann', 'Ben'])
    } finally {
      await single.end()
    }
  }, 30_000)
})
