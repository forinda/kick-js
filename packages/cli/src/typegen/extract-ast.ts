/**
 * AST-based per-file extraction — oxc-parser replacement for the regex
 * extractors in `scanner.ts`.
 *
 * Produces the exact same {@link FileExtract} shape so the scanner's
 * cache / incremental / cross-file-join machinery is untouched. The
 * scanner calls {@link extractFileAst} first and falls back to the
 * regex path when the file doesn't parse (mid-edit syntax errors in
 * watch mode — regex still salvages partial results there).
 *
 * What AST extraction fixes over the regex path (forinda/kick-js#108):
 *   - template-literal route paths (`@Get(\`/v1/users/:id\`)`) — regex
 *     silently fell back to `/`
 *   - nested parens/braces inside stacked decorator args
 *   - string literals containing `(`/`)`/`{`/`}` skewing the
 *     balanced-delimiter walkers
 *   - aliased named imports in schema-ref resolution
 *
 * Everything here is pure (depends only on the source text), so results
 * stay safe to cache by filesystem signature.
 */
import { relative, sep } from 'node:path'

import { parseSync } from 'oxc-parser'

import {
  DECORATOR_NAMES,
  type DecoratorName,
  type DiscoveredClass,
  type DiscoveredContextKey,
  type DiscoveredRouteFlag,
  type DiscoveredInject,
  type DiscoveredPluginOrAdapter,
  type DiscoveredRoute,
  type DiscoveredToken,
  type DecoratorRef,
  type ContributorRefSet,
  type FileExtract,
  type ModuleMount,
  type SchemaRef,
} from './scanner'
import { DEFAULT_MOUNT_SCOPE, mountScopeOf, type MountScope } from './mount-scope'

// scanner.ts ⇄ extract-ast.ts is an import cycle (scanner calls
// extractFileAst; we need its DECORATOR_NAMES). Type imports are erased,
// but reading the DECORATOR_NAMES *value* during this module's init
// would hit the TDZ while scanner is still evaluating — so the set is
// built lazily on first extraction instead.
let decoratorNameSet: Set<string> | null = null
function getDecoratorNameSet(): Set<string> {
  decoratorNameSet ??= new Set<string>(DECORATOR_NAMES)
  return decoratorNameSet
}

// oxc-parser returns ESTree-shaped plain objects. We walk them
// structurally; a tiny structural node type keeps us honest without
// pulling in the full @oxc-project/types surface.
interface Node {
  type: string
  [key: string]: unknown
}

const HTTP_DECORATORS = new Set(['Get', 'Post', 'Put', 'Delete', 'Patch'])

function isNode(value: unknown): value is Node {
  return typeof value === 'object' && value !== null && typeof (value as Node).type === 'string'
}

/** Depth-first walk over every AST node (objects with a string `type`). */
function walk(node: unknown, visit: (node: Node) => void): void {
  if (Array.isArray(node)) {
    for (const item of node) walk(item, visit)
    return
  }
  if (!isNode(node)) return
  visit(node)
  for (const key of Object.keys(node)) {
    if (key === 'type') continue
    const value = node[key]
    if (typeof value === 'object' && value !== null) walk(value, visit)
  }
}

/** Static string value of a literal / no-substitution template, else null. */
function stringValue(node: unknown): string | null {
  if (!isNode(node)) return null
  if (node.type === 'Literal' && typeof node.value === 'string') return node.value
  if (node.type === 'TemplateLiteral') {
    const quasis = node.quasis as Node[] | undefined
    const expressions = node.expressions as unknown[] | undefined
    if (quasis?.length === 1 && (expressions?.length ?? 0) === 0) {
      const cooked = (quasis[0] as { value?: { cooked?: string } }).value?.cooked
      return typeof cooked === 'string' ? cooked : null
    }
  }
  return null
}

function identifierName(node: unknown): string | null {
  return isNode(node) && node.type === 'Identifier' ? (node.name as string) : null
}

/** Callee name for `name(...)` calls (plain identifier callees only). */
function calleeName(call: Node): string | null {
  return identifierName(call.callee)
}

/** Object-literal property lookup by static key name. */
function getProp(obj: Node | null, name: string): Node | null {
  if (!obj || obj.type !== 'ObjectExpression') return null
  for (const prop of (obj.properties as Node[] | undefined) ?? []) {
    if (prop.type !== 'Property') continue
    const key = prop.key as Node
    const keyName =
      identifierName(key) ?? (key.type === 'Literal' ? String(key.value) : stringValue(key))
    if (keyName === name) return prop.value as Node
  }
  return null
}

/** First argument when it's an object literal, else null. */
function firstObjectArg(call: Node): Node | null {
  const arg = (call.arguments as Node[] | undefined)?.[0]
  return isNode(arg) && arg.type === 'ObjectExpression' ? arg : null
}

