# CLI Commands

The `kick` CLI provides commands for project creation, development, code generation, and custom workflows. It is powered by Commander.js and reads project-level configuration from `kick.config.ts`.

## Installation

### For users (building apps with KickJS)

Install the published CLI globally:

```bash
# pnpm
pnpm add -g @forinda/kickjs-cli

# npm
npm install -g @forinda/kickjs-cli

# yarn
yarn global add @forinda/kickjs-cli
```

Verify it's available:

::: code-group pm
```sh [pnpm]
pnpm exec kick --version
```

```sh [npm]
npx kick --version
```

```sh [yarn]
yarn kick --version
```

```sh [bun]
bunx kick --version
```
:::

Or use `npx` without a global install:

```bash
npx @forinda/kickjs-cli new my-api
```

### For contributors (working on the KickJS monorepo)

::: warning Important
If you're contributing to KickJS, **always link the local CLI** instead of using the published npm version. The published version may not include your latest changes, which means scaffolding and generators could be out of sync with the framework.
:::

Link your local build globally so `kick` always points to your dev version:

```bash
# From the repo root — build first, then link
pnpm build
cd packages/cli
pnpm link --global
```

This makes `kick` behave like `ng` for Angular — it's globally available and always runs your local code. After making CLI changes:

```bash
# Just rebuild — no need to re-link
pnpm build
```

The linked `kick` picks up changes immediately.

To check which version you're running:

```bash
kick --version          # Shows the version
which kick              # Shows the linked path — should point to your repo
```

To unlink and switch back to the published version:

```bash
pnpm uninstall -g @forinda/kickjs-cli
pnpm add -g @forinda/kickjs-cli
```

## kick new

Create a new KickJS project:

```bash
kick new my-app                          # Interactive prompts for everything
kick new my-app --yes                    # Pick all defaults (rest + inmemory)
kick new my-app --yes --template minimal # Minimal template, no prompts
kick new my-app --template inertia       # Server-rendered React, Vue or Svelte pages (--client) — see Inertia guide
kick new .                               # Scaffold in current directory
kick new my-app --pm pnpm                # Skip PM prompt only
kick new my-app -t rest --pm pnpm --no-git --install  # Fully scriptable
```

`-y, --yes` (alias `--non-interactive`) bypasses every prompt and picks safe defaults — usable in CI pipelines and one-liner shell scripts:

```bash
# Single-flag fully non-interactive — no TTY required
kick new my-api --yes
```

`--yes` defaults:

| Setting           | Default value                                                                         |
| ----------------- | ------------------------------------------------------------------------------------- |
| Template          | `rest`                                                                                |
| Repository        | `inmemory`                                                                            |
| Optional packages | none                                                                                  |
| Git init          | enabled                                                                               |
| Install deps      | enabled                                                                               |
| Package manager   | resolved via `kick add`'s chain (config → corepack `packageManager` → lockfile → npm) |

Any explicit flag overrides the matching default — `--yes --template minimal --repo postgres` scaffolds a minimal project with a `postgres` custom-repository stub without prompts.

When run without `--yes` (and without specific flags), the CLI prompts for:

1. **Project template** — REST, Minimal, or Fullstack (server + typed web app)
2. **Package manager** — pnpm, npm, yarn, or bun
3. **Default repository** — In-Memory or a custom DB name (e.g. `postgres`, `mongo`)
4. **Optional packages** — swagger, ws, queue, devtools
5. **Git init** — initialize a git repository with an initial commit
6. **Install deps** — run the selected package manager's install command

