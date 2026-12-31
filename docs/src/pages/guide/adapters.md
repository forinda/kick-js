# Adapters

Adapters plug into the KickJS application lifecycle. Use them to add health checks, CORS, rate limiting, WebSocket support, database connections, Swagger docs, or any cross-cutting concern.

:::: tip Scaffold one
Rather than copying the factory below, generate it:

::: code-group pm
```sh [pnpm]
pnpm exec kick g adapter tracing
```

```sh [npm]
npx kick g adapter tracing
```

```sh [yarn]
yarn kick g adapter tracing
```

```sh [bun]
bunx kick g adapter tracing
```
:::

`-o, --out <dir>` picks the output directory. Full flag list: [Generators](./generators.md#kick-g-adapter).
::::

## The `defineAdapter()` factory

v4 declares adapters with `defineAdapter({ name, defaults?, build })` — never `class Foo implements AppAdapter`.

::: tip `defineAdapter()` returns a factory, not an adapter
The value you `export` from `defineAdapter()` is an **`AdapterFactory<TConfig>`**, not an `AppAdapter`. Call the factory (`MyAdapter(config)`) to produce the mountable `AppAdapter` instance. `bootstrap({ adapters: [...] })` accepts the result of the call, never the factory itself.

```ts
export const MyAdapter = defineAdapter({ ... })   // AdapterFactory<TConfig>
bootstrap({ adapters: [MyAdapter()] })             // AppAdapter — invoked at the call site
bootstrap({ adapters: [MyAdapter] })               // ✗ type error — passed the factory
```

:::

The factory captures three things:

- `name` — string, used for diagnostics and `dependsOn` typing. Required.
- `defaults?` — partial config the factory pre-applies before merging the caller's options. Optional.
- `build(config, ctx)` — runs once per adapter instance and returns the lifecycle object. Closures inside `build` are how each adapter instance owns its own state (Redis client, database pool, internal Map, etc.). The second arg is the `BuildContext` — `{ name, scoped }`, identical to `definePlugin`'s — useful for namespacing DI tokens in [`.scoped()`](#multi-instance-adapters-scoped) adapters.

`build()` returns the actual `AppAdapter` lifecycle object — any subset of the hooks below, every hook optional, plus optional extra methods (see [Extension methods (`TExtra`)](#extension-methods-textra)).

```ts
import { defineAdapter, type AdapterContext, type AdapterMiddleware } from '@forinda/kickjs'

interface MyAdapterConfig {
  apiKey?: string
}

export const MyAdapter = defineAdapter<MyAdapterConfig>({
  name: 'MyAdapter',
  defaults: {/* config defaults */},
  build: (config, { name }) => ({
    /** Express middleware entries to insert at named phases. */
    middleware(): AdapterMiddleware[] {
      return []
    },

    /** Runs before global middleware — mount routes that bypass the stack. */
    beforeMount({ http }: AdapterContext): void | Promise<void> {},

    /** Fires once per controller class as the router mounts. Useful for
     *  building OpenAPI specs, dependency graphs, route inventories. */
    onRouteMount(controllerClass: any, mountPath: string): void {},

    /** Runs after modules + routes are wired, before the server starts.
     *  Throwing here (or in beforeMount) stops the app from booting. */
    beforeStart({ container }: AdapterContext): void | Promise<void> {},

    /** Runs after the HTTP server is listening — attach upgrade handlers
     *  (Socket.IO, gRPC), warm caches, log a banner. A throw here is
     *  logged; the server keeps running. */
    afterStart({ server }: AdapterContext): void | Promise<void> {},

    /** Runs on graceful shutdown. Close connections, flush buffers,
     *  cancel timers. Promises resolve via `Promise.allSettled` so
     *  one failure won't block sibling adapters. */
    async shutdown(): Promise<void> {},

    /** Returns Context Contributors to merge into every route's pipeline.
     *  See ./context-decorators.md. */
    contributors() {
      return []
    },
  }),
})
```

`AdapterContext` (passed to every hook that takes it) is:

```ts
interface AdapterContext {
  http: AdapterHttp // engine-agnostic HTTP surface — use this
  app: ActiveRuntime['app'] // engine-native instance — escape hatch
  fetch(request: Request): Promise<Response> // run a Request through this app, no server needed
  container: Container // DI container
  server?: http.Server // populated only inside afterStart
  management?: { http: AdapterHttp; server?: http.Server } // the management port, when the app has one
  env: string // NODE_ENV (default: 'production')
  isProduction: boolean // true unless NODE_ENV is 'development' or 'test' (unset = production)
}
```

An operational endpoint — a status page, an admin route — can go on the app's
[management port](./deployment.md#a-management-port) instead of the public one.
`ctx.management` is there only when the app has one, so fall back to `ctx.http`:

```ts
const statusAdapter = (options: { management?: boolean } = {}): AppAdapter => ({
  name: 'StatusAdapter',
  beforeMount({ http, management }) {
    const target = options.management && management ? management.http : http
    target.route('GET', '/status', (ctx) => ctx.json({ ok: true }))
  },
})
```

`fetch` sends a web `Request` through the app's pipeline — routing,
middleware, validation, contributors, error handling — and returns the
`Response`, without a listening server (`createHandler()`, tests), so an
adapter that calls the app's own routes never needs the server address.
The full pipeline exists once setup completes: from `beforeStart` on. In
`beforeMount`, module routes and error handlers aren't mounted yet:

```ts
async beforeStart({ fetch }: AdapterContext) {
  const res = await fetch(new Request('http://localhost/api/v1/health/ready'))
}
```

No need to import any engine types — destructure only what you use.

### `http` vs `app`

`http` is the supported surface. It is the same four operations on every engine,
so an adapter written against it works under Express, Fastify and h3 unchanged:

```ts
interface AdapterHttp {
  /** Register one ctx-handler route (docs endpoint, transport, probe). */
  route(method: RouteMethod, path: string, handler: CtxHandler): void
  /** Mount a pre-built route table under a prefix. */
  mount(prefix: string, routes: RouteEntry[]): void
  /** Serve a static directory under a prefix. */
  serveStatic(prefix: string, dir: string): void
  /** Register a connect-style middleware, optionally path-scoped. */
  use(mw: ConnectMiddleware, opts?: UseConnectOptions): void
}
```

`app` is the **engine-native** instance — an `express.Express` under the Express
runtime, a `FastifyInstance` under Fastify, an h3 app under h3. It is typed from
the active runtime (`ActiveRuntime['app']`), not as Express. Reach for it only
when you need something genuinely engine-specific, and know that an adapter
which calls `app.get(...)` or `app.use(...)` is an Express adapter, not a KickJS
one — those methods don't exist, or don't mean the same thing, elsewhere.

## Every hook, and what runs it

All ten are optional. `kick g adapter <name>` scaffolds every one of them, so
the generated file doubles as this reference — delete what you don't need.

| Hook                       | Runs when                              | Consumed by                                                          |
| -------------------------- | -------------------------------------- | -------------------------------------------------------------------- |
| `middleware()`             | during setup                           | the pipeline, at the phase each entry names                          |
| `contributors()`           | during setup                           | the [context-contributor](./context-decorators.md) chain             |
| `beforeMount(ctx)`         | before routes mount                    | you — early routes, docs, static assets                              |
| `onRouteMount(ctrl, path)` | per controller mounted                 | you — route metadata, spec building, [route flags](./route-flags.md) |
| `beforeStart(ctx)`         | inside `app.setup()`                   | you — also fires under `createTestApp`                               |
| `afterStart(ctx)`          | once the server listens                | you — needs a live `server`; **not** under `createTestApp`           |
| `onHealthCheck()`          | on `GET /health/ready`                 | the built-in readiness endpoint                                      |
| `shutdown()`               | real shutdown **and** every HMR reload | the framework, time-boxed and concurrent                             |
| `introspect()`             | DevTools topology poll                 | the `/_debug` dashboard                                              |
| `devtoolsTabs()`           | DevTools panel discovery               | the `/_debug` dashboard                                              |

### Reading route flags in `onRouteMount`

`onRouteMount` sees a controller class and a mount path, not a live request, so
`ctx.route` is not available. `getRouteFlags(controllerClass, handlerName)` is
the out-of-request resolver — it returns the same method-over-class-over-mount
result the runtime computes, which is how `SwaggerAdapter` marks flagged routes
public in the spec and how DevTools fills its Flags column:

```ts
import { getRouteFlags } from '@forinda/kickjs'

onRouteMount(controllerClass, mountPath) {
  for (const route of getRoutes(controllerClass)) {
    if (getRouteFlags(controllerClass, route.handlerName).has('auth.public')) {
      this.publicRoutes.push(`${mountPath}${route.path}`)
    }
  }
}
```

An adapter can also **consume** flags per request: `contributors()` registrations
accept `skipWhen` / `onlyWhen`, so a contributor an adapter ships can be exempted
by an app that never edits the adapter — see
[Context Decorators](./context-decorators.md#skipping-a-contributor-per-route-skipwhen-onlywhen).

Two are worth calling out because nothing else surfaces them:

- **`onHealthCheck()`** is the only hook with a built-in consumer. The
  Application aggregates every adapter's check through `Promise.allSettled`
  and serves the result at `GET /health/ready`, so contributing one here is
  what makes your dependency visible to readiness probes — you do not need a
  route of your own.
- **`introspect()`** must be cheap. The topology endpoint polls on a short
  interval, so `state` and `metrics` should be counters and flags already in
  memory. It may be async so a snapshot can be assembled, not so it can do
  work.

## Turning an adapter on or off

`when` decides once, at startup, whether an adapter runs at all. Return `true` to keep it, or `false` / a reason to leave it out:

```ts
import { allOf, onEnv, onPackage } from '@forinda/kickjs'

export const QueueAdapter = defineAdapter({
  name: 'QueueAdapter',
  build: () => ({
    when: allOf(onEnv('REDIS_URL'), onPackage('bullmq')),
    beforeStart: ({ container }) => {
      /* … */
    },
  }),
})
```

| Helper                   | On when                                                      |
| ------------------------ | ------------------------------------------------------------ |
| `onEnv('NAME')`          | the variable is set and not empty                            |
| `onEnv('NAME', 'value')` | the variable equals `value`                                  |
| `onPackage('name')`      | the app can import the package                               |
| `allOf(a, b, …)`         | every condition is on; the first that isn't gives the reason |

Any `() => boolean | string` works too — keep it synchronous and free of side effects. A condition that throws counts as off; its error goes to the server log, not the report. Reasons never include an env variable's value, since the report is served by DevTools and the variable may hold a secret.

An adapter left out runs no hooks, contributes no middleware, and is not in `app.getAdapters()`. One that `dependsOn` it is left out as well, rather than failing startup. `app.getConditionReport()` lists every adapter with a `when` and whether it is on — DevTools serves it at `/_debug/conditions`:

```json
{
  "adapters": [
    { "adapter": "QueueAdapter", "enabled": false, "reason": "REDIS_URL is not set" },
    {
      "adapter": "JobsAdapter",
      "enabled": false,
      "reason": "depends on QueueAdapter, which is off"
    }
  ]
}
```

## Explaining startup failures

When an adapter's `beforeMount` or `beforeStart` throws, the app logs an explanation before the error itself, naming the hook that failed:

```
Db.beforeStart could not connect to 127.0.0.1:5432: connection refused

  Cause: Nothing is listening at that address — the service is down, not started yet, or the URL points at the wrong host or port.

  Fix:   Start the service, or check the connection URL in your env (localhost inside a container is the container itself).
```

The framework recognises refused connections, unknown hosts, timeouts and rejected credentials — through `cause` chains and `AggregateError`s too. An adapter that knows its own failure modes can explain them first with `analyzeFailure`:

```ts
const VectorAdapter: AppAdapter = {
  name: 'VectorAdapter',
  beforeStart: async () => {
    /* … */
  },
  analyzeFailure: (err) =>
    err instanceof Error && err.message.includes('extension "vector"')
      ? {
          summary: 'pgvector is not installed',
          fix: 'Run CREATE EXTENSION vector; on the database',
        }
      : undefined, // not ours — fall back to the built-in advice
}
```

The original error is still thrown unchanged, so code that checks its type or code keeps working.

## Middleware Phases

The `middleware()` method returns entries that are inserted at a specific phase in the pipeline. Each entry has a `handler`, an optional `phase`, and an optional `path` for scoping:

```ts
interface AdapterMiddleware {
  /** `(req, res, next)` — or `(err, req, res, next)`, dispatched by arity. */
  handler: RequestHandler | ErrorRequestHandler
  phase?: 'beforeGlobal' | 'afterGlobal' | 'beforeRoutes' | 'afterRoutes'
  /** Prefix, pattern, or a list mixing both. Omit to apply unconditionally. */
  path?: string | RegExp | ReadonlyArray<string | RegExp>
}
```

`path` mirrors what `app.use(path, handler)` accepts: `'/api'` matches `/api` and
everything under it, `/^\/api\/v\d+/` matches `/api/v1` and `/api/v42`, and
`['/api', /^\/internal\//]` matches either.

### Write the handler connect-style, not Express-style

Entries are mounted through `runtime.useConnect()`, which every engine
implements — so an adapter's middleware runs under Express, Fastify and h3
alike. What does **not** survive the bridge is Express's response sugar. The
handler receives the raw Node `req` / `res` on the other engines, so:

```ts
middleware(): AdapterMiddleware[] {
  return [
    {
      phase: 'afterGlobal',
      handler: (req, res, next) => {
        // ✅ works on every engine — node API only
        res.setHeader('x-adapter', 'mine')

        if (blocked(req)) {
          // ❌ Express only: `res.status is not a function` on Fastify / h3,
          //    surfacing as a 500 on that request
          // return res.status(403).json({ error: 'blocked' })

          // ✅ portable equivalent
          res.statusCode = 403
          res.setHeader('content-type', 'application/json')
          return res.end(JSON.stringify({ error: 'blocked' }))
        }
        next()
      },
    },
  ]
}
```

The `RequestHandler` type comes from Express because that is the shape of the
contract, not a statement about which engine you get. The rule of thumb: if you
only touch `req.url`, `req.method`, `req.headers`, `res.setHeader`,
`res.statusCode`, `res.write` and `res.end`, the adapter is portable.

::: tip Two places where the sugar _is_ safe
`bootstrap({ onNotFound, onError })` receive a `RuntimeResponse` driver rather
than the raw response, so `res.status().json()` works there on every engine —
see [Middleware → Custom error handlers](./middleware.md#custom-error-handlers).
And anything with a `RequestContext` in scope (guards, `@Middleware()`,
contributors) should use `ctx.json()` / `ctx.problem.*`, which are portable by
construction.
:::

| Phase          | When it runs                                            |
| -------------- | ------------------------------------------------------- |
| `beforeGlobal` | Before any user-defined global middleware               |
| `afterGlobal`  | After global middleware, before module routes (default) |
| `beforeRoutes` | Just before module routes are mounted                   |
| `afterRoutes`  | After module routes, before error handlers              |

### Reading the raw body

With the default pipeline on Express, a body whose type the framework doesn't parse is answered with 415 before `afterGlobal` runs. An adapter that reads the request stream itself, such as an upload endpoint or a proxy, claims the body in `beforeGlobal` by setting `RAW_BODY`, then reads it in a later phase:

```ts
import { RAW_BODY } from '@forinda/kickjs'

middleware: () => [
  {
    phase: 'beforeGlobal',
    handler: (req, _res, next) => {
      if (req.url?.startsWith('/ingest')) (req as any)[RAW_BODY] = true
      next()
    },
  },
  { handler: ingest }, // afterGlobal: cors(), csrf() and rate limits have run
]
```

`RAW_BODY` is `Symbol.for('kick/http/raw-body')`, so a package can set it without importing it from a particular version of `@forinda/kickjs`. Fastify and h3 parse bodies inside the route, so a middleware that ends the response never reaches their parsers.

## Application Setup Pipeline

The `Application.setup()` method executes these steps in order:

1. **Adapter `beforeMount` hooks** -- mount early routes (health, docs UI)
2. **Hardened defaults** -- disable `x-powered-by`, set `trust proxy`
3. **Adapter middleware: `beforeGlobal`**
4. **Global middleware** -- user-declared pipeline or defaults (`requestId`, `express.json`)
5. **Adapter middleware: `afterGlobal`**
6. **Module registration + DI bootstrap**
7. **Adapter middleware: `beforeRoutes`**
8. **Module route mounting** -- versioned at `/{prefix}/v{version}/{path}`
9. **Adapter middleware: `afterRoutes`**
10. **Error handlers** -- notFound + global error handler
11. **Adapter `beforeStart` hooks**

After setup, when the HTTP server starts listening, `afterStart` is called. On shutdown, all adapter `shutdown` methods run concurrently via `Promise.allSettled` -- one failure does not block others, and each hook is time-boxed so one that never settles cannot stall the others (see [Shutdown discipline](#shutdown-discipline) below).

## Shutdown discipline

**Close only what your adapter owns.** The `server` handed to `afterStart` is
shared -- it belongs to the application, and in dev it belongs to Vite. Closing
it from an adapter takes down the whole process's listener.

This matters more than it looks, because adapter `shutdown()` runs on **every
HMR reload**, not just on exit. A hook that is merely impolite at process exit
becomes a hook that fires on every file save.

### The socket.io trap

`io.close()` is the canonical way to get this wrong:

```ts
// ✗ Wrong — two separate failures, both fatal in dev
async shutdown() {
  await new Promise<void>((resolve) => io.close(() => resolve()))
}
```

1. `io.close()` **closes the HTTP server socket.io was constructed with**. In
   dev that is Vite's listener. Nothing rebinds it, so every request after the
   first save is `ECONNREFUSED` -- and because the process stays alive, it
   reads as a hang rather than a crash.
2. The callback fires only once **every client has disconnected**. One open
   browser tab and the promise never settles, so the reload never finishes.

Detach instead. `engine.close()` disconnects the clients and removes the
`upgrade` / `request` listeners engine.io attached -- everything the adapter
actually owns -- while leaving the server listening:

```ts
// ✓ Right — releases what the adapter owns, leaves the server alone
async shutdown() {
  io.disconnectSockets(true)
  io.engine.close()
  io.removeAllListeners()
}
```

The same rule covers any `ws` / engine.io / GraphQL-WS server built on the
shared `server`. On a real shutdown the framework closes that server itself, so
an adapter never needs to.

### Hooks are time-boxed

Each `shutdown()` gets its own budget: `shutdownTimeout` (default 30s) on a real
shutdown, or `min(shutdownTimeout, 5s)` on an HMR reload -- waiting the full
timeout on every save would be unusable. A hook that overruns is logged by name
and skipped:

```
WARN  Adapter 'Realtime' did not finish shutting down within 5000ms —
      continuing without it. Its resources may still be held.
```

The remaining hooks still run, so one wedged adapter does not cost its
neighbours their teardown. Treat that warning as a bug in the adapter: the
budget keeps the dev server alive, it does not release the resource.

If a reload ends with the shared server no longer listening, the framework logs
an error naming the likely cause -- a silent dead port is the worst failure mode
a dev server can have.

## Writing a Custom Adapter

### Health Check Adapter

Register routes that bypass the global middleware stack:

```ts
import { defineAdapter, type AdapterContext, type AdapterMiddleware } from '@forinda/kickjs'

export const HealthAdapter = defineAdapter({
  name: 'HealthAdapter',
  build: () => ({
    beforeMount({ http }: AdapterContext): void {
      // `http.route` takes a ctx handler, so this works on every engine.
      http.route('GET', '/health', (ctx) => {
        ctx.json({
          status: 'ok',
          timestamp: new Date().toISOString(),
          uptime: process.uptime(),
        })
      })
    },

    middleware(): AdapterMiddleware[] {
      return [
        {
          phase: 'beforeGlobal',
          handler: (_req, res, next) => {
            res.setHeader('X-Powered-By', 'KickJS')
            next()
          },
        },
      ]
    },
  }),
})
```

### Rate Limit Adapter

Scope middleware to specific paths using the `path` property:

```ts
import { defineAdapter, type AdapterMiddleware } from '@forinda/kickjs'

export const RateLimitAdapter = defineAdapter({
  name: 'RateLimitAdapter',
  build: () => ({
    middleware(): AdapterMiddleware[] {
      return [
        { path: '/api/v1/auth', handler: rateLimit({ max: 10 }), phase: 'beforeRoutes' },
        { handler: rateLimit({ max: 200 }), phase: 'beforeRoutes' },
      ]
    },
  }),
})
```

### Redis Adapter with Shutdown

Connect on start, clean up on shutdown — note how `build()` owns the
client reference, so each instance of the adapter has its own
connection (and `shutdown` closes the right one):

```ts
import { createToken, defineAdapter, type AdapterContext } from '@forinda/kickjs'
import { createClient, type RedisClientType } from 'redis'

// Typed DI token — `container.resolve(REDIS)` returns RedisClientType.
export const REDIS = createToken<RedisClientType>('kick/redis/client')

export const RedisAdapter = defineAdapter({
  name: 'RedisAdapter',
  build: () => {
    const client = createClient()

    return {
      async beforeStart({ container }: AdapterContext): Promise<void> {
        await client.connect()
        container.registerInstance(REDIS, client)
      },
      async shutdown(): Promise<void> {
        await client.quit()
      },
    }
  },
})
```

### Provide a default unless the app binds its own

`beforeMount` runs before modules register, so `if (!container.has(TOKEN)) container.register(…)` there sees nothing yet — and a module that binds the token later replaces the adapter's binding without it knowing. Register a [fallback](./dependency-injection.md#fallback-bindings) instead; the module's binding wins whenever it is made:

```ts
import { createToken, defineAdapter } from '@forinda/kickjs'

export const CACHE = createToken<Cache>('kick/cache')

export const CacheAdapter = defineAdapter({
  name: 'CacheAdapter',
  build: () => ({
    beforeMount({ container }) {
      // Used only when no module binds CACHE.
      container.registerFallback(CACHE, () => new MemoryCache())
    },
  }),
})
```

Don't resolve the token in the same boot hook: a module binding it afterwards would then throw `KICK010`, since the adapter already holds the fallback. Resolve it in `beforeStart` or on first use.

## The AdapterFactory Surface

The value returned by `defineAdapter()` is an `AdapterFactory<TConfig, TExtra>`. The bare call produces a singleton; two helpers cover the multi-instance and async-config cases — identical shape to [`PluginFactory`](./plugins.md#the-pluginfactory-surface) so the mental model is shared.

```ts
interface AdapterFactory<TConfig, TExtra = unknown> {
  /** Singleton form — `RedisAdapter({ url })`. */
  (config?: Partial<TConfig>): AppAdapter & TExtra
  /** Multi-instance form — namespaces the resolved name to `${defName}:${scopeName}`. */
  scoped(scopeName: string, config?: Partial<TConfig>): AppAdapter & TExtra
  /** Deferred-config form — resolves DI tokens then calls `useFactory` inside `beforeStart`. */
  async(opts: AdapterAsyncOptions<TConfig>): AppAdapter
  /** Read-only access to the original definition. */
  readonly definition: Readonly<DefineAdapterOptions<TConfig, TExtra>>
}
```

### Default Mount: Just Call the Factory

**This is what 90% of apps need.** No `.scoped()`, no `.async()` — just invoke the factory once and put the result in `bootstrap({ adapters: [...] })`:

```ts
import { bootstrap } from '@forinda/kickjs'
import { modules } from './modules'
import { HealthAdapter } from './adapters/health.adapter'
import { CorsAdapter } from './adapters/cors.adapter'
import { RedisAdapter } from './adapters/redis.adapter'

bootstrap({
  modules,
  adapters: [
    HealthAdapter(), // no config needed
    CorsAdapter({ origin: '*' }), // pass config as the only argument
    RedisAdapter({ url: process.env.REDIS_URL! }),
  ],
})
```

Each bare call produces one singleton `AppAdapter` whose runtime `name` matches the definition (`'HealthAdapter'`, `'CorsAdapter'`, `'RedisAdapter'`). The adapter's `defaults` are merged under the config you pass — omit the argument entirely if all defaults are fine (`HealthAdapter()` above).

Mounting order in the array is mounting order at boot, unless an adapter declares [`dependsOn`](#ordering-with-dependson). Reach for `.scoped()` only when you need more than one instance of the same adapter; reach for `.async()` only when the config has to come from the DI container itself.

### Multi-Instance Adapters: `.scoped()`

The bare call produces a singleton whose runtime `name` matches the definition. `.scoped(scopeName, config)` produces a separate instance whose `name` becomes `${definitionName}:${scopeName}` — useful when one adapter type legitimately needs to mount more than once (sharded caches, per-region API clients):

```ts
const RedisAdapter = defineAdapter<{ url: string }>({
  name: 'RedisAdapter',
  build: (config, { name }) => {
    const client = createClient({ url: config.url })
    const token = createToken<RedisClientType>(`redis/${name}`)
    return {
      async beforeStart({ container }) {
        await client.connect()
        container.registerInstance(token, client)
      },
      async shutdown() {
        await client.quit()
      },
    }
  },
})

bootstrap({
  modules,
  adapters: [
    RedisAdapter.scoped('cache', { url: process.env.REDIS_CACHE_URL! }), // name = 'RedisAdapter:cache'
    RedisAdapter.scoped('sessions', { url: process.env.REDIS_SESSIONS_URL! }), // name = 'RedisAdapter:sessions'
  ],
})
```

### Deferred Config: `.async()`

When the config an adapter needs must be resolved from the DI container itself (e.g. it depends on `ConfigService` or another adapter's registration), use `.async()`. The inner adapter is built lazily inside `beforeStart`:

```ts
bootstrap({
  modules,
  adapters: [
    RedisAdapter.async({
      inject: [CONFIG_SERVICE],
      useFactory: (config: ConfigService) => ({ url: config.get('REDIS_URL') }),
    }),
  ],
})
```

::: warning `.async()` skips early adapter hooks
The async form resolves the config inside `beforeStart`, so anything the inner adapter would contribute via `middleware()`, `contributors()`, `beforeMount()`, or `onRouteMount()` is **not picked up** — those phases have already run. Only `beforeStart`, `afterStart`, `shutdown`, and `onHealthCheck` fire on the lazily-built inner adapter. Use the bare call or `.scoped()` when the adapter needs to contribute middleware or contributors.
:::

### Extension methods (`TExtra`)

If `build()` returns methods beyond the standard `AppAdapter` contract, the factory preserves them on the returned instance — so external callers (tests, peer adapters) can invoke them directly. The factory's `TExtra` generic is inferred from the build return type:

```ts
const OtelAdapter = defineAdapter({
  name: 'OtelAdapter',
  build: () => ({
    beforeStart({ container }) {
      /* ... */
    },
    // Extra method, not part of AppAdapter:
    applyRedaction(span: Span) {
      /* ... */
    },
  }),
})

const instance = OtelAdapter()
instance.applyRedaction(span) // typed and callable
```

### Introspecting a Factory: `.definition`

Every `AdapterFactory` carries a read-only, frozen copy of the options you passed to `defineAdapter()`. Its type is `Readonly<DefineAdapterOptions<TConfig, TExtra>>` — same five fields you originally supplied:

```ts
factory.definition = {
  readonly name: string
  readonly version?: string
  readonly requires?: { kickjs?: string }
  readonly defaults?: Partial<TConfig>
  readonly build: (config, ctx) => Omit<AppAdapter, 'name'> & TExtra
}
```

For example, given:

```ts
export const RedisAdapter = defineAdapter<{ url: string; ttl?: number }>({
  name: 'RedisAdapter',
  version: '1.2.0',
  defaults: { ttl: 60_000 },
  build: (config) => ({/* ... */}),
})

console.log(RedisAdapter.definition.name) // 'RedisAdapter'
console.log(RedisAdapter.definition.version) // '1.2.0'
console.log(RedisAdapter.definition.defaults) // { ttl: 60000 }
```

The snapshot is `Object.freeze`'d — assigning to any field throws in strict mode. Use it for:

**1. DevTools introspection.** The DevTools dashboard reads `definition.name` and `definition.version` to label adapters and check for available upgrades — no extra wiring needed.

**2. Compatibility checks at boot.** Verify that a third-party adapter you depend on advertises a minimum version before mounting it:

```ts
if (compare(RedisAdapter.definition.version ?? '0.0.0', '1.2.0') < 0) {
  throw new Error('RedisAdapter >= 1.2.0 required for TTL support')
}
```

**3. Deriving a sibling factory.** Build a preconfigured variant of an existing adapter without re-defining its `build`:

```ts
export const RedisCacheAdapter = defineAdapter({
  ...RedisAdapter.definition,
  name: 'RedisCacheAdapter',
  defaults: { ...RedisAdapter.definition.defaults, ttl: 5_000 },
})
```

`.definition` is **metadata only** — it does not produce a mountable adapter. To mount, call the factory: `RedisAdapter()`, `RedisAdapter.scoped(...)`, or `RedisAdapter.async(...)`.

## Ordering with `dependsOn`

Adapters mount in declaration order by default — whatever order they appear in the `adapters` array. When ordering matters across adapters (e.g. `OtelAdapter` must initialize tracing before `RequestLoggerAdapter` reads the trace ID), declare `dependsOn` on the `AppAdapter` returned from `build()` — same field, same topo-sort rules as plugins:

```ts
const RequestLogger = defineAdapter({
  name: 'RequestLoggerAdapter',
  build: () => ({
    dependsOn: ['OtelAdapter'],
    middleware() {
      /* reads otel trace id */ return []
    },
  }),
})
```

## Route Metadata via onRouteMount

The `onRouteMount` hook is called for each module route that declares a `controller`. Use it to collect route metadata for OpenAPI generation or logging:

```ts
onRouteMount(controllerClass: any, mountPath: string): void {
  console.log(`Mounted ${controllerClass.name} at ${mountPath}`)
}
```

## When to Reach for a Plugin Instead

An adapter is the right tool when the extension lives entirely in the request lifecycle — middleware, route metadata, health checks, before/after hooks. If you find yourself also bundling **modules**, **DI bindings**, or **context contributors** alongside an adapter, promote the whole thing to a [Plugin](./plugins.md). A plugin can ship adapters via its `adapters()` hook and still own the DI/module surface in one place; mount it via `bootstrap({ plugins: [...] })`.
