import 'reflect-metadata'
import { DI_METADATA as METADATA, Scope, type BuilderOf, type ServiceOptions } from './interfaces'
import { installDecoratorHooks, type KickJsRegistry } from './container'
import { decoratorState } from './shared-state'
import { setClassMeta, setInMetaMap, setInMetaRecord } from './metadata'

// ── Decorator Registration System ───────────────────────────────────────
// Decorators execute at class-definition time (module load). The Container
// may not exist yet when the first decorator fires. We queue registrations
// and flush them on first Container.getInstance() call.
//
// `allRegistrations` is a persistent registry that survives Container.reset().
// On reset (HMR), all previously decorated classes are re-registered on the
// fresh container. This ensures @Service, @Controller, @Repository, etc.
// all survive HMR without manual re-registration.

// The queue, the registry and the container decorators register into all
// live in `shared-state.ts`, on `globalThis`, next to the container itself
// (forinda/kick-js#1230). Keeping them in module scope while the container
// was shared broke both directions: a class decorated against one copy
// stayed queued if only the other copy called `getInstance()`, and a
// `reset()` in one copy replaced the shared container while replaying only
// its own registry — so the other copy's services vanished and its later
// decorations registered into a container nothing resolved through.

function flushPending(container: any): void {
  const state = decoratorState()
  state.containerRef = container
  for (const { target, scope } of state.pending) {
    if (!container.has(target)) {
      container.register(target, target, scope)
    }
  }
  state.pending.length = 0
}

/** Replay every decorator registration onto a container. */
function seed(container: any): void {
  for (const [, { target, scope }] of decoratorState().all) {
    if (!container.has(target)) {
      container.register(target, target, scope)
    }
  }
}

installDecoratorHooks({
  // On first getInstance(): flush what queued before the container existed.
  onReady: flushPending,
  // On Container.reset(), update containerRef and replay ALL decorator
  // registrations on the fresh container. This handles HMR where the container
  // is wiped but not all decorated modules are re-evaluated.
  onReset: (container) => {
    decoratorState().containerRef = container
    seed(container)
  },
  // On Container.create(), seed the same way but leave `containerRef` alone: an
  // isolated container should receive what has been registered so far, not
  // become the destination for everything registered next.
  onCreate: seed,
})

// ── Class Decorators ────────────────────────────────────────────────────

/**
 * Classes already warned about.
 *
 * Keyed by the constructor, not its `name`: distinct classes can share a name —
 * two `DatabaseService` classes in separate modules is ordinary — and deduping
 * by name silently suppressed the second one's warning, which is precisely the
 * failure this warning exists to prevent.
 *
 * A WeakSet means an HMR reload, which builds a NEW class object, warns again.
 * That is correct rather than noisy: the reloaded code still has the problem,
 * and the notice stops as soon as it is fixed.
 */
const preDestroyWarned = new WeakSet<object>()

/**
 * `@PreDestroy` only runs for REQUEST-scoped services — the request scope is
 * what closes and triggers it. On a SINGLETON it is silently inert, which
 * reads as a working teardown and is not: the reported case was a Postgres
 * pool never closed on shutdown, invisible in development and surfacing as
 * connection exhaustion under repeated restarts and HMR reloads.
 *
 * The asymmetry is the trap. `@PostConstruct` DOES run for singletons, so the
 * pair looks like init/teardown while one half quietly opts out on a scope the
 * author may never have considered.
 *
 * Warn rather than run it: making it fire on shutdown is a behaviour change
 * whose ordering, timeout and concurrency semantics have to match the adapter
 * shutdown path, and an adapter's `shutdown()` is already the seam for
 * application-lifetime resources.
 */
function warnIfInertPreDestroy(target: any, scope: Scope): void {
  if (scope === Scope.REQUEST) return
  const proto = target?.prototype
  if (!proto) return
  const hook = Reflect.getMetadata?.(METADATA.PRE_DESTROY, proto)
  if (!hook) return
  if (preDestroyWarned.has(target)) return
  preDestroyWarned.add(target)
  const name = target.name || String(target)
  console.warn(
    `  @PreDestroy on ${name} (${scope}) will never run — that hook fires ` +
      `only when a REQUEST scope closes.\n` +
      `  Release application-lifetime resources from your shutdown code instead ` +
      `(in KickJS, an adapter's shutdown() hook).`,
  )
}

/**
 * Register a class the way `@Service` does — for a class decorator of your own
 * that should also make the class injectable.
 */