function extractStringArrayProp(obj: Node | null, key: string): string[] {
  const value = getProp(obj, key)
  if (!isNode(value) || value.type !== 'ArrayExpression') return []
  const out: string[] = []
  for (const el of (value.elements as unknown[] | undefined) ?? []) {
    const s = stringValue(el)
    if (s !== null) out.push(s)
  }
  return out
}

function toRelative(filePath: string, cwd: string): string {
  return relative(cwd, filePath).split(sep).join('/')
}

function extractPathParams(path: string): string[] {
  const matches = path.match(/:([a-zA-Z_]\w*)/g) ?? []
  return matches.map((m) => m.slice(1))
}

/** Mirrors scanner.ts joinMountPath — slash-edge handling for #235 §3. */
function joinMountPath(mountPath: string, routePath: string): string {
  const prefix = mountPath.endsWith('/') ? mountPath.slice(0, -1) : mountPath
  if (!routePath || routePath === '/') return prefix || '/'
  const suffix = routePath.startsWith('/') ? routePath : '/' + routePath
  return prefix + suffix || '/'
}

/** `implements` clause includes `name`? */
function classImplements(cls: Node, name: string): boolean {
  for (const impl of (cls.implements as Node[] | undefined) ?? []) {
    const expr = (impl.expression ?? impl) as Node
    if (identifierName(expr) === name) return true
    // Qualified form (`kick.AppModule`) — match the rightmost segment.
    if (expr.type === 'TSQualifiedName' || expr.type === 'MemberExpression') {
      const right = (expr.right ?? expr.property) as Node | undefined
      if (right && identifierName(right) === name) return true
    }
  }
  return false
}

/** Decorators attached to a class / method / property / param node. */
function decoratorsOf(node: Node): Node[] {
  return (node.decorators as Node[] | undefined) ?? []
}

/** `@Name(...)` decorator → { name, call } (call-expression form only). */
function decoratorCall(dec: Node): { name: string; call: Node } | null {
  const expr = dec.expression as Node
  if (!isNode(expr) || expr.type !== 'CallExpression') return null
  const name = calleeName(expr)
  return name ? { name, call: expr } : null
}

interface ImportBinding {
  source: string
}

/**
 * Per-file context shared by the extract passes: import map (local
 * binding name → module specifier) and the set of top-level const names
 * (same-file schema refs resolve to the `''` sentinel).
 */
interface FileContext {
  imports: Map<string, ImportBinding>
  topLevelConsts: Set<string>
  /** Top-level names the file exports (`export const X`, `export { X }`). */
  exported: Set<string>
}

function buildFileContext(program: Node): FileContext {
  const imports = new Map<string, ImportBinding>()
  const topLevelConsts = new Set<string>()
  const exported = new Set<string>()
  for (const stmt of (program.body as Node[] | undefined) ?? []) {
    // `export { X }` (not a re-export `from` another module). `export { X as Y }`
    // makes only `Y` importable, so `X` stays unexported.
    if (stmt.type === 'ExportNamedDeclaration' && !stmt.source) {
      for (const spec of (stmt.specifiers as Node[] | undefined) ?? []) {
        const local = identifierName(spec.local)
        if (local && local === identifierName(spec.exported)) exported.add(local)
      }
    }
    if (stmt.type === 'ImportDeclaration') {
      const source = stringValue(stmt.source) ?? ''
      for (const spec of (stmt.specifiers as Node[] | undefined) ?? []) {
        const local = identifierName(spec.local)
        if (local) imports.set(local, { source })
      }
      continue
    }
    // `const X = ...` / `export const X = ...` at top level
    const decl =
      stmt.type === 'VariableDeclaration'
        ? stmt
        : stmt.type === 'ExportNamedDeclaration' && isNode(stmt.declaration)
          ? (stmt.declaration as Node)
          : null
    if (isNode(decl) && decl.type === 'VariableDeclaration') {
      for (const d of (decl.declarations as Node[] | undefined) ?? []) {
        const name = identifierName(d.id)
        if (name) topLevelConsts.add(name)
        if (name && stmt !== decl) exported.add(name)
      }
    }
  }
  return { imports, topLevelConsts, exported }
}

/**
 * Mirror of scanner.ts `resolveImportSource` semantics on top of the
 * AST import map: imported → module specifier, exported same-file const →
 * `''` sentinel, otherwise null (`unexported` when it's a same-file const
 * the generated types can't import).
 */
function resolveSchemaRef(identifier: string, ctx: FileContext): SchemaRef {
  const imported = ctx.imports.get(identifier)
  if (imported) return { identifier, source: imported.source }
  if (ctx.topLevelConsts.has(identifier)) {
    // The generated types import it by name, which needs an export.
    return ctx.exported.has(identifier)
      ? { identifier, source: '' }
      : { identifier, source: null, unexported: true }
  }
  return { identifier, source: null }
}

