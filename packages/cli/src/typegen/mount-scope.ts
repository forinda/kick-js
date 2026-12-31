// The bootstrap-level base a module mount hangs its paths off.
//
// `kick typegen` cannot read `apiPrefix` or `defaultVersion` — they are
// bootstrap options, not statically scannable from a module file — so a
// mounted path is always emitted prefix-less. Two mounts that land under
// DIFFERENT bases therefore produce the same mounted path even though they
// can never collide at runtime (forinda/kick-js#1231):
//
//   { path: '/memes', prefix: false, version: false }  → /memes
//   { path: '/memes' }                                 → /api/v1/memes
//
// The base itself is unknown, but WHICH base a mount uses is declared right
// there in `routes()`. That declaration is this module's subject: routes are
// grouped by scope, so each scope gets its own flat map and a duplicate is
// only ever reported within one.

/** The mount options that decide a route's base, as written in `routes()`. */
export interface MountScopeOptions {
  /** `prefix: false` — mount outside `apiPrefix`. */
  prefix?: false
  /** `version: false` drops the `/v{n}` segment; a number overrides it. */
  version?: number | false
}

/**
 * A scope id: stable, comparable, and derived only from what `routes()`
 * declares. `'api'` is the default base (`apiPrefix` + `/v{defaultVersion}`)
 * and also what a route with no discoverable mount falls back to.
 */
export type MountScope =
  | 'api'
  | 'api-unversioned'
  | 'root-versioned'
  | 'root'
  | `api-v${number}`
  | `root-v${number}`

/** The default scope — `apiPrefix` + the app's default version segment. */
export const DEFAULT_MOUNT_SCOPE: MountScope = 'api'

/** Derive the scope id a mount's routes belong to. */
export function mountScopeOf(options: MountScopeOptions): MountScope {
  const rooted = options.prefix === false
  if (typeof options.version === 'number') {
    return rooted ? `root-v${options.version}` : `api-v${options.version}`
  }
  if (options.version === false) return rooted ? 'root' : 'api-unversioned'
  return rooted ? 'root-versioned' : 'api'
}

/**
 * The `KickRoutes` interface name a scope's flat map is emitted under.
 * `'api'` keeps the historical `Api` name (the typed client's `baseUrl`
 * carries exactly that base, so those routes stay where they were).
 */
export function mountScopeInterfaceName(scope: MountScope): string {
  switch (scope) {
    case 'api':
      return 'Api'
    case 'api-unversioned':
      return 'ApiUnversioned'
    case 'root-versioned':
      return 'RootVersioned'
    case 'root':
      return 'Root'
    default: {
      const apiVersioned = /^api-v(.+)$/.exec(scope)
      if (apiVersioned) return `ApiV${identifierSuffix(apiVersioned[1] as string)}`
      const rootVersioned = /^root-v(.+)$/.exec(scope)
      if (rootVersioned) return `RootV${identifierSuffix(rootVersioned[1] as string)}`
      // Unreachable for MountScope values; keeps the switch total.
      return 'Api'
    }
  }
}

/**
 * A version as an identifier fragment. `version` is typed `number | false`,
 * so `1.5` and `-1` are as legal as `2` and reach the runtime path intact.
 * Anything an identifier cannot hold becomes `_`, which keeps every distinct
 * version on its own interface — mapping an unexpected one back to `Api`
 * merged two bases into one declaration and skipped the duplicate check.
 */
function identifierSuffix(version: string): string {
  return version.replace(/[^0-9A-Za-z]/g, '_')
}

/** A human-readable description of the base a scope mounts under. */
export function mountScopeBaseDescription(scope: MountScope): string {
  switch (scope) {
    case 'api':
      return '{apiPrefix}/v{defaultVersion}'
    case 'api-unversioned':
      return '{apiPrefix}'
    case 'root-versioned':
      return '/v{defaultVersion}'
    case 'root':
      return 'the site root'
    default: {
      const apiVersioned = /^api-v(.+)$/.exec(scope)
      if (apiVersioned) return `{apiPrefix}/v${apiVersioned[1]}`
      const rootVersioned = /^root-v(.+)$/.exec(scope)
      if (rootVersioned) return `/v${rootVersioned[1]}`
      return '{apiPrefix}/v{defaultVersion}'
    }
  }
}