export function registerInjectable(target: any, scope: Scope): void {
  setClassMeta(METADATA.INJECTABLE, true, target)
  setClassMeta(METADATA.SCOPE, scope, target)
  // Method decorators run before the class decorator, so PRE_DESTROY metadata
  // is already present by the time we get here.
  warnIfInertPreDestroy(target, scope)

  // Track in persistent registry — survives Container.reset() for HMR replay.
  // Keyed by name so HMR class re-creation replaces the old entry.
  const name = target.name || String(target)
  const state = decoratorState()
  state.all.set(name, { target, scope })

  if (state.containerRef) {
    // Container already initialized — register immediately
    if (!state.containerRef.has(target)) {
      state.containerRef.register(target, target, scope)
    }
  } else {
    // Container not ready yet — queue for later
    state.pending.push({ target, scope })
  }
}

/**
 * Mark a class as injectable with lifecycle scope
 *
 * @see https://kickjs.app/guide/dependency-injection
 */
export function Injectable(options?: ServiceOptions): ClassDecorator {
  return (target: any) => {
    setClassMeta(METADATA.CLASS_KIND, 'injectable', target)
    registerInjectable(target, options?.scope ?? Scope.SINGLETON)
  }
}

/**
 * Mark a class as a service (semantic alias for Injectable)
 *
 * @see https://kickjs.app/guide/dependency-injection
 */
export function Service(options?: ServiceOptions): ClassDecorator {
  return (target: any) => {
    setClassMeta(METADATA.CLASS_KIND, 'service', target)
    registerInjectable(target, options?.scope ?? Scope.SINGLETON)
  }
}

/**
 * Mark a class as a generic managed component
 *
 * @see https://kickjs.app/guide/dependency-injection
 */
export function Component(options?: ServiceOptions): ClassDecorator {
  return (target: any) => {
    setClassMeta(METADATA.CLASS_KIND, 'component', target)
    registerInjectable(target, options?.scope ?? Scope.SINGLETON)
  }
}

/**
 * Mark a class as a repository
 *
 * @see https://kickjs.app/guide/dependency-injection
 */
export function Repository(options?: ServiceOptions): ClassDecorator {
  return (target: any) => {
    setClassMeta(METADATA.CLASS_KIND, 'repository', target)
    registerInjectable(target, options?.scope ?? Scope.SINGLETON)
  }
}

// ── Method Decorators ───────────────────────────────────────────────────

/**
 * Mark a method as a lifecycle hook called after instantiation
 *
 * @see https://kickjs.app/guide/dependency-injection
 */
export function PostConstruct(): MethodDecorator {
  return (target, propertyKey) => {
    setClassMeta(METADATA.POST_CONSTRUCT, propertyKey, target)
  }
}

/**
 * Mark a method as a teardown hook — the counterpart to {@link PostConstruct}.
 *
 * For REQUEST-scoped services it runs when the request's scope closes
 * (response finished or aborted): release per-request resources there
 * (transactions, handles, subscriptions). May be async; errors are logged
 * and swallowed so one failing hook can't break request completion.
 *
 * It does NOT run on a SINGLETON — the default scope — because nothing closes
 * a singleton's scope. Unlike {@link PostConstruct}, which does run for
 * singletons, so the pair is not symmetric. Applying it to a singleton logs a
 * warning naming the class rather than failing silently.
 *
 * For application-lifetime resources (a connection pool, a timer, a socket
 * server) use an adapter's `shutdown()` hook, which the framework runs on a
 * real shutdown AND on every HMR reload, time-boxed and concurrent.
 *
 * @see https://kickjs.app/guide/dependency-injection
 */
export function PreDestroy(): MethodDecorator {
  return (target, propertyKey) => {
    setClassMeta(METADATA.PRE_DESTROY, propertyKey, target)
  }
}

// ── Injection Decorators (property + constructor parameter) ─────────────

/**
 * A decorator that's valid as either a property decorator OR a
 * constructor-parameter decorator. forinda/kick-js#235 §2 — `@Autowired`
 * and `@Inject` previously diverged at the type level (property-only
 * vs parameter-only) and adopters who picked the wrong name for the
 * position got a cryptic TS1240 error. Both names now accept either
 * position and route to the correct metadata bucket at runtime.
 */
