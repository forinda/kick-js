/**
 * Static scanner for KickJS decorated classes and DI tokens.
 *
 * Walks `src/**\/*.ts` (excluding tests and node_modules) and extracts:
 *
 * - Decorated classes (`@Service`, `@Controller`, `@Repository`, etc.)
 * - `createToken<T>('name')` definitions
 * - `@Inject('literal')` calls
 *
 * The output feeds the type generator, which emits `.kickjs/types/*.d.ts`
 * files used by the user's tsc to make `container.resolve()` and module
 * discovery type-safe.
 *
 * This is intentionally regex-based (not AST-based) to avoid the
 * ts-morph / typescript compiler dependency. Pattern from
 * `packages/vite/src/module-discovery.ts` which already uses regex
 * to detect `*.module.ts` exports.
 *
 * ## Collision detection
 *
 * Two classes with the same name across different files is a collision.
 * The scanner records all collisions in `ScanResult.collisions` so the
 * caller (generator) can decide whether to hard-error or auto-namespace.
 *
 * @module @forinda/kickjs-cli/typegen/scanner
 */

import type { Dirent } from 'node:fs'
import { readdir, readFile } from 'node:fs/promises'
import { dirname, join, relative, resolve, sep } from 'node:path'
import { ScanCache } from './scanner-cache'
import { extractFileAst } from './extract-ast'
import { DEFAULT_MOUNT_SCOPE, mountScopeOf, type MountScope } from './mount-scope'

/** Decorators that mark a class as DI-managed */
export const DECORATOR_NAMES = [
  'Service',
  'Controller',
  'Repository',
  'Injectable',
  'Component',
  'Module',
] as const

export type DecoratorName = (typeof DECORATOR_NAMES)[number]

/** A single discovered decorated class */
export interface DiscoveredClass {
  /** Class name (e.g., 'UserService') */
  className: string
  /** Decorator that marked it (e.g., 'Service') */
  decorator: DecoratorName
  /** Absolute file path */
  filePath: string
  /** Path relative to scan root, with forward slashes */
  relativePath: string
  /** True if exported as `default` */
  isDefault: boolean
}

/** A single route handler discovered on a controller class */
export interface DiscoveredRoute {
  /** Owning controller class name (e.g. 'UserController') */
  controller: string
  /** Handler method name on the controller (e.g. 'getUser') */
  method: string
  /** HTTP verb (uppercase) */
  httpMethod: 'GET' | 'POST' | 'PUT' | 'DELETE' | 'PATCH'
  /** Route path including parameter placeholders (e.g. '/:id/posts/:postId') */
  path: string
  /** URL path parameter names extracted from `:placeholder` segments */
  pathParams: string[]
  /**
   * Whitelisted query field names extracted from `@ApiQueryParams({...})`.
   * `null` means no `@ApiQueryParams` was found on this method (so the
   * generator emits an unconstrained `query` shape). An empty array means
   * the decorator existed but no fields could be statically extracted
   * (e.g. an opaque imported config).
   */
  queryFilterable: string[] | null
  querySortable: string[] | null
  querySearchable: string[] | null
  /**
   * Schema identifiers referenced from the route decorator's second arg
   * (e.g. `@Post('/', { body: createTaskSchema })`). `null` means no
   * such reference; the value carries the identifier and the resolved
   * import source (relative module path) if known.
   */
  bodySchema: SchemaRef | null
  querySchema: SchemaRef | null
  paramsSchema: SchemaRef | null
  /**
   * Declared response contract from the route decorator
   * (`@Get('/', { response: schema })`). When present it WINS over
   * return-type inference in the emitted `response` field — and the same
   * declaration drives the Swagger success-response schema.
   */
  responseSchema?: SchemaRef | null
  /** Absolute file path of the controller */
  filePath: string
  /** Path relative to scan root, with forward slashes */
  relativePath: string
  /**
   * True when the controller class is `export default` — the response
   * typegen hoists `import type { default as _Cn }` instead of a named
   * import. Optional so regex-path extraction and old fixtures stay valid.
   */
  controllerIsDefaultExport?: boolean
  /**
   * Module-mount-joined path (`/tasks/:id` for a controller mounted at
   * `/tasks` with `@Get('/:id')`). Excludes the bootstrap `/api/v{n}`
   * prefix (not statically scannable). The KickRoutes.Api flat map keys
   * on this — the bare `path` would collide across controllers and 404
   * against real URLs. Optional for old fixtures; falls back to `path`.
   */
  mountedPath?: string
  /**
   * The bootstrap-level base this route's mount hangs off, declared by the
   * mount's `prefix` / `version` fields (forinda/kick-js#1231). `mountedPath`
   * leaves that base out, so two routes under DIFFERENT bases can share a
   * mounted path while never colliding at runtime — the flat route maps are
   * keyed per scope for exactly that reason. Optional for old fixtures;
   * absent means the default `{apiPrefix}/v{defaultVersion}` base.
   */
  mountScope?: MountScope
  /**
   * Every decorator applied to this route's method or its controller
   * class, minus the HTTP verb decorators. Unclassified on purpose — the
   * join phase decides which are context contributors, which are known
   * framework decorators, and which are unrecognised (and therefore make
   * the route's key set unprovable).
   */
  appliedDecorators?: DecoratorRef[]
  /**
   * Union of context keys proven populated for this route, or `null` when
   * completeness could not be established. `null` is emitted as `string`
   * (no narrowing) — never as an empty union, which would wrongly reject
   * every `ctx.require()` call on the route.
   */
  contextKeys?: string[] | null
}

/**
 * Contributor bindings collected from one registration site — a module's
 * `contributors()` hook, or an app-level `contributors: [...]` option.
 */
export interface ContributorRefSet {
  refs: DecoratorRef[]
  /** False when the hook contained an entry the extractor couldn't name. */
  resolved: boolean
  /**
   * The file the registration lives in. Relative import specifiers inside
   * it resolve against THIS file, not against the controller's — a module
   * (or `src/index.ts`) and the controllers it affects routinely sit in
   * different directories.
   */
  filePath: string
}

/** A decorator as written at a call site, with its import resolved. */
export interface DecoratorRef {
  /** The decorator's local binding name, e.g. `LoadTenant`. */
  identifier: string
  /**
   * Module specifier it was imported from; `''` when declared in the same
   * file, `null` when the binding could not be resolved at all.
   */
  source: string | null
}

/** A statically-resolved schema identifier reference */
export interface SchemaRef {
  /** The identifier as written (e.g. `createTaskSchema`) */
  identifier: string
  /**
   * Resolved module specifier (relative path or bare module name) where
   * the identifier is defined. `null` means the source could not be
   * statically determined (the generator falls back to `unknown`).
   */
  source: string | null
  /**
   * Declared in the controller file but not exported: the generated
   * types can't import it, so `source` is `null` and typegen says to
   * export it.
   */
  unexported?: true
}

/** A `createToken<T>('name')` call discovered in source */
export interface DiscoveredToken {
  /** The literal string passed to `createToken()` */
  name: string
  /** The const variable name on the LHS, if any */
  variable: string | null
  /** Absolute file path */
  filePath: string
  /** Path relative to scan root, with forward slashes */
  relativePath: string
}

/** An `@Inject('literal')` call discovered in source */
export interface DiscoveredInject {
  /** The literal string passed to `@Inject()` */
  name: string
  /** Absolute file path */
  filePath: string
  /** Path relative to scan root, with forward slashes */
  relativePath: string
}

/** A name collision — same class name in two or more files */
export interface ClassCollision {
  /** The colliding class name */
  className: string
  /** All files declaring the class */
  classes: DiscoveredClass[]
}

/**
 * Information about a discovered env schema file. The typegen
 * generator uses this to emit a `KickEnv` + `NodeJS.ProcessEnv`
 * augmentation that flows through to `@Value` and `process.env`.
 *
 * `null` means no env file was found at the configured location.
 */
export interface DiscoveredEnv {
  /** Absolute path to the env schema file */
  filePath: string
  /** Path relative to scan root, with forward slashes */
  relativePath: string
}

/**
 * A plugin or adapter discovered in source — either via `defineAdapter({ name })`
 * / `definePlugin({ name })` calls, or via a class that `implements AppAdapter`
 * and declares a string-literal `name` field.
 *
 * The `name` here is the literal string passed to the framework (the value
 * `dependsOn` references), NOT the symbol on the LHS. `defineAdapter` lets
 * authors choose any name they want; the symbol is irrelevant at runtime.
 */
export interface DiscoveredPluginOrAdapter {
  /** Whether this is a plugin (`definePlugin`) or adapter (`defineAdapter` / class) */
  kind: 'plugin' | 'adapter'
  /** The string literal passed as `name` (the value `dependsOn` references) */
  name: string
  /** Absolute file path */
  filePath: string
  /** Path relative to scan root, with forward slashes */
  relativePath: string
}

/**
 * A context key discovered from a `defineContextDecorator({ key })` or
 * `defineHttpContextDecorator({ key })` call (including the curried
 * `.withParams<P>()({ key })` form). Feeds the `kick/context` typegen
 * plugin, which emits the `ContextKeys` augmentation so `dependsOn`
 * typo-checking is automatic and complete.
 */
/**
 * A `defineRouteFlag('name')` call site.
 *
 * Cheaper to discover than a context key: the name is a positional string
 * literal, there is no `dependsOn` graph to resolve and no per-route narrowing
 * to compute — a flag is just a name, so scanning is one AST branch and the
 * emitted registry is a flat map.
 */
export interface DiscoveredRouteFlag {
  /** The literal name — `'auth.public'`. */
  name: string
  /**
   * Source text of an explicit value type, when the call site writes one:
   * `defineRouteFlag<{ rpm: number }>('rate.limit')` → `'{ rpm: number }'`.
   * `null` for a bare flag, which is emitted as `true`.
   */
  valueType: string | null
  filePath: string
  relativePath: string
}

export interface DiscoveredContextKey {
  /** The literal `key:` value the contributor writes. */
  key: string
  /**
   * The binding the decorator was assigned to — `LoadTenant` for
   * `export const LoadTenant = defineHttpContextDecorator({ key: 'tenant' })`.
   *
   * `null` when the call isn't a simple `const X = …` initialiser (inline
   * in an array, returned from a factory, …). Needed to map an applied
   * `@LoadTenant` decorator back to the key it populates, which is what
   * lets per-route context-key narrowing work at all; a `null` binding
   * simply can't be resolved from a decorator site, so routes using it
   * degrade to unnarrowed rather than guessing.
   */
  exportName: string | null
  /** Absolute file path. */
  filePath: string
  /** Path relative to scan root, with forward slashes. */
  relativePath: string
}

