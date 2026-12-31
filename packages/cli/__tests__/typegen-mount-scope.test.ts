import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path, { join } from 'node:path'

import { describe, expect, it } from 'vitest'

import { extractFileAst } from '../src/typegen/extract-ast'
import { mountScopeInterfaceName, mountScopeOf } from '../src/typegen/mount-scope'
import { renderRoutes } from '../src/typegen/render/routes'
import { extractModuleMounts, type DiscoveredRoute } from '../src/typegen/scanner'

// forinda/kick-js#1231 — `mountedPath` deliberately leaves the bootstrap
// `/api/v{n}` prefix out (it is not statically scannable), so a mount that
// declares `prefix: false` and one that takes the prefix can land on the
// same mounted path while never colliding at runtime. The flat route maps
// are keyed per mount scope so neither route is dropped.

const OUT = path.resolve('.kickjs/types/kick__routes.ts')

const route = (overrides: Partial<DiscoveredRoute>): DiscoveredRoute => ({
  controller: 'MemesController',
  method: 'list',
  httpMethod: 'GET',
  path: '/',
  pathParams: [],
  queryFilterable: null,
  querySortable: null,
  querySearchable: null,
  bodySchema: null,
  querySchema: null,
  paramsSchema: null,
  filePath: path.resolve('src/modules/memes/memes.controller.ts'),
  relativePath: 'modules/memes/memes.controller.ts',
  ...overrides,
})

describe('mountScopeOf', () => {
  it('maps the four declarable bases to distinct scopes', () => {
    expect(mountScopeOf({})).toBe('api')
    expect(mountScopeOf({ version: false })).toBe('api-unversioned')
    expect(mountScopeOf({ prefix: false })).toBe('root-versioned')
    expect(mountScopeOf({ prefix: false, version: false })).toBe('root')
  })

  it('keeps an explicit version override apart from the default version', () => {
    expect(mountScopeOf({ version: 2 })).toBe('api-v2')
    expect(mountScopeOf({ prefix: false, version: 2 })).toBe('root-v2')
    expect(mountScopeInterfaceName('api-v2')).toBe('ApiV2')
    expect(mountScopeInterfaceName('root-v2')).toBe('RootV2')
  })

  it('gives a version an identifier can not hold its own interface anyway', () => {
    // `version` is typed `number | false`, so these reach the runtime path.
    // Naming them `Api` merged unrelated bases into one declaration.
    expect(mountScopeInterfaceName(mountScopeOf({ version: 1.5 }))).toBe('ApiV1_5')
    expect(mountScopeInterfaceName(mountScopeOf({ prefix: false, version: -1 }))).toBe('RootV_1')
    expect(mountScopeInterfaceName(mountScopeOf({ version: 1.5 }))).not.toBe('Api')
  })
})