/**
 * Every decorator applied at a site, as `{ identifier, source }`, with the
 * HTTP verb decorators (which *are* the route) filtered out.
 *
 * Deliberately unclassified here: the extractor sees one file at a time
 * and can't know whether `@LoadTenant` resolves to a context contributor,
 * a framework decorator, or an adopter's own wrapper. The scanner's join
 * phase makes that call with the whole project in view — see
 * `resolveRouteContextKeys`. Keeping the policy in one place is what
 * makes "degrade when unprovable" auditable.
 */
function appliedDecoratorRefs(decorators: Node[], ctx: FileContext): DecoratorRef[] {
  const out: DecoratorRef[] = []
  for (const dec of decorators) {
    // `@Foo(...)` → callee identifier; `@Foo` → the expression itself.
    const call = decoratorCall(dec)
    const name = call ? call.name : identifierName((dec as { expression?: Node }).expression)
    if (!name || HTTP_DECORATORS.has(name)) continue
    const imported = ctx.imports.get(name)
    out.push({
      identifier: name,
      // '' = declared in this same file, null = couldn't be resolved.
      source: imported ? imported.source : ctx.topLevelConsts.has(name) ? '' : null,
    })
  }
  return out
}

/** Entry points taking `ApplicationOptions`, keyed by their framework module. */
const APP_ENTRY_BINDINGS = new Set(['bootstrap', 'createWebApp', 'Application'])

/**
 * Is `name` one of the framework's app entry points, imported from the
 * framework?
 *
 * The import check is load-bearing, not decoration. Matching on the bare
 * name would classify an adopter's own local `bootstrap()` wrapper as an
 * app-entry site and union whatever its options object called
 * `contributors` into EVERY route's key set — asserting keys that may not
 * exist. That is a false narrow, and under `require()` gating a false
 * narrow means a call that should compile does, or worse one that
 * shouldn't. Decorator bindings are matched against their declaration
 * file for the same reason (see `declarationMatchesImport`); this is the
 * equivalent check for call sites.
 *
 * An unrecognised callee simply isn't classified as app-level, so its
 * `contributors` falls through to `hasNonDecoratorContributors` and
 * degrades the project — the safe direction.
 */
function isFrameworkAppEntry(name: string, ctx: FileContext): boolean {
  if (!APP_ENTRY_BINDINGS.has(name)) return false
  const source = ctx.imports.get(name)?.source
  // `@forinda/kickjs` and its subpaths (`/web` exports createWebApp).
  return source === '@forinda/kickjs' || (source?.startsWith('@forinda/kickjs/') ?? false)
}

/**
 * Collect the contributor bindings referenced inside a module's
 * `contributors()` hook.
 *
 * The two supported forms are the two the guide documents:
 *
 * ```ts
 * contributors: () => [LoadTenant.registration]
 * contributors: () => [LoadTenant.with({ source: 'subdomain' }).registration]
 * ```
 *
 * `resolved` is false when the hook contains anything else — a spread, a
 * helper call, a variable holding the array. Narrowing then degrades for
 * that module's routes rather than reporting a partial set, since a
 * missing key produces a false compile error on `ctx.require()`.
 */
function collectContributorRefs(
  hook: Node,
  ctx: FileContext,
): { refs: DecoratorRef[]; resolved: boolean } {
  const unresolved = { refs: [] as DecoratorRef[], resolved: false }

  // Structural, not a free walk. A walk that merely collects every
  // `.registration` it can see reports `resolved: true` for a hook like
  // `contributors: () => buildContributors()` — nothing to collect, so
  // nothing looks wrong — and the route is then narrowed to a set that
  // omits whatever the helper returns.
  const returned = returnedExpression(hook)
  if (!returned || returned.type !== 'ArrayExpression') return unresolved

  const refs: DecoratorRef[] = []
  for (const element of (returned.elements as unknown[] | undefined) ?? []) {
    // A hole, a spread, or anything that isn't a plain member expression
    // means we can't enumerate the list.
    if (!isNode(element) || element.type !== 'MemberExpression') return unresolved
    if (identifierName(element.property) !== 'registration') return unresolved

    const object = element.object as Node
    // `LoadTenant.registration`
    let name = identifierName(object)
    // `LoadTenant.with({...}).registration`
    if (!name && isNode(object) && object.type === 'CallExpression') {
      const callee = object.callee as Node
      if (
        isNode(callee) &&
        callee.type === 'MemberExpression' &&
        identifierName(callee.property) === 'with'
      ) {
        name = identifierName(callee.object)
      }
    }
    if (!name) return unresolved

    const imported = ctx.imports.get(name)
    refs.push({
      identifier: name,
      source: imported ? imported.source : ctx.topLevelConsts.has(name) ? '' : null,
    })
  }

  return { refs, resolved: true }
}

/**
 * The expression a hook returns: the body of a concise arrow, or the
 * argument of the single top-level `return` in a block body. Returns null
 * for anything less obvious (multiple returns, conditional returns),
 * which callers treat as unresolvable.
 */