| Flag                             | Description                                                                            | Default                                  |
| -------------------------------- | -------------------------------------------------------------------------------------- | ---------------------------------------- |
| `-t, --template <type>`          | Project template: `rest`, `minimal`, `fullstack`, `inertia`                            | Prompted (or `minimal` with `--yes`)     |
| `--runtime <engine>`             | HTTP engine: `express`, `fastify`, `h3`                                                | Prompted (or `express` with `--yes`)     |
| `--client <framework>`           | Inertia template pages: `react`, `vue`, `svelte`                                       | Prompted (or `react` with `--yes`)       |
| `-s, --schema <lib>`             | Schema library: `zod`, `valibot`, `yup`                                                | Prompted (or `zod` with `--yes`)         |
| `-r, --repo <name>`              | Repository name: `inmemory` (default) or any DB name (e.g. `postgres`)                 | Prompted (or `inmemory` with `--yes`)    |
| `-d, --directory <dir>`          | Target directory                                                                       | Project name                             |
| `--pm <manager>`                 | Package manager: `pnpm`, `npm`, `yarn`, or `bun`                                       | Prompted (or auto-detected with `--yes`) |
| `--packages <list>`              | Comma-separated optional packages (see below)                                          | Prompted (or none with `--yes`)          |
| `--deploy <targets>`             | Deploy files to write: `netlify`, `vercel`, `docker` ([kick g deploy](#kick-g-deploy)) | none                                     |
| `--git / --no-git`               | Initialize git repository                                                              | Prompted (or `true` with `--yes`)        |
| `--install / --no-install`       | Install dependencies                                                                   | Prompted (or `true` with `--yes`)        |
| `-f, --force`                    | Clear non-empty directory without prompting                                            | `false`                                  |
| `-y, --yes`, `--non-interactive` | Bypass every prompt with safe defaults                                                 | `false`                                  |

### Templates

| Template    | What you get                                                                                      |
| ----------- | ------------------------------------------------------------------------------------------------- |
| `minimal`   | A hello module and a bare `bootstrap()`                                                           |
| `rest`      | The same, plus `helmet`, `cors`, request id and request logging (and `express.json()` on Express) |
| `fullstack` | A workspace: a minimal API in `server/` and a typed React app in `web/`                           |

### Optional packages

Each one is installed with the packages it needs and wired into `src/index.ts`:

| Package    | Adds to `adapters`                                          | Installs                                     |
| ---------- | ----------------------------------------------------------- | -------------------------------------------- |
| `swagger`  | `SwaggerAdapter` — docs at `/docs`                          | `@forinda/kickjs-swagger`                    |
| `devtools` | `DevToolsAdapter` — dashboard at `/_debug`, `kick dev` only | `@forinda/kickjs-devtools` (dev dependency)  |
| `ws`       | `WsAdapter({ path: '/ws' })`                                | `@forinda/kickjs-ws`, `ws`                   |
| `queue`    | `QueueAdapter` over Redis (BullMQ)                          | `@forinda/kickjs-queue`, `bullmq`, `ioredis` |

`devtools` is imported behind the `__KICKJS_DEVTOOLS__` build flag (`...(__KICKJS_DEVTOOLS__ ? [(await import('@forinda/kickjs-devtools')).DevToolsAdapter()] : [])`, typed by `src/devtools.d.ts`), so `kick build` leaves the package out of `dist/` — see [Stripping DevTools from production bundles](./devtools.md#stripping-devtools-from-production-bundles).

`queue` writes `src/adapters/queue.ts`, which reads `REDIS_HOST` / `REDIS_PORT` / `REDIS_PASSWORD` with `getEnv`; the keys are declared in the env schema (`src/config/index.ts`) with local defaults for host and port and none for the password. Nothing connects until a `@Job` class or a queue is used, so the app boots without Redis. An unknown name is skipped with a warning.

`fullstack` scaffolds a pnpm workspace — `server/` (KickJS API) + `web/`
(Vite + React typed against the API via the
[typed client](./typed-client.md)); `pnpm dev` runs both. Both packages carry the same `.oxfmtrc.json`. The root `typecheck` script type-checks `server/` (refreshing its generated types first) and then `web/` with `--no-typegen` — `web/` reads the server's types and has none of its own.

Use `.` as the project name to scaffold in the current directory (the folder name becomes the project name).

The `init` alias also works: `kick init my-app`.

**Non-empty directory safety:** If the target directory already contains files, the CLI shows up to 5 existing entries and asks for confirmation before clearing them. Use `--force` to skip the prompt. Running with `--yes` _without_ `--force` aborts cleanly when the directory is non-empty — the non-interactive flag never silently destroys existing work.

## kick dev

Start the development server with Vite HMR:

```bash
kick dev
kick dev -e src/main.ts
kick dev -p 4000
```

| Flag                 | Description                                                                         | Default                |
| -------------------- | ----------------------------------------------------------------------------------- | ---------------------- |
| `-e, --entry <file>` | Entry file                                                                          | `src/index.ts`         |
| `-p, --port <port>`  | Port number                                                                         | `3000` (or `PORT` env) |
| `--polling`          | Force chokidar polling (Docker bind mounts / WSL / NFS where fs events get dropped) | off                    |
| `--typecheck`        | Run the project's TypeScript checker after each change (see below)                  | off                    |

Changes to your source files are picked up instantly — database connections, WebSocket state, and port bindings survive reloads.

### Errors surface on save

`kick dev` reports problems the moment a save lands, without waiting for a request:

- **Runtime/transform errors** — a broken file (syntax error, failed import, bootstrap throw) prints `[kickjs] app failed to reload after HMR invalidation: …` with a fixed stacktrace.
- **Typegen failures** — a scan or plugin pass that fails prints a deduplicated `kick typegen: … — types in .kickjs/types may be stale` warning (quiet on repeats of the same error; re-arms after a successful pass) and broadcasts a `kickjs:typegen-error` custom HMR event for DevTools/overlays.

### `--typecheck` — dev-time type checking

Opt in via the flag or `dev: { typecheck: true }` in `kick.config.ts`. After each debounced change (and once at startup), `kick dev` runs the **project's own** checker — `tsgo` (`@typescript/native-preview`) preferred, `tsc` fallback — with `--noEmit`, timed after the typegen pass so diagnostics always see fresh `.kickjs/types`:

```text
  kick typecheck (tsgo, 412ms):
    src/modules/users/users.controller.ts(14,9): error TS2322: …
```

A healthy project stays quiet; the first clean run after an error prints `kick typecheck: clean again`. In-flight checks are killed when a new save lands, and the full output rides the `kickjs:typecheck` HMR event.

## kick dev:debug

Start the dev server with the Node.js debugger attached:

```bash
kick dev:debug
kick dev:debug -p 4000
```

Same flags as `kick dev`. Opens a debug port so you can attach Chrome DevTools or your IDE's debugger.

## kick typecheck

Type-check the project with its own checker, without spelling out the package
manager:

```bash
kick typecheck
kick typecheck --cwd server
kick typecheck --no-typegen
```

Routing this through `kick` is the point: `pnpm -r exec tsc --noEmit` and
`cd server && npx tsc --noEmit` do the same job in two incompatible dialects.
Same resolver `kick dev --typecheck` uses — `vue-tsc` first (plain `tsc`
reports `TS18003` on `.vue`), then `tsgo`, then `tsc`.

**Typegen runs first.** Otherwise the check reports errors from
`.kickjs/types` describing routes that no longer exist — and the most confusing
of them point at correct, current source:

```text
src/modules/health/health.controller.ts(11,46): error TS2339: Property 'live'
  does not exist on type 'HealthController'
```

That method does exist; the stale `KickRoutes` namespace has no entry for it.
A pre-commit hook or a fresh clone hits this every time, since neither has run
the dev server — and a fresh clone has no generated types at all.

Pass `--no-typegen` when the caller has just run typegen itself. A typegen
failure is reported and does not abort the check, so a typegen problem never
masquerades as a type error.

## kick build

Build the project for production using Vite:

::: code-group pm
```sh [pnpm]
pnpm exec kick build
```

```sh [npm]
npx kick build
```

```sh [yarn]
yarn kick build
```

```sh [bun]
bunx kick build
```
:::

Runs `npx vite build`. Configure output in your `vite.config.ts`.

## kick start

Start the production server:

```bash
kick start
kick start -e dist/main.js
kick start -p 8080
```

| Flag                 | Description | Default                |
| -------------------- | ----------- | ---------------------- |
| `-e, --entry <file>` | Entry file  | `dist/index.js`        |
| `-p, --port <port>`  | Port number | `3000` (or `PORT` env) |

Sets `NODE_ENV=production` automatically.

## kick check

Source scans that exit non-zero when they find something that will fail in production, so they fit a CI step.

::: code-group pm
```sh [pnpm]
pnpm exec kick check --deploy
pnpm exec kick check --di
```

```sh [npm]
npx kick check --deploy
npx kick check --di
```

```sh [yarn]
yarn kick check --deploy
yarn kick check --di
```

```sh [bun]
bunx kick check --deploy
bunx kick check --di
```
:::

| Flag       | What it scans                                                                                      |
| ---------- | -------------------------------------------------------------------------------------------------- |
| `--deploy` | Production readiness — weak `JWT_SECRET`, `cors` origin `'*'`, missing rate limiting and helmet    |
| `--di`     | A REQUEST-scoped dependency injected through the constructor of a SINGLETON (controllers included) |

Both can be passed together.

### `--di` — scope mismatches before the first request

A controller is always a SINGLETON. If its constructor injects something registered with `Scope.REQUEST`, the container refuses when it first builds the controller — which happens on the first request that reaches it, as a 500. Both scopes are written in your source, so `--di` reports the mismatch with its file and line instead:

```text
src/modules/reception/reception.controller.ts:6 ReceptionController (SINGLETON) injects
REQUEST-scoped RECEPTION_REPOSITORY through its constructor — the first request that resolves
it answers 500. @Controller() is always SINGLETON, so inject RECEPTION_REPOSITORY with
@Autowired() instead of the constructor.
```

It reads scopes from `@Service` / `@Repository` / `@Component` / `@Injectable({ scope })` and from `container.register(token, …, scope)` / `registerFactory(token, …, scope)`. Constructor parameters resolve through `@Inject(token)`, or through the parameter's class type when there is no `@Inject`.

The scan is conservative. It reports nothing it cannot pin down: a scope held in a variable, a name declared in more than one file, or a token registered under two different scopes. A finding is a request that will fail; a clean run is not proof that none will. Test files are skipped.

## kick env example

Writes `.env.example` from what the app actually reads: its env schema and every declared [settings section](./configuration.md#settings-sections-definesettings).

```bash
kick env example            # write .env.example
kick env example --check    # exit 1 if it's missing or stale — for CI
```

The app is loaded without its `.env` files, as in a clean checkout, so the file comes out the same on a dev machine and in CI. Variables exported in the shell still count: if app code chooses a section from one (`S3_BUCKET` set, so S3), run the command without it.

```bash
# ── App env schema ──
# PORT=3000
# Signs session cookies
SESSION_SECRET=

# ── DB settings (declared by app) ──
# Postgres connection string
DB_URL=
# DB_POOL_MAX=10
```

Required variables are written bare; optional ones are commented, with their default. Descriptions come from the schema (`.describe('…')` in Zod) — on a field, above its variable; on a section's object, under its heading. A section declared [`.optional()`](./configuration.md#read-only-on-some-paths-optional) is listed with every variable commented, the required ones marked _required when used_. A section nothing declares isn't listed.

It loads `src/index.ts` through your `vite.config.ts` — the same way `kick dev` does — with `bootstrap()` captured instead of started and the env loaders recording the schema without validating it. Nothing listens and no environment is needed, so it works on a fresh clone. Options: `--entry <file>` (default `src/index.ts`), `--out <file>` (default `.env.example`).

## kick doctor

Pre-flight checks for your KickJS project's dev environment. Catches the common "doesn't work on my machine" misconfigs before they bite — missing decorator flags, env-wiring footguns, stale typegen, wrong Node version.

::: code-group pm
```sh [pnpm]
pnpm exec kick doctor
```

```sh [npm]
npx kick doctor
```

```sh [yarn]
yarn kick doctor
```

```sh [bun]
bunx kick doctor
```
:::

Sibling to `kick check --deploy` (which scans for production-readiness — JWT secrets, CORS, rate limits, etc.). Doctor is the dev-setup counterpart.

Sample output:

```text
KickJS Doctor

✔  Node version  (v22.7.0)
✔  @forinda/kickjs installed  (^5.12.0)
✔  express installed  (^5.1.0)
✔  reflect-metadata installed  (^0.2.2)
✔  tsconfig: experimentalDecorators
✔  tsconfig: emitDecoratorMetadata
⚠  env wiring  (env-init imported AFTER bootstrap() — should be before)
   → Move the env import above the bootstrap() call so the schema
   → runs before any service reads from ConfigService.
✔  typegen freshness  (2m ago)

8 passed, 1 warning, 0 errors — review the warnings
```

Exit code is `0` on pass-or-warn, `1` on any error.

### What it checks

| Check                              | Severity if failing | Detects                                                                                                                                  |
| ---------------------------------- | ------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| Node version                       | error               | Node version below the framework's minimum (20+)                                                                                         |
| `@forinda/kickjs` installed        | error               | Wrong directory, or fresh repo without `kick new`                                                                                        |
| `express` installed                | error               | The Express runtime without `express` (Fastify and h3 apps skip this)                                                                    |
| runtime engine                     | error               | Fastify / h3 runtime without its engine packages, or h3 v1                                                                               |
| upload driver                      | error               | `@FileUpload` / `upload.*` used without the runtime's multipart driver                                                                   |
| one DI container                   | error / warn        | `@forinda/kickjs-di` listed next to `@forinda/kickjs` — error when the installed copy differs from the one kickjs pins                   |
| `reflect-metadata` installed       | error               | Decorator runtime polyfill missing                                                                                                       |
| tsconfig: `experimentalDecorators` | error               | Decorators won't compile                                                                                                                 |
| tsconfig: `emitDecoratorMetadata`  | error               | DI container can't read constructor types                                                                                                |
| tsconfig includes typegen output   | warn                | `.kickjs/types` missing from `include`, only its `.d.ts` files included, or `rootDir: 'src'`                                             |
| env wiring                         | error / warn        | env-init file calls `loadEnvFromSchema(...)` (or `loadEnv(...)`) but the app entry doesn't import it (or imports it AFTER `bootstrap()`) |
| test env isolation                 | warn                | A `.env` and a test suite but no `.env.test`, so tests read the dev `.env`                                                               |
| typegen freshness                  | warn                | `.kickjs/types/` last touched > 60 minutes ago                                                                                           |

The env-wiring check looks at multiple common locations — `src/env.ts`, `src/env/index.ts`, `src/config/env.ts`, `src/config/index.ts` — and accepts both relative and `@/` aliased imports.

### Extending with custom checks

Add your own checks via `kick.config.ts`. Adopter-supplied checks run after the built-ins and use the same `DoctorContext` / `DoctorResult` shape. The CLI exports `defineDoctorExtension` and `defineDoctorCheck` as identity helpers — they give you type inference and autocomplete without an explicit type annotation, mirroring the `defineConfig` pattern.

#### Inline — quickest path

```ts
// kick.config.ts
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { defineConfig, defineDoctorExtension } from '@forinda/kickjs-cli'

export default defineConfig({
  doctor: defineDoctorExtension({
    checks: [
      // Project-specific: only emits a result when this project has migrations
      (ctx) => {
        if (!existsSync(join(ctx.cwd, 'migrations'))) return null
        const applied = join(ctx.cwd, '.migrations-applied')
        return existsSync(applied)
          ? { name: 'Migrations applied', status: 'pass' }
          : {
              name: 'Migrations applied',
              status: 'fail',
              fix: 'Run: kick db migrate',
            }
      },
    ],
  }),
})
```

#### Shared extension — published or workspace-shared

When you want the same extension across multiple projects in a monorepo (or want to publish it as a package), put the extension in its own module:

```ts
// doctor-checks/migrations.ts
import { defineDoctorExtension } from '@forinda/kickjs-cli'
import { existsSync } from 'node:fs'
import { join } from 'node:path'

export const migrationsDoctor = defineDoctorExtension({
  checks: [
    (ctx) => {
      if (!existsSync(join(ctx.cwd, 'migrations'))) return null
      const applied = join(ctx.cwd, '.migrations-applied')
      return existsSync(applied)
        ? { name: 'Migrations applied', status: 'pass' }
        : {
            name: 'Migrations applied',
            status: 'fail',
            fix: 'Run: kick db migrate',
          }
    },
  ],
})
```

```ts
// kick.config.ts
import { defineConfig } from '@forinda/kickjs-cli'
import { migrationsDoctor } from './doctor-checks/migrations'

export default defineConfig({
  doctor: migrationsDoctor,
})
```

#### Single-check helper

For one-off checks scattered across modules, `defineDoctorCheck` provides the same type-inference convenience:

```ts
import { defineDoctorCheck } from '@forinda/kickjs-cli'

export const checkJwtSecretLength = defineDoctorCheck((ctx) => {
  const v = process.env.JWT_SECRET
  if (!v || v.length < 32) {
    return {
      name: 'JWT_SECRET ≥ 32 chars',
      status: 'warn',
      fix: 'Generate a strong secret: openssl rand -hex 32',
    }
  }
  return { name: 'JWT_SECRET ≥ 32 chars', status: 'pass' }
})
```

The framework stays ORM-agnostic on purpose — database- or ORM-specific checks belong in adopter config (or in adapter packages that ship doctor extensions), never in core.

## kick info

Print system and framework information:

::: code-group pm
```sh [pnpm]
pnpm exec kick info
```

```sh [npm]
npx kick info
```

```sh [yarn]
yarn kick info
```

```sh [bun]
bunx kick info
```
:::

Output — the CLI's own version, plus every `@forinda/kickjs*` dependency the nearest project declares with the version actually installed in `node_modules` (declared range shown when not installed):

```text
  KickJS CLI v8.0.0

  System:
    OS:       linux 6.x.x (x64)
    Node:     v22.x.x

  Packages:
    @forinda/kickjs          8.0.0
    @forinda/kickjs-cli      8.0.0
    @forinda/kickjs-db       8.0.0
    @forinda/kickjs-vite     8.0.0
```

A package the `kick add` catalog marks deprecated is flagged `[DEPRECATED — see \`kick add --list --all\`]`. Nothing in the catalog carries that mark today.

`kick --version` / `-V` / `-v` print just the CLI version.

## kick list

List the core KickJS packages every project ships with. Alias: `kick ls`. Pair with `--all` to dump the full optional catalog (which churns between releases — packages added, deprecated, removed — so the default view stays stable).

```bash
kick list                 # core only
kick list --all           # full catalog
kick ls                   # alias
```

Default output (3 core packages):

```
  Core packages (always installed by `kick new`):

    kickjs           Unified framework: DI, decorators, routing, middleware (+ express)
    vite             Vite plugin: dev server, HMR, module discovery (+ vite)
    cli              CLI tool and code generators

  Plus N optional packages (swagger, db, queue, …).
  Run `kick list --all` for the full catalog.
```

`kick list --all` adds the **Optional packages** section beneath the core list — what's actually shipped in the `kick add` registry at this CLI version. Names there are stable, but membership rotates as the framework evolves, so we do not enumerate them in this guide.

## kick add

Add KickJS packages with their required peer dependencies automatically resolved.

```bash
kick add swagger          # installs @forinda/kickjs-swagger
kick add db ai            # installs multiple packages at once
kick add queue:bullmq     # installs queue package + bullmq + ioredis
kick add views            # .kick templates: @forinda/kickjs-view, src/views, the adapter
kick add --list           # show core packages (alias: kick list)
kick add --list --all     # full optional catalog
```

### Wiring: adapters added for you

`swagger`, `devtools`, `ws`, `queue` (BullMQ; also `queue:bullmq`), `storage` and `views` are wired as well as installed — the same way `kick new --packages` wires them:

- the adapter is added to `bootstrap({ adapters: [...] })` in `src/index.ts` (or `src/main.ts`, or `--entry <file>`), with its import — a path relative to that file, so `--entry src/app/index.ts` imports `../adapters/queue`. An `adapters` list is created if the call has none;
- `views` writes `src/views.ts`, `src/adapters/views.ts`, a layout (`src/views/layouts/main.kick`) and a `home` page, and prints the line that adds `viewCliPlugin` to `kick.config.ts` (for `kick check:views` and `kick fmt:views`) — `kick new --packages views` puts it there for you; `queue` writes `src/adapters/queue.ts` and declares `REDIS_HOST` / `REDIS_PORT` / `REDIS_PASSWORD` in the env schema (`src/config/index.ts`, else `src/env.ts`) — into the object passed to `fromZod` / `fromValibot` / `fromYup` (the one the default export names), in that library's syntax, skipping keys it already declares. Host and port default to `127.0.0.1:6379`; the password has no default. `storage` writes `src/adapters/storage.ts`;
- the package goes into `dependencies` (the entry file imports it) along with the peers the adapter uses — except `devtools`, which is only imported under `kick dev`: it stays in `devDependencies`, and its entry is the flag-gated dynamic import above, plus `src/devtools.d.ts` for the flag's type.

```text
  Added SwaggerAdapter to src/index.ts
  Added WsAdapter to src/index.ts
```

Only the call's position changes — the rest of the file is left as it was, and running `kick add` again for the same package doesn't add a second copy. When the file doesn't have that shape (no `bootstrap({ ... })`, or `adapters` is a variable rather than a list), `kick add` prints the import and the call to paste yourself.

When the app keeps agent skills (`.agents/skills/` exists), `kick add` also writes the package's skills there — `views` brings `kickjs-views` and `kickjs-views-forms` — and leaves any skill already in place alone.

`kick add` won't edit a tracked file with unstaged changes, so the wiring lands as its own diff: commit, stage (`git add`) or stash first, or pass `--force`. Files git doesn't track yet — a fresh `kick new` before its first commit, or one inside a parent repository — don't block it. `--no-wire` installs without touching any file.

`auth`, `drizzle` and `prisma` were **removed from the catalog in v8** along with their packages — `kick add auth` now reports an unknown package. Replacements: [BYO auth](./byo-recipes.md#auth) composed from context decorators, and `@forinda/kickjs-db` (`kick add db` / `pg` / `sqlite` / `mysql`) for the ORM adapters.

### Core packages

`kick add --list` defaults to the three core packages every project always installs. The optional catalog moves between releases (packages added, deprecated, removed) so the live list lives behind `--all`:

```text
  Core packages (always installed by `kick new`):

    kickjs           Unified framework: DI, decorators, routing, middleware (+ express) [express engine]
    vite             Vite plugin: dev server, HMR, module discovery (+ vite)
    cli              CLI tool and code generators

  Plus N optional packages (swagger, db, queue, …).
  Run `kick add --list --all` for the full catalog.
```

### Engine peers follow your runtime

The HTTP engine is chosen at `bootstrap({ runtime })`, so which engine package a project needs is
not a fixed dependency. `kick add` resolves it from your project's runtime — `kick.config.ts`'s
`runtime` field, or the engine already in `package.json` — and the listing names the engine it
resolved:

| Runtime   | Installed with `@forinda/kickjs`             |
| --------- | -------------------------------------------- |
| `express` | `express`                                    |
| `fastify` | `fastify`, `@fastify/middie`, `serve-static` |
| `h3`      | `h3`, `serve-static`                         |

These match what `kick new` scaffolds for the same engine, so adding the framework to an existing
Fastify project no longer pulls in Express. `kick add upload` resolves its multipart driver the
same way.

Resolution order: `--runtime <engine>` → `runtime` in `kick.config.ts` → the engine in
`dependencies` → the engine in `devDependencies`. A production dependency outranks a dev one,
since that is what you deploy on.

If two engines sit at the same level and nothing settles it — Fastify and h3 both in
`dependencies`, say — `kick add` **stops** rather than guessing:

```text
  Cannot tell which HTTP engine this app boots on: found fastify, h3 in package.json.

  Installing engine peers for the wrong one is worse than not installing them, so:
    • set `runtime: '<engine>'` in kick.config.ts (permanent, also fixes kick doctor), or
    • pass --runtime <fastify|h3> for this command
```

Installing writes `package.json` and `node_modules`, so a wrong guess is work to undo — refusing
costs one flag.

The framework runtime (`@forinda/kickjs`), the dev/build/HMR layer (`@forinda/kickjs-vite`), and the CLI (`@forinda/kickjs-cli`) are the only members of the core set. Everything else — auth, swagger, db, ws, queue, devtools, mcp, testing — is opt-in via `kick add`.

### Package manager resolution

`kick add` picks the package manager from this chain (highest priority first):

1. `--pm` flag
2. `packageManager` field in `kick.config.ts`
3. `packageManager` field in the **nearest ancestor** `package.json` (corepack)
4. **Nearest ancestor** lockfile (`pnpm-lock.yaml` → `yarn.lock` → `bun.lock` → `package-lock.json`)
5. `npm` fallback

The "nearest ancestor" climb means a workspace sub-package inherits the workspace root's pm, even when the sub-package's own `package.json` omits `packageManager`. Run `kick add <pkg>` from any directory under a pnpm workspace and it picks pnpm. The output prints the resolved source so the path is visible:

```text
  Using pnpm (resolved from package.json)
```

### Flags

| Flag             | Description                                                  |
| ---------------- | ------------------------------------------------------------ |
| `--pm <manager>` | Package manager override (auto-detected via the chain above) |
| `-D, --dev`      | Install as dev dependency                                    |
| `--list`         | List packages (core only by default)                         |
| `--all`          | When paired with `--list`, include the full optional catalog |

## kick runtime

Show the HTTP engine the app boots on, or move it to another one:

```bash
kick runtime            # HTTP runtime: express (kick.config.ts)
kick runtime fastify    # move to Fastify
kick runtime h3 --dry-run
```

Moving edits two files and the packages, and prints each change:

- **The entry file** (`src/index.ts`): `runtime:` calls the new engine's factory, the old factory's import goes and the new one's comes in. Leaving Express removes `express.json()` from `middlewares`, since Fastify and h3 parse bodies themselves; arriving on Express adds it back.
- **`kick.config.ts`:** `runtime: '<engine>'`.
- **Packages:** the new engine's are installed, and when a route takes uploads, its multipart parser (`multer` and `@types/multer` on Express, `@fastify/multipart` on Fastify; h3 needs none). The old engine's packages and its parser are removed, unless code in `src/` still imports them.

Code that uses the old engine directly, such as an `import … from 'express'` or `ctx.res`, isn't rewritten. It's listed with file and line for you to review. Options passed to the old runtime factory are reported too, since each engine takes its own. Then run `kick typegen` and your typecheck.

The entry file and `kick.config.ts` must have no uncommitted changes, so the move is its own diff (`--force` overrides).

| Flag             | Description                                              |
| ---------------- | -------------------------------------------------------- |
| `--dry-run`      | Print what would change, and change nothing              |
| `--no-install`   | Edit the files only; leave packages to you               |
| `--pm <manager>` | Package manager override                                 |
| `--entry <file>` | Entry file (default: `src/index.ts`, then `src/main.ts`) |
| `-f, --force`    | Edit files with uncommitted changes                      |

## kick generate (kick g)

Generate code scaffolds. See the [Generators](./generators.md) page for full details.

```bash
kick g --list            # List all available generators
kick g module user       # Structure depends on pattern in kick.config.ts
kick g module user --pattern rest  # Force flat REST structure
kick g scaffold Post title:string body:text:optional  # CRUD from fields
kick g controller auth
kick g service payment
kick g middleware logger
kick g guard admin
kick g adapter websocket
kick g dto create-user
kick g config
kick g agents -f                 # Refresh .agents/* + CLAUDE.md
```

### kick g scaffold

Generate a full CRUD module from field definitions. Fields use `name:type` format. Append `:optional` for optional fields (shell-safe).

```bash
kick g scaffold Post title:string body:text:optional published:boolean:optional
kick g scaffold User name:string email:email:optional role:enum:admin,user,guest
```

#### Field Types

| Type         | TypeScript          | Zod                          | Example                       |
| ------------ | ------------------- | ---------------------------- | ----------------------------- |
| `string`     | `string`            | `z.string().min(1).max(200)` | `title:string`                |
| `text`       | `string`            | `z.string().min(1)`          | `body:text`                   |
| `number`     | `number`            | `z.number()`                 | `price:number`                |
| `int`        | `number`            | `z.number().int()`           | `age:int`                     |
| `float`      | `number`            | `z.number()`                 | `rating:float`                |
| `boolean`    | `boolean`           | `z.boolean()`                | `active:boolean`              |
| `date`       | `string`            | `z.iso.datetime()`           | `createdAt:date`              |
| `email`      | `string`            | `z.email()`                  | `email:email`                 |
| `url`        | `string`            | `z.url()`                    | `website:url`                 |
| `uuid`       | `string`            | `z.uuid()`                   | `externalId:uuid`             |
| `json`       | `any`               | `z.any()`                    | `metadata:json`               |
| `enum:a,b,c` | `'a' \| 'b' \| 'c'` | `z.enum(['a','b','c'])`      | `status:enum:draft,published` |

#### Scaffold Flags

| Flag                    | Description                                                     | Default       |
| ----------------------- | --------------------------------------------------------------- | ------------- |
| `--no-entity`           | Skip entity + value object generation                           | `false`       |
| `--no-tests`            | Skip test file generation                                       | `false`       |
| `--pluralize`           | Pluralize folder and file names                                 | from config   |
| `--no-pluralize`        | Folder and file names as typed                                  | from config   |
| `--no-pluralize-routes` | Mount at the name as typed (`/post`), not its plural (`/posts`) | from config   |
| `--modules-dir <dir>`   | Modules directory                                               | `src/modules` |

::: tip Shell-safe optional syntax
Use `name:type:optional` instead of `"name:type?"` — the `?` character is a shell glob in bash/zsh and needs quoting.
:::

See [Generators — kick g scaffold](./generators.md#kick-g-scaffold) for full details.

### kick g config

Generate a `kick.config.ts` at the project root. Useful for existing projects created before the CLI included this file.

```bash
kick g config                        # Interactive — prompts if file exists
kick g config --force                # Overwrite without prompting
kick g config --modules-dir src/mods # Custom modules directory
kick g config --repo postgres        # Default repo name
```

| Flag                  | Description                                                            | Default       |
| --------------------- | ---------------------------------------------------------------------- | ------------- |
| `-f, --force`         | Overwrite existing config without prompting                            | `false`       |
| `--modules-dir <dir>` | Modules directory path                                                 | `src/modules` |
| `--repo <name>`       | Repository name: `inmemory` (default) or any DB name (e.g. `postgres`) | `inmemory`    |

If `kick.config.ts` already exists, the CLI prompts for confirmation before overwriting.

### kick g deploy

The files a deploy target needs, added when the project needs them — `kick new` writes none unless `--deploy` names some:

```bash
kick g deploy netlify            # netlify.toml, src/serverless.ts, a build:netlify script
kick g deploy vercel             # vercel.json, src/serverless.ts, a build:vercel script
kick g deploy docker             # Dockerfile, .dockerignore
kick g deploy netlify vercel docker
```

Run it in the project, or at a fullstack workspace's root — the config files and scripts go to the root, the serverless entry to `server/`. The build scripts run the project's own `build` first (an Inertia app's builds its pages too), and an existing script or `src/serverless.ts` is kept. The Dockerfile matches the template and package manager.

| Flag          | Description                       | Default |
| ------------- | --------------------------------- | ------- |
| `--pm <pm>`   | Package manager                   | auto    |
| `-f, --force` | Overwrite existing files silently | `false` |

### kick g agents

`kick new` writes `.agents/AGENTS.md` and `CLAUDE.md`. This adds the rest, or regenerates everything from the latest CLI templates: `.agents/AGENTS.md`, `.agents/GEMINI.md`, `.agents/COPILOT.md`, one `.agents/skills/<slug>/SKILL.md` per skill, and `CLAUDE.md` at the project root. Use after a KickJS upgrade to pull in new conventions and gotchas without copy-pasting between projects.

```bash
kick g agents                      # Everything (prompts before overwrite)
kick g agents -f                   # Everything, no prompt
kick g agents -f --only skills     # Just .agents/skills/<slug>/SKILL.md
kick g agents -f --only claude     # Just CLAUDE.md
kick g agents -f --only agents     # Just .agents/AGENTS.md
kick g agents -f --only gemini     # Just .agents/GEMINI.md
kick g agents -f --only copilot    # Just .agents/COPILOT.md
kick g agents -f --only both       # .agents/AGENTS.md + CLAUDE.md (skip skills)
```

Aliases: `kick g agent-docs`, `kick g ai-docs`. Auto-detects project name (from `package.json`), package manager (corepack `packageManager` field), and template (from `kick.config.ts` `pattern`).

The skills follow the app: every app gets the general ones, and a feature adds its own when its packages are in `package.json` — `@forinda/kickjs-view` brings `kickjs-views` and `kickjs-views-forms`.

| Flag                    | Description                                                                  | Default               |
| ----------------------- | ---------------------------------------------------------------------------- | --------------------- |
| `--only <which>`        | `agents` \| `claude` \| `skills` \| `gemini` \| `copilot` \| `both` \| `all` | `all`                 |
| `--name <name>`         | Project name override                                                        | from `package.json`   |
| `--pm <pm>`             | Package manager override                                                     | from `package.json`   |
| `--template <template>` | `rest` \| `minimal` \| `fullstack` \| `inertia`                              | from `kick.config.ts` |
| `-f, --force`           | Overwrite without prompting                                                  | `false`               |

See [Generators — kick g agents](./generators.md#kick-g-agents) for what each file contains and how to keep local customisations from being overwritten.

## Custom Commands

Project-specific commands defined in `kick.config.ts` appear alongside built-in commands. See [Custom Commands](./custom-commands.md) for project-local commands, or [CLI Plugins](./cli-plugins.md) for shipping commands, generators, and typegens as installable packages.

```bash
kick db:migrate
kick db:seed
kick proto:gen
```

## kick inspect

Inspect a running KickJS application and display diagnostic information including registered routes, middleware, adapters, and DI container state.

```bash
kick inspect                      # Inspect localhost:3000
kick inspect http://localhost:4000  # Inspect a specific URL
kick inspect --port 4000          # Shorthand for custom port
kick inspect --watch              # Re-inspect on changes (live reload)
kick inspect --json               # Output as JSON
```

| Flag            | Description                                  | Default |
| --------------- | -------------------------------------------- | ------- |
| `--port <port>` | Port of the running app to inspect           | `3000`  |
| `--watch`       | Continuously re-inspect when the app reloads | `false` |
| `--json`        | Output raw JSON instead of formatted tables  | `false` |

Example output:

```
  KickJS Inspector — http://localhost:3000

  Routes (12):
    GET     /health
    GET     /api/users
    POST    /api/users
    GET     /api/users/:id
    PUT     /api/users/:id
    DELETE  /api/users/:id
    GET     /api/posts
    WS      /chat             [WsAdapter]

  Adapters (2):
    WsAdapter          /chat
    DevToolsAdapter    /_debug

  Middleware (5):
    cors, helmet, csrf, rateLimit, session

  DI Container:
    Services:    8
    Controllers: 4
```

## Port Configuration

Port resolution order:

1. `-p` / `--port` CLI flag
2. `PORT` environment variable
3. `port` option in `bootstrap()` / `ApplicationOptions`
4. Default: `3000`

If the chosen port is in use, the server retries up to 3 times on consecutive ports (3001, 3002, etc.).

## kick.config.ts Reference

The `kick.config.ts` file at your project root controls CLI behavior, generators, and build steps. Generate one with `kick g config` or create it manually.

```ts
// kick.config.ts
import { defineConfig } from '@forinda/kickjs-cli'

export default defineConfig({
  pattern: 'rest',
  modules: {
    dir: 'src/modules',
    // repo is deprecated — the name no longer changes the generated code
    repo: { name: 'postgres' },
    pluralize: false,
    schemaDir: 'src/db/schema',
  },
  copyDirs: ['src/views', 'src/emails'],
  commands: [
    {
      name: 'db:migrate',
      description: 'Run database migrations',
      steps: 'kick db migrate',
    },
  ],
})
```

### `pattern`

Controls the default generator behavior and project template style.

| Value       | Description                                                 |
| ----------- | ----------------------------------------------------------- |
| `'rest'`    | Express + Swagger, flat module layout (default)             |
| `'minimal'` | Bare Express with no scaffolding (module + controller only) |

(`kick new` additionally offers the `fullstack` workspace template — it scaffolds
a `rest`/`minimal`-style server plus a typed web app; the `pattern` config above
applies to the server side.)

### `copyDirs`

Directories to copy into `dist/` after `kick build`. Useful for template files, email templates, static assets, and any non-TypeScript resources that Vite does not bundle.

Each entry can be a simple string (copied to the same relative path under `dist/`) or an object with explicit source and destination:

```ts
copyDirs: [
  'src/views', // copies to dist/src/views
  { src: 'src/views', dest: 'dist/views' }, // custom destination
  'src/emails', // copies to dist/src/emails
  'public/assets', // copies to dist/public/assets
]
```

If a source directory does not exist, the CLI logs a warning and skips it.

### `modules`

Module generation settings — controls how `kick g module` produces code.

| Option                    | Type                         | Default         | Description                                                                                                                                               |
| ------------------------- | ---------------------------- | --------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `modules.dir`             | `string`                     | `'src/modules'` | Where generators place module files                                                                                                                       |
| `modules.repo`            | `string \| { name: string }` | `'inmemory'`    | Repository name. Built-in: `'inmemory'` (working in-memory impl). Any other name (e.g. `{ name: 'postgres' }`) scaffolds a generic custom-repository stub |
| `modules.pluralize`       | `boolean`                    | `false`         | Whether to pluralize module folder and file names (`users/` for `user`)                                                                                   |
| `modules.pluralizeRoutes` | `boolean`                    | `true`          | Whether the generated route path is the plural (`/users` for `user`). `false` mounts at the name as typed                                                 |
| `modules.schemaDir`       | `string`                     | `undefined`     | Schema output directory (e.g. `'src/db/schema'`)                                                                                                          |

### Other Options

| Option     | Type                      | Default       | Description                                                                                       |
| ---------- | ------------------------- | ------------- | ------------------------------------------------------------------------------------------------- |
| `plugins`  | `KickCliPlugin[]`         | `[]`          | CLI plugins contributing commands, generators, and typegens (see [CLI Plugins](./cli-plugins.md)) |
| `commands` | `KickCommandDefinition[]` | `[]`          | Project-local custom CLI commands (see [Custom Commands](./custom-commands.md))                   |
| `style`    | `object`                  | auto-detected | Code style overrides (`semicolons`, `quotes`, `trailingComma`, `indent`)                          |

::: details Deprecated top-level aliases
`modulesDir`, `defaultRepo`, `schemaDir`, and `pluralize` are still accepted at the top level for backward compatibility but are deprecated. Use the `modules` block instead.
:::

## Error Handling

All commands show help text after errors (`program.showHelpAfterError()`). The CLI loads `kick.config.ts` at startup to register custom commands before parsing arguments.