describe('extractModuleMounts — per-mount scope', () => {
  it('reads prefix/version off the object literal that declares the controller', () => {
    const source = `
      export class PagesModule implements AppModule {
        routes() {
          return [
            { path: '/', prefix: false, version: false, controller: PagesController },
            { path: '/memes', controller: MemesController },
            { path: '/health', prefix: false, controller: HealthController },
            { path: '/webhooks', version: false, controller: WebhooksController },
            { path: '/legacy', version: 2, controller: LegacyController },
          ]
        }
      }
    `
    expect(extractModuleMounts(source)).toEqual([
      { controller: 'PagesController', mountPath: '/', scope: 'root' },
      { controller: 'MemesController', mountPath: '/memes', scope: 'api' },
      { controller: 'HealthController', mountPath: '/health', scope: 'root-versioned' },
      { controller: 'WebhooksController', mountPath: '/webhooks', scope: 'api-unversioned' },
      { controller: 'LegacyController', mountPath: '/legacy', scope: 'api-v2' },
    ])
  })

  it('ignores a commented-out mount option', () => {
    const source = `
      export class MemesModule implements AppModule {
        routes() {
          return {
            path: '/memes',
            controller: MemesController,
            // prefix: false, version: false
          }
        }
      }
    `
    // A line that does not run must not move the route out of the API base.
    expect(extractModuleMounts(source)).toEqual([
      { controller: 'MemesController', mountPath: '/memes', scope: 'api' },
    ])
  })

  it('ignores a block-commented mount option but keeps `//` inside a path', () => {
    const source = `
      export class ProxyModule implements AppModule {
        routes() {
          return {
            path: '/proxy//upstream',
            /* prefix: false, */ version: false,
            controller: ProxyController,
          }
        }
      }
    `
    expect(extractModuleMounts(source)).toEqual([
      { controller: 'ProxyController', mountPath: '/proxy//upstream', scope: 'api-unversioned' },
    ])
  })

  it('reads a decimal version whole, not its leading digits', () => {
    const source = `
      export class HalfModule implements AppModule {
        routes() {
          return { path: '/half', version: 1.5, controller: HalfController }
        }
      }
    `
    expect(extractModuleMounts(source)).toEqual([
      { controller: 'HalfController', mountPath: '/half', scope: 'api-v1.5' },
    ])
  })

  it('does not let a nested object contribute a prefix field', () => {
    const source = `
      export class FlaggedModule implements AppModule {
        routes() {
          return { path: '/tasks', controller: TasksController, flags: { prefix: false } }
        }
      }
    `
    // `flags` is a nested literal — the mount itself declares no prefix.
    expect(extractModuleMounts(source)).toEqual([
      { controller: 'TasksController', mountPath: '/tasks', scope: 'api' },
    ])
  })
})

describe('extractFileAst — per-mount scope', () => {
  it('reads a mount scope from a defineModule routes() body', () => {
    const source = `
      import { defineModule } from '@forinda/kickjs'
      import { PagesController } from './pages.controller'
      import { MemesController } from './memes.controller'

      export default defineModule({
        routes: () => [
          { path: '/', prefix: false, version: false, controller: PagesController },
          { path: '/memes', controller: MemesController },
        ],
      })
    `
    const extract = extractFileAst(source, '/repo/src/modules/pages/pages.module.ts', '/repo')
    expect(extract?.moduleMounts).toEqual([
      { controller: 'PagesController', mountPath: '/', scope: 'root' },
      { controller: 'MemesController', mountPath: '/memes', scope: 'api' },
    ])
  })
})

describe('extractFileAst — a controller mounted twice', () => {
  it('records a scope per mount, not per controller', () => {
    const source = `
      import { DualController } from './dual.controller'

      export class DualModule {
        routes() {
          return [
            { path: '/pages', prefix: false, version: false, controller: DualController },
            { path: '/dual', controller: DualController },
          ]
        }
      }
    `
    const extract = extractFileAst(source, '/repo/src/modules/dual/dual.module.ts', '/repo')
    expect(extract?.moduleMounts).toEqual([
      { controller: 'DualController', mountPath: '/pages', scope: 'root' },
      { controller: 'DualController', mountPath: '/dual', scope: 'api' },
    ])
  })
})