function returnedExpression(hook: Node): Node | null {
  const value = (hook.value ?? hook) as Node
  if (!isNode(value)) return null

  // App-level `contributors: [X.registration]` is a bare array option, not
  // a hook — `ApplicationOptions.contributors` is `ContributorRegistrations`
  // where `AppModule.contributors` is `(): ContributorRegistrations`.
  if (value.type === 'ArrayExpression') return value

  const body = value.body as Node | undefined
  if (!isNode(body)) return null

  if (body.type !== 'BlockStatement') return body // concise arrow body

  const statements = ((body.body as Node[] | undefined) ?? []).filter(
    (s) => s.type === 'ReturnStatement',
  )
  if (statements.length !== 1) return null
  const argument = statements[0].argument as Node | undefined
  return isNode(argument) ? argument : null
}

/** Schema field (`body:` / `query:` / `params:`) — bare identifiers only. */
function schemaFieldRef(options: Node | null, field: string, ctx: FileContext): SchemaRef | null {
  const value = getProp(options, field)
  const name = identifierName(value)
  return name ? resolveSchemaRef(name, ctx) : null
}

interface QueryParamsConfig {
  filterable: string[]
  sortable: string[]
  searchable: string[]
}

/**
 * `@ApiQueryParams(...)` on a method — inline object literal or a
 * same-file const reference. Present-but-opaque (imported config,
 * column-object map, function call) → empty arrays, mirroring the
 * regex path's "decorator exists but nothing statically extractable".
 */
function extractApiQueryParams(
  methodDecorators: Node[],
  topLevelConstInits: Map<string, Node>,
): QueryParamsConfig | null {
  for (const dec of methodDecorators) {
    const dc = decoratorCall(dec)
    if (!dc || dc.name !== 'ApiQueryParams') continue
    const arg = (dc.call.arguments as Node[] | undefined)?.[0]
    let obj: Node | null = null
    if (isNode(arg) && arg.type === 'ObjectExpression') {
      obj = arg
    } else {
      const refName = identifierName(arg)
      if (refName) {
        const init = topLevelConstInits.get(refName)
        if (init && init.type === 'ObjectExpression') obj = init
      }
    }
    return {
      filterable: extractStringArrayProp(obj, 'filterable'),
      sortable: extractStringArrayProp(obj, 'sortable'),
      searchable: extractStringArrayProp(obj, 'searchable'),
    }
  }
  return null
}

/**
 * Parse + extract one source file. Returns `null` when oxc reports
 * parse errors — the caller falls back to the regex extractors, which
 * tolerate broken mid-edit sources by matching whatever still looks
 * right.
 */