/**
 * A decorated class whose file sits inside a module directory but
 * isn't picked up by any of the module's `import.meta.glob(...)`
 * patterns. Surfaced as a typegen warning per forinda/kick-js#235 §4
 * so adopters notice silent registration drift before it bites them
 * at runtime with a `MissingContributorError` or wrong code path.
 */
export interface OrphanedClass {
  /** The decorated class name */
  className: string
  /** Absolute path of the class file */
  filePath: string
  /** Path relative to scan root, with forward slashes */
  relativePath: string
  /** Absolute path of the module file whose globs didn't match */
  moduleFilePath: string
  /** The decorator name (`Service`, `Controller`, `Repository`, …) */
  decorator: DecoratorName
}

/** Aggregated scanner output */
export interface ScanResult {
  classes: DiscoveredClass[]
  routes: DiscoveredRoute[]
  tokens: DiscoveredToken[]
  injects: DiscoveredInject[]
  collisions: ClassCollision[]
  /** Discovered env schema file (or null if none found at the configured path) */
  env: DiscoveredEnv | null
  /** Plugins/adapters discovered via `defineAdapter`/`definePlugin`/`implements AppAdapter` */
  pluginsAndAdapters: DiscoveredPluginOrAdapter[]
  /** Context keys from `define(Http)ContextDecorator({ key })` calls */
  contextKeys: DiscoveredContextKey[]
  /** Route flags from `defineRouteFlag('name')` calls. */
  routeFlags: DiscoveredRouteFlag[]
  /**
   * Decorated classes that sit inside a module directory but aren't
   * picked up by any of the module's `import.meta.glob(...)` patterns.
   * Empty when every decorator file is matched. forinda/kick-js#235 §4.
   */
  orphanedClasses: OrphanedClass[]
}

/** Options for the scanner */
export interface ScanOptions {
  /** Root directory to scan (e.g., absolute path to `src`) */
  root: string
  /** Project root used to compute relative paths (e.g., process.cwd()) */
  cwd: string
  /** Glob-like extensions to scan */
  extensions?: string[]
  /** Substrings that exclude a path (matched against relative path) */
  exclude?: string[]
  /**
   * Path to the env schema file, relative to `cwd`. Defaults to
   * `'src/env.ts'`. The file must contain a `defineEnv(...)` call
   * with a default export for the typegen to emit a typed `KickEnv`
   * augmentation. If the file does not exist or doesn't match the
   * expected shape, env typing is skipped silently.
   */
  envFile?: string
  /**
   * Directory for the persistent per-file extraction cache. When set,
   * unchanged files (matched by `mtimeMs:size` signature) are served
   * from `<cacheDir>/scan.json` instead of being re-read and re-scanned.
   * Omit to disable caching (every scan is a cold read — the original
   * behaviour). Typically `<cwd>/.kickjs/cache`.
   */
  cacheDir?: string
}

const DEFAULT_EXTENSIONS = ['.ts', '.tsx', '.mts', '.cts']
const DEFAULT_EXCLUDES = ['node_modules', '.kickjs', 'dist', 'build', '.test.', '.spec.', '.d.ts']

/**
 * Match a class-level decorator immediately followed by an exported
 * class declaration. Captures decorator name and class name.
 */
const DECORATED_CLASS_REGEX = new RegExp(
  String.raw`@(${DECORATOR_NAMES.join('|')})\s*\([^)]*\)` +
    String.raw`(?:\s*@[A-Z]\w*(?:\s*\([^)]*\))?)*` +
    String.raw`\s*export\s+(default\s+)?(?:abstract\s+)?class\s+(\w+)`,
  'g',
)

/**
 * Match an exported class declaration that implements `AppModule`.
 * KickJS modules are not decorated — they implement the `AppModule`
 * interface — so the decorated-class scanner never picks them up. This
 * regex captures them by name so `ModuleToken` can be populated.
 *
 * Tolerates an `extends BaseClass` clause before `implements`, multiple
 * implements clauses (`implements Foo, AppModule`), and `default` exports.
 */
const APP_MODULE_CLASS_REGEX = new RegExp(
  String.raw`export\s+(default\s+)?(?:abstract\s+)?class\s+(\w+)` +
    String.raw`(?:\s+extends\s+\w+(?:<[^>]*>)?)?` +
    String.raw`\s+implements\s+[^{]*\bAppModule\b`,
  'g',
)

/**
 * Match the v4 module factory form
 * `export const XModule = defineModule({ ... })` (the `class implements
 * AppModule` form above is the deprecated v3 style). The const name is
 * the module's identity and becomes its `ModuleToken` entry. An
 * optional generic / type annotation on the const is tolerated.
 */
