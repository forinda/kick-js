import { describe, expect, it } from 'vitest'
import { dropPgDatabase } from '../../src/testing'

/** A client whose FORCE drop fails with `code`, recording every statement. */
function admin(code?: string) {
  const sent: string[] = []
  return {
    sent,
    async query(text: string) {
      sent.push(text)
      if (code && text.includes('WITH (FORCE)')) throw Object.assign(new Error('denied'), { code })
      return { rows: [] }
    },
  }
}

describe('dropPgDatabase (#1218)', () => {
  it('retries without FORCE when the role may not terminate a process (42501)', async () => {
    const client = admin('42501')
    await dropPgDatabase(client, 'kick_test_x')
    expect(client.sent).toEqual([
      'DROP DATABASE IF EXISTS "kick_test_x" WITH (FORCE)',
      'DROP DATABASE IF EXISTS "kick_test_x"',
    ])
  })

  it('drops with FORCE once when that works, and rethrows other errors', async () => {
    const ok = admin()
    await dropPgDatabase(ok, 'a')
    expect(ok.sent).toEqual(['DROP DATABASE IF EXISTS "a" WITH (FORCE)'])
    await expect(dropPgDatabase(admin('55006'), 'b')).rejects.toMatchObject({ code: '55006' })
  })
})