export function extractFileAst(source: string, filePath: string, cwd: string): FileExtract | null {
  let program: Node
  try {
    const result = parseSync(filePath, source)
    if (result.errors.length > 0) return null
    program = result.program as unknown as Node
  } catch {
    return null
  }

  const relPath = toRelative(filePath, cwd)
  const ctx = buildFileContext(program)

  const classes: DiscoveredClass[] = []
  const tokens: DiscoveredToken[] = []
  const injects: DiscoveredInject[] = []
  const pluginsAndAdapters: DiscoveredPluginOrAdapter[] = []
  const contextKeys: DiscoveredContextKey[] = []
  const routeFlags: DiscoveredRouteFlag[] = []
  const seenRouteFlags = new Set<string>()
  const routes: DiscoveredRoute[] = []
  const moduleMounts: ModuleMount[] = []
  const globPatterns: string[] = []

  const seenHelperNames = new Set<string>()
  const seenContextKeys = new Set<string>()

  // `const LoadTenant = defineHttpContextDecorator({...})` — map the init
  // CallExpression back to the binding it's assigned to, so an applied
  // `@LoadTenant` decorator can later be resolved to the key it writes.
  // The walk below visits call expressions without their parent, hence
  // the pre-pass.
  const bindingByInit = new Map<Node, string>()
  walk(program, (node) => {
    if (node.type !== 'VariableDeclarator') return
    const name = identifierName(node.id)
    const init = node.init
    if (name && isNode(init)) bindingByInit.set(init, name)
  })
  const seenTokenNodes = new Set<Node>()
  /** Top-level `const X = <init>` map for @ApiQueryParams const refs. */
  const topLevelConstInits = new Map<string, Node>()

  for (const stmt of (program.body as Node[] | undefined) ?? []) {
    const decl =
      stmt.type === 'VariableDeclaration'
        ? stmt
        : stmt.type === 'ExportNamedDeclaration' && isNode(stmt.declaration)
          ? (stmt.declaration as Node)
          : null
    if (isNode(decl) && decl.type === 'VariableDeclaration') {
      for (const d of (decl.declarations as Node[] | undefined) ?? []) {
        const name = identifierName(d.id)
        if (name && isNode(d.init)) topLevelConstInits.set(name, d.init as Node)
      }
    }
  }

  // ── Pass 1: top-level statements — classes + defineModule consts ──────
  const exportedClasses: Array<{ cls: Node; isDefault: boolean }> = []
  for (const stmt of (program.body as Node[] | undefined) ?? []) {
    if (stmt.type === 'ExportNamedDeclaration' && isNode(stmt.declaration)) {
      const d = stmt.declaration as Node
      if (d.type === 'ClassDeclaration') exportedClasses.push({ cls: d, isDefault: false })
    } else if (stmt.type === 'ExportDefaultDeclaration' && isNode(stmt.declaration)) {
      const d = stmt.declaration as Node
      if (d.type === 'ClassDeclaration') exportedClasses.push({ cls: d, isDefault: true })
    }
  }

  for (const { cls, isDefault } of exportedClasses) {
    const className = identifierName(cls.id)
    if (!className) continue

    // First call-form decorator whose name is in DECORATOR_NAMES — same
    // pick as the regex (first in the stack wins).
    let tagged: DecoratorName | null = null
    for (const dec of decoratorsOf(cls)) {
      const dc = decoratorCall(dec)
      if (dc && getDecoratorNameSet().has(dc.name)) {
        tagged = dc.name as DecoratorName
        break
      }
    }
    if (tagged) {
      classes.push({ className, decorator: tagged, filePath, relativePath: relPath, isDefault })
    } else if (classImplements(cls, 'AppModule')) {
      classes.push({
        className,
        decorator: 'Module',
        filePath,
        relativePath: relPath,
        isDefault,
      })
    }
  }

  // v4 factory modules: `export const XModule = defineModule({...})`
  for (const stmt of (program.body as Node[] | undefined) ?? []) {
    if (stmt.type !== 'ExportNamedDeclaration' || !isNode(stmt.declaration)) continue
    const d = stmt.declaration as Node
    if (d.type !== 'VariableDeclaration') continue
    for (const declarator of (d.declarations as Node[] | undefined) ?? []) {
      const name = identifierName(declarator.id)
      const init = declarator.init as Node | undefined
      if (!name || !isNode(init) || init.type !== 'CallExpression') continue
      if (calleeName(init) !== 'defineModule') continue
      if (classes.some((c) => c.className === name)) continue
      classes.push({
        className: name,
        decorator: 'Module',
        filePath,
        relativePath: relPath,
        isDefault: false,
      })
    }
  }

  // ── Pass 2: whole-tree walk — tokens, injects, helpers, globs ─────────
  walk(program, (node) => {
    // createToken('name') — const-bound (variable) or bare (null)
    if (node.type === 'VariableDeclarator') {
      const init = node.init as Node | undefined
      if (isNode(init) && init.type === 'CallExpression' && calleeName(init) === 'createToken') {
        const name = stringValue((init.arguments as Node[] | undefined)?.[0])
        if (name !== null) {
          seenTokenNodes.add(init)
          tokens.push({
            name,
            variable: identifierName(node.id),
            filePath,
            relativePath: relPath,
          })
        }
      }
      return
    }

    if (node.type !== 'CallExpression') {
      // import.meta.glob handled below (CallExpression); decorators are
      // reached through their owning class/method nodes, but @Inject can
      // appear on constructor params too — catch every decorator node.
      if (node.type === 'Decorator') {
        const dc = decoratorCall(node)
        if (dc?.name === 'Inject') {
          const lit = stringValue((dc.call.arguments as Node[] | undefined)?.[0])
          if (lit !== null) injects.push({ name: lit, filePath, relativePath: relPath })
        }
      }
      return
    }

    const callee = node.callee as Node
    const name = calleeName(node)

    // Bare createToken('name') not consumed by the declarator pass
    if (name === 'createToken' && !seenTokenNodes.has(node)) {
      const tokenName = stringValue((node.arguments as Node[] | undefined)?.[0])
      if (tokenName !== null) {
        tokens.push({ name: tokenName, variable: null, filePath, relativePath: relPath })
      }
      return
    }

    // defineAdapter({ name }) / definePlugin({ name })
    if (name === 'defineAdapter' || name === 'definePlugin') {
      const literal = stringValue(getProp(firstObjectArg(node), 'name'))
      if (literal !== null) {
        const kind = name === 'definePlugin' ? 'plugin' : 'adapter'
        const dedupeKey = `${name}::${literal}::${filePath}`
        if (!seenHelperNames.has(dedupeKey)) {
          seenHelperNames.add(dedupeKey)
          pluginsAndAdapters.push({ kind, name: literal, filePath, relativePath: relPath })
        }
      }
      return
    }

    // defineRouteFlag('name') — the name is a positional string literal, and
    // an explicit value type (`defineRouteFlag<{ rpm: number }>('x')`) is
    // taken verbatim from the source span. Nothing else to resolve: a flag has
    // no deps and no per-route narrowing, which is why this is one branch
    // where a context key needs a graph.
    if (name === 'defineRouteFlag') {
      const flagName = stringValue((node as { arguments?: Node[] }).arguments?.[0])
      if (flagName !== null && !seenRouteFlags.has(flagName)) {
        seenRouteFlags.add(flagName)
        const typeArgs = (node as { typeArguments?: { start: number; end: number } }).typeArguments
        const raw = typeArgs ? source.slice(typeArgs.start, typeArgs.end) : null
        routeFlags.push({
          name: flagName,
          // Strip the surrounding angle brackets: `<{ rpm: number }>` → `{ rpm: number }`.
          valueType: raw ? raw.slice(1, -1).trim() : null,
          filePath,
          relativePath: relPath,
        })
      }
      return
    }

    // defineContextDecorator({ key }) / defineHttpContextDecorator({ key })
    // — direct form
    if (name === 'defineContextDecorator' || name === 'defineHttpContextDecorator') {
      const key = stringValue(getProp(firstObjectArg(node), 'key'))
      if (key !== null && !seenContextKeys.has(key)) {
        seenContextKeys.add(key)
        contextKeys.push({
          key,
          exportName: bindingByInit.get(node) ?? null,
          filePath,
          relativePath: relPath,
        })
      }
      return
    }

    // Curried form: define(Http)ContextDecorator.withParams<P>()({ key })
    // — outer call's callee is the inner `withParams()` call.
    if (isNode(callee) && callee.type === 'CallExpression') {
      const innerCallee = callee.callee as Node
      if (
        isNode(innerCallee) &&
        innerCallee.type === 'MemberExpression' &&
        identifierName(innerCallee.property) === 'withParams'
      ) {
        const base = identifierName(innerCallee.object)
        if (base === 'defineContextDecorator' || base === 'defineHttpContextDecorator') {
          const key = stringValue(getProp(firstObjectArg(node), 'key'))
          if (key !== null && !seenContextKeys.has(key)) {
            seenContextKeys.add(key)
            contextKeys.push({
              key,
              exportName: bindingByInit.get(node) ?? null,
              filePath,
              relativePath: relPath,
            })
          }
        }
      }
      return
    }

    // import.meta.glob('...' | [...]) — module files only (caller gates)
    if (
      isNode(callee) &&
      callee.type === 'MemberExpression' &&
      identifierName(callee.property) === 'glob'
    ) {
      const obj = callee.object as Node
      if (isNode(obj) && obj.type === 'MetaProperty') {
        // Flatten every string literal across the args — matches the
        // regex behaviour (single string + array forms, options object
        // strings included only if literal; in practice options carry
        // booleans).
        walk(node.arguments, (argNode) => {
          const s = stringValue(argNode)
          if (s !== null) globPatterns.push(s)
        })
      }
    }
  })

  // ── Pass 3: class bodies — routes + class-style adapters ─────────────
  const allClasses: Array<{ cls: Node; className: string }> = []
  walk(program, (node) => {
    if (node.type === 'ClassDeclaration' || node.type === 'ClassExpression') {
      const className = identifierName(node.id)
      if (className) allClasses.push({ cls: node, className })
    }
  })

  for (const { cls, className } of allClasses) {
    const discovered = classes.find((c) => c.className === className)
    const body = (cls.body as Node | undefined)?.body as Node[] | undefined

    // Class-style adapters: `class X implements AppAdapter { name = '...' }`
    if (classImplements(cls, 'AppAdapter')) {
      for (const member of body ?? []) {
        if (member.type !== 'PropertyDefinition') continue
        if (identifierName(member.key) !== 'name') continue
        const literal = stringValue(member.value)
        if (literal === null) continue
        const dedupeKey = `class::${literal}::${filePath}`
        if (!seenHelperNames.has(dedupeKey)) {
          seenHelperNames.add(dedupeKey)
          pluginsAndAdapters.push({
            kind: 'adapter',
            name: literal,
            filePath,
            relativePath: relPath,
          })
        }
        break
      }
    }

    for (const member of body ?? []) {
      if (member.type !== 'MethodDefinition') continue
      const methodName = identifierName(member.key)
      if (!methodName) continue

      // Module mounts: `routes() { ... }` bodies — zip path/controller
      // pairs in source order (works for the class form; the object-
      // method form inside defineModule(build) is handled below).
      if (methodName === 'routes') {
        collectMounts(member.value as Node, moduleMounts)
        continue
      }

      // Route handlers — every HTTP decorator on the method emits one
      // route (stacked verbs = multiple routes, same as the regex).
      if (!discovered) continue
      const decs = decoratorsOf(member)
      const apiQp = extractApiQueryParams(decs, topLevelConstInits)
      // Method- AND class-level decorators both contribute to the route's
      // context keys (class-level applies to every method on it).
      const appliedDecorators = [
        ...appliedDecoratorRefs(decoratorsOf(cls), ctx),
        ...appliedDecoratorRefs(decs, ctx),
      ]
      for (const dec of decs) {
        const dc = decoratorCall(dec)
        if (!dc || !HTTP_DECORATORS.has(dc.name)) continue
        const args = (dc.call.arguments as Node[] | undefined) ?? []
        const rawPath = stringValue(args[0])
        const path = rawPath && rawPath.length > 0 ? rawPath : '/'
        const options = isNode(args[1]) && args[1].type === 'ObjectExpression' ? args[1] : null

        routes.push({
          controller: className,
          method: methodName,
          httpMethod: dc.name.toUpperCase() as DiscoveredRoute['httpMethod'],
          path,
          // extractFile contract: own-path params only — the cross-file
          // join re-applies mount prefixes (scanner.ts joinExtracts).
          pathParams: extractPathParams(path),
          queryFilterable: apiQp?.filterable ?? null,
          querySortable: apiQp?.sortable ?? null,
          querySearchable: apiQp?.searchable ?? null,
          bodySchema: schemaFieldRef(options, 'body', ctx),
          querySchema: schemaFieldRef(options, 'query', ctx),
          paramsSchema: schemaFieldRef(options, 'params', ctx),
          responseSchema: schemaFieldRef(options, 'response', ctx),
          filePath,
          relativePath: relPath,
          controllerIsDefaultExport: discovered.isDefault,
          appliedDecorators,
          // Per-file contract: own path only (parity with the regex
          // extractor's empty-mount default); joinExtracts overwrites with
          // the cross-file mount-joined path.
          mountedPath: path,
        })
      }
    }
  }

  // Object-method `routes()` (defineModule build objects and friends).
  walk(program, (node) => {
    if (node.type !== 'Property' || identifierName(node.key) !== 'routes') return
    const value = node.value as Node
    if (
      isNode(value) &&
      (value.type === 'FunctionExpression' || value.type === 'ArrowFunctionExpression')
    ) {
      collectMounts(value, moduleMounts)
    }
  })

  // ── Module-level `contributors()` ──────────────────────────────────
  //
  // `AppModule` declares `contributors?()` and `routes()` as siblings, so
  // a `contributors` member sitting next to a `routes` member IS the
  // module hook. That distinction matters: `bootstrap({ contributors })`
  // and `definePlugin({ contributors })` apply app-wide and can't be
  // attributed to any particular route, so they still force degradation.
  // Anything not positively classified as module-level is treated as one
  // of those.
  const moduleContributorNodes = new Set<Node>()
  const allContributorNodes = new Set<Node>()

  walk(program, (node) => {
    const isProp = node.type === 'Property' && identifierName(node.key) === 'contributors'
    const isMethod = node.type === 'MethodDefinition' && identifierName(node.key) === 'contributors'
    if (isProp || isMethod) allContributorNodes.add(node)
  })

  /** Members of an object literal or class body, whichever this is. */
  const membersOf = (container: Node): Node[] =>
    ((container.properties ?? (container.body as Node | undefined)?.body) as Node[] | undefined) ??
    []

  walk(program, (node) => {
    if (node.type !== 'ObjectExpression' && node.type !== 'ClassDeclaration') return
    const members = membersOf(node)
    const names = members.map((m) => identifierName(m.key))
    if (!names.includes('routes')) return
    for (const member of members) {
      if (identifierName(member.key) === 'contributors') moduleContributorNodes.add(member)
    }
  })

  // App-level `contributors: [...]` — `bootstrap()`, `createWebApp()`, and
  // `new Application()` all take `ApplicationOptions`. These apply to
  // EVERY route, so unlike a module hook they need no attribution: their
  // keys union into all of them.
  const appContributorNodes = new Set<Node>()
  walk(program, (node) => {
    const callee =
      node.type === 'CallExpression'
        ? calleeName(node)
        : node.type === 'NewExpression'
          ? identifierName(node.callee)
          : null
    if (callee === null) return
    if (!isFrameworkAppEntry(callee, ctx)) return
    const options = firstObjectArg(node)
    if (!options) return
    for (const prop of (options.properties as Node[] | undefined) ?? []) {
      if (prop.type === 'Property' && identifierName(prop.key) === 'contributors') {
        appContributorNodes.add(prop)
      }
    }
  })

  const collectFrom = (nodes: Set<Node>): ContributorRefSet | null => {
    if (nodes.size === 0) return null
    const refs: DecoratorRef[] = []
    let resolved = true
    for (const node of nodes) {
      const collected = collectContributorRefs(node, ctx)
      if (!collected.resolved) resolved = false
      refs.push(...collected.refs)
    }
    return { refs, resolved, filePath }
  }

  const moduleContributors = collectFrom(moduleContributorNodes)
  const appContributors = collectFrom(appContributorNodes)

  return {
    classes,
    tokens,
    injects,
    pluginsAndAdapters,
    contextKeys,
    routeFlags,
    routes,
    moduleMounts,
    globPatterns: /\.module\.[mc]?[tj]sx?$/.test(filePath) ? globPatterns : [],
    moduleContributors,
    appContributors,
    // Whatever is left after module hooks and app-entry options is an
    // adapter or plugin `contributors` — those ship from packages whose
    // bodies we can't read, so they still force degradation.
    hasNonDecoratorContributors:
      allContributorNodes.size > moduleContributorNodes.size + appContributorNodes.size,
  }
}