export interface PropertyOrParameterDecorator {
  /** Property decorator form — `@Autowired(TOKEN) private foo!: Foo`. */
  (target: object, propertyKey: string | symbol): void
  /**
   * Constructor-parameter form — `constructor(@Inject(TOKEN) foo: Foo) {}`.
   */
  (target: object, propertyKey: string | symbol | undefined, parameterIndex: number): void
}

function applyInjection(
  token: unknown,
  target: object,
  propertyKey: string | symbol | undefined,
  parameterIndex: number | undefined,
): void {
  // Legacy parameter decorators receive 3 args (target, propertyKey,
  // parameterIndex); property decorators receive 2 (target, propertyKey).
  // The 3rd-arg-number-vs-undefined check is the canonical position
  // detection in TypeScript's legacy decorator runtime.
  if (typeof parameterIndex === 'number') {
    setInMetaRecord(METADATA.INJECT, target, parameterIndex, token)
    return
  }
  if (propertyKey != null) {
    // `target` for a property decorator on a non-static field is the
    // class prototype; the AUTOWIRED bucket is keyed off the prototype
    // identity at resolution time, so pass it through unchanged.
    setInMetaMap(METADATA.AUTOWIRED, target, propertyKey as string, token)
  }
}

/**
 * Inject a dependency. Works in two positions:
 *
 * - **Property decorator** — `@Autowired(TOKEN) private repo!: UserRepo`.
 *   Resolved lazily from the container the first time the property is
 *   read.
 * - **Constructor parameter decorator** — `constructor(@Autowired(TOKEN) repo: UserRepo) {}`.
 *   Resolved at instantiation; injected into the ctor call.
 *
 * `@Inject` is the same function under another name — they share
 * runtime + types so the two names are interchangeable. Pick whichever
 * reads better at the call site.
 *
 * Like `@Inject`, the typed string-literal overload narrows the token
 * to a key of the augmented `KickJsRegistry`. After `kick typegen`
 * populates the registry, `@Autowired('kick/prisma/Client')` auto-
 * completes the key and typo'd literals become TS2345 errors.
 *
 * @see https://kickjs.app/guide/dependency-injection
 */
export function Autowired<K extends keyof KickJsRegistry & string>(
  token: K,
): PropertyOrParameterDecorator
export function Autowired(token?: unknown): PropertyOrParameterDecorator
export function Autowired(token?: unknown): PropertyOrParameterDecorator {
  return ((
    target: object,
    propertyKey: string | symbol | undefined,
    parameterIndex?: number,
  ): void => {
    applyInjection(token, target, propertyKey, parameterIndex)
  }) as PropertyOrParameterDecorator
}

/**
 * Inject a dependency by token. Same shape as {@link Autowired} —
 * works as either a property decorator or a constructor-parameter
 * decorator. Pick whichever name reads better at the call site.
 *
 * ## Typed string-literal overload
 *
 * When called with a string literal that matches a key of the
 * augmented `KickJsRegistry`, TypeScript narrows the parameter type
 * to the registered type. Typo'd literals become compile errors
 * (the string isn't `keyof KickJsRegistry`). Class identities and
 * `InjectionToken<T>` keep working unchanged via the second overload.
 *
 * @example
 * ```ts
 * import { Service, Inject } from '@forinda/kickjs-di'
 * import type { PrismaClient } from '@prisma/client'
 *
 * `@Service()`
 * class UserRepo {
 *   constructor(@Inject('kick/prisma/Client') private db: PrismaClient) {}
 *   // OR property form, same decorator:
 *   @Inject('kick/prisma/Client') private db2!: PrismaClient
 * }
 * ```
 *
 * After `kick typegen` runs, the literal autocompletes from the
 * registry and a typo (`@Inject('kick/prisma/Cleint')`) becomes a
 * TS2345 error.
 *
 * @see https://kickjs.app/guide/dependency-injection
 */
export function Inject<K extends keyof KickJsRegistry & string>(
  token: K,
): PropertyOrParameterDecorator
export function Inject(token?: unknown): PropertyOrParameterDecorator
export function Inject(token?: unknown): PropertyOrParameterDecorator {
  return ((
    target: object,
    propertyKey: string | symbol | undefined,
    parameterIndex?: number,
  ): void => {
    applyInjection(token, target, propertyKey, parameterIndex)
  }) as PropertyOrParameterDecorator
}

/**
 * Global ambient registry of typed environment variables. Empty by default;
 * declare your keys to have `@Value('PORT')` autocomplete the key and
 * type-check its default. In KickJS, `kick typegen` writes it from the env
 * schema.
 */
