# @forinda/kickjs-devtools

## 7.19.4

### Patch Changes

- [#1206](https://github.com/forinda/kick-js/pull/1206) [`a2c9e2c`](https://github.com/forinda/kick-js/commit/a2c9e2ca205913649f4f52796c6a8cd67d89bfbb) Thanks [@forinda](https://github.com/forinda)! - The `/_debug` dashboard is built on Solid 2 (`solid-js` 2.0, `@solidjs/web`, `@solidjs/vite-plugin` 3). No change to the adapter or its endpoints.

## 7.19.3

### Patch Changes

- [#1156](https://github.com/forinda/kick-js/pull/1156) [`50327cb`](https://github.com/forinda/kick-js/commit/50327cb6c988bf6bc5a58d927ffc823d9749993e) Thanks [@forinda](https://github.com/forinda)! - JSDoc for the remaining public exports, shown on hover in editors.

- [#1152](https://github.com/forinda/kick-js/pull/1152) [`0656616`](https://github.com/forinda/kick-js/commit/0656616a5c4c67f01a11d10f3507cd78762d09da) Thanks [@forinda](https://github.com/forinda)! - JSDoc and messages now link https://kickjs.app instead of repo files and design-note sections.
  
  - Every public decorator and adapter has JSDoc with a `@see` link to its guide, shown on hover. New JSDoc for `@Get`, `@Post`, `@Put`, `@Delete`, `@Patch`, `@Cacheable`, `@CacheResponse`, `KickCronAdapter`, `InertiaAdapter`, `StorageAdapter`, `KickView` and `SocketIoAdapter`.
  - JSDoc that a statement had separated from its export is back on it, so editors show it: `session`, `DevToolsAdapter`, `defineTenancy`, `ContextMetaKey`, `VIEW_RENDERER`, `ResolvedRelation`, `useFileLoader`, `useStripTypes`, `useClientFiles`.
  - Messages that pointed at design-note sections or `guide/…` paths now give the page's URL: `defineModule` and `defineContextDecorator` option errors, kick-lint's token suggestion, and `kick` runtime swap's manual-step note.
- Updated dependencies [[`50327cb`](https://github.com/forinda/kick-js/commit/50327cb6c988bf6bc5a58d927ffc823d9749993e), [`0656616`](https://github.com/forinda/kick-js/commit/0656616a5c4c67f01a11d10f3507cd78762d09da)]:
  - @forinda/kickjs-devtools-kit@7.3.1
  - @forinda/kickjs-schema@0.2.5

## 7.19.2

### Patch Changes

- [#1131](https://github.com/forinda/kick-js/pull/1131) [`bf2d2aa`](https://github.com/forinda/kick-js/commit/bf2d2aaa103528d60688ade5db015a9122c564f7) Thanks [@forinda](https://github.com/forinda)! - `app.configOrigins()` lists sections declared `.optional()` too, marked `optional: true`, after the bound ones. They were left out, so the devtools Config panel didn't show a section like the `kick add storage` file's `S3Settings.optional()` while files were on disk. The panel labels them "(optional)".
- Updated dependencies []:
  - @forinda/kickjs-devtools-kit@7.3.0

## 7.19.1

### Patch Changes

- [#1113](https://github.com/forinda/kick-js/pull/1113) [`0aaa4ac`](https://github.com/forinda/kick-js/commit/0aaa4ac04069c4226d1f10217b48430bdc789751) Thanks [@forinda](https://github.com/forinda)! - The DevTools event bus keeps working after a dev reload. `Container.reset()` carried the closed bus over to the new app, so `/_debug/_bus` refused every connection until the server restarted, which left the Activity tab and other live updates quiet. A generated token now also lasts for the whole process, so a dashboard left open stays signed in across reloads.

- [#1115](https://github.com/forinda/kick-js/pull/1115) [`1805821`](https://github.com/forinda/kick-js/commit/18058214cbcd09282f79062209d14ac3bf6cae19) Thanks [@forinda](https://github.com/forinda)! - The Jobs tab shows its page controls where you land. An app whose only queues come from a `jobInspector()` now opens on **Queues**, with the right count on the chip, instead of an empty **Scheduled** view reading "Queues 0". **Scheduled** now pages too, with the same controls and page size as **Queues**.

## 7.19.0

### Minor Changes

- [#1098](https://github.com/forinda/kick-js/pull/1098) [`fbdb688`](https://github.com/forinda/kick-js/commit/fbdb6880928bb3f7360061d320c32b1a68df7a34) Thanks [@forinda](https://github.com/forinda)! - The Jobs tab handles large queues. Queued jobs are paged — 10, 25 or 50 to a page (remembered in the browser), with first / previous / next / last and "1–50 of 12,340" — where "Load more" stopped at the first 100 jobs of a state. A filter matches id, name or failure reason: `/_debug/jobs/list?q=` scans the state on the server, a thousand jobs per request, and says how far it got so the tab can search further; `#id` opens a job directly. The Scheduled view filters by name, handler, description or schedule. A filtered queue list reloads when you page or change the filter instead of every few seconds.

## 7.18.3

### Patch Changes

- [#1080](https://github.com/forinda/kick-js/pull/1080) [`7c4349b`](https://github.com/forinda/kick-js/commit/7c4349bff05aa9e08b3155cd4a5fc9ee76cfae99) Thanks [@forinda](https://github.com/forinda)! - Clicking a route on the Routes tab opens its runner every time. In a busy app, every DI resolve made the dashboard refetch all its data and rebuild the route list, sometimes many times a second, so a click could land on a row that was being replaced. The dashboard now refetches at most once a second after container changes, and keeps the list as it is when the routes haven't changed.

- [#1081](https://github.com/forinda/kick-js/pull/1081) [`3de4946`](https://github.com/forinda/kick-js/commit/3de49467947467f42acd376017cf5429968cc1cd) Thanks [@forinda](https://github.com/forinda)! - The API runner's HTML preview runs the page's scripts, so pages that render with JavaScript — Swagger UI, ReDoc, an SPA — no longer show blank. They run in an isolated frame that can't reach the dashboard, its token or your app's cookies; a page that fetches data from your API may still fail there on CORS.

## 7.18.2

### Patch Changes

- [#1077](https://github.com/forinda/kick-js/pull/1077) [`984ab71`](https://github.com/forinda/kick-js/commit/984ab7169a5fe5b7d3af6d3dcaaab5e41ce132eb) Thanks [@forinda](https://github.com/forinda)! - The Routes tab shows controller names as written (`NotesController`) instead of in capitals with wide letter-spacing, which made multi-word names hard to read.

## 7.18.1

### Patch Changes

- [#1062](https://github.com/forinda/kick-js/pull/1062) [`2e67b64`](https://github.com/forinda/kick-js/commit/2e67b64f7e51054f9f47b68224e0a6a903c35056) Thanks [@forinda](https://github.com/forinda)! - DevTools Routes tab: "Expand all" / "Collapse all" looks only at the controller groups on screen, so a remembered group that's filtered out or no longer exists doesn't make it offer "Expand all" with nothing to expand.

## 7.18.0

### Minor Changes

- [#1059](https://github.com/forinda/kick-js/pull/1059) [`0783f5f`](https://github.com/forinda/kick-js/commit/0783f5f8cf7e2e6e28abb7b528b2d71c809f3b3f) Thanks [@forinda](https://github.com/forinda)! - DevTools Config tab: each group (the env schema, each settings section) collapses, with its variable and unset counts in the header and an "Expand all" / "Collapse all" toggle when there's more than one. Collapsed groups are remembered.

- [#1060](https://github.com/forinda/kick-js/pull/1060) [`5e0e87d`](https://github.com/forinda/kick-js/commit/5e0e87dc721afa7660a05e5ca00465c8bf6232ef) Thanks [@forinda](https://github.com/forinda)! - DevTools hides the dashboard while it can't reach the app. Instead of a small banner over the last data the app sent, the tabs are replaced by a "Can't reach the app" panel and can't be clicked or reached with the keyboard, and search (⌘K) is off. The dashboard comes back on the same tab once the app answers again.

## 7.17.0

### Minor Changes

- [#1012](https://github.com/forinda/kick-js/pull/1012) [`667eb02`](https://github.com/forinda/kick-js/commit/667eb02470ef3a2d1dbb2a979069f3229192c320) Thanks [@forinda](https://github.com/forinda)! - Routes and the API runner:
  
  - **Routes list:** each route shows one compact pill (`2 flags · ctx 1`) instead of the flag values, so paths stay readable. Search also matches flag names (`auth.public`) and contributor keys.
  - **API runner:** now tabbed — **Request** (params, query, headers, body, save to variable), **Meta** (the route's flags and context contributors), **Snippet**, **History** and **Settings**. The response stays below whichever tab is open.
  - **Flag values in Meta:** an object reads as key/value rows, and a list (a long `permissions` list, say) as chips that fold after eight.

### Patch Changes

- Updated dependencies []:
  - @forinda/kickjs-devtools-kit@7.3.0

## 7.16.0

### Minor Changes

- [#1005](https://github.com/forinda/kick-js/pull/1005) [`213d8b3`](https://github.com/forinda/kick-js/commit/213d8b38ee9bab525c5eb5140893e2e2d7b92730) Thanks [@forinda](https://github.com/forinda)! - API runner: an HTML response (`text/html`) shows a rendered preview, with a Raw / Preview toggle. The page renders in a sandboxed iframe — its scripts don't run, and it can't reach DevTools or the app's cookies — and its relative CSS and images load from the URL it came from.

### Patch Changes

- Updated dependencies []:
  - @forinda/kickjs-devtools-kit@7.3.0

## 7.15.0

### Minor Changes

- [#970](https://github.com/forinda/kick-js/pull/970) [`1abfd15`](https://github.com/forinda/kick-js/commit/1abfd15c0e2c46aaa1ae21fd9d601c294302fe8b) Thanks [@forinda](https://github.com/forinda)! - The Routes tab lists everything the app serves: routes adapters add (`/metrics`, a webhook) under the adapter's name, and routes on the management port with a `mgmt` badge. `/_debug/routes` gives each route `source` (`'module'` or `'adapter'`) and `port` (`'app'` or `'management'`), and says which port the dashboard is on; the API runner sends only to routes on that one.

### Patch Changes

- Updated dependencies []:
  - @forinda/kickjs-devtools-kit@7.3.0

## 7.14.0

### Minor Changes

- [#964](https://github.com/forinda/kick-js/pull/964) [`bfda011`](https://github.com/forinda/kick-js/commit/bfda01144b26bc07fd3e535bfe71ac0f3d303199) Thanks [@forinda](https://github.com/forinda)! - `app.status` is the application's lifecycle as a reactive value: `'idle'`, `'starting'` while `start()` runs, `'ready'` once it serves, `'draining'` from `shutdown()`, then `'stopped'`. Read `app.status.value`, or `watch(app.status, fn)` to act on a change — deregister from service discovery when the app starts draining, say. `isDraining` and the readiness probe follow it. DevTools reports it in `/_debug/health` (`app`) and sends each change to the dashboard as an `app:status` event; its adapter statuses are reactive too. `app.getManagementServer()` returns the management listener, beside `getHttpServer()`.

### Patch Changes

- Updated dependencies []:
  - @forinda/kickjs-devtools-kit@7.3.0

## 7.13.0

### Minor Changes

- [#953](https://github.com/forinda/kick-js/pull/953) [`509b9f5`](https://github.com/forinda/kick-js/commit/509b9f5fe0e734399667df4ad6603645227abd70) Thanks [@forinda](https://github.com/forinda)! - `bootstrap({ management: { port, host?, tls? } })` serves health checks on a second port, so the public port carries only your API — like Spring Boot's `management.server.port`. `/health/live` and `/health/ready` move there, your middleware doesn't run there, and readiness keeps answering while the app shuts down. `metricsAdapter({ management: true })` and `DevToolsAdapter({ management: true })` serve `/metrics` and `/_debug` there too, and adapters can add their own routes through `ctx.management`. Off by default; in `kick dev` and on serverless platforms everything stays on the one port. Readiness answers `503` with `status: 'starting'` until the app has started.

### Patch Changes

- Updated dependencies []:
  - @forinda/kickjs-devtools-kit@7.3.0

## 7.12.1

### Patch Changes

- [#933](https://github.com/forinda/kick-js/pull/933) [`12363f8`](https://github.com/forinda/kick-js/commit/12363f86c9e58a6016266db0793b52beab1b8030) Thanks [@forinda](https://github.com/forinda)! - `container.registerFallback(token, factory, scope?)` — a default binding used only while nothing else binds the token, whatever the registration order. An adapter can register one in `beforeMount` (before modules register) and a module's `register()` binding still wins. `has(token)` stays `false` for a fallback-only token, and `getRegistrations()` marks a token its fallback serves with `fallback: true`; DevTools shows a _fallback_ badge on it. Binding the token normally after its singleton fallback was resolved throws the new `KICK010`, since code already holding the fallback would disagree with the new binding.
- Updated dependencies []:
  - @forinda/kickjs-devtools-kit@7.3.0

## 7.12.0

### Minor Changes

- [#924](https://github.com/forinda/kick-js/pull/924) [`57b63e1`](https://github.com/forinda/kick-js/commit/57b63e11c00c2b7082cd0227bcd8a8bc16a11a99) Thanks [@forinda](https://github.com/forinda)! - `/_debug/config` (`exposeConfig: true`) no longer lists every variable in `process.env`. It shows the values of variables matching `configPrefixes`, lists the app's other declared variables (env schema and settings sections) as `[REDACTED]`, and leaves everything else out — the names of unrelated environment variables no longer leak.
  
  Migration: a variable you relied on seeing as `[REDACTED]` must now be declared in the env schema or a settings section, or matched by `configPrefixes` (which shows its value).

- [#923](https://github.com/forinda/kick-js/pull/923) [`0a0f086`](https://github.com/forinda/kick-js/commit/0a0f086f1f07e4a0967f559451a82d9854ff6448) Thanks [@forinda](https://github.com/forinda)! - `DevToolsAdapter` mounts `/_debug` by default only when `NODE_ENV` is `development` or `test`. It used to mount whenever `NODE_ENV` wasn't `production`, so a deploy that never set `NODE_ENV` served the dashboard.
  
  **Migration:** an app that ran DevTools with `NODE_ENV` unset (or set to something like `staging`) no longer gets `/_debug`. Set `NODE_ENV=development`, or pass `DevToolsAdapter({ enabled: true })` where you want it on regardless.

### Patch Changes

- Updated dependencies []:
  - @forinda/kickjs-devtools-kit@7.3.0

## 7.11.0

### Minor Changes

- [#911](https://github.com/forinda/kick-js/pull/911) [`06ff901`](https://github.com/forinda/kick-js/commit/06ff9014e0dd9b82077b4fdbb039c3e01c41f3ac) Thanks [@forinda](https://github.com/forinda)! - A **Config** tab shows where each variable the app declares gets its value: the environment, a `<NAME>_FILE`, the schema's default, `provide()`, or unset. The env schema comes first, then each settings section. Its data comes from a new `/_debug/config/origins` endpoint. That endpoint serves names only, never values, so it's available without `exposeConfig`.

### Patch Changes

- Updated dependencies []:
  - @forinda/kickjs-devtools-kit@7.3.0

## 7.10.0

### Minor Changes

- [#877](https://github.com/forinda/kick-js/pull/877) [`fb16eb7`](https://github.com/forinda/kick-js/commit/fb16eb7ee36bddb674dd3eec8d89d4e87be8a497) Thanks [@forinda](https://github.com/forinda)! - Conditional adapters. An adapter's `when` decides at startup whether it runs: helpers `onEnv('NAME', value?)`, `onPackage('name')` and `allOf(...)`, or any `() => boolean | string`. An adapter left out runs no hooks and adds no middleware, and adapters that `dependsOn` it are left out too. `app.getConditionReport()` lists each outcome with its reason, and DevTools serves it at `/_debug/conditions`.

- [#889](https://github.com/forinda/kick-js/pull/889) [`a0dc689`](https://github.com/forinda/kick-js/commit/a0dc6896238490a97198ff09407605ade14336cf) Thanks [@forinda](https://github.com/forinda)! - `app.configOrigins()` reports where each variable the app reads gets its value: `env`, `file` (a `_FILE` secret), `default`, `provided` or `unset`. It covers the env schema and every bound settings section, and returns names only, never values. `originsOf(vars, env)` is the same check for any variable list. DevTools adds it to `/_debug/config` as `origins`.

- [#887](https://github.com/forinda/kick-js/pull/887) [`a3b6dc5`](https://github.com/forinda/kick-js/commit/a3b6dc571d53d66b855266d41484b31c84c02475) Thanks [@forinda](https://github.com/forinda)! - DevTools now shows context contributors applied as decorators (`@LoadTenant` on a class or method). They used to be invisible because they live in controller metadata and only reach the per-route pipelines.
  
  - Each route records its contributor chain in execution order (`RouteMeta.contributors`): `beforeValidation` ones first, each with its source, label, `dependsOn` and the lower-precedence registrations it overrides.
  - `app.getRoutes()` lists mounted routes with their chains.
  - `app.getContributors()` now includes `class` and `method` sources, once per decorator site.
  - In DevTools, `/_debug/routes` carries each route's chain, and the topology keeps contributors of the same key from different sources apart. The Routes tab shows a `ctx N` count per route, and the route panel has a "Context contributors" section listing the full chain however long it is.

- [#874](https://github.com/forinda/kick-js/pull/874) [`8d809b5`](https://github.com/forinda/kick-js/commit/8d809b503db27a927d1fdf3c4a8a81f3701a0667) Thanks [@forinda](https://github.com/forinda)! - Startup timeline. `app.getStartupTimeline()` returns `{ totalMs, steps }` for the last startup: one step for each phase (middleware, modules, routes, error handlers, listen, ready) and one for each adapter hook (`'<Adapter>.beforeStart'` and so on). When startup takes longer than a second, the app logs its three slowest steps. DevTools serves the timeline at `/_debug/startup`.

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
- Updated dependencies []:
  - @forinda/kickjs-devtools-kit@7.3.0

## 7.9.0

### Minor Changes

- [#841](https://github.com/forinda/kick-js/pull/841) [`3b3c442`](https://github.com/forinda/kick-js/commit/3b3c4422fe07b0985e8cdca0f9dd70addc6f0f71) Thanks [@forinda](https://github.com/forinda)! - kick/db queries show in the DevTools **Database** tab with no wiring. While the DevTools adapter runs, every `createDbClient` reports `db:query`, `db:slow-query` and `db:query-error` to it — including a client created at import time, before DevTools started. An explicit `createDbClient({ bus })` still takes precedence. devtools-kit adds `getActiveDevtoolsBus()` / `setActiveDevtoolsBus()` in `@forinda/kickjs-devtools-kit/bus/token`.

### Patch Changes

- [#840](https://github.com/forinda/kick-js/pull/840) [`cf318ab`](https://github.com/forinda/kick-js/commit/cf318ab2ed016ef78bf4c5490708c80d9df5ef56) Thanks [@forinda](https://github.com/forinda)! - The DevTools event bus never throws into whoever emits an event. With a dashboard tab open, a kick/db query with a `bigint` parameter (an insert into a `bigint` column) used to fail with `TypeError: Do not know how to serialize a BigInt`, because the bus serialised the event inside the query. Bigints now go to the dashboard as strings, and an event JSON can't hold at all (a circular payload) is dropped for the dashboard instead of failing the caller.
- Updated dependencies [[`3b3c442`](https://github.com/forinda/kick-js/commit/3b3c4422fe07b0985e8cdca0f9dd70addc6f0f71)]:
  - @forinda/kickjs-devtools-kit@7.3.0

## 7.8.0

### Minor Changes

- [#831](https://github.com/forinda/kick-js/pull/831) [`f1cd595`](https://github.com/forinda/kick-js/commit/f1cd59580feecfa6f9493ef8bd3c5c1337dec349) Thanks [@forinda](https://github.com/forinda)! - DevTools dashboard: fewer tabs, a readable dependency graph, and two fixes.
  
  - **Topology moved into Runtime.** Plugins, adapters and contributors now sit under the process charts as **Plugged in**. Each card lists the lifecycle hooks the plugin or adapter implements (`beforeStart`, `middleware`, `shutdown`, …), so one without `introspect()` no longer reads "Reports nothing". `IntrospectionSnapshot` gains an optional `hooks` field (typed by the new `LifecycleHook` union), filled in by DevTools; each hook shows as a chip that explains itself on hover.
  - **Graph moved into Container.** A **Details / Graph** switch sits beside the token list. With a token selected the graph narrows to its chain (what it depends on and what depends on it) and frames it, instead of a 20%-zoom hairball on a big app; **Whole graph** shows everything. The legend has a colour for `other`.
  - **Container list:** sort by resolves, last resolve or name; a **never resolved** filter; empty filter chips are hidden; rows show `factory` / `instance` for tokens registered that way, not `other`; the full token name shows on hover.
  - **Overview:** an adapter reporting `up` from its health check is green, not amber; `down` / `stopped` are red.
  - **Requests:** long id segments in paths are cut short (`/items/01J9ZK…/comments`), the full path on hover.
  - **Sidebar:** Sockets, Database, Jobs and Activity are dimmed until something reports to them.
  - Remembered `topology` and `graph` tabs open Runtime and Container.
  - **Fix:** uptime keeps counting. It was a `computed()` over the process clock, which is not reactive, so it cached its first read; Overview, the DevToolsAdapter card and `/_debug/health` showed the same few seconds forever.
  - **Fix:** the dashboard ships its own favicon, so opening `/_debug` no longer requests `/favicon.ico` from the app — that 404 showed up in Requests and Recent failures.
  - **Fix:** the live stream re-sends the counters every 5 seconds, so on an idle app the Overview's uptime and the header's "Updated" time keep moving instead of freezing at the last request.
  - **Fix:** the Runtime CPU chart no longer spikes into the thousands of percent after the tab opens. The stream re-sent the sample the history ended with, and a duplicate divided its CPU time by a ~0ms gap; samples now merge by timestamp.
  - **API runner:** **Save to variable** is its own section in a route's runner, so you can set it up before the first send — it used to appear only under a response. **Save now** copies from the response on screen. The Environments sheet says changes save as you type and where they're kept, and how a route's Save to variable fills its variables.
  - **API runner:** a route's **Settings** says they apply to every route and save in this browser, and each field — CSRF cookie and header, OpenAPI URL, editor link, Fill empty inputs from OpenAPI — explains what it does.
  - **API runner:** disabled buttons (Save now before a response, Active, Delete on the last environment) look disabled.
  - **API runner, Form data:** each row shows its type, name, value or file picker, and a ✕ to remove it — the Text / File dropdown used to stretch across the row and push the rest out of view. A file field with nothing picked shows in the code snippet as `-F 'file=@<file>'` instead of vanishing.
  - **Fix:** event-loop delay no longer reads ~20 ms on an idle app. `monitorEventLoopDelay` times its own 20 ms timer, so every value carried that period; `RuntimeSampler` now subtracts it, and an idle loop reads ~0.
  - **Runtime, Plugged in:** plugin and adapter cards show their `dependsOn` as **after** chips, like contributors do; hovering one lights up that plugin's card. `IntrospectionSnapshot` gains an optional `dependsOn`, filled in by DevTools.
  - **Fonts:** the header's settings take an interface font and a code / editor font. They go ahead of the dashboard's own fonts, which stay as the fallback; remembered per browser.
  - **Jobs tab** (was Queues): a **Scheduled** view lists every `@Cron` job whatever runs it — schedule, next run (with `croner` installed), last run with outcome, duration and error, runs and failures — with **Run now**. DevTools counts runs by wrapping each job's method once. New endpoints `GET /_debug/cron` and `POST /_debug/cron/run?name=`. The queue browser is the **Queues** view.
  - **Sockets tab:** `WsAdapter`'s namespaces with open connections and events, and a client — connect (query and subprotocols with `{{variables}}` from the active environment — e.g. `bearer, {{token}}`), send `{ event, data }`, watch frames in and out.
  - **ws:** `getStats().namespaces[path].events` lists the `@OnMessage` events each namespace answers.
  - **Sidebar:** each tab's accessible name is its label; in the icon rail a tab with a count used to be announced as just the number.

### Patch Changes

- Updated dependencies [[`f1cd595`](https://github.com/forinda/kick-js/commit/f1cd59580feecfa6f9493ef8bd3c5c1337dec349)]:
  - @forinda/kickjs-devtools-kit@7.2.0

## 7.7.0

### Minor Changes

- [#828](https://github.com/forinda/kick-js/pull/828) [`ed90864`](https://github.com/forinda/kick-js/commit/ed90864926a0f59cb79eb29c13c208c2bea7f958) Thanks [@forinda](https://github.com/forinda)! - API runner and Routes tab:
  
  - Key/value rows can be removed (✕), reordered by dragging, marked secret (masked until revealed), and expanded to read or edit a long value such as a JWT.
  - Under a route's _Headers_, each environment default header has its own tick for that route — a login route without the global `Authorization`. A public route flag only sets the starting tick for `Authorization`; ticking it sends it.
  - **Save to variable** belongs to the route it's set on, and reruns on every 2xx response from it. A saved variable starts out secret.
  - Controller groups in the Routes list collapse (remembered), with **Collapse all**; a search shows every match.
  - The public route flags setting explains what it does.
  - Fix: opening a route could save the previous route's inputs under the new route (a never-opened route inherited its body and Save to variable), depending on the order the runner's effects ran in.
  - Hover the request body for **Format** (pretty-print JSON) and **Copy**, and the response body for **Copy** (the whole body, formatted).

## 7.6.0

### Minor Changes

- [#824](https://github.com/forinda/kick-js/pull/824) [`3b0b20e`](https://github.com/forinda/kick-js/commit/3b0b20e401893225c3a0562597ea23a7de31bf8c) Thanks [@forinda](https://github.com/forinda)! - Named environments in the API runner: `dev` / `stage` / `prod` (or `anonymous` / `admin`), each with its own default headers, variables and param mappings, edited in a sheet of their own. One is active and a route can be pinned to another. A variable named like a path or query param fills it when it's left empty, and a mapping covers names that differ (`:tenantId` ← `orgId`). "Save to variable" writes to the environment the route uses. The previous single environment's headers and variables carry over as `dev`.

### Patch Changes

- Updated dependencies [[`f191bb6`](https://github.com/forinda/kick-js/commit/f191bb68a939f2a7e83d5f702332bb45c990d17d)]:
  - @forinda/kickjs-schema@0.2.3

## 7.5.1

### Patch Changes

- [#817](https://github.com/forinda/kick-js/pull/817) [`5b96753`](https://github.com/forinda/kick-js/commit/5b96753fc3bde4197e7526b36b2c65445ba62479) Thanks [@forinda](https://github.com/forinda)! - Depend on `@forinda/kickjs-schema` by a caret range (`^0.2.x`) instead of an exact version, so these packages share one copy of it rather than installing several when their releases pin different patch versions.
- Updated dependencies []:
  - @forinda/kickjs-devtools-kit@7.1.0

## 7.5.0

### Minor Changes

- [#813](https://github.com/forinda/kick-js/pull/813) [`10aa1bb`](https://github.com/forinda/kick-js/commit/10aa1bb58e47d1b6da1c16e1cd8903fe6a82167f) Thanks [@forinda](https://github.com/forinda)! - The API runner prefills a request without the Swagger adapter: `/_debug/routes` now sends each route's body, query and params schemas as JSON Schema (converted with `@forinda/kickjs-schema`, as what the request accepts), and the runner builds the example body, the query rows and the param hints from them. When the Swagger spec documents the route it still wins, for its summaries.

## 7.4.0

### Minor Changes

- [#771](https://github.com/forinda/kick-js/pull/771) [`72f2772`](https://github.com/forinda/kick-js/commit/72f2772741e8c33299503b74d59a925327b432a9) Thanks [@forinda](https://github.com/forinda)! - A denser dashboard layout.
  
  - **Icon sidebar:** the sidebar is a column of icons with tooltips and count badges. It can be expanded to labels, and the choice is remembered.
  - **Routes:** a list grouped by controller, searchable and filterable by method, with the API runner open beside it. The divider can be resized, and its width is remembered. This replaces the paginated table and the overlay sheet.
  - **Runner:** the method, resolved URL and **Send** sit in one bar at the top. Response and history statuses are colored pills.
  - **Disconnect banner:** when the app stops answering, a banner says so and the dashboard keeps retrying. Before, it quietly stayed on "Polling" with stale data.
  - **Command palette:** ⌘K / Ctrl+K (or `/`) finds a tab, route or DI token and jumps to it, and switches theme or density.
  - **Requests tab:** the app's recent requests (status, method, path, duration, and the error a failed one threw), filterable by status, with a detail pane and **Replay in runner**. Served from the new `GET /_debug/requests`; `requestLog` sets how many are kept (default 200).
  - **Overview:** a strip of headline numbers (requests, server errors, p95 latency, heap) with last-minute sparklines, the latest failed requests with their errors, and app status with adapter status dots. Replaces the three cards.
  - **Runtime:** the Memory tab is folded into Runtime — four charts (heap, process memory, event-loop delay with GC ticks, CPU) over the last minute, memory health, and the heap-snapshot / force-GC actions in the header.
  - **Metrics:** a sortable per-route table with 5xx share, percentile bars and a latency histogram per route. `/_debug/metrics` adds `serverErrors`, `clientErrors` and `histogram` to each route, and `latencyBucketsMs`.
  - **Container:** a list with kind and scope filters (with counts) and the selected token's dependencies, dependents and resolve stats beside it, replacing the paginated table and the detail modal. First and last resolve times now show — the dashboard read the wrong field names before.
  - **Graph:** a real dependency graph on a canvas — tokens in columns with arrows, drag to rearrange (remembered), pan and zoom, focus on a token's whole chain, cycle edges in red, and token details beside it. Before, it was a list grouped by kind.
  - **Topology:** plugins, adapters and contributors as side-by-side cards with their counters, state and provided / required tokens (hover to highlight, click to open in Container). The duplicate DI table is gone — Container has it.
  - **Activity:** namespace chips with counts, tinted error and warning rows, a held list with **N new** while you read, and the selected event's full payload beside the stream. Replaces the paginated table.
  - **Database:** a **Slowest** view grouping statements by shape (calls, failures, mean, p95, total) next to the **Recent** log, with the full SQL, parameters and error beside them.
  - **Scrollbars:** thin and theme-coloured everywhere.
  - **Queues:** browse jobs by queue and state, see a job's data, result, failure and stack traces, and retry, remove, retry all failed, clean a state, or pause / resume a queue. Served from new `/_debug/jobs*` endpoints over any `jobInspector()` an adapter or plugin exposes.

- [#771](https://github.com/forinda/kick-js/pull/771) [`3d9c64b`](https://github.com/forinda/kick-js/commit/3d9c64b23c78a7a8903ce0158cc8b9ddc62de28c) Thanks [@forinda](https://github.com/forinda)! - Custom tabs can run server code and render live content.
  
  - **`launch` buttons work:** an action's new `run()` executes on the server when its button is clicked, and the dashboard shows what it returns (or the error). Before, every button posted to a route nothing served and got a 404.
  - **`module` view:** `view: { type: 'module', src }` loads a browser module from the app's own origin and mounts its default export — a `defineDevtoolsRenderTab(...)` spec or a `render(el, props)` function — with the dashboard's event bus. `defineDevtoolsRenderTab` was exported before but nothing rendered it. Modules from other origins are refused.

### Patch Changes

- [#771](https://github.com/forinda/kick-js/pull/771) [`f64c9bf`](https://github.com/forinda/kick-js/commit/f64c9bf1b67ab57c7e288be7a82be9c59fce24e2) Thanks [@forinda](https://github.com/forinda)! - DevTools fixes.
  
  - **No false leak alarm at boot:** memory health ignores the first 30 seconds of uptime and waits for 20 seconds of settled samples before judging heap growth. Until then it reports `sampling: true` with severity `ok`. Before, normal startup allocation read as "critical" within seconds.
  - **Consistent DI counts:** `/_debug/container` leaves out the dev server's `__hmr__` shadow registrations, like the topology and graph endpoints already did.
  - **Readable labels in light theme:** kind and status labels no longer use dark-only colours.
  - **No stray horizontal scrollbar:** hidden metric tooltips near the right edge no longer widen the page.

- [#771](https://github.com/forinda/kick-js/pull/771) [`f4ec61e`](https://github.com/forinda/kick-js/commit/f4ec61e6a230888cde15fd59b5a61ea92e30dd3c) Thanks [@forinda](https://github.com/forinda)! - Custom DevTools tabs.
  
  - **`kick g adapter` / `kick g plugin`:** both now write the `introspect()` and `devtoolsTabs()` hooks (commented out), in shapes that type-check once uncommented. Before, the adapter's tab example used fields the descriptor doesn't have (`kind`, `render`), its snapshot was missing `name` and `kind`, and neither example said where `defineDevtoolsTab` or `IntrospectionSnapshot` come from. The comments now name the import and the `@forinda/kickjs-devtools-kit` dependency to add.
  - **Iframe tabs:** the dashboard token is only added to an iframe `src` on the app's own origin. It was appended to every `src`, so a tab pointing at another site received the token.
- Updated dependencies [[`f64c9bf`](https://github.com/forinda/kick-js/commit/f64c9bf1b67ab57c7e288be7a82be9c59fce24e2), [`3d9c64b`](https://github.com/forinda/kick-js/commit/3d9c64b23c78a7a8903ce0158cc8b9ddc62de28c), [`7b7d778`](https://github.com/forinda/kick-js/commit/7b7d778d32fb6f9bb8fdfd168aa76bb92a391d01)]:
  - @forinda/kickjs-devtools-kit@7.1.0

## 7.3.0

### Minor Changes

- [#756](https://github.com/forinda/kick-js/pull/756) [`3a36506`](https://github.com/forinda/kick-js/commit/3a36506e40fa13fddd3387b9cd7d6031f5b9a03e) Thanks [@forinda](https://github.com/forinda)! - The DevTools dashboard has an API runner. **Try** on a row of the Routes tab opens a side sheet that sends a request to that route from the browser, on the same origin, so it works on every runtime with no extra endpoint.
  
  **Sections** (each collapsible):
  
  - **Path params:** one field per `:param`.
  - **Query and headers:** key/value rows that can be switched off.
  - **Body:** raw text, or **form data** (`multipart/form-data`) with text fields and file pickers, for testing uploads. A route with `@FileUpload` opens in form mode with its field ready. `/_debug/routes` now reports each route's `@FileUpload` settings as `upload`.
  - **Environment:** default headers, variables and settings. They're kept for the browser tab unless **Remember on this browser** is on, which moves them to `localStorage`.
  - **Code snippet:** the request rendered as `curl` or `fetch`, readable and selectable.
  - **Response:** status, time, headers, and the body pretty-printed as JSON, with **Save to variable** to capture a value from it.
  
  **Variables:** `{{name}}` works in any param, query, header or body value, and a variable with no value is flagged. **Save to variable** reads a JSON path (`data.token`, `items[0].id`) from a response. So you can log in once, save the token, and a default `Authorization: Bearer {{token}}` header is sent on every route.
  
  **Built-in handling:**
  
  - It reads the CSRF cookie and sends the matching header on unsafe methods.
  - It leaves out a default `Authorization` header on routes carrying a public route flag. The flag name is configurable, and several can be listed.
  - `DELETE`, `PUT` and `PATCH` need a second click before they're sent.
  - The devtools token is never sent to app routes.

- [#747](https://github.com/forinda/kick-js/pull/747) [`901efeb`](https://github.com/forinda/kick-js/commit/901efeb9a01b34f49ce8331a02629399754edcbc) Thanks [@forinda](https://github.com/forinda)! - DevTools now runs on every HTTP runtime: Express, Fastify, and h3.
  
  Every `/_debug/*` endpoint used to answer through Express's `req` / `res`, and the dashboard files were served with `express.static`, so the adapter only worked on the Express runtime. Now:
  
  - Routes answer through `RequestContext`: `ctx.json`, `ctx.html`, and `ctx.sse()` for the three live streams.
  - The heap snapshot streams through `ctx.sendResponse`, with backpressure. It is never buffered whole in memory.
  - The dashboard files are served with `http.serveStatic`.
  - The token guard runs inside each route, so it no longer depends on how an engine parses the request path and query.
  - Per-route latency is keyed by the matched route pattern on every engine. It reads the slot each runtime publishes for `ctx.route`, instead of Express's `req.route`.
  
  **Peer dependencies:** `express` is no longer a peer. `@forinda/kickjs` now requires `>=8.6.0` (was `>=8.2.0`), the first release with `ctx.sendResponse`.
  
  **Also fixed on Express:** `GET /_debug` used to be answered by the static middleware with a 301 redirect. That meant the page with `data-base` injected was never served, which broke custom `basePath` mounts. The dashboard route now owns the page on every engine, and only `assets/` is served statically.

- [#759](https://github.com/forinda/kick-js/pull/759) [`2a949b8`](https://github.com/forinda/kick-js/commit/2a949b8ac7d72b644a74845dc981abdfbac1a93f) Thanks [@forinda](https://github.com/forinda)! - The API runner gains history, OpenAPI prefill, and open handler in editor.
  
  - **History:** the last 30 requests across all routes, with status and time. Click one to reopen its route with the inputs it was sent with. Kept in `localStorage`, with `{{variables}}` as written rather than their values.
  - **OpenAPI prefill:** when the app serves a spec (`/openapi.json` by default, configurable), a route opened for the first time gets its query parameters and an example JSON body from the request schema. Summaries and parameter descriptions show as hints, and **Fill empty inputs from OpenAPI** applies it later without overwriting what you typed.
  - **Open in editor:** click the handler name in the runner to open it in your editor, through a configurable link (`vscode://file{file}:{line}` by default).
  - **`GET /_debug/source?controller=&handler=`:** new endpoint that finds a registered route's handler under the project's `src/`. The VS Code extension uses it too.

### Patch Changes

- [#745](https://github.com/forinda/kick-js/pull/745) [`8701026`](https://github.com/forinda/kick-js/commit/87010264db5118c8a9d6d3eb3b40b0db4dd93b94) Thanks [@forinda](https://github.com/forinda)! - Raise the `@forinda/kickjs` peer range from `>=5.18.0` to `>=8.2.0`.
  
  The adapter imports `getRouteFlags`, which `@forinda/kickjs` first exported in 8.2.0. On 5.18–8.1 the peer range was satisfied but the app failed at startup on the missing export. The range now says what the package actually needs, so the package manager warns at install time instead.

- [#757](https://github.com/forinda/kick-js/pull/757) [`3ac7432`](https://github.com/forinda/kick-js/commit/3ac74329d235b585504ec020afaf7186c9449c59) Thanks [@forinda](https://github.com/forinda)! - The dashboard's request counters and per-route latency are fed from the framework's `onResponse` hook instead of their own middleware, on `@forinda/kickjs` releases that have it. Older releases keep the middleware.
  
  Latency is now keyed by the full route pattern (`GET /api/v1/users/:id`). Before, two modules' routes with the same relative path (`/users/:id` and `/orders/:id`) shared one bucket.

- [#753](https://github.com/forinda/kick-js/pull/753) [`91fc6a2`](https://github.com/forinda/kick-js/commit/91fc6a20b493281f2d7c46133b66fe7c2c719ae0) Thanks [@forinda](https://github.com/forinda)! - The dashboard now stores its access token in a cookie scoped to the devtools base path (for example `/_debug`) instead of `path=/`. At `path=/` the browser sent the devtools secret with every request to the app, so any request logger or handler could see it. The root-path cookie written by earlier versions is removed the next time the dashboard loads.

- [#752](https://github.com/forinda/kick-js/pull/752) [`f1d1114`](https://github.com/forinda/kick-js/commit/f1d11147f64c5d053d00b4159216b8ca635058cb) Thanks [@forinda](https://github.com/forinda)! - `bootstrap({ server: { tls, http2 } })`: serve HTTPS, and optionally HTTP/2, from the production server.
  
  - `{ tls }` serves HTTPS on every runtime (`https.createServer`).
  - `{ tls, http2: true }` serves HTTP/2 with HTTP/1.1 fallback (`http2.createSecureServer` with `allowHTTP1: true`) on Fastify and h3. HTTP/1.1 clients and WebSocket handshakes keep working on the same port.
  - `http2: true` on the Express runtime fails at boot with **KICK007**, because Express does not run on Node's HTTP/2 compatibility layer. `http2` without `tls` fails with **KICK008**. Both checks run before `setup()`.
  - `RuntimeCapabilities` gains an optional `http2` flag. Custom runtimes opt in; if it's absent, the runtime is treated as not supporting HTTP/2.
  - The option is ignored in dev mode, where Vite owns the server, with a warning.
  
  **Type change:** `AdapterContext.server` and `Application.getHttpServer()` are now typed `KickServer` (`http.Server | https.Server | http2.Http2SecureServer`, exported) instead of `http.Server`. Adapters that only attach to `upgrade` or read `address()` need no change. Code that relies on `http.Server`-only members must narrow the type first.
  
  `@forinda/kickjs-devtools`: the WebSocket bus accepts any `KickServer`.
- Updated dependencies []:
  - @forinda/kickjs-devtools-kit@7.0.2

## 7.2.0

### Minor Changes

- [#635](https://github.com/forinda/kick-js/pull/635) [`6983c06`](https://github.com/forinda/kick-js/commit/6983c0693b31e9fdc073868773c6271defa79ece) Thanks [@forinda](https://github.com/forinda)! - Route flags reach the OpenAPI spec and the DevTools dashboard (phase 4 of `route-flags-design.md`).
  
  **`getRouteFlags(controllerClass, handlerName)`** resolves a route's flags from the controller — the same method-over-class result `ctx.route.flags` carries at request time, for consumers that see a controller and a method name rather than a live request: an adapter's `onRouteMount`, spec generation, tooling.
  
  **Swagger gains `publicFlag`.** Name the flag your project uses for public endpoints and the spec reads the same declaration the runtime does, instead of asking for a second annotation that can drift from it:
  
  ```ts
  export const Public = defineRouteFlag('auth.public')
  
  SwaggerAdapter({ bearerAuth: true, publicFlag: 'auth.public' })
  ```
  
  The name is configuration rather than a constant, because the framework deliberately names no flags — one project's `auth.public` is another's `public` or `security.none`. A list accepts several. It sits after `@ApiPublic` and `securityResolver` in the resolution order and before the `@ApiSecurity` / `@ApiBearerAuth` decorators, so an explicit resolver still wins while a flag still overrides class-level security.
  
  **DevTools reports flags per route.** `GET /_debug/routes` includes a `flags` object on each entry, and the dashboard's Routes tab shows them in a Flags column — so "why does this endpoint not require auth" is answerable from the route list rather than by reading the controller. Only flags in force appear: one turned off at the method is absent, not `false`.

### Patch Changes

- Updated dependencies []:
  - @forinda/kickjs-devtools-kit@7.0.2

## 7.1.2

### Patch Changes

- Updated dependencies [[`bfb9319`](https://github.com/forinda/kick-js/commit/bfb9319d0b9d66c80d874352e93f7c9afcbef4ab)]:
  - @forinda/kickjs-devtools-kit@7.0.2

## 7.1.1

### Patch Changes

- [#436](https://github.com/forinda/kick-js/pull/436) [`5ebb82e`](https://github.com/forinda/kick-js/commit/5ebb82e5266790a12e8b3ad6e6e776c469008783) Thanks [@forinda](https://github.com/forinda)! - docs: point package metadata and doc links at the canonical docs host (https://kickjs.app)

  The `homepage` field, README documentation links, CLI generator templates,
  and error-message doc URLs now reference https://kickjs.app instead of the
  retired GitHub Pages URL. No API or runtime behavior changes.

- Updated dependencies [[`5ebb82e`](https://github.com/forinda/kick-js/commit/5ebb82e5266790a12e8b3ad6e6e776c469008783)]:
  - @forinda/kickjs-devtools-kit@7.0.1

## 7.1.0

### Minor Changes

- [#419](https://github.com/forinda/kick-js/pull/419) [`8bbf484`](https://github.com/forinda/kick-js/commit/8bbf484d0cbd1fb0abf5a55d21873bef41231e95) Thanks [@forinda](https://github.com/forinda)! - Live `kick/db` query telemetry in DevTools.
  - **`@forinda/kickjs-db`** now republishes every successful query to the DevTools event bus as **`db:query`** (`{ sql, parameters, durationMs, dialect }`), alongside the existing `db:slow-query` / `db:query-error`. Zero-overhead when no bus is wired (unchanged). The `db:query` event is added to the `KickDevtoolsEventRegistry` augmentation (`@forinda/kickjs-db/devtools-events`).
  - **`@forinda/kickjs-devtools`** gains a **Database** tab: a live recent-query table (time, dialect, duration with slow-query highlight, rows, SQL/error) with SQL filter and headline counters (queries / errors / slow / avg duration). It subscribes to `db:query` (successes) and `db:query-error` (failures) on the shared bus.

- [#420](https://github.com/forinda/kick-js/pull/420) [`02fc80e`](https://github.com/forinda/kick-js/commit/02fc80e54a00b522800b2ae385b1588505815b14) Thanks [@forinda](https://github.com/forinda)! - DevTools dashboard: lean, space-efficient redesign
  - **Grouped resizable sidebar** replaces the horizontal tab strip. Tabs are
    organised into collapsible sections (Overview · Runtime · Architecture ·
    Data & Jobs · Activity). Drag the divider to resize; width and collapsed
    groups persist across reloads.
  - **Density control** (Small / Medium / Large) scales the whole dashboard's
    spacing and font size from one lever. Defaults to **Small** to maximise data
    on screen.
  - **Settings gear menu** in the header — a discoverable home for the density
    control (and future preferences), with an outside-click / Esc dismiss.

- [#415](https://github.com/forinda/kick-js/pull/415) [`7864609`](https://github.com/forinda/kick-js/commit/786460934ac035a3d591d7b80d49cdfba6a64a1d) Thanks [@forinda](https://github.com/forinda)! - DevTools now surfaces the active HTTP runtime and reports uptime correctly.
  - **`Application.getActiveRuntime()`** (new) — returns `{ name, capabilities }` for the active engine (`express` / `fastify` / `h3`), so tooling can show which runtime an app runs on.
  - **DevTools `/health`** includes `runtime`; **`/runtime`** includes a `process` block (`nodeVersion`, `pid`, `platform`, `arch`, `runtime`) — the Runtime tab now shows a strip making explicit that the memory / CPU / event-loop stats are for **this Node process** (the one running your app), with the engine, Node version, platform, and pid.
  - **Uptime fix** — uptime was derived from a timestamp reset in `beforeMount`, which re-runs on every HMR rebuild / dev re-bootstrap and pinned it near `0s`. It now reads `process.uptime()`, which is monotonic from process start and survives reloads.

### Patch Changes

- [#415](https://github.com/forinda/kick-js/pull/415) [`5ba703f`](https://github.com/forinda/kick-js/commit/5ba703f3aca4b6c203d7f976cb738fe28df6e0a2) Thanks [@forinda](https://github.com/forinda)! - Upgrade the DevTools dashboard SPA to Tailwind CSS 4.3.1 and rebuild the shipped `public/spa` assets so consumers get the current build.

- Updated dependencies []:
  - @forinda/kickjs-devtools-kit@7.0.0

## 7.0.0

### Patch Changes

- [#379](https://github.com/forinda/kick-js/pull/379) [`7528356`](https://github.com/forinda/kick-js/commit/75283569d8f142af7c9931a90958c611b478c906) Thanks [@forinda](https://github.com/forinda)! - Migrate the devtools adapter off the raw Express `app` / `Router` onto the engine-agnostic `ctx.http` facade (final M2 adapter). A thin local `router` shim forwards `.get` / `.post` / `.use` to `ctx.http.route` / `ctx.http.use`, so every dashboard handler — the ~20 JSON routes, the SSE streams, the heap-snapshot download, the static dashboard, and the token guard — is kept verbatim. Registration order is preserved and the guard still sees router-relative `req.path` (the facade scopes it to `basePath`, and Express strips the prefix), so behavior is unchanged under the default Express runtime. `ctx.app` is still used only as the documented escape hatch for `__kickApp` (topology needs the live Application instance).

- Updated dependencies []:
  - @forinda/kickjs-devtools-kit@7.0.0

## 7.0.0-alpha.0

### Patch Changes

- [#379](https://github.com/forinda/kick-js/pull/379) [`7528356`](https://github.com/forinda/kick-js/commit/75283569d8f142af7c9931a90958c611b478c906) Thanks [@forinda](https://github.com/forinda)! - Migrate the devtools adapter off the raw Express `app` / `Router` onto the engine-agnostic `ctx.http` facade (final M2 adapter). A thin local `router` shim forwards `.get` / `.post` / `.use` to `ctx.http.route` / `ctx.http.use`, so every dashboard handler — the ~20 JSON routes, the SSE streams, the heap-snapshot download, the static dashboard, and the token guard — is kept verbatim. Registration order is preserved and the guard still sees router-relative `req.path` (the facade scopes it to `basePath`, and Express strips the prefix), so behavior is unchanged under the default Express runtime. `ctx.app` is still used only as the documented escape hatch for `__kickApp` (topology needs the live Application instance).

- Updated dependencies [[`d6622d5`](https://github.com/forinda/kick-js/commit/d6622d5d1d9c10cd2c446203fbaa2d143d13f2ea), [`fe1b578`](https://github.com/forinda/kick-js/commit/fe1b578344f5af05077c92023e5f549ddcb4edf4), [`79f2989`](https://github.com/forinda/kick-js/commit/79f298985606e6a1bf2bd2ae558910ad615226d1), [`3e5d03e`](https://github.com/forinda/kick-js/commit/3e5d03e7144a19ff26d44b7f882b86f564c6de17), [`d049c48`](https://github.com/forinda/kick-js/commit/d049c48015e1331eeae3f75ea4e536871cb03fd5), [`335c247`](https://github.com/forinda/kick-js/commit/335c24724293ff7c900f50ec20350b47d968f6e7), [`c6e4d73`](https://github.com/forinda/kick-js/commit/c6e4d73c2ad8be3725c91673451ab994a648a7f8), [`8fc8c1a`](https://github.com/forinda/kick-js/commit/8fc8c1a23d0e717edc1ccc54089141036a0ae975), [`0e18440`](https://github.com/forinda/kick-js/commit/0e1844075a074e11413c6811b0eb3137ee0c4b7c), [`d0bc46d`](https://github.com/forinda/kick-js/commit/d0bc46d7336fb9395c7b4f71fe74e94f1a2301e5), [`07a3a15`](https://github.com/forinda/kick-js/commit/07a3a15d51aaa55372e58ee2eafa11f6841245dd), [`d66dc5b`](https://github.com/forinda/kick-js/commit/d66dc5b337c8f961e4b9329607901bad850e0f91), [`841637e`](https://github.com/forinda/kick-js/commit/841637ec9d19f7df727db7342603e7e48bb07e25), [`6c59776`](https://github.com/forinda/kick-js/commit/6c5977641707cb533a86fcf701d249ef3bff3215), [`d500c8a`](https://github.com/forinda/kick-js/commit/d500c8a9d3b11277392e88e0369cb2fd2b39cf78)]:
  - @forinda/kickjs@5.18.0-alpha.0
  - @forinda/kickjs-devtools-kit@7.0.0-alpha.0

## 6.0.0

### Patch Changes

- Updated dependencies []:
  - @forinda/kickjs-devtools-kit@6.0.0

## 6.0.0-alpha.0

### Patch Changes

- Updated dependencies [[`f04da5b`](https://github.com/forinda/kick-js/commit/f04da5b9ac7d496a57d357f2b8d4d2a2c9507e62), [`0d9a895`](https://github.com/forinda/kick-js/commit/0d9a8955f358f8ca8be8aca169dfa38285c48f50), [`a4fc68c`](https://github.com/forinda/kick-js/commit/a4fc68c991b996cae08800e7e9c1f0e8f39eaaeb)]:
  - @forinda/kickjs@5.14.0-alpha.0
  - @forinda/kickjs-devtools-kit@6.0.0-alpha.0

## 5.3.2

### Patch Changes

- [#271](https://github.com/forinda/kick-js/pull/271) [`860b366`](https://github.com/forinda/kick-js/commit/860b366c01dec4d3dfe6b8f3d90d75e534cff8d8) Thanks [@forinda](https://github.com/forinda)! - chore(meta): focus npm keywords per-package, drop sibling self-references

  Every published package's `keywords` array used to list the entire `@forinda/kickjs-*` family — `@forinda/kickjs-auth` had `@forinda/kickjs-drizzle`, `@forinda/kickjs-prisma`, `@forinda/kickjs-vite` etc. in its keywords, none of which describe what the auth package does. That's classic keyword stuffing: npm's search algorithm doesn't reward it, some implementations actively demote noisy packages, and it diluted the genuine signal for each package.

  Rewrote the keywords on all 19 published packages so each array describes **that specific package** — what a developer would actually type into npm search to find it. A shared 4-keyword header (`kickjs`, `nodejs`, `typescript`, `decorator-driven`) stays on each package so the family is still discoverable as a family. Removed: every `@forinda/kickjs-*` sibling self-reference, irrelevant `vite` from non-vite packages, irrelevant `framework` / `backend` / `api` from leaf adapters, and generic `database` / `query-builder` from packages where it doesn't add signal.

  No code change, no test impact. Metadata-only — npm search ranking will refresh on next publish.

- Updated dependencies [[`860b366`](https://github.com/forinda/kick-js/commit/860b366c01dec4d3dfe6b8f3d90d75e534cff8d8)]:
  - @forinda/kickjs-devtools-kit@5.4.1

## 5.3.1

### Patch Changes

- [#267](https://github.com/forinda/kick-js/pull/267) [`04cd61d`](https://github.com/forinda/kick-js/commit/04cd61d2d932ea3d2a642afc72e84bc80ee28907) Thanks [@forinda](https://github.com/forinda)! - deps: move `ws` from `dependencies` to `peerDependencies` in both packages

  Both `@forinda/kickjs-ws` and `@forinda/kickjs-devtools` shipped `ws@^8.20.1` as a hard `dependency`. Adopters who already had `ws` installed (very common — it's used directly, through `socket.io`, through `undici`, through tons of other libs) could end up with two copies in `node_modules`, which breaks `instanceof WebSocket` checks and confuses some bundlers.

  Both packages now declare `ws` as a `peerDependencies` entry at `^8.0.0`. `ws@^8.20.1` stays in `devDependencies` so the workspace install/build/test still resolves a copy. Modern package managers auto-install peers (pnpm 8+ with `auto-install-peers=true`, npm 7+), so most adopters need no action; pnpm strict-mode users add `ws` to their dependencies explicitly.

- Updated dependencies []:
  - @forinda/kickjs-devtools-kit@5.4.0

## 5.3.0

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
    name: 'MyAdapter',
    build: () => ({
      introspect() {
        // Return-type fully inferred — no `import type` needed.
        return {
          protocolVersion: 1,
          name: 'MyAdapter',
          kind: 'adapter',
          state: { connectedAt: Date.now() },
          memoryBytes: 12_345,
          tokens: { provides: ['REDIS'], requires: [] },
          version: '1.0',
          metrics: { activeConnections: 3 },
        }
      },
    }),
  })
  ```

  **Tests**

  `application-get-contributors.test.ts` adds three cases: `dependsOn` survives `getContributors()` (regression guard); module-level contributors appear after `setup()` with `source: 'module'` and intact `dependsOn`; re-setup doesn't accumulate stale module entries.

### Patch Changes

- Updated dependencies [[`9f1e90e`](https://github.com/forinda/kick-js/commit/9f1e90e00160dfb3801e8bac451ace0aa7b3f37f)]:
  - @forinda/kickjs-devtools-kit@5.4.0

## 5.2.3

### Patch Changes

- [#238](https://github.com/forinda/kick-js/pull/238) [`98f9ef0`](https://github.com/forinda/kick-js/commit/98f9ef08c787799a051fd62c1db5ab03d844a5b3) Thanks [@forinda](https://github.com/forinda)! - fix(devtools): surface every peer adapter on `/_debug/health` + Overview

  Two related bugs caused the DevTools Overview > Health card to list
  **only** `DevToolsAdapter` even when the app booted with several
  adapters:
  - `adapterStatuses` was only ever written in `beforeMount`/`shutdown`
    for the DevTools adapter itself — peers were never added, so the
    `/_debug/health` JSON returned `adapters: { DevToolsAdapter: 'running' }`
    regardless of how many other adapters were registered.
  - The Overview > Health card's Adapters accordion defaulted to
    collapsed, hiding the list further.

  The fix seeds `adapterStatuses` from `getPeerAdapters()` in `afterStart`
  (every mounted peer appears as `running`), refreshes each entry from
  `peer.onHealthCheck()` when present at request time so the status is
  live rather than a frozen boot snapshot, and defaults the Overview
  accordion to open. No public-API change.

- [#240](https://github.com/forinda/kick-js/pull/240) [`4eebd43`](https://github.com/forinda/kick-js/commit/4eebd43f259c1d5b7214acd46efc6c6d277ee82f) Thanks [@forinda](https://github.com/forinda)! - fix(devtools): two audit-found correctness wins

  **`routeLatency` map no longer grows unboundedly under 404 probing**
  (`@forinda/kickjs-devtools`).

  The request-tracking middleware keyed `routeLatency` by
  `${req.method} ${req.route?.path ?? req.path}` — when no route matched,
  the fallback used the raw URL, so every probed 404 path became its own
  entry. The samples ring buffer was capped at 1000, but the map itself
  had no cap; an attacker hammering random paths could inflate
  `/_debug/metrics` payloads and leak memory indefinitely. Unmatched
  requests now collapse into a single `<unmatched>` bucket per HTTP
  method.

  **`DEVTOOLS_BUS` token doc drift** (`@forinda/kickjs-devtools-kit`).

  The JSDoc claimed the adapter registered the bus in `beforeStart`, but
  it actually registers in `beforeMount`. Doc-only fix — no runtime
  change.

- Updated dependencies [[`4eebd43`](https://github.com/forinda/kick-js/commit/4eebd43f259c1d5b7214acd46efc6c6d277ee82f)]:
  - @forinda/kickjs-devtools-kit@5.3.2

## 5.2.2

### Patch Changes

- [#166](https://github.com/forinda/kick-js/pull/166) [`a6d0dd6`](https://github.com/forinda/kick-js/commit/a6d0dd6038b215c0ae3cbe1a20e11ba0d8b1c46e) Thanks [@forinda](https://github.com/forinda)! - Minify published build output via the tsdown / oxc minifier.
  - **Library packages** use `minify: { compress: true, mangle: false }`. Whitespace and comments are stripped and constants folded, but identifiers stay intact so adopter stack traces remain readable.
  - **CLI** uses `minify: { compress: true, mangle: true }`. The CLI is an operator tool, not a library — full mangle is fine and gives a smaller binary.

  Net effect: roughly 30–40% smaller `dist/*.mjs` per package on disk, no public-API or behavior change.

- Updated dependencies [[`a6d0dd6`](https://github.com/forinda/kick-js/commit/a6d0dd6038b215c0ae3cbe1a20e11ba0d8b1c46e)]:
  - @forinda/kickjs-devtools-kit@5.3.1

## 5.2.1

### Patch Changes

- [#161](https://github.com/forinda/kick-js/pull/161) [`5de61d9`](https://github.com/forinda/kick-js/commit/5de61d9a9cd99bac3e1e271a36b092fa7bf7ad98) Thanks [@forinda](https://github.com/forinda)! - Import `DEVTOOLS_BUS` from the new `@forinda/kickjs-devtools-kit/bus/token` subpath instead of `/bus`. The SPA bundle drops from **1025 kB to 92 kB** now that the framework runtime is no longer transitively pulled through the bus re-export.

  Test fix: vitest aliases switched to anchored regex so longer subpaths match before shorter ones (the previous string-prefix alias rewrote `/bus/token` into `bus.ts/token` and threw `ENOTDIR`).

- Updated dependencies [[`5de61d9`](https://github.com/forinda/kick-js/commit/5de61d9a9cd99bac3e1e271a36b092fa7bf7ad98)]:
  - @forinda/kickjs-devtools-kit@5.3.0