/**
 * Collect `{ path: '...', controller: Ident }` pairs from a routes()
 * function body — zipped in traversal order, shorter list wins, same
 * as the regex `extractModuleMounts`.
 */
function collectMounts(fn: Node, out: ModuleMount[]): void {
  const paths: string[] = []
  const controllers: string[] = []
  walk(fn.body, (node) => {
    if (node.type !== 'Property') return
    const key = identifierName(node.key)
    if (key === 'path') {
      const s = stringValue(node.value)
      if (s !== null) paths.push(s)
    } else if (key === 'controller') {
      const id = identifierName(node.value)
      if (id && /^[A-Z]/.test(id)) controllers.push(id)
    }
  })
  const scopes = collectMountScopes(fn)
  const n = Math.min(paths.length, controllers.length)
  for (let i = 0; i < n; i++) {
    out.push({
      controller: controllers[i],
      mountPath: paths[i],
      scope: scopeForMount(scopes, controllers[i], i),
    })
  }
}

/** One mount literal's controller and the base it declares. */
interface MountScopeEntry {
  controller: string
  scope: MountScope
}

/**
 * The scope of the i-th mount. The entries come from the same traversal
 * order as `controllers`, so the i-th normally lines up; a body the walk
 * reads in another order falls back to the first entry naming that
 * controller, and an unreadable one to the default base.
 */
