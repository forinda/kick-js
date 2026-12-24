import { describe, expect, it } from 'vitest'
import { renderEnvExample } from '../src/commands/env'

describe('renderEnvExample', () => {
  it('writes required variables bare, optional ones commented with their default', () => {
    const text = renderEnvExample({
      env: [
        { name: 'PORT', required: false, default: 3000, list: false },
        { name: 'SESSION_SECRET', required: true, description: 'Signs cookies', list: false },
      ],
      sections: [
        {
          prefix: 'DB',
          declaredBy: 'module DbModule',
          vars: [
            { name: 'DB_URL', required: true, list: false },
            { name: 'DB_REPLICAS', required: false, default: ['a', 'b'], list: true },
            { name: 'DB_TLS', required: false, list: false },
          ],
        },
      ],
    })
    expect(text).toContain(
      '# ── App env schema ──\n# PORT=3000\n# Signs cookies\nSESSION_SECRET=\n',
    )
    expect(text).toContain('# ── DB settings (declared by module DbModule) ──\nDB_URL=\n')
    expect(text).toContain('# comma-separated list\n# DB_REPLICAS=a,b\n# DB_TLS=\n')
    expect(text.endsWith('\n')).toBe(true)
    expect(text).not.toMatch(/\n\n\n/)
  })

  it('keeps multi-line descriptions and defaults inside comments', () => {
    const text = renderEnvExample({
      env: [
        {
          name: 'GREETING',
          required: false,
          default: 'hi\nthere',
          description: 'Shown on\nthe home page',
          list: false,
        },
      ],
      sections: [],
    })
    expect(text).toContain('# Shown on\n# the home page\n# GREETING="hi\\nthere"\n')
  })

  it('comments every variable of an optional section, noting the required ones', () => {
    const text = renderEnvExample({
      env: [],
      sections: [
        {
          prefix: 'SMTP',
          declaredBy: 'adapter MailAdapter',
          description: 'With MAIL_DRIVER=smtp.',
          optional: true,
          vars: [
            { name: 'SMTP_HOST', required: true, list: false },
            { name: 'SMTP_PORT', required: false, default: 587, list: false },
          ],
        },
      ],
    })
    expect(text).toContain(
      '# ── SMTP settings (optional, declared by adapter MailAdapter) ──\n' +
        '# With MAIL_DRIVER=smtp.\n' +
        '# required when used\n# SMTP_HOST=\n' +
        '# SMTP_PORT=587\n',
    )
  })

  it('omits the env block when there is no schema', () => {
    expect(renderEnvExample({ env: [], sections: [] })).not.toContain('App env schema')
  })
})

describe('withoutEnvFiles (#1187)', () => {
  it('turns dotenv off while the app is described, then restores the setting', async () => {
    const { withoutEnvFiles } = await import('../src/commands/env')
    process.env.KICKJS_ENV_FILE = '.env.ci'
    const seen = await withoutEnvFiles(async () => process.env.KICKJS_ENV_FILE)
    expect(seen).toBe('off')
    expect(process.env.KICKJS_ENV_FILE).toBe('.env.ci')
    delete process.env.KICKJS_ENV_FILE
  })

  it('restores an unset value, even when describing throws', async () => {
    const { withoutEnvFiles } = await import('../src/commands/env')
    delete process.env.KICKJS_ENV_FILE
    await expect(
      withoutEnvFiles(async () => {
        throw new Error('boom')
      }),
    ).rejects.toThrow('boom')
    expect('KICKJS_ENV_FILE' in process.env).toBe(false)
  })
})