declare global {
  // eslint-disable-next-line @typescript-eslint/no-empty-object-type
  interface KickEnv {}
}

/** A string key known to the typed env registry (`never` until typegen runs) */
export type EnvKey = keyof KickEnv & string

/**
 * Look up the type of a typed env entry.
 *
 * Decorators can't propagate the property type from the key, so users
 * still need to write the property's type — but `Env<K>` lets them
 * derive it from `KickEnv` instead of duplicating the schema:
 *
 * ```ts
 * @Service()
 * class MyService {
 *   @Value('PORT')
 *   private port!: Env<'PORT'>  // → number, narrowed from KickEnv['PORT']
 * }
 * ```
 */
export type Env<K extends EnvKey = EnvKey> = KickEnv[K]

/**
 * Constraint that allows any string when the typed env registry is
 * empty (no `kick typegen` has run yet, so existing code with raw
 * string keys keeps working) but locks the argument down to known
 * `EnvKey` literals once the registry is populated.
 *
 * Implementation: when `EnvKey` is `never`, the conditional resolves
 * to the user's `K`, accepting anything. Once typegen has populated
 * `KickEnv`, `EnvKey` becomes a real union and the conditional forces
 * `K` to be assignable to it.
 */
type ValueKey<K extends string> = [EnvKey] extends [never] ? K : K & EnvKey

/**
 * Inject an environment variable value. Evaluated lazily so the env
 * is available at access time, not at decoration time.
 *
 * If no default is provided and the env var is missing, throws at access time
 * to catch misconfiguration early instead of returning undefined.
 *
 * Uses metadata + instance getter to work correctly with `useDefineForClassFields`.
 *
 * Type-safety:
 * - Without `kick typegen` run, any string key is accepted (back-compat).
 * - After typegen, `KickEnv` is populated and unknown keys become a tsc
 *   error. The optional `defaultValue` is type-checked against the
 *   schema's inferred type for that key.
 *
 * @see https://kickjs.app/guide/dependency-injection
 */
export function Value<K extends string>(
  envKey: ValueKey<K>,
  defaultValue?: K extends EnvKey ? KickEnv[K] : unknown,
): PropertyDecorator {
  return (target, propertyKey) => {
    setInMetaMap(METADATA.VALUE, target, propertyKey as string, { envKey, defaultValue })
  }
}
// ── Builder Decorator ───────────────────────────────────────────────────

function attachBuilder(target: any): void {
  setClassMeta(METADATA.BUILDER, true, target)
  target.builder = function () {
    const props: Record<string, any> = {}
    const proxy: any = new Proxy(
      {},
      {
        get(_, key) {
          if (key === 'build') {
            return () => Object.assign(new target(), props)
          }
          return (value: any) => {
            props[key as string] = value
            return proxy
          }
        },
      },
    )
    return proxy
  }
}

/**
 * Add a static `builder()` method for fluent construction.
 *
 * Legacy decorators cannot widen the class type, so by default the
 * caller sees the unmodified shape. Opt into typing by adding a single
 * `declare static` line:
 *
 * ```ts
 * @Builder
 * class UserDto {
 *   name!: string
 *   email!: string
 *   declare static readonly builder: () => BuilderOf<UserDto>
 * }
 * ```
 *
 * `readonly` keeps SonarQube's `typescript:S1444` quiet — the runtime
 * assigns `target.builder` once at decoration time and never again.
 *
 * If you'd rather not write the `declare`, use `withBuilder()` instead —
 * same runtime, types inferred automatically.
 *
 * @see https://kickjs.app/guide/dependency-injection
 */
export function Builder(target: any): void {
  attachBuilder(target)
}

/**
 * Factory variant of `@Builder`. Wraps the class with the same runtime
 * and returns it intersected with `{ builder(): BuilderOf<T> }` so the
 * static is fully typed without any `declare` boilerplate.
 *
 * ```ts
 * class UserDtoBase {
 *   name!: string
 *   email!: string
 * }
 * export const UserDto = withBuilder(UserDtoBase)
 * export type UserDto = InstanceType<typeof UserDto>
 *
 * UserDto.builder().name('Alice').email('a@b.com').build() // fully typed
 * ```
 */
export function withBuilder<C extends new (...args: any[]) => any>(
  ctor: C,
): C & { builder(): BuilderOf<InstanceType<C>> } {
  attachBuilder(ctor)
  return ctor as C & { builder(): BuilderOf<InstanceType<C>> }
}
