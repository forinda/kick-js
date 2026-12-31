import { execFile } from 'node:child_process'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'

import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { generateTinkerScript } from '../src/commands/tinker'

// `kick tinker` writes a script, runs it under tsx and talks to a REPL, so the
// interesting behaviour is in the generated script rather than in the command
// wrapper. These tests run that script on plain node, against a stub
// `@forinda/kickjs` and `.mjs` entries, so they need neither tsx nor the
// framework built.

let dir: string

/** A stand-in for the framework: only what the script imports from it. */
async function writeStubFramework(root: string): Promise<void> {
  const pkg = join(root, 'node_modules', '@forinda', 'kickjs')
  await mkdir(pkg, { recursive: true })
  await writeFile(
    join(pkg, 'package.json'),
    JSON.stringify({
      name: '@forinda/kickjs',
      version: '0.0.0',
      type: 'module',
      main: 'index.mjs',
    }),
  )
  await writeFile(
    join(pkg, 'index.mjs'),
    `const instance = {
       registrations: new Map(),
       register(token, value) { this.registrations.set(token, value) },
       resolve(token) {
         if (!this.registrations.has(token)) throw new Error('No provider for ' + String(token))
         return this.registrations.get(token)
       },
     }
     export const Container = { getInstance: () => instance }
     export class Logger {}
     export class HttpException {}
     export const HttpStatus = { OK: 200 }
    `,
  )
  // reflect-metadata is imported for its side effect only.
  const reflect = join(root, 'node_modules', 'reflect-metadata')
  await mkdir(reflect, { recursive: true })
  await writeFile(
    join(reflect, 'package.json'),
    JSON.stringify({
      name: 'reflect-metadata',
      version: '0.0.0',
      type: 'module',
      main: 'index.mjs',
    }),
  )
  await writeFile(join(reflect, 'index.mjs'), 'export {}\n')
}

/** Runs the generated script on node, feeding `input` to its REPL. */
async function tinker(entry: string, input: string): Promise<string> {
  const script = join(dir, '.kick-tinker.mjs')
  await writeFile(script, generateTinkerScript(join(dir, entry), entry))
  const child = execFile('node', [script], { cwd: dir })
  child.stdin?.end(input)
  const { stdout, stderr } = await new Promise<{ stdout: string; stderr: string }>((resolve) => {
    let out = ''
    let err = ''
    child.stdout?.on('data', (c) => (out += c))
    child.stderr?.on('data', (c) => (err += c))
    child.on('close', () => resolve({ stdout: out, stderr: err }))
  })
  return stdout + stderr
}

beforeAll(async () => {
  dir = await mkdtemp(join(tmpdir(), 'kick-tinker-'))
  await writeStubFramework(dir)
}, 30_000)

afterAll(async () => {
  await rm(dir, { recursive: true, force: true })
})

describe('the generated tinker script', () => {
  it('stops bootstrap() from starting a server', () => {
    const script = generateTinkerScript('/app/src/index.ts', 'src/index.ts')
    expect(script).toContain("process.env.KICK_TINKER = '1'")
  })

  it('imports the entry by file URL, so a Windows path still resolves', () => {
    const script = generateTinkerScript('/app/src/index.ts', 'src/index.ts')
    expect(script).toContain(`await import('${pathToFileURL('/app/src/index.ts').href}')`)
  })

  it('prints the globals banner before starting the REPL', () => {
    // repl.start() writes its prompt at once, so a banner logged after it lands
    // beside the prompt: "kick>   Available globals:".
    const script = generateTinkerScript('/app/src/index.ts', 'src/index.ts')
    // Match the statements themselves: the comments beside them name both.
    const banner = script.indexOf("console.log('  Available globals:')")
    const start = script.indexOf('repl.start({ prompt:')
    expect(banner).toBeGreaterThan(-1)
    expect(start).toBeGreaterThan(-1)
    expect(banner).toBeLessThan(start)
  })
})

describe('kick tinker, run end to end', () => {
  it('exposes the container and resolve(), and resolves a registered service', async () => {
    await writeFile(
      join(dir, 'ok-entry.mjs'),
      `import { Container } from '@forinda/kickjs'
       Container.getInstance().register('GREETER', { greet: (n) => 'hello ' + n })
      `,
    )
    const out = await tinker(
      'ok-entry.mjs',
      'typeof container\nresolve("GREETER").greet("tinker")\n.exit\n',
    )
    expect(out).toContain("'object'")
    expect(out).toContain("'hello tinker'")
    expect(out).toContain('Goodbye!')
  }, 30_000)

  it('prints the banner on its own line, not beside the prompt', async () => {
    await writeFile(join(dir, 'quiet-entry.mjs'), 'export {}\n')
    const out = await tinker('quiet-entry.mjs', '.exit\n')
    expect(out).toContain('Available globals:')
    expect(out).not.toContain('kick>   Available globals:')
    expect(out.indexOf('Available globals:')).toBeLessThan(out.indexOf('kick>'))
  }, 30_000)

  it('names an entry failure whose error carries no message', async () => {
    // A bare `new TypeError()` has message '', and the old report was
    // `'  Warning: ' + err.message` — which said nothing at all.
    await writeFile(join(dir, 'empty-error-entry.mjs'), 'throw new TypeError()\n')
    const out = await tinker('empty-error-entry.mjs', '.exit\n')
    expect(out).toContain('empty-error-entry.mjs failed to load')
    expect(out).toContain('TypeError')
    expect(out).toContain('Container may be partially initialized')
  }, 30_000)

  it('reports a thrown non-Error too', async () => {
    await writeFile(join(dir, 'string-throw-entry.mjs'), "throw 'boom from the entry'\n")
    const out = await tinker('string-throw-entry.mjs', '.exit\n')
    expect(out).toContain('boom from the entry')
  }, 30_000)

  it('still starts the REPL after the entry fails', async () => {
    const out = await tinker('empty-error-entry.mjs', 'typeof container\n.exit\n')
    expect(out).toContain("'object'")
    expect(out).toContain('Goodbye!')
  }, 30_000)
})