const DEFINE_MODULE_REGEX =
  /export\s+const\s+(\w+)\s*(?::\s*[^=]+)?=\s*defineModule\s*(?:<[^>]*>)?\s*\(/g

/**
 * Match a `createToken<T>('name')` call with optional `export const X =`
 * or `const X =` prefix. Tolerates whitespace and the type parameter
 * being absent (`createToken('name')`).
 */
const CREATE_TOKEN_REGEX =
  /(?:export\s+)?const\s+(\w+)\s*(?::\s*[^=]+)?=\s*createToken\s*(?:<[^>]*>)?\s*\(\s*['"`]([^'"`]+)['"`]\s*\)/g

/**
 * Match a bare `createToken<T>('name')` call (no const assignment) so
 * we still pick up dynamically-used tokens.
 */
const BARE_CREATE_TOKEN_REGEX = /createToken\s*(?:<[^>]*>)?\s*\(\s*['"`]([^'"`]+)['"`]\s*\)/g

/** Match `@Inject('literal')` — only literals; computed args are skipped */
const INJECT_LITERAL_REGEX = /@Inject\s*\(\s*['"`]([^'"`]+)['"`]\s*\)/g

/**
 * Match the start of a `defineAdapter(...)` or `definePlugin(...)` call,
 * tolerating optional `<TConfig, TExtra>` generics. Captures the helper
 * name. The callsite's first-arg object is parsed forward via
 * `findBalancedClose` so nested objects/parens don't confuse us.
 */
const DEFINE_HELPER_START = /\b(defineAdapter|definePlugin)\s*(?:<[^>]*>)?\s*\(/g

/**
 * Match the start of a `defineContextDecorator(...)` /
 * `defineHttpContextDecorator(...)` call up to the `(` that opens the
 * spec object — tolerating optional `<...>` generics AND the curried
 * `.withParams<P>()(...)` form (the empty `()` is consumed so the next
 * `(` is the spec). The spec's `key:` literal is then read forward via
 * `findBalancedClose`, mirroring `DEFINE_HELPER_START`.
 */
// `(?:<(?:[^<>]|<[^<>]*>)*>)?` tolerates one level of nested generics
// (e.g. `defineHttpContextDecorator<'tenant', Record<string, never>>`),
// which a flat `<[^>]*>` would truncate at the inner `>`.
const CONTEXT_DECORATOR_START =
  /(?:(?:export\s+)?(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*(?::[^=]+)?=\s*)?\b(?:defineContextDecorator|defineHttpContextDecorator)\s*(?:\.withParams\s*<(?:[^<>]|<[^<>]*>)*>\s*\(\s*\))?\s*(?:<(?:[^<>]|<[^<>]*>)*>)?\s*\(/g

/**
 * Match a class declaration whose `implements` clause includes `AppAdapter`.
 * Captures the class name. Used to pick up the (rare, post-defineAdapter)
 * legacy class-style adapters so their literal `name = '...'` field can
 * still feed `KickJsPluginRegistry`.
 */
const APP_ADAPTER_CLASS_REGEX = new RegExp(
  String.raw`export\s+(?:default\s+)?(?:abstract\s+)?class\s+(\w+)` +
    String.raw`(?:\s+extends\s+\w+(?:<[^>]*>)?)?` +
    String.raw`\s+implements\s+[^{]*\bAppAdapter\b`,
  'g',
)

/** Match a string-literal `name = '...'` field on a class body. */
const CLASS_NAME_FIELD_REGEX = /\bname\s*(?::\s*[^=]+)?=\s*['"`]([^'"`]+)['"`]/

/** HTTP route decorator names recognised by the scanner */
const HTTP_DECORATORS = ['Get', 'Post', 'Put', 'Delete', 'Patch'] as const

/**
 * Locate the start of a route decorator: `@Get(`, `@Post(`, etc.
 * Used by `extractRoutesFromSource`; the rest of the route declaration
 * (balanced parens, stacked decorators, method name) is parsed by walking
 * the source forward from this match. The previous all-in-one regex
 * couldn't handle nested parens in stacked decorator args (e.g.
 * `@ApiResponse(201, { schema: z.object({ id: z.string() }) })`) — see
 * forinda/kick-js#108.
 */
const ROUTE_DECORATOR_START = new RegExp(String.raw`@(${HTTP_DECORATORS.join('|')})\s*\(`, 'g')

/**
 * Find the index of the `)` that balances the `(` at `openPos`.
 * Returns -1 if no matching `)` exists. Counts balanced parens only;
 * does not understand string literals, so a `(` or `)` inside a string
 * inside the args will skew the depth counter (matches the limitation
 * of `extractRouteOptionsArg`).
 */
function findBalancedClose(text: string, openPos: number): number {
  let depth = 1
  for (let i = openPos + 1; i < text.length; i++) {
    const ch = text[i]
    if (ch === '(') depth++
    else if (ch === ')') {
      depth--
      if (depth === 0) return i
    }
  }
  return -1
}

/**
 * Walk forward from the end of a route decorator past any stacked
 * decorators (`@ApiOperation(...)`, `@ApiResponse(...)`, `@Middleware(fn)`,
 * etc.), then past optional `public`/`private`/`protected` and `async`,
 * and capture the method name + opening `(`.
 *
 * Returns the method name and the position immediately after the method's
 * opening `(`, or `null` if the source between the route decorator and
 * the method body doesn't fit the expected shape.
 */
function readMethodAfterDecorators(
  block: string,
  startPos: number,
): { methodName: string; endPos: number } | null {
  let pos = startPos
  // Stacked decorators: @PascalCase optionally followed by balanced (...)
  while (pos < block.length) {
    while (pos < block.length && /\s/.test(block[pos])) pos++
    if (block[pos] !== '@') break
    const decMatch = block.slice(pos).match(/^@([A-Z]\w*)/)
    if (!decMatch) break
    pos += decMatch[0].length
    while (pos < block.length && /\s/.test(block[pos])) pos++
    if (block[pos] === '(') {
      const close = findBalancedClose(block, pos)
      if (close < 0) return null
      pos = close + 1
    }
  }
  // Modifiers + async
  while (pos < block.length && /\s/.test(block[pos])) pos++
  for (const mod of ['public', 'private', 'protected'] as const) {
    if (block.slice(pos, pos + mod.length) === mod && /\s/.test(block.charAt(pos + mod.length))) {
      pos += mod.length
      while (pos < block.length && /\s/.test(block[pos])) pos++
      break
    }
  }
  if (block.slice(pos, pos + 5) === 'async' && /\s/.test(block.charAt(pos + 5))) {
    pos += 5
    while (pos < block.length && /\s/.test(block[pos])) pos++
  }
  // Method name + `(`
  const methodMatch = block.slice(pos).match(/^([a-zA-Z_]\w*)\s*\(/)
  if (!methodMatch) return null
  return { methodName: methodMatch[1], endPos: pos + methodMatch[0].length }
}

/** Extract `:placeholder` segments from an Express route path */
function extractPathParams(path: string): string[] {
  const matches = path.match(/:([a-zA-Z_]\w*)/g) ?? []
  return matches.map((m) => m.slice(1))
}

/**
 * Join a controller's mount-prefix path with a per-route path.
 * Handles the slash edge cases so `'/orgs/:id'` + `'/'` becomes
 * `'/orgs/:id'` (no trailing slash) and `'/orgs/:id'` + `'/:code'`
 * becomes `'/orgs/:id/:code'`. forinda/kick-js#235 §3.
 */
function joinMountPath(mountPath: string, routePath: string): string {
  const prefix = mountPath.endsWith('/') ? mountPath.slice(0, -1) : mountPath
  if (!routePath || routePath === '/') return prefix || '/'
  const suffix = routePath.startsWith('/') ? routePath : '/' + routePath
  return prefix + suffix || '/'
}

/**
 * Match the `routes()` method body on a class implementing `AppModule`.
 * Captures the body region so we can scan it for `path:` + `controller:`
 * pairs. Tolerates `routes(): ModuleRoutes` and stripped return type.
 */
const ROUTES_METHOD_START =
  /\b(?:public\s+|private\s+|protected\s+)?routes\s*\([^)]*\)\s*(?::\s*[A-Za-z_][\w<>[\]\s,|]*\s*)?\{/g

/**
 * Match `path: '/...'` inside a routes-method body. Picks up both
 * single-quoted and double-quoted / template literal forms.
 */
const PATH_FIELD_REGEX = /\bpath\s*:\s*['"`]([^'"`]*)['"`]/g

/** Match `controller: SomeController` (bare identifier only). */
const CONTROLLER_FIELD_REGEX = /\bcontroller\s*:\s*([A-Z]\w*)\b/g

/** Match `prefix: false` on a mount — the only accepted value. */
const PREFIX_FIELD_REGEX = /\bprefix\s*:\s*false\b/

/**
 * Match `version: false` or a numeric `version: 2` on a mount. Decimals and
 * a leading sign are matched too: `version` is typed `number | false`, and a
 * partial match (`1` out of `1.5`) would file the mount under another
 * version's base.
 */
const VERSION_FIELD_REGEX = /\bversion\s*:\s*(false|-?\d+(?:\.\d+)?)/

/**
 * Match the start of an `import.meta.glob(...)` call. The first arg
 * (string or string array) gets parsed forward via balanced-paren
 * walking to handle whitespace + line breaks inside the array.
 * forinda/kick-js#235 §4.
 */
const IMPORT_META_GLOB_START = /\bimport\.meta\.glob\s*\(/g

/**
 * Extract every glob pattern from `import.meta.glob([...patterns], ...)` calls
 * in a module file. Single-string form (`import.meta.glob('./**\\/*.ts')`) and
 * array form both supported. Negation patterns (`!./**\\/*.test.ts`)
 * are returned with the leading `!` preserved so the caller can apply
 * exclusion logic.
 */
export function extractGlobPatterns(source: string): string[] {
  const patterns: string[] = []
  IMPORT_META_GLOB_START.lastIndex = 0
  while (IMPORT_META_GLOB_START.exec(source) !== null) {
    const openParen = IMPORT_META_GLOB_START.lastIndex - 1
    const closeParen = findBalancedClose(source, openParen)
    if (closeParen < 0) continue
    const args = source.slice(openParen + 1, closeParen)
    // Pull out every string literal inside the first-arg region —
    // we don't bother distinguishing the array form from the bare
    // string; both end up as flat patterns.
    const literalRe = /['"`]([^'"`]+)['"`]/g
    let lit: RegExpExecArray | null
    while ((lit = literalRe.exec(args)) !== null) {
      patterns.push(lit[1] as string)
    }
  }
  return patterns
}

/**
 * Convert a Vite-style glob (e.g. `./**\\/*.controller.ts`) to a
 * RegExp. Supports `**` (any path segments including `/`), `*` (any
 * chars within one segment), `?` (single char). Brace alternation is
 * intentionally not handled — none of the templated globs use it,
 * and a false-negative on an unusual pattern is safer than a false-
 * positive (better to skip the warning than to wrongly silence one).
 */
function globToRegex(pattern: string): RegExp {
  // Process `?` before any of the substitutions that insert `?` into
  // the output (e.g. the `(?:.+/)?` non-capture group for `**/`).
  // If we left it for last, the `?` → `.` pass would mangle those
  // groups into `(.:.+\/).` — broken regex.
  const escaped = pattern
    .replace(/[.+^$()|[\]\\]/g, '\\$&')
    .replace(/\?/g, '.')
    .replace(/\*\*\//g, '___DOUBLESTAR_SLASH___')
    .replace(/\*\*/g, '___DOUBLESTAR___')
    .replace(/\*/g, '[^/]*')
    .replace(/___DOUBLESTAR_SLASH___/g, '(?:.+/)?')
    .replace(/___DOUBLESTAR___/g, '.*')
  return new RegExp('^' + escaped + '$')
}

/**
 * Decide whether a file (relative to the module file's directory)
 * matches any of the module's positive glob patterns. Negation
 * patterns (`!./**\\/*.test.ts`) subtract; a file matched by both a
 * positive and a negation is excluded.
 */
export function fileMatchesAnyGlob(
  moduleRelativePath: string,
  patterns: readonly string[],
): boolean {
  const normalised = moduleRelativePath.startsWith('./')
    ? moduleRelativePath
    : './' + moduleRelativePath
  let matched = false
  for (const pattern of patterns) {
    const isNegation = pattern.startsWith('!')
    const body = isNegation ? pattern.slice(1) : pattern
    if (globToRegex(body).test(normalised)) {
      matched = !isNegation
    }
  }
  return matched
}

/**
 * A `{ controller, mountPath }` pair extracted from a module's
 * `routes()` body. Multiple entries appear when a module returns an
 * array (multi-mount). forinda/kick-js#235 §3.
 */
export interface ModuleMount {
  controller: string
  mountPath: string
  /**
   * The bootstrap-level base this mount hangs off, from its `prefix` /
   * `version` fields. Optional so old fixtures stay valid; absent means
   * the default `{apiPrefix}/v{defaultVersion}` base.
   */
  scope?: MountScope
}

/**
 * Scan a module file's `routes()` body for `{ path, controller }` pairs.
 * A single return value or an array of return values both work — we
 * regex out every `path: '...'` and every `controller: Ident` and
 * zip them in order. Adopter writing wildly creative bodies won't be
 * matched; that's fine — the scanner falls back to no-mount behaviour
 * (per-route path only) which is the pre-fix behaviour.
 *
 * Returns a list of `{ controller, mountPath }` entries. A controller
 * that appears multiple times in `routes()` (rare; multi-mount
 * version-bundled controllers) gets multiple entries; the route
 * scanner uses the first one for path-param extraction since the
 * pattern usually shares the prefix.
 */
export function extractModuleMounts(source: string): ModuleMount[] {
  const out: ModuleMount[] = []
  ROUTES_METHOD_START.lastIndex = 0
  let m: RegExpExecArray | null
  while ((m = ROUTES_METHOD_START.exec(source)) !== null) {
    const openBrace = source.indexOf('{', m.index + m[0].length - 1)
    if (openBrace < 0) continue
    const closeBrace = findBalancedBrace(source, openBrace)
    if (closeBrace < 0) continue
    const body = source.slice(openBrace + 1, closeBrace)

    const paths: string[] = []
    PATH_FIELD_REGEX.lastIndex = 0
    let p: RegExpExecArray | null
    while ((p = PATH_FIELD_REGEX.exec(body)) !== null) {
      paths.push(p[1] ?? '')
    }

    const controllers: Array<{ name: string; index: number }> = []
    CONTROLLER_FIELD_REGEX.lastIndex = 0
    let c: RegExpExecArray | null
    while ((c = CONTROLLER_FIELD_REGEX.exec(body)) !== null) {
      controllers.push({ name: c[1] as string, index: c.index })
    }

    // Zip — if counts mismatch, take the shorter of the two so we
    // never assign a wrong controller to a path.
    const n = Math.min(paths.length, controllers.length)
    for (let i = 0; i < n; i++) {
      const entry = controllers[i] as { name: string; index: number }
      out.push({
        controller: entry.name,
        mountPath: paths[i] as string,
        // Read `prefix` / `version` off the SAME object literal the
        // controller sits in, not off the whole body — a multi-mount
        // module can root one entry and version another.
        scope: scopeOfEnclosingMount(body, entry.index),
      })
    }
  }
  return out
}

/**
 * The scope declared by the `{ ... }` mount literal that encloses `index`
 * (a `controller:` match inside a `routes()` body). Falls back to the
 * default scope when the literal can't be delimited — same posture as the
 * rest of this regex path: no match means pre-fix behaviour, never a guess.
 */
function scopeOfEnclosingMount(body: string, index: number): MountScope {
  const literal = enclosingObjectLiteral(body, index)
  if (!literal) return DEFAULT_MOUNT_SCOPE
  const versionMatch = VERSION_FIELD_REGEX.exec(literal)
  const version =
    versionMatch === null
      ? undefined
      : versionMatch[1] === 'false'
        ? (false as const)
        : Number(versionMatch[1])
  return mountScopeOf({
    ...(PREFIX_FIELD_REGEX.test(literal) ? { prefix: false as const } : {}),
    ...(version === undefined ? {} : { version }),
  })
}

/**
 * The body of the innermost `{ ... }` enclosing `index`, with nested
 * braces and their contents stripped. Stripping keeps a nested
 * `flags: { ... }` or an inline router factory from contributing a
 * `prefix:` / `version:` field that belongs to something else.
 */
function enclosingObjectLiteral(body: string, index: number): string {
  let depth = 0
  let start = -1
  for (let i = index; i >= 0; i--) {
    const ch = body[i]
    if (ch === '}') depth++
    else if (ch === '{') {
      if (depth === 0) {
        start = i
        break
      }
      depth--
    }
  }
  if (start < 0) return ''
  const end = findBalancedBrace(body, start)
  if (end < 0) return ''
  const inner = stripComments(body.slice(start + 1, end))
  let out = ''
  let nested = 0
  for (const ch of inner) {
    if (ch === '{') {
      nested++
      continue
    }
    if (ch === '}') {
      if (nested > 0) nested--
      continue
    }
    if (nested === 0) out += ch
  }
  return out
}

/**
 * Drop `//` and block comments, leaving string literals alone. A mount's
 * options are read by regex, so a commented-out `prefix: false` would
 * otherwise move the route to another scope — out of `KickRoutes.Api` and
 * `kickRpc` — on the strength of a line that does not run. Quotes are
 * tracked because a path may legitimately contain `//`.
 */
function stripComments(text: string): string {
  let out = ''
  let quote: string | null = null
  for (let i = 0; i < text.length; i++) {
    const ch = text[i] as string
    if (quote !== null) {
      out += ch
      if (ch === '\\') {
        // Keep the escaped character with its backslash, whatever it is.
        i++
        if (i < text.length) out += text[i]
      } else if (ch === quote) {
        quote = null
      }
      continue
    }
    if (ch === "'" || ch === '"' || ch === '`') {
      quote = ch
      out += ch
      continue
    }
    if (ch === '/' && text[i + 1] === '/') {
      const newline = text.indexOf('\n', i)
      if (newline < 0) break
      i = newline - 1
      continue
    }
    if (ch === '/' && text[i + 1] === '*') {
      const close = text.indexOf('*/', i + 2)
      if (close < 0) break
      i = close + 1
      continue
    }
    out += ch
  }
  return out
}

/**
 * Extract a bare identifier value from a single field in an object literal
 * embedded in a string. Returns `null` if the field is missing or its value
 * isn't a bare identifier (e.g. an inline object, function call, etc.).
 *
 * Example: `extractObjectFieldIdentifier("'/' , { body: createTaskSchema }", 'body')`
 * returns `'createTaskSchema'`.
 */
function extractObjectFieldIdentifier(text: string, field: string): string | null {
  // Look for `field: <identifier>` not followed by `(` (function call) or `{` (inline object)
  const re = new RegExp(String.raw`\b${field}\s*:\s*([A-Za-z_$][\w$]*)`, 'g')
  const m = re.exec(text)
  if (!m) return null
  return m[1]
}

/**
 * Resolve a bare identifier to its module source by inspecting the file's
 * top-level imports and same-file `const` declarations.
 *
 * - `import { X } from './path'` → returns `'./path'`
 * - `import X from './path'` (default import) → returns `'./path'`
 * - `import * as X from './path'` → returns `'./path'`
 * - `export const X = z.object(...)` (same file) → returns `''` (caller emits a self-import);
 *   a same-file const that isn't exported can't be imported, so it is unresolved
 *
 * Returns `null` when the identifier cannot be resolved.
 */
/** A schema reference; a same-file const that isn't exported is marked `unexported`. */
function schemaRef(source: string, identifier: string): SchemaRef {
  const resolved = resolveImportSource(source, identifier)
  if (resolved !== null) return { identifier, source: resolved }
  const local = new RegExp(String.raw`(?:^|\n)\s*const\s+${identifier}\b`).test(source)
  return local ? { identifier, source: null, unexported: true } : { identifier, source: null }
}

function resolveImportSource(source: string, identifier: string): string | null {
  // Named import: `import { X, Y as Z } from './path'`
  const namedRe = new RegExp(
    String.raw`import\s*(?:type\s+)?\{[^}]*\b${identifier}\b[^}]*\}\s*from\s*['"\`]([^'"\`]+)['"\`]`,
  )
  const named = namedRe.exec(source)
  if (named) return named[1]

  // Default import: `import X from './path'`
  const defaultRe = new RegExp(
    String.raw`import\s+(?:type\s+)?${identifier}\s+from\s*['"\`]([^'"\`]+)['"\`]`,
  )
  const def = defaultRe.exec(source)
  if (def) return def[1]

  // Namespace import: `import * as X from './path'`
  const nsRe = new RegExp(
    String.raw`import\s*\*\s*as\s+${identifier}\s+from\s*['"\`]([^'"\`]+)['"\`]`,
  )
  const ns = nsRe.exec(source)
  if (ns) return ns[1]

  // Same-file const declaration — return empty string as a sentinel meaning
  // "current file". The generator turns this into a self-relative reference.
  // Only an exported one, under its own name: the generated types import it
  // by name, and `export { X as Y }` makes only `Y` importable.
  const exportedRe = new RegExp(
    String.raw`(?:^|\n)\s*export\s+const\s+${identifier}\b|export\s*\{[^}]*(?<!\bas\s+)\b${identifier}\b(?!\s+as\b)[^}]*\}(?!\s*from)`,
  )
  if (exportedRe.test(source)) return ''

  return null
}

/**
 * Extract whitelist arrays from an `@ApiQueryParams(...)` decorator
 * within `decoratorBlock`. Handles two forms:
 *
 * - Inline literal: `@ApiQueryParams({ filterable: ['a', 'b'], ... })`
 * - Const reference: `@ApiQueryParams(SOME_CONFIG)` — looks up
 *   `const SOME_CONFIG = { ... }` in the same file (`fullSource`).
 *
 * Returns `null` if no `@ApiQueryParams` is present. Returns
 * `{ filterable: [], sortable: [], searchable: [] }` if the decorator
 * is present but no fields could be statically extracted (opaque
 * imports, column-object configs, function calls, etc.).
 */
function extractApiQueryParams(
  decoratorBlock: string,
  fullSource: string,
): { filterable: string[]; sortable: string[]; searchable: string[] } | null {
  const apiMatch = /@ApiQueryParams\s*\(\s*([\s\S]*?)\s*\)\s*$/.exec(decoratorBlock)
  if (!apiMatch) {
    // Try without anchoring to the end (decorator may not be the last in the block)
    const loose = /@ApiQueryParams\s*\(([\s\S]*?)\)/.exec(decoratorBlock)
    if (!loose) return null
    return parseApiQueryParamsArg(loose[1].trim(), fullSource)
  }
  return parseApiQueryParamsArg(apiMatch[1].trim(), fullSource)
}

function parseApiQueryParamsArg(
  arg: string,
  fullSource: string,
): { filterable: string[]; sortable: string[]; searchable: string[] } {
  // Inline literal — starts with `{`
  if (arg.startsWith('{')) {
    return parseInlineConfigLiteral(arg)
  }
  // Const reference — bare identifier (possibly with type assertion)
  const idMatch = /^([A-Za-z_]\w*)/.exec(arg)
  if (idMatch) {
    const ident = idMatch[1]
    // Look for `const IDENT = { ... }` in the same source file
    const constRe = new RegExp(
      String.raw`const\s+${ident}\s*(?::\s*[^=]+)?=\s*(\{[\s\S]*?\n\})`,
      'm',
    )
    const constMatch = constRe.exec(fullSource)
    if (constMatch) {
      return parseInlineConfigLiteral(constMatch[1])
    }
  }
  // Fallback: decorator present but extraction failed
  return { filterable: [], sortable: [], searchable: [] }
}

/** Extract a string array literal for one config key from an inline object literal */
function extractStringArray(literal: string, key: string): string[] {
  const re = new RegExp(String.raw`${key}\s*:\s*\[([\s\S]*?)\]`)
  const m = re.exec(literal)
  if (!m) return []
  return Array.from(m[1].matchAll(/['"`]([^'"`]+)['"`]/g)).map((x) => x[1])
}

/** Parse an inline `{ filterable: [...], sortable: [...], searchable: [...] }` literal */
function parseInlineConfigLiteral(literal: string): {
  filterable: string[]
  sortable: string[]
  searchable: string[]
} {
  return {
    filterable: extractStringArray(literal, 'filterable'),
    sortable: extractStringArray(literal, 'sortable'),
    searchable: extractStringArray(literal, 'searchable'),
  }
}

/** Recursively walk a directory and yield matching file paths */
async function walk(dir: string, opts: ScanOptions): Promise<string[]> {
  const exts = opts.extensions ?? DEFAULT_EXTENSIONS
  const excludes = opts.exclude ?? DEFAULT_EXCLUDES
  const out: string[] = []

  let entries: Dirent[]
  try {
    entries = (await readdir(dir, { withFileTypes: true, encoding: 'utf-8' })) as Dirent[]
  } catch {
    return out
  }

  for (const entry of entries) {
    const full = join(dir, entry.name)
    const rel = relative(opts.cwd, full)

    if (excludes.some((ex) => rel.includes(ex))) continue

    if (entry.isDirectory()) {
      out.push(...(await walk(full, opts)))
    } else if (entry.isFile()) {
      if (exts.some((ext) => entry.name.endsWith(ext))) {
        out.push(full)
      }
    }
  }

  return out
}

/** Compute the forward-slash relative path used in scanner output */
function toRelative(filePath: string, cwd: string): string {
  return relative(cwd, filePath).split(sep).join('/')
}

/** Extract decorated classes from a single source file */
export function extractClassesFromSource(
  source: string,
  filePath: string,
  cwd: string,
): DiscoveredClass[] {
  const out: DiscoveredClass[] = []
  const relPath = toRelative(filePath, cwd)

  DECORATED_CLASS_REGEX.lastIndex = 0
  let match: RegExpExecArray | null
  while ((match = DECORATED_CLASS_REGEX.exec(source)) !== null) {
    const [, decorator, defaultMarker, className] = match
    out.push({
      className,
      decorator: decorator as DecoratorName,
      filePath,
      relativePath: relPath,
      isDefault: Boolean(defaultMarker),
    })
  }

  // KickJS modules are undecorated classes that `implements AppModule`.
  // Tag them with the synthetic `Module` decorator so downstream code that
  // already filters by `c.decorator === 'Module'` keeps working.
  APP_MODULE_CLASS_REGEX.lastIndex = 0
  let modMatch: RegExpExecArray | null
  while ((modMatch = APP_MODULE_CLASS_REGEX.exec(source)) !== null) {
    const [, defaultMarker, className] = modMatch
    if (out.some((c) => c.className === className && c.filePath === filePath)) continue
    out.push({
      className,
      decorator: 'Module',
      filePath,
      relativePath: relPath,
      isDefault: Boolean(defaultMarker),
    })
  }

  // v4 factory modules: `export const XModule = defineModule({ ... })`.
  // Tag with the synthetic `Module` decorator (same as the v3 class form)
  // so `buildModuleTokens` populates `ModuleToken` — without this, a
  // project that uses only `defineModule()` emits `ModuleToken = never`.
  DEFINE_MODULE_REGEX.lastIndex = 0
  let defMatch: RegExpExecArray | null
  while ((defMatch = DEFINE_MODULE_REGEX.exec(source)) !== null) {
    const [, className] = defMatch
    if (out.some((c) => c.className === className && c.filePath === filePath)) continue
    out.push({
      className,
      decorator: 'Module',
      filePath,
      relativePath: relPath,
      isDefault: false,
    })
  }

  return out
}

/** Extract `createToken('name')` definitions from a single source file */
export function extractTokensFromSource(
  source: string,
  filePath: string,
  cwd: string,
): DiscoveredToken[] {
  const out: DiscoveredToken[] = []
  const relPath = toRelative(filePath, cwd)
  const seen = new Set<string>()

  // First pass: const-bound tokens (preferred — we get the variable name)
  CREATE_TOKEN_REGEX.lastIndex = 0
  let match: RegExpExecArray | null
  while ((match = CREATE_TOKEN_REGEX.exec(source)) !== null) {
    const [full, variable, name] = match
    seen.add(full)
    out.push({ name, variable, filePath, relativePath: relPath })
  }

  // Second pass: bare calls not captured above (rare but possible)
  BARE_CREATE_TOKEN_REGEX.lastIndex = 0
  while ((match = BARE_CREATE_TOKEN_REGEX.exec(source)) !== null) {
    if (seen.has(match[0])) continue
    out.push({
      name: match[1],
      variable: null,
      filePath,
      relativePath: relPath,
    })
  }

  return out
}

/**
 * Extract route handlers from a source file.
 *
 * For each decorated class in `classesInFile`, slices the source from
 * the class declaration to the next class (or EOF) and runs the route
 * decorator regex within that slice. The result is a list of routes
 * tagged with their owning controller.
 *
 * Heuristic note: this assumes classes are not nested. KickJS controllers
 * are top-level by convention so this holds in practice.
 */
export function extractRoutesFromSource(
  source: string,
  filePath: string,
  cwd: string,
  classesInFile: DiscoveredClass[],
  mountPathByController: ReadonlyMap<string, string> = new Map(),
  mountScopeByController: ReadonlyMap<string, MountScope> = new Map(),
): DiscoveredRoute[] {
  const out: DiscoveredRoute[] = []
  if (classesInFile.length === 0) return out
  const relPath = toRelative(filePath, cwd)

  // Locate each class declaration's offset in the source
  const positions: Array<{ cls: DiscoveredClass; start: number }> = []
  for (const cls of classesInFile) {
    const re = new RegExp(String.raw`class\s+${cls.className}\b`)
    const m = re.exec(source)
    if (m?.index !== undefined) {
      positions.push({ cls, start: m.index })
    }
  }
  positions.sort((a, b) => a.start - b.start)

  for (let i = 0; i < positions.length; i++) {
    const { cls, start } = positions[i]
    const end = i + 1 < positions.length ? positions[i + 1].start : source.length
    const block = source.slice(start, end)

    // Two-pass walk: locate each route decorator start, then balance-parse
    // forward through args and any stacked decorators to find the method
    // name. Replaces the previous single regex which mis-parsed nested
    // parens (forinda/kick-js#108).
    ROUTE_DECORATOR_START.lastIndex = 0
    let startMatch: RegExpExecArray | null
    while ((startMatch = ROUTE_DECORATOR_START.exec(block)) !== null) {
      const verb = startMatch[1]
      const decoratorStart = startMatch.index
      const openParen = ROUTE_DECORATOR_START.lastIndex - 1
      const closeParen = findBalancedClose(block, openParen)
      if (closeParen < 0) continue

      const routeArgs = block.slice(openParen + 1, closeParen)

      const pathLiteralMatch = routeArgs.match(/^\s*['"`]([^'"`]*)['"`]/)
      const path = pathLiteralMatch && pathLiteralMatch[1].length > 0 ? pathLiteralMatch[1] : '/'

      const methodInfo = readMethodAfterDecorators(block, closeParen + 1)
      if (!methodInfo) continue
      const { methodName, endPos } = methodInfo

      // Advance the regex iterator past this method so the next iteration
      // starts looking after the consumed region.
      ROUTE_DECORATOR_START.lastIndex = endPos

      const matchedText = block.slice(decoratorStart, endPos)
      const apiQp = extractApiQueryParams(matchedText, source)

      const bodyId = extractObjectFieldIdentifier(routeArgs, 'body')
      const queryId = extractObjectFieldIdentifier(routeArgs, 'query')
      const paramsId = extractObjectFieldIdentifier(routeArgs, 'params')
      const responseId = extractObjectFieldIdentifier(routeArgs, 'response')

      // forinda/kick-js#235 §3 — when the controller is mounted under a path
      // with `:params` (e.g. `/orgs/:id/extensions`), surface those
      // params in `pathParams` so the typegen widens `ctx.params`
      // without adopters repeating `params: schema` on every route.
      const mountPath = mountPathByController.get(cls.className) ?? ''
      const fullPath = mountPath ? joinMountPath(mountPath, path) : path

      out.push({
        controller: cls.className,
        method: methodName,
        httpMethod: verb.toUpperCase() as DiscoveredRoute['httpMethod'],
        path,
        pathParams: extractPathParams(fullPath),
        queryFilterable: apiQp?.filterable ?? null,
        querySortable: apiQp?.sortable ?? null,
        querySearchable: apiQp?.searchable ?? null,
        bodySchema: bodyId ? schemaRef(source, bodyId) : null,
        querySchema: queryId ? schemaRef(source, queryId) : null,
        paramsSchema: paramsId ? schemaRef(source, paramsId) : null,
        responseSchema: responseId ? schemaRef(source, responseId) : null,
        filePath,
        relativePath: relPath,
        controllerIsDefaultExport: cls.isDefault,
        mountedPath: fullPath,
        // Only when a mount is known here. The AST extractor runs with no
        // mount map at all (joinExtracts applies mounts across files), and
        // the two extractors are held to parity by extract-ast.test.ts — so
        // an unknown scope stays absent rather than defaulting.
        ...(mountScopeByController.has(cls.className)
          ? { mountScope: mountScopeByController.get(cls.className) as MountScope }
          : {}),
      })
    }
  }

  return out
}

/** Extract `@Inject('literal')` calls from a single source file */
export function extractInjectsFromSource(
  source: string,
  filePath: string,
  cwd: string,
): DiscoveredInject[] {
  const out: DiscoveredInject[] = []
  const relPath = toRelative(filePath, cwd)

  INJECT_LITERAL_REGEX.lastIndex = 0
  let match: RegExpExecArray | null
  while ((match = INJECT_LITERAL_REGEX.exec(source)) !== null) {
    out.push({ name: match[1], filePath, relativePath: relPath })
  }

  return out
}

/**
 * Extract the bounds of an object literal that begins at `openBracePos`
 * (the index of the `{` character). Returns the index of the matching `}`
 * or -1 if no match is found. Counts balanced braces only — does not
 * understand string literals so a `{` or `}` inside a string inside the
 * object will skew the depth counter (matches `findBalancedClose`).
 */
function findBalancedBrace(text: string, openBracePos: number): number {
  let depth = 1
  for (let i = openBracePos + 1; i < text.length; i++) {
    const ch = text[i]
    if (ch === '{') depth++
    else if (ch === '}') {
      depth--
      if (depth === 0) return i
    }
  }
  return -1
}

/**
 * Extract plugins/adapters declared via `defineAdapter({ name: '...' })`
 * or `definePlugin({ name: '...' })` calls and via class-style adapters
 * (`class XxxAdapter implements AppAdapter` with a string-literal `name`
 * field).
 *
 * Only the literal `name:` field feeds the result — the symbol on the LHS
 * is irrelevant since `dependsOn` references the runtime name.
 */
export function extractPluginsAndAdaptersFromSource(
  source: string,
  filePath: string,
  cwd: string,
): DiscoveredPluginOrAdapter[] {
  const out: DiscoveredPluginOrAdapter[] = []
  const relPath = toRelative(filePath, cwd)
  const seen = new Set<string>()

  // Pass 1: defineAdapter / definePlugin calls
  DEFINE_HELPER_START.lastIndex = 0
  let helperMatch: RegExpExecArray | null
  while ((helperMatch = DEFINE_HELPER_START.exec(source)) !== null) {
    const helper = helperMatch[1] as 'defineAdapter' | 'definePlugin'
    const openParen = DEFINE_HELPER_START.lastIndex - 1
    const closeParen = findBalancedClose(source, openParen)
    if (closeParen < 0) continue
    const callArgs = source.slice(openParen + 1, closeParen)
    // Look for the first `name: 'literal'` in the call args
    const nameMatch = /\bname\s*:\s*['"`]([^'"`]+)['"`]/.exec(callArgs)
    if (!nameMatch) continue
    const name = nameMatch[1]
    const dedupeKey = `${helper}::${name}::${filePath}`
    if (seen.has(dedupeKey)) continue
    seen.add(dedupeKey)
    out.push({
      kind: helper === 'definePlugin' ? 'plugin' : 'adapter',
      name,
      filePath,
      relativePath: relPath,
    })
  }

  // Pass 2: class-style adapters (`class X implements AppAdapter { name = 'X' }`)
  APP_ADAPTER_CLASS_REGEX.lastIndex = 0
  let classMatch: RegExpExecArray | null
  while ((classMatch = APP_ADAPTER_CLASS_REGEX.exec(source)) !== null) {
    const classStart = classMatch.index
    // Find the class body opening brace
    const bracePos = source.indexOf('{', classStart)
    if (bracePos < 0) continue
    const closeBrace = findBalancedBrace(source, bracePos)
    if (closeBrace < 0) continue
    const body = source.slice(bracePos + 1, closeBrace)
    const nameMatch = CLASS_NAME_FIELD_REGEX.exec(body)
    if (!nameMatch) continue
    const name = nameMatch[1]
    const dedupeKey = `class::${name}::${filePath}`
    if (seen.has(dedupeKey)) continue
    seen.add(dedupeKey)
    out.push({ kind: 'adapter', name, filePath, relativePath: relPath })
  }

  return out
}

/**
 * Extract context keys from `defineContextDecorator({ key: '...' })` and
 * `defineHttpContextDecorator({ key: '...' })` calls (including the
 * curried `.withParams<P>()({ key: '...' })` form). Only the literal
 * `key:` field feeds the result — the symbol on the LHS is irrelevant
 * since `dependsOn` references the runtime key string.
 *
 * Mirrors {@link extractPluginsAndAdaptersFromSource}: regex to the spec
 * object's opening paren, `findBalancedClose` to its end, then the first
 * `key: 'literal'` inside.
 */
export function extractContextKeysFromSource(
  source: string,
  filePath: string,
  cwd: string,
): DiscoveredContextKey[] {
  const out: DiscoveredContextKey[] = []
  const relPath = toRelative(filePath, cwd)
  const seen = new Set<string>()

  CONTEXT_DECORATOR_START.lastIndex = 0
  // Capture group 1 is the optional `const <Name> =` binding; `lastIndex`
  // points just past the spec's opening paren either way.
  let match: RegExpExecArray | null
  while ((match = CONTEXT_DECORATOR_START.exec(source)) !== null) {
    const openParen = CONTEXT_DECORATOR_START.lastIndex - 1
    const closeParen = findBalancedClose(source, openParen)
    if (closeParen < 0) continue
    const callArgs = source.slice(openParen + 1, closeParen)
    const keyMatch = /\bkey\s*:\s*['"`]([^'"`]+)['"`]/.exec(callArgs)
    if (!keyMatch) continue
    const key = keyMatch[1]
    if (seen.has(key)) continue
    seen.add(key)
    out.push({ key, exportName: match[1] ?? null, filePath, relativePath: relPath })
  }

  return out
}

/**
 * Default search order for the env schema file. Newer projects keep
 * the schema under `src/config/` so the framework's "config" concept
 * has a single home; older scaffolds dropped it at `src/env.ts` (kept
 * here for back-compat). The first match wins.
 */
const DEFAULT_ENV_FILE_CANDIDATES = [
  'src/config/index.ts',
  'src/config/env.ts',
  'src/config.ts',
  'src/env.ts',
] as const

/**
 * Look for an env schema file. When `envFile` is the string default
 * (`'src/env.ts'`) or omitted, every entry in `DEFAULT_ENV_FILE_CANDIDATES`
 * is tried in order. When the caller passes an explicit path, only that
 * path is tried (so projects can opt out of the search by setting
 * `kick.config.ts → typegen.envFile`).
 *
 * Returns a `DiscoveredEnv` if the file exists and contains both a
 * `defineEnv(...)` call and a default export — the two markers we
 * need before it's safe to emit `import type schema from '...'` in
 * the generator. Returns `null` for any other state (no candidate
 * found, no defineEnv, no default export) so the generator skips env
 * typing silently.
 */
export async function detectEnvFile(cwd: string, envFile: string): Promise<DiscoveredEnv | null> {
  // The CLI passes the literal default `'src/env.ts'` when the user
  // hasn't overridden it. Treat that as "use the search list" rather
  // than pinning to one path, so newer scaffolds at src/config/ keep
  // working without forcing every project to set typegen.envFile.
  const candidates: readonly string[] =
    envFile === 'src/env.ts' ? DEFAULT_ENV_FILE_CANDIDATES : [envFile]

  for (const candidate of candidates) {
    const abs = resolve(cwd, candidate)
    let source: string
    try {
      source = await readFile(abs, 'utf-8')
    } catch {
      continue
    }
    // Cheap heuristic: a schema-construction call AND a default
    // export. The default export must be the SCHEMA itself — the
    // generator emits `import type schema from '...'` and runs it
    // through schema-to-type inference. `loadEnvFromSchema(...)` is
    // deliberately NOT in the accept list because its return value is
    // the parsed env object, not the schema. The scaffold writes
    //   loadEnvFromSchema(envSchema)   // side effect only
    //   export default envSchema
    // (older projects also `export const env = loadEnvFromSchema(...)`;
    // only the default export is read either way). Detecting on
    // `loadEnvFromSchema` would also accept the anti-pattern
    //   export default loadEnvFromSchema(schema)
    // which would push the parsed *env value* into `InferSchemaOutput`
    // and emit a broken `KickEnv`.
    //
    // Accept lists:
    //   - `defineEnv(...)`                       — legacy Zod scaffold
    //   - `fromZod / fromValibot / fromYup(...)` — kickjs-schema adapters
    if (!/\bdefineEnv\s*\(/.test(source) && !/\bfrom(Zod|Valibot|Yup)\s*\(/.test(source)) {
      continue
    }
    if (!/export\s+default\b/.test(source)) continue
    // Reject the "default-export is the parsed env" pattern
    // explicitly. Without this guard, a file that constructs the
    // schema with `fromZod(...)` and then does
    // `export default loadEnvFromSchema(envSchema)` would slip past
    // the schema-construction check above and feed the parsed env's
    // value type into `InferSchemaOutput`.
    if (/export\s+default\s+loadEnvFromSchema\s*\(/.test(source)) continue
    return {
      filePath: abs,
      relativePath: toRelative(abs, cwd),
    }
  }

  return null
}

/** Detect duplicate class names across files */
export function findCollisions(classes: DiscoveredClass[]): ClassCollision[] {
  const groups = new Map<string, DiscoveredClass[]>()
  for (const cls of classes) {
    const arr = groups.get(cls.className) ?? []
    arr.push(cls)
    groups.set(cls.className, arr)
  }

  const collisions: ClassCollision[] = []
  for (const [className, group] of groups) {
    // Two declarations of the same class name in different files = collision.
    // Multiple decorators on the same file/class are NOT a collision.
    const distinctFiles = new Set(group.map((c) => c.filePath))
    if (distinctFiles.size > 1) {
      collisions.push({ className, classes: group })
    }
  }

  // Deterministic order
  collisions.sort((a, b) => a.className.localeCompare(b.className))
  return collisions
}

/**
 * Framework decorators that are known NOT to register context
 * contributors. Anything applied to a route that isn't one of these and
 * isn't a resolvable context decorator makes the route's key set
 * unprovable — an adopter's own decorator can wrap contributors of its
 * own (the composition recipe in the context-decorators guide does
 * exactly that), so "unrecognised" cannot be treated as "harmless".
 */
const CONTRIBUTOR_FREE_DECORATORS = new Set([
  'Controller',
  'Service',
  'Repository',
  'Injectable',
  'Component',
  'Module',
  'Middleware',
  'ApiQueryParams',
  'Public',
  'Roles',
  'Cron',
  'Cacheable',
  'CacheEvict',
  'FileUpload',
  'Asset',
  'Builder',
  'PostConstruct',
  'PreDestroy',
  'Value',
  'Inject',
  'Autowired',
])

/**
 * Resolve each route's provable context-key union, mutating `routes` in
 * place.
 *
 * The rule is "prove completeness or degrade". A route gets a key union
 * only when EVERY decorator applied to it (method and class) is either a
 * known contributor-free framework decorator or a context decorator whose
 * key we resolved. Anything unaccounted for — an unresolvable import, an
 * unrecognised decorator, an ambiguous binding name, or the presence of
 * non-decorator contributor registration anywhere in the project — yields
 * `null`, which downstream emits as `string` (today's behaviour).
 *
 * Degrading is always safe; narrowing wrongly is not. Because `require()`
 * narrowing rejects unknown keys, an over-narrow union turns a legitimate
 * call into a compile error. That fails loudly rather than silently, but
 * it is still a false alarm, and false alarms are how a feature like this
 * gets switched off.
 */
/** Strip a `.ts` / `.tsx` / `.js` / `.mjs` … extension and normalise slashes. */
function normalizeModulePath(p: string): string {
  return p
    .split(sep)
    .join('/')
    .replace(/\.[mc]?[tj]sx?$/, '')
}

/**
 * Does `specifier`, as written in `importerFile`, refer to `declFile`?
 *
 * Three forms, deliberately conservative — a `false` costs a route its
 * narrowing (safe), a wrong `true` credits a route with a key it doesn't
 * carry (not safe):
 *
 * - `''` — the decorator is declared in the importing file itself.
 * - relative (`./x`, `../contributors/x`) — resolved against the
 *   importer's directory, extension-insensitive, `/index` tolerated.
 * - anything else — a bare package specifier or a path alias. tsconfig
 *   `paths` aren't parsed here, but `@/*` → `./src/*` is what `kick new`
 *   scaffolds and is near-universal in adopter projects, so an alias-ish
 *   specifier is matched by path suffix. A real package specifier
 *   (`@acme/auth`) won't suffix-match any local file and so degrades,
 *   which is the outcome we want for a third-party decorator.
 */
function declarationMatchesImport(
  importerFile: string,
  specifier: string,
  declFile: string,
): boolean {
  const decl = normalizeModulePath(declFile)

  if (specifier === '') return decl === normalizeModulePath(importerFile)

  if (specifier.startsWith('.')) {
    const resolved = normalizeModulePath(resolve(dirname(importerFile), specifier))
    return decl === resolved || decl === `${resolved}/index`
  }

  // Alias or bare specifier. Drop a leading alias marker, then require the
  // remainder to be a path suffix of the declaration file.
  const tail = specifier.replace(/^[@~#]\//, '')
  // A scoped package (`@acme/auth`) keeps its `@`, so it can't suffix-match
  // a real file path and correctly falls through to `false`.
  if (tail === specifier && specifier.startsWith('@')) return false
  const normalizedTail = normalizeModulePath(tail)
  return decl === normalizedTail || decl.endsWith(`/${normalizedTail}`)
}

/**
 * Module `contributors()` resolved per controller. `'ambiguous'` marks a
 * controller mounted by more than one module where contributors are in
 * play — which set applies depends on which mount served the request, so
 * neither can be asserted.
 */
export type ModuleContributorsByController = Map<string, ContributorRefSet | 'ambiguous'>

/**
 * Attribute each module file's `contributors()` to the controllers that
 * same file mounts. Mirrors how `moduleMounts` already ties a mount path
 * to a controller — the hook and the mounts live on the same module
 * object, so they share a file.
 */
export function buildModuleContributorMap(
  extracts: (FileExtract | null)[],
): ModuleContributorsByController {
  const out: ModuleContributorsByController = new Map()
  const mountedBy = new Map<string, number>()

  for (const extract of extracts) {
    if (!extract) continue
    for (const { controller } of extract.moduleMounts) {
      mountedBy.set(controller, (mountedBy.get(controller) ?? 0) + 1)
    }
  }

  for (const extract of extracts) {
    if (!extract?.moduleContributors) continue
    for (const { controller } of extract.moduleMounts) {
      // Mounted twice AND contributors are involved — can't attribute.
      if ((mountedBy.get(controller) ?? 0) > 1) {
        out.set(controller, 'ambiguous')
        continue
      }
      const existing = out.get(controller)
      out.set(controller, existing === undefined ? extract.moduleContributors : 'ambiguous')
    }
  }

  return out
}

export function resolveRouteContextKeys(
  routes: DiscoveredRoute[],
  contextKeys: DiscoveredContextKey[],
  hasNonDecoratorContributors: boolean,
  moduleContributors: ModuleContributorsByController = new Map(),
  appContributors: ContributorRefSet[] = [],
): void {
  if (hasNonDecoratorContributors) {
    // An ADAPTER or PLUGIN `contributors()` — its body ships from a
    // package we can't read, so the keys it adds to every route are
    // unknowable and nothing is provable while one exists. Module hooks
    // and app-entry `contributors: [...]` no longer land here; both are
    // resolved below.
    for (const route of routes) route.contextKeys = null
    return
  }

  // Binding name → the context decorators exporting it. More than one
  // entry means the name is ambiguous project-wide and we refuse to guess.
  const byExportName = new Map<string, DiscoveredContextKey[]>()
  for (const ck of contextKeys) {
    if (!ck.exportName) continue
    const list = byExportName.get(ck.exportName)
    if (list) list.push(ck)
    else byExportName.set(ck.exportName, [ck])
  }

  for (const route of routes) {
    const applied = route.appliedDecorators
    if (!applied) {
      // Only the AST extractor records applied decorators. A route that
      // came from the regex fallback (unparseable file, mid-edit in watch
      // mode) has no decorator list, so nothing about it is provable.
      // Note the distinction from `[]`, which means "parsed fine, carries
      // no decorators" and IS provable.
      route.contextKeys = null
      continue
    }
    const keys = new Set<string>()
    let provable = true

    /**
     * Resolve one binding reference to the key it writes, or `null` when
     * it can't be pinned down. Name AND declaration file must both match:
     * matching on the name alone would credit a route that imports
     * `@LoadTenant` from an unrelated package with the project's own
     * `LoadTenant` key.
     */
    const resolveRef = (importerFile: string, ref: DecoratorRef): string | null => {
      if (ref.source === null) return null
      const matches = (byExportName.get(ref.identifier) ?? []).filter((ck) =>
        declarationMatchesImport(importerFile, ref.source as string, ck.filePath),
      )
      return matches.length === 1 ? matches[0].key : null
    }

    for (const dec of applied) {
      if (CONTRIBUTOR_FREE_DECORATORS.has(dec.identifier)) continue
      const key = resolveRef(route.filePath, dec)
      if (key === null) {
        provable = false
        break
      }
      keys.add(key)
    }

    // App-level `contributors: [...]` — applies to every route, so no
    // attribution is needed. Resolved once outside the loop would be
    // marginally faster; done here so a single unresolvable entry
    // degrades routes uniformly with the other paths.
    if (provable) {
      for (const set of appContributors) {
        if (!set.resolved) {
          provable = false
          break
        }
        for (const ref of set.refs) {
          const key = resolveRef(set.filePath, ref)
          if (key === null) {
            provable = false
            break
          }
          keys.add(key)
        }
        if (!provable) break
      }
    }

    // Module-level `contributors()` — applies to every route the module
    // mounts, so it unions into the route's key set the same way a
    // class-level decorator does. Precedence (method > class > module)
    // decides which registration wins for a duplicate key, not whether
    // the key is present, so a union is the right operation here.
    if (provable) {
      const fromModule = moduleContributors.get(route.controller)
      if (fromModule === 'ambiguous') {
        provable = false
      } else if (fromModule) {
        if (!fromModule.resolved) {
          provable = false
        } else {
          for (const ref of fromModule.refs) {
            const key = resolveRef(fromModule.filePath, ref)
            if (key === null) {
              provable = false
              break
            }
            keys.add(key)
          }
        }
      }
    }

    // Sorted so the emitted union is stable across runs — an unstable
    // order would show up as spurious drift under `kick typegen --check`.
    route.contextKeys = provable ? [...keys].toSorted() : null
  }
}

/**
 * The complete per-file extraction result. Every field here is a pure
 * function of a single file's source text — no cross-file context — so
 * the whole object is cacheable keyed by the file's signature.
 *
 * The one subtlety is `routes`: their `pathParams` are computed with an
 * EMPTY mount map (own-path params only). The cross-file mount prefix
 * is re-applied during the join phase of `scanProject`, which is a
 * cheap pure-JS recompute (no regex, no I/O). This keeps routes fully
 * cacheable even though their final `pathParams` depend on a sibling
 * module file's `routes()` mount path.
 */
export interface FileExtract {
  classes: DiscoveredClass[]
  tokens: DiscoveredToken[]
  injects: DiscoveredInject[]
  pluginsAndAdapters: DiscoveredPluginOrAdapter[]
  contextKeys: DiscoveredContextKey[]
  routeFlags: DiscoveredRouteFlag[]
  /** Routes with own-path `pathParams` only — mount prefix applied at join. */
  routes: DiscoveredRoute[]
  /** `{ controller, mountPath }` pairs from this file's `routes()` body. */
  moduleMounts: ModuleMount[]
  /** `import.meta.glob([...])` patterns (only non-empty for `*.module.ts`). */
  globPatterns: string[]
  /**
   * Contributor bindings referenced by this file's module `contributors()`
   * hook, or `null` when the file has no module hook. These apply to every
   * controller the same file mounts (see `moduleMounts`).
   *
   * `resolved: false` means the hook exists but contains something the
   * extractor couldn't enumerate — the mounted controllers' routes then
   * degrade rather than narrowing to a partial set.
   */
  moduleContributors?: ContributorRefSet | null
  /**
   * Contributor bindings from an app-level `contributors: [...]` option —
   * `bootstrap()`, `createWebApp()`, or `new Application()`. These apply
   * to every route in the application, so they need no attribution; their
   * keys union into all of them.
   */
  appContributors?: ContributorRefSet | null
  /**
   * This file registers context contributors somewhere other than a
   * method/class decorator — a `contributors()` module/adapter/plugin hook
   * or `bootstrap({ contributors: [...] })`.
   *
   * Presence, not resolution: those sites add keys to routes that carry no
   * corresponding decorator, so per-route narrowing can't be proven
   * complete anywhere in the project once one exists. Detecting them is
   * enough to degrade; resolving them is a later increment.
   */
  hasNonDecoratorContributors: boolean
}

/**
 * `contributors` used as an object property (`contributors: [...]`) or a
 * method (`contributors() {}` / `contributors: () =>`). Matches the
 * module, adapter, plugin, and bootstrap registration sites in one shot.
 */
const CONTRIBUTOR_REGISTRATION = /\bcontributors\s*(?::|\()/

/**
 * Run per-file extraction over one source string. Pure: depends only
 * on the file's own text, so the result is safe to cache by filesystem
 * signature (see `scanner-cache.ts`).
 *
 * AST-first (oxc-parser — exact decorator/argument parsing, template-
 * literal route paths, no balanced-delimiter heuristics), falling back
 * to the regex extractors when the file doesn't parse — mid-edit
 * syntax errors in watch mode still yield partial results that keep
 * the dev loop alive.
 */
export function extractFile(source: string, filePath: string, cwd: string): FileExtract {
  const ast = extractFileAst(source, filePath, cwd)
  // The AST path classifies each `contributors` occurrence — module hook
  // (attributable to the controllers that module mounts) vs adapter /
  // plugin / bootstrap (app-wide, forces degradation) — so its own value
  // is authoritative and must not be overwritten here.
  if (ast) return ast
  // The regex path can't tell the two apart, so it assumes the worse one.
  // Erring the other way would silently enable narrowing on a project
  // that registers contributors app-wide.
  return {
    ...extractFileRegex(source, filePath, cwd),
    hasNonDecoratorContributors: CONTRIBUTOR_REGISTRATION.test(source),
  }
}

/**
 * The original regex extraction pipeline — fallback for unparseable
 * sources and the parity baseline for the AST extractor's tests.
 */
export function extractFileRegex(source: string, filePath: string, cwd: string): FileExtract {
  const classes = extractClassesFromSource(source, filePath, cwd)
  return {
    classes,
    tokens: extractTokensFromSource(source, filePath, cwd),
    injects: extractInjectsFromSource(source, filePath, cwd),
    pluginsAndAdapters: extractPluginsAndAdaptersFromSource(source, filePath, cwd),
    // The regex fallback does not scan flags — the AST extractor owns that.
    routeFlags: [],
    contextKeys: extractContextKeysFromSource(source, filePath, cwd),
    // Empty mount map → own-path params only; prefix re-applied at join.
    routes: extractRoutesFromSource(source, filePath, cwd, classes, new Map()),
    moduleMounts: extractModuleMounts(source),
    globPatterns: /\.module\.[mc]?[tj]sx?$/.test(filePath) ? extractGlobPatterns(source) : [],
    // Overwritten by `extractFile`, which computes it once for both the
    // AST and regex paths so they can't disagree.
    hasNonDecoratorContributors: false,
  }
}

/**
 * Read + extract a single file, consulting the optional persistent
 * cache first. On a signature hit the file is not read at all — the
 * cached extract is returned directly. Returns null when the file
 * cannot be read (deleted mid-scan / permission error).
 */
async function loadFileExtract(
  file: string,
  cwd: string,
  cache: ScanCache | null,
): Promise<FileExtract | null> {
  const sig = cache ? await ScanCache.signature(file) : null
  if (cache && sig) {
    const hit = cache.get(file, sig)
    if (hit) {
      cache.set(file, sig, hit)
      return hit
    }
  }
  let source: string
  try {
    source = await readFile(file, 'utf-8')
  } catch {
    return null
  }
  const extract = extractFile(source, file, cwd)
  if (cache && sig) cache.set(file, sig, extract)
  return extract
}

/** Map a concurrency-bounded async fn over items, preserving order. */
async function mapConcurrent<T, R>(
  items: T[],
  limit: number,
  fn: (item: T, index: number) => Promise<R>,
): Promise<R[]> {
  const out: R[] = []
  let next = 0
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    for (;;) {
      const i = next++
      if (i >= items.length) return
      out[i] = await fn(items[i], i)
    }
  })
  await Promise.all(workers)
  return out
}

/**
 * Scan a project for decorated classes, createToken definitions, and
 * `@Inject` literal usages.
 *
 * Per-file extraction is read + parsed concurrently and, when
 * `opts.cacheDir` is set, served from a persistent signature cache so
 * unchanged files are never re-read on a watch/rebuild. The cross-file
 * join phase (mount-prefix resolution, orphan detection) always runs
 * over the full extract set, so cached entries can never desync output.
 */
export async function scanProject(opts: ScanOptions): Promise<ScanResult> {
  const root = resolve(opts.root)
  // Sort the walk output so the cross-file join sees files in the same
  // order the incremental path does (which sorts its working set). The
  // §3 mount-map is first-wins, so a stable order keeps a multi-mount
  // controller's pathParams identical across cold and incremental runs
  // (and across filesystems with different readdir ordering).
  const files = (await walk(root, opts)).toSorted()

  const cache = opts.cacheDir ? await ScanCache.load(opts.cacheDir) : null

  // Concurrent read + per-file extraction (cache-aware). I/O-bound, so
  // a modest fan-out hides per-file latency without thrashing the FD
  // table. Order is preserved for deterministic downstream iteration.
  const extracts = await mapConcurrent(files, 16, (file) => loadFileExtract(file, opts.cwd, cache))

  const joined = joinExtracts(files, extracts)
  const env = await detectEnvFile(opts.cwd, opts.envFile ?? 'src/env.ts')

  // Persist the refreshed cache (prunes entries for deleted files).
  if (cache) await cache.save()

  return { ...joined, env }
}

/** A precise set of filesystem changes, as reported by a watcher. */
export interface ScanDelta {
  /** Files added or modified since the last scan (absolute or cwd-relative). */
  changed: string[]
  /** Files deleted since the last scan. */
  removed: string[]
}

/**
 * Does `file` belong in the scan? Mirrors `walk()`'s ext + exclude
 * filtering so a watcher event for a `.d.ts`, a test, or a node_modules
 * file is ignored just as the full walk would ignore it.
 */
function isScannableFile(file: string, root: string, opts: ScanOptions): boolean {
  const exts = opts.extensions ?? DEFAULT_EXTENSIONS
  const excludes = opts.exclude ?? DEFAULT_EXCLUDES
  if (!file.startsWith(root + sep) && file !== root) return false
  if (!exts.some((ext) => file.endsWith(ext))) return false
  const rel = relative(opts.cwd, file)
  if (excludes.some((ex) => rel.includes(ex))) return false
  return true
}

/**
 * Incremental scan driven by an exact watcher delta (e.g. Vite's
 * chokidar events). Unlike `scanProject` this performs NO directory
 * walk and NO `stat()` of unchanged files: it loads the persistent
 * cache, re-extracts only the `changed` files, drops `removed` ones,
 * and re-runs the cheap cross-file join over the resulting set.
 *
 * Requires a warm cache. With no `cacheDir`, an empty cache (cold
 * start), it transparently falls back to a full `scanProject` so the
 * caller never has to special-case the first run.
 */
export async function scanProjectIncremental(
  opts: ScanOptions,
  delta: ScanDelta,
): Promise<ScanResult> {
  if (!opts.cacheDir) return scanProject(opts)
  const root = resolve(opts.root)
  const cache = await ScanCache.load(opts.cacheDir)
  const cachedFiles = cache.cachedFiles()
  if (cachedFiles.length === 0) return scanProject(opts)

  const removed = new Set(delta.removed.map((f) => resolve(opts.cwd, f)))
  const changed = delta.changed
    .map((f) => resolve(opts.cwd, f))
    .filter((f) => !removed.has(f) && isScannableFile(f, root, opts))
  const changedSet = new Set(changed)

  // Working set = (previously cached ∪ newly added) − removed.
  const working = new Set(cachedFiles)
  for (const f of changedSet) working.add(f)
  for (const f of removed) working.delete(f)

  // Re-extract only the changed files (concurrent). Everything else is
  // served from the cache without a read or a stat.
  const fresh = new Map<string, FileExtract>()
  await mapConcurrent(changed, 16, async (file) => {
    if (!working.has(file)) return
    const sig = await ScanCache.signature(file)
    let source: string
    try {
      source = await readFile(file, 'utf-8')
    } catch {
      working.delete(file)
      return
    }
    const extract = extractFile(source, file, opts.cwd)
    fresh.set(file, extract)
    if (sig) cache.set(file, sig, extract)
  })

  const orderedFiles = [...working].toSorted()
  const extracts = orderedFiles.map((file) => {
    const f = fresh.get(file)
    if (f) return f
    cache.carry(file) // keep the unchanged entry in the next saved cache
    return cache.peek(file)
  })

  const joined = joinExtracts(orderedFiles, extracts)
  const env = await detectEnvFile(opts.cwd, opts.envFile ?? 'src/env.ts')
  await cache.save()

  return { ...joined, env }
}

/**
 * Cross-file join over a set of per-file extracts: resolves mount-prefix
 * route params, detects glob-orphaned classes, concatenates and sorts
 * every discovered entity into a deterministic `ScanResult` (minus the
 * async `env` field, which the caller attaches). Pure and synchronous —
 * shared by both `scanProject` and `scanProjectIncremental`.
 */
function joinExtracts(files: string[], extracts: (FileExtract | null)[]): Omit<ScanResult, 'env'> {
  const classes: DiscoveredClass[] = []
  const routes: DiscoveredRoute[] = []
  const tokens: DiscoveredToken[] = []
  const injects: DiscoveredInject[] = []
  const pluginsAndAdapters: DiscoveredPluginOrAdapter[] = []
  const contextKeys: DiscoveredContextKey[] = []
  const routeFlags: DiscoveredRouteFlag[] = []

  // forinda/kick-js#235 §3 — build a `Controller → mountPath` map from every
  // module file's `routes()` body so per-route `pathParams` can include
  // the prefix params (e.g. `/orgs/:id`) without adopters re-declaring
  // `params:` on every method. First mount wins on duplicates (rare
  // multi-mount controllers — typically share the prefix shape).
  const mountPathByController = new Map<string, string>()
  // forinda/kick-js#1231 — and the base that mount hangs off, so the flat
  // route maps can be keyed per scope.
  //
  // NOT first-mount-wins, unlike the path above: a controller mounted twice,
  // once at the API base and once outside it, exists at both at runtime, and
  // one scope per controller has to pick one. Picking the first would move
  // its default-scope routes out of `KickRoutes.Api` and `kickRpc`, where
  // they were before this field existed and where the typed client's
  // `baseUrl` does reach them. So the default scope wins whenever any mount
  // declares it. (The mount PATH collapses first-wins regardless — that
  // predates this change; a multi-mount controller has always been emitted
  // under its first mount's path.)
  const mountScopeByController = new Map<string, MountScope>()
  for (const extract of extracts) {
    if (!extract) continue
    for (const { controller, mountPath, scope } of extract.moduleMounts) {
      if (!mountPathByController.has(controller)) mountPathByController.set(controller, mountPath)
      const declared = scope ?? DEFAULT_MOUNT_SCOPE
      const known = mountScopeByController.get(controller)
      if (
        known === undefined ||
        (known !== DEFAULT_MOUNT_SCOPE && declared === DEFAULT_MOUNT_SCOPE)
      ) {
        mountScopeByController.set(controller, declared)
      }
    }
  }

  // A per-file glob-pattern map drives the §4 orphan pass below without
  // re-reading module sources.
  const globPatternsByFile = new Map<string, string[]>()
  for (let i = 0; i < files.length; i++) {
    const extract = extracts[i]
    if (!extract) continue
    classes.push(...extract.classes)
    tokens.push(...extract.tokens)
    injects.push(...extract.injects)
    pluginsAndAdapters.push(...extract.pluginsAndAdapters)
    contextKeys.push(...extract.contextKeys)
    routeFlags.push(...extract.routeFlags)
    if (extract.globPatterns.length > 0) globPatternsByFile.set(files[i], extract.globPatterns)

    // Re-apply the cross-file mount prefix to each cached route's
    // pathParams. Routes were extracted with an empty mount map, so
    // their pathParams currently carry own-path params only.
    for (const route of extract.routes) {
      const mountPath = mountPathByController.get(route.controller)
      const mountScope = mountScopeByController.get(route.controller) ?? DEFAULT_MOUNT_SCOPE
      if (mountPath) {
        const fullPath = joinMountPath(mountPath, route.path)
        routes.push({
          ...route,
          pathParams: extractPathParams(fullPath),
          mountedPath: fullPath,
          mountScope,
        })
      } else {
        routes.push({ ...route, mountedPath: route.mountedPath ?? route.path, mountScope })
      }
    }
  }

  // Per-route context-key resolution. Runs after the route list is
  // complete because the decision is project-wide: one non-decorator
  // registration site anywhere degrades every route.
  resolveRouteContextKeys(
    routes,
    contextKeys,
    extracts.some((e) => e?.hasNonDecoratorContributors === true),
    buildModuleContributorMap(extracts),
    extracts.flatMap((e) => (e?.appContributors ? [e.appContributors] : [])),
  )

  // forinda/kick-js#235 §4 — for every module file, extract its
  // `import.meta.glob([...])` patterns and flag any decorated class
  // whose file sits inside the module directory but isn't matched by
  // a positive pattern. Catches the "added a new file type, forgot to
  // extend the glob" silent-degradation case.
  // Normalize Windows backslashes to forward slashes before any
  // slicing / startsWith / glob-matching — the rest of the scanner
  // already speaks forward-slash relative paths, but absolute
  // `filePath` values may carry the platform separator on Windows.
  const orphanedClasses: OrphanedClass[] = []
  for (const [moduleFile, patterns] of globPatternsByFile) {
    if (!/\.module\.[mc]?[tj]sx?$/.test(moduleFile)) continue
    if (patterns.length === 0) continue
    const moduleFilePosix = moduleFile.replaceAll(sep, '/')
    const moduleDir = moduleFilePosix.slice(0, moduleFilePosix.lastIndexOf('/'))
    for (const cls of classes) {
      // Skip module files themselves — they're scanner-synthesized
      // `decorator: 'Module'` entries that aren't glob contributors.
      if (cls.decorator === 'Module') continue
      const classFilePosix = cls.filePath.replaceAll(sep, '/')
      if (!classFilePosix.startsWith(moduleDir + '/')) continue
      if (classFilePosix === moduleFilePosix) continue
      const moduleRelative = classFilePosix.slice(moduleDir.length + 1)
      if (!fileMatchesAnyGlob(moduleRelative, patterns)) {
        orphanedClasses.push({
          className: cls.className,
          filePath: cls.filePath,
          relativePath: cls.relativePath,
          moduleFilePath: moduleFile,
          decorator: cls.decorator,
        })
      }
    }
  }

  // Deterministic ordering for stable .d.ts output
  classes.sort((a, b) => {
    if (a.className !== b.className) return a.className.localeCompare(b.className)
    return a.relativePath.localeCompare(b.relativePath)
  })
  tokens.sort(
    (a, b) => a.name.localeCompare(b.name) || a.relativePath.localeCompare(b.relativePath),
  )
  injects.sort(
    (a, b) => a.name.localeCompare(b.name) || a.relativePath.localeCompare(b.relativePath),
  )
  routes.sort(
    (a, b) => a.controller.localeCompare(b.controller) || a.method.localeCompare(b.method),
  )
  pluginsAndAdapters.sort(
    (a, b) => a.name.localeCompare(b.name) || a.relativePath.localeCompare(b.relativePath),
  )
  contextKeys.sort(
    (a, b) => a.key.localeCompare(b.key) || a.relativePath.localeCompare(b.relativePath),
  )

  const collisions = findCollisions(classes)

  orphanedClasses.sort(
    (a, b) =>
      a.relativePath.localeCompare(b.relativePath) || a.className.localeCompare(b.className),
  )

  return {
    classes,
    routes,
    tokens,
    injects,
    collisions,
    pluginsAndAdapters,
    contextKeys,
    routeFlags,
    orphanedClasses,
  }
}
