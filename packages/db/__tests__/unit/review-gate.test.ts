import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'

import { migrateLatest, MemoryMigrationAdapter } from '@forinda/kickjs-db'
import { seedMigration } from '../fixtures/seed-migration'

let dir: string

beforeEach(async () => {
  dir = await mkdtemp(path.join(tmpdir(), 'kickdb-review-'))
  await seedMigration(dir, '20260427_010000_a', 'a', { reviewed: false })
})

afterEach(async () => {
  vi.unstubAllEnvs()
  await rm(dir, { recursive: true, force: true })
})

const run = (extra: { allowUnreviewedInDev?: boolean } = {}) =>
  migrateLatest({ adapter: new MemoryMigrationAdapter(), migrationsDir: dir, ...extra })

describe('review gate', () => {
  it('refuses an unreviewed migration even with NODE_ENV=development', async () => {
    vi.stubEnv('NODE_ENV', 'development')
    await expect(run()).rejects.toMatchObject({ code: 'migration_unreviewed' })
  })

  it('allowUnreviewedInDev applies it in development', async () => {
    vi.stubEnv('NODE_ENV', 'development')
    await expect(run({ allowUnreviewedInDev: true })).resolves.toMatchObject({
      applied: ['20260427_010000_a'],
    })
  })

  it('allowUnreviewedInDev does nothing outside development', async () => {
    vi.stubEnv('NODE_ENV', 'production')
    await expect(run({ allowUnreviewedInDev: true })).rejects.toMatchObject({
      code: 'migration_unreviewed',
    })
  })
})