describe('joinExtracts — a controller mounted under two bases', () => {
  it('keeps its default-scope routes in Api rather than following the first mount', async () => {
    // A controller mounted at the site root AND at the API base exists at
    // both at runtime. One scope per controller has to pick: picking the
    // first mount would drop the API endpoint out of `Api` and `kickRpc`,
    // where it was before mount scopes existed.
    const { scanProject } = await import('../src/typegen/scanner')
    const dir = await mkdtemp(join(tmpdir(), 'kick-mount-scope-'))
    try {
      await mkdir(join(dir, 'src/modules/dual'), { recursive: true })
      await writeFile(
        join(dir, 'src/modules/dual/dual.controller.ts'),
        `import { Controller, Get } from '@forinda/kickjs'
` +
          `@Controller()
` +
          `export class DualController {
` +
          `  @Get('/')
  list(ctx: any) { return ctx.json([]) }
` +
          `}
`,
      )
      await writeFile(
        join(dir, 'src/modules/dual/dual.module.ts'),
        `import { DualController } from './dual.controller'
` +
          `export class DualModule {
` +
          `  routes() {
` +
          `    return [
` +
          `      { path: '/pages', prefix: false, version: false, controller: DualController },
` +
          `      { path: '/dual', controller: DualController },
` +
          `    ]
` +
          `  }
` +
          `}
`,
      )
      const result = await scanProject({ root: join(dir, 'src'), cwd: dir })
      expect(result.routes).toHaveLength(1)
      expect(result.routes[0]?.mountScope).toBe('api')
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  })
})

describe('renderRoutes — one flat map per mount scope', () => {
  const pagesRoute = route({
    controller: 'PagesController',
    method: 'memesPage',
    filePath: path.resolve('src/modules/pages/pages.controller.ts'),
    relativePath: 'modules/pages/pages.controller.ts',
    path: '/memes',
    mountedPath: '/memes',
    mountScope: 'root',
  })
  const apiRoute = route({ mountedPath: '/memes', mountScope: 'api' })

  it('keeps both handlers when the same path sits under different bases', () => {
    const warnings: string[] = []
    const src = renderRoutes([pagesRoute, apiRoute], OUT, 'zod', {
      onWarn: (w) => warnings.push(w),
    })
    expect(warnings.filter((w) => w.includes('duplicate route'))).toEqual([])
    expect(src).toContain("'GET /memes': MemesController['list']")
    expect(src).toContain("'GET /memes': PagesController['memesPage']")
    expect(src).toContain('interface Root {')
  })

  it('still reports a real duplicate within one scope', () => {
    const warnings: string[] = []
    const src = renderRoutes(
      [
        apiRoute,
        route({
          controller: 'OtherController',
          method: 'also',
          filePath: path.resolve('src/modules/other/other.controller.ts'),
          relativePath: 'modules/other/other.controller.ts',
          mountedPath: '/memes',
          mountScope: 'api',
        }),
      ],
      OUT,
      'zod',
      { onWarn: (w) => warnings.push(w) },
    )
    expect(warnings.some((w) => w.includes('duplicate route'))).toBe(true)
    expect(src).not.toContain("OtherController['also']")
  })

  it('names the base a duplicate collided under', () => {
    const warnings: string[] = []
    renderRoutes(
      [
        pagesRoute,
        route({
          controller: 'OtherPagesController',
          method: 'also',
          filePath: path.resolve('src/modules/pages/other.controller.ts'),
          relativePath: 'modules/pages/other.controller.ts',
          mountedPath: '/memes',
          mountScope: 'root',
        }),
      ],
      OUT,
      'zod',
      { onWarn: (w) => warnings.push(w) },
    )
    expect(warnings.some((w) => w.includes('the site root'))).toBe(true)
    expect(warnings.some((w) => w.includes('KickRoutes.Root keeps'))).toBe(true)
  })

  it('emits Api even when every route mounts outside the API base', () => {
    const src = renderRoutes([pagesRoute], OUT, 'zod')
    expect(src).toContain('interface Api {')
  })

  it('names both scopes in the urlFor map but keeps non-API routes out of kickRpc', () => {
    const src = renderRoutes([pagesRoute, apiRoute], OUT, 'zod')
    expect(src).toContain("'PagesController.memesPage'")
    expect(src).toContain("'MemesController.list'")
    // kickRpc drives createRpc, whose URLs hang off the client's baseUrl —
    // a root-mounted route is not reachable from there.
    const rpc = src.slice(src.indexOf('export const kickRpc'))
    expect(rpc).toContain('memes:')
    expect(rpc).not.toContain('pages:')
  })
})
