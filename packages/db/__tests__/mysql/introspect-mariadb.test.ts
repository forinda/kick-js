/**
 * Migration introspection on MariaDB (#1205): its `information_schema.STATISTICS` has no EXPRESSION
 * column, and it still reports integer display widths (`int(10) unsigned`).
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { MariaDbContainer, type StartedMariaDbContainer } from '@testcontainers/mariadb'
import { createPool, type Pool } from 'mysql2/promise'
import {
  bigint,
  boolean,
  checkDrift,
  diff,
  emitMysql,
  extractSnapshot,
  index,
  integer,
  introspectMysql,
  serial,
  table,
  unique,
  varchar,
} from '@forinda/kickjs-db'
import { mediumint, tinyint, unsigned } from '@forinda/kickjs-db/mysql'

const users = table(
  'users',
  {
    id: serial().primaryKey(),
    email: varchar(255).notNull(),
    org: integer().notNull(),
    hits: unsigned(integer()).notNull(),
    big: bigint({ mode: 'string' }),
    level: unsigned(tinyint()),
    bucket: mediumint(),
    active: boolean().notNull(),
  },
  (t) => ({
    email: unique('users_email').on(t.email),
    orgEmail: index('users_org_email').on(t.org, t.email),
  }),
)
const schema = { users }

let container: StartedMariaDbContainer
let pool: Pool

beforeAll(async () => {
  container = await new MariaDbContainer('mariadb:10.6').start()
  pool = createPool({ uri: container.getConnectionUri(), multipleStatements: true })
  const empty = { version: 1 as const, dialect: 'mysql' as const, tables: {} }
  const target = extractSnapshot(schema, 'mysql')
  await pool.query(emitMysql(diff(empty, target), { from: empty, to: target }))
}, 180_000)

afterAll(async () => {
  await pool?.end()
  await container?.stop()
})

describe('introspection on MariaDB (#1205)', () => {
  it('reads indexes and integer types back without drift', async () => {
    const live = await introspectMysql(pool as never, {})
    const { columns, indexes } = live.tables.users!
    expect(columns.hits!.type).toBe('int unsigned')
    expect(columns.active!.type).toBe('tinyint(1)')
    expect(indexes.map((i) => [i.name, i.columns, i.unique])).toEqual([
      ['users_email', ['email'], true],
      ['users_org_email', ['org', 'email'], false],
    ])
    await expect(checkDrift(live, extractSnapshot(schema, 'mysql'), 'error')).resolves.not.toThrow()
  })
})
