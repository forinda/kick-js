# @forinda/kickjs

## 10.15.1

### Patch Changes

- [#1233](https://github.com/forinda/kick-js/pull/1233) [`bdca3e1`](https://github.com/forinda/kick-js/commit/bdca3e17a8b78dcd9095f46b4f93f4891b63f0d6) Thanks [@forinda](https://github.com/forinda)! - di: share the global container across installed copies, and point the duplicate warning at what an adopter can actually fix
  
  `@forinda/kickjs` carries this package, so an adopter never installs it — and cannot dedupe it either: two `@forinda/kickjs` versions anywhere in the tree bring a copy each. The old warning told them to "install a single version (it comes with @forinda/kickjs; don't add it separately)", which names no action they can take.
  
  The process-wide DI state no longer lives in the module scope a duplicate splits. The container, the container's runtime hooks (logger, error factory, env resolver, request-store provider, property injectors, decorator-lifecycle callbacks) and the decorator registry with its pending queue all live on `globalThis` behind a contract version, in `shared-state.ts`. Copies that agree on the contract share all of it, so a class decorated against either is registered in the container both read, a request-store provider installed by either reaches the container both resolve through, and a `reset()` in either replays every copy's registrations. Sharing only one of the three breaks the others, which is why they travel together. That case is now a `console.debug` note, not a warning.
  
  Copies that disagree on the contract keep a state each — an older copy must never be handed state whose shape it predates — and still warn, now pointing at `pnpm why @forinda/kickjs` and the `@forinda/kickjs-*` packages that pull a second version.
  
  `@forinda/kickjs` also depends on this package by caret range instead of an exact pin, so package managers can dedupe adjacent versions.
- Updated dependencies [[`bdca3e1`](https://github.com/forinda/kick-js/commit/bdca3e17a8b78dcd9095f46b4f93f4891b63f0d6)]:
  - @forinda/kickjs-di@0.5.0

## 10.15.0

### Minor Changes

- [#1159](https://github.com/forinda/kick-js/pull/1159) [`d18dece`](https://github.com/forinda/kick-js/commit/d18dece777cb9c5119a23309496cf79f8189f789) Thanks [@forinda](https://github.com/forinda)! - `.kick` views get fragments and stacks.
  
  - **Fragments:** mark a block of a page with `@fragment('rows') { … }`, and render only that block, without layouts, with `ctx.render('users/index', data, { fragment: 'rows' })`, or several at once with `{ fragment: ['rows', 'count'] }` for htmx out-of-band swaps. A fragment inside `@for`, `@if (…; as x)` or after `@let` reads those names from the data the controller passes; a missing one fails the render. `share()` data doesn't count towards them.
  - **Stacks:** a layout marks a place with `<stack name="head" />`, and pages, layouts and components add to it with `@push('head') { … }`, from anywhere in the page. Identical content is output once.
  - **Editor:** completion for `@fragment`, `@push` and stack names; the formatter handles both blocks.
  
  Compatibility:
  
  - `@fragment(` and `@push(` in template text now start a block; without `(` they stay text.
  - `<stack>` is reserved, like `<slot>`.
  - Compiled templates use bundle format v2: an edge build made with the previous `@forinda/kickjs-view` is refused at startup until it's rebuilt.

- [#1161](https://github.com/forinda/kick-js/pull/1161) [`3a0e2d2`](https://github.com/forinda/kick-js/commit/3a0e2d237048e4a68e9d5a1d88c9d1865a295166) Thanks [@forinda](https://github.com/forinda)! - `ctx.render` and `views.render` are type-checked against your `.kick` templates.
  
  - **Typegen:** `kick typegen` writes `.kickjs/types/kick__views.ts` from every page. Only real template names compile, and the data must include what the page reads.
    - The shape comes from paths and loops.
    - A name a condition tests (`@if (x)`, `&&`, ternaries, `@for` sources) may be `null`; `??` and `?.` let it be left out.
    - Extra keys are fine.
    - `{ fragment }` renders take just what that fragment reads; its needs aren't covered by shared names.
  - **Annotations:** `@input user: User` with `@import type { User } from '…'` types a page's data. Pages and layouts may now declare `@input`s, and a default (`@input title = 'Home'`) fills in when nobody passes the name; the page's layouts see it.
  - **Shared names:** declare what `createViews({ share })` supplies once in `interface KickViewShared`; `kick add views` scaffolds `src/views/shared.ts`.
  - **Other engines:** `interface KickViewTypeOptions { otherEngines: true }` lets names outside the registry through, for apps that also use `ViewAdapter`.
  - **Unchanged without typegen:** an empty registry keeps `ctx.render` as loose as before.
  - **New `kickViewsCli({ dir, componentsDir, pipes, validators })`:** configures the view CLI plugin and its typegen; `viewCliPlugin` is `kickViewsCli()`.
  - **Type tests now run:** `@forinda/kickjs` and `@forinda/kickjs-view` run their type tests with `vitest --typecheck`.

### Patch Changes

- [#1157](https://github.com/forinda/kick-js/pull/1157) [`f9da41e`](https://github.com/forinda/kick-js/commit/f9da41e1809ff4886f71950b6cd6a0a4582b4d41) Thanks [@forinda](https://github.com/forinda)! - A dev reload whose `.env` fails validation keeps the last good values readable, as a failed rebuild keeps the previous app. Before, `@Value()` read `undefined` until the next good reload, and with an env schema registered through `loadEnvFromSchema()` (Valibot, Yup, a Standard Schema, a function, or a `fromZod()` wrapper), `getEnv()` and `ConfigService` threw `s.parse is not a function` until the server restarted. That schema is now validated through `loadEnvFromSchema()` wherever the env is read again.

- [#1155](https://github.com/forinda/kick-js/pull/1155) [`c1daf7e`](https://github.com/forinda/kick-js/commit/c1daf7e73063386bb547be51615ec8726702388c) Thanks [@forinda](https://github.com/forinda)! - JSDoc for the remaining public exports, shown on hover in editors.

- [#1152](https://github.com/forinda/kick-js/pull/1152) [`0656616`](https://github.com/forinda/kick-js/commit/0656616a5c4c67f01a11d10f3507cd78762d09da) Thanks [@forinda](https://github.com/forinda)! - JSDoc and messages now link https://kickjs.app instead of repo files and design-note sections.
  
  - Every public decorator and adapter has JSDoc with a `@see` link to its guide, shown on hover. New JSDoc for `@Get`, `@Post`, `@Put`, `@Delete`, `@Patch`, `@Cacheable`, `@CacheResponse`, `KickCronAdapter`, `InertiaAdapter`, `StorageAdapter`, `KickView` and `SocketIoAdapter`.
  - JSDoc that a statement had separated from its export is back on it, so editors show it: `session`, `DevToolsAdapter`, `defineTenancy`, `ContextMetaKey`, `VIEW_RENDERER`, `ResolvedRelation`, `useFileLoader`, `useStripTypes`, `useClientFiles`.
  - Messages that pointed at design-note sections or `guide/…` paths now give the page's URL: `defineModule` and `defineContextDecorator` option errors, kick-lint's token suggestion, and `kick` runtime swap's manual-step note.

- [#1158](https://github.com/forinda/kick-js/pull/1158) [`5bcf6a7`](https://github.com/forinda/kick-js/commit/5bcf6a79b37c073135dc7cf10ae26f3e41a79ef5) Thanks [@forinda](https://github.com/forinda)! - Settings sections no longer keep an old value across a dev reload. A section bound once was carried into every later `Container.reset()`, so after a save that made it `.optional()` or stopped declaring it, `get()` and injection kept returning the value read at the first start, whatever `.env` said. Bound sections are now forgotten on reset and read afresh; a failed `rebuild()` still serves the running app's values through `get()`.
  
  `Container.registerInstance()` takes `{ persist: false }` for a value that must not survive `Container.reset()`.
  
  `Container.invalidate()` leaves a binding made with `registerInstance()` in place: there is nothing to build it again from, and on an isolated container (or with `{ persist: false }`) it used to clear the value, so the next `resolve()` built an empty object from its constructor.

- [#1162](https://github.com/forinda/kick-js/pull/1162) [`549b584`](https://github.com/forinda/kick-js/commit/549b584223ef42f2dfdfab15d104f685ff11e7d4) Thanks [@forinda](https://github.com/forinda)! - Links into the views guide point at its new pages: the guide is now a section of pages (syntax, layouts, components, forms, typed render data, tooling and more) instead of one long page. Old `/guide/views#section` links forward to the new page.
- Updated dependencies [[`50327cb`](https://github.com/forinda/kick-js/commit/50327cb6c988bf6bc5a58d927ffc823d9749993e), [`0656616`](https://github.com/forinda/kick-js/commit/0656616a5c4c67f01a11d10f3507cd78762d09da), [`5bcf6a7`](https://github.com/forinda/kick-js/commit/5bcf6a79b37c073135dc7cf10ae26f3e41a79ef5)]:
  - @forinda/kickjs-di@0.4.0
  - @forinda/kickjs-schema@0.2.5

## 10.14.2

### Patch Changes

- [#1131](https://github.com/forinda/kick-js/pull/1131) [`bf2d2aa`](https://github.com/forinda/kick-js/commit/bf2d2aaa103528d60688ade5db015a9122c564f7) Thanks [@forinda](https://github.com/forinda)! - `app.configOrigins()` lists sections declared `.optional()` too, marked `optional: true`, after the bound ones. They were left out, so the devtools Config panel didn't show a section like the `kick add storage` file's `S3Settings.optional()` while files were on disk. The panel labels them "(optional)".

- [#1136](https://github.com/forinda/kick-js/pull/1136) [`2d1cf0b`](https://github.com/forinda/kick-js/commit/2d1cf0b9f92d006fd1dd2e6f7c2f722865a51e57) Thanks [@forinda](https://github.com/forinda)! - An optional or undeclared settings section now follows a `.env` edit too. It isn't bound, so `get()` loaded it once and kept that value, through `kick dev` rebuilds, until a restart. Each start and rebuild, and `reloadEnv()`, now has it read again. The configuration guide has a new "After a `.env` edit" section on reading sections so reloads apply.

## 10.14.1

### Patch Changes

- [#1111](https://github.com/forinda/kick-js/pull/1111) [`6c54638`](https://github.com/forinda/kick-js/commit/6c546387d96089a87f0284e882f07ad6bf4fabef) Thanks [@forinda](https://github.com/forinda)! - `kick env example` no longer fails on an entry file that passes env values on as it loads. While describing, `getEnv()` and `loadEnv()` returned nothing, so `session({ secret: getEnv('SESSION_SECRET') })`, which every app from the inertia template has, threw "`secret` must be a non-empty string" and the command stopped. They now return the value that's set or the schema's default, with a placeholder for a required variable that has neither. Validation is still skipped.

## 10.14.0

### Minor Changes

- [#1103](https://github.com/forinda/kick-js/pull/1103) [`580cd20`](https://github.com/forinda/kick-js/commit/580cd207b6fa08bdc617c37497733ee9733f8b27) Thanks [@forinda](https://github.com/forinda)! - Settings sections can be declared `.optional()`: listed by `kick env example` and `app.describeConfig()`, but not validated or bound at startup — `get()` validates one when it's used. For a section only one driver reads, picked at run time (SMTP or Resend by `MAIL_DRIVER`, a bucket only production uses), which until now either had to be required at startup or was left out of `.env.example`. Works in every `settings` list: `bootstrap()`, modules, adapters and plugins. `kick env example` comments every variable of an optional section, marks the required ones "required when used", and writes a section schema's own description under its heading. The `S3Settings` variables now carry descriptions.

## 10.13.3

### Patch Changes

- Updated dependencies [[`ffc912a`](https://github.com/forinda/kick-js/commit/ffc912a0c7e73f9c71eb2a426b7252031c848ebe)]:
  - @forinda/kickjs-di@0.3.1

## 10.13.2

### Patch Changes

- [#1066](https://github.com/forinda/kick-js/pull/1066) [`6d4bbdf`](https://github.com/forinda/kick-js/commit/6d4bbdfd090f09ffbf93cc6899d942afa01ed8ea) Thanks [@forinda](https://github.com/forinda)! - Dev reloads no longer overlap. Saving again before the last reload finished ran two boots at once: an app shut down mid-start still attached its adapters (socket.io stayed on the server for good), and a `Container.reset()` from one boot swapped the container under the other, so lookups failed with "No provider for …". Boots now run one at a time, and a second `shutdown()` call waits for the first. `SocketIoAdapter` teardown that finishes after the next adapter attached no longer leaves the app's request handler on the server twice (every request — CSS from Vite included — answered twice until a restart).

## 10.13.1

### Patch Changes

- [#1057](https://github.com/forinda/kick-js/pull/1057) [`768add6`](https://github.com/forinda/kick-js/commit/768add68141ee04aa6e167bc9e8525c8d8983ec9) Thanks [@forinda](https://github.com/forinda)! - `session()` with a store also saves before the response on h3 behind a fetch handler. Through fetch, h3 hands connect middleware a stand-in response that only fires `finish`, and the save there wasn't waited for. A redirect after a form post could still read the old session, losing flashed errors and Inertia's previous-page URL. That `finish` step now waits for a listener's promise, at most `saveTimeout`, before the response is handed back.

## 10.13.0

### Minor Changes

- [#1046](https://github.com/forinda/kick-js/pull/1046) [`f00cbf2`](https://github.com/forinda/kick-js/commit/f00cbf2a91d7fa1702aa310bc841c8c425070fda) Thanks [@forinda](https://github.com/forinda)! - `csrf()` and `csrfGuard()` accept the token as a form field (`_csrf`, or `field` to rename it) when the `x-csrf-token` header is absent, so plain HTML forms can pass the check. `csrfToken(ctx)` returns this request's token for a page to put in its forms, including on the first visit, before the browser has the cookie.

- [#1054](https://github.com/forinda/kick-js/pull/1054) [`772b563`](https://github.com/forinda/kick-js/commit/772b56357a95f1044732ba871e4212893fe258ae) Thanks [@forinda](https://github.com/forinda)! - `urlFor` (on `ctx`, `Application` and `ROUTE_URLS`) also takes a route's params as a list, filled in the order its path has them: `ctx.urlFor('PostsController.show', [user.id, post.slug])`. A wrong count throws, naming the params the route takes.

### Patch Changes

- [#1055](https://github.com/forinda/kick-js/pull/1055) [`69bd6c1`](https://github.com/forinda/kick-js/commit/69bd6c1096d662627609b29d54f2700e168ba186) Thanks [@forinda](https://github.com/forinda)! - `session()` with a store saves the session before the response goes out, not after. With a slow store such as Redis, the request right after a form post (the redirect) could otherwise read the session before the write landed and miss the flashed errors and messages. On a Node response (Express, Fastify, h3), `end()` now waits for the store's write, for at most `saveTimeout` ms (new option, default 5000); a failed or stalled write is logged and the response still goes out. The fetch entry still saves after the response. The cookie store, which writes the cookie before the headers, is unchanged.

## 10.12.0

### Minor Changes

- [#1036](https://github.com/forinda/kick-js/pull/1036) [`4e7b07b`](https://github.com/forinda/kick-js/commit/4e7b07b54147aba8ca04eee2964848885575da24) Thanks [@forinda](https://github.com/forinda)! - Form state for server-rendered forms. `formErrorHandler()` (pass to `bootstrap({ onError })`; with Inertia, `formErrorHandler(inertiaErrorHandler())`) turns a browser form submit that fails route validation into a 303 back to the form. It keeps the field errors and the submitted values in the session, and goes back to the last full page the session rendered, else the same-site `Referer`, else `fallbackUrl` (default `/`). `fetch()` with `FormData` keeps getting the usual JSON error. `flash(ctx, data)` leaves messages for the next page, with the same session key as `@forinda/kickjs-inertia`'s, so it works for Inertia pages and `.kick` views alike. `fieldErrors(details)` and `oldInput(body)` are exported too. Old input leaves out secrets (`SECRET_FIELD`) and files and is capped in bytes (1,000 a field, 1,500 in all), so a cookie session can't overflow.

## 10.11.0

### Minor Changes

- [#1011](https://github.com/forinda/kick-js/pull/1011) [`5bffa66`](https://github.com/forinda/kick-js/commit/5bffa66befe08d3e2385e5dad989c0b85fad6434) Thanks [@forinda](https://github.com/forinda)! - `ctx.render(name, data, opts)` uses a view engine bound to the request (`KickView` from `@forinda/kickjs-view`) on every runtime, and falls back to `ViewAdapter` on Express.
  
  - With a bound engine it returns a promise; `opts` takes `status`, `headers`, `layout` (a name, or `false` for none) and `locale` / `timeZone`.
  - A render the handler doesn't await is still waited for, and its errors reach the error handler.
  - New exports `bindViewRenderer`, `viewRendererFor`, `VIEW_RENDERER` and `ViewRenderer` let other engines plug in.

### Patch Changes

- [#1011](https://github.com/forinda/kick-js/pull/1011) [`c81c083`](https://github.com/forinda/kick-js/commit/c81c083e3ad7192b3d08a24cbf89894409d99a82) Thanks [@forinda](https://github.com/forinda)! - On h3 and the web entry, `HEAD` answers every `GET` route with its status and headers and no body, as on Express and Fastify (it was 404/405). The web entry also honours a module route's `prefix: false`, mounting it at the root instead of under `apiPrefix`.

## 10.10.0

### Minor Changes

- [#1005](https://github.com/forinda/kick-js/pull/1005) [`cd89641`](https://github.com/forinda/kick-js/commit/cd896416528a541459d896cec97f95de31893731) Thanks [@forinda](https://github.com/forinda)! - `KickCronAdapter({ schedule })` drives `@Cron` jobs with any scheduler library — node-cron, `cron`, your own — instead of `croner`: a function that starts one job's timer and returns something with `stop()`. The adapter still resolves each job, applies `enabled` and `overlap`, reports failures, keeps to one worker per cluster and waits for running jobs on shutdown. Without `schedule` it uses `croner` as before. New types: `CronScheduler`, `CronSchedule`.

### Patch Changes

- [#1010](https://github.com/forinda/kick-js/pull/1010) [`9ba0d62`](https://github.com/forinda/kick-js/commit/9ba0d62d6e62569d96c7b7e1448e3d68c0c2e076) Thanks [@forinda](https://github.com/forinda)! - Error and not-found handlers run in the request's AsyncLocalStorage store on every engine, so an error page's code (Inertia's `share()`, say) can use the request.
  
  - **h3 and the web fetch entry:** they ran outside any store and threw `RequestContext.set called outside an AsyncLocalStorage frame` for an unknown URL or a handler that threw.
  - **Fastify:** a handler's error ran in an outer store. Its `ctx` values were missing there, and REQUEST-scoped services resolved to new instances.

## 10.9.0

### Minor Changes

- [#1000](https://github.com/forinda/kick-js/pull/1000) [`66830a4`](https://github.com/forinda/kick-js/commit/66830a4fbb8fc2a870b720d919c862691249a643) Thanks [@forinda](https://github.com/forinda)! - `server: { http2: 'h2c' }` serves cleartext HTTP/2 on Fastify and h3, for a proxy or service mesh that speaks HTTP/2 to the app — native gRPC behind Envoy or Linkerd without a certificate. There is no HTTP/1.1 fallback on that port; point health probes at the management port. `KickServer` now includes `http2.Http2Server`. `http2: true` without `tls` still fails with `KICK008`, as does `'h2c'` with `tls`.

## 10.8.0

### Minor Changes

- [#974](https://github.com/forinda/kick-js/pull/974) [`7762b7f`](https://github.com/forinda/kick-js/commit/7762b7f708c26aad18038ba114f92b0885ab12ed) Thanks [@forinda](https://github.com/forinda)! - `@CacheResponse({ maxAge, swr?, varies?, key? })` caches a route's whole response in your `CacheProvider`. A `GET` answered with `200` is stored, whether the handler sent it with `ctx.json` / `ctx.send` / `ctx.html` or returned it. It carries a weak ETag, so a matching `If-None-Match` gets `304`. With `swr`, a stale entry is still served while one request rebuilds it in the background, and concurrent misses share one run of the handler.
  
  The key is the route, the `Host` header and the URL, plus the headers in `varies`; a malformed `Host` isn't cached. A request that identifies its caller (`Authorization`, `Proxy-Authorization`, `X-Api-Key`, a cookie, or `ctx.user`) skips the cache unless the route varies on it. `key` can be a string prefix, which `@CacheEvict(prefix)` clears, or a function of the context that returns the key, or `null` to skip.
  
  `@Cacheable` and `@CacheEvict` take a function of the method's arguments as their key too, e.g. `@CacheEvict((id) => `product:${id}`)`. `@Cacheable(0)` stores nothing instead of writing an entry that expires at once (Redis rejects `PX 0`). `@CacheEvict` warns once when the provider has no `delByPrefix`.

- [#979](https://github.com/forinda/kick-js/pull/979) [`c258a19`](https://github.com/forinda/kick-js/commit/c258a19151b8e69f00feb796c130a88c0171e36b) Thanks [@forinda](https://github.com/forinda)! - The container's hooks are methods now, not `_`-prefixed static fields. `Container.setLogger()`, `setErrorFactory()`, `setEnvResolver()` and `setRequestStoreProvider()` set them, and `null` restores the default; `Container.logger`, `errorFactory`, `envResolver` and `requestStoreProvider` read them back. `Container.definePropertyInjector(key, prepare)` replaces `Container._propertyInjectors.set(...)`, and `registerInjectable()` replaces `_registerInjectable()`. The decorator lifecycle hooks (`_onReady`, `_onReset`, `_onCreate`) are internal and no longer part of the published types.
  
  The new types `RequestStore`, `RequestStoreProvider`, `EnvResolver`, `ErrorFactory` and `PropertyInjector` are exported. Doc comments no longer describe KickJS internals; where KickJS fills something in for you (`kick typegen` writing `KickJsRegistry` and `Env`), they say so.
  
  Migrating: `Container._logger = x` becomes `Container.setLogger(x)`, and likewise for the other hooks.
  
  `ctn` is a short alias of `createToken`, exported from both packages: `const MAILER = ctn<Mailer>('app/mailer')`. kick-lint's token-naming rules check `ctn(...)` calls too.

- [#981](https://github.com/forinda/kick-js/pull/981) [`8ee9d05`](https://github.com/forinda/kick-js/commit/8ee9d0584eea2156f4f7751878e820a0c22468eb) Thanks [@forinda](https://github.com/forinda)! - Reactivity fixes and additions.
  
  **Fixed:**
  
  - **A throwing `watch` callback or `subscribe` handler no longer breaks the write that triggered it, or the other watchers.** The error is logged and reported to `onError` observers (`source: 'watch'`). Before, a watcher on `app.status` that threw would interrupt `shutdown()`.
  - **`isRef()` and `unref()` recognise computed refs.** `unref(computed)` returned the computed object itself.
  - **`toRefs()` returns live views onto the object, not copies.** The new `toRef(obj, key)` gives one.
  - **`reactive()` now tracks** nested arrays (`state.list.push(x)`), `delete`, key iteration (`Object.keys`, `for…in`) and `in`. It also returns an existing proxy unchanged instead of wrapping it again.
  
  **Added:**
  
  - **`batch(fn)`** groups writes, so watchers and subscribers run once, after it, with the final values. Computed values stay current inside a batch.
  - **`ref(value, { deep: true })`** makes changes inside an object value notify too.
  - **Loop detection:** an effect that re-triggers itself 100 levels deep, such as a watcher writing to what it watches, is stopped and reported instead of overflowing the stack. Long chains of updates, which run one after another, are not affected.

- [#977](https://github.com/forinda/kick-js/pull/977) [`aff5737`](https://github.com/forinda/kick-js/commit/aff5737ff703a5b84c72a4498cb832009edeb16f) Thanks [@forinda](https://github.com/forinda)! - Every uploaded file now carries a server-side `filename` on every runtime: a random UUID plus the client name's extension when that extension names the file's type (`photo.png` as `image/png` keeps `.png`; `evil.html` as `image/png` gets none), or the name `@FileUpload({ rename })` / `upload.single(..., { rename })` returns, checked to contain no slash or backslash and to be neither `.` nor `..`. Store files under `filename`, never `originalname`. Disk storage (`dest`) keeps the name it wrote the file under.
  
  `originalname` is normalized to Unicode NFC, without a directory part or control characters. On Express, multer read a non-ASCII file name (Chinese, an emoji) as Latin-1, so it arrived as mojibake; it now arrives intact, as it already did on Fastify and h3.

### Patch Changes

- [#976](https://github.com/forinda/kick-js/pull/976) [`e0860a1`](https://github.com/forinda/kick-js/commit/e0860a15fdc97286f0adc7fe07aff5b25def5f82) Thanks [@forinda](https://github.com/forinda)! - Security: upload routes stop reading at their limits on every runtime. On Fastify, `@fastify/multipart` was registered with no file-size limit, and on h3 and the web entry `request.formData()` read the whole body, so each file was buffered in full before `maxSize` was checked. A large upload to any `@FileUpload` route could exhaust memory. Now every engine holds an upload request to the route's budget, `maxSize × files` plus about 1 MB of form fields (at most 1000), checked from `Content-Length` and counted while streaming. Express too: multer had per-file and per-field limits but no total, so a request could carry any number of fields. More files than a route takes is a `413` ("Too many files: at most N") on every runtime; extra files used to be dropped silently.
  
  A request body with a `__proto__` or `constructor.prototype` key, whether JSON, urlencoded or multipart, is refused with `400` on Express and h3 too, as Fastify already did. Such a key was harmless in `ctx.body`, but it turned `Object.assign(target, ctx.body)` or a naive deep merge into prototype pollution.
  
  Repeated multipart field names become arrays on Fastify and h3, as they already did for urlencoded forms.
- Updated dependencies [[`f58ce9e`](https://github.com/forinda/kick-js/commit/f58ce9ebf464b6867129bde31d816da0eba6f3a1), [`c258a19`](https://github.com/forinda/kick-js/commit/c258a19151b8e69f00feb796c130a88c0171e36b)]:
  - @forinda/kickjs-di@0.3.0

## 10.7.0

### Minor Changes

- [#964](https://github.com/forinda/kick-js/pull/964) [`bfda011`](https://github.com/forinda/kick-js/commit/bfda01144b26bc07fd3e535bfe71ac0f3d303199) Thanks [@forinda](https://github.com/forinda)! - `app.status` is the application's lifecycle as a reactive value: `'idle'`, `'starting'` while `start()` runs, `'ready'` once it serves, `'draining'` from `shutdown()`, then `'stopped'`. Read `app.status.value`, or `watch(app.status, fn)` to act on a change — deregister from service discovery when the app starts draining, say. `isDraining` and the readiness probe follow it. DevTools reports it in `/_debug/health` (`app`) and sends each change to the dashboard as an `app:status` event; its adapter statuses are reactive too. `app.getManagementServer()` returns the management listener, beside `getHttpServer()`.

- [#965](https://github.com/forinda/kick-js/pull/965) [`78fd681`](https://github.com/forinda/kick-js/commit/78fd681e2a498eb9f1c4206fc37861eb61194aea) Thanks [@forinda](https://github.com/forinda)! - Know what each port serves. `app.getRoutes()` now lists every route — the ones adapters add through `ctx.http` / `ctx.management.http` too (`/metrics`, `/_debug/*`, an adapter's own), static directories as `/prefix/*` — each with `source` (`'module'` or `'adapter'`) and `port` (`'app'` or `'management'`). With a management port, the startup log lists its routes. Fixed: with a management port, the health routes were still reported to `onRouteMount`, so the OpenAPI spec documented `/health/live` and `/health/ready` on the public server, where they answer 404.

## 10.6.0

### Minor Changes

- [#960](https://github.com/forinda/kick-js/pull/960) [`c5991d8`](https://github.com/forinda/kick-js/commit/c5991d82b59b510a94c1acb865dc95e54408e9eb) Thanks [@forinda](https://github.com/forinda)! - Static files are served compressed. `SpaAdapter`, the Inertia adapter and `ctx.http.serveStatic()` send a file's `.br` or `.gz` copy to a browser that accepts it (Brotli first), with `Vary: Accept-Encoding` and the original `Content-Type`, on Express, Fastify and h3. `compressAssets()` from the new `@forinda/kickjs-vite/compress` writes the copies when the client is built, and `kick new --template fullstack` and `--template inertia` projects use it. `@forinda/kickjs-vite` no longer requires `@forinda/kickjs`, so a client package can use the plugin on its own.

- [#954](https://github.com/forinda/kick-js/pull/954) [`609ffc1`](https://github.com/forinda/kick-js/commit/609ffc1387efb685f9f423c2504e5e702dbeba31) Thanks [@forinda](https://github.com/forinda)! - An app on Fastify or h3 type-checks without `@types/express` or `@types/multer`.
  
  - Middleware types are KickJS's own: `ConnectRequest`, `ConnectResponse`, `ConnectNext`, `ConnectHandler`, `ConnectErrorHandler`. Express middleware (`express.json()`, `cors()`, handlers typed with Express's `Request`) fits them.
  - Uploaded files are typed `UploadedFile` (`ctx.file`, `ctx.files`), and `upload({ storage })` takes an `UploadStorageEngine`; multer's files and storage engines fit both.
  - `ExpressRuntimeTypes` is exported from `@forinda/kickjs/express`.
  - `ctx.app`, `getRuntimeApp()`, `ctx.req` and `ctx.res` are typed for the app's runtime by `kick typegen`, now for Express apps too. Without typegen, cast them to your engine's types.
  - `buildRoutes()` and `materializeRouter()` return a `ConnectHandler`.

- [#956](https://github.com/forinda/kick-js/pull/956) [`2c8d84c`](https://github.com/forinda/kick-js/commit/2c8d84ca19f04fca6baba7dff37747033124a0fe) Thanks [@forinda](https://github.com/forinda)! - `express` is an optional peer: an app on Fastify or h3 installs and runs without it. An Express app works as before; if `express` is missing, `start()` says so.
  
  To use `buildRoutes()`, `materializeRouter()` or `expressRuntime()` on a plain `express()` app outside a KickJS app — in a test, say — import them from `@forinda/kickjs/express`.
  
  Custom runtimes can implement two new optional `HttpRuntime` methods: `load()`, to import the engine before `createApp()`, and `bodyParsers({ limit })`, for an engine that doesn't parse bodies itself.

- [#953](https://github.com/forinda/kick-js/pull/953) [`509b9f5`](https://github.com/forinda/kick-js/commit/509b9f5fe0e734399667df4ad6603645227abd70) Thanks [@forinda](https://github.com/forinda)! - `bootstrap({ management: { port, host?, tls? } })` serves health checks on a second port, so the public port carries only your API — like Spring Boot's `management.server.port`. `/health/live` and `/health/ready` move there, your middleware doesn't run there, and readiness keeps answering while the app shuts down. `metricsAdapter({ management: true })` and `DevToolsAdapter({ management: true })` serve `/metrics` and `/_debug` there too, and adapters can add their own routes through `ctx.management`. Off by default; in `kick dev` and on serverless platforms everything stays on the one port. Readiness answers `503` with `status: 'starting'` until the app has started.

### Patch Changes

- [#958](https://github.com/forinda/kick-js/pull/958) [`5d1597b`](https://github.com/forinda/kick-js/commit/5d1597b652e9087592b5bcc0cef687e8e06d1659) Thanks [@forinda](https://github.com/forinda)! - `@forinda/kickjs/web` (`createWebApp`) answers a refused upload — a file type the route doesn't allow, or a file over its size limit — with KickJS's problem details (`415` / `413` with a `detail`), as the other runtimes do, instead of the host's bare error.

## 10.5.0

### Minor Changes

- [#933](https://github.com/forinda/kick-js/pull/933) [`12363f8`](https://github.com/forinda/kick-js/commit/12363f86c9e58a6016266db0793b52beab1b8030) Thanks [@forinda](https://github.com/forinda)! - `container.registerFallback(token, factory, scope?)` — a default binding used only while nothing else binds the token, whatever the registration order. An adapter can register one in `beforeMount` (before modules register) and a module's `register()` binding still wins. `has(token)` stays `false` for a fallback-only token, and `getRegistrations()` marks a token its fallback serves with `fallback: true`; DevTools shows a _fallback_ badge on it. Binding the token normally after its singleton fallback was resolved throws the new `KICK010`, since code already holding the fallback would disagree with the new binding.

### Patch Changes

- Updated dependencies [[`12363f8`](https://github.com/forinda/kick-js/commit/12363f86c9e58a6016266db0793b52beab1b8030)]:
  - @forinda/kickjs-di@0.2.0

## 10.4.0

### Minor Changes

- [#925](https://github.com/forinda/kick-js/pull/925) [`6c3ded8`](https://github.com/forinda/kick-js/commit/6c3ded88ae7e2403666ff9abb59d090ed190de9c) Thanks [@forinda](https://github.com/forinda)! - `APPLICATION` — a DI token for the running `Application`, bound when the app is constructed and on each `setup()`. Inject it where a service needs the app itself, e.g. `describeConfig()`: `constructor(@Inject(APPLICATION) private readonly app: Application) {}`.

- [#931](https://github.com/forinda/kick-js/pull/931) [`7a23a7f`](https://github.com/forinda/kick-js/commit/7a23a7f4a69b0f19f995be4525a02c815bb15605) Thanks [@forinda](https://github.com/forinda)! - Cursor (keyset) pagination: `ctx.paginateCursor(fetcher, fieldConfig?, options?)` reads `?cursor=&limit=` plus the usual filter / sort / `q`, hands the fetcher `{ filters, sort, search, cursor, limit }`, and answers `{ data, meta: { limit, hasNext, nextCursor }, links: { self, next } }`. The fetcher returns up to `limit + 1` rows; the extra one sets `hasNext`. The cursor is unsigned base64url JSON of the last row's sort-field values plus its id (`options.idField`, or `options.cursorKey(row)`), tagged with the sort — a malformed cursor or one replayed under a different `sort` answers 400. Keep filters and authorization scoping in the fetcher so a forged cursor cannot widen access. New types: `CursorPosition`, `CursorValue`, `CursorQuery`, `CursorPaginateOptions`, `CursorPaginatedResponse`; `kick typegen` infers `CursorPaginatedResponse<T>` for `return ctx.paginateCursor(...)`.
  
  `ctx.paginate()` responses gain `links: { self, next, prev }` (`null` at the ends). Links are path + query only — never a host — and keep the request's other parameters.
  
  **Migration:** `PaginatedResponse<T>` now requires `links`. Code that builds a `PaginatedResponse` by hand (rather than through `ctx.paginate`) must add `links`, or type the object as `Omit<PaginatedResponse<T>, 'links'>`.
  
  CLI: the generated in-memory repository gains `findAfter({ cursor, limit, sort, filters, search })` (plus a service passthrough and a repository test), the generated controller's `list` notes how to switch to `ctx.paginateCursor`, and the typed `@ApiQueryParams` query shape accepts `cursor`.

- [#924](https://github.com/forinda/kick-js/pull/924) [`7030bcd`](https://github.com/forinda/kick-js/commit/7030bcd0f5f111e051aedc1f67f73182367ae130) Thanks [@forinda](https://github.com/forinda)! - `matchesBearer(header, secret)` is exported from `@forinda/kickjs` and `@forinda/kickjs/web`: a constant-time check of an `Authorization: Bearer <secret>` header for shared-secret endpoints (cron triggers, metrics scrapes, webhooks), so apps no longer re-implement it with `timingSafeEqual`. The built-in cron trigger and `metricsAdapter({ token })` now share it. An empty secret never matches. The comparison does not stop at the first wrong character, but its time can still reveal the secret's length — use a long random secret.

- [#929](https://github.com/forinda/kick-js/pull/929) [`4cff5a2`](https://github.com/forinda/kick-js/commit/4cff5a2e5da8496e0348b7e29093906231e1cbfd) Thanks [@forinda](https://github.com/forinda)! - `reply()` takes headers: `reply(status, body, { headers })`, and `reply.created(body, { location })` answers 201 with a `Location` header. The runtime sets them before sending, on Express, Fastify, h3 and the `@forinda/kickjs/web` entry. The inferred type is unchanged — `reply.created(user, { location })` is still `Reply<201, User>`, and typegen still unwraps it to `User`. New exported types: `ReplyOptions`, `ReplyHeaders`.
  
  ```ts
  const user = await this.users.create(ctx.body)
  return reply.created(user, { location: ctx.urlFor('UsersController.show', { id: user.id }) })
  ```

- [#930](https://github.com/forinda/kick-js/pull/930) [`446bdca`](https://github.com/forinda/kick-js/commit/446bdca688a44d7cb0b0d7d3dd10a638b4dee165) Thanks [@forinda](https://github.com/forinda)! - Query sort accepts `-field` (descending) and `field` / `+field` (ascending), repeated or comma-separated, alongside `field:asc|desc`: `?sort=-featured,price` is the same as `?sort=featured:desc&sort=price:asc`. A bare field and comma lists were dropped before. `buildQueryParams` still writes the `field:dir` form.

### Patch Changes

- [#926](https://github.com/forinda/kick-js/pull/926) [`5da5c4f`](https://github.com/forinda/kick-js/commit/5da5c4f631b094f6ba330c34a788f59007342210) Thanks [@forinda](https://github.com/forinda)! - `MiddlewareHandler` returns `unknown` instead of `void | Promise<void>`. The return value was always ignored — a guard stops the request by writing a response and not calling `next()` — but the type rejected `if (!user) return ctx.problem.unauthorized()`, the idiom handlers use, so a guard written that way failed to type-check.

- [#925](https://github.com/forinda/kick-js/pull/925) [`ab72482`](https://github.com/forinda/kick-js/commit/ab724829f368819d45169bc6085ef408d5c8310d) Thanks [@forinda](https://github.com/forinda)! - `describeConfig()` (and so `kick env example`'s "declared by module …") and the contributors table label a `defineModule` module by its declared name instead of `module Object`.

- [#925](https://github.com/forinda/kick-js/pull/925) [`3dfa37a`](https://github.com/forinda/kick-js/commit/3dfa37ac0c65259ad5742305d5022923d4a05a5e) Thanks [@forinda](https://github.com/forinda)! - Production gates fail closed: an unset `NODE_ENV` is production, not development. Dev behaviour is on only when `NODE_ENV` is exactly `development` or `test`.
  
  - `csrf()` / `csrfGuard()` and `session()` cookies default to `Secure`.
  - The error handler leaves stacks, error summaries and `details` out of responses.
  - `ctx.body`'s read-only dev proxy is off, the asset manifest is cached, and deploy-only startup checks run.
  - `AdapterContext.isProduction` is `true` and `AdapterContext.env` defaults to `'production'`.
  - `SwaggerAdapter({ disableInProd: true })` mounts no docs.
  
  **Migration:** `kick dev` (Vite) and Vitest already set `NODE_ENV`, so they are unaffected. An app run another way (`node`, `tsx`) that relied on dev behaviour with `NODE_ENV` unset must set `NODE_ENV=development`.

- [#925](https://github.com/forinda/kick-js/pull/925) [`3dfa37a`](https://github.com/forinda/kick-js/commit/3dfa37ac0c65259ad5742305d5022923d4a05a5e) Thanks [@forinda](https://github.com/forinda)! - A 422 keeps its per-field `errors` in production, so a form can say which field is wrong. Only each entry's `field` and `message` are sent — for route validation and `HttpException.unprocessable()` / `fromZodError()`. A raw thrown `ZodError` still shows no field paths in production (it may come from parsing internal data); other members (`code`, raw issues) and every other error's `details` stay out of production responses.

## 10.3.1

### Patch Changes

- [#915](https://github.com/forinda/kick-js/pull/915) [`5829fab`](https://github.com/forinda/kick-js/commit/5829fab5af98928d4a60e5bd7c1effc135e0ea54) Thanks [@forinda](https://github.com/forinda)! - The DI container is now its own package, `@forinda/kickjs-di`, and `@forinda/kickjs` is built on it. Nothing changes for apps: `@forinda/kickjs` depends on the exact version and re-exports everything from the same paths, so `Container`, `@Service`, `@Inject`, `@Value`, `createToken` and the `KickJsRegistry` augmentation work as before. Don't install `@forinda/kickjs-di` next to `@forinda/kickjs`. Two copies would each keep their own container, and the package now warns when a second copy loads.
- Updated dependencies [[`5829fab`](https://github.com/forinda/kick-js/commit/5829fab5af98928d4a60e5bd7c1effc135e0ea54)]:
  - @forinda/kickjs-di@0.1.0

## 10.3.0

### Minor Changes

- [#912](https://github.com/forinda/kick-js/pull/912) [`4613b07`](https://github.com/forinda/kick-js/commit/4613b07fc8b80597bd67e033b5c3c992e4a15c9e) Thanks [@forinda](https://github.com/forinda)! - `verifyPassword(password, stored, { legacy })` verifies hashes in other formats, such as bcrypt or argon2 rows imported from another system, through a `LegacyHasher` (`matches` + `verify`, your library's own check). A match returns `needsRehash: true`, so the account moves to scrypt at its next login. Each hasher gives a `dummy` hash. Every check runs scrypt once and each hasher once, so a scrypt account, an imported one and a missing one take the same time. Scrypt hashes never reach a legacy hasher, and a `verify` that throws counts as a failed match.

### Patch Changes

- [#913](https://github.com/forinda/kick-js/pull/913) [`10f4bc2`](https://github.com/forinda/kick-js/commit/10f4bc213a8301a5c6fabd6bb3fc929be35c5db8) Thanks [@forinda](https://github.com/forinda)! - Fastify and h3 apps work on Netlify and Vercel. `kick build:netlify|vercel` bundles the app into one file, but the runtimes loaded `fastify`, `h3`, `@fastify/middie`, `@fastify/multipart`, `serve-static` and `multer` through `createRequire`. A bundler leaves those calls in place, and the deployed function has no `node_modules`, so every request failed with "Cannot find module 'fastify'" (or 'h3'). Express uploads (`multer`) failed the same way. They now load through `import`, which the bundle inlines: `fastify` and `h3` statically in their own runtime entries, the rest when first used. A missing `multer` is now reported on the first upload request rather than when the route is built. `h3` is now declared as an optional peer dependency (`^2.0.0`), as `fastify` already was, so strict installs (pnpm) link it where `@forinda/kickjs/h3` can resolve it.

- [#907](https://github.com/forinda/kick-js/pull/907) [`5292e9a`](https://github.com/forinda/kick-js/commit/5292e9a568d00d5c11f24b775c4b9c71161e38a7) Thanks [@forinda](https://github.com/forinda)! - `ViewAdapter` renders in production builds. It resolved `viewsDir` from the working directory only, so a deployment holding just `dist/` — the Dockerfile `kick new` writes — answered every `ctx.render()` with a 500 ("Failed to lookup view"). It now looks in the project first (`KICK_APP_ROOT` when a Netlify or Vercel function sets it, else the working directory), then beside the running entry file, where `copyDirs: ['src/views']` puts the templates (`dist/src/views`).

## 10.2.0

### Minor Changes

- [#877](https://github.com/forinda/kick-js/pull/877) [`fb16eb7`](https://github.com/forinda/kick-js/commit/fb16eb7ee36bddb674dd3eec8d89d4e87be8a497) Thanks [@forinda](https://github.com/forinda)! - Conditional adapters. An adapter's `when` decides at startup whether it runs: helpers `onEnv('NAME', value?)`, `onPackage('name')` and `allOf(...)`, or any `() => boolean | string`. An adapter left out runs no hooks and adds no middleware, and adapters that `dependsOn` it are left out too. `app.getConditionReport()` lists each outcome with its reason, and DevTools serves it at `/_debug/conditions`.

- [#873](https://github.com/forinda/kick-js/pull/873) [`3d378eb`](https://github.com/forinda/kick-js/commit/3d378eb70a05a9380c095349b07c0a6dd543107b) Thanks [@forinda](https://github.com/forinda)! - New `allowedHosts()` middleware and a `bootstrap({ security: { allowedHosts } })` option. Requests for any host not listed get a 400 problem-details response, so a client-chosen `Host` can't end up in password-reset links, redirects or cached responses. `'.example.com'` matches the domain and its subdomains. `X-Forwarded-Host` is read only with `trustForwardedHost: true`, and then every value in it must be allowed. Without that option the header is removed from the request. The bootstrap option runs the check before anything else is mounted, and exempts `GET`/`HEAD` on `/health/live` and `/health/ready`, which orchestrators probe by IP.

- [#881](https://github.com/forinda/kick-js/pull/881) [`ff4a78f`](https://github.com/forinda/kick-js/commit/ff4a78fc4e5efe5c1de3dbe8d27c1da0b09c253f) Thanks [@forinda](https://github.com/forinda)! - `breachPadding()` is an opt-in BREACH mitigation for `compression()`. Mount it before `compression()`, and each gzip response gets 0–99 random bytes in its header's file-name field (Django's "Heal The Breach"). Decompressors ignore these bytes, but they stop compressed size from revealing a secret. Brotli has no such header field, so the middleware removes `br` and `zstd` from `Accept-Encoding` and clients get gzip instead. It works on Express, Fastify and h3.

- [#879](https://github.com/forinda/kick-js/pull/879) [`b6cec54`](https://github.com/forinda/kick-js/commit/b6cec54f47ecc5261b4f7bae45d4a3d6d833183f) Thanks [@forinda](https://github.com/forinda)! - `ctx.conditional({ etag, lastModified })` answers conditional requests on every engine. It sets `ETag` and `Last-Modified`, then answers `304 Not Modified` when the client's copy is current, or `412 Precondition Failed` when an `If-Match` / `If-Unmodified-Since` write is based on a stale version. Preconditions are evaluated in RFC 9110 order. It returns `true` when it has answered, so a handler can skip loading the data. `evaluatePreconditions()` is exported for use on its own.

- [#889](https://github.com/forinda/kick-js/pull/889) [`a0dc689`](https://github.com/forinda/kick-js/commit/a0dc6896238490a97198ff09407605ade14336cf) Thanks [@forinda](https://github.com/forinda)! - `app.configOrigins()` reports where each variable the app reads gets its value: `env`, `file` (a `_FILE` secret), `default`, `provided` or `unset`. It covers the env schema and every bound settings section, and returns names only, never values. `originsOf(vars, env)` is the same check for any variable list. DevTools adds it to `/_debug/config` as `origins`.

- [#871](https://github.com/forinda/kick-js/pull/871) [`45c13e3`](https://github.com/forinda/kick-js/commit/45c13e340f2667cd6ee4d91315fb73fa9bc6c7b4) Thanks [@forinda](https://github.com/forinda)! - `csrf()` and `csrfGuard()` check where a state-changing request came from before the token. `Sec-Fetch-Site: same-origin` passes. Otherwise `Origin` (or `Referer`) must match the request's `Host` or a new `trustedOrigins` entry, and a browser request that says it is cross-site without an origin is refused (403 `CSRF origin not allowed`). Requests without these headers (servers, curl) still rely on the token.
  
  A frontend on another origin (for example `app.example.com` calling `api.example.com`) must now be listed in `trustedOrigins`. `checkOrigin: false` turns the check off.

- [#886](https://github.com/forinda/kick-js/pull/886) [`ef61a1c`](https://github.com/forinda/kick-js/commit/ef61a1cfd8c7680a8b658b30dcc2e3b02af3aaa1) Thanks [@forinda](https://github.com/forinda)! - `kick env example` writes `.env.example` from the env schema and every declared settings section. Required variables are written bare; optional ones are commented, with their default and description. `--check` exits 1 when the file is missing or stale, for CI. The command loads the app through its Vite config with `bootstrap()` captured and the env loaders in describe mode, so it needs no environment. In kickjs, `app.describeConfig()` lists the same variables without reading or validating the environment, and settings sections gain `describe()`.

- [#884](https://github.com/forinda/kick-js/pull/884) [`a9c1b92`](https://github.com/forinda/kick-js/commit/a9c1b92b1f568253c6a8bea577d97b92e8adc9a4) Thanks [@forinda](https://github.com/forinda)! - `<KEY>_FILE` secrets. For any key the env schema declares, setting `<KEY>_FILE=/run/secrets/…` reads that key's value from the file, following the Docker and Kubernetes convention, with one trailing newline dropped. The value reaches the parsed env (`getEnv`, `ConfigService`, `@Value`) but is not copied into `process.env`, which child processes inherit. Setting both `KEY` and `KEY_FILE`, or pointing at a file that can't be read, fails startup without printing the file's contents.

- [#878](https://github.com/forinda/kick-js/pull/878) [`799d3b0`](https://github.com/forinda/kick-js/commit/799d3b094a65adb360f56b036507d0d8d68c1246) Thanks [@forinda](https://github.com/forinda)! - Startup failures come with advice. When an adapter's `beforeMount` or `beforeStart` throws, the app logs what went wrong and what to change, naming the failing hook, before the error itself. Built-in advice covers refused connections, unknown hosts, timeouts and rejected credentials, including through `cause` chains and `AggregateError`s. Adapters can explain their own failures first with `analyzeFailure(err)`. The original error is still thrown unchanged.

- [#883](https://github.com/forinda/kick-js/pull/883) [`ad5e903`](https://github.com/forinda/kick-js/commit/ad5e90377928eb0701e7e69c1e64e9095949eccf) Thanks [@forinda](https://github.com/forinda)! - `metricsAdapter()` serves Prometheus metrics at `/metrics`. It exports a request-duration histogram by method, route pattern and status, with unmatched requests grouped under `route="unmatched"` so random URLs can't add series. It also reports resident memory, heap, event-loop lag and uptime. An optional bearer `token` protects the endpoint.

- [#892](https://github.com/forinda/kick-js/pull/892) [`82d951a`](https://github.com/forinda/kick-js/commit/82d951af6fc3772507454c914d19bb8f3b5944ef) Thanks [@forinda](https://github.com/forinda)! - Adds `hashPassword` and `verifyPassword`, plus `createSigner` for signed tokens. All three are Node only.
  
  - **Password hashes:** scrypt with a self-describing `scrypt$N$r$p$salt$hash` format. The default cost is OWASP's 2^14/8/5 setting.
  - **`verifyPassword` results:** it returns `{ ok, needsRehash }`, so stored hashes move to a new cost as users log in. Passing `undefined` for a missing user still spends the full hashing time, so response times don't reveal which accounts exist. A foreign or hostile hash fails rather than throws, and memory is capped at 256 MiB per hash.
  - **Signed tokens:** `createSigner({ secret, salt })` makes URL-safe tokens with an issue time. They're for reset and confirmation links.
    - `verify(token, { maxAge })` returns `{ ok, value, issuedAt }` or `{ ok: false, reason: 'invalid' | 'expired' }`.
    - A secret list rotates keys.
    - The salt separates purposes.

- [#870](https://github.com/forinda/kick-js/pull/870) [`d916e6e`](https://github.com/forinda/kick-js/commit/d916e6e5b4e990f0917d0521e4f083349ff10900) Thanks [@forinda](https://github.com/forinda)! - Production behaviour behind load balancers and on Kubernetes:
  
  - `/health/live` stays `200` (`status: 'draining'`) during shutdown. Only `/health/ready` answers `503`. A failing liveness probe gets the container restarted, which cut graceful shutdowns short.
  - Readiness checks get a timeout each (`health: { checkTimeout }`, default 2s). A hung or throwing `onHealthCheck()` counts as down (`reason: 'timeout' | 'error'`) instead of hanging the probe. Probes within a second share one run, and slow checks are logged.
  - New `preStopDelay`: after shutdown begins, keep serving for that long with readiness already `503`, so balancers stop routing before connections are refused.
  - The production server sets `keepAliveTimeout` 65s, `headersTimeout` 66s and `requestTimeout` 300s by default (configurable under `server`). Node's 5s keep-alive is shorter than common load balancer idle timeouts, which causes intermittent 502s.

- [#887](https://github.com/forinda/kick-js/pull/887) [`a3b6dc5`](https://github.com/forinda/kick-js/commit/a3b6dc571d53d66b855266d41484b31c84c02475) Thanks [@forinda](https://github.com/forinda)! - DevTools now shows context contributors applied as decorators (`@LoadTenant` on a class or method). They used to be invisible because they live in controller metadata and only reach the per-route pipelines.
  
  - Each route records its contributor chain in execution order (`RouteMeta.contributors`): `beforeValidation` ones first, each with its source, label, `dependsOn` and the lower-precedence registrations it overrides.
  - `app.getRoutes()` lists mounted routes with their chains.
  - `app.getContributors()` now includes `class` and `method` sources, once per decorator site.
  - In DevTools, `/_debug/routes` carries each route's chain, and the topology keeps contributors of the same key from different sources apart. The Routes tab shows a `ctx N` count per route, and the route panel has a "Context contributors" section listing the full chain however long it is.

- [#872](https://github.com/forinda/kick-js/pull/872) [`ef47ef7`](https://github.com/forinda/kick-js/commit/ef47ef798024394a6cfecb7a1143f0f5693b0f32) Thanks [@forinda](https://github.com/forinda)! - `session({ secret })` accepts a list, so you can rotate the secret without logging everyone out. The first secret signs (or, with `store: 'cookie'`, encrypts) new cookies. Every listed secret is accepted, and a cookie made with an older one is re-issued with the first on the next response.

- [#888](https://github.com/forinda/kick-js/pull/888) [`fa453e4`](https://github.com/forinda/kick-js/commit/fa453e45d7623560b5e99a8e474778bd581a217e) Thanks [@forinda](https://github.com/forinda)! - Settings sections gain `provide(value)` and `parse(value)`. `bootstrap({ settings: [DbSettings.provide({ url })] })` declares a section with a supplied value instead of reading env — validated the same way, and it wins over the same section declared by a module or adapter. Useful for values known only at run time, like a test container's URL.

- [#885](https://github.com/forinda/kick-js/pull/885) [`56b77c4`](https://github.com/forinda/kick-js/commit/56b77c4c531a2232a6ae805dd07ce4746e4ebb30) Thanks [@forinda](https://github.com/forinda)! - `defineSettings(prefix, schema)` defines typed configuration sections, Spring's `@ConfigurationProperties`, for Zod, Valibot or Yup. Each key path reads one env variable under the prefix (`pool.max` → `DB_POOL_MAX`), lists are comma-separated, and `<NAME>_FILE` secrets work. A section is declared where it's needed: `bootstrap({ settings })`, or `settings()` on a module, adapter or plugin. Declared sections are validated at startup, but only when the declaring unit is mounted, and an invalid or missing value fails startup and names the variables to fix. Each section is injectable by its token (`@Inject(DbSettings)`). `.scoped(name)` gives a second instance under a prefixed name (`ANALYTICS_DB_*`). Outside DI, `get()` returns the validated value and `load(env?)` parses afresh. On the web entry, sections read the `env` passed to `createWebApp`.

- [#875](https://github.com/forinda/kick-js/pull/875) [`d8fa75e`](https://github.com/forinda/kick-js/commit/d8fa75e6dad5e2f54569fd25488145ac7e3b3788) Thanks [@forinda](https://github.com/forinda)! - Startup checks. Once the app is assembled, and before it serves a request, it runs checks that report findings with stable IDs. Warnings are logged, and errors fail startup with every error and its fix listed. Two built-in checks run in production: `KICK-SEC-W001` (no `security.allowedHosts`) and `KICK-SEC-W002` (`trustProxy: true`). Add your own with `defineCheck` and `bootstrap({ checks })`, and skip a finding you've accepted with `silenceChecks: ['ID']`.

- [#874](https://github.com/forinda/kick-js/pull/874) [`8d809b5`](https://github.com/forinda/kick-js/commit/8d809b503db27a927d1fdf3c4a8a81f3701a0667) Thanks [@forinda](https://github.com/forinda)! - Startup timeline. `app.getStartupTimeline()` returns `{ totalMs, steps }` for the last startup: one step for each phase (middleware, modules, routes, error handlers, listen, ready) and one for each adapter hook (`'<Adapter>.beforeStart'` and so on). When startup takes longer than a second, the app logs its three slowest steps. DevTools serves the timeline at `/_debug/startup`.

- [#895](https://github.com/forinda/kick-js/pull/895) [`61771ba`](https://github.com/forinda/kick-js/commit/61771bab80bbbacec18287e75da6a83415ea32fd) Thanks [@forinda](https://github.com/forinda)! - `@forinda/kickjs-storage/tus` adds `TusAdapter`: a tus 1.0.0 endpoint (creation, creation-with-upload, termination, expiration) for resumable uploads through your own server, with tus-js-client, Uppy and other tus clients. Unfinished uploads are written to a local directory as they arrive, and completed files move into any `Storage`. `onCreate`, `authorize` and `onComplete` hooks check who uploads what and record the result. It works on Express, Fastify and h3.
  
  `@forinda/kickjs` exports `RAW_BODY` (`Symbol.for('kick/http/raw-body')`). Middleware that reads the request stream itself sets it in an adapter's `beforeGlobal` phase, so the Express 415 for unparsed body types leaves that request alone.

- [#882](https://github.com/forinda/kick-js/pull/882) [`098d6ef`](https://github.com/forinda/kick-js/commit/098d6ef5065daac618513ca52fb15f1f3607af01) Thanks [@forinda](https://github.com/forinda)! - `ctx.urlFor(name, params?, query?)` and `app.urlFor(...)` build a route's full path (API prefix and version included) from its name, `'Controller.method'`. They fill and encode the `:params` and append an optional query string. An unknown name or a missing param throws. Outside a request, inject the builder with `@Inject(ROUTE_URLS) urls: UrlBuilder`. It works on `createWebApp` too. `kick typegen` now emits `KickRoutes.Named`, so names and params are type-checked.

- [#869](https://github.com/forinda/kick-js/pull/869) [`a682865`](https://github.com/forinda/kick-js/commit/a682865381b66a7ce6e6f67a4a73984fb09ad0c3) Thanks [@forinda](https://github.com/forinda)! - `bootstrap({ validationError })` and `createWebApp({ validationError })` decide what a failed route validation throws. The hook receives `{ source, issues, req }` and returns (or throws) the error, for example a `ProblemException` with your own status and fields. Return `undefined` to keep the default 422 for that failure. Each app's routes use that app's hook; a standalone `validate(schema, { validationError })` takes it too. `defaultValidationError` and the `ValidationFailure` / `ValidationErrorFactory` types are exported.

### Patch Changes

- [#901](https://github.com/forinda/kick-js/pull/901) [`390f51c`](https://github.com/forinda/kick-js/commit/390f51c2087f975dd5e73e6f69b2fd217e573d0f) Thanks [@forinda](https://github.com/forinda)! - Bound long-lived state that client input could grow without limit:
  
  - **kickjs**
    - The in-memory `rateLimit()` and `rateLimitGuard()` stores cap at 100,000 keys. Expired windows drop from the front without a full scan. At the cap, only counters still at one hit are evicted (never when `max` is 1), so a flood can't reset a real counter. A new key is refused (429) only when every counter has two hits or more.
    - The in-memory session store caps at 10,000 sessions. Empty ones (what a cookieless flood creates) are evicted first, then the least recently written.
    - Metrics label unknown HTTP methods `OTHER`.
  - **kickjs-db**
    - Computed-field (`$extends({ result })`) bookkeeping no longer keeps an entry for every failed query.
    - The `'schema'` tenancy strategy no longer caches a plugin per schema name.
    - `maxOpenTenants` defaults to 100 instead of unlimited.
  - **kickjs-ws:** `join()` is ignored for a socket that already closed (with ws and Socket.IO), and a socket can be in at most 1,000 rooms, on both. Socket.IO's own id room doesn't count.
  - **kickjs-mcp:** each initialization holds one slot toward `maxSessions` (while in progress, then as the session) and the session counts as busy until its first response is sent, so the idle timer can't close it mid-response. The timer starts once that response is sent or fails, so a failed one no longer holds its slot forever.
  - **kickjs-devtools:** route latency keys use `OTHER` for unknown methods.
  - **kickjs-ai:** `AnthropicProvider` remembers at most 100 warned-about model names, then prints one overflow notice and stays quiet.

- [#880](https://github.com/forinda/kick-js/pull/880) [`055dd74`](https://github.com/forinda/kick-js/commit/055dd74209b3ce9407541cac1ed749a39b0a3d8f) Thanks [@forinda](https://github.com/forinda)! - Responses work with the `compression` middleware on every runtime. `ctx.sse()` sends `Cache-Control: no-cache, no-transform`, so compression middleware and proxies no longer hold events back in a gzip buffer. Buffered responses on h3 and the web entry now carry `Content-Length`, as on Express and Fastify, so size-based decisions (compression's 1 KB threshold) apply and small replies skip chunked encoding.

- [#864](https://github.com/forinda/kick-js/pull/864) [`a491988`](https://github.com/forinda/kick-js/commit/a491988980c78ef35481f6b7e67939f10ebeb32a) Thanks [@forinda](https://github.com/forinda)! - Runtime alignment fixes:
  
  - `csrf()` compares the header token to the cookie in constant time.
  - On h3 and the web entry, route params are percent-decoded like on Express and Fastify (`/users/a%20b` gives `'a b'`); a malformed escape answers 400.
  - On Fastify, `trustProxy` keeps Express semantics: a function is honoured (it was dropped), and a hop count trusts that many proxies (Fastify read it as "trust none").
  - On Fastify, a handler that neither writes a response nor returns a value answers 404, as on h3, instead of an empty 200.

- [#865](https://github.com/forinda/kick-js/pull/865) [`ecc320b`](https://github.com/forinda/kick-js/commit/ecc320baf0d89505362e597ca0f13e3a933b2b60) Thanks [@forinda](https://github.com/forinda)! - One error and not-found shape on every engine:
  
  - `createWebApp` (`@forinda/kickjs/web`) answers errors through the same handler as `bootstrap()`: RFC 9457 problem details, the error's own headers, and `requestId` on a 500. Unmatched paths get the problem-details 404, and a known path with the wrong method gets 405 with `Allow`.
  - The h3 runtime falls back to the built-in error and not-found handlers when a configured one fails or doesn't answer, instead of a differently-shaped `{ error }` body.
  - Every engine sends `X-Request-Id`. An id already assigned to the request wins over the inbound header on Fastify, as on Express and h3.
  - Fastify's instance is closed on shutdown, so its `onClose` hooks run.
  - The error handler reads `NODE_ENV` per error and no longer touches `process` where it doesn't exist.

- [#867](https://github.com/forinda/kick-js/pull/867) [`fcc4987`](https://github.com/forinda/kick-js/commit/fcc498717e6f898bd44aee7bc77d4840f10e4f90) Thanks [@forinda](https://github.com/forinda)! - Request bodies and cookies behave the same on every engine:
  
  - `jsonLimit` (default `'1mb'`) now applies on Fastify, h3 and the web entry, not only Express. A larger body answers 413. h3 and the web entry used to read bodies with no limit. `createWebApp` takes `jsonLimit` too.
  - Form bodies (`application/x-www-form-urlencoded`) turn a repeated field into an array on Fastify, h3 and the web entry, as on Express and as query strings already do.
  - Setting two cookies on one response keeps both on Fastify and h3. One was dropped there, so for example `session()` and `csrf()` together could lose a cookie. `ctx.res.setHeader()` replaces a header on Fastify as it does elsewhere.

- [#868](https://github.com/forinda/kick-js/pull/868) [`a181423`](https://github.com/forinda/kick-js/commit/a181423e4ed56317926059924bab8d9cba1557b7) Thanks [@forinda](https://github.com/forinda)! - Less work per request:
  
  - `validate()` detects each schema's type once, on the first request, instead of on every request.
  - `Application.handle()`, which the serverless handler and `app.fetch()` call per request, builds the engine's node handler once per engine app.
  - Fastify routes synchronously once ready, with no promise hop per request.
  - `helmet()` and `cors()` build their header values when created.
  - The matched route (`ctx.route`) is one shared, frozen object per route.
  - Contributors list their dependency specs once.

- [#863](https://github.com/forinda/kick-js/pull/863) [`807984e`](https://github.com/forinda/kick-js/commit/807984e2f9f56488ea0bfb81f13ca294ad42db05) Thanks [@forinda](https://github.com/forinda)! - `csrf()` and `session()` no longer throw on runtimes without `process` when choosing the cookie's `secure` default. Every production check in the framework now reads `NODE_ENV` the same way.

## 10.1.0

### Minor Changes

- [#861](https://github.com/forinda/kick-js/pull/861) [`f2d07ff`](https://github.com/forinda/kick-js/commit/f2d07ffc2ec19f1913bf66a52b65a7a21a83837c) Thanks [@forinda](https://github.com/forinda)! - - `createHandler(() => import('./index'))` serves the app your entry's `bootstrap()` call describes, so a Netlify or Vercel function and the long-running server share one set of options. While the entry loads, `bootstrap()` builds the app without listening, forking or registering signal handlers. `createHandler(options)` works as before.
  - `session({ secret, store: 'cookie' })` keeps the session in an encrypted cookie (AES-256-GCM, with the key derived from `secret`), so any number of instances read it with nothing shared between them: several containers, or serverless functions. A cookie that was altered or has expired starts a fresh session. A warning is logged when the data outgrows a cookie.

## 10.0.0

### Major Changes

- [#858](https://github.com/forinda/kick-js/pull/858) [`8e9cf3b`](https://github.com/forinda/kick-js/commit/8e9cf3bb8d98c457fdb36ae5c6b1d01ae6c70b77) Thanks [@forinda](https://github.com/forinda)! - **Breaking:** the h3 runtime runs on h3 v2 only. h3 v1 support is removed.
  
  - `h3Runtime()` from `@forinda/kickjs/h3` needs h3 v2, and fails at boot with the upgrade command when v1 is installed. Upgrade with `pnpm add h3@^2`; apps that only use KickJS APIs need no code change. Code that reaches into the engine (`getRuntimeApp()`, `ctx.req` as an `H3Event`) follows h3's migration guide.
  - `h3Runtime({ h3 })` takes a pre-imported h3 module, for linked checkouts and bundlers.
  - `H3RuntimeTypes` describes the h3 v2 runtime: `getRuntimeApp()` is the `H3` app.
  - `h3WebRuntime()` (`@forinda/kickjs/h3-web`) is now a deprecated alias of `h3Runtime()`.
  
  Also fixed on the h3 runtime and the `@forinda/kickjs/web` entry:
  
  - Observers and the request logger see the matched route (`onResponse` `route`).
  - A route uses the request id that `requestId()` middleware assigned, so the `X-Request-Id` header, `ctx.requestId` and `onError` / `onResponse` agree.
  - `trustProxy` now sets `req.ip` from `X-Forwarded-For`, so rate limits bucket per client behind a proxy. `true`, a hop count and a function follow Express's rules. An address or subnet list is not supported on h3: it logs a warning and keeps the socket address.
  - A connect middleware mounted at a list of paths or a regular expression now matches them. Before, the path was turned into a string and never matched.

### Minor Changes

- [#852](https://github.com/forinda/kick-js/pull/852) [`e977e0a`](https://github.com/forinda/kick-js/commit/e977e0ad98215348831a14d4a22624372529e5b0) Thanks [@forinda](https://github.com/forinda)! - - A handler may return a value carrying `[RESPOND](ctx)` (exported `RESPOND`, `isRespondable`, `Respondable`); it writes its own response, and an async one is awaited so its errors reach the error handler.
  - `ctx.send(body, { type, status })` sends a string or bytes with its content type on every engine — XML, CSV, plain text.
  - `notFoundFallthrough: false` makes Fastify and h3 answer requests no route matched (`onNotFound`, or the built-in 404 / 405) when the app runs inside another handler, such as `kick dev`, instead of handing them back. The default keeps the hand-back.
  - A custom `onNotFound` that calls `next()` now reaches the built-in 404 / 405 handler.

### Patch Changes

- [#856](https://github.com/forinda/kick-js/pull/856) [`c2a7187`](https://github.com/forinda/kick-js/commit/c2a718701096ed98dfec06a9510cc42cea2e40fa) Thanks [@forinda](https://github.com/forinda)! - h3 v2 runtime (`h3WebRuntime`, `@forinda/kickjs/web`) catches up with the other engines:
  
  - Uploaded files are `Buffer`s on Node, Bun and Deno, so `ctx.file.buffer.toString()` is the content.
  - An async `onError` / `onNotFound` is awaited; one that rejects answers 500.
  - What connect middleware sets on the request (`session`, `user`, an adapter's data) reaches route handlers and the error / not-found handlers, on the node and fetch paths.
  - A middleware or static directory mounted at a path sees `req.url` relative to it, as on Express — static files under a prefix (`/assets/...`) are found.
  - Behind a node host (`kick dev`, `app.handle(req, res, next)`) unmatched requests are handed back unless `notFoundFallthrough: false`, like the v1 and Fastify runtimes.
  - `server: { tls, http2: true }` works.
  - No more `MaxListenersExceededWarning` from h3's per-middleware listeners.

- [#856](https://github.com/forinda/kick-js/pull/856) [`cecce5a`](https://github.com/forinda/kick-js/commit/cecce5a9e47c0348aa02940e2dbf93d2079b75eb) Thanks [@forinda](https://github.com/forinda)! - `rateLimit({ exemptWhen })` mounted at a path (`{ path: '/api', handler: rateLimit(...) }`) now finds the route by its full URL, so flagged routes under the mount are exempt on every engine. Before, it looked the route up by the mount-relative path, matched nothing, and limited them.

- [#852](https://github.com/forinda/kick-js/pull/852) [`e977e0a`](https://github.com/forinda/kick-js/commit/e977e0ad98215348831a14d4a22624372529e5b0) Thanks [@forinda](https://github.com/forinda)! - Fastify: `ctx.redirect()` sends its `Location` header. h3: an `onError` or `onNotFound` that answers asynchronously is waited for, instead of h3 sending its own error response first. Fastify and h3: an async `onError` / `onNotFound` that rejects answers 500 instead of leaving the request open. A returned value's `[RESPOND]` result is awaited when it is any thenable, not only this realm's `Promise`.

## 9.2.0

### Minor Changes

- [#846](https://github.com/forinda/kick-js/pull/846) [`51c0476`](https://github.com/forinda/kick-js/commit/51c0476dc641b4d3a4af1643043422889dd0daeb) Thanks [@forinda](https://github.com/forinda)! - **kickjs:** `ctx.json` / `ctx.created` / a returned value send a bigint as its decimal string instead of failing with `TypeError: Do not know how to serialize a BigInt`, on Express, Fastify, h3 and the web entry. Bodies without one serialize as before.
  
  **kickjs-db:** a condition helper (`eq`, `ne`, `gt`…, `like`, `isNull`, `inArray`, `between`…) needs a column or an expression on at least one side. `eq('id', id)` compared the text `'id'` and never matched; it now fails to compile, and throws when the types are bypassed. The row argument of `db.query`'s `where` / `orderBy` is now typed as column references (`u.id` is `Expression<number>`), matching what it is at runtime; code that annotated it with the row type should use `TableRefs<DB, 'table'>` or drop the annotation.

## 9.1.0

### Minor Changes

- [#832](https://github.com/forinda/kick-js/pull/832) [`71649dd`](https://github.com/forinda/kick-js/commit/71649dd938fbee33fa8568d58f41d5685e62adb1) Thanks [@forinda](https://github.com/forinda)! - The logger gains JSON output and fields, with the default output unchanged.
  
  - **`LOG_FORMAT=json`** makes the default provider write one JSON object per line, using pino's field names (`level` 10–60, `time` in epoch ms, `msg`), so `pino-pretty` and log shippers read it as is. Trailing plain objects become fields, an `Error` becomes `err` with its stack, own properties and `cause` chain, and `%s` / `%d` placeholders are filled like `console.log` fills them.
  - **`logger.child({ ... })`** returns a logger carrying those fields on every line, keeping its name and parent fields. `child('Name')` works as before.
  - **`requestLogger()`** writes the same line, with `method`, `path`, `status`, `ms` and `requestId` as fields.
  - **`LoggerProvider.child()`** receives the fields alongside `component`; a provider that reads only `component` keeps working.
  - **Nothing changes by default:** without `LOG_FORMAT=json` the text lines are the same as before, written through the same `console` methods.
  - **Logged data can't rewrite a line:** `level`, `time`, `component`, `msg` and `err` come from the logger, so a logged object — often a request body — can't change a line's severity or source, or pose as the error.
  - **Docs:** the pino and winston recipes in the logging guide lost errors, fields or placeholders; both now hand their library a finished message and an object of fields. A new "Where logs go" section covers files, an errors-only file, streams, rotation and log services with pino targets and winston transports.

## 9.0.3

### Patch Changes

- [#817](https://github.com/forinda/kick-js/pull/817) [`5b96753`](https://github.com/forinda/kick-js/commit/5b96753fc3bde4197e7526b36b2c65445ba62479) Thanks [@forinda](https://github.com/forinda)! - Depend on `@forinda/kickjs-schema` by a caret range (`^0.2.x`) instead of an exact version, so these packages share one copy of it rather than installing several when their releases pin different patch versions.

## 9.0.2

### Patch Changes

- Updated dependencies [[`0c3aec0`](https://github.com/forinda/kick-js/commit/0c3aec0eab81e8c58605e4c2f3a044b56f70d5cb)]:
  - @forinda/kickjs-schema@0.2.2

## 9.0.1

### Patch Changes

- Updated dependencies [[`c7c67b5`](https://github.com/forinda/kick-js/commit/c7c67b561cb92259a40f78e56c7135cc02dbcef2)]:
  - @forinda/kickjs-schema@0.2.1

## 9.0.0

### Major Changes

- [#787](https://github.com/forinda/kick-js/pull/787) [`f025e39`](https://github.com/forinda/kick-js/commit/f025e3965a75fc3f4acf1617863d5876e2e27c68) Thanks [@forinda](https://github.com/forinda)! - `getEnv(key, fallback)`: the second argument is now a fallback value, returned when the key is unset (`undefined` or `null`), e.g. `getEnv('S3_REGION', 'eu-west-1')`. The env schema is registered once with `loadEnv(envSchema)` and is the one source of truth.
  
  `ConfigService.get(key, fallback)` (and `createConfigService`'s `get`) take the same fallback.
  
  The `getEnv(key, schema)` overload is removed from the types. At runtime a schema passed the old way still works, with a one-time deprecation warning. Migrate to `loadEnv(envSchema)` once, then plain `getEnv(key)`.

- [#782](https://github.com/forinda/kick-js/pull/782) [`1221039`](https://github.com/forinda/kick-js/commit/1221039a3b8d6532c214bbb30d3d7c5ef7a052fa) Thanks [@forinda](https://github.com/forinda)! - `defineAugmentation` is removed, with the `kick/augmentations` typegen plugin and its `.kickjs/types/kick__augmentations.d.ts` catalogue. It was deprecated since 7.2 and did nothing at runtime or at the type level — the `declare module '@forinda/kickjs' { … }` block was always what typed an augmentation. Delete the calls; keep the `declare module` blocks. `kick typegen` sweeps the old `kick__augmentations.d.ts` from existing projects.

### Minor Changes

- [#769](https://github.com/forinda/kick-js/pull/769) [`8b57411`](https://github.com/forinda/kick-js/commit/8b57411b3b53be6d770a31701b4aa025660e06e2) Thanks [@forinda](https://github.com/forinda)! - Background jobs with any runner. `@Job(queue)` / `@Process(name)` now live in `@forinda/kickjs` and only record which method handles which job, the same way `@Cron` records a schedule. Any job tool runs them with two calls:
  
  - **`listJobQueues(container)` / `listJobHandlers(container)`** — what to subscribe to.
  - **`runJob(container, queue, job, extra?)`** — picks the `@Process` method for `job.name` (or the queue's catch-all) and calls it with the runner's own job object. A failure is reported to the error observers with `source: 'job'` and rethrown, so the runner's retries still apply. A job nothing handles throws `NoJobHandlerError` instead of being acknowledged.
  
  **Enqueue without naming the tool:** inject `JOB_DISPATCHER` and call `dispatch(queue, name, data, options)`. The active adapter provides it.
  
  **Cloudflare Queues:** `createFetchHandler()` returns `queue()` beside `fetch` and `scheduled`. Each message runs through `runJob` and is acked on success or retried on failure.

- [#792](https://github.com/forinda/kick-js/pull/792) [`fa0f2ac`](https://github.com/forinda/kick-js/commit/fa0f2ac9b6392a05d889a30790892ee9ef4b8851) Thanks [@forinda](https://github.com/forinda)! - Job context: `registerJobContext({ key, capture, restore })` carries a value from where a job is dispatched to its handler — a tenant, a trace id, the acting user.
  
  - `stampJobContext(data)` adds the captured values to a job's plain-object data, under `__kickContext`. A `JobDispatcher` implementation calls it before enqueueing.
  - `runJob` takes the context off the data, so the handler never sees the field, and runs the handler inside each carrier's `restore`.
  - Exported from the root and from `@forinda/kickjs/web`.

- [#782](https://github.com/forinda/kick-js/pull/782) [`b0f2983`](https://github.com/forinda/kick-js/commit/b0f29832ac2826a7bb8dee8381a6657b15f6db07) Thanks [@forinda](https://github.com/forinda)! - `ctx.session` is typed `Session` instead of `any`. Declare your session keys once by augmenting `SessionData` and every read is typed:
  
  ```ts
  declare module '@forinda/kickjs' {
    interface SessionData {
      userId?: string
    }
  }
  ctx.session.data.userId // string | undefined
  ```
  
  Undeclared keys read as `unknown`. Code that relied on `any` — `ctx.session.userId` (the data lives under `.data`), or passing `ctx.session.data.x` where a `string` is expected — now needs the declaration above or a cast. The generated agent docs' guard example read `ctx.session?.user`, which never existed; it now reads a typed `ctx.session?.data.role`.

- [#787](https://github.com/forinda/kick-js/pull/787) [`35db416`](https://github.com/forinda/kick-js/commit/35db416b876205da886747ddd15c343013cadcd6) Thanks [@forinda](https://github.com/forinda)! - `withEnv(overrides, fn)` runs `fn` with some parsed env values laid over the real ones. `getEnv`, `ConfigService` and `@Value()` see the overrides, and the real values come back afterwards. Nested calls layer, and a reload or re-parse inside `fn` keeps the overrides. No `.env` file is read. It's meant for tests.

### Patch Changes

- [#777](https://github.com/forinda/kick-js/pull/777) [`18147bd`](https://github.com/forinda/kick-js/commit/18147bde10e3aa4a56cbb1d8d616b49ef8473e54) Thanks [@forinda](https://github.com/forinda)! - An adapter's `beforeMount` or `beforeStart` that throws now stops the app from booting, instead of being logged while the server started anyway. The adapter hadn't finished wiring itself, so the app served half-built — `kickDbAdapter({ migrationsOnBoot: 'fail-if-pending' })` logged "pending migrations" and then served requests against the unmigrated database. `afterStart` runs once the server is listening, so its failure is still logged and the server keeps running.

- [#777](https://github.com/forinda/kick-js/pull/777) [`6b419cd`](https://github.com/forinda/kick-js/commit/6b419cd7efcd4056d827170617abb07f694572b0) Thanks [@forinda](https://github.com/forinda)! - A process that ends after an uncaught exception or unhandled rejection now exits with code 1. KickJS's own listeners for both replace Node's handling, which exits with 1, so a boot that threw — `await bootstrap()` rejecting because an adapter refused to start — ended the process with 0, and a deploy read the crash as success. A running server still logs the error and keeps serving, as before.

- [#777](https://github.com/forinda/kick-js/pull/777) [`f42227b`](https://github.com/forinda/kick-js/commit/f42227be03c783c41efdd4ac0d60baf644f8d80c) Thanks [@forinda](https://github.com/forinda)! - `ctx.download(buffer, filename)` writes the file name per RFC 6266: an ASCII fallback plus `filename*=UTF-8''…`. The name went into `Content-Disposition` raw, so a name taken from an upload could break the header — a `"` cut it short, a line break made Node throw — and non-Latin names were mangled.

- [#792](https://github.com/forinda/kick-js/pull/792) [`a506117`](https://github.com/forinda/kick-js/commit/a5061172ed4a28e685ac77876fee050fd2ee8c4b) Thanks [@forinda](https://github.com/forinda)! - `stampJobContext(data)` always removes a `__kickContext` already in `data`. Only the dispatcher's own context travels, so a job enqueued from a request body can't choose its tenant.
  
  `runJob` drops a `__kickContext` that isn't a plain object (a string, array, number or `null`) instead of reading entries from it.

- [#788](https://github.com/forinda/kick-js/pull/788) [`267cbb3`](https://github.com/forinda/kick-js/commit/267cbb34ef6f04d743c9ba2c4eac19532896639b) Thanks [@forinda](https://github.com/forinda)! - `Application.fetch()` (and `AdapterContext.fetch`) on Express, Fastify and h3 v1 now delivers the Request's host as `Host`. They forward through an in-process loopback server, and the route saw `Host: 127.0.0.1:<port>` with the real host only in `X-Forwarded-Host`, so tenant-by-host lookups failed for MCP tool calls, AI tool calls and every other in-process call. The host crosses the hop in an internal header that carries a per-instance secret, so a client can't choose it.

- [#782](https://github.com/forinda/kick-js/pull/782) [`41e112e`](https://github.com/forinda/kick-js/commit/41e112e4a98f46c41defa50de137da19b5ea392a) Thanks [@forinda](https://github.com/forinda)! - `ctx.session.destroy()` works on Fastify and h3. It cleared the cookie with Express's `res.clearCookie`, which those runtimes' responses don't have, so the request failed with a 500; it now expires the cookie the same runtime-neutral way the middleware sets it.

- [#779](https://github.com/forinda/kick-js/pull/779) [`2722fe9`](https://github.com/forinda/kick-js/commit/2722fe91815f374af76aaaaef5804fdd1ad7f071) Thanks [@forinda](https://github.com/forinda)! - An error that isn't an `HttpException` but declares a 4xx status (`err.status` / `err.statusCode`) — kick/db's `UniqueViolationError` (409), an auth check that throws with `status: 401` — is answered like an `HttpException`: RFC 9457 `application/problem+json` with its message as `detail`, logged as a warning. It used to be logged at ERROR with a stack and answered with a bare `{ message, requestId }`. A declared 5xx other than 500 keeps its status but now gets the guarded 500 body; its raw message used to be sent to the client.

- [#787](https://github.com/forinda/kick-js/pull/787) [`d8a120f`](https://github.com/forinda/kick-js/commit/d8a120f349078c54408677efd81fac05db5de63e) Thanks [@forinda](https://github.com/forinda)! - `@Middleware(upload.single(...))`, `upload.array()` and `upload.none()` work as route middleware. The upload handlers were Express `(req, res, next)` functions, but route middleware is called `(ctx, next)`, so Multer received the context as its request and every upload failed with `req.on is not a function`. They now accept both conventions. An oversized file answers 413 and a refused type 415, as with `@FileUpload`.

## 8.7.0

### Minor Changes

- [#758](https://github.com/forinda/kick-js/pull/758) [`9139a7b`](https://github.com/forinda/kick-js/commit/9139a7b242a637aa07a4900813adbfbbe5d252cb) Thanks [@forinda](https://github.com/forinda)! - `@Cron` jobs can run on the Node server, on Vercel and on Cloudflare Workers.
  
  - **Options:** `name` (stable job name), `overlap` (default off: a tick that finds the job still running is skipped), `enabled` (a boolean, or a function checked on each tick) and `meta` (free-form data).
  - **Run context:** the handler receives a `CronRun` with `name`, `expression`, `meta`, `firedAt` and `trigger`.
  - **Errors:** a failed job is reported to the error observers with `source: 'cron'`.
  - **Node:** `KickCronAdapter()` schedules jobs using the optional peer `croner`. It's opt-in, so apps that run `@Cron` jobs with their own adapter don't run them twice. In cluster mode only one worker schedules.
  - **Serverless:** with `CRON_SECRET` set, `createHandler()` apps answer `GET /_kick/cron/:scheduleId` (bearer-guarded) by running the jobs on that schedule. The web entry's `createFetchHandler()` returns `scheduled()` for Workers cron triggers.
  - **New exports:** `KickCronAdapter`, `CRON_WORKER_ENV`, `listCronJobs`, `runCronJob`, `runCronJobs`, `cronScheduleId`, `isCronJobEnabled`, and the `CronRun` / `CronJob` / `CronOptions` types.

- [#757](https://github.com/forinda/kick-js/pull/757) [`3ac7432`](https://github.com/forinda/kick-js/commit/3ac74329d235b585504ec020afaf7186c9449c59) Thanks [@forinda](https://github.com/forinda)! - Observe every error and response from one place: `onError` / `onResponse` hooks, `reportError()`, and `diagnostics_channel` tracing.
  
  - **Hooks:** adapters and plugins can declare `onError(error, info)` and `onResponse(info)`. They are observe-only, and a hook that throws is logged and skipped.
  - **Where `onError` fires:**
    - request errors of any status, on Express, Fastify and h3, before the error handler (including a custom `bootstrap({ onError })`);
    - uncaught exceptions and unhandled rejections;
    - failed `waitUntil()` work;
    - anything passed to the new exported `reportError()`.
  
    `info` carries the `source`, the matched route pattern, the status and the request id.
  
  - **`onResponse`:** gets method, path, the full route pattern (`/api/v1/users/:id`), status and duration. Responses are only timed while something listens.
  - **`diagnostics_channel`:**
    - `kickjs:handler` is a tracing channel around each controller handler, for APM spans;
    - `kickjs:error` and `kickjs:response` carry the same data as the hooks.
  
    All are free without subscribers. The names are exported (`HANDLER_CHANNEL`, `ERROR_CHANNEL`, `RESPONSE_CHANNEL`), plus the `HandlerTraceContext` type.
  
  - **`ctx.route.pattern`:** `MatchedRoute` gains `pattern`, the full mounted route pattern. `path` is still relative to the module mount.

- [#752](https://github.com/forinda/kick-js/pull/752) [`f1d1114`](https://github.com/forinda/kick-js/commit/f1d11147f64c5d053d00b4159216b8ca635058cb) Thanks [@forinda](https://github.com/forinda)! - `bootstrap({ server: { tls, http2 } })`: serve HTTPS, and optionally HTTP/2, from the production server.
  
  - `{ tls }` serves HTTPS on every runtime (`https.createServer`).
  - `{ tls, http2: true }` serves HTTP/2 with HTTP/1.1 fallback (`http2.createSecureServer` with `allowHTTP1: true`) on Fastify and h3. HTTP/1.1 clients and WebSocket handshakes keep working on the same port.
  - `http2: true` on the Express runtime fails at boot with **KICK007**, because Express does not run on Node's HTTP/2 compatibility layer. `http2` without `tls` fails with **KICK008**. Both checks run before `setup()`.
  - `RuntimeCapabilities` gains an optional `http2` flag. Custom runtimes opt in; if it's absent, the runtime is treated as not supporting HTTP/2.
  - The option is ignored in dev mode, where Vite owns the server, with a warning.
  
  **Type change:** `AdapterContext.server` and `Application.getHttpServer()` are now typed `KickServer` (`http.Server | https.Server | http2.Http2SecureServer`, exported) instead of `http.Server`. Adapters that only attach to `upgrade` or read `address()` need no change. Code that relies on `http.Server`-only members must narrow the type first.
  
  `@forinda/kickjs-devtools`: the WebSocket bus accepts any `KickServer`.

- [#755](https://github.com/forinda/kick-js/pull/755) [`0124ca7`](https://github.com/forinda/kick-js/commit/0124ca71bcf174cd60404783854d5ef1b7f4d5ac) Thanks [@forinda](https://github.com/forinda)! - `ctx.waitUntil(promise)` and a standalone `waitUntil()`: keep work running after the response is sent, such as an audit log, an email or an analytics call.
  
  - **Node server:** `shutdown()` waits for this work after draining in-flight requests, within the same `shutdownTimeout`.
  - **`createHandler()`:** `fetch(request, platform?)` and `node(req, res, platform?)` take the platform context as a last argument and hand the work to its `waitUntil`. That covers Netlify's `context`, Vercel's request context, and anything with a `waitUntil` method.
  - **Web entry:** `WebApp.fetch(request, platform?)` does the same, and `createFetchHandler` now forwards the Workers execution context `(request, env, ctx)`.
  
  A rejected promise is logged with its request id, never left unhandled. `settleBackgroundWork()` and the `PlatformContext` type are exported too.

### Patch Changes

- [#753](https://github.com/forinda/kick-js/pull/753) [`91fc6a2`](https://github.com/forinda/kick-js/commit/91fc6a20b493281f2d7c46133b66fe7c2c719ae0) Thanks [@forinda](https://github.com/forinda)! - `@Cacheable`: classes no longer share cache entries, and simultaneous misses run the method once.
  
  - **Cross-class collision:** the default key was `{method}:{args}`, so `UserService.findAll()` and `PostService.findAll()` read and wrote the same entry, and one could return the other's data. The default key is now `{method}:{ClassName}:{args}`. The method name stays first so existing `@CacheEvict('findAll')` prefixes keep matching. An explicit `options.key` is unchanged.
  - **Stampede:** N concurrent misses on one key used to run the method N times. They now share one in-flight call, per process. A failed call isn't cached, so the next call retries.
  
  Existing default-keyed entries in a shared cache (for example Redis) are simply not read after upgrading; they expire on their TTL.

- [#757](https://github.com/forinda/kick-js/pull/757) [`3ac7432`](https://github.com/forinda/kick-js/commit/3ac74329d235b585504ec020afaf7186c9449c59) Thanks [@forinda](https://github.com/forinda)! - h3 runtime: a handler that throws `HttpException(404, '…')` now gets the error handler's problem-details response with its `detail`, as on Express and Fastify.
  
  Before, h3 treated any error with status 404 as "no route matched" and sent it to the not-found handler. That dropped the message and skipped the error handler. Only the router's own no-match now counts as not found.

- [#751](https://github.com/forinda/kick-js/pull/751) [`64ef2b6`](https://github.com/forinda/kick-js/commit/64ef2b61772ff339aed320073866a442fd13cc15) Thanks [@forinda](https://github.com/forinda)! - h3 runtime: read request bodies sent over HTTP/2 without `content-length`.
  
  HTTP/2 carries a request body in DATA frames. It has no `transfer-encoding`, and `content-length` is optional. The h3 runtime, like h3's own `readRawBody`, decided whether a body was sent from those two headers, so a streamed HTTP/2 body reached the handler as `undefined`. HTTP/2 requests now count as having a body unless they send `content-length: 0`, and a body without a length is read from the stream directly. Fastify was already correct. Express can't run on Node's HTTP/2 compatibility layer at all.

- [#751](https://github.com/forinda/kick-js/pull/751) [`c9da4f4`](https://github.com/forinda/kick-js/commit/c9da4f46373228f4874e469d6197e4f65edadd72) Thanks [@forinda](https://github.com/forinda)! - Fixes to HTTPS / HTTP/2 serving, from review:
  
  - **h3 uploads over HTTP/2:** a multipart upload sent without `content-length` lost every file and field. The h3 runtime now reads a length-less HTTP/2 body once, as bytes, and hands it to h3 on `req.rawBody`. That covers both uploads and JSON/text bodies, and file bytes are never decoded as text.
  - **Incomplete TLS credentials fail at boot with KICK009.** Before, Node started an HTTPS / HTTP/2 server with a key but no cert (or no identity at all, or a key that doesn't match its cert), and every TLS handshake then failed. The check accepts `key` + `cert`, `pfx`, `SNICallback` or `pskCallback`. It also builds the secure context once, so unreadable PEMs and key/cert mismatches are caught too.
  - **Shutdown closes open HTTP/2 sessions.** `server.close()` stops new sessions, but on Node 22 and earlier existing sessions kept accepting new requests, even after `shutdown()` returned. Shutdown now closes every session gracefully (in-flight streams finish, new ones are refused) and destroys any that remain if the shutdown timeout is reached.

## 8.6.0

### Minor Changes

- [#720](https://github.com/forinda/kick-js/pull/720) [`9bb9620`](https://github.com/forinda/kick-js/commit/9bb96203c5d5db06163ea76fe42daa67de861ebd) Thanks [@forinda](https://github.com/forinda)! - Tool calls run through the app without a listening server, on every runtime.
  
  - **`Application.fetch(request)` and `AdapterContext.fetch`** run a web `Request` through the app's full pipeline and return the `Response`, with no listening server: the runtime's native fetch on h3 v2, otherwise an in-process server bound to `127.0.0.1`, started on first use and closed by `shutdown()`. `createHandler()` now uses the same code.
  - **`ctx.sendResponse(response)`** sends a web `Response` — status, headers with every `Set-Cookie`, a streamed body — on Express, Fastify, h3 and h3 v2.
  - **MCP:** the endpoint uses the SDK's web-standard transport through `ctx.sendResponse`, so it works on Fastify (previously a 500) and h3 v2. Tool calls use `AdapterContext.fetch`, so they work under `createHandler()` (previously "HTTP server address not yet captured"). New `forwardHeaders` option copies headers from the MCP request onto tool calls (default `authorization`, `cookie`, `x-request-id`, `traceparent`, `tracestate`; previously only `authorization`); client cancellation aborts the call.
  - **AI:** tool calls use `AdapterContext.fetch`, so agents work under `createHandler()` and `createTestApp`. New `headers` option on `runAgent` / `runAgentWithMemory` sends the caller's credentials to tool routes; `signal` aborts in-flight tool calls. `setServerBaseUrl` still sends calls to a URL when set.

- [#719](https://github.com/forinda/kick-js/pull/719) [`2e36473`](https://github.com/forinda/kick-js/commit/2e36473830435208ab6c383753a56b1d1fbf2d12) Thanks [@forinda](https://github.com/forinda)! - Route flags decide which routes become MCP and AI tools.
  
  - `McpAdapter` and `AiAdapter` take `exposeWhen` and `hideWhen`, in the same forms as `skipWhen` (a name, `'!name'`, a list, or a predicate). A route carrying an `exposeWhen` flag becomes a tool without `@McpTool` / `@AiTool` — on a method, a controller, or a module mount. `hideWhen` wins over the decorators, `exposeWhen` and MCP's `mode: 'auto'`, so a module can hide a controller it mounts but does not own.
  - A flag whose value is an object supplies tool options (`description`, `name`, and for MCP `hidden`), e.g. `defineRouteFlag<Partial<McpToolOptions>>('mcp.tool')`. The decorator on the method takes precedence.
  - A mixed-polarity flag list throws when the adapter is created.
  - `matchesFlagTest` is now exported from `@forinda/kickjs`, so packages evaluate flag tests the same way the framework does.

### Patch Changes

- [#717](https://github.com/forinda/kick-js/pull/717) [`6032d65`](https://github.com/forinda/kick-js/commit/6032d653e91f3bbf2332e1fd3eb1d87d11cd4d08) Thanks [@forinda](https://github.com/forinda)! - Review fixes across the MCP / AI work.
  
  - **MCP sessions are bounded.** New `maxSessions` (default 1000; a new client beyond it gets `503`) and `sessionIdleTimeoutMs` (default 30 minutes with no request in progress; a client holding its notification stream open is not idle). Without them, repeated `initialize` requests could accumulate sessions without limit.
  - **`Application.fetch` forwarding:** the request body is streamed to the app instead of buffered in full, so body-size limits apply as it arrives; `x-forwarded-host` / `x-forwarded-proto` always come from the Request URL, never from caller headers; shutdown force-closes the forwarding server's connections.
  - **`ctx.sendResponse`** waits for the socket to drain when a write reports backpressure, so a slow client can't make a long stream buffer without bound.
  - **`assertFlagTest`** is exported; `McpAdapter` and `AiAdapter` use it to validate `exposeWhen` / `hideWhen` without running predicates at construction.
  - **AI:** every failed tool call is marked `isError` (including a missing path parameter); `defaults.signal` applies when a call passes none; `{{user.constructor.name}}`-style placeholders only read own properties; `PineconeVectorStore` rejects the reserved `_kick_content` metadata key.
  - Docs: `AdapterContext.fetch` is available from `beforeStart` on (routes aren't mounted in `beforeMount`); MCP Inspector steps no longer describe a single session.

- [#724](https://github.com/forinda/kick-js/pull/724) [`d87ad83`](https://github.com/forinda/kick-js/commit/d87ad839b60791f5a8bec9a56c90d948b99053f8) Thanks [@forinda](https://github.com/forinda)! - Mount custom AI providers and MCP tool providers at any time.
  
  - **AI:** `ai.registerProvider(name, provider)` and `unregisterProvider(name)` mount more `AiProvider`s next to the default (the provider `AiAdapter` was created with). `runAgent` / `runAgentWithMemory` take `provider` — a registered name or an instance — and `getProvider(name?)` returns one. Registering an existing name replaces it; the default's name is reserved.
  - **MCP:** `mcp.registerProvider({ name, tools })` and `unregisterProvider(name)` mount tools that aren't controller routes. The new `McpToolProvider`, `McpCustomTool` and `McpToolContext` interfaces define them: a handler with arguments validated against `inputSchema` (any schema library) and a context carrying the MCP request's headers, the cancellation signal, and `fetch` into the app. Connected clients get `tools/list_changed` when providers change. The adapter is registered under the new `MCP_ADAPTER` token (`McpAdapterInstance` type) so plugins and modules can reach it.
  - **`ctx.sendResponse`** flushes headers as soon as a streamed body starts, so SSE streams open for the client before their first event.
  - The AI and MCP guides document both, with local example providers that also run as tests.
- Updated dependencies [[`2f2a9de`](https://github.com/forinda/kick-js/commit/2f2a9de51b5529a58e1a1c8825fb4c9fad1312be)]:
  - @forinda/kickjs-schema@0.2.0

## 8.5.0

### Minor Changes

- [#708](https://github.com/forinda/kick-js/pull/708) [`4a3755d`](https://github.com/forinda/kick-js/commit/4a3755d0d4946e4818a33859d1e1918babbfce0e) Thanks [@forinda](https://github.com/forinda)! - `createHandler(options)` serves a KickJS app as request handlers instead of a
  listening server — the entry for Netlify Functions, Vercel Functions and other
  hosts that hand you requests rather than a port.
  
  ```ts
  import { createHandler } from '@forinda/kickjs'
  import { modules } from './modules'
  
  export const handler = createHandler({ modules })
  
  // Netlify: export default (request) => handler.fetch(request)
  // Vercel (Node): export default handler.node
  ```
  
  It takes the same options as `bootstrap()`. The app is set up once per process,
  lazily on the first request (or eagerly via `handler.ready()`), with the same
  `setup()` and plugin `onReady` as `bootstrap()` — but no port, no `afterStart`
  (a warning names adapters that rely on it) and no process signal or error
  handlers. A failed setup is retried on the next request. `handler.close()` shuts
  adapters down.
  
  `handler.fetch(request)` uses the runtime app's own `fetch` when it has one (the
  h3 v2 runtime). For Node-based runtimes such as the default Express, the request
  is forwarded to an in-process server bound to `127.0.0.1` on a random port,
  started on first use: request bodies are buffered, hop-by-hop headers dropped,
  `x-forwarded-host` / `x-forwarded-proto` set, and the response streamed back with
  every `Set-Cookie` intact. A direct Request→`res` bridge was tried and rejected —
  Express 5 replaces the response prototype, which breaks it.
  
  New `Application.startWithoutServer()` is the lifecycle `createHandler` runs.

### Patch Changes

- [#709](https://github.com/forinda/kick-js/pull/709) [`37ce0d0`](https://github.com/forinda/kick-js/commit/37ce0d00d97838d7f0c0cb2266505e308cf84a26) Thanks [@forinda](https://github.com/forinda)! - fix(h3-web): an `Application` on `h3WebRuntime()` called through `app.getRuntimeApp().fetch(request)` answered every request with 500 (`[h3] Executing Node.js middleware is not supported in this server!`)
  
  Every connect middleware the Application mounts — request tracking, request scope, helmet, request id, plus plugin, adapter and user middleware — went through h3's `fromNodeHandler`, which throws when the event has no node response. On the fetch path those middleware now run against a web-backed `req` / `res` (headers, `statusCode`, `end`, `next(err)`, `finish` / `close`), and their headers are merged into the final response for every status. Behind a node server nothing changes: `fromNodeHandler` still runs them with the real node objects.
  
  A fetch-only app also got h3's bare 404 instead of kick's 404 / 405, because the catch-all route was assembled only in `nodeHandler()`. It is now assembled when the not-found handler is set.

## 8.4.0

### Minor Changes

- [#699](https://github.com/forinda/kick-js/pull/699) [`b97d6e3`](https://github.com/forinda/kick-js/commit/b97d6e3312df24d3c6d80e40761aec259867b603) Thanks [@forinda](https://github.com/forinda)! - Contributors can run before request validation with `beforeValidation: true`.
  
  Validation runs ahead of the contributor pipeline, so with authentication as a
  contributor, a request with no credentials and a malformed body answered 422
  instead of 401 — telling an anonymous caller what the schema expects, and
  forcing every "rejects without a token" test to send a valid body.
  
  ```ts
  const Authenticate = defineHttpContextDecorator({
    key: 'user',
    beforeValidation: true,
    resolve: (ctx) => verify(ctx.headers.authorization) ?? throwUnauthorized(),
  })
  ```
  
  A `beforeValidation` contributor runs right after the route is matched — before
  validation, file upload and `@Middleware()` handlers — on Express, Fastify, h3
  and the web entry. So `@Middleware()` guards can read its value (a role check
  after authentication), while other contributors keep their place after
  middleware. The default order is unchanged for every contributor that does not
  set it.
  
  `ctx.body`, `ctx.query` and `ctx.params` are unvalidated at that point, and an
  upload may not be parsed yet: read credentials, not the payload. A
  `beforeValidation` contributor may only `dependsOn` others that also set it;
  anything else fails boot with an error naming both keys.

### Patch Changes

- [#697](https://github.com/forinda/kick-js/pull/697) [`0bd62fb`](https://github.com/forinda/kick-js/commit/0bd62fbafcbe336973ccb984af784dfb151b1beb) Thanks [@forinda](https://github.com/forinda)! - The REQUEST-into-SINGLETON error now gives advice the parent can follow.
  
  It said "Use TRANSIENT or REQUEST scope for the parent" for every parent. A
  `@Controller()` takes no options and is always SINGLETON, so for the most
  common case — a controller constructor injecting a request-scoped repository —
  the suggested fix did not exist ([#676](https://github.com/forinda/kick-js/issues/676)). A controller parent is now told to
  inject the dependency with `@Autowired()`, which re-resolves REQUEST-scoped
  dependencies per access; any other parent is told it can change its scope or
  use `@Autowired()`. The message still starts with `Cannot inject REQUEST-scoped
  "…" into SINGLETON "…"`, so `kick explain` matches it as before, and its
  diagnosis no longer quotes the old wording as current.

## 8.3.2

### Patch Changes

- [#688](https://github.com/forinda/kick-js/pull/688) [`86edaad`](https://github.com/forinda/kick-js/commit/86edaadc37c1256fe04ec322ec1e3f896b054bcf) Thanks [@forinda](https://github.com/forinda)! - Fix WsAdapter breaking other upgrade handlers, dropping early messages, and
  never counting sent frames.
  
  Found by running the adapter against a real server — its only tests covered
  `RoomManager`, and a note claimed real-server tests could not run under
  vitest's worker threads. They can, and a suite now does.
  
  **It destroyed other listeners' sockets.** Node calls every `'upgrade'`
  listener, and WsAdapter answered `404` and destroyed any upgrade on a path it
  did not own. On a shared server that killed the devtools bus, a GraphQL
  subscription server, or Vite's HMR socket in dev. It now leaves unknown paths
  to other listeners, and answers `404` only when it is the sole listener.
  
  **Messages sent before `auth.resolveUser` settled were dropped.** A client
  typically sends as soon as the socket opens, which is before an async resolver
  returns; the code comment said those messages were buffered, and they were
  discarded. They are now held and delivered after `@OnConnect`, in order. The
  hold is capped at 64 messages and 1 MiB — the sender is not authenticated yet,
  so an unbounded queue would let anyone buffer memory on the server — and a
  socket that exceeds either is closed with `1008`. A socket that closes while
  the resolver runs no longer reaches `@OnConnect` or re-joins its user room after
  the close handler cleaned it up. An `async` `@OnConnect` is now awaited before
  any message reaches `@OnMessage`, with or without `auth`; messages that arrive
  meanwhile are held under the same limits.
  
  **`messagesSent` was always 0.** Declared, exposed through `getStats()` and
  shown in devtools, never incremented. `WsContext` and `RoomManager` now report
  every frame they write.
  
  **Documentation described a different adapter in places:**
  
  - the README quick start read `ctx.socketId`, which does not exist — it is `ctx.id`
  - `WsAuthConfig.resolveUser` said a rejection answers HTTP 401; the socket is
    accepted and closed with `4401`, which is what the guide already said
  - the authenticated user is stored as `user` and `userId`, not `user:<field>` keys
  - `autoJoinUserRoom` read as opt-in; it defaults to on
  - `WS_USER_BROADCASTER` is registered always, not only when `auth` is set
  
  **Limits are now written down**, in the README and a new guide section: one
  process (rooms and per-user broadcasts do not cross instances, so a second node
  is a second island), Node `bootstrap()` only (no WebSocket support on the edge
  entry), and no context contributors for socket handlers — which the kickjs
  README and the contributor guide both claimed.
  
  Room names stay shared across namespaces, and that is now documented rather
  than changed. Service broadcasts through `WS_ROOM_MANAGER` and `user:<id>`
  rooms depend on one keyspace; scoping names per namespace would have broken
  both silently.

## 8.3.1

### Patch Changes

- [#667](https://github.com/forinda/kick-js/pull/667) [`aabde6c`](https://github.com/forinda/kick-js/commit/aabde6c05ed737a8b5fd00ae6ca9e17134fe935c) Thanks [@forinda](https://github.com/forinda)! - Correct three generator/API docblock claims that did not match runtime behaviour.
  
  `kick g middleware` emits a connect-style `(req, res, next)` factory, but its
  docblock recommended `@Middleware(<factory>())`. That decorator invokes its
  handler as `(ctx, next)` — two arguments — so the factory's `next` binds to the
  response slot, no third argument arrives, and the first `next()` throws
  `TypeError: next is not a function` from inside the middleware. The docblock now
  names the mismatch and points at `kick g guard` for the ctx-style shape.
  
  `kick g plugin` listed a lifecycle order that did not match `Application`:
  `adapters()` is read during construction and `middleware()` mounts before
  `modules()`, so a plugin middleware handler cannot resolve anything a plugin
  module registers. It also did not mention that `.async()` resolves config inside
  `onReady`, past every contribution point.
  
  `KickPlugin.middleware()` and the generated hook both described their return as
  "Express middleware". The handlers are mounted through each runtime's
  `useConnect` seam and work on Express, Fastify and h3 alike.

## 8.3.0

### Minor Changes

- [#653](https://github.com/forinda/kick-js/pull/653) [`b8e6807`](https://github.com/forinda/kick-js/commit/b8e68077e076c5820f92ff2ca5002a864160d9cb) Thanks [@forinda](https://github.com/forinda)! - Route flags can now be declared at the module mount, and the built-in health probes accept them.
  
  `ModuleRoutes.flags` applies flags to every route a mount produces — the site a
  decorator cannot reach, because a module mounts controllers it may not own.
  Precedence is method > class > mount, so a class or method declaration still
  wins and `@Flag.off` still removes an inherited flag.
  
  ```ts
  routes: () => ({ path: '/webhooks', controller: WebhooksController, flags: ['auth.public'] })
  ```
  
  The health module is the first consumer. Its two probes sit inside the
  middleware chain, so app-wide auth applies to them, and until now the only way
  out was exempting `/health/live` and `/health/ready` by pathname:
  
  ```ts
  bootstrap({ health: { flags: ['auth.public'] } })
  ```
  
  The framework still names no flags — the name is yours, and every consumer that
  already reads it (`skipWhen`, `exemptWhen`, `SwaggerAdapter({ publicFlag })`)
  covers the probes with no further wiring. `getRouteFlags()` reports mount flags
  too, so an OpenAPI spec or DevTools listing cannot disagree with what the
  runtime resolved.

## 8.2.1

### Patch Changes

- [#642](https://github.com/forinda/kick-js/pull/642) [`4d1291d`](https://github.com/forinda/kick-js/commit/4d1291de0420fcf856a8c616f22a63acc3ad1e74) Thanks [@forinda](https://github.com/forinda)! - Export `BareRouteFlag` and `ValuedRouteFlag` so a consumer can export a flag ([#641](https://github.com/forinda/kick-js/issues/641)).
  
  `RouteFlag<V>` is a conditional over those two interfaces, and only the alias was exported. A consumer writing the documented shape:
  
  ```ts
  export const Public = defineRouteFlag('auth.public')
  ```
  
  failed to emit declarations:
  
  ```text
  error TS4023: Exported variable 'Public' has or is using name 'BareRouteFlag'
  from external module ".../dist/route-flag-GzEeUmws" but cannot be named.
  ```
  
  Flags are meant to be shared across controllers, so `export const` in a small module is the natural usage — and there was no non-exported way to use one across files. Both interfaces are now re-exported from the entry; the `RouteFlag` annotation workaround is no longer needed.

## 8.2.0

### Minor Changes

- [#634](https://github.com/forinda/kick-js/pull/634) [`17bd26e`](https://github.com/forinda/kick-js/commit/17bd26e05825e86045d589963e291c725d68b8fc) Thanks [@forinda](https://github.com/forinda)! - `csrf()` and `csrfGuard()` now issue the token cookie with `httpOnly: false` by default.
  
  **Behaviour change.** The previous default was `true`, which made the documented client flow impossible: double-submit CSRF requires the page to read the token cookie and echo it in a header, and an `httpOnly` cookie is invisible to `document.cookie`. Following the guide produced no `x-csrf-token` header and a `403` on every mutating request.
  
  The token is not a credential — it is only compared against the cookie the browser already sends — so a token an attacker cannot read is also one your own page cannot send.
  
  **If you deliver the token some other way** (rendered into the page by the server, or fetched from an endpoint of your own) and want the cookie kept out of JavaScript, restore the old behaviour explicitly:
  
  ```ts
  csrf({ cookieOptions: { httpOnly: true } })
  csrfGuard({ cookieOptions: { httpOnly: true } })
  ```
  
  Nothing else about the cookie changed: `sameSite: 'strict'`, `secure` in production, and `path: '/'` are unchanged.

- [#634](https://github.com/forinda/kick-js/pull/634) [`aa78fbf`](https://github.com/forinda/kick-js/commit/aa78fbfe7265ea10aa2d1f986e8325fbe875d6f2) Thanks [@forinda](https://github.com/forinda)! - `exemptWhen` on the ctx-style guards, and a new `csrfGuard()` (phase 2 of `route-flags-design.md`).
  
  Route flags shipped in the previous minor could be read by anything holding a `RequestContext`, but the two middlewares that most need per-route exemption — CSRF and rate limiting — are mounted app-wide in their connect-style form and run before a route is matched. Their only handle on "not this endpoint" was an exact pathname string: `csrf({ ignorePaths })` / `rateLimit({ skipPaths })`, which cannot express `/webhooks/:provider` and keeps parsing after an `apiPrefix` or `version` change that silently voids it.
  
  **`csrfGuard(options)`** is the ctx-style counterpart of `csrf()` — same double-submit cookie behaviour, but it runs inside the matched route, so it works on every runtime including `@forinda/kickjs/web`, and it can be exempted by flag:
  
  ```ts
  const CsrfExempt = defineRouteFlag('csrf.exempt')
  
  @Middleware(csrfGuard({ exemptWhen: 'csrf.exempt' }))
  @Controller()
  class WebhooksController {
    @CsrfExempt
    @Post('/:provider') // exempt, params and all
    receive(ctx: RequestContext) {}
  
    @Post('/settings') // still protected
    settings(ctx: RequestContext) {}
  }
  ```
  
  **`rateLimitGuard({ exemptWhen })`** does the same for limiting:
  
  ```ts
  rateLimitGuard({ max: 60, exemptWhen: 'auth.public' })
  rateLimitGuard({ max: 60, exemptWhen: ['auth.public', 'health.probe'] }) // any-of
  rateLimitGuard({ max: 60, exemptWhen: ({ flags }) => flags.get('rate.limit')?.rpm === 0 })
  ```
  
  Both accept a flag name, a list (matched any-of), or a predicate — the same `RouteFlagTest` the contributor `skipWhen` takes, now shared through one `matchesFlagTest()` so "which routes does this apply to" means the same thing everywhere.
  
  The connect-style `csrf()` and `rateLimit()` are unchanged, path lists included. Mount those app-wide when you want requests matching no route covered too; reach for the guards when you want flags.

- [#637](https://github.com/forinda/kick-js/pull/637) [`872bc63`](https://github.com/forinda/kick-js/commit/872bc63d2ec5c0be01b2c28015491f981c911c3c) Thanks [@forinda](https://github.com/forinda)! - Negated route-flag tests: `'!auth.public'`.
  
  Every `skipWhen` / `onlyWhen` / `exemptWhen` now accepts a name with `!` in front, matching routes that do **not** carry the flag:
  
  ```ts
  rateLimitGuard({ max: 60, exemptWhen: '!billing.metered' }) // exempt everything unmetered
  ```
  
  Previously the only way to express that was a predicate. It matters most on `exemptWhen`, which has no `onlyWhen` counterpart — `skipWhen: '!x'` is just `onlyWhen: 'x'` written differently.
  
  A list stays single-polarity, and the type enforces it:
  
  ```ts
  ;['auth.public', 'health.probe'] // carries ANY of these
  ;['!auth.public', '!health.probe'] // carries NONE of these
  ;['auth.public', '!health.probe'] // compile error
  ```
  
  Mixed polarity would mean "public present **or** probe absent" under any-of, which most readers parse as "and" — so instead of picking a reading, the type rejects it and a predicate expresses the compound case. Mixing at runtime (from untyped config) throws where the consumer is constructed rather than on the first request that reaches it.
  
  Negated names narrow with `KickRouteFlags` like positive ones, so `'!auth.pubic'` is a compile error too.

- [#637](https://github.com/forinda/kick-js/pull/637) [`7c4446c`](https://github.com/forinda/kick-js/commit/7c4446c7991bc93a226baeaf861e57180df1711e) Thanks [@forinda](https://github.com/forinda)! - Route flags: removal is `@Flag.off`, and `false` becomes an ordinary value.
  
  `false` was doing two jobs — "remove this flag" and "the value false" — and the first won. A flag declared `boolean` could never read back as `false`, because `@Enabled(false)` deleted it:
  
  ```ts
  const Enabled = defineRouteFlag<boolean>('feature.enabled')
  
  @Enabled(false)                       // before: removed the flag
                                        // now:    stores false
  flags.get('feature.enabled')          // before: undefined
                                        // now:    false
  ```
  
  Removal now has its own spelling, applied bare like the flag itself:
  
  ```ts
  @Public
  @Controller()
  class WebhooksController {
    @Public.off // drops what the controller set
    @Post('/admin')
    admin(ctx) {}
  }
  ```
  
  `@Flag(false)` on a flag whose declared value is `true` is now a compile error pointing you at `.off`, so the old form cannot silently change meaning. Nothing else about resolution changed: a flag is absent or present, and `has()` remains the right question.
  
  Also: `defineRouteFlag` rejects a name starting with `!`, which is reserved for negated tests — `'!x'` as a name would be indistinguishable from the negation of `'x'`.

- [#635](https://github.com/forinda/kick-js/pull/635) [`6983c06`](https://github.com/forinda/kick-js/commit/6983c0693b31e9fdc073868773c6271defa79ece) Thanks [@forinda](https://github.com/forinda)! - Route flags reach the OpenAPI spec and the DevTools dashboard (phase 4 of `route-flags-design.md`).
  
  **`getRouteFlags(controllerClass, handlerName)`** resolves a route's flags from the controller — the same method-over-class result `ctx.route.flags` carries at request time, for consumers that see a controller and a method name rather than a live request: an adapter's `onRouteMount`, spec generation, tooling.
  
  **Swagger gains `publicFlag`.** Name the flag your project uses for public endpoints and the spec reads the same declaration the runtime does, instead of asking for a second annotation that can drift from it:
  
  ```ts
  export const Public = defineRouteFlag('auth.public')
  
  SwaggerAdapter({ bearerAuth: true, publicFlag: 'auth.public' })
  ```
  
  The name is configuration rather than a constant, because the framework deliberately names no flags — one project's `auth.public` is another's `public` or `security.none`. A list accepts several. It sits after `@ApiPublic` and `securityResolver` in the resolution order and before the `@ApiSecurity` / `@ApiBearerAuth` decorators, so an explicit resolver still wins while a flag still overrides class-level security.
  
  **DevTools reports flags per route.** `GET /_debug/routes` includes a `flags` object on each entry, and the dashboard's Routes tab shows them in a Flags column — so "why does this endpoint not require auth" is answerable from the route list rather than by reading the controller. Only flags in force appear: one turned off at the method is absent, not `false`.

- [#637](https://github.com/forinda/kick-js/pull/637) [`f90e9f4`](https://github.com/forinda/kick-js/commit/f90e9f4a4b8a4daf107acabd852426e8c6eb2957) Thanks [@forinda](https://github.com/forinda)! - `KickRouteFlags` — route flags get the same type safety contributors have.
  
  Flag names were plain strings, so a typo produced a flag that silently never matched. Declare them once and every use narrows:
  
  ```ts
  declare module '@forinda/kickjs' {
    interface KickRouteFlags {
      'auth.public': true
      'rate.limit': { rpm: number }
    }
  }
  ```
  
  - `defineRouteFlag('auth.pubic')` is a compile error, with TypeScript's "Did you mean" suggestion
  - `defineRouteFlag('rate.limit')` infers `RouteFlag<{ rpm: number }>` from the registry — the explicit generic is no longer needed (and still works)
  - `ctx.route.flags.get('rate.limit')` is typed `{ rpm: number } | undefined` instead of `unknown`, and `has()` takes only declared names
  - `skipWhen`, `onlyWhen` and `exemptWhen` accept only declared names, in every consumer
  
  Additive and opt-in: `KickRouteFlags` is empty by default, and every one of those falls back to plain `string` / `unknown` while it stays empty — a project that declares nothing keeps compiling unchanged, and flags can be adopted one at a time. Same `[Known] extends [never]` fallback `ContextMetaKey` uses.
  
  The framework declares no flags of its own in the registry.

- [#631](https://github.com/forinda/kick-js/pull/631) [`f6da2c0`](https://github.com/forinda/kick-js/commit/f6da2c08bed0f0bcd23be9c8521765c37454eb16) Thanks [@forinda](https://github.com/forinda)! - Route flags — one vocabulary for per-route policy (phase 1 of `route-flags-design.md`).
  
  `defineRouteFlag()` declares a named, inheritable fact about a route. Declare it on a controller and it applies to every route below; a method overrides its class:
  
  ```ts
  export const Public = defineRouteFlag('auth.public')
  
  @Public
  @Controller()
  class WebhooksController {
    @Get('/health') health(ctx: RequestContext) {} // inherits auth.public
  
    @Public(false) // method wins
    @Post('/admin')
    admin(ctx: RequestContext) {} // flag is ABSENT here
  }
  ```
  
  A flag resolves to **absent**, or **present with a value defaulting to `true`** — never present-and-false. That is what makes `flags.has(name)` safe to write in a guard: `@Public(false)` removes the flag the class set rather than storing `false`, so a presence check can't read a re-protected route as public.
  
  **`ctx.route`** exposes the matched route — `method`, `path`, `controller`, `handlerName`, and the resolved `flags` — to anything holding a `RequestContext`: handlers, `@Middleware()`, guards, contributors. Works identically on Express, Fastify, h3, and the `@forinda/kickjs/web` fetch entry.
  
  ```ts
  const requireAuth = (ctx: RequestContext, next: () => void) => {
    if (ctx.route?.flags.has('auth.public')) return next()
    // …
  }
  ```
  
  **Contributors gain `skipWhen` / `onlyWhen`**, which is what makes exemption composable. Previously a contributor could only be opted out of by registering a permissive twin under the same key — something only its author can do. A flag lives on the route, so an adopter can exempt a plugin's contributor without owning its key:
  
  ```ts
  defineHttpContextDecorator({ key: 'user', skipWhen: 'auth.public', resolve })
  defineHttpContextDecorator({ key: 'usage', onlyWhen: 'billing.metered', resolve })
  ```
  
  Both accept a flag name, a list of names (matched **any-of**), or a predicate `({ flags, route }) => boolean` for anything else — all-of, a flag's value, a path check.
  
  Additive: no existing API changes behaviour, and a route with no flags resolves an empty map.

- [#636](https://github.com/forinda/kick-js/pull/636) [`42ba41d`](https://github.com/forinda/kick-js/commit/42ba41d99feff8f48e615e1bb6ac2d0774692739) Thanks [@forinda](https://github.com/forinda)! - `rateLimit({ exemptWhen })` — the app-wide limiter reads route flags (phase 3 of `route-flags-design.md`).
  
  `rateLimit()` runs before route matching, so it has no `ctx.route` to read, and its only exemption handle was `skipPaths` — an exact pathname that cannot express `/probe/:name` and drifts when `apiPrefix` or a module's `version` changes.
  
  It now reads a **policy table**: every mounted route registers its method, path and resolved flags at boot, and the limiter looks up the incoming request.
  
  ```ts
  const Public = defineRouteFlag('auth.public')
  
  bootstrap({
    modules,
    middlewares: [rateLimit({ max: 60, exemptWhen: 'auth.public' })],
  })
  ```
  
  ```ts
  @Public
  @Get('/probe/:name')   // exempt for every :name — skipPaths could not say this
  probe(ctx: RequestContext) {}
  ```
  
  **A request matching no route matches no flags and stays limited.** That is why this middleware keeps running before matching rather than becoming a route-scoped guard: an abuse control has to see traffic that hits nothing.
  
  `exemptWhen` takes the same name / any-of list / predicate as everywhere else. `skipPaths` still applies to paths that are not routes at all — a static mount, a proxied prefix — which no flag can describe.
  
  Pre-match middleware of your own can read the table by declaring the slot with the exported `bindRoutePolicy(handler, receive)`. The table is per-application, not a global, so two apps in one process never see each other's routes.

## 8.1.0

### Minor Changes

- [#612](https://github.com/forinda/kick-js/pull/612) [`31677ce`](https://github.com/forinda/kick-js/commit/31677cef0d24a906dfe3ba9c90fc56233b6eb329) Thanks [@forinda](https://github.com/forinda)! - Every error the framework serialises is RFC 9457 problem details.
  
  A plain `HttpException` answered a bare `{ "message": … }` with
  `application/json`, while `ProblemException` and `ctx.problem.*` answered
  `application/problem+json`. So `HttpException` was the one shape a client
  parsing problem details had to special-case — and the most common one, since it
  is how most apps reject a request. The same situation the v8 catch-all change
  removed, in the path it did not reach ([#611](https://github.com/forinda/kick-js/issues/611)).
  
  ```ts
  throw HttpException.forbidden('Not your project')
  ```
  
  ```json
  403  content-type: application/problem+json
  { "type": "about:blank", "title": "Forbidden", "status": 403, "detail": "Not your project" }
  ```
  
  The message becomes `detail`; `title` and `type` default from the status.
  `details` becomes an `errors` extension member, permitted by §3.2 and still
  withheld in production for the same reason as before — it can carry the shape
  of the request that failed. Route validation raises `HttpException`, so 422
  bodies move with it.
  
  **Migrating:** assert on `body.detail` rather than `body.message`. Nothing is
  lost, it is renamed to the RFC's field.
  
  Released as a **minor** rather than a major, deliberately. The response shape
  does change, so semver would argue for a major — but 8.0.0 shipped a day
  earlier, and moving to 9.0.0 for this would say something much louder about the
  release cadence than about the change. The window where an adopter has pinned
  `{ message }` against 8.0.0 specifically is roughly that one day.
  
  The error handler's own contract previously said `HttpException` "keeps the
  existing `{ message, errors? }` shape for backward compatibility". That clause
  is gone — it was cheapest to drop inside the v8 window, and keeping it meant the
  framework shipped two error shapes and no rule for which one an app would get.
  
  Reported against contributors, which is where it is most visible: a contributor
  is the natural place to authorise, and answering off-spec there pushed
  authorisation checks back into `@Middleware()` for the wrong reason. Contributors
  could always reach `ctx.problem.*` — `resolve()` gets a full `RequestContext` —
  but should not have had to in order to get a conformant body. Both guides now
  say which to reach for and why.

### Patch Changes

- [#616](https://github.com/forinda/kick-js/pull/616) [`8070eb6`](https://github.com/forinda/kick-js/commit/8070eb6dafbba4579f797c5c2d638acbc16aad7f) Thanks [@forinda](https://github.com/forinda)! - `trustProxy` now works on the h3 runtime, and the rate-limit key is documented
  as what it is.
  
  Reported as `rateLimitGuard`'s default `keyGenerator` ignoring
  `x-forwarded-for` ([#614](https://github.com/forinda/kick-js/issues/614)). The keying behaviour is correct and deliberate — but
  two real problems sat behind the report.
  
  **The doc comment described a different implementation.** It promised
  `cf-connecting-ip` → `x-forwarded-for` → `x-real-ip` → `'global'`. The default
  is `ctx.ip`, and `resolveClientIp` consults forwarded headers only where there
  is no socket — the `@forinda/kickjs/web` edge entry. On a node runtime it uses
  the address the engine vetted against its own trust-proxy setting, then the
  socket.
  
  That ordering is the safe one: `x-forwarded-for` is client-controllable unless
  a proxy overwrites it, so believing it unconditionally would let a direct caller
  mint a fresh allowance per request by varying the header — evading the limiter
  rather than being held by it. The comment now says that, and says plainly that
  behind a proxy you must set `trustProxy` or every client shares one bucket.
  
  **`trustProxy` was silently ignored on h3.** Express derives `req.ip` from
  `trust proxy` and Fastify from `trustProxy`; h3's `createApp` took the option
  and dropped it (`_options`), so `resolveClientIp` fell through to the socket no
  matter what the app configured. Behind a load balancer that is one bucket for
  every caller, with no way to configure out of it — a rate limiter that protects
  nothing, failing quietly, because in development each client really does have
  its own address.
  
  h3 now derives `req.ip` from the first `x-forwarded-for` hop when — and only
  when — `trustProxy` is set, matching what the other two engines do with their
  own settings.
  
  Pinned across all three runtimes: an untrusted `x-forwarded-for` cannot mint
  buckets, and a configured proxy buckets per client.

- [#610](https://github.com/forinda/kick-js/pull/610) [`9b761fc`](https://github.com/forinda/kick-js/commit/9b761fc6f7039117e2b47ce0fd28550e4c245a02) Thanks [@forinda](https://github.com/forinda)! - Fix isolated containers resolving nothing, and a glob that missed half a module.
  
  **`Container.create()` returned a container with no decorator registrations
  ([#608](https://github.com/forinda/kick-js/issues/608)).** Decorators register at class-definition time into whichever container
  was global then, keeping a copy in `allRegistrations` so a fresh container can
  be re-seeded. `Container.reset()` replays that map; `create()` was literally
  `new Container()`, so an isolated container was missing every `@Service`,
  `@Repository` and `@Controller` in the process:
  
  ```text
  KICK001: No provider for PricingService
  ```
  
  `createTestApp({ isolated: true })` and `createTestPlugin` both take that path,
  and `createTestPlugin` defaults `isolated` to true. Worse, the scaffolded
  project docs recommend `Container.create()` for test isolation in five places —
  so the advice every new project ships produced this failure the moment a test
  resolved a decorator-registered class.
  
  `create()` now seeds the same way `reset()` does, through a separate
  `_onCreate` hook that deliberately does **not** reassign the decorators'
  `containerRef`. Seeding and adopting are different things: an isolated
  container should receive what has been registered so far, not become the
  destination for everything registered next. Pinned by a test that the isolated
  container resolves the service, agrees with the shared one, and still does not
  leak either way.
  
  **Isolated containers also leaked, in the other direction.** `registerInstance`,
  `registerFactory` and `resolve`'s singleton cache all wrote to the persistent
  store — the `globalThis` map that exists so the GLOBAL container survives HMR
  and module re-evaluation. `Container.reset()` replays that store, so an override
  registered in an isolated container reappeared in every later test:
  
  ```ts
  Container.create().registerInstance('probe', { v: 1 })
  Container.reset()
  Container.getInstance().has('probe') // true
  ```
  
  `createTestApp({ isolated: true, overrides })` takes exactly that path, so the
  option meant to isolate tests was contaminating them. The reads leaked the same
  way in reverse: `registerFactory` adopted a globally cached instance, so a
  freshly created isolated container could start out already polluted.
  
  Persistence is now scoped to the global singleton by an explicit `isGlobal`
  flag, rather than inferred. Pinned by three tests: an override does not survive
  a reset, a resolved factory instance does not either, and the isolated container
  is still a distinct object from the global one.
  
  **The generated module's eager glob only matched three suffixes ([#609](https://github.com/forinda/kick-js/issues/609)).** It
  covered `*.controller.ts`, `*.service.ts` and `*.repository.ts`, so a decorated
  class in `*.usecase.ts`, `*.policy.ts` or `*.mapper.ts` was never imported,
  never registered, and failed later as `No provider for X`. A routed class was
  pulled in transitively by its controller, so the gap only showed for an unrouted
  one reached through `resolve()` or `@Autowired` — the case least likely to be
  covered by the generated tests.
  
  It is now `./**/*.ts` minus tests and declarations. A suffix list only ever
  covers the filenames the generator itself emits, which reproduces the original
  problem in a smaller and less obvious form: it works until an adopter picks a
  fourth name, and nothing warns. `docs/guide/modules.md` describes the same glob
  and is updated with it.

## 8.0.0

### Major Changes

- [#587](https://github.com/forinda/kick-js/pull/587) [`5614f7e`](https://github.com/forinda/kick-js/commit/5614f7e02a57bcd75e5145af2adb8df48cfd1742) Thanks [@forinda](https://github.com/forinda)! - The catch-all answers problem details, and 405 when the verb is the problem.
  
  Two breaking changes to responses an app produces without asking for them, which
  is why this is a major rather than a minor. Both are reachable through the
  existing bootstrap options: `onNotFound` and `onError` still win, so an app that
  supplies either is unaffected.
  
  ## Migrating
  
  - A client asserting `body.message === 'Not Found'` reads `body.title` or
    `body.status` instead, or passes `bootstrap({ onNotFound })` to restore the
    old shape.
  - A client treating "known path, wrong verb" as 404 now sees 405. That is the
    correct answer, but it moves the case from one branch to another.
  
  ## The 404 body
  
  It was `{ "message": "Not Found" }` and is now RFC 9457 problem details with
  `Content-Type: application/problem+json`:
  
  ```json
  { "type": "about:blank", "title": "Not Found", "status": 404 }
  ```
  
  The catch-all was the last response still emitting a bare `{ message }`, so a
  client parsing `application/problem+json` — which the framework already returns
  for every `ProblemException` — had to special-case exactly one path. Pass
  `bootstrap({ onNotFound })` to restore the old shape or supply any other.
  
  ## Wrong verb on a known path
  
  Now 405, not 404, carrying `Allow` as RFC 9110 §15.5.6 requires:
  
  ```
  DELETE /api/v1/things/1     405   Allow: GET, PATCH
  { "type": "about:blank", "title": "Method Not Allowed", "status": 405,
    "detail": "DELETE is not supported for this resource. Allowed: GET, PATCH." }
  ```
  
  A 404 there tells a client to stop looking for a resource that is present. The
  handler takes the mounted route table — the Application is the only place that
  knows the full path, prefix and version joined — and an app that supplies its
  own `onNotFound` is unaffected.
  
  ## An h3 bug this surfaced
  
  Not breaking — it makes h3 agree with the other two. `NodeResDriver.json()` set
  `application/json` unconditionally, clobbering a content-type the caller had
  already chosen. Every `application/problem+json` response went out mislabelled
  on that runtime alone — not only the new catch-all, but every `ProblemException`
  the error handler has ever emitted there.
  
  Covered by a runtime matrix over Express, Fastify and h3: unknown path under the
  prefix, unknown path at the root, wrong method with `Allow`, a sibling path that
  matches no route, problem+json content type, `HttpException` mapping, and an
  unexpected throw.

- [#607](https://github.com/forinda/kick-js/pull/607) [`6b0bb1e`](https://github.com/forinda/kick-js/commit/6b0bb1e79184d2bec1534a2eb334a1e21a9ac14f) Thanks [@forinda](https://github.com/forinda)! - Request bodies parse the same way on every runtime.
  
  Each engine brought its own library's opinion about content types, so the same
  request produced three different results ([#590](https://github.com/forinda/kick-js/issues/590)):
  
  | body sent                           | Express     | Fastify   | h3             |
  | ----------------------------------- | ----------- | --------- | -------------- |
  | `application/x-www-form-urlencoded` | `undefined` | **415**   | parsed         |
  | `application/merge-patch+json`      | `undefined` | **415**   | parsed         |
  | malformed `+json`                   | `undefined` | 415       | **raw string** |
  | `text/plain`                        | `undefined` | `'hello'` | `'hello'`      |
  
  `bootstrap({ runtime })` is meant to be swappable. It was not, for any app
  accepting a body outside `application/json`: Express → Fastify turned every
  form post into a 415, and Express → h3 started parsing bodies that previously
  did not, silently changing handlers that guarded on `!ctx.body`.
  
  One policy now decides, in `http/body-policy.ts`, and all four runtimes follow
  it — including the web entry for edge, Bun and Deno:
  
  - `application/json` and `application/*+json` — strict JSON; malformed is 400
  - `application/x-www-form-urlencoded` — parsed to an object
  - `text/*` — the raw string
  - `multipart/*` — unchanged, the upload path consumes the stream itself
  
  **`+json` is JSON by specification, not by liberty.** RFC 6838 §4.2.8: a media
  type "MUST NOT be given names incorporating suffixes for structured syntaxes
  they do not actually employ"; RFC 6839 §2 exists so receivers can do "generic
  processing of the underlying representation". Spring, ASP.NET Core and Hono all
  match the suffix by default. It also means the framework can read back the
  `application/problem+json` it emits for every problem response.
  
  **`text/*` is never JSON-parsed, deliberately.** `text/plain` is one of three
  CORS-safelisted content types, so it crosses origins with no preflight;
  JSON-parsing it would re-open the simple-request CSRF that requiring
  `application/json` closes. h3's own source carries that warning.
  
  Per engine: Express's default chain gains `urlencoded` and `text`, and its JSON
  parser is given both `application/json` and `application/*+json` (`type-is`
  will not match plain JSON against the wildcard alone, so both are required).
  Fastify gains content-type parsers for the same set — deliberately not a `'*'`
  catch-all, which would swallow multipart, since `@fastify/multipart` is itself
  the multipart parser. h3 reads raw and applies the policy instead of calling
  `readBody`, whose own dispatch is where its divergence came from.
  
  `createTestApp` no longer names a middleware list, so the Application applies
  its own defaults. Naming one put it on the user-declared branch, so a test app
  parsed only `application/json` while the same app in production parsed the full
  set — the harness quietly exercised a different pipeline from the one deployed.
  
  **An unsupported type is rejected, not ignored.** A body the framework cannot
  read answers **415** with an `Accept` header naming what it accepts, so the
  sender learns the request was not understood — where previously Express handed
  the handler `undefined` and let it fail somewhere less obvious.
  
  The rejection is for a body that cannot be read, never for the absence of one.
  A bodyless `POST` succeeds whatever its declared type, matching what Spring's
  `readWithMessageConverters` and ASP.NET's `BodyModelBinder` both do. Fastify
  needed this explicitly: it invokes a content-type parser even for an empty
  payload, so without the guard a bodyless POST carrying an unrelated type was
  rejected.
  
  **This is the breaking part.** An Express app that accepted, say,
  `application/xml` and ignored the body now answers 415 to those requests. If you
  were relying on silent ignoring, either handle the type or strip the header
  client-side.
  
  Pinned by a runtime matrix over all three engines: JSON, `+json`, malformed
  `+json`, form-urlencoded, `text/plain` as a string, malformed JSON, a POST with
  no body, 415 for an unsupported type, 415 for a body with no `Content-Type`,
  the `Accept` header on a 415, and no 415 for a bodyless request.
  
  Closes [#590](https://github.com/forinda/kick-js/issues/590)

- [#595](https://github.com/forinda/kick-js/pull/595) [`ddcd0ba`](https://github.com/forinda/kick-js/commit/ddcd0baf9827205d8070e84f4bbbaf2922969aae) Thanks [@forinda](https://github.com/forinda)! - `middleware` is gone; the option is `middlewares`.
  
  `bootstrap()` took both — `middlewares` as the real name and `middleware` as a
  deprecated alias, with the plural winning when both were set. The alias has
  carried a `@deprecated` tag for several releases, and v8 is the window to drop
  it, so there is one name for one thing:
  
  ```ts
  bootstrap({
    modules,
    middlewares: [helmet(), cors(), requestId()],
  })
  ```
  
  The rename is mechanical and the compiler finds every site: `middleware` is no
  longer a key on `ApplicationOptions`, so passing it is a type error rather than
  a silently ignored object.
  
  Renamed in the same place, for the same reason:
  
  - **`createTestApp({ middlewares })`** — the harness passes the option straight
    through to `bootstrap()`, and a test harness whose option name disagreed with
    the thing it configures is the inconsistency this change exists to remove.
    This is why `@forinda/kickjs-testing` takes a major too.
  - **`createWebApp({ middlewares })`** — the web/edge entry had its own
    `middleware`, ctx-style rather than connect-style, but the same name.
  
  **`AppAdapter.middleware()` and `Plugin.middleware()` are unchanged.** They are a
  different API — a hook returning entries, not an option taking them — and
  nothing about them was ambiguous.
  
  Generated projects emit `middlewares` from the CLI's `rest` template.

### Minor Changes

- [#591](https://github.com/forinda/kick-js/pull/591) [`dc14396`](https://github.com/forinda/kick-js/commit/dc14396c1dab62967ff97e81304546411af09d9b) Thanks [@forinda](https://github.com/forinda)! - The built-in health endpoints are a module you can see.
  
  `GET /health/live` and `GET /health/ready` were mounted straight onto the engine
  with `http.route()`, ahead of the middleware chain. That worked, and made them
  invisible in three ways:
  
  - **The OpenAPI spec never had them.** The generator builds from controller
    decorators, and a raw route carries none — so the only two routes the
    framework itself serves were missing from every spec.
  - **`logRouteTable` never listed them**, along with anything else reading the
    route registry.
  - **Nothing in an adopter's code said they existed.** `kick g adapter` documents
    `onHealthCheck`, but the endpoint consuming it appeared nowhere, so people
    wrote their own `/health/ready` next to the built-in one.
  
  They are now `healthModule()` — a `defineModule` factory with a real
  `HealthController`, registered automatically. It reads draining state and
  adapter checks through a `HEALTH_PROBE` token rather than Application
  internals, so a replacement module can satisfy the same contract.
  
  Paths and bodies are unchanged, verified on Express, Fastify and h3. `prefix:
  false` keeps them at the root: a probe URL an orchestrator is configured against
  must not move when `apiPrefix` or the API version does.
  
  **Behaviour change worth knowing:** mounting with the other modules puts them
  INSIDE the middleware chain, where they previously sat ahead of it. An app with
  global auth will now require auth on its probes. That is the correct default —
  an app controls its own auth, and a framework route quietly bypassing it is the
  surprise — but it is a change. Exempt the path as you would any other, or pass
  `health: false` and mount your own.
  
  `ModuleRoutes` gains `prefix?: false` for this, and it is useful beyond health:
  a provider's fixed webhook URL or a `/.well-known` document has the same problem
  of being dragged around by a prefix that has nothing to do with it.

### Patch Changes

- [#589](https://github.com/forinda/kick-js/pull/589) [`6c2121f`](https://github.com/forinda/kick-js/commit/6c2121f1fa7c90b3841459a168745b9651f7d137) Thanks [@forinda](https://github.com/forinda)! - Answer 413 / 415 for a rejected upload on Express, matching the other runtimes.
  
  `@FileUpload` enforces `maxSize` and `allowedTypes` through a different backend
  per engine — Multer under Express, `@fastify/multipart` under Fastify,
  `readMultipartFormData` under h3 — and only two of the three reported a
  violation as the client's:
  
  | upload          | express                                                                | fastify / h3                                   |
  | --------------- | ---------------------------------------------------------------------- | ---------------------------------------------- |
  | over `maxSize`  | **500** `MulterError: File too large`, with a Multer stack in the body | `413` `File big.txt exceeds the 16-byte limit` |
  | disallowed type | **500** `Error: File type text/plain is not allowed`                   | `415` `File type text/plain is not allowed`    |
  
  So an Express app told the client it had itself failed, for a file the client
  chose — and leaked a Multer stack trace doing it.
  
  Multer's `LIMIT_FILE_SIZE` is now translated to `HttpException(413)` and the
  type filter raises `HttpException(415)` directly, matching the messages
  `applyUploadConfig` already produced on the other engines.
  
  One difference remains and is documented rather than papered over: on a 413
  Express names the form **field** where the others name the **file**, because
  Multer's error carries no filename. Status and limit are identical.
  
  Found by running `@FileUpload` and route validation as a runtime matrix.
  Validation was already consistent across all three, including that the schema's
  transform reaches the handler and not just its check.

- [#580](https://github.com/forinda/kick-js/pull/580) [`494e94b`](https://github.com/forinda/kick-js/commit/494e94b7615f5352992c7f31ef02845e9d4f68fc) Thanks [@forinda](https://github.com/forinda)! - Warn when `@PreDestroy` is applied to a service it will never run on.
  
  `@PreDestroy` fires when a REQUEST scope closes. On a SINGLETON — the default
  scope — nothing closes, so the hook is inert. It was silently inert: no type
  error, no log, no startup check. The reported case was a Postgres pool never
  closed on shutdown, invisible in development and surfacing as connection
  exhaustion under repeated restarts and HMR reloads.
  
  The asymmetry is what makes it a trap. `@PostConstruct` DOES run for singletons,
  so the pair reads as init/teardown while one half quietly opts out based on a
  scope the author may never have considered.
  
  Applying `@PreDestroy` to a non-REQUEST service now logs once, naming the class,
  its scope, and the seam that does work:
  
  ```text
  kickjs: @PreDestroy on DatabaseService (singleton) will never run — that hook
  fires only when a REQUEST scope closes.
  For application-lifetime resources, release them from an adapter's shutdown()
  hook instead.
  ```
  
  The decorator's own documentation now says the same, since it previously
  described only the REQUEST case and left the singleton behaviour to be inferred.
  
  Deliberately a warning rather than running the hook on shutdown: making it fire
  is a behaviour change whose ordering, timeout and concurrency semantics have to
  match the adapter shutdown path, and an adapter's `shutdown()` already covers
  application-lifetime resources — the framework runs it on a real shutdown and on
  every HMR reload, time-boxed and concurrent.

- [#594](https://github.com/forinda/kick-js/pull/594) [`9a18bf4`](https://github.com/forinda/kick-js/commit/9a18bf4c0c03b6a07b15e62923db9d19aa750e05) Thanks [@forinda](https://github.com/forinda)! - `helmet()` options were half-inert, because the framework injected a second one.
  
  `bootstrap()` auto-injects `helmet()` with defaults unless `security.helmet` is
  `false`, and it did so **ahead of the user middleware array**. So an app that
  declared its own `helmet(...)` ran two of them, and the second could only ever
  overwrite a header — never drop one:
  
  ```ts
  bootstrap({ middleware: [helmet({ frameguard: false })] })
  // still: X-Frame-Options: DENY
  ```
  
  Every `false` option behaves this way — `frameguard: false`, `hsts: false`,
  `referrerPolicy: false`, `noSniff: false`. The option is accepted, type-checks,
  and silently does nothing, because the auto-injected pass already set the header
  and the user's pass merely declines to set it again. Disabling `frameguard` to
  allow embedding is the case that bites: the app looks configured and is not.
  
  `helmet()` now brands its handler with `Symbol.for('kick/http/helmet')`, and
  auto-injection stands down when it finds that brand in the declared middleware —
  so a declared helmet is the only one, and its options mean what they say.
  `security.helmet: false` still turns the automatic one off for an app that
  declares nothing.
  
  Read through the registry rather than an import, so the Application keeps the
  dynamic `import()` that lets the helmet module be absent.
  
  **The scaffolded template kept `helmet()`**, now with a comment saying what it is
  for. Reported as a no-op in the `rest` template ([#569](https://github.com/forinda/kick-js/issues/569)) — accurately: it sets the
  same headers the automatic one already set, so adding or removing that line
  changed no response. The measurement was right and the conclusion would have been
  wrong. It is not decoration, it is the configuration seam — and until this fix
  it was a seam that did not work.
  
  Guarded by two tests: an explicit `frameguard: false` removes the header, and a
  bare `helmet()` still emits exactly the same header set as none at all — the
  second being the reporter's own observation, kept so the template's line stays
  honest.

- [#586](https://github.com/forinda/kick-js/pull/586) [`76b56da`](https://github.com/forinda/kick-js/commit/76b56da564ad08a6e570210f0ff631948e9bc475) Thanks [@forinda](https://github.com/forinda)! - Fix the h3 runtime answering 200 for a malformed request body.
  
  The h3 runtime read bodies with `readBody(event).catch(() => undefined)`. That
  catch was there for the legitimate absent-body case, but it swallowed a PARSE
  failure just as readily — so broken JSON produced a **200**, with the handler
  running against `undefined`:
  
  | runtime | malformed JSON                                   |
  | ------- | ------------------------------------------------ |
  | express | `400 {"message":"Unexpected end of JSON input"}` |
  | fastify | `400 {"message":"Body is not valid JSON…"}`      |
  | h3      | `200 {"got":null}`                               |
  
  Worse than the wrong status: the client was told it succeeded, and the handler
  executed on data that never parsed — a create endpoint would write whatever its
  defaults were.
  
  The runtime now only skips the read when nothing was sent, deciding on
  `content-length` / `transfer-encoding` rather than on whether parsing threw.
  A body that is present but unparseable raises `HttpException.badRequest`, so all
  three runtimes answer 400.
  
  The content type has to be normalised for that to hold. `readBody` matches
  `application/json` **exactly**, so `application/json; charset=utf-8` — what most
  clients actually send — fell to its catch-all branch and parsed non-strictly,
  handing the handler a raw string rather than throwing. The runtime now strips
  parameters itself and asks for strict parsing when the media type is JSON.
  Deliberately not extended to `+json` types: Express does not parse those at all,
  so making h3 stricter there would be a different divergence rather than a fix.
  
  Covered by a matrix over all three: malformed JSON is rejected and the handler
  does not run, a well-formed body still works, and a request with no body at all
  still succeeds — that last one being why the original catch existed.
  
  The same comparison turned up a second h3 divergence, also fixed here. h3 routes
  every thrown value through `createError()`, which returns its own error with the
  original on `cause`, and that wrapper was handed to the shared error middleware.
  Express and Fastify hand it the original, so responses differed by runtime for
  the same thrown value:
  
  | thrown                                | express / fastify             | h3 (before)                                 |
  | ------------------------------------- | ----------------------------- | ------------------------------------------- |
  | `HttpException(418, 'I am a teapot')` | `{"message":"I am a teapot"}` | `{"message":"I am a teapot","requestId":…}` |
  | `new Error('kaboom')` → `error` field | `Error: kaboom`               | `Error: kaboom ← caused by Error: kaboom`   |
  
  `instanceof HttpException` failed against the wrapper, so an expected 4xx fell
  through to the generic branch and picked up a `requestId` the other runtimes
  omit for that case. The runtime now unwraps an `Error` cause before delegating.
  h3's own 404 carries no cause, so the not-found path is untouched.
  
  A parity suite pins the catch-all and error mapping on all three: unknown route
  under the prefix, unknown route at the root, known path with the wrong method,
  `HttpException` status and body, an unexpected throw naming the error once with
  a correlation id, and a working route.

- [#578](https://github.com/forinda/kick-js/pull/578) [`f21f01c`](https://github.com/forinda/kick-js/commit/f21f01c1466ef2de9ac2e7e32a209726e143263d) Thanks [@forinda](https://github.com/forinda)! - Fix `/health/ready` returning 500 on every non-Express runtime.
  
  The built-in health routes used `ctx.res.status(code).json(body)` in three of
  their four branches. `ctx.res` is the ENGINE-NATIVE response: under Fastify it
  is a `FastifyReply`, which has `.status()` but no `.json()`, so those branches
  threw `TypeError: ctx.res.status(...).json is not a function` and the error
  handler answered 500.
  
  Readiness probes therefore failed permanently on Fastify — a pod never becomes
  ready, which blocks a deployment rather than degrading it. Both draining
  branches had the same defect, and they fire during the shutdown window they
  exist to cover.
  
  It stayed invisible because the one branch that used the neutral `ctx.json()`
  is the happy path of `/health/live` — exactly what a smoke test curls.
  
  All four branches now `return reply(status, body)`. Both runtimes route a
  handler's return value through `applyHandlerResult`, so this carries the status
  without touching the engine-native response at all — and it is the same
  return-style the framework tells adopters to use, rather than a second way of
  doing the same thing.
  
  Covered by a runtime matrix over the built-in routes — ready, degraded, a
  rejecting adapter check, and both draining paths, on Express and Fastify. The
  matrix needs `createTestApp`'s `runtime` option, whose absence is plausibly why
  this was never caught.

- [#573](https://github.com/forinda/kick-js/pull/573) [`2e6f981`](https://github.com/forinda/kick-js/commit/2e6f981cd6d79900970c0d6033d0b563d04beaa0) Thanks [@forinda](https://github.com/forinda)! - Export `LoggedRequest` / `LoggedResponse` so the documented middleware layout compiles.
  
  `requestLogger()` types its handler with these two interfaces, and they were
  module-private. The documented "keep `src/index.ts` thin" layout builds the
  middleware array in `src/middleware/index.ts` and exports it with an inferred
  type — which a dependant cannot name:
  
  ```
  error TS4023: Exported variable 'middleware' has or is using name 'LoggedRequest'
  from external module ".../dist/request-logger-D_pf4xzE" but cannot be named.
  ```
  
  So the recommended project layout walked straight into a compile error, and the
  workaround was to annotate with `MiddlewareEntry[]` rather than infer.
  
  Both interfaces are now exported from the package entry. They stay structural
  rather than Express's `Request`/`Response` on purpose: the Fastify and h3
  runtimes pass a raw Node request, which has `url` but no `path`.
  
  Sibling of the TS4058 leak in [#235](https://github.com/forinda/kick-js/issues/235) — same class, different symbol. Guarded the
  same way, by emitting a declaration from a consumer that resolves the built
  `.d.mts` by name. That fixture now lives inside the package rather than
  `tmpdir()`: from `/tmp` the array trips `TS2883` on Express's own
  `ParamsDictionary` first, so the case under test was never reached.

- [#588](https://github.com/forinda/kick-js/pull/588) [`62c55ff`](https://github.com/forinda/kick-js/commit/62c55ffe3dba4404ee3f517ecee028ad53317e86) Thanks [@forinda](https://github.com/forinda)! - Fix `csrf`, `rateLimit` and `session` breaking on Fastify and h3.
  
  Connect middleware receives an Express response under Express and a raw
  `ServerResponse` under Fastify and h3. Three shipped middlewares reached for
  Express-only conveniences on it:
  
  | middleware  | call                  | effect on Fastify / h3                                                                                                 |
  | ----------- | --------------------- | ---------------------------------------------------------------------------------------------------------------------- |
  | `csrf`      | `res.cookie()`        | threw before any check ran, so **every request became a 500** — including the safe methods it is meant to wave through |
  | `rateLimit` | `res.status().json()` | threw once the limit was hit, and the throw left the request **hanging** instead of answering 429                      |
  | `session`   | `res.cookie()`        | threw on every response issuing a session, so no cookie was ever set                                                   |
  
  `csrf` is the worst of the three: an app that mounted it on Fastify or h3 served
  500 for everything, which is a hard failure rather than a quiet one — but
  `session` failed quietly, and every visitor looked new.
  
  `csrf` had a second, worse problem on the request side: it read the token from
  `req.cookies`, which only an upstream cookie parser populates. Fastify and h3
  never have one, and Express only does if the app mounts `cookie-parser` — so the
  middleware could not see the cookie it had just issued, minted a fresh token on
  every request, and compared the submitted header against that new value. **The
  double-submit flow could never succeed on any runtime**, which the "no token →
  403" test could not show because a rejection is what it expected either way.
  
  Cookies are now read through a shared `readCookies`, which falls back to parsing
  the `Cookie` header — the same fallback `session` already had, now shared rather
  than duplicated.
  
  All three now go through `setCookie` / `sendJson` helpers that take the Express
  path when it exists — so behaviour under Express is unchanged — and fall back to
  `Set-Cookie` and the Node response primitives otherwise.
  
  Found by running the middleware suites as a runtime matrix rather than against
  Express alone. The existing "engine-neutral" tests check the helpers
  (`resolveClientIp`, `resolvePathname`) in isolation; they never mount a
  middleware on an engine, which is why this survived.

- [#584](https://github.com/forinda/kick-js/pull/584) [`9d160a9`](https://github.com/forinda/kick-js/commit/9d160a919d42be3437a5d0bb22ae62097e525588) Thanks [@forinda](https://github.com/forinda)! - Accept a `defineModule()` factory passed uninvoked.
  
  A module factory and a module class are both functions, so `typeof` cannot tell
  them apart. Passing the factory bare reached `new factory()` and died with:
  
  ```text
  TypeError: entry is not a constructor
  ```
  
  naming neither the offending module nor the fix. It is easy to hit because the
  class form _does_ take the bare name, so the two styles read as
  interchangeable — and the scaffolded test guidance showed the class form even
  in projects the generator emits as `define`.
  
  A factory carries a frozen `definition` and a `scoped` helper, neither of which
  a class has, so the two are distinguishable with certainty.
  
  The bare form is accepted **only for a module that takes no configuration**,
  where calling the factory with no arguments produces exactly what `Module()`
  would — equivalent rather than lenient.
  
  A configurable module still refuses it, because there the two are not
  equivalent in intent: the bare name silently selects the defaults, so an author
  who meant `TenantModule({ region })` would get a running app wired the wrong
  way with nothing said. That is the failure mode this change exists to remove,
  so it stays loud — now with a message that names the module and both correct
  spellings:
  
  ```text
  bootstrap: module `TenantModule` takes configuration, so it must be invoked.
    Write `TenantModule()` for its defaults, or `TenantModule({ … })` to configure it.
    Passing it bare would have silently selected the defaults.
  ```
  
  `AppModuleEntry` includes the factory form, so the bare name type-checks
  without a cast.
  
  Entry validation was also restructured. Construction happens outside any catch:
  wrapping it meant a module whose own constructor threw came back reported as
  "not a module class", hiding the real error and sending the reader somewhere
  else entirely. Constructibility is checked first without invoking anything, and
  the constructed value is checked for `routes()` — a plain `function Foo() {}`
  is constructible and returns `{}`, so it used to slip past the diagnostic and
  fail later inside the framework, far from the entry that caused it.

- [#606](https://github.com/forinda/kick-js/pull/606) [`168f4cf`](https://github.com/forinda/kick-js/commit/168f4cfa4d93022be142dacb87e4efeabeafbd02) Thanks [@forinda](https://github.com/forinda)! - Fix the web entry answering 200 for a malformed request body.
  
  `h3WebRuntime` — the `./web` entry for edge, Bun and Deno — read JSON bodies
  with `request.json().catch(() => undefined)`. That catch cannot tell an
  **absent** body from an **unparseable** one, so broken JSON produced a **200**
  with the handler running against `undefined`.
  
  It is the same defect [#586](https://github.com/forinda/kick-js/issues/586) removed from the node h3 runtime. That fix did not
  reach here, because the web entry has its own body-reading path and the runtime
  matrix in `body-parse-errors.test.ts` covers express / fastify / h3 but not this
  entry — which is exactly why it survived.
  
  Worse than the wrong status: the client is told it succeeded and the handler
  executes on data that never parsed, so a create endpoint writes whatever its
  defaults are. On the entry used for edge deployments, where it is least likely
  to be noticed.
  
  The body is now read once as text, and the decision comes from the request
  rather than from whether parsing threw:
  
  - no body, or an empty one, reads as **absent** — `ctx.body` stays undefined and
    the request succeeds, which is the case the original catch existed for and the
    same call the node runtime makes on `content-length: 0`
  - a body that is present but unparseable raises `HttpException.badRequest`, so
    all four runtimes answer 400
  
  The parse failure is held rather than thrown at the point of discovery: the
  response driver does not exist yet there, so throwing escaped the route and
  surfaced as a 500. It is rethrown as the pipeline's first act, where the
  existing error path maps it.
  
  Two behaviour changes ride along, both toward parity with the node runtime: a
  failed `x-www-form-urlencoded` read now leaves `ctx.body` undefined rather than
  `{}`, and an empty body of any type reads as absent rather than as an empty
  object.
  
  Covered by two tests on the web runtime — malformed JSON is rejected and the
  handler does not run, and a POST with no body at all still succeeds.
  
  Closes [#605](https://github.com/forinda/kick-js/issues/605)
- Updated dependencies [[`bfb9319`](https://github.com/forinda/kick-js/commit/bfb9319d0b9d66c80d874352e93f7c9afcbef4ab)]:
  - @forinda/kickjs-schema@0.1.4

## 7.4.0

### Minor Changes

- [#537](https://github.com/forinda/kick-js/pull/537) [`166e3ee`](https://github.com/forinda/kick-js/commit/166e3ee69f7711a39deb74677dbedaac1ddbb715) Thanks [@forinda](https://github.com/forinda)! - `defaultVersion: false` opts out of URL versioning
  
  `bootstrap({ defaultVersion: false })` drops the `/v{n}` segment, so modules
  mount at `/{apiPrefix}/{path}` — `/api/todos` instead of `/api/v1/todos`. Pair
  it with `apiPrefix: ''` to mount at the root. `createWebApp` accepts the same
  option.
  
  A module's own `version` still wins over the app default in both directions:
  an unversioned app can carry a versioned module (`version: 2`), and a
  versioned app can carry an unversioned one (`version: false`) — useful for a
  webhook or health surface a third party has hardcoded.
  
  Purely additive; the default stays `1`.

## 7.3.0

### Minor Changes

- [#528](https://github.com/forinda/kick-js/pull/528) [`3c83390`](https://github.com/forinda/kick-js/commit/3c8339046188ae418152b1a11bd48894aa87f941) Thanks [@forinda](https://github.com/forinda)! - Add `reply.ok(body)` — the 200 sugar alongside `reply.created` / `reply.accepted` / `reply.noContent`.
  
  A bare `return body` already sends 200, but handlers that mix statuses ended up
  half-wrapped and half-bare. `reply.ok(body)` lets every branch read the same way
  and carries `Reply<200, T>` through response inference exactly like the others.

## 7.2.0

### Minor Changes

- [#523](https://github.com/forinda/kick-js/pull/523) [`68566a3`](https://github.com/forinda/kick-js/commit/68566a3bfb82bd2bb7ceb9230a0a75c040caa886) Thanks [@forinda](https://github.com/forinda)! - Deprecate `defineAugmentation`.

  It existed to publish a typegen catalogue of augmentable interfaces, from when
  Context Contributors were still settling and adopters needed to discover what
  could be augmented. Contributors are a stable typed API now, so the catalogue
  buys nothing while costing a second call that has to be kept in step with the
  `declare module` block — and which never contributed a single type. Forgetting
  one of the pair was itself a documented footgun.

  Nothing breaks. `kick typegen` still discovers the call and still writes the
  catalogue. Drop it and keep the `declare module '@forinda/kickjs'` block, which
  is what actually types `ctx.get(...)`.

  Verified against the real pipeline rather than the docstring: a call emits one
  empty marker interface in `.kickjs/types/kick__augmentations.d.ts` —

  ```ts
  export interface ContextMetaAugmentation {}
  ```

  with the description and example as its JSDoc and a `@see` to the call site.
  The interface is empty and unreferenced, so nothing consumes it at type level.

  That check also turned up the catalogue's filename being wrong in five places —
  the JSDoc, both public guides, and two inline comments all still named the
  legacy `augmentations.d.ts` rather than the `kick__augmentations.d.ts` the
  plugin has been writing. Corrected, and both guides now carry the deprecation.

  The scaffolded contributor skill no longer teaches it, and the two deny-list
  entries that policed the "keep both in sync" rule now point at the
  `declare module` block instead.

## 7.1.1

### Patch Changes

- [#520](https://github.com/forinda/kick-js/pull/520) [`0c7e5e0`](https://github.com/forinda/kick-js/commit/0c7e5e0cff311467dd56fa5c3a02a173e3849b84) Thanks [@forinda](https://github.com/forinda)! - Time-box each adapter and plugin `shutdown()` hook so one that never settles
  cannot wedge an HMR reload, and log an error when a hook closes the shared dev
  server.

  `shutdown()` awaited an unbounded `Promise.allSettled` over every hook. A hook
  with no path to settle hung the teardown forever. Since adapter teardown now
  runs on every reload, that turned one misbehaving adapter into a dev server
  that stopped rebuilding after the first save — with no error explaining why.

  The trigger in the wild was a socket.io adapter calling `io.close(cb)`. Two
  distinct traps, both fatal here:

  - `io.close()` closes the HTTP server socket.io was constructed with. In dev
    that is the Vite server, and nothing rebinds it — every later request is
    ECONNREFUSED and the process stays alive, so it reads as a hang rather than
    a crash.
  - Its callback fires only once every client disconnects, so a single open
    browser tab meant the promise never resolved.

  Each hook now gets its own budget: `shutdownTimeout` on a real shutdown, or
  `min(shutdownTimeout, 5s)` on a reload — nobody should wait 30s per save. A
  hook that overruns is logged by name and skipped, and the remaining hooks
  still run, so one wedged adapter no longer costs its neighbours their
  teardown.

  A reload that ends with the shared server no longer listening now logs an
  explicit error naming the cause, instead of failing silently.

  Documents the rule this exposed: `shutdown()` runs on every HMR reload, and an
  adapter or plugin must release only what it owns — never the shared HTTP
  server. Covered in the adapter and plugin guides, the `AppAdapter` /
  `KickPlugin` type docs, and both generator scaffolds, which previously said
  `shutdown()` runs on SIGINT/SIGTERM only.

## 7.1.0

### Minor Changes

- [#518](https://github.com/forinda/kick-js/pull/518) [`b2669ed`](https://github.com/forinda/kick-js/commit/b2669edb63be20f68a55baccd91680e41303b632) Thanks [@forinda](https://github.com/forinda)! - Add `ctx.ip` and `ctx.redirect()` — engine-neutral versions of two Express-only patterns

  The guide reached for `ctx.req.ip` and `ctx.res.redirect()` because there was
  nothing neutral to use. Both are engine-native: `req.ip` is Express-only, and
  `res.redirect()` exists on Express and Fastify but not h3. Documentation had to
  carry "this breaks on X" caveats instead of showing portable code.

  **`ctx.ip`** resolves `req.ip` → `socket.remoteAddress` → forwarded headers. It prefers the address the runtime computed — Express derives `req.ip`
  from `trust proxy`, Fastify from `trustProxy` — because raw forwarded headers
  are client-**spoofable** on deployments that do not normalize them. It falls back
  to the node socket address next, and consults `cf-connecting-ip` /
  `x-forwarded-for` / `x-real-ip` only when neither exists (notably the web/edge
  entry) — a spoofable header must never outrank a real connection address.

  That resolution already existed inside the rate-limit guard; it now lives on the
  context and the guard reuses it rather than keeping a second copy.

  **`ctx.redirect(url, status = 302)`** writes the status and `Location` header
  through the runtime response surface, so it works everywhere. Its docblock warns
  against passing an unvalidated user-supplied URL — an attacker-controlled
  destination is an open redirect.

  Sweeping the same pattern turned up three shipped middlewares reading Express-only
  members, all of which receive the RAW node request under Fastify and h3:

  - **`rateLimit`** keyed every caller as its `'127.0.0.1'` fallback, because
    `req.ip` is undefined there — a single shared bucket, so one client could
    exhaust the limit for everyone. It now resolves the address the same way
    `ctx.ip` does.
  - **`csrf`** matched `ignorePaths` against `req.path`, which is undefined, so
    `has(undefined)` never matched and configured exemptions were silently dead.
    (It failed closed, so CSRF stayed enforced — the feature simply did nothing.)
  - **`requestLogger`** THREW `Cannot read properties of undefined (reading
'startsWith')` on every request once any `skip` prefix was configured, and
    logged `GET undefined 200 12ms` otherwise.

  The resolution lives in one place (`http/client-ip.ts`) rather than a fourth
  copy drifting from the others.

  The socket is consulted **before** forwarded headers. A raw Fastify or h3 request
  has no `req.ip`, so reading `x-forwarded-for` first let a direct client vary the
  header per request and land in a fresh rate-limit bucket each time, evading the
  limit entirely. Headers are used only where there is no socket at all — the
  web/edge entry. Behind a real proxy, configure the runtime's trust-proxy setting
  so `req.ip` answers rather than relying on an unverified header.

- [#518](https://github.com/forinda/kick-js/pull/518) [`7d16ebd`](https://github.com/forinda/kick-js/commit/7d16ebd13911c547bcdd86954828c8b640e4ea12) Thanks [@forinda](https://github.com/forinda)! - `onError` / `onNotFound`: document what each runtime actually passes

  The docblock called `onError` "the standard Express error-handling signature".
  That holds on exactly one of the three runtimes:

  |         | `req`            | `res`             | `next`      |
  | ------- | ---------------- | ----------------- | ----------- |
  | Express | native `Request` | native `Response` | real `next` |
  | Fastify | `request.raw`    | reply driver      | **no-op**   |
  | h3      | `event.node.req` | response driver   | no-op       |

  Two consequences that were undocumented and bite silently:

  - **`next(err)` does nothing on Fastify and h3.** It is bound to an inert
    function (`const NOOP_NEXT = (): void => {}`), so a handler that delegates to
    the default handler drops the error instead.
  - **Express-only request members are `undefined` elsewhere.** A handler reading
    `req.originalUrl` — as the shipped example did — logs `undefined` on two of
    three engines.

  `res` is now typed `RuntimeResponse` rather than `any`, which is what every
  engine genuinely provides (`status`, `json`, `send`, `setHeader`, `render`,
  `writeHead`, `end`); Express's own `Response` satisfies it. `next` is typed
  `(err?: unknown) => void`. `req` stays permissive because it genuinely differs
  per engine, and the docblock now says how.

  A handler using Express-only _response_ members (`res.locals`, and anything
  outside `RuntimeResponse`) will now fail to compile. That is the point: those
  members are absent at runtime on Fastify and h3.

- [#514](https://github.com/forinda/kick-js/pull/514) [`d0f62bf`](https://github.com/forinda/kick-js/commit/d0f62bf7ea049f072bbcac77d7042de0f2166784) Thanks [@forinda](https://github.com/forinda)! - `ctx.paginate()` returns its payload, so response inference is exact

  `paginate` ended with `return this.json(response)`, handing back the engine's
  `RuntimeResponse`. The documented usage is `return ctx.paginate(...)`, so
  typegen emitted `response: RuntimeResponse` into `KickRoutes[...].response` and
  `@forinda/kickjs-client` offered `.status()` / `.setHeader()` where the caller
  expected `data` and `meta`.

  It now sends as before **and** returns the payload, typed
  `Promise<PaginatedResponse<T>>`. That routes it through the same return-value
  inference that already handles `return user` and `return reply(201, user)`,
  rather than adding a second mechanism beside `reply`. Handlers that call
  `paginate` without returning it still respond — the runtimes only auto-send a
  returned value when nothing was written (`if (!res.headersSent)`), so there is
  no double send.

  `InferHandlerResponse` also maps a bare `RuntimeResponse` to `unknown`. A
  handler ending `return ctx.json(user)` previously emitted the engine response
  object into client types — confidently wrong rather than merely imprecise, and
  contradicting typegen's own comment that imperative handlers "degrade to
  unknown". They now do. To carry a payload type, return the value or wrap it
  with `reply`.

### Patch Changes

- [#517](https://github.com/forinda/kick-js/pull/517) [`2acc2e9`](https://github.com/forinda/kick-js/commit/2acc2e92344a3c25acabbcf1de781478255f62cf) Thanks [@forinda](https://github.com/forinda)! - Generated guards, middleware, and the default error handler stop assuming Express

  Three places emitted or ran Express-only code under a framework that advertises
  a pluggable engine. All three were invisible because the default runtime is
  Express.

  **`kick g middleware`** emitted `import type { Request, Response, NextFunction }
from 'express'`. A Fastify or h3 scaffold has neither `express` nor
  `@types/express` — it installs `fastify` + `@fastify/middie` — so that was a
  compile error on a freshly generated file. Now typed from `node:http`, which is
  what the connect-style handler actually receives on every engine.

  **`kick g guard`** emitted `ctx.res.status(401).json(...)`. `ctx.res` is the
  ENGINE-NATIVE response: `FastifyReply` has no `.json()` (verified against
  Fastify's own types) and h3's event has no `.status()`. Now uses
  `ctx.problem.unauthorized({ detail })` — RFC 9457, engine-neutral, and what the
  error-branch guidance in the controllers guide already teaches.

  **The default `errorHandler()`** read `req.originalUrl`, which only Express
  adds. Fastify and h3 pass `request.raw`, so every error logged
  `GET undefined — <error>`: the path silently dropped from the one line meant to
  identify the failing request. It now falls back to `req.url`, and both it and
  `notFoundHandler()` are typed from node / `RuntimeResponse` rather than Express.

- [#519](https://github.com/forinda/kick-js/pull/519) [`2f3a453`](https://github.com/forinda/kick-js/commit/2f3a453f1ca40972e202ad6ea6ef612dd505f0f1) Thanks [@forinda](https://github.com/forinda)! - Dispose the previous app on HMR rebuild instead of leaking it

  `bootstrap()` keeps the live app on `globalThis.__app`, and the reload path
  already tested for it — then replaced it without tearing it down:

  ```ts
  if (g.__app) {
    const freshApp = new Application(options);
    g.__app = freshApp; // old one dropped, still running
  }
  ```

  `shutdown()` ran only from the `SIGINT` / `SIGTERM` handler, so in a dev session
  every save added another live adapter set on top of the last.

  Seen in production dev environments as a single API process holding several
  Kafka consumer-group members. On a single-partition topic only one member can
  hold the assignment, and it was a leaked consumer from an earlier reload wired
  to nothing — so queued jobs silently stopped being processed, and the group had
  never committed an offset. The same leak put two socket.io servers on one HTTP
  server, crashing `handleUpgrade()`.

  `Application.shutdown()` gains `{ closeServer?: boolean }`, and the reload path
  passes `false`. That distinction is load-bearing: in dev the HTTP server is
  shared across rebuilds via `globalThis.__kickjs_httpServer`, so a full shutdown
  would close the listening socket and kill HMR on the first save. Adapters,
  plugins, and disposables are torn down; the socket stays up. In-flight draining
  is skipped too — the server keeps serving, so there is nothing to drain toward.

  Teardown failures are logged rather than thrown, so one broken adapter cannot
  leave the dev server with no app at all.

  Plugins are torn down alongside adapters — `shutdown()` step 3 always ran both,
  so a plugin holding a timer or connection leaked identically.

  Docs: the HMR guide previously listed database pools, Redis clients, and the
  Socket.IO server as _preserved across HMR_. They were not preserved so much as
  abandoned, which is the bug. They are now rebuilt, and the guide says so, along
  with what an adapter must do to be restartable — release the handle **and clear
  the reference**, since the same instance is often mounted again.

## 7.0.0

### Major Changes

- [#511](https://github.com/forinda/kick-js/pull/511) [`6afe1e2`](https://github.com/forinda/kick-js/commit/6afe1e2b99f9ef40ee2eb3a5bcc4d1e633401a24) Thanks [@forinda](https://github.com/forinda)! - SpaAdapter: engine-agnostic, declarative, and three fallback bugs fixed

  **The documented usage did not work.** `docs/guide/spa.md` has always shown
  `SpaAdapter({ ... })`, but the export was a class — so following the guide threw
  `TypeError: Class constructor SpaAdapter cannot be invoked without 'new'`. It is
  now a `defineAdapter()` factory, matching both the docs and `ViewAdapter`, which
  made the same move in v4. If you were calling `new SpaAdapter({...})`, drop the
  `new`.

  **It was Express-only.** The adapter reached for `express.static`, `req.path`,
  and `res.send` — none of which exist under Fastify or h3 — so on those runtimes
  it silently served nothing while the framework advertises a pluggable engine. It
  now uses the engine-agnostic `http.serveStatic()` / `http.use()` surface and
  reads the path from `req.url`, so it works under all three.

  **Three fallback bugs, none previously covered by a test:**

  | Request                                   | Before | After             |
  | ----------------------------------------- | ------ | ----------------- |
  | `GET /users/john.doe`                     | 404    | `index.html`      |
  | `HEAD /dashboard`                         | 404    | 200, headers only |
  | `GET /apidocs` (with `apiPrefix: '/api'`) | 404    | `index.html`      |

  The dot rule is replaced by content negotiation. The fallback fires for
  `GET`/`HEAD` requests that accept HTML, parsed as media ranges with q-values and
  RFC 9110 §12.5.1 specificity: `text/*` is honoured, an exact `text/html;q=0`
  overrides a permissive wildcard, and a bare `*/*` never counts at any q — assets
  are fetched that way, and treating it as a document request is what returns HTML
  for a missing script. `alwaysFallback: true` skips the check entirely for
  non-browser clients. Prefix matching is segment-aware.

  **Cache headers.** Applied only to paths the static layer will actually serve,
  so a missing asset's 404 is no longer labelled `max-age=31536000, immutable`, and
  a path resolving to a directory with an `index.html` — most importantly `/`
  itself — gets `indexCacheControl` rather than falling through to the static
  layer's default (`public, max-age=0` under Express).

  Classification touches the filesystem **zero** times per request: the build
  directory is static and already snapshotted at mount (where `index.html` is
  read), so the file list is captured there and lookup is a `Set.has`. Membership
  of that snapshot is also the containment guard, so traversal is rejected
  inherently rather than by a prefix comparison. The snapshot walks with
  `readdirSync(dir, { withFileTypes: true })` only — the `recursive` option (Node
  20.1) and `Dirent.parentPath` (20.12) are both newer than the declared
  `node >=20.0`, and the `Dirent.path` alias they replaced is already gone on Node
  24, so no single spelling covers the supported range.

  `clientDir` resolves from `process.cwd()` as before, falling back to the entry
  script's package root when that misses — `node server/dist/index.js` launched
  from a monorepo root previously resolved `../web/dist` against the root, found
  nothing, and served no SPA. Both candidates are existence-checked, so it can
  never silently pick a directory that is not there. An absolute `clientDir` is
  normalised, since a trailing slash or a `.`/`..` segment made the containment
  check never match and silently dropped every cache header.

  Adds 40 tests — the adapter previously had none despite being public API with
  its own export path.

## 6.7.0

### Minor Changes

- [#509](https://github.com/forinda/kick-js/pull/509) [`778573b`](https://github.com/forinda/kick-js/commit/778573b1e2d23debbb5707e3260998f787ec572a) Thanks [@forinda](https://github.com/forinda)! - Narrow every key-taking surface to the declared `ContextMeta` / `ContextKeys` keys

  Augmenting `ContextMeta` narrowed `dependsOn` and nothing else. `key` on a
  contributor spec, `ctx.get`, `ctx.set`, `ctx.require` and `getRequestValue` were
  all `K extends string`, so in a fully augmented app a typo'd key still compiled
  and failed at runtime — or silently read `undefined`.

  The two questions are different and only one was being asked:

  - `TKeys` — "does **this route** carry the key?" `get` deliberately stays loose
    here, because claiming presence wrongly fails open.
  - `ContextMetaKey` — "does this key exist in the app **at all**?" An undeclared
    key here is a typo, not a maybe-absent value.

  All key positions now use `ContextMetaKey`. Value types were already correct and
  are unchanged: `ctx.get('user')` is `User | undefined`, `ctx.require('user')` is
  `User`, and a key registered only in `ContextKeys` still reads as `unknown`.

  `ContextMetaKey` moved next to the registries it reads in `execution-context`,
  so that module can constrain `get`/`set` without a circular import. It is still
  re-exported from `context-decorator`, so existing imports are unaffected.

  Framework-internal positions that also said `string` — `AnyContributorRegistration`,
  `RequestContext<TKeys>`, the typegen fallback, and `runContributor` in
  `@forinda/kickjs-testing` — moved with them. Those were latent: they stopped
  satisfying the constraint the moment any consumer augmented `ContextMeta`.

  **Back-compat:** with no augmentation `ContextMetaKey` _is_ `string`, so nothing
  changes. Augmented apps get compile errors where they previously had silent
  typos — which is the point of augmenting.

### Patch Changes

- [#509](https://github.com/forinda/kick-js/pull/509) [`d2d4e80`](https://github.com/forinda/kick-js/commit/d2d4e805f13db0dcf296d37e84aaaedce6651b51) Thanks [@forinda](https://github.com/forinda)! - Export the concrete types `ContextDecorator` resolves to, so generated contributors typecheck

  `ContextDecorator` was exported, but the two interfaces it resolves to —
  `ContextDecoratorWithDefaults` and `ContextDecoratorRequiringParams` — were not,
  nor were the `MissingParamKeys` / `CallSiteParams` helpers in their public
  positions.

  `defineContextDecorator()` infers one of those concrete interfaces, so the
  ordinary consumer pattern

  ```ts
  export const Tenant = defineContextDecorator({ ... })
  ```

  made TypeScript emit a declaration for a type it had no import path to:

  ```text
  TS4023: Exported variable 'Tenant' has or is using name
  'ContextDecoratorWithDefaults' from external module … but cannot be named
  ```

  Every file `kick g contributor` produces is exactly that shape, so all of them
  failed `tsc --noEmit` in a scaffolded app while the framework's own build stayed
  green — same-project types are always nameable, which is why this only appeared
  downstream.

  Type-only change; no runtime behaviour is affected.

## 6.6.1

### Patch Changes

- [#507](https://github.com/forinda/kick-js/pull/507) [`59941b6`](https://github.com/forinda/kick-js/commit/59941b66c46aa4a228427df18e25f25747dd47c6) Thanks [@forinda](https://github.com/forinda)! - Fix: `VITEST` no longer loses to a non-test `NODE_ENV` when selecting env files

  Two predicates disagreed about what a test run is. File selection used
  `NODE_ENV ?? (VITEST ? 'test' : 'development')`, so an explicitly-set
  `NODE_ENV=development` always won — but the backfill warning was gated on a
  separate check that counts `VITEST` on its own.

  The result was the worst of both: a vitest run with `NODE_ENV=development`
  exported (a shell profile, a CI image) skipped the `.env.test` sitting right
  there, loaded the developer's `.env`, and then printed a warning telling the
  user to create the very file it had just ignored. The alarm without the
  protection.

  `VITEST` now outranks a non-test `NODE_ENV` for file selection, so the two
  agree. Only affects runs that set `NODE_ENV` to something other than `test`
  while under a test runner; everything else resolves exactly as before. To point
  a suite at another mode's files deliberately, name them with `KICKJS_ENV_FILE`.

## 6.6.0

### Minor Changes

- [#500](https://github.com/forinda/kick-js/pull/500) [`567e234`](https://github.com/forinda/kick-js/commit/567e234d8812678c30ad4c9cc71e130794c5780d) Thanks [@forinda](https://github.com/forinda)! - Read `.env.test` instead of `.env` under a test run, so development env stops leaking into tests

  KickJS loads dotenv as an import-time side effect with `override: false`. That
  protects vars the test runner already pinned, but every var it _didn't_ pin was
  silently backfilled from the developer's `.env` — so a suite could pin its
  database URL and still reach live development services through the vars it
  forgot, with nothing in the output saying so.

  Env files now follow the cascade Vite popularised, where a mode-specific file
  outranks every generic one (`[mode]` is `NODE_ENV`):

  ```text
  .env.[mode].local  >  .env.[mode]  >  .env.local  >  .env
  ```

  Vars already in `process.env` still outrank all four, as before.

  **Test mode is the deliberate exception.** When the mode is `test` and a
  `.env.test` / `.env.test.local` exists, those are read and the generic `.env` /
  `.env.local` are **not** — no layering, no fallback. Falling through is the
  leak, and `.env.local` is excluded for the same reason: it holds one
  developer's machine setup. `development` and `production` cascade normally,
  where layering is expected and there is no dev-resource-in-a-test failure mode.

  `KICKJS_ENV_FILE` replaces the cascade entirely — a comma-separated file list,
  highest precedence first (`.env.ci,.env.shared`), or `off` to skip dotenv.

  Apps with no mode files keep their exact current behaviour, plus a one-time
  stderr warning under a test run naming what got backfilled.

  Also fixed: `reloadEnv()` used an inline `dotenv.config()` that always read
  `.env`, so an HMR reload could clobber pinned `.env.test` values; it now routes
  through the same resolver as boot. And `resetEnvCache()` left
  `Container._envResolver` installed over a null cache, making `@Value()` reads
  indistinguishable from an unset key — it is now cleared.

## 6.5.1

### Patch Changes

- [#489](https://github.com/forinda/kick-js/pull/489) [`6c59d24`](https://github.com/forinda/kick-js/commit/6c59d241dc69206673b656f4c86e1a2a413c9039) Thanks [@forinda](https://github.com/forinda)! - Fix `ctx.html()` sending a malformed `Content-Type` on the Fastify and h3 runtimes.

  `ctx.html()` passed the `'html'` **shorthand** to the response driver's `type()`. That is an Express affordance — `res.type()` runs the value through a MIME lookup and produces `text/html; charset=utf-8`. The Fastify and h3 drivers forward the string verbatim to `reply.type()` / `setHeader('content-type', …)`, so those engines were putting a literal, invalid `Content-Type: html` on the wire.

  Express was always correct; Fastify and h3 were not. It went unnoticed because the conformance assertion was `toMatch(/html/)`, which the bogus `html` header satisfies. Fastify 5.10.0 began normalising the invalid value to `text/plain; charset=utf-8`, which is what finally surfaced it.

  `ctx.html()` now passes the full MIME type. Output on Express is unchanged, and Fastify and h3 emit `text/html; charset=utf-8` like they always should have. The conformance assertion is anchored to `/^text\/html\b/` so the loose form cannot hide a regression again.

  If you serve HTML from a Fastify or h3 app, browsers were receiving an unrecognised content type — most render it as plain text. No action needed beyond upgrading.

## 6.5.0

### Minor Changes

- [#478](https://github.com/forinda/kick-js/pull/478) [`139c5dd`](https://github.com/forinda/kick-js/commit/139c5dd94346ca2e65d32ad5b2e366cbeae7e6c6) Thanks [@forinda](https://github.com/forinda)! - Close the gap between what context decorators guarantee and what the type system knows, and fix two checks that reported the wrong thing.

  **`ctx.require(key)`** — reads a value a contributor is expected to have produced and throws `MissingContextValueError` (naming the key and route) when it hasn't. `ctx.get(key)` returns `T | undefined` for every key, so consuming a guaranteed value meant `ctx.get(key)!` — an assertion that compiles whether or not the producing decorator is applied to the route. On an authorization value that fails open and silently. `require()` returns `Exclude<MetaValue<K>, undefined>`, so the `!` goes away too. `null` still counts as present — only `undefined` throws, which is why the return type excludes `undefined` rather than using `NonNullable`.

  Compile-time narrowing (making a dropped decorator a `tsc` error) needs per-route context-key unions from typegen and is deferred — the design is recorded in `architecture.md` §20.14.

  **Required params are enforced at the call site.** A required field of `P` with no `paramDefaults` entry must now be supplied wherever the decorator is applied; the bare `@Foo` form, `@Foo()`, and `.registration` are compile errors for such a decorator. Previously `paramDefaults` was the only way to satisfy a required field, which pushed adopters into inventing placeholder defaults (`action: 'settings:read'` on a permission contributor every call site overrides) — and a route that then forgot the argument silently gated on the placeholder. The new optional `requiredParams: ['action']` enforces the same rule at runtime for plain-JS and `as any` call sites.

  **`kick typegen --check` actually fails now.** The wrapper that keeps a transiently-broken plugin from crashing `kick dev` was also catching the deliberate drift error, downgrading it to a `console.warn("… skipped")` and returning an empty result set — so the command exited 0 on drift, for every plugin, since the flag was introduced. Drift now propagates as `TypegenDriftError` listing every stale file in one pass, and a plugin that fails to generate under `--check` fails the gate instead of passing on "keeping previous output".

  **`kick doctor` no longer false-alarms on extended tsconfigs.** The loader followed exactly one level of `extends`, only when it was a string, resolved relative paths against the project root rather than the extending file, looked for bare specifiers only in the project's own `node_modules`, and parsed parent configs as strict JSON. Any one of those made a project that sets `experimentalDecorators` / `emitDecoratorMetadata` in a shared base config get told it was missing them — and lean per-package configs in a monorepo hit all of them. Now: chains of any depth, array `extends` (TS 5.0+), `node_modules` lookup walking up the tree (pnpm hoisting), directory specifiers resolving to `tsconfig.json`, and JSONC parsing (comments and trailing commas) throughout. A tsconfig that exists but can't be parsed now reports as unreadable rather than as missing.

  **Agent docs and the contributor scaffold teach the full surface.** `kick g agents` output covered context contributors thinly enough that agents routinely missed the call-site rules: the `.registration` / `.with({...}).registration` forms that module, adapter, and bootstrap sites actually take (passing the decorator itself is the most common wiring bug), when to reach for `.withParams<P>()`, and how to read a value back. Both the `AGENTS.md` section and the `kickjs-context-contributor` skill now carry the five registration sites, the params rules, the read-back table, and `ctx.get(key)!` / `contributors: [Decorator]` as named red flags.

  `kick g contributor --params` no longer scaffolds placeholder `paramDefaults` (`action: ''`). It emits `requiredParams` instead, so the generated contributor demands its params at every call site — the scaffold was previously teaching the exact pattern that made forgotten arguments silent.

  `ExecutionContext` gains a `require` member. Hand-written implementations of that interface need to add it; `RequestContext` and the `@forinda/kickjs-testing` fake contexts already do.

- [#480](https://github.com/forinda/kick-js/pull/480) [`1ebcd00`](https://github.com/forinda/kick-js/commit/1ebcd000d84d8514b06cf1633ceccbbff4678c85) Thanks [@forinda](https://github.com/forinda)! - Make an unexpected 500 diagnosable. Previously it told you nothing on either side at once — an adopter hitting a missing-table error had to go to the database to find out what happened.

  **`Logger.error(err, msg)` discarded the error object.** The error-first form is the framework's own idiom at ~16 call sites (`error-handler`, `application`, `bootstrap`, `request-scope`, plus the `ai` and `mcp` adapters), and every one of them was logging a bare sentence: the implementation called `provider.error(msg)` with the error appearing nowhere in the call, so **no stack, no error name, no `cause` chain** ever reached the log. The error is now forwarded to the provider as a trailing argument — `console` renders the full stack, and pino/winston adapters receive it as structured extra. The message-first form (`log.error('save failed', { id })`) was dropping its trailing args for the same reason; also fixed.

  **Unexpected 500 responses carry a correlation id and, outside production, real detail.** The body was a bare `{ message: 'Internal Server Error' }` in every environment. It now always includes `requestId` (from the request-scoped id, falling back to the inbound `x-request-id` header, omitted when neither exists) — without it an opaque 500 can't be tied to its own log line. Outside production the body also carries `error` (an error summary that walks the `cause` chain, which is where ORM and driver errors hide the reason that matters) and `stack`. Production bodies stay opaque: no message, no stack.

  **The web/edge error fallbacks were completely silent.** `web/handler.ts` and the h3 v2 runtime emitted `{ error: 'Internal Server Error' }` with no log call at all, so a failure reaching those last-resort branches left no trace anywhere. Both now log the error and include the summary outside production.

  **New `describeError(err)` export** — one-line error summary including the error name and `cause` chain, depth-capped and cycle-guarded. Used by the error paths above; exported because adopters writing a custom `onError` want the same thing.

  **Edge-safety fix:** `logger.ts` read `process.env.LOG_LEVEL` unguarded, so importing it from a strict edge runtime with no `process` global threw. The colour probe next to it was already guarded; this one wasn't. It matters now that the edge-safe web pipeline imports the logger.

  The cross-runtime conformance test for thrown errors now asserts the shared invariant (500 + opaque message + a `requestId`) rather than deep-equalling the old bare body, and passes on express, fastify, and h3 alike.

- [#481](https://github.com/forinda/kick-js/pull/481) [`5667c4b`](https://github.com/forinda/kick-js/commit/5667c4b1f5e95c16a414c9262a9b420bdfb0b27b) Thanks [@forinda](https://github.com/forinda)! - Per-route context-key narrowing — a dropped contributor decorator is now a compile error.

  `kick typegen` emits a `contextKeys` union per route from the context decorators applied at method and class level, and `ctx.require()` is narrowed to it. Removing a decorator removes the key:

  ```text
  error TS2345: Argument of type '"operatorPerm"' is not assignable to parameter of type '"tenant"'.
  ```

  That refactor was previously invisible to `tsc` — `ctx.get('operatorPerm')!` compiled whether or not the decorator was applied, and the handler read `undefined` into an authorization check.

  **`ctx.get()` is deliberately not narrowed.** The original design (`architecture.md` §20.14) proposed dropping `| undefined` from `get()` for keys typegen believes are present. That was not built, because the two options fail in opposite directions: narrowing `get()` wrongly produces a value the types promise and the runtime doesn't deliver — silent, fails open, the exact failure this line of work removed. Narrowing `require()` wrongly produces a compile error — loud, fails closed, and covered by an escape hatch.

  **Narrowing applies only where completeness is provable.** A route gets a key union only when every decorator on it is either a known contributor-free framework decorator or a resolvable context decorator. Typegen emits `string` (no narrowing, today's behaviour) for an unrecognised decorator — adopter decorators can bundle contributors of their own — an unresolvable import, an ambiguous binding name, a route recovered by the regex fallback, or the presence of **any** contributor registered at module / adapter / bootstrap level, since a global registration adds keys to routes that carry no decorator for them. `never` is distinct from `string`: it means the scanner proved the route carries no contributors, so `require()` on it really is a mistake.

  **Escape hatch:** type the handler as plain `RequestContext` rather than `Ctx<KickRoutes…>` — `TKeys` defaults to `string` and no narrowing applies.

  API changes, both source-compatible: `RequestContext` gains a fourth type parameter `TKeys extends string = string`, and `ExecutionContext` becomes `ExecutionContext<TKeys extends string = string>`. Existing annotations keep working — the defaults reproduce today's behaviour exactly. `RouteShape` gains an optional `contextKeys` member.

  Module, adapter, and bootstrap registration sites are detected but not yet resolved; resolving them (so a module-scoped contributor narrows instead of degrading the project) is the next increment.

## 6.4.0

### Minor Changes

- [#471](https://github.com/forinda/kick-js/pull/471) [`dc60f42`](https://github.com/forinda/kick-js/commit/dc60f420299c961a83d9b7df6ea32b12de80afc8) Thanks [@forinda](https://github.com/forinda)! - Boot-time duplicate-route guard (KICK006). Two handlers claiming the same HTTP verb + mounted path now fail `Application.setup()` / `createWebApp()` with a structured `KickError` instead of silently losing the dispatch race — previously the engine served one handler while `kick typegen` and the typed client could describe the other. Param names are ignored when comparing (`GET /tasks/:id` and `GET /tasks/:taskId` collide). Same path under a different verb or module `version` is unaffected.

  Heads-up: an app that today registers the same route twice (a latent bug — only one handler ever ran) will now fail at boot with a KICK006 pointing at both registrations.

- [#472](https://github.com/forinda/kick-js/pull/472) [`7f3e2aa`](https://github.com/forinda/kick-js/commit/7f3e2aa8579813bc5e427a1bd18c27e8075c4030) Thanks [@forinda](https://github.com/forinda)! - Edge-ready rate limiting and sessions:

  - `rateLimitGuard()` — ctx-style rate limiter that runs on every runtime AND the `@forinda/kickjs/web` fetch entry (the connect-style `rateLimit()` stays node-only). Sends `X-RateLimit-*` / `Retry-After` headers, pluggable key generator (`cf-connecting-ip` → `x-forwarded-for` → `x-real-ip` by default).
  - `KvRateLimitStore` / `KvSessionStore` over a minimal `KvLike` interface — structurally a Cloudflare Workers `KVNamespace` binding, so `new KvRateLimitStore(env.MY_KV, { windowMs })` just works. `KvSessionStore` plugs into the existing node `session()` middleware.
  - `createWebApp({ middleware })` — global `(ctx, next)` middlewares on the web entry, the counterpart of `bootstrap({ middleware })`.
  - `ctx.setHeader(name, value)` — runtime-neutral response header setter on `RequestContext`.

  All new modules are zero-runtime-import and part of the edge purity graph.

## 6.3.1

### Patch Changes

- [#467](https://github.com/forinda/kick-js/pull/467) [`a2bfaa8`](https://github.com/forinda/kick-js/commit/a2bfaa87657654bacfe3ab92a55bf9978d3d4a40) Thanks [@forinda](https://github.com/forinda)! - fix: installing alongside `h3@latest` (the v2 RC line) no longer fails with ERESOLVE

  The `h3` peer range could not admit h3's RC releases: semver only lets a
  prerelease satisfy a range whose comparator shares its exact
  `major.minor.patch` tuple, and the RC line moves tuples (`2.0.1-rc.23`).
  No static range can express "any 2.x prerelease", so the optional `h3`
  peer declaration is removed entirely — the h3 runtimes already fail fast
  at load with clear guidance when the wrong major is installed (v1 for
  `h3Runtime()`, v2 for `h3WebRuntime()` / `@forinda/kickjs/web`). The peer
  constraint will return as `^1 || ^2` once h3 v2 ships stable.

## 6.3.0

### Minor Changes

- [#465](https://github.com/forinda/kick-js/pull/465) [`0313b95`](https://github.com/forinda/kick-js/commit/0313b9576de7fd15ebc6467cfdbb210f19b3fee1) Thanks [@forinda](https://github.com/forinda)! - feat: typed SSE end to end + the `KickApi` alias

  ```ts
  // server — ctx.sse is now generic; `return sse` carries the event type
  const sse = ctx.sse<{ n: number }>();
  sse.send({ n: 1 }); // typed
  return sse;

  // client — only SSE routes accepted; events typed
  const stream = await api.stream("/events");
  for await (const ev of stream) ev.data; // { n: number }
  ```

  - `@forinda/kickjs`: `SseHandler<T>` (phantom `__sse` marker — structural
    detection, no server imports needed client-side)
  - `@forinda/kickjs-client`: `api.stream()` — fetch-based SSE parser (works
    with injected fetch/`createTestClient`), `SseEvent<T>` with JSON-parsed
    data + `event`/`id`, `close()` aborts; also STRICTER options: omitting a
    required `params`/`body` argument is now a compile error (was a runtime
    throw)
  - `kick typegen` emits a global `KickApi` alias for `KickRoutes.Api` —
    `createClient<KickApi>` everywhere

### Patch Changes

- [#460](https://github.com/forinda/kick-js/pull/460) [`f4e0b10`](https://github.com/forinda/kick-js/commit/f4e0b105d91303a53ada7b7cc4a83cd386a0b1a4) Thanks [@forinda](https://github.com/forinda)! - docs: README refresh — web-standard entries (`/h3-web`, `/web` for Workers/Bun/Deno), return-value handlers, and the typed-client loop

- [#457](https://github.com/forinda/kick-js/pull/457) [`d08c1b9`](https://github.com/forinda/kick-js/commit/d08c1b917dadc8d4287104c5c2d8f43e5844a5ed) Thanks [@forinda](https://github.com/forinda)! - feat: declared response schemas — one declaration feeds Swagger AND the typed client

  ```ts
  @Get('/', { response: taskSchema })
  list() { return this.tasks.all() }
  ```

  - `RouteDefinition.validation.response` (`@forinda/kickjs`): a declared,
    never-runtime-validated response contract
  - `@forinda/kickjs-swagger`: the schema documents the auto-generated success
    response (`200`/`201`) as `application/json` content in
    `components/schemas`; explicit `@ApiResponse` entries still win; `204`
    defaults stay body-less
  - `kick typegen`: a declared `response` schema overrides return-type inference
    for that route in `KickRoutes[...].response` (both scan paths)

  Docs, server types, and the typed client now share one source of truth per route.

## 6.2.0

### Minor Changes

- [#441](https://github.com/forinda/kick-js/pull/441) [`860b2d1`](https://github.com/forinda/kick-js/commit/860b2d1fe49fd6c0f94d6f69b6e096878bfb0366) Thanks [@forinda](https://github.com/forinda)! - feat: new `h3WebRuntime()` — h3 v2 web-standards runtime (additive)

  `@forinda/kickjs/h3-web` runs KickJS on the h3 v2 engine (WHATWG
  Request/Response, `app.fetch`). The existing h3 v1 runtime
  (`@forinda/kickjs/h3`) is untouched — adopters keep the old way; v2 is pure
  opt-in via `bootstrap({ runtime: h3WebRuntime() })`.

  - Shared web driver pair (`WebRequestShim`, `WebResponseDriver`): buffered
    responses build a web `Response`; SSE streams over a `TransformStream`
  - Uploads via web `FormData` (no multer)
  - `h3` peer widened to `^1.0.0 || ^2.0.0-rc || ^2.0.0`; the runtime fails
    fast with guidance when the wrong major is installed
  - `h3WebRuntime({ h3 })` accepts a pre-imported module for bundlers without
    `createRequire` (edge preparation)

  Groundwork for the `@forinda/kickjs/web` fetch entry (Bun / Deno /
  Cloudflare Workers) — see `web-standards-edge-design.md`.

- [#438](https://github.com/forinda/kick-js/pull/438) [`ff3e492`](https://github.com/forinda/kick-js/commit/ff3e492bb3261102be774d44730d878399417a46) Thanks [@forinda](https://github.com/forinda)! - perf + lifecycle: object-lifecycle audit fixes across the framework layer

  **Hot-path allocations removed**

  - Fastify/h3 runtimes: validation middleware is now built once per route
    (previously re-constructed on every request) and the response driver is a
    shared-prototype class (previously ~12 method closures allocated per request)
  - DI container: instantiation plans are precomputed per registration — REQUEST-
    and TRANSIENT-scoped resolves no longer re-read Reflect metadata (5 reads +
    2 throwaway Maps per instantiation)
  - `tokenName()` is no longer computed on the cached-singleton resolve path when
    no container change listener is attached
  - `ctx.problem` is memoized per context (was ~10 closures per access)
  - `@Autowired` singleton dependencies memoize into a data property on first
    read; REQUEST/TRANSIENT deps keep the live getter

  **Leaks fixed**

  - Reactivity: `watch().stop()` now detaches the effect from all dependency
    Sets (previously dead watchers accumulated and kept firing); effects re-track
    per run so conditional getters drop stale branches; `computed()` gains
    `dispose()`; `reactive()` memoizes nested proxies (stable identity)
  - `MemoryCacheProvider` is bounded (LRU, default 10 000 entries)
  - In-memory session/rate-limit store cleanup intervals are now disposed by
    `Application.shutdown()` via a new disposables registry
    (`registerDisposable`/`disposeAll`)
  - Container change-batch debounce timer is `unref()`'d and flushed on shutdown

  **New: `@PreDestroy`**

  Counterpart to `@PostConstruct`. On REQUEST-scoped services the hook runs when
  the response closes (finished or aborted) on all three runtimes — release
  per-request transactions/handles/subscriptions there.

  `@Cacheable` now caches legitimate `null` results (previously indistinguishable
  from a cache miss, so null-returning methods re-executed on every call).

- [#444](https://github.com/forinda/kick-js/pull/444) [`7812f43`](https://github.com/forinda/kick-js/commit/7812f437cc3d0fcff09dbba90850360b298e6b1a) Thanks [@forinda](https://github.com/forinda)! - feat: return-value handlers — `return` the payload instead of calling `ctx.json`

  Handlers on every runtime (Express, Fastify, h3, h3-web, `@forinda/kickjs/web`)
  may now return their response:

  ```ts
  @Get('/:id')
  async get(ctx: RequestContext) {
    return this.users.find(ctx.params.id)          // → 200 json
  }

  @Post('/')
  async create(ctx: RequestContext) {
    return reply(201, await this.users.create(ctx.body)) // → 201
  }
  ```

  - `reply(status, body)` + sugars (`created`/`accepted`/`noContent`) carry the
    status in the type (`Reply<201, Task>`) for upcoming response inference
  - Fully additive: `ctx.json` style unchanged and always wins over a return
    value; `undefined` returns keep prior behavior exactly
  - Foundation for typed response inference in `kick typegen` and the typed
    client (`response-inference-design.md`)

- [#445](https://github.com/forinda/kick-js/pull/445) [`bc6db15`](https://github.com/forinda/kick-js/commit/bc6db15edbaf938844ebd9d2595e559c020eea43) Thanks [@forinda](https://github.com/forinda)! - feat: response type inference — `KickRoutes[...].response` is now real

  `kick typegen` emits each route's `response` as a type reference to the
  controller handler itself:

  ```ts
  response: import("@forinda/kickjs").InferHandlerResponse<_C0["get"]>;
  ```

  Your tsc computes the actual type — the scanner stays checker-free and
  watch-fast. Return-value handlers yield their exact payload
  (`Reply<201, Task>` unwraps to `Task`); imperative `ctx.json` handlers
  degrade to `unknown` exactly as before.

  - `@forinda/kickjs`: new `InferHandlerResponse<H>` type (exported from the
    root, `/web`, and the http barrel)
  - `@forinda/kickjs-cli`: hoisted controller `import type` per (file, class),
    default-export controllers use a `default as` binding;
    `DiscoveredRoute.controllerIsDefaultExport` on both scan paths (AST + regex)

- [#442](https://github.com/forinda/kick-js/pull/442) [`da37fcf`](https://github.com/forinda/kick-js/commit/da37fcf96cd71be68f6aa34f8e08be1f5663201a) Thanks [@forinda](https://github.com/forinda)! - feat: `@forinda/kickjs/web` — web-standard fetch entry for edge runtimes, Bun and Deno

  `createWebApp({ h3, modules })` builds a KickJS app as a pure
  `fetch(Request) → Promise<Response>` handler — no node http server, no
  Application/bootstrap in the bundle graph. Same modules, DI, decorators and
  contributor pipeline as `bootstrap()`.

  ```ts
  // Cloudflare Workers (compatibility_flags = ["nodejs_compat"])
  import { createWebApp } from "@forinda/kickjs/web";
  import * as h3 from "h3"; // v2
  const app = createWebApp({ h3, modules });
  export default { fetch: (req) => app.fetch(req) };
  ```

  - `createFetchHandler((env) => options)` — Workers convenience that seeds
    ConfigService/@Value from the `env` binding on first request
  - Bundle purity enforced by test: the built `dist/web.mjs` graph contains no
    `express` and no `node:*` imports besides `node:async_hooks` (ALS)
  - Internal: container's `@Asset` resolution now goes through a resolver slot
    so the asset manager's `node:fs` never enters the edge graph; the pure
    upload core moved to `upload-config.ts` (public API unchanged)

### Patch Changes

- [#448](https://github.com/forinda/kick-js/pull/448) [`d64041d`](https://github.com/forinda/kick-js/commit/d64041dfe997a2060f5a2515ae5fa1dcac472626) Thanks [@forinda](https://github.com/forinda)! - fix: `KickRoutes.Api` keys are now module-mount-joined paths

  The flat client map keyed on the bare decorator path (`'GET /:id'`) instead of
  the mounted path (`'GET /tasks/:id'`) — every mounted controller's typed calls
  404'd, and multi-resource apps collided on `/:id`-style keys with routes
  silently dropped. Fixed by threading `DiscoveredRoute.mountedPath` through both
  scan paths (AST + regex, parity preserved).

  Also from the same review pass:

  - fresh projects with zero routes now still emit an empty `KickRoutes.Api`, so
    `createClient<KickRoutes.Api>` compiles before the first controller exists
  - a controller class named `Api` now triggers a typegen warning (it would
    declaration-merge into the reserved flat map)
  - duplicate-route warnings now say what they mean (a genuine runtime verb+path
    conflict) instead of firing false positives across controllers
  - client: `ShapeOf` fallback is `never` (was all-`unknown`) — generator/client
    key drift fails loudly at the call site instead of silently untyping calls
  - kickjs: `KickRoutes` doc comment updated for the `Api` member + the actual
    generated filename

- [#440](https://github.com/forinda/kick-js/pull/440) [`822490f`](https://github.com/forinda/kick-js/commit/822490f293b7616440c5c8c68476daf93d643735) Thanks [@forinda](https://github.com/forinda)! - perf: use Web Crypto (`globalThis.crypto`) instead of `node:crypto` on the request path

  `requestScopeMiddleware`, `requestId()`, `csrf()` and `traceContext()` now use
  `crypto.randomUUID()` / `crypto.getRandomValues()` — identical output, no
  `node:crypto` import. First step toward edge-runtime (WinterCG) portability;
  no behavior change on node.

## 6.1.1

### Patch Changes

- [#436](https://github.com/forinda/kick-js/pull/436) [`5ebb82e`](https://github.com/forinda/kick-js/commit/5ebb82e5266790a12e8b3ad6e6e776c469008783) Thanks [@forinda](https://github.com/forinda)! - docs: point package metadata and doc links at the canonical docs host (https://kickjs.app)

  The `homepage` field, README documentation links, CLI generator templates,
  and error-message doc URLs now reference https://kickjs.app instead of the
  retired GitHub Pages URL. No API or runtime behavior changes.

- Updated dependencies [[`5ebb82e`](https://github.com/forinda/kick-js/commit/5ebb82e5266790a12e8b3ad6e6e776c469008783)]:
  - @forinda/kickjs-schema@0.1.3

## 6.1.0

### Minor Changes

- [#415](https://github.com/forinda/kick-js/pull/415) [`7864609`](https://github.com/forinda/kick-js/commit/786460934ac035a3d591d7b80d49cdfba6a64a1d) Thanks [@forinda](https://github.com/forinda)! - DevTools now surfaces the active HTTP runtime and reports uptime correctly.
  - **`Application.getActiveRuntime()`** (new) — returns `{ name, capabilities }` for the active engine (`express` / `fastify` / `h3`), so tooling can show which runtime an app runs on.
  - **DevTools `/health`** includes `runtime`; **`/runtime`** includes a `process` block (`nodeVersion`, `pid`, `platform`, `arch`, `runtime`) — the Runtime tab now shows a strip making explicit that the memory / CPU / event-loop stats are for **this Node process** (the one running your app), with the engine, Node version, platform, and pid.
  - **Uptime fix** — uptime was derived from a timestamp reset in `beforeMount`, which re-runs on every HMR rebuild / dev re-bootstrap and pinned it near `0s`. It now reads `process.uptime()`, which is monotonic from process start and survives reloads.

### Patch Changes

- [#421](https://github.com/forinda/kick-js/pull/421) [`3d877a9`](https://github.com/forinda/kick-js/commit/3d877a9cfb2ff7bea4d1fc965bd62c184ba3a957) Thanks [@forinda](https://github.com/forinda)! - assets: in dev, resolve from the live `src/` tree instead of a stale built manifest

  `assets.x.y()` / `resolveAsset()` could return stale paths (or throw
  `UnknownAssetError` for a freshly-added file) in development when an earlier
  `kick build` had left a `dist/.kickjs-assets.json` on disk. The dev resolver
  skips its in-memory cache so file additions show up live, but `discoverManifest`
  still probed on-disk built manifests (`dist`/`build`/`out`) _before_ walking the
  source tree — so the stale manifest shadowed `src/`.

  Dev now prefers a fresh source walk and only falls back to a built manifest when
  there's no `assetMap` config to walk. `KICK_ASSETS_ROOT` still wins as an
  explicit override; production behaviour is unchanged.

- [#423](https://github.com/forinda/kick-js/pull/423) [`2c705d7`](https://github.com/forinda/kick-js/commit/2c705d72a8741f46034ff178cec7625969811271) Thanks [@forinda](https://github.com/forinda)! - perf(container): skip change-event bookkeeping when no listener is attached

  `Container.resolve()` emitted a debounced change event on every call — including
  the hot cached-singleton path. With no `onChange` subscriber (the production
  default; only DevTools or tests subscribe), each resolve still scanned the
  pending batch, pushed an entry, and rescheduled a `setTimeout`, only for the
  flush to iterate an empty listener set and discard the work. `emit()` now
  short-circuits when there are zero listeners, keeping `resolve()` allocation- and
  timer-free on the common path. Behaviour is unchanged when a listener is present;
  registration counters (`resolveCount`, `lastResolvedAt`) are updated regardless.

## 6.0.1

### Patch Changes

- [#413](https://github.com/forinda/kick-js/pull/413) [`732d0f6`](https://github.com/forinda/kick-js/commit/732d0f64d8e5082b6fe8564a73ed1e8daf2c346b) Thanks [@forinda](https://github.com/forinda)! - Refresh the package README: add an HTTP Runtimes section (Express / Fastify / h3 swap), surface `kick/db` and file uploads, and fix the Common Add-Ons list — drop the deprecated `drizzle` / `prisma` entries in favour of `kick add db` / `kick add upload`, and add `kick doctor`. Also drops a stale "v5" reference.

## 6.0.0

### Major Changes

- [#402](https://github.com/forinda/kick-js/pull/402) [`f45f83c`](https://github.com/forinda/kick-js/commit/f45f83c362de15cd7f396814b0eb191a96c6c750) Thanks [@forinda](https://github.com/forinda)! - **Major release — the pluggable HTTP runtimes line.** `@forinda/kickjs` now runs on Express (default), Fastify, or h3 behind one `HttpRuntime` seam, selected with `bootstrap({ runtime })`. Express apps need no code changes (see the migration guide), but this is a major because the runtime/adapter refactor changed a few surfaces that adapter and tooling authors depend on:

  - `RequestContext` response helpers (`json`/`html`/`sse`/`download`/`render`/`problem`) now return `RuntimeResponse` instead of the Express `Response` — they write through an engine-neutral response driver.
  - `AdapterContext` gained a required `http` facade (`route`/`mount`/`serveStatic`/`use`) and `AdapterContext.app` / `getRuntimeApp()` are typed to the active runtime via the `KickRuntimeRegister` registry (Express by default).
  - `getExpressApp()` is deprecated in favour of `getRuntimeApp()`.
  - The default logger is `ConsoleLoggerProvider` (pino dropped — zero default deps).
  - The Fastify and h3 runtimes carry no `express` dependency (static serving uses `serve-static`).

  New: `@FileUpload` works on all three engines, `bootstrap({ runtime })`, the `@forinda/kickjs/fastify` and `@forinda/kickjs/h3` subpaths, cross-engine uploads, and the `KickRuntimeRegister` type registry.

### Patch Changes

- [#404](https://github.com/forinda/kick-js/pull/404) [`506f083`](https://github.com/forinda/kick-js/commit/506f083df779256a4f366a936e918da7e43a592b) Thanks [@forinda](https://github.com/forinda)! - Two HTTP-runtime route-reachability fixes surfaced by linked-build testing:

  - **h3:** routes from any source past the first 404'd (`/health`, devtools `/_debug/*`, ad-hoc adapter routes) with `Cannot find any path matching …`. h3's `createRouter` is terminal — on no match it throws rather than falling through like an Express Router — so mounting each source as its own router let the first shadow the rest. The runtime now uses one shared router per app (registered after the connect middleware), and dispatches the router's no-match 404 through `onError` to the framework's notFound handler (or the Vite dev fall-through) instead of surfacing it as a logged error.
  - **fastify:** a controller's root `@Get('/')` (mounted at the prefix) 404'd a trailing-slash request (`/api/v1/hello/`) because Fastify's router is strict by default, while Express and h3 are lenient. The runtime now sets `routerOptions.ignoreTrailingSlash`, so `${prefix}` and `${prefix}/` both resolve.

  Conformance gains multi-mount-source and root-trailing-slash cases across express + fastify + h3.

## 5.18.0

### Minor Changes

- [#395](https://github.com/forinda/kick-js/pull/395) [`d6622d5`](https://github.com/forinda/kick-js/commit/d6622d5d1d9c10cd2c446203fbaa2d143d13f2ea) Thanks [@forinda](https://github.com/forinda)! - File uploads (`@FileUpload` → `ctx.file` / `ctx.files`) now work on all three runtimes, and the CLI grew runtime-aware tooling around them.

  **`@forinda/kickjs`**

  - Fastify and h3 runtimes implement file uploads (previously gated `capabilities.uploads: false`). Fastify buffers multipart parts via `@fastify/multipart` (new optional peer); h3 uses its built-in `readMultipartFormData`. Both produce the same Multer-shaped file objects as Express, so `@FileUpload` and `ctx.file` / `ctx.files` behave identically across engines. Conformance-tested under all three.
  - New shared helpers in `middleware/upload.ts`: `buildFileTypeFilter`, `applyUploadConfig` (enforces field name, type filter, per-file `maxSize`, array `maxCount`).
  - Added `HttpStatus.PAYLOAD_TOO_LARGE` (413) and `HttpStatus.UNSUPPORTED_MEDIA_TYPE` (415).
  - The runtime subpaths export their engine-native type maps: `FastifyRuntimeTypes` (`@forinda/kickjs/fastify`) and `H3RuntimeTypes` (`@forinda/kickjs/h3`), for the `KickRuntimeRegister` escape-hatch augmentation.

  **`@forinda/kickjs-cli`**

  - `KickConfig.runtime?: 'express' | 'fastify' | 'h3'` — written by `kick new --runtime`, read by dep-aware commands.
  - `kick add upload` installs the multipart driver for the project's runtime: Express → `multer` (+ `@types/multer`), Fastify → `@fastify/multipart`, h3 → none (native).
  - New `kick/runtime` typegen plugin emits the `KickRuntimeRegister` augmentation from `config.runtime`, retyping `ctx.req` / `ctx.res` / `AdapterContext.app` / `getRuntimeApp()` to the active engine (Express stays the default, no augmentation emitted).
  - `kick doctor` gains two checks: the configured runtime's engine peers are installed, and — when upload usage is detected in `src/` — the matching multipart driver is present.

- [#375](https://github.com/forinda/kick-js/pull/375) [`fe1b578`](https://github.com/forinda/kick-js/commit/fe1b578344f5af05077c92023e5f549ddcb4edf4) Thanks [@forinda](https://github.com/forinda)! - Add the engine-agnostic adapter HTTP facade (M2a). `AdapterContext` now carries `http: AdapterHttp` — `route()` / `mount()` / `serveStatic()` / `use()` — the supported way for adapters to register routes, mounts, static dirs, and middleware without reaching for the raw Express `app`. Each call routes through the active `HttpRuntime`, so an adapter written against `ctx.http` works under any runtime.

  `ctx.app` stays as the engine-native escape hatch (Express under the default runtime). Existing adapters that use `ctx.app` are unchanged. Migrating the first-party adapters (swagger / queue / mcp / devtools) onto `ctx.http` follows in M2b/M2c.

  Note: `http` is a required field on `AdapterContext` (like `app`), so code that hand-builds a mock `AdapterContext` (e.g. in tests) must now include an `http` entry.

  `RouteMeta.controller` / `handlerName` are now optional (ad-hoc routes registered via `ctx.http.route` have no controller behind them).

- [#377](https://github.com/forinda/kick-js/pull/377) [`79f2989`](https://github.com/forinda/kick-js/commit/79f298985606e6a1bf2bd2ae558910ad615226d1) Thanks [@forinda](https://github.com/forinda)! - Migrate the queue and mcp adapters onto the engine-agnostic `ctx.http` facade (M2b), and export the `AdapterHttp` type from `@forinda/kickjs` so adapter authors can type against it.

  - `@forinda/kickjs-queue`: the `/_kick/queue/{panel,data}` routes now register via `ctx.http.route(...)` and respond through `ctx.html` / `ctx.json` instead of reaching for the raw Express `app` / `res`.
  - `@forinda/kickjs-mcp`: the StreamableHTTP transport endpoints (`<basePath>/messages`) now mount via `ctx.http.mount(...)` — all three verbs in one route table so the engine still auto-answers the OPTIONS preflight. The transport handler reaches `ctx.req` / `ctx.res` for the raw node request/response it needs.

  Behavior is unchanged under the default Express runtime. Swagger and devtools migrate in M2c.

- [#372](https://github.com/forinda/kick-js/pull/372) [`c6e4d73`](https://github.com/forinda/kick-js/commit/c6e4d73c2ad8be3725c91673451ab994a648a7f8) Thanks [@forinda](https://github.com/forinda)! - Route the bootstrap path through the HTTP-runtime seam (M1b). `Application` now holds an `HttpRuntime` (default `expressRuntime()`) and drives it for app creation, every middleware registration, route mounting, the terminal not-found / error handlers, the production server, and HMR rebuilds — instead of calling Express directly. The new `ApplicationOptions.runtime` lets you supply a different engine driver.

  No behavior change: Express stays the zero-config default, so existing apps are byte-for-byte unaffected (full suite passes untouched). Engine-native escape hatches (`getExpressApp()`, `AdapterContext.app`, the health-check routes) still resolve to the Express app under the default runtime; moving those onto the runtime's adapter facade is the next milestone (M2).

  This makes the runtime load-bearing — the foundation the Fastify / h3 subpaths plug into later.

- [#384](https://github.com/forinda/kick-js/pull/384) [`0e18440`](https://github.com/forinda/kick-js/commit/0e1844075a074e11413c6811b0eb3137ee0c4b7c) Thanks [@forinda](https://github.com/forinda)! - Add the **Fastify runtime** — `@forinda/kickjs/fastify` (M3c). Pick the engine at bootstrap with no controller, module, or context-decorator changes:

  ```ts
  import { fastifyRuntime } from "@forinda/kickjs/fastify";
  export const app = await bootstrap({ modules, runtime: fastifyRuntime() });
  ```

  - `fastifyRuntime()` implements the full `HttpRuntime` contract over Fastify 5: routes materialize as **native Fastify routes**, `reply` is wrapped in a `RuntimeResponse` so `ctx.json` / `ctx.html` / `ctx.download` / `ctx.problem` work unchanged, and connect middleware (the built-ins + adopter middleware) runs via `@fastify/middie`. Per spec §10, Fastify's built-in pino logger is disabled (`logger: false`) so the kickjs `requestLogger` stays the single log format.
  - `fastify` and `@fastify/middie` are **optional peers** (install only when you opt in); the root package never imports them unless this subpath is used.
  - `Application` now mounts controller routes through the runtime's engine-neutral `mountRoutes(RouteTable)` instead of always building an Express `Router` — behavior is byte-identical under the default Express runtime (verified by the full suite). Hand-built `route.router` values stay Express-specific and mount as connect middleware.

  A conformance suite runs one fixture app under **both** Express and Fastify (routing, the response driver, connect middleware). Express behavior is unchanged.

  Known follow-ups (next M3 steps): request-scoped contributors under Fastify (ALS frame across its hook model), `@fastify/multipart` uploads, SSE conformance, the `kick/runtime` typegen plugin, and widening `ApplicationOptions.runtime` from `HttpRuntime<Express>` to generic.

- [#390](https://github.com/forinda/kick-js/pull/390) [`07a3a15`](https://github.com/forinda/kick-js/commit/07a3a15d51aaa55372e58ee2eafa11f6841245dd) Thanks [@forinda](https://github.com/forinda)! - Add the **h3 runtime** — `@forinda/kickjs/h3` (M4). h3 is the HTTP layer behind Nitro / Nuxt; KickJS now runs on it with no controller or module changes:

  ```ts
  import { h3Runtime } from "@forinda/kickjs/h3";
  export const app = await bootstrap({ modules, runtime: h3Runtime() });
  ```

  `h3Runtime()` implements the full `HttpRuntime` contract over **h3 v1** (the stable, node-based surface — `createApp` / `createRouter` / `toNodeListener`, with `event.node.req` / `event.node.res`). Routes become native h3 router routes; the node response is wrapped in a `RuntimeResponse` so `ctx.json` / `ctx.html` / `ctx.sse` work unchanged; connect middleware runs via h3's `fromNodeMiddleware`; bodies parse natively (`readBody`).

  `h3` is an **optional peer** (`^1`); the root package never loads it unless this subpath is used. The conformance suite now runs the same fixture app under **Express, Fastify, and h3** (24 cases) — routing, the response driver, connect middleware, context decorators, errors / 404, SSE, and validation all pass on all three.

  h3 v2's web-standard `Request` / `Response` core is the eventual target via a future web-standard driver (spec §8); until then this binding uses the node-compatible v1 surface. File uploads remain gated (`capability: false`) on Fastify and h3.

- [#381](https://github.com/forinda/kick-js/pull/381) [`d66dc5b`](https://github.com/forinda/kick-js/commit/d66dc5b337c8f961e4b9329607901bad850e0f91) Thanks [@forinda](https://github.com/forinda)! - Add the runtime-typed escape-hatch registry (M3a, spec §4.3b) — the type foundation the Fastify / h3 runtimes plug into.

  - New augmentable `KickRuntimeRegister` interface plus `RuntimeTypeMap`, `ExpressRuntimeTypes`, and the `ActiveRuntime` resolver. With no augmentation, `ActiveRuntime` defaults to the Express type map.
  - `AdapterContext.app` and the new `getRuntimeApp()` accessor are now typed `ActiveRuntime['app']` (Express by default), so a `kick/runtime` typegen augmentation can flip the engine-native escape-hatch types to Fastify / h3 without touching adapter code. `getExpressApp()` stays as a deprecated alias.

  Mirrors the `KickDbRegister` / `KickEnv` augmentation mechanism. Zero behavior change and — under the default Express runtime — zero type change (`ActiveRuntime['app']` is `Express`). The request/response driver layer (`ctx.req.raw` / `ctx.res.raw`) and the Fastify runtime itself follow in later M3 steps.

- [#382](https://github.com/forinda/kick-js/pull/382) [`841637e`](https://github.com/forinda/kick-js/commit/841637ec9d19f7df727db7342603e7e48bb07e25) Thanks [@forinda](https://github.com/forinda)! - Route `RequestContext`'s response helpers through an engine-agnostic `RuntimeResponse` driver (M3b) instead of calling Express `res` methods directly — the first half of the request/response driver layer that lets `ctx` run on non-Express engines.

  - New `RuntimeResponse` interface (exported), sized so `express.Response` satisfies it structurally. Under the Express runtime the driver IS the response object, so there is no wrapping and no behavior change.
  - `RequestContext` gains an optional fourth constructor argument (`responseDriver`); when omitted it defaults to `res`, so every existing `new RequestContext(req, res, next)` call is unchanged. Fastify / h3 runtimes will pass a thin wrapper over their native reply.
  - `ctx.json` / `ctx.html` / `ctx.download` / `ctx.render` / `ctx.problem.*` and `ctx.sse()` now write through the driver; their return type is `RuntimeResponse` (Express's `Response` is a superset, so chained `.status().json()` usage keeps working).

  Behavior is unchanged under the default Express runtime (full kickjs suite + testing/swagger/mcp/devtools pass). `ctx.req` / `ctx.res` stay as the raw engine objects; retyping them via the runtime registry and the Fastify runtime itself follow in M3c.

- [#370](https://github.com/forinda/kick-js/pull/370) [`6c59776`](https://github.com/forinda/kick-js/commit/6c5977641707cb533a86fcf701d249ef3bff3215) Thanks [@forinda](https://github.com/forinda)! - Introduce the pluggable HTTP-runtime seam (M1 — seam extraction). Decorators no longer emit an `express.Router` directly: `buildRouteTable()` turns controller metadata into a plain-data `RouteEntry[]`, and an `HttpRuntime` materializes that table onto its engine. `expressRuntime()` is the default and the reference implementation — its materializer rebuilds the exact handler chain the old router builder produced, so behavior is unchanged (the full existing suite passes untouched).

  New exports from `@forinda/kickjs`: `expressRuntime`, `buildRouteTable`, `materializeRouter`, and the `HttpRuntime` / `RouteTable` / `RouteEntry` / `RouteMeta` / `CtxHandler` / `ConnectMiddleware` / `RuntimeAppOptions` / `RuntimeCapabilities` types. The public `buildRoutes(controller)` API is unchanged — it now delegates through the Express runtime.

  No behavior change and no migration required. This is the foundation for the Fastify / h3 runtimes in later milestones (see `docs/http/spec-http-runtimes.md`).

- [#399](https://github.com/forinda/kick-js/pull/399) [`2481bfd`](https://github.com/forinda/kick-js/commit/2481bfd0c9bf6418dcd04a5efedfc96974beb19f) Thanks [@forinda](https://github.com/forinda)! - The Fastify and h3 runtimes no longer depend on `express`. Their `serveStatic` used `express.static`, which forced `express` to be installed even on a pure Fastify/h3 app — defeating the point of swapping the engine. They now use `serve-static` (the standalone connect middleware that `express.static` wraps), bridged through middie / `fromNodeMiddleware` exactly as before. `serve-static` is a new optional peer of `@forinda/kickjs`.

  CLI scaffolding follows suit: `kick new --runtime fastify|h3` now installs `serve-static` instead of `express` (and drops the `@types/express` devDependency) — an Express scaffold still gets `express`. The alpha-channel pins for the runtime toolchain (`@forinda/kickjs`, `-cli`, `-vite`) are now `^`-ranges rather than exact versions, so a generated project floats to newer alphas and auto-graduates to the stable release once it ships.

### Patch Changes

- [#385](https://github.com/forinda/kick-js/pull/385) [`3e5d03e`](https://github.com/forinda/kick-js/commit/3e5d03e7144a19ff26d44b7f882b86f564c6de17) Thanks [@forinda](https://github.com/forinda)! - Make request-scoped contributors and `ctx.set` / `ctx.get` work under the Fastify runtime. Fastify runs the route handler outside the connect-middleware chain, so the `requestScopeMiddleware` AsyncLocalStorage frame (which Express relies on) wasn't active inside the handler. The Fastify route handler now establishes the ALS frame itself around the pipeline (reusing the inbound `x-request-id` when present), so REQUEST-scoped DI, context decorators (`defineContextDecorator`), and `ctx.set` / `ctx.get` behave the same on Fastify as on Express. Adds a shared `createRequestStore` helper (used by both the Express middleware and the Fastify runtime) and a conformance test covering contributors under both engines.

- [#386](https://github.com/forinda/kick-js/pull/386) [`d049c48`](https://github.com/forinda/kick-js/commit/d049c48015e1331eeae3f75ea4e536871cb03fd5) Thanks [@forinda](https://github.com/forinda)! - Error handling, 404s, and Server-Sent Events now work under the Fastify runtime.

  - **Errors / 404**: the Fastify runtime passed the raw node response to the connect-style `errorHandler` / `notFoundHandler`, whose `res.status().json()` calls failed on it. They now receive the `RuntimeResponse` reply driver, so thrown errors map to the proper 500 / problem response and unmatched routes return the standard 404 — same shape as Express.
  - **SSE / `ctx.signal`**: `ctx.sse()` and `ctx.signal` register `req.on('close')` / `req.once('close')`, which Fastify's request object doesn't expose. The runtime now hands `ctx` the raw node request (which has the stream events) with Fastify's parsed `body` / `params` / `query` copied onto it, so streaming and request accessors both work.

  The conformance suite now runs error, 404, and SSE cases under **both** Express and Fastify (14 cases total).

- [#389](https://github.com/forinda/kick-js/pull/389) [`335c247`](https://github.com/forinda/kick-js/commit/335c24724293ff7c900f50ec20350b47d968f6e7) Thanks [@forinda](https://github.com/forinda)! - Validation and request-body parsing now work under the Fastify runtime.

  - **Validation**: the Fastify route handler now runs the route's `@Get(path, schema)` / `route.validation` schema (it previously skipped it, so validated routes weren't actually validated on Fastify). `validate` is a connect-style middleware that parses `req.body` / `query` / `params` and rejects via `next(err)` → a 422 through the error handler — same as Express.
  - **Body parsing**: a new `nativeBodyParsing` runtime capability. Fastify parses bodies itself, so the Application now skips its default `express.json()` on Fastify — previously both ran, the body stream was read twice, and the request hung. Express keeps `express.json()` (capability is `false`).
  - **Root paths**: a controller `@Post('/')` now mounts at the module prefix itself on Fastify (not `${prefix}/`), so requests without a trailing slash match.

  Conformance suite now covers body validation (valid → parsed, invalid → rejected) under both Express and Fastify. kickjs 572 green.

- [#383](https://github.com/forinda/kick-js/pull/383) [`8fc8c1a`](https://github.com/forinda/kick-js/commit/8fc8c1a23d0e717edc1ccc54089141036a0ae975) Thanks [@forinda](https://github.com/forinda)! - Type `ctx.req` / `ctx.res` from the runtime registry (`ActiveRuntime['request']` / `ActiveRuntime['response']`) instead of hard-coding Express's `Request` / `Response`. Under the default (unaugmented) Express runtime these resolve to `express.Request` / `express.Response`, so there is no change for existing apps — but a `kick/runtime` typegen augmentation now flips `ctx.req` / `ctx.res` to the active engine's native request/response, completing the §4.3b runtime-typed-context story for the request context. Behavior is unchanged; this is the last type-prep before the Fastify runtime subpath.

- [#380](https://github.com/forinda/kick-js/pull/380) [`d0bc46d`](https://github.com/forinda/kick-js/commit/d0bc46d7336fb9395c7b4f71fe74e94f1a2301e5) Thanks [@forinda](https://github.com/forinda)! - Move the Application's last Express-specific calls onto the HTTP runtime, so `application.ts` no longer reaches for engine-specific APIs in its setup path:

  - `disable('x-powered-by')` + `set('trust proxy')` now live in `expressRuntime.createApp(opts)`; `Application` passes `trustProxy` through at both the constructor and HMR-rebuild create sites. `RuntimeAppOptions.trustProxy` widened to include Express's function form.
  - The `/health/live` and `/health/ready` endpoints now register through the `ctx.http` facade instead of `this.app.get(...)`.

  Behavior is unchanged under the default Express runtime. The engine-native escape hatches (`getExpressApp()` / `getRuntimeApp()`, `AdapterContext.app`) stay typed `Express` — `ApplicationOptions.runtime` widens from `HttpRuntime<Express>` to generic once `app` becomes runtime-typed (with the Fastify / h3 work).

- [#387](https://github.com/forinda/kick-js/pull/387) [`d500c8a`](https://github.com/forinda/kick-js/commit/d500c8a9d3b11277392e88e0369cb2fd2b39cf78) Thanks [@forinda](https://github.com/forinda)! - `ApplicationOptions.runtime` now accepts any `HttpRuntime`, so `bootstrap({ runtime: fastifyRuntime() })` typechecks without a cast. It was previously typed `HttpRuntime<Express>`, which forced a `as never` / `as any` when passing a non-Express runtime. The engine-native escape hatches (`getRuntimeApp()`, `AdapterContext.app`) continue to follow the active runtime via the `ActiveRuntime` registry (Express by default). Behavior is unchanged.

## 5.18.0-alpha.1

### Minor Changes

- [#399](https://github.com/forinda/kick-js/pull/399) [`2481bfd`](https://github.com/forinda/kick-js/commit/2481bfd0c9bf6418dcd04a5efedfc96974beb19f) Thanks [@forinda](https://github.com/forinda)! - The Fastify and h3 runtimes no longer depend on `express`. Their `serveStatic` used `express.static`, which forced `express` to be installed even on a pure Fastify/h3 app — defeating the point of swapping the engine. They now use `serve-static` (the standalone connect middleware that `express.static` wraps), bridged through middie / `fromNodeMiddleware` exactly as before. `serve-static` is a new optional peer of `@forinda/kickjs`.

  CLI scaffolding follows suit: `kick new --runtime fastify|h3` now installs `serve-static` instead of `express` (and drops the `@types/express` devDependency) — an Express scaffold still gets `express`. The alpha-channel pins for the runtime toolchain (`@forinda/kickjs`, `-cli`, `-vite`) are now `^`-ranges rather than exact versions, so a generated project floats to newer alphas and auto-graduates to the stable release once it ships.

## 5.18.0-alpha.0

### Minor Changes

- [#395](https://github.com/forinda/kick-js/pull/395) [`d6622d5`](https://github.com/forinda/kick-js/commit/d6622d5d1d9c10cd2c446203fbaa2d143d13f2ea) Thanks [@forinda](https://github.com/forinda)! - File uploads (`@FileUpload` → `ctx.file` / `ctx.files`) now work on all three runtimes, and the CLI grew runtime-aware tooling around them.

  **`@forinda/kickjs`**

  - Fastify and h3 runtimes implement file uploads (previously gated `capabilities.uploads: false`). Fastify buffers multipart parts via `@fastify/multipart` (new optional peer); h3 uses its built-in `readMultipartFormData`. Both produce the same Multer-shaped file objects as Express, so `@FileUpload` and `ctx.file` / `ctx.files` behave identically across engines. Conformance-tested under all three.
  - New shared helpers in `middleware/upload.ts`: `buildFileTypeFilter`, `applyUploadConfig` (enforces field name, type filter, per-file `maxSize`, array `maxCount`).
  - Added `HttpStatus.PAYLOAD_TOO_LARGE` (413) and `HttpStatus.UNSUPPORTED_MEDIA_TYPE` (415).
  - The runtime subpaths export their engine-native type maps: `FastifyRuntimeTypes` (`@forinda/kickjs/fastify`) and `H3RuntimeTypes` (`@forinda/kickjs/h3`), for the `KickRuntimeRegister` escape-hatch augmentation.

  **`@forinda/kickjs-cli`**

  - `KickConfig.runtime?: 'express' | 'fastify' | 'h3'` — written by `kick new --runtime`, read by dep-aware commands.
  - `kick add upload` installs the multipart driver for the project's runtime: Express → `multer` (+ `@types/multer`), Fastify → `@fastify/multipart`, h3 → none (native).
  - New `kick/runtime` typegen plugin emits the `KickRuntimeRegister` augmentation from `config.runtime`, retyping `ctx.req` / `ctx.res` / `AdapterContext.app` / `getRuntimeApp()` to the active engine (Express stays the default, no augmentation emitted).
  - `kick doctor` gains two checks: the configured runtime's engine peers are installed, and — when upload usage is detected in `src/` — the matching multipart driver is present.

- [#375](https://github.com/forinda/kick-js/pull/375) [`fe1b578`](https://github.com/forinda/kick-js/commit/fe1b578344f5af05077c92023e5f549ddcb4edf4) Thanks [@forinda](https://github.com/forinda)! - Add the engine-agnostic adapter HTTP facade (M2a). `AdapterContext` now carries `http: AdapterHttp` — `route()` / `mount()` / `serveStatic()` / `use()` — the supported way for adapters to register routes, mounts, static dirs, and middleware without reaching for the raw Express `app`. Each call routes through the active `HttpRuntime`, so an adapter written against `ctx.http` works under any runtime.

  `ctx.app` stays as the engine-native escape hatch (Express under the default runtime). Existing adapters that use `ctx.app` are unchanged. Migrating the first-party adapters (swagger / queue / mcp / devtools) onto `ctx.http` follows in M2b/M2c.

  Note: `http` is a required field on `AdapterContext` (like `app`), so code that hand-builds a mock `AdapterContext` (e.g. in tests) must now include an `http` entry.

  `RouteMeta.controller` / `handlerName` are now optional (ad-hoc routes registered via `ctx.http.route` have no controller behind them).

- [#377](https://github.com/forinda/kick-js/pull/377) [`79f2989`](https://github.com/forinda/kick-js/commit/79f298985606e6a1bf2bd2ae558910ad615226d1) Thanks [@forinda](https://github.com/forinda)! - Migrate the queue and mcp adapters onto the engine-agnostic `ctx.http` facade (M2b), and export the `AdapterHttp` type from `@forinda/kickjs` so adapter authors can type against it.

  - `@forinda/kickjs-queue`: the `/_kick/queue/{panel,data}` routes now register via `ctx.http.route(...)` and respond through `ctx.html` / `ctx.json` instead of reaching for the raw Express `app` / `res`.
  - `@forinda/kickjs-mcp`: the StreamableHTTP transport endpoints (`<basePath>/messages`) now mount via `ctx.http.mount(...)` — all three verbs in one route table so the engine still auto-answers the OPTIONS preflight. The transport handler reaches `ctx.req` / `ctx.res` for the raw node request/response it needs.

  Behavior is unchanged under the default Express runtime. Swagger and devtools migrate in M2c.

- [#372](https://github.com/forinda/kick-js/pull/372) [`c6e4d73`](https://github.com/forinda/kick-js/commit/c6e4d73c2ad8be3725c91673451ab994a648a7f8) Thanks [@forinda](https://github.com/forinda)! - Route the bootstrap path through the HTTP-runtime seam (M1b). `Application` now holds an `HttpRuntime` (default `expressRuntime()`) and drives it for app creation, every middleware registration, route mounting, the terminal not-found / error handlers, the production server, and HMR rebuilds — instead of calling Express directly. The new `ApplicationOptions.runtime` lets you supply a different engine driver.

  No behavior change: Express stays the zero-config default, so existing apps are byte-for-byte unaffected (full suite passes untouched). Engine-native escape hatches (`getExpressApp()`, `AdapterContext.app`, the health-check routes) still resolve to the Express app under the default runtime; moving those onto the runtime's adapter facade is the next milestone (M2).

  This makes the runtime load-bearing — the foundation the Fastify / h3 subpaths plug into later.

- [#384](https://github.com/forinda/kick-js/pull/384) [`0e18440`](https://github.com/forinda/kick-js/commit/0e1844075a074e11413c6811b0eb3137ee0c4b7c) Thanks [@forinda](https://github.com/forinda)! - Add the **Fastify runtime** — `@forinda/kickjs/fastify` (M3c). Pick the engine at bootstrap with no controller, module, or context-decorator changes:

  ```ts
  import { fastifyRuntime } from "@forinda/kickjs/fastify";
  export const app = await bootstrap({ modules, runtime: fastifyRuntime() });
  ```

  - `fastifyRuntime()` implements the full `HttpRuntime` contract over Fastify 5: routes materialize as **native Fastify routes**, `reply` is wrapped in a `RuntimeResponse` so `ctx.json` / `ctx.html` / `ctx.download` / `ctx.problem` work unchanged, and connect middleware (the built-ins + adopter middleware) runs via `@fastify/middie`. Per spec §10, Fastify's built-in pino logger is disabled (`logger: false`) so the kickjs `requestLogger` stays the single log format.
  - `fastify` and `@fastify/middie` are **optional peers** (install only when you opt in); the root package never imports them unless this subpath is used.
  - `Application` now mounts controller routes through the runtime's engine-neutral `mountRoutes(RouteTable)` instead of always building an Express `Router` — behavior is byte-identical under the default Express runtime (verified by the full suite). Hand-built `route.router` values stay Express-specific and mount as connect middleware.

  A conformance suite runs one fixture app under **both** Express and Fastify (routing, the response driver, connect middleware). Express behavior is unchanged.

  Known follow-ups (next M3 steps): request-scoped contributors under Fastify (ALS frame across its hook model), `@fastify/multipart` uploads, SSE conformance, the `kick/runtime` typegen plugin, and widening `ApplicationOptions.runtime` from `HttpRuntime<Express>` to generic.

- [#390](https://github.com/forinda/kick-js/pull/390) [`07a3a15`](https://github.com/forinda/kick-js/commit/07a3a15d51aaa55372e58ee2eafa11f6841245dd) Thanks [@forinda](https://github.com/forinda)! - Add the **h3 runtime** — `@forinda/kickjs/h3` (M4). h3 is the HTTP layer behind Nitro / Nuxt; KickJS now runs on it with no controller or module changes:

  ```ts
  import { h3Runtime } from "@forinda/kickjs/h3";
  export const app = await bootstrap({ modules, runtime: h3Runtime() });
  ```

  `h3Runtime()` implements the full `HttpRuntime` contract over **h3 v1** (the stable, node-based surface — `createApp` / `createRouter` / `toNodeListener`, with `event.node.req` / `event.node.res`). Routes become native h3 router routes; the node response is wrapped in a `RuntimeResponse` so `ctx.json` / `ctx.html` / `ctx.sse` work unchanged; connect middleware runs via h3's `fromNodeMiddleware`; bodies parse natively (`readBody`).

  `h3` is an **optional peer** (`^1`); the root package never loads it unless this subpath is used. The conformance suite now runs the same fixture app under **Express, Fastify, and h3** (24 cases) — routing, the response driver, connect middleware, context decorators, errors / 404, SSE, and validation all pass on all three.

  h3 v2's web-standard `Request` / `Response` core is the eventual target via a future web-standard driver (spec §8); until then this binding uses the node-compatible v1 surface. File uploads remain gated (`capability: false`) on Fastify and h3.

- [#381](https://github.com/forinda/kick-js/pull/381) [`d66dc5b`](https://github.com/forinda/kick-js/commit/d66dc5b337c8f961e4b9329607901bad850e0f91) Thanks [@forinda](https://github.com/forinda)! - Add the runtime-typed escape-hatch registry (M3a, spec §4.3b) — the type foundation the Fastify / h3 runtimes plug into.

  - New augmentable `KickRuntimeRegister` interface plus `RuntimeTypeMap`, `ExpressRuntimeTypes`, and the `ActiveRuntime` resolver. With no augmentation, `ActiveRuntime` defaults to the Express type map.
  - `AdapterContext.app` and the new `getRuntimeApp()` accessor are now typed `ActiveRuntime['app']` (Express by default), so a `kick/runtime` typegen augmentation can flip the engine-native escape-hatch types to Fastify / h3 without touching adapter code. `getExpressApp()` stays as a deprecated alias.

  Mirrors the `KickDbRegister` / `KickEnv` augmentation mechanism. Zero behavior change and — under the default Express runtime — zero type change (`ActiveRuntime['app']` is `Express`). The request/response driver layer (`ctx.req.raw` / `ctx.res.raw`) and the Fastify runtime itself follow in later M3 steps.

- [#382](https://github.com/forinda/kick-js/pull/382) [`841637e`](https://github.com/forinda/kick-js/commit/841637ec9d19f7df727db7342603e7e48bb07e25) Thanks [@forinda](https://github.com/forinda)! - Route `RequestContext`'s response helpers through an engine-agnostic `RuntimeResponse` driver (M3b) instead of calling Express `res` methods directly — the first half of the request/response driver layer that lets `ctx` run on non-Express engines.

  - New `RuntimeResponse` interface (exported), sized so `express.Response` satisfies it structurally. Under the Express runtime the driver IS the response object, so there is no wrapping and no behavior change.
  - `RequestContext` gains an optional fourth constructor argument (`responseDriver`); when omitted it defaults to `res`, so every existing `new RequestContext(req, res, next)` call is unchanged. Fastify / h3 runtimes will pass a thin wrapper over their native reply.
  - `ctx.json` / `ctx.html` / `ctx.download` / `ctx.render` / `ctx.problem.*` and `ctx.sse()` now write through the driver; their return type is `RuntimeResponse` (Express's `Response` is a superset, so chained `.status().json()` usage keeps working).

  Behavior is unchanged under the default Express runtime (full kickjs suite + testing/swagger/mcp/devtools pass). `ctx.req` / `ctx.res` stay as the raw engine objects; retyping them via the runtime registry and the Fastify runtime itself follow in M3c.

- [#370](https://github.com/forinda/kick-js/pull/370) [`6c59776`](https://github.com/forinda/kick-js/commit/6c5977641707cb533a86fcf701d249ef3bff3215) Thanks [@forinda](https://github.com/forinda)! - Introduce the pluggable HTTP-runtime seam (M1 — seam extraction). Decorators no longer emit an `express.Router` directly: `buildRouteTable()` turns controller metadata into a plain-data `RouteEntry[]`, and an `HttpRuntime` materializes that table onto its engine. `expressRuntime()` is the default and the reference implementation — its materializer rebuilds the exact handler chain the old router builder produced, so behavior is unchanged (the full existing suite passes untouched).

  New exports from `@forinda/kickjs`: `expressRuntime`, `buildRouteTable`, `materializeRouter`, and the `HttpRuntime` / `RouteTable` / `RouteEntry` / `RouteMeta` / `CtxHandler` / `ConnectMiddleware` / `RuntimeAppOptions` / `RuntimeCapabilities` types. The public `buildRoutes(controller)` API is unchanged — it now delegates through the Express runtime.

  No behavior change and no migration required. This is the foundation for the Fastify / h3 runtimes in later milestones (see `docs/http/spec-http-runtimes.md`).

### Patch Changes

- [#385](https://github.com/forinda/kick-js/pull/385) [`3e5d03e`](https://github.com/forinda/kick-js/commit/3e5d03e7144a19ff26d44b7f882b86f564c6de17) Thanks [@forinda](https://github.com/forinda)! - Make request-scoped contributors and `ctx.set` / `ctx.get` work under the Fastify runtime. Fastify runs the route handler outside the connect-middleware chain, so the `requestScopeMiddleware` AsyncLocalStorage frame (which Express relies on) wasn't active inside the handler. The Fastify route handler now establishes the ALS frame itself around the pipeline (reusing the inbound `x-request-id` when present), so REQUEST-scoped DI, context decorators (`defineContextDecorator`), and `ctx.set` / `ctx.get` behave the same on Fastify as on Express. Adds a shared `createRequestStore` helper (used by both the Express middleware and the Fastify runtime) and a conformance test covering contributors under both engines.

- [#386](https://github.com/forinda/kick-js/pull/386) [`d049c48`](https://github.com/forinda/kick-js/commit/d049c48015e1331eeae3f75ea4e536871cb03fd5) Thanks [@forinda](https://github.com/forinda)! - Error handling, 404s, and Server-Sent Events now work under the Fastify runtime.

  - **Errors / 404**: the Fastify runtime passed the raw node response to the connect-style `errorHandler` / `notFoundHandler`, whose `res.status().json()` calls failed on it. They now receive the `RuntimeResponse` reply driver, so thrown errors map to the proper 500 / problem response and unmatched routes return the standard 404 — same shape as Express.
  - **SSE / `ctx.signal`**: `ctx.sse()` and `ctx.signal` register `req.on('close')` / `req.once('close')`, which Fastify's request object doesn't expose. The runtime now hands `ctx` the raw node request (which has the stream events) with Fastify's parsed `body` / `params` / `query` copied onto it, so streaming and request accessors both work.

  The conformance suite now runs error, 404, and SSE cases under **both** Express and Fastify (14 cases total).

- [#389](https://github.com/forinda/kick-js/pull/389) [`335c247`](https://github.com/forinda/kick-js/commit/335c24724293ff7c900f50ec20350b47d968f6e7) Thanks [@forinda](https://github.com/forinda)! - Validation and request-body parsing now work under the Fastify runtime.

  - **Validation**: the Fastify route handler now runs the route's `@Get(path, schema)` / `route.validation` schema (it previously skipped it, so validated routes weren't actually validated on Fastify). `validate` is a connect-style middleware that parses `req.body` / `query` / `params` and rejects via `next(err)` → a 422 through the error handler — same as Express.
  - **Body parsing**: a new `nativeBodyParsing` runtime capability. Fastify parses bodies itself, so the Application now skips its default `express.json()` on Fastify — previously both ran, the body stream was read twice, and the request hung. Express keeps `express.json()` (capability is `false`).
  - **Root paths**: a controller `@Post('/')` now mounts at the module prefix itself on Fastify (not `${prefix}/`), so requests without a trailing slash match.

  Conformance suite now covers body validation (valid → parsed, invalid → rejected) under both Express and Fastify. kickjs 572 green.

- [#383](https://github.com/forinda/kick-js/pull/383) [`8fc8c1a`](https://github.com/forinda/kick-js/commit/8fc8c1a23d0e717edc1ccc54089141036a0ae975) Thanks [@forinda](https://github.com/forinda)! - Type `ctx.req` / `ctx.res` from the runtime registry (`ActiveRuntime['request']` / `ActiveRuntime['response']`) instead of hard-coding Express's `Request` / `Response`. Under the default (unaugmented) Express runtime these resolve to `express.Request` / `express.Response`, so there is no change for existing apps — but a `kick/runtime` typegen augmentation now flips `ctx.req` / `ctx.res` to the active engine's native request/response, completing the §4.3b runtime-typed-context story for the request context. Behavior is unchanged; this is the last type-prep before the Fastify runtime subpath.

- [#380](https://github.com/forinda/kick-js/pull/380) [`d0bc46d`](https://github.com/forinda/kick-js/commit/d0bc46d7336fb9395c7b4f71fe74e94f1a2301e5) Thanks [@forinda](https://github.com/forinda)! - Move the Application's last Express-specific calls onto the HTTP runtime, so `application.ts` no longer reaches for engine-specific APIs in its setup path:

  - `disable('x-powered-by')` + `set('trust proxy')` now live in `expressRuntime.createApp(opts)`; `Application` passes `trustProxy` through at both the constructor and HMR-rebuild create sites. `RuntimeAppOptions.trustProxy` widened to include Express's function form.
  - The `/health/live` and `/health/ready` endpoints now register through the `ctx.http` facade instead of `this.app.get(...)`.

  Behavior is unchanged under the default Express runtime. The engine-native escape hatches (`getExpressApp()` / `getRuntimeApp()`, `AdapterContext.app`) stay typed `Express` — `ApplicationOptions.runtime` widens from `HttpRuntime<Express>` to generic once `app` becomes runtime-typed (with the Fastify / h3 work).

- [#387](https://github.com/forinda/kick-js/pull/387) [`d500c8a`](https://github.com/forinda/kick-js/commit/d500c8a9d3b11277392e88e0369cb2fd2b39cf78) Thanks [@forinda](https://github.com/forinda)! - `ApplicationOptions.runtime` now accepts any `HttpRuntime`, so `bootstrap({ runtime: fastifyRuntime() })` typechecks without a cast. It was previously typed `HttpRuntime<Express>`, which forced a `as never` / `as any` when passing a non-Express runtime. The engine-native escape hatches (`getRuntimeApp()`, `AdapterContext.app`) continue to follow the active runtime via the `ActiveRuntime` registry (Express by default). Behavior is unchanged.

## 5.17.0

### Minor Changes

- [#363](https://github.com/forinda/kick-js/pull/363) [`b11a837`](https://github.com/forinda/kick-js/commit/b11a83773e84299e52fbb1b74533b3986972a3bc) Thanks [@forinda](https://github.com/forinda)! - Query parsing gains an `onReject` hook, configurable limits, and `ctx.qs()` memoization.
  - `parseQuery(query, fieldConfig, options?)` accepts a new `ParseQueryOptions` bag: `maxLimit`, `defaultLimit`, `maxSearchLength`, and `onReject`. The historical silent drop of an unknown filter/sort field — or a truncated search string — now fires `onReject({ kind, field, reason })` so callers can warn, count, or return a 400. Fully backward compatible (the 2-arg form is unchanged).
  - `setQueryParsingDefaults({ maxLimit, defaultLimit, maxSearchLength })` replaces the previously hardcoded `MAX_LIMIT = 100` / `MAX_SEARCH_LENGTH = 200` constants with a one-time global override at bootstrap; per-call options still win.
  - `ctx.qs(fieldConfig, options?)` threads the options through, **memoizes** the result per request (repeat calls with the same args skip re-parsing), and by default logs rejected fields via `console.warn` with the request id — pass an explicit `onReject` (e.g. one that throws) to override, or `() => {}` to silence.

## 5.16.0

### Minor Changes

- [#328](https://github.com/forinda/kick-js/pull/328) [`bcada77`](https://github.com/forinda/kick-js/commit/bcada7784a2e866a512c25856ff1c94ca44ed92b) Thanks [@forinda](https://github.com/forinda)! - Quieter startup by default, plus clearer bootstrap option names.

  - **`ConsoleLoggerProvider` now respects `LOG_LEVEL`** (default `info`). Previously every `logger.debug()` printed unconditionally, dumping DI wiring and HMR ticks on each start. Messages below the threshold (`trace < debug < info < warn < error < fatal`, plus `silent`) are now dropped; run with `LOG_LEVEL=debug` to see them. Custom `LoggerProvider` implementations (pino, winston, …) are unaffected — they manage their own levels.

  - **The startup route table is now opt-in via `bootstrap({ logRouteTable: true })`** and defaults to **off**. It previously printed automatically in non-production. When enabled it logs at `info` level (so it appears whenever `LOG_LEVEL` permits `info`, i.e. the default). The old `logRoutesTable` option keeps working as a deprecated alias (`logRouteTable` wins when both are set).

  - **`bootstrap({ middlewares: [...] })`** is the new plural option name for the global middleware pipeline. The singular `middleware` is kept as a deprecated alias (`middlewares` wins when both are set), so existing apps keep working.

## 5.15.1

### Patch Changes

- [#321](https://github.com/forinda/kick-js/pull/321) [`5dc5a99`](https://github.com/forinda/kick-js/commit/5dc5a991df7c92dd7c369f6f87a3b005ba3dea13) Thanks [@forinda](https://github.com/forinda)! - Fix two `kick dev` (Vite) lifecycle gaps — neither was Windows-specific, though Windows made the shutdown one worse.
  - **App now bootstraps at startup, not on first request.** The dev-server plugin evaluated the app lazily via `ssrLoadModule` inside the request middleware, so `bootstrap()`, adapter `afterStart`, and your startup logs didn't run until the first HTTP request hit. The plugin now warms the module once the HTTP server is listening, so `kick dev` behaves like `node`/`tsx` — logs + adapters + the server come up immediately.
  - **Graceful shutdown now runs on Ctrl+C in dev.** The app deliberately suppresses its own SIGINT/SIGTERM handlers in dev (Vite owns the lifecycle), and the CLI dev server only closed Vite — so `adapter.shutdown()`, request draining, and shutdown logs never ran. `Application.start()` now exposes its `shutdown()` on `globalThis` in dev, and `kick dev` awaits it before tearing down Vite. Also wires `SIGBREAK` (Windows Ctrl+Break) since Windows never raises `SIGTERM`.

## 5.15.0

### Minor Changes

- [#311](https://github.com/forinda/kick-js/pull/311) [`90299cf`](https://github.com/forinda/kick-js/commit/90299cf76e6aa81776ed109db93ec5dcefea68c7) Thanks [@forinda](https://github.com/forinda)! - Add a `ContextKeys` registry so augmenting `ContextMeta` no longer breaks `dependsOn` on unrelated context decorators.

  `ContextMeta` was doing double duty: the value-type registry for `ctx.get`/`set` AND (via `keyof ContextMeta`) the valid-key registry for `dependsOn`. So the moment a project augmented `ContextMeta` for some keys, any contributor that `dependsOn`-ed a key you hadn't added to `ContextMeta` stopped compiling (`Type '"session"' is not assignable to type '"tenant" | "user"'`) — even though it was a perfectly valid contributor key.

  `dependsOn` is now typed against the **union** of `keyof ContextMeta` and the new key-only `ContextKeys` registry:

  ```ts
  declare module "@forinda/kickjs" {
    interface ContextMeta {
      tenant: { id: string; name: string };
    } // typed ctx.get
    interface ContextKeys {
      session: true;
    } // dependsOn-able, value stays unknown
  }
  ```

  Adding a value type via `ContextMeta` now always makes that key a valid `dependsOn` target, and you can register a dependsOn-able key without inventing a value type for it. Typo-protection and the empty-registry `string` fallback are preserved. Non-breaking: existing `ContextMeta`-only projects keep working unchanged.

### Patch Changes

- [#310](https://github.com/forinda/kick-js/pull/310) [`80e0fdf`](https://github.com/forinda/kick-js/commit/80e0fdf30d3d1b7e5d749cb015f77891847eefa6) Thanks [@forinda](https://github.com/forinda)! - Deprecate `defineAugmentation`. It's a no-op at both runtime and the type level — the `declare module '@forinda/kickjs' { … }` block alone provides the augmentation, and the `.kickjs/types/kick__augmentations.d.ts` catalogue it feeds is documentation-only. Prefer a plain `declare module` block with a JSDoc comment on your own interface. `defineAugmentation` and the `kick/augmentations` typegen plugin will be removed in a future major; no behaviour change for now.

- [#307](https://github.com/forinda/kick-js/pull/307) [`541ae2b`](https://github.com/forinda/kick-js/commit/541ae2bb2ce7325229d17d47c95432a97268c504) Thanks [@forinda](https://github.com/forinda)! - Make `zod` a truly optional peer dependency. `src/config/env.ts` previously did a top-level `import { z } from 'zod'` and built `baseEnvSchema` eagerly; since the env module is re-exported from the main entry, `import { anything } from '@forinda/kickjs'` pulled zod into the eager graph and crashed at build/load time for apps that validate env with Valibot/Yup/Standard Schema and never installed zod.

  zod is now lazy-loaded only when the Zod env helpers (`baseEnvSchema`, `defineEnv`, `loadEnv`) are actually used, with a clear error if it's missing. `baseEnvSchema` is now a lazy view that doesn't construct (or load zod) until accessed. The non-zod path (`loadEnvFromSchema`) needs no zod at all. `zod` is also marked `optional` in `peerDependenciesMeta`.

- [#307](https://github.com/forinda/kick-js/pull/307) [`541ae2b`](https://github.com/forinda/kick-js/commit/541ae2bb2ce7325229d17d47c95432a97268c504) Thanks [@forinda](https://github.com/forinda)! - Fix asset manager interfering with controller typegen, and make `assets.x.y()` resolve in dev for `kick.config.ts` projects.
  - **Typegen runner is now per-plugin isolated.** A throw in one typegen plugin (e.g. `kick/assets`) no longer aborts the whole pass — it's reported as an `error` and the remaining plugins (e.g. `kick/routes`) still run. Previously one failing plugin left the controller route types ungenerated.
  - **The stale-file sweep is now an allowlist, not a denylist.** It only removes the known pre-carve legacy filenames (`assets.d.ts`, `env.ts`, `routes.ts`) and never touches unknown/custom files. Previously, when the plugin pass returned nothing (e.g. it aborted), the sweep deleted live `kick__routes.ts` / `kick__assets.d.ts` — wiping controller types project-wide.
  - **Dev-mode asset resolution now works with `kick.config.ts`.** The runtime resolver reads config synchronously and can't transpile TS, so a `.ts`-config project had no manifest to resolve from until the first production build (`assets.x.y()` threw `UnknownAssetError`). The CLI now mirrors the JSON-serialisable `assetMap` + `build.outDir` into `.kickjs/kick.config.json` whenever it loads the config, and the runtime resolver reads that snapshot as a fallback.

## 5.14.2

### Patch Changes

- Updated dependencies [[`020c4d0`](https://github.com/forinda/kick-js/commit/020c4d05bc948907207b5e70d9ee9c2341bbb9c4), [`fd786f8`](https://github.com/forinda/kick-js/commit/fd786f8ef2bca43658b4263109d9f5f6977101a5)]:
  - @forinda/kickjs-schema@0.1.2

## 5.14.1

### Patch Changes

- Updated dependencies [[`edcdb33`](https://github.com/forinda/kick-js/commit/edcdb33bdcba2057dfa325fd8ca0474d73cdb50b)]:
  - @forinda/kickjs-schema@0.1.1

## 5.14.0

### Minor Changes

- [#295](https://github.com/forinda/kick-js/pull/295) [`f04da5b`](https://github.com/forinda/kick-js/commit/f04da5b9ac7d496a57d357f2b8d4d2a2c9507e62) Thanks [@forinda](https://github.com/forinda)! - Add `defineContextDecorator.withParams<P>()(spec)` and `defineHttpContextDecorator.withParams<P>()(spec)` curried entry points.

  Fixes the partial-inference problem on parameterised contributors. The positional `defineContextDecorator<K, D, P, Ctx>(spec)` signature forces adopters to spell `K` and `D` the moment they want to specify the per-call params shape `P` — which drops automatic `deps` inference, so `(ctx, deps, params) => …` resolvers end up with `deps` typed as `Record<string, never>` (or worse, the wrong shape) unless the deps type is duplicated by hand.

  The curried form takes only `P`; `K` (from `spec.key` literal), `D` (from `spec.deps` value shape), and `Ctx` all infer from the spec:

  ```ts
  const LoadTenant = defineContextDecorator.withParams<{
    source: "header" | "subdomain";
  }>()({
    key: "tenant",
    deps: { repo: TENANT_REPO }, // D inferred
    paramDefaults: { source: "header" },
    resolve: (ctx, { repo }, params) => repo.findFor(ctx, params),
  });
  ```

  The positional form keeps working unchanged for back-compat.

- [#291](https://github.com/forinda/kick-js/pull/291) [`0d9a895`](https://github.com/forinda/kick-js/commit/0d9a8955f358f8ca8be8aca169dfa38285c48f50) Thanks [@forinda](https://github.com/forinda)! - Schema-agnostic validation abstraction

  **New package: `@forinda/kickjs-schema`**

  - `KickSchema` interface — unified `safeParse()`, `toJsonSchema()`, `_raw`
  - `SchemaIssue` — normalized error format (path, message, code, expected, received)
  - `detectSchema()` — auto-detects KickSchema, Zod, Valibot, Yup, Standard Schema v1, functions, and duck-typed schemas
  - `registerAdapter()` — plug in custom schema libraries at runtime
  - `InferSchemaOutput<T>` — type-level inference for Zod, Valibot, Standard Schema, and KickSchema

  **Adapters (tree-shakable sub-exports):**

  - `@forinda/kickjs-schema/zod` — `fromZod()` with full issue normalization and JSON Schema via `.toJSONSchema()`
  - `@forinda/kickjs-schema/valibot` — `fromValibot()` with issue mapping and JSON Schema via `@valibot/to-json-schema`
  - `@forinda/kickjs-schema/yup` — `fromYup()` with `validateSync` error mapping and JSON Schema from `describe()` metadata

  **Framework integration:**

  - `validate()` middleware uses `detectSchema()` — accepts any supported schema library
  - Swagger `SchemaParser` uses `detectSchema().toJsonSchema()` instead of Zod-specific conversion
  - MCP adapter uses `detectSchema()` for tool input/output schema conversion
  - `loadEnvFromSchema()` — schema-agnostic env loader alongside existing Zod-only `loadEnv()`

  **Typegen:**

  - New `schemaValidator: 'kickjs-schema'` option emits `InferSchemaOutput<>` for route body/query/params and env types
  - Default `'zod'` unchanged — fully backward compatible
  - CLI: `kick typegen --schema-validator kickjs-schema`

- [#297](https://github.com/forinda/kick-js/pull/297) [`a4fc68c`](https://github.com/forinda/kick-js/commit/a4fc68c991b996cae08800e7e9c1f0e8f39eaaeb) Thanks [@forinda](https://github.com/forinda)! - Fix schema-driven env typing end-to-end across `@forinda/kickjs-schema`, `loadEnvFromSchema`, and `kick typegen`.

  **`@forinda/kickjs-schema`**

  - `fromZod` / `fromValibot` / `fromYup` now infer their output type from the wrapped schema via `InferSchemaOutput<TSchema>`. Previously the `<TOutput = unknown>` generic defaulted to `unknown` whenever the caller didn't spell the output type explicitly — every wrapped schema landed at `KickSchema<unknown>` and propagated `unknown` into `KickEnv`. The explicit `<TOutput>` overload was dropped because TypeScript overload resolution always picked it with `TOutput = unknown` before reaching the inferring overload; adopters who want to spell the output type explicitly can cast (`fromZod(s) as KickSchema<MyShape>`) instead.
  - `InferSchemaOutput<T>` now resolves the Standard Schema brand (`~standard.types.output`) before Zod's `_output` (Zod v4 sometimes types `_output` as `never` on object schemas, which would mask the real shape), and adds a final branch for Yup's `__outputType`.

  **`@forinda/kickjs`**

  - `loadEnvFromSchema` now takes `<TSchema>(schema: TSchema): InferSchemaOutput<TSchema>` so the call site lands at the real env shape instead of `Record<string, unknown>`. A second overload preserves the `Record<string, unknown>` fallback for adopters who pass a runtime-only validator with no static brand.

  **`@forinda/kickjs-cli`**

  - `kick typegen` env-file detection regex broadened to match `fromZod(...)` / `fromValibot(...)` / `fromYup(...)` / `loadEnvFromSchema(...)` in addition to the legacy `defineEnv(...)`. Projects migrating off `defineEnv` to the schema-agnostic loader no longer get a silent `kick/env: skipped`.
  - Env renderer flattens the kickjs-schema inference via a mapped-type identity (`type _Resolved = { [K in keyof _Raw]: _Raw[K] }`) so `interface KickEnv extends _Resolved {}` lands at an object type TS accepts. Without it, `InferSchemaOutput<typeof envSchema>` stays as a conditional type and the interface extension errors with TS2312 ("interface can only extend an object type with statically known members") even when the conditional resolves to a plain object.

### Patch Changes

- Updated dependencies [[`0d9a895`](https://github.com/forinda/kick-js/commit/0d9a8955f358f8ca8be8aca169dfa38285c48f50), [`a4fc68c`](https://github.com/forinda/kick-js/commit/a4fc68c991b996cae08800e7e9c1f0e8f39eaaeb)]:
  - @forinda/kickjs-schema@0.1.0

## 5.14.0-alpha.0

### Minor Changes

- [#295](https://github.com/forinda/kick-js/pull/295) [`f04da5b`](https://github.com/forinda/kick-js/commit/f04da5b9ac7d496a57d357f2b8d4d2a2c9507e62) Thanks [@forinda](https://github.com/forinda)! - Add `defineContextDecorator.withParams<P>()(spec)` and `defineHttpContextDecorator.withParams<P>()(spec)` curried entry points.

  Fixes the partial-inference problem on parameterised contributors. The positional `defineContextDecorator<K, D, P, Ctx>(spec)` signature forces adopters to spell `K` and `D` the moment they want to specify the per-call params shape `P` — which drops automatic `deps` inference, so `(ctx, deps, params) => …` resolvers end up with `deps` typed as `Record<string, never>` (or worse, the wrong shape) unless the deps type is duplicated by hand.

  The curried form takes only `P`; `K` (from `spec.key` literal), `D` (from `spec.deps` value shape), and `Ctx` all infer from the spec:

  ```ts
  const LoadTenant = defineContextDecorator.withParams<{
    source: "header" | "subdomain";
  }>()({
    key: "tenant",
    deps: { repo: TENANT_REPO }, // D inferred
    paramDefaults: { source: "header" },
    resolve: (ctx, { repo }, params) => repo.findFor(ctx, params),
  });
  ```

  The positional form keeps working unchanged for back-compat.

- [#291](https://github.com/forinda/kick-js/pull/291) [`0d9a895`](https://github.com/forinda/kick-js/commit/0d9a8955f358f8ca8be8aca169dfa38285c48f50) Thanks [@forinda](https://github.com/forinda)! - Schema-agnostic validation abstraction

  **New package: `@forinda/kickjs-schema`**

  - `KickSchema` interface — unified `safeParse()`, `toJsonSchema()`, `_raw`
  - `SchemaIssue` — normalized error format (path, message, code, expected, received)
  - `detectSchema()` — auto-detects KickSchema, Zod, Valibot, Yup, Standard Schema v1, functions, and duck-typed schemas
  - `registerAdapter()` — plug in custom schema libraries at runtime
  - `InferSchemaOutput<T>` — type-level inference for Zod, Valibot, Standard Schema, and KickSchema

  **Adapters (tree-shakable sub-exports):**

  - `@forinda/kickjs-schema/zod` — `fromZod()` with full issue normalization and JSON Schema via `.toJSONSchema()`
  - `@forinda/kickjs-schema/valibot` — `fromValibot()` with issue mapping and JSON Schema via `@valibot/to-json-schema`
  - `@forinda/kickjs-schema/yup` — `fromYup()` with `validateSync` error mapping and JSON Schema from `describe()` metadata

  **Framework integration:**

  - `validate()` middleware uses `detectSchema()` — accepts any supported schema library
  - Swagger `SchemaParser` uses `detectSchema().toJsonSchema()` instead of Zod-specific conversion
  - MCP adapter uses `detectSchema()` for tool input/output schema conversion
  - `loadEnvFromSchema()` — schema-agnostic env loader alongside existing Zod-only `loadEnv()`

  **Typegen:**

  - New `schemaValidator: 'kickjs-schema'` option emits `InferSchemaOutput<>` for route body/query/params and env types
  - Default `'zod'` unchanged — fully backward compatible
  - CLI: `kick typegen --schema-validator kickjs-schema`

- [#297](https://github.com/forinda/kick-js/pull/297) [`a4fc68c`](https://github.com/forinda/kick-js/commit/a4fc68c991b996cae08800e7e9c1f0e8f39eaaeb) Thanks [@forinda](https://github.com/forinda)! - Fix schema-driven env typing end-to-end across `@forinda/kickjs-schema`, `loadEnvFromSchema`, and `kick typegen`.

  **`@forinda/kickjs-schema`**

  - `fromZod` / `fromValibot` / `fromYup` now infer their output type from the wrapped schema via `InferSchemaOutput<TSchema>`. Previously the `<TOutput = unknown>` generic defaulted to `unknown` whenever the caller didn't spell the output type explicitly — every wrapped schema landed at `KickSchema<unknown>` and propagated `unknown` into `KickEnv`. The explicit `<TOutput>` overload was dropped because TypeScript overload resolution always picked it with `TOutput = unknown` before reaching the inferring overload; adopters who want to spell the output type explicitly can cast (`fromZod(s) as KickSchema<MyShape>`) instead.
  - `InferSchemaOutput<T>` now resolves the Standard Schema brand (`~standard.types.output`) before Zod's `_output` (Zod v4 sometimes types `_output` as `never` on object schemas, which would mask the real shape), and adds a final branch for Yup's `__outputType`.

  **`@forinda/kickjs`**

  - `loadEnvFromSchema` now takes `<TSchema>(schema: TSchema): InferSchemaOutput<TSchema>` so the call site lands at the real env shape instead of `Record<string, unknown>`. A second overload preserves the `Record<string, unknown>` fallback for adopters who pass a runtime-only validator with no static brand.

  **`@forinda/kickjs-cli`**

  - `kick typegen` env-file detection regex broadened to match `fromZod(...)` / `fromValibot(...)` / `fromYup(...)` / `loadEnvFromSchema(...)` in addition to the legacy `defineEnv(...)`. Projects migrating off `defineEnv` to the schema-agnostic loader no longer get a silent `kick/env: skipped`.
  - Env renderer flattens the kickjs-schema inference via a mapped-type identity (`type _Resolved = { [K in keyof _Raw]: _Raw[K] }`) so `interface KickEnv extends _Resolved {}` lands at an object type TS accepts. Without it, `InferSchemaOutput<typeof envSchema>` stays as a conditional type and the interface extension errors with TS2312 ("interface can only extend an object type with statically known members") even when the conditional resolves to a plain object.

### Patch Changes

- Updated dependencies [[`0d9a895`](https://github.com/forinda/kick-js/commit/0d9a8955f358f8ca8be8aca169dfa38285c48f50), [`a4fc68c`](https://github.com/forinda/kick-js/commit/a4fc68c991b996cae08800e7e9c1f0e8f39eaaeb)]:
  - @forinda/kickjs-schema@0.1.0-alpha.0

## 5.13.1

### Patch Changes

- [#285](https://github.com/forinda/kick-js/pull/285) [`53c3938`](https://github.com/forinda/kick-js/commit/53c39381ab6b30b95a67af9900969f4bad2506cc) Thanks [@forinda](https://github.com/forinda)! - Fix constructor injection for tsx/ts-node, make Logger injectable, add colored log levels.
  - **Constructor injection fallback:** `createInstance` now derives constructor arity from `@Inject` metadata when `design:paramtypes` is absent (tsx, ts-node don't emit it). `@Inject(Token)` on constructor params works without `emitDecoratorMetadata`.
  - **Logger is now injectable:** `@Inject(Logger)` resolves to a default Logger singleton auto-registered during bootstrap. Previously Logger had no DI binding and `@Inject(Logger)` threw `No provider for Logger`.
  - **Colored log levels:** `ConsoleLoggerProvider` prefixes each line with a colored level tag (`INFO`, `WARN`, `ERROR`, `DEBUG`, `FATAL`). Colors auto-disable when `NO_COLOR` env is set or stdout is not a TTY.

## 5.13.0

### Minor Changes

- [#277](https://github.com/forinda/kick-js/pull/277) [`ace5e84`](https://github.com/forinda/kick-js/commit/ace5e8499b74a7b333fa6c6024f53ab5f5fd6ea8) Thanks [@forinda](https://github.com/forinda)! - feat(errors): structured KickError with code, cause, and fix hint

  Framework-thrown errors are now `KickError` instances — a multi-line, scannable shape with a stable code, a cause explanation, an actionable fix, and a docs URL.

  ```text
  KICK001: No provider for UserService

    Cause:
      UserService was requested from the DI container but no binding
      is registered. This usually means one of:
        • The class is decorated with @Service() / @Repository() / @Controller(),
          but its enclosing module isn't passed to bootstrap({ modules: [...] }).
        • The class isn't decorated at all (decorators register the binding).
        • You're injecting a token (created with createToken()) that nothing
          provides — add a Container.register(TOKEN, ...) call or a module that
          binds it.

    Fix:
      If UserService lives in a module, add the module to bootstrap:

        bootstrap({
          modules: [
            UsersModule,        // add this
            OtherModule,
          ],
        })

    Docs:
      https://kickjs.app/guide/dependency-injection#registering-services
  ```

  **First catalog pass — 5 errors upgraded:**

  | Code      | When it fires                                                                |
  | --------- | ---------------------------------------------------------------------------- |
  | `KICK001` | DI: no provider registered for the requested token                           |
  | `KICK002` | DI: REQUEST-scoped binding resolved without request-scope middleware mounted |
  | `KICK003` | DI: REQUEST-scoped binding resolved outside an HTTP request                  |
  | `KICK004` | Config: `@Value('X')` resolved but env var not set and no default given      |
  | `KICK005` | Module: `routes()` declared a path without `controller` or `router`          |

  More framework errors will migrate to `KickError` over time. Codes are stable and never reused.

  **API:**

  - `KickError` class — extends `Error`. Holds `code`, `summary`, `cause`, `fix`, `docsUrl`, `context`. `.message` carries the full multi-line plain-text body so Node's default `Error.toString()` surfaces the helpful version automatically.
  - `formatKickError(err, { color })` — ANSI-colored renderer for terminal output. Honors `NO_COLOR` / `FORCE_COLOR` env vars when the `color` option is omitted.
  - All five catalog entries exposed via factory functions (`noProviderError`, `envValueMissingError`, etc.) for use by adopters' own integrations.

  **Backward compat:** errors still `instanceof Error`. Adopter code that catches generic `Error` keeps working. The previous error `message` substrings are replaced — adopters matching on those (e.g. `err.message.includes('No binding found')`) need to update to match the new wording, OR — better — switch to matching on `err.code` which is stable.

  **Tests:** 17 new in `kick-error.test.ts` (class, formatter, ANSI gating, every catalog entry, code uniqueness). Full kickjs suite **509/509 pass**.

  Closes B.2 (first pass) from the roadmap.

- [#275](https://github.com/forinda/kick-js/pull/275) [`7101444`](https://github.com/forinda/kick-js/commit/7101444c77d2eb3352f45db437401ff0ded0e1a6) Thanks [@forinda](https://github.com/forinda)! - feat(http): RFC 9457 — Problem Details for HTTP APIs

  KickJS now ships first-class support for [RFC 9457](https://datatracker.ietf.org/doc/html/rfc9457) — the canonical shape for HTTP API error responses. Two entry points:

  **`ctx.problem.*`** — response helpers on `RequestContext`:

  ```ts
  ctx.problem({
    type: "https://api.example.com/problems/out-of-credit",
    status: 403,
    detail: "Your balance is 30, but that costs 50.",
    balance: 30, // extension per §3.2
  });

  ctx.problem.notFound({ detail: "User abc not found" });
  ctx.problem.validation(zodResult.error.issues);
  ```

  Each call sets `Content-Type: application/problem+json` and fills in defaults (`type` → `about:blank` per §3.1.1, `title` → IANA reason phrase per §3.1.4). Shortcuts: `badRequest`, `unauthorized`, `forbidden`, `notFound`, `conflict`, `unprocessable`, `tooManyRequests`, `internal`, plus the generic `ctx.problem({ status, ... })`.

  **`ProblemException`** — throw-from-anywhere class:

  ```ts
  throw ProblemException.forbidden({
    type: "https://api.example.com/problems/out-of-credit",
    detail: "Your balance is 30, but that costs 50.",
    balance: 30,
  });
  ```

  Extends `HttpException` so existing catches keep working. The framework error handler dispatches `ProblemException` first and emits `application/problem+json`. Plain `HttpException` keeps its existing `{ message }` JSON shape — backward compatible by detection (data-driven), not by config.

  **Deprecated** (`@deprecated` JSDoc, no runtime change):

  - `ctx.notFound()` → use `ctx.problem.notFound()`
  - `ctx.badRequest()` → use `ctx.problem.badRequest()`

  `ctx.json`, `ctx.created`, `ctx.noContent`, `ctx.html`, `ctx.download`, `ctx.render` are **not** deprecated — they're generic response helpers, orthogonal to the error-format question RFC 9457 answers.

  **New exports** from `@forinda/kickjs`:

  - `ProblemException` class
  - `ProblemDetails` type
  - `normalizeProblem(input)` helper (fills defaults — used internally, exposed for adopters writing their own response paths)
  - `defaultProblemTitle(status)` helper (IANA reason phrase lookup)

  **No bootstrap or kick.config.ts knob.** Adopters opt in per call site by reaching for the new helpers — no global flag, no migration deadline.

  Docs: `docs/guide/error-handling.md` covers the new section with Zod-integration recipes and a comparison of the two entry points.

### Patch Changes

- [#283](https://github.com/forinda/kick-js/pull/283) [`a46927e`](https://github.com/forinda/kick-js/commit/a46927e9102ea67d25df633df2a55d782ab23a3c) Thanks [@forinda](https://github.com/forinda)! - Fix 3 bugs blocking MCP HTTP transport and auth forwarding:

  1. **Route mount order** — `notFoundHandler` was registered before adapter `beforeStart` hooks, causing `/_mcp/messages` to 404. Swapped ordering so adapters mount routes before the catch-all.
  2. **Auth header dropped** — `buildMcpServer` didn't forward the SDK's `extra` parameter (carrying `requestInfo.headers`) to `dispatchTool`, so `Authorization` headers never reached the internal Express dispatch.
  3. **SDK callback signature mismatch** — `@modelcontextprotocol/sdk` uses `(args, extra)` when `inputSchema` is present but `(extra)` when absent. Tools backed by GET/DELETE routes silently lost auth headers.

  Context decorators (`@LoadUser`, `@LoadTenant`, etc.) now flow auth through MCP-dispatched calls identically to direct HTTP.

## 5.12.1

### Patch Changes

- [#271](https://github.com/forinda/kick-js/pull/271) [`860b366`](https://github.com/forinda/kick-js/commit/860b366c01dec4d3dfe6b8f3d90d75e534cff8d8) Thanks [@forinda](https://github.com/forinda)! - chore(meta): focus npm keywords per-package, drop sibling self-references

  Every published package's `keywords` array used to list the entire `@forinda/kickjs-*` family — `@forinda/kickjs-auth` had `@forinda/kickjs-drizzle`, `@forinda/kickjs-prisma`, `@forinda/kickjs-vite` etc. in its keywords, none of which describe what the auth package does. That's classic keyword stuffing: npm's search algorithm doesn't reward it, some implementations actively demote noisy packages, and it diluted the genuine signal for each package.

  Rewrote the keywords on all 19 published packages so each array describes **that specific package** — what a developer would actually type into npm search to find it. A shared 4-keyword header (`kickjs`, `nodejs`, `typescript`, `decorator-driven`) stays on each package so the family is still discoverable as a family. Removed: every `@forinda/kickjs-*` sibling self-reference, irrelevant `vite` from non-vite packages, irrelevant `framework` / `backend` / `api` from leaf adapters, and generic `database` / `query-builder` from packages where it doesn't add signal.

  No code change, no test impact. Metadata-only — npm search ranking will refresh on next publish.

## 5.12.0

### Minor Changes

- [#266](https://github.com/forinda/kick-js/pull/266) [`462681b`](https://github.com/forinda/kick-js/commit/462681bd4254f93046f59fe187518f2b86b0e94a) Thanks [@forinda](https://github.com/forinda)! - deps: make `multer` an optional peer dependency; remove unused `cookie-parser`

  **multer** moves from `dependencies` to `peerDependencies` (range `^2.0.0`) with `peerDependenciesMeta.optional: true`. The package is now lazy-loaded via `createRequire(import.meta.url)` inside `upload.ts`, so importing `@forinda/kickjs` no longer touches `multer`. Adopters who never call `upload.single/array/none()` or use `@FileUpload` don't need it installed at all. If you do call those APIs without `multer` installed, you get a clear runtime error: `"@forinda/kickjs: file uploads require the 'multer' package, which is not installed. Install it: pnpm add multer"`.

  **cookie-parser** is removed entirely. It was never imported anywhere in the source — only mentioned in a `csrf.ts` JSDoc snippet as an example of middleware adopters should wire themselves. The `@types/cookie-parser` devDep is removed too.

  No breaking change for adopters who already have `multer` installed (pnpm/npm 7+ auto-install peers; pnpm strict mode surfaces a clear warning).

## 5.11.0

### Minor Changes

- [#265](https://github.com/forinda/kick-js/pull/265) [`187eb0b`](https://github.com/forinda/kick-js/commit/187eb0b2ce93b56dcccdc68febab95ed600c0ae4) Thanks [@forinda](https://github.com/forinda)! - refactor(logger): drop pino dependency, default to `ConsoleLoggerProvider`

  `@forinda/kickjs` no longer ships pino or pino-pretty. The default logger is now `ConsoleLoggerProvider`, which routes through `console.*` and has zero runtime dependencies. The pluggable `LoggerProvider` interface is unchanged — adopters who want pino, winston, bunyan, or anything else implement the same five-method contract and call `Logger.setProvider()` before `bootstrap()`. See `docs/guide/logging.md` for Pino, Winston, and silent-logger recipes.

  **Behavioural change for adopters relying on the default**: log lines lose pino's JSON envelope and `pino-pretty` colors. The new format is `[ComponentName] message`. If you depend on pino's output shape (structured fields, transports, log-aggregator-friendly JSON), copy the ~15-line PinoProvider snippet from `docs/guide/logging.md` and call `Logger.setProvider(new PinoProvider())` at startup.

  **Removed exports**: the `rootLogger` re-export from `@forinda/kickjs` and the `PinoLoggerProvider` class. The `LoggerProvider` interface, `ConsoleLoggerProvider`, `Logger`, and `createLogger` are unchanged.

  **CLI scaffolds**: `kick new` no longer pre-installs `pino` / `pino-pretty`, and the generated `vite.config.ts` no longer needs `ssr.external: ['pino', 'pino-pretty']`. Existing projects keep working without changes.

## 5.10.0

### Minor Changes

- [#262](https://github.com/forinda/kick-js/pull/262) [`fbe82c5`](https://github.com/forinda/kick-js/commit/fbe82c53082ae0c507b8e8ec85cd1fdbecb0e660) Thanks [@forinda](https://github.com/forinda)! - deps: move `zod` to `peerDependencies` in `@forinda/kickjs`; align `@forinda/kickjs-swagger` peer range

  **Why:** Pinning `zod` as a regular `dependency` of `@forinda/kickjs` meant adopters got whichever zod version kickjs happened to ship with — and couldn't upgrade to a newer zod release until kickjs cut a new version. Multiple zod copies in `node_modules` were also possible, with the well-known "schema built with copy A doesn't pass through `parse()` dispatched from copy B" failure mode on minor mismatches.

  Both packages now declare `zod: ^4.0.0` as a **peer dependency**, so the adopter picks the version. Within zod 4.x they can freely upgrade; for a future zod 5 they wait for kickjs to declare support (zod has historically had breaking majors).

  **`@forinda/kickjs`** — `zod` moved from `dependencies` to `peerDependencies` (required, not optional — `baseEnvSchema = z.object(...)` runs at module load when `@forinda/kickjs` is imported, so the framework can't load without zod present).

  **`@forinda/kickjs-swagger`** — peer range tightened from `>=4.0.0` to `^4.0.0` for consistency with kickjs. Stays optional: `schema-parser.ts` duck-types Zod schemas (no `import 'zod'` in `src/`) so adopters using non-Zod parsers (Joi, Valibot, Yup, ArkType) don't need zod at all.

  **Upgrade impact:**

  - Projects scaffolded with `kick new` already pin `zod: ^4.4.3` — no action required.
  - Projects on `npm install`, `yarn` (non-strict), or `pnpm install` without `--strict-peer-dependencies` will see a "missing peer dependency" warning if they don't have zod. Fix: `pnpm add zod` (or your package manager's equivalent).
  - Projects using pnpm with `strict-peer-dependencies=true` or npm 7+ with `--legacy-peer-deps=false` will hard-fail until they add zod themselves.

  No runtime API change. `import { z, baseEnvSchema, defineEnv, loadEnv, ... } from '@forinda/kickjs'` continues to work identically once zod is installed.

### Patch Changes

- [#263](https://github.com/forinda/kick-js/pull/263) [`e53f833`](https://github.com/forinda/kick-js/commit/e53f83358304fddfd10840a9f5a1ab603f184a2f) Thanks [@forinda](https://github.com/forinda)! - fix(assets): always return posix paths from `resolveAsset` / `assets.x.y()` / `useAssets()`

  `resolveAsset` now normalises returned paths to forward slashes on every platform. On Windows, it previously emitted native paths (`C:\Users\foo\dist\mails\welcome.ejs`), which broke:

  - splicing the result into URLs (`href` / `src` / CDN keys) — backslashes are invalid in URLs and silently corrupt the link
  - cross-host equality comparisons (a path produced on Windows vs. one on Linux)
  - substring assertions in adopters' tests

  Node's `fs.*` and Express's path-handling APIs accept either separator on Windows, so this change is safe for the common consumers — `express.static`, `res.sendFile`, `ejs.renderFile`, etc. The only adopter code it could break is something explicitly parsing Windows backslashes back out of the result, which would already be brittle.

  The internal manifest stays unchanged on disk; normalisation happens at the public-API boundary in `resolveAsset` only. The same value is then surfaced through `assets.x.y()`, `useAssets()`, and the `@Asset()` decorator.

## 5.9.2

### Patch Changes

- [#260](https://github.com/forinda/kick-js/pull/260) [`33e151b`](https://github.com/forinda/kick-js/commit/33e151b5cc9847254e91193edc05961aa0f7c931) Thanks [@forinda](https://github.com/forinda)! - fix(http): drop `DeepReadonly<>` from RequestContext getters; runtime warns via dev-only Proxy instead

  `RequestContext.{body,params,query,headers,file,files}` used to return `DeepReadonly<T>` (and `Readonly<>` for `headers`). The recursive conditional type interfered with TS narrowing — discriminated unions on `ctx.body`, drilldown into nested Zod-inferred shapes, and IDE jump-to-type all degraded — and slowed type-checking on deeply-nested payloads.

  The compile-time wrapper is gone. Runtime read-only enforcement now lives in a private `makeReadOnlyProxy()` helper:

  - **Dev (`NODE_ENV !== 'production'`)** — `ctx.body` returns a `Proxy` over `req.body` whose `set` / `deleteProperty` traps `console.warn` and leave the underlying object untouched. Strict-mode-safe (traps return `true`), so `ctx.body.foo = 'x'` doesn't throw mid-handler — it just warns + ignores the write.
  - **Production** — the Proxy is bypassed entirely; getters return `req.body` / `req.params` / etc. as-is. Zero overhead on the hot path.
  - Wrappers are cached per-target on `req` via a Symbol, so repeat access of `ctx.body` returns the same Proxy instance (stable under `===` across middleware / contributor / handler boundaries — relied on by router-builder's multi-RequestContext-per-request layout).

  The `DeepReadonly<T>` utility type stays exported (still useful for adopters who want to seal their own shapes). It just isn't applied to the framework's request getters anymore.

  Runtime read behavior is unchanged for callers — `ctx.body.email` still reads the email — but the TypeScript contract changed: assignment is no longer a compile-time error and now warns at dev time at runtime. Adopters who relied on the compile-time block should keep doing what they were doing (the contract is documented in JSDoc + warned at runtime). The Proxy is deep: nested mutations like `ctx.body.user.name = 'x'`, `ctx.files[0].fieldname = 'y'`, and `ctx.body.tags.push(...)` all surface the same warning, matching the prior `DeepReadonly<T>` depth at runtime instead of at the type level.

## 5.9.1

### Patch Changes

- [#254](https://github.com/forinda/kick-js/pull/254) [`d4bc212`](https://github.com/forinda/kick-js/commit/d4bc21292dedbb20ee1a952a43422a09afaf35fb) Thanks [@forinda](https://github.com/forinda)! - docs: README sweep — drop v4 references, switch examples to defineModule + factory shape, fix dead links

  Documentation-only patch bump so the updated READMEs ship to the npm-displayed package pages (npm always includes README.md in the tarball regardless of `files` field). No code or wire-format changes; safe to consume without changes.

  **`@forinda/kickjs`** — full rewrite of the README's getting-started. Was 60 lines using a `class implements AppModule` example with a deprecated `buildRoutes` import. Now walks through service → controller → module → registry → bootstrap in canonical v5 factory shape, with Zod validation, typed `Ctx<KickRoutes…>`, project-layout overview, and pointers to every relevant guide page.

  **`@forinda/kickjs-cli`** — add `bun` to the `--pm` flag list (the CLI's `kick new` prompt supports bun; the README was missing it).

  **`@forinda/kickjs-vite`** — fix dead doc link (`guide/vite-plugin` → `guide/hmr`; no `vite-plugin.md` exists, the HMR guide covers the plugin surface).

  **`@forinda/kickjs-auth`** — replace `kick add auth` install with `pnpm add @forinda/kickjs-auth`. The package was removed from the `kick add` registry; existing adopters who still depend on it install manually now, and the README points at the BYO Auth recipe for the canonical path forward.

  **`@forinda/kickjs-queue`** — list provider variants in the install section (`kick add queue:bullmq | rabbitmq | kafka | redis-pubsub`). README previously only mentioned BullMQ even though three other providers ship in the package.

  **`@forinda/kickjs-lint`** — scrub the stale v3 → v4 migration link suffix; point at the current DI Tokens guide instead.

  **`kickjs-devtools` (VS Code extension)** — disambiguate the naming collision with `@forinda/kickjs-devtools` (the runtime adapter that serves `/_debug/*`). Adds an explicit "VS Code editor extension, not the runtime adapter" callout, and recommends setting `secret: env.DEVTOOLS_SECRET` on the adapter for production gating.

  Root repo `README.md` is also rewritten (drop v4.2 banner, remove "Deprecated — going private in v5" table for packages already gone, switch Hello World to factory patterns, drop `kick g resolver` and `kick add auth` references, update `kick g agents` description to `.agents/` subfolder layout) — but that file isn't published, so it's a free-rider on this changeset.

## 5.9.0

### Minor Changes

- [#252](https://github.com/forinda/kick-js/pull/252) [`9f1e90e`](https://github.com/forinda/kick-js/commit/9f1e90e00160dfb3801e8bac451ace0aa7b3f37f) Thanks [@forinda](https://github.com/forinda)! - feat(devtools): render full introspect snapshot + surface module-level contributors with intact dependsOn

  Three related fixes addressing two adopter reports: the DevTools dashboard wasn't surfacing data that `introspect()` and context-contributor `dependsOn` were already providing.

  **1. PrimitiveRow renders all `IntrospectionSnapshot` fields**

  The server side has been collecting `introspect()` snapshots correctly for every adapter / plugin in `/_debug/topology`. The SPA's `PrimitiveRow` in `TopologyTab.tsx` only rendered `name`, `version`, `tokens.provides`, and `metrics` — silently dropping `state`, `tokens.requires`, `memoryBytes`, and `kind`. Adopters whose `introspect()` returned (say) `{ state, memoryBytes, tokens: { requires } }` saw a row with just the name.

  PrimitiveRow now renders all six fields, with `memoryBytes` formatted as B/KB/MB/GB and `state` rendered as key/value pairs (JSON-stringified for nested objects).

  **2. Module-level contributors surface via `Application.getContributors()`**

  The framework's `getContributors()` deliberately skipped module-level registrations because module instances aren't retained on the `Application` instance post-bootstrap. Adopters who declared `AppModule.contributors?()` returning a typed `dependsOn` saw the contributor missing entirely from the DevTools Contributors table, which read as "empty deps."

  `Application.setup()` now retains a snapshot of every module-level registration (just the frozen `{ key, dependsOn }` view — no `resolve` closures kept), and `getContributors()` returns those entries with `source: 'module'`. The snapshot is cleared at the start of each `setup()` pass so test harnesses and dev-server restarts don't accumulate stale entries.

  Per-route (method/class decorator) contributors still aren't enumerated — they live on the route registry and warrant a separate RPC; flagged as a follow-up.

  **3. `TopologyContributorEntry.source` widens to the full union**

  The kit's `source` field was typed as bare `string` with a JSDoc-documented enum; the server collapsed `'plugin' | 'global'` → `'adapter'` because of an earlier narrower mapping. Both are now removed: kit ships a proper `TopologyContributorSource` union (`'method' | 'class' | 'module' | 'adapter' | 'plugin' | 'global'`), and the server passes `source` through unchanged. Dashboards can now badge / filter by the real origin. Wire-format change is backward-compatible (new enum value added to an existing string field).

  **4. `IntrospectionSnapshot` reachable from `@forinda/kickjs` directly**

  `AppAdapter.introspect?()` and `KickPlugin.introspect?()` were typed as `unknown` — the JSDoc told adopters to import `IntrospectionSnapshot` from `@forinda/kickjs-devtools-kit` to satisfy the contract, taking on a dep just for the type. The snapshot type now lives canonically in `@forinda/kickjs` (`core/introspect.ts`); the kit's existing `IntrospectionSnapshot` stays structurally identical for back-compat. Adopters who don't already use the kit can write `introspect()` with full inference, no extra import:

  ```ts
  export const MyAdapter = defineAdapter({
    name: "MyAdapter",
    build: () => ({
      introspect() {
        // Return-type fully inferred — no `import type` needed.
        return {
          protocolVersion: 1,
          name: "MyAdapter",
          kind: "adapter",
          state: { connectedAt: Date.now() },
          memoryBytes: 12_345,
          tokens: { provides: ["REDIS"], requires: [] },
          version: "1.0",
          metrics: { activeConnections: 3 },
        };
      },
    }),
  });
  ```

  **Tests**

  `application-get-contributors.test.ts` adds three cases: `dependsOn` survives `getContributors()` (regression guard); module-level contributors appear after `setup()` with `source: 'module'` and intact `dependsOn`; re-setup doesn't accumulate stale module entries.

- [#253](https://github.com/forinda/kick-js/pull/253) [`652a6bf`](https://github.com/forinda/kick-js/commit/652a6bf0dbac1c4c288fc921bb2782f28c1207a4) Thanks [@forinda](https://github.com/forinda)! - feat(reactivity): `ref()` and `computed()` auto-unwrap on `JSON.stringify`

  Both `ref()` and `computed()` now implement `toJSON()` returning their current `value`. This means refs serialize transparently inside larger JSON payloads — adopters who keep adapter / plugin state in refs and surface it via `introspect()` no longer need to `.value`-unwrap manually at every call site:

  ```ts
  // Before — manual unwrap:
  introspect() {
    return {
      state: {
        connectedAt: this.connectedAt.value, // .value everywhere
        activeConnections: this.activeConnections.value,
      },
    }
  }

  // After — refs serialize as their value:
  introspect() {
    return {
      state: {
        connectedAt: this.connectedAt,        // JSON.stringify unwraps
        activeConnections: this.activeConnections,
      },
    }
  }
  ```

  `computed()` recomputes when stale on `toJSON` access — same cost as reading `.value`.

  The `Ref<T>` and `ComputedRef<T>` interfaces gain a `toJSON(): T` method to match.

  **`reactive()` is unchanged** — JSON.stringify walks its enumerable keys via the existing Proxy get-trap, already producing the correct shape. Test pins that behavior as a regression guard.

  **One-shot semantics**: `JSON.stringify` calls `toJSON` exactly once per value chain. `ref(ref(x))` serializes to `{"value": x}` rather than `x` because the inner ref's `toJSON` is reached via property walking, not a fresh substitution. The test suite documents this so a future "recursive unwrap" refactor doesn't land silently.

  Backward-compatible — `toJSON` is additive, and existing code that read `.value` continues to work unchanged.

## 5.8.0

### Minor Changes

- [#246](https://github.com/forinda/kick-js/pull/246) [`a94780c`](https://github.com/forinda/kick-js/commit/a94780c26ceee6355c4680a5aeed36d83664a021) Thanks [@forinda](https://github.com/forinda)! - feat(http): widen AdapterMiddleware.path + tighten handler typing + clarify lifecycle docs

  Three improvements to the adapter middleware contract, surfacing from a real-world bug-report investigation that found no bug — just sharp edges:

  **1. Widened path scope.** `AdapterMiddleware.path` now accepts `string | RegExp | (string | RegExp)[]` (new `MiddlewarePath` type, exported from `@forinda/kickjs`) instead of a bare `string`. Mirrors Express's native `app.use(path, …)` shape so adopters get the full range without learning a new mini-language:

  ```ts
  middleware() {
    return [
      { handler: rateLimit(), phase: 'beforeRoutes', path: ['/api', '/admin'] },
      { handler: csrf(), phase: 'afterGlobal', path: /^\/api\/v\d+\//, },
      { handler: bodyLog({ region: 'eu' }), phase: 'afterGlobal', path: ['/api', /^\/internal\//] },
    ]
  }
  ```

  The framework copies readonly arrays before passing to Express (`PathParams` requires a mutable array), so adopters can declare paths with `as const` without any runtime workaround.

  **2. Tighter `handler` typing.** `AdapterMiddleware.handler` is now `RequestHandler | ErrorRequestHandler` instead of `any`. Adapters that ship error-handling middleware get type checking; the union resolves via Express's arity-based dispatch.

  **3. Lifecycle JSDoc clarified.** The `MiddlewarePhase` JSDoc spells out the `afterRoutes` semantics — fires **only on fall-through** (no route matched, or a handler called `next()` without ending the response). Controllers that respond with `ctx.json(…)` end the chain and skip this phase. For per-response work (logging, metrics) the doc points adopters at `res.on('finish', …)` from an earlier phase instead. The `kick g middleware` generator template now embeds the same guidance so freshly scaffolded middleware files explain phase trade-offs at the point of use.

  New tests in `__tests__/adapter-middleware-path-patterns.test.ts` exercise every path shape (string prefix, array of strings, single RegExp, mixed array, `as const` readonly array, omitted). The existing `lifecycle-mount-order.test.ts` continues to lock in the order semantics.

### Patch Changes

- [#241](https://github.com/forinda/kick-js/pull/241) [`e0bf64b`](https://github.com/forinda/kick-js/commit/e0bf64b28e032bd2fee88ed397740430c7d74ae8) Thanks [@forinda](https://github.com/forinda)! - fix(http): preserve module/adapter/global context contributors across auto-derived router builds

  When a module returns `{ path, controller }` (auto-derive shape) instead of `{ path, router: buildRoutes(...) }`, the framework calls `buildRoutes(controller)` after `mod.routes()` returns. The internal `_externalContributorSources` slot was being cleared in a `finally` immediately after `mod.routes()` — so by the time `buildRoutes` ran, module-level, adapter-level, and global contributors were dropped from the pipeline. Any class/method-level `dependsOn` against a module-level key surfaced at boot as `MissingContributorError: Missing context contributor '<key>' required by '<dependent>' on route ...`.

  The slot lifetime now spans both `mod.routes()` and the subsequent per-route `buildRoutes(controller)` calls, then clears in a single `finally`. Existing modules that pre-built routers inside `routes()` were unaffected (they ran while the slot was still set) — this fix closes the gap for the documented `{ path, controller }` shape and `defineModule({ build: () => ({ contributors, routes }) })` pattern.

- [#245](https://github.com/forinda/kick-js/pull/245) [`a583829`](https://github.com/forinda/kick-js/commit/a5838298632e419389e3464779b9cb2f049d4392) Thanks [@forinda](https://github.com/forinda)! - test(http): lock in Application middleware lifecycle mount order

  Adds a dedicated test file (`__tests__/lifecycle-mount-order.test.ts`) that exercises every documented step of `Application.setup()` and asserts the runtime mount order through the real Express stack. Six cases:

  - `beforeMount` → `register()` → `beforeStart` hooks fire during `setup()` in adapter / plugin declaration order
  - `afterStart` only fires under `start()`, never `setup()` (the documented contract for `createTestApp` compatibility)
  - Per-request middleware fires in phase order: `beforeGlobal` (adapter) → plugin → user-declared global → `afterGlobal` (adapter) → `beforeRoutes` (adapter) → route handler
  - `afterRoutes` middleware does fire when a request falls through to the 404 handler — guards against accidentally short-circuiting the chain
  - Multiple adapters within the same phase fire in `dependsOn`-topological order at runtime (cascading from the existing construction-time sort to per-phase execution)
  - Plugin middleware fires before user-declared global middleware (§3c precedes §4)

  No production behaviour change — pure regression coverage for previously untested lifecycle contracts.

## 5.7.1

### Patch Changes

- [#238](https://github.com/forinda/kick-js/pull/238) [`4286e9f`](https://github.com/forinda/kick-js/commit/4286e9f37d5645837fb4a5753ff2e2bb6f198298) Thanks [@forinda](https://github.com/forinda)! - fix(core): restore typed `KickJsRegistry` overload on `@Autowired`

  The first overload — `<K extends keyof KickJsRegistry & string>(token: K)` —
  already exists on `@Inject` but was lost on `@Autowired` during the
  dual-position unification in forinda/kick-js#236. Without it, adopters lose
  string-literal narrowing + typo detection when reaching for `@Autowired`
  instead of `@Inject`, even though the two are interchangeable everywhere
  else.

  After `kick typegen` populates the registry, `@Autowired('kick/prisma/Client')`
  now autocompletes the key and typo'd literals become TS2345 errors, matching
  `@Inject` exactly. No runtime behaviour change.

## 5.7.0

### Minor Changes

- [#236](https://github.com/forinda/kick-js/pull/236) [`a5e6a33`](https://github.com/forinda/kick-js/commit/a5e6a331af581d62022025e499ff496055a9f89a) Thanks [@forinda](https://github.com/forinda)! - fix: close the four DX rough edges from forinda/kick-js#235

  Bundles all four reported issues into one PR per the request. Each lands independently — the failing surface for one didn't depend on any other — but a stacked PR keeps the review and CHANGELOG entry coherent.

  ### §1 — `ContextDecoratorTarget` is now publicly exported

  Adopters wrapping `defineHttpContextDecorator(...)` in a public method-decorator factory hit `TS4058` under `declaration: true` builds because the inferred return type referenced an internal symbol. The interface was already exported from `core/context-decorator.ts`; it just wasn't re-exported from `core/index.ts`. One-line fix — adopters can now annotate their wrapper's return type as `ContextDecoratorTarget` instead of re-deriving the legacy `MethodDecorator` shape locally.

  ```ts
  import {
    defineHttpContextDecorator,
    type ContextDecoratorTarget,
  } from '@forinda/kickjs'

  const RequirePermissionContext = defineHttpContextDecorator<...>({...})

  export function RequirePermission(code: PermissionCode): ContextDecoratorTarget {
    return RequirePermissionContext({ permissionCode: code })
  }
  ```

  ### §2 — `@Autowired` and `@Inject` work in either position

  Both decorators now accept the property-decorator position AND the constructor-parameter-decorator position. Pick whichever name reads better at the call site:

  ```ts
  @Service()
  class UserRepo {
    // Property position — both names work.
    @Autowired(DB) private db1!: KickDbClient;
    @Inject(DB) private db2!: KickDbClient;

    // Constructor parameter position — both names work.
    constructor(
      @Autowired(LOGGER) private logger: Logger,
      @Inject(CACHE) private cache: Cache
    ) {}
  }
  ```

  Runtime detects the position via the standard "third arg is a number" check (TypeScript's legacy parameter decorator signature) and routes to the correct metadata bucket (`AUTOWIRED` for properties keyed by prototype + name, `INJECT` for params keyed by constructor + index). The pre-existing no-token reflection-based forms (`@Autowired() private foo!: SomeClass` and `@Inject(SomeClass) foo`) keep working unchanged — `design:type` / `design:paramtypes` fallback still fires when token is undefined.

  7 new unit cases in `packages/kickjs/__tests__/inject-autowired-positions.test.ts` lock the matrix.

  ### §3 — mount-prefix `:params` propagate into `ctx.params` types

  Controllers mounted under a path with parameters (e.g. `/control/orgs/:id/extensions`) no longer need `params: orgIdParamsSchema` repeated on every route to type `ctx.params.id`. The typegen scanner now extracts each module's `routes()` body for `{ path, controller }` pairs and combines the mount path with the per-route path before extracting `:params`. Per-route `params: schema` declarations still override (schema wins over the URL-pattern fallback, as before).

  Multi-mount controllers (rare, e.g. v1 + v2 versioned variants) take the first mount's prefix; the per-route `params: schema` escape hatch handles asymmetric cases.

  6 new unit cases in `packages/cli/__tests__/scanner-mount-path-params.test.ts`.

  ### §4 — typegen warns when a decorated file isn't picked up by any module glob

  The default module template generates `import.meta.glob([patterns])` to side-effect-register decorated classes. Adopters who add a new file type (e.g. `context-decorators/*.ts`) and forget to extend the glob got silent registration drift — the decorator never fires, downstream hits a confusing `MissingContributorError` at request time.

  The typegen scanner now extracts every module file's globs, matches each decorated class file in the module subtree against them, and emits a `console.warn` for orphans:

  ```text
    kick typegen: 1 decorated class(es) not matched by any module's import.meta.glob():
      @Service RequireExtensionEnabled (src/modules/ext/context-decorators/require-extension.ts)
        → not picked up by any glob in src/modules/ext/ext.module.ts
  ```

  Surfaced at every `kick typegen` (and `kick dev` pre-typecheck) run. Doesn't fail the build — adopters who deliberately exclude files keep working — but the orphan is impossible to miss.

  9 new unit cases across `packages/cli/__tests__/scanner-orphaned-classes.test.ts` lock the glob-to-regex translator (`**/` → `(?:.+/)?`, `*` → `[^/]*`, `?` → `.`, negation patterns subtract) and `fileMatchesAnyGlob` semantics.

  ### Numbers

  | Package               | Before    | After           |
  | --------------------- | --------- | --------------- |
  | `@forinda/kickjs`     | 408 tests | 415 tests (+7)  |
  | `@forinda/kickjs-cli` | 276 tests | 291 tests (+15) |

  Minor bumps — all changes additive. Both `@Autowired`/`@Inject` working in either position is a behaviour widening (previously rejected positions now accept) so technically minor; the rest are additive surface (`ContextDecoratorTarget` export, new typegen warning) or scanner internals.

## 5.6.0

### Minor Changes

- [#221](https://github.com/forinda/kick-js/pull/221) [`7bc0d23`](https://github.com/forinda/kick-js/commit/7bc0d23084e1fcb8df346856dfb16bb5bd2f2f13) Thanks [@forinda](https://github.com/forinda)! - feat(kickjs): `RequestContext.signal` — `AbortSignal` for request-scoped cancellation

  `RequestContext` now exposes a `signal: AbortSignal` getter that fires when the underlying HTTP request closes (client disconnect, response sent, or timeout). Thread it through anything that takes an `AbortSignal` so the work cancels as soon as the client gives up.

  ```ts
  import {
    Controller,
    Get,
    Autowired,
    type RequestContext,
  } from "@forinda/kickjs";
  import { TasksRepository } from "./tasks.repository";

  @Controller()
  export class TasksController {
    @Autowired() private readonly tasks!: TasksRepository;

    @Get("/:id/full")
    async showFull(ctx: RequestContext) {
      const row = await this.tasks.findFullById(
        ctx.params.id as string,
        ctx.signal
      );
      if (!row) return ctx.notFound();
      ctx.json(row);
    }
  }
  ```

  The repo passes `signal` to `db.query.<table>.findUnique({ signal })`; if the client disconnects mid-flight, kickjs-db's M5.A.2 plumbing maps the abort to `RelationalQueryCancelledError` and short-circuits the in-flight query instead of churning a connection until completion.

  **Why this exists** — M5.A.2 (`@forinda/kickjs-db@5.6.0`) shipped the `signal?: AbortSignal` option on `FindManyOptions` / `FindFirstOptions` / `FindUniqueOptions` with a docstring that pointed adopters at "`RequestContext.signal` from kickjs-http". `RequestContext.signal` didn't actually exist yet; this release closes that gap so the integration story is honoured end-to-end.

  **Implementation note** — the per-request `AbortController` is cached on the underlying `req` object via a Symbol key, so the multiple `RequestContext` wrappers that router-builder constructs (one per middleware, one per contributor pipeline, one for the main handler) all observe the same signal. The signal aborts on either `req.on('close')` or `res.on('close')` — whichever fires first; subsequent closes are no-ops.

  Tests: 6 new unit cases in `packages/kickjs/__tests__/context-signal.test.ts` — initial-state, request-close abort, response-close abort, identity stability, shared-controller across multiple `RequestContext` wrappers for the same `req`, idempotency on repeated abort.

  Demonstrated end-to-end in `examples/task-kickdb-api`: `TasksController.showFull` (`GET /tasks/:id/full`), `WorkspacesController.showFull` (`GET /workspaces/:id/full`), and `WorkspacesController.ownedBy` (`GET /workspaces/owned-by/:userId`) all thread `ctx.signal` into the corresponding `findFullById` / `listOwnedByUser` repo methods.

  Closes the M5 exit-gate item that referenced `ctx.signal` literally. Additive — no breaking change. M5 "no major bumps" rule respected.

## 5.5.0

### Minor Changes

- [#191](https://github.com/forinda/kick-js/pull/191) [`dc86690`](https://github.com/forinda/kick-js/commit/dc866902a7ed736f0c16e4d7fd2eb44c55816077) Thanks [@forinda](https://github.com/forinda)! - `defineModule()` factory + simplified `routes()` shape — the fourth `define*` primitive lands and the codegen + docs sweep follows.

  ## `defineModule()` — new factory

  Mirrors `defineAdapter` / `definePlugin` / `defineContextDecorator` so adopters learn one mental model across all four primitives. The legacy `class FooModule implements AppModule { ... }` form keeps working — `bootstrap` accepts either shape and the loader discriminates at boot.

  ```ts
  const TasksModule = defineModule({
    name: "TasksModule",
    defaults: { scope: "public" },
    build: (config, { name }) => ({
      register(container) {
        container.registerInstance(`tasks:scope:${name}`, config.scope);
      },
      routes() {
        return { path: `/${config.scope}/tasks`, controller: TasksController };
      },
      contributors() {
        return [LoadTenant.registration];
      },
    }),
  });

  bootstrap({
    modules: [
      TasksModule(), // public scope (defaults)
      TasksModule.scoped("admin", { scope: "admin" }), // namespaced clone
    ],
  });
  ```

  - `(config?)` call form returns the module instance.
  - `.scoped(scopeName, config?)` returns a namespaced instance (build-context name becomes `${moduleName}:${scope}`).
  - `.definition` exposes the frozen options snapshot for tooling.

  `.async()` is intentionally **not** part of the surface. Module config has no async-resolution window: `register()` and `routes()` both run synchronously during bootstrap, before any adapter `beforeStart` hook fires. Adopters who need async-resolved config push it into an adapter and inject the resolved value into the module via DI tokens.

  Boot-time validation: missing `name`, missing `build`, non-function `build`, non-object options all throw `TypeError` immediately (typically module-load) so adopters get a clear error before bootstrap.

  ## `AppModuleEntry` union type

  `bootstrap({ modules })`, `KickPlugin.modules?()`, and `createTestApp({ modules })` now accept `AppModuleEntry = AppModuleClass | AppModule` so `defineModule`-output instances and legacy classes mix freely in the same array. The Application loader discriminates `typeof entry === 'function'` to dispatch — classes get `new`-ed, instances are used directly.

  ## `defineModules()` — fluent module-list builder

  ```ts
  import { bootstrap, defineModules } from "@forinda/kickjs";

  const modules = defineModules()
    .mount(HelloModule())
    .mount(TasksModule())
    .mount(AdminModule());

  await bootstrap({ modules });
  ```

  `defineModules()` returns a `ModuleList` (an `AppModuleEntry[]` subclass with a chainable `.mount()`). Drops into `bootstrap({ modules })` directly — no unwrap step — because `ModuleList extends Array<AppModuleEntry>`. Optional vararg seeds the list inline: `defineModules(HelloModule()).mount(TasksModule())` composes the two forms naturally.

  The plain `[X(), Y()]` array form keeps working — `defineModules()` is the fluent alternative for adopters who prefer the call-then-call pattern that mirrors `definePlugin().scoped(...)` / `defineAdapter()` elsewhere in the framework. Both produce the same shape internally.

  ## `ModuleRoutes` simplified — `controller` alone is sufficient

  ```ts
  // Before
  routes(): ModuleRoutes {
    return {
      path: '/users',
      router: buildRoutes(UserController),
      controller: UserController,
    }
  }

  // After
  routes() {
    return {
      path: '/users',
      controller: UserController,  // framework derives router via buildRoutes() internally
    }
  }
  ```

  The `router` field is now optional — when omitted, the framework calls `buildRoutes(controller)` itself. `controller` was already required for OpenAPI introspection via `SwaggerAdapter`, so the simplification removes the redundant `router: buildRoutes(...)` boilerplate without losing capability. Adopters who hand-build a router (composing multiple controllers, mounting third-party routers) keep passing `router` directly — both shapes are supported.

  Existing modules that still pass `router: buildRoutes(...)` keep working untouched. The new shape just removes the boilerplate going forward.

  ## CLI codegen sweep — `@forinda/kickjs-cli`

  Every module template (`generateModuleIndex` DDD, `generateRestModuleIndex`, `generateMinimalModuleIndex`, `cqrs.ts`'s `generateCqrsModuleIndex`, `scaffold.ts`'s `genModuleIndex`, `project-app.ts`'s `generateHelloModule`) now emits the `defineModule({ name, build })` form with the simplified `{ path, controller }` route shape.

  Each generated `routes()` carries a JSDoc hint demonstrating the array-return + per-entry `version` override so adopters discover that surface from the generated file, not from a separate doc:

  ```ts
  /**
   * Return an array to mount multiple route sets — each entry can
   * override the API version with a `version` field — the mount path
   * becomes `/{apiPrefix}/v{version}{path}`:
   *
   *   return [
   *     { path: '/tasks', version: 1, controller: TasksV1Controller },
   *     { path: '/tasks', version: 2, controller: TasksV2Controller },
   *   ]
   */
  ```

  The `kick g module` orchestrator updates `src/modules/index.ts` to insert the factory-call form (`TasksModule()`) — the type annotation switches from `AppModuleClass[]` to `AppModuleEntry[]`. The `kick rm module` regex updated to match both `Module` and `Module()` forms.

  The `definePlugin` generator's `modules()` return type updated to `AppModuleEntry[]` with a comment explaining that both class and factory forms work.

  The `kick g scaffold` command now refuses with an actionable message when the project pattern isn't `'ddd'` — the field-based scaffold templates only support the DDD layout today, so non-DDD projects need to use `kick g module` until the scaffold variants land.

  ## `@forinda/kickjs-testing`

  `CreateTestAppOptions.modules` switches to `AppModuleEntry[]` so test apps accept both shapes. The isolated-container path inside `createTestApp` discriminates class vs instance the same way Application does — classes get `new`-ed, factory output is used directly. `KickPlugin.modules()` typing in the test-plugin harness updated in lockstep.

  ## Docs sweep

  Active adopter-facing guides updated: `docs/guide/modules.md` (full rewrite leading with `defineModule`), `getting-started.md`, `project-structure.md` (canonical examples). `plugins.md`, `migration-from-express.md`, `testing.md`, `generators.md`, `tutorial-hmr-decorators.md`, `tutorial-generator-patterns.md` get the type-annotation rename so the `AppModuleEntry[]` story is consistent across the docs site. Versioned snapshots under `docs/versions/` left untouched (they're locked to their respective releases).

  ## What's deferred

  - `kick g scaffold` for REST / CQRS / minimal patterns — currently only emits DDD-shaped layouts. The command refuses on non-DDD projects with a clear error pointing at `kick g module` as the workaround.
  - Module-registry pattern for plugins (`.mount(module)` / `.use(module)` factory) — separate design conversation; the flat-array `modules?(): AppModuleEntry[]` is the stable shape for now.

- [#192](https://github.com/forinda/kick-js/pull/192) [`f5c91f5`](https://github.com/forinda/kick-js/commit/f5c91f53bb42af4ae42eb3fdec4b1d9f312ad1f0) Thanks [@forinda](https://github.com/forinda)! - `ModuleRegistry` + `setup(registry)` callback — imperative module registration alongside the static `modules: [...]` array. Lays the foundation for `.use(module)` (non-HTTP modules) without committing to its semantics yet.

  ## What's new

  ```ts
  import { bootstrap } from "@forinda/kickjs";

  await bootstrap({
    modules: [HelloModule()], // static — always mounted

    setup(registry) {
      if (process.env.ENABLE_ADMIN === "true") {
        registry.mount(AdminModule());
      }
      for (const tenant of TENANTS) {
        registry.mount(TenantModule.scoped(tenant.id, tenant));
      }
    },
  });
  ```

  - New `ModuleRegistry` type with one method: `.mount(module: AppModuleEntry)`. Internal collector `MutableModuleRegistry` is what bootstrap passes around; adopters interact through the interface.
  - New `ApplicationOptions.setup?(registry: ModuleRegistry)` callback on `bootstrap()`.
  - New `KickPlugin.setup?(registry: ModuleRegistry)` lifecycle hook on plugins. Runs after `plugin.modules?()` so plugins can mix static + dynamic registration in the same plugin.

  Order across the whole pipeline (preserved across bootstrap):

  1. plugin static modules (`plugin.modules?()`)
  2. plugin `setup()` calls (in plugin dependsOn-sorted order)
  3. user static modules (`options.modules`)
  4. user `setup()` callback

  The static `modules: [...]` array keeps working unchanged — `setup` is purely additive.

  ## Why only `.mount(module)` (not `.use`)

  `.mount` covers the HTTP-feature path that drives most adopter use today. A future `.use(module)` is planned for non-HTTP modules (queues, cron, workers, DI-only seeds) — adding it later won't be a breaking change because `ModuleRegistry` is the adopter-facing type and `mount()` is the only stable method on it now. Existing non-HTTP modules continue returning `null` from `routes()` and using `.mount()` (or staying in the static array) until `.use` lands.

  ## Soft deprecation

  `AppModuleClass` now carries a `@deprecated` JSDoc tag pointing at `defineModule({...})` + `AppModuleEntry`. The class form keeps working through v5 — no runtime warnings, no breaking changes — the annotation is a soft "prefer the factory form" hint shown in IDE tooltips.

  ## Tests

  - `MutableModuleRegistry`: starts-empty, mount-appends-in-order, accepts both class and instance forms, referentially-stable entries array, surface only exposes `mount`.
  - Application integration: bootstrap setup callback runs and threads mounts through the loader; plugin.setup runs before bootstrap.setup; missing setup is backwards compatible; plugin setup threads captured config.

  Suite: 375 → 385 tests (+10). Build + typecheck clean.

  ## Docs

  `docs/guide/modules.md` gains a "Conditional registration — `setup(registry)`" section. `docs/guide/plugins.md` adds `setup()` to the lifecycle table with a `modules() vs setup()` subsection covering when to use each.

### Patch Changes

- [#190](https://github.com/forinda/kick-js/pull/190) [`a812ad5`](https://github.com/forinda/kick-js/commit/a812ad5daa9c3acbe9583eec632a766dadafaea8) Thanks [@forinda](https://github.com/forinda)! - Harden `defineContextDecorator` based on review feedback. Six tightening passes, all backwards-compatible:

  1. **Boot-time spec validation.** `defineContextDecorator` now throws `TypeError` immediately if `spec` is missing/non-object, `spec.key` is empty, `spec.resolve` isn't a function, `spec.onError` is provided but not a function, or `spec.dependsOn` is provided but not an array. Adopters get definition-time errors (typically module load) instead of cryptic ContextMeta misses at first request.
  2. **Source-location capture.** Every registration now carries `definedAt: string` — a snapshot of `new Error().stack` taken at decorator-construction time. The contributor pipeline threads it into `MissingContributorError`'s message so boot-time errors print `declared at src/contributors/load-project.ts:42:18` instead of forcing adopters to grep for the key string.
  3. **Cleaner type story.** Replaced the trailing `as unknown as ContextDecorator<...>` double-cast with overloaded function signatures + `Object.assign` + `Object.freeze`. `decoratorOrFactory` now matches `ContextDecorator`'s call shapes structurally and properties are typed via the assign intersection — no more `as unknown` escape hatch in the factory's return path.
  4. **Meaningful `.name` on the returned decorator.** `console.log(LoadTenant)` now prints `[Function: ContextDecorator(tenant)]` instead of `[Function: decoratorOrFactory]`. Stack traces and devtools inspections name the contributor by its key.
  5. **Stale-comment sweep.** Dropped the "No runtime behaviour is wired in Phase 1" line — Phase 1 shipped, the topo-sort + runner + HTTP integration are all live. Replaced with a concrete pointer to the new boot-time validation.
  6. **Documented unsound `as D` cast.** `Object.freeze({ ...(spec.deps ?? ({} as D)) })` carries an inline comment explaining when the cast is sound (zero-deps default), when it isn't (non-empty `D` with `deps` omitted), and why the runner's loud-fail behaviour is the right tradeoff vs forcing `deps` non-optional in the spec.

  `MissingContributorError` gained a fourth optional constructor argument (`dependentDefinedAt?: string`) and a matching readonly field. Existing callers continue to work — the parameter is optional and falls back to the previous message format when absent.

  Suite: 366 → 373 tests (+7 — six validation cases + one declared-at assertion). Build + typecheck clean.

## 5.4.0

### Minor Changes

- [#169](https://github.com/forinda/kick-js/pull/169) [`937f514`](https://github.com/forinda/kick-js/commit/937f514d282111299298acabad931c0e7de5c8c7) Thanks [@forinda](https://github.com/forinda)! - `RequestContext.body`, `params`, `query`, `headers`, `file`, and `files`
  are now typed `DeepReadonly<T>` (or `Readonly<T>` for headers,
  `ReadonlyArray<...>` for files). This is a **type-only** change — no
  runtime difference, no `Object.freeze`, no perf cost — but adopter code
  that mutates these in place will start failing at compile time, **once
  `ctx` is properly typed**:

  ```ts
  // Before — silently accepted, even when bypassing Zod validation
  ctx.body.injectedField = "computed";
  ctx.headers.authorization = "fake";
  ctx.files!.push(extra);

  // After — tsc errors
  //   "Cannot assign to 'injectedField' because it is a read-only property."
  //   "Cannot assign to 'authorization' because it is a read-only property."
  //   "Property 'push' does not exist on type 'readonly any[]'."
  ```

  This matches the framework's existing rule — _writes flow through
  `ctx.set(key, value)` or a Context Contributor's return value, not by
  mutating the request bag in place_ — and now the type system enforces
  it.

  ::: tip Protection only kicks in for typed contexts
  The default generic for `RequestContext` is `any`, and `DeepReadonly<any>`
  collapses to `any`. Adopters who write `ctx: RequestContext` get no
  protection (and no breakage). Adopters who write
  `ctx: Ctx<KickRoutes.UserController['create']>` (or pass explicit
  generics like `RequestContext<CreateUserBody>`) get the readonly
  locks the changeset describes. The CLI scaffolders (`kick g scaffold`,
  `kick g controller`) already emit `Ctx<KickRoutes…>` by default, so
  freshly generated controllers see the protection automatically.
  :::

  ### Migration

  Most usages already comply. If you mutate one of these surfaces
  intentionally, two escape hatches:

  1. **Compute and stash** (preferred):
     ```ts
     const enriched = { ...ctx.body, computed: f(ctx.body) };
     ctx.set("enrichedBody", enriched);
     ```
  2. **Drop down to the raw Express handle**:
     ```ts
     (ctx.req.body as any).injectedField = "computed";
     ```

  The escape hatches stay supported. The default just stops surprising
  adopters who validated a payload with Zod, then watched a downstream
  middleware silently mutate it.

  `ctx.session`, `ctx.user`, `ctx.cookies`, and `ctx.requestId` are
  unchanged — those have legitimate write-side flows (auth strategies,
  session stores, etc.) and wrapping them in `Readonly` would create
  real friction.

  A new `DeepReadonly<T>` type alias is exported from
  `@forinda/kickjs` for adopters who want to apply the same lock to
  their own typed payloads.

## 5.3.1

### Patch Changes

- [#166](https://github.com/forinda/kick-js/pull/166) [`a6d0dd6`](https://github.com/forinda/kick-js/commit/a6d0dd6038b215c0ae3cbe1a20e11ba0d8b1c46e) Thanks [@forinda](https://github.com/forinda)! - Minify published build output via the tsdown / oxc minifier.

  - **Library packages** use `minify: { compress: true, mangle: false }`. Whitespace and comments are stripped and constants folded, but identifiers stay intact so adopter stack traces remain readable.
  - **CLI** uses `minify: { compress: true, mangle: true }`. The CLI is an operator tool, not a library — full mangle is fine and gives a smaller binary.

  Net effect: roughly 30–40% smaller `dist/*.mjs` per package on disk, no public-API or behavior change.

## 5.3.0

### Minor Changes

- [#161](https://github.com/forinda/kick-js/pull/161) [`5de61d9`](https://github.com/forinda/kick-js/commit/5de61d9a9cd99bac3e1e271a36b092fa7bf7ad98) Thanks [@forinda](https://github.com/forinda)! - Add `withBuilder()` factory alongside `@Builder`. Both share the same runtime via the new internal `attachBuilder()` helper.

  ```ts
  // Decorator form — opt into typing with one line
  @Builder
  class UserDto {
    name!: string;
    email!: string;
    declare static readonly builder: () => BuilderOf<UserDto>;
  }

  // Factory form — same runtime, types inferred automatically
  class TaskDtoBase {
    title!: string;
    done!: boolean;
  }
  export const TaskDto = withBuilder(TaskDtoBase);
  export type TaskDto = InstanceType<typeof TaskDto>;
  ```

  `readonly` keeps SonarQube's `typescript:S1444` quiet — the runtime assigns `target.builder` once at decoration time and never reassigns it. Existing `@Builder` adopters keep working without changes; the typing opt-in is additive.