function scopeForMount(entries: MountScopeEntry[], controller: string, index: number): MountScope {
  const positional = entries[index]
  if (positional && positional.controller === controller) return positional.scope
  return entries.find((entry) => entry.controller === controller)?.scope ?? DEFAULT_MOUNT_SCOPE
}

/**
 * Every mount literal's `{ controller, scope }` from a routes() body, in
 * order (forinda/kick-js#1231). The zip above pairs path with controller
 * positionally; `prefix` / `version` cannot join that zip, because a mount
 * that omits them would shift every later entry's flags onto the wrong
 * mount. They are read off the object literal that declares the controller
 * instead, so an omission costs nothing.
 *
 * One entry per mount, not per controller: a controller mounted twice —
 * once outside the API base, once under it — has a scope per mount, and
 * collapsing them moved its API routes out of `KickRoutes.Api`.
 */
function collectMountScopes(fn: Node): MountScopeEntry[] {
  const entries: MountScopeEntry[] = []
  walk(fn.body, (node) => {
    if (node.type !== 'ObjectExpression') return
    let controller: string | null = null
    let prefixDropped = false
    let version: number | false | undefined
    for (const prop of (node as { properties?: Node[] }).properties ?? []) {
      if (prop.type !== 'Property') continue
      const key = identifierName(prop.key)
      if (key === 'controller') {
        const id = identifierName(prop.value)
        if (id && /^[A-Z]/.test(id)) controller = id
      } else if (key === 'prefix') {
        if (literalValue(prop.value) === false) prefixDropped = true
      } else if (key === 'version') {
        const value = literalValue(prop.value)
        if (value === false || typeof value === 'number') version = value
      }
    }
    if (controller === null) return
    entries.push({
      controller,
      scope: mountScopeOf({
        ...(prefixDropped ? { prefix: false as const } : {}),
        ...(version === undefined ? {} : { version }),
      }),
    })
  })
  return entries
}

/** A boolean or numeric literal's value; `undefined` for anything else. */
function literalValue(node: unknown): boolean | number | undefined {
  const n = node as { type?: string; value?: unknown } | null
  if (!n || n.type !== 'Literal') return undefined
  if (typeof n.value === 'boolean' || typeof n.value === 'number') return n.value
  return undefined
}

/**
 * `joinExtracts` re-derives `pathParams` with the mount prefix — the
 * scanner needs the same joiner the regex path used; re-exported here
 * so both implementations share one definition is unnecessary (the
 * scanner keeps its own). This export exists for tests only.
 */
export const __testing = { joinMountPath, extractPathParams }

/** Structural AST helpers, shared with other source scanners (`kick check --di`). */
export {
  walk,
  isNode,
  identifierName,
  stringValue,
  calleeName,
  getProp,
  firstObjectArg,
  decoratorsOf,
  decoratorCall,
  type Node as AstNode,
}
