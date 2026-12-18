# Generators

The `kick generate` command (alias `kick g`) scaffolds code following KickJS conventions. Generators produce files with proper imports, decorators, and DI registration.

Run `kick g --list` to see all available generators at a glance.

::: tip Default paths are conventions, not rules
Generators emit files into `src/modules/`, `src/middleware/`, `src/plugins/`, `src/adapters/`, and friends because that's the layout `kick new` ships. None of these paths are hard-coded in the framework — adopters can override `modules.dir` in `kick.config.ts`, pass `-o, --out` per invocation, or rearrange entirely. The trees below show the **default layout** that the generators produce out of the box.
:::

::: tip Plugins can ship their own generators
Third-party packages can extend `kick g` via the [CLI plugin contract](./cli-plugins.md). Generators authored with `defineGenerator` and exposed through a `KickCliPlugin.generators[]` show up in `kick g --list` for any project that wires the plugin. See [Plugin Generators](./plugin-generators.md) for the authoring path.
:::

## kick g module

Generate one or more modules. Structure depends on the project `pattern` in `kick.config.ts`.

```bash
kick g module product
kick g module user task project    # generate multiple at once
```

::: tip Pattern determines structure
The `pattern` field in `kick.config.ts` controls what files are generated. You can also override per-invocation with `--pattern`.
:::

### Pattern: `rest` (default — recommended for most apps)

Generates a flat, simple module with a controller that delegates to a service. Every endpoint works out of the box with the in-memory repository.

::: code-group pm
```sh [pnpm]
pnpm exec kick g module product --pattern rest
```

```sh [npm]
npx kick g module product --pattern rest
```

```sh [yarn]
yarn kick g module product --pattern rest
```

```sh [bun]
bunx kick g module product --pattern rest
```
:::

```
product/
  product.module.ts                 # Module declaration (register + routes)
  product.constants.ts              # Query config (filterable, sortable, searchable)
  product.controller.ts             # @Controller with full CRUD
  product.service.ts                # @Service wrapping the repository
  product.repository.ts             # Factory + contract (ReturnType) + DI token, one file
  dtos/
    create-product.dto.ts           # Zod schema for POST
    update-product.dto.ts           # Zod schema for PATCH
    product-response.dto.ts         # Response interface
  __tests__/
    product.controller.test.ts
    product.repository.test.ts
```

The controller injects `ProductService`, which handles all CRUD. No use-cases, no domain layer — just clean REST. A custom repo name (e.g. `--repo postgres`) does not change the file name or the identifiers — you get the same `product.repository.ts` with an unimplemented body and TODO markers naming the store.

### Pattern: `minimal`

Generates only a module declaration and a bare controller. Use this as a starting point when you want full control.

::: code-group pm
```sh [pnpm]
pnpm exec kick g module product --pattern minimal
```

```sh [npm]
npx kick g module product --pattern minimal
```

```sh [yarn]
yarn kick g module product --pattern minimal
```

```sh [bun]
bunx kick g module product --pattern minimal
```
:::

```
product/
  product.module.ts      # Module declaration
  product.controller.ts  # Bare @Controller with a single GET endpoint
```

### Module Flags

| Flag                    | Description                                                       | Default                      |
| ----------------------- | ----------------------------------------------------------------- | ---------------------------- |
| `--pattern <type>`      | Override project pattern: `rest`, `minimal`                       | from config or `rest`        |
| `--no-tests`            | Skip test file generation                                         | false                        |
| `--repo <name>`         | Repository name (see [Repository Variants](#repository-variants)) | from config or `inmemory`    |
| `--pluralize`           | Pluralize folder and file names (`users/` for `user`)             | from config or off           |
| `--no-pluralize`        | Folder and file names as typed, even if the config pluralizes     | —                            |
| `--no-pluralize-routes` | Mount at the name as typed (`/user`) instead of its plural        | from config or plural        |
| `--minimal`             | Shorthand for `--pattern minimal`                                 | false                        |
| `--modules-dir <dir>`   | Modules directory                                                 | from config or `src/modules` |
| `-f, --force`           | Overwrite existing files without prompting                        | false                        |

### Pluralization

Folders and routes are decided separately. The folder, file names and class names use the name as typed; the route the module mounts at is the plural, because a route names a collection:

| Command                      | Folder                      | Classes                 | Route            |
| ---------------------------- | --------------------------- | ----------------------- | ---------------- |
| `kick g module task`         | `src/modules/task/`         | `TaskController`        | `/tasks`         |
| `kick g module user-profile` | `src/modules/user-profile/` | `UserProfileController` | `/user-profiles` |
| `kick g module auth`         | `src/modules/auth/`         | `AuthController`        | `/auth`          |

A countable noun pluralizes as English does (`user` → `users`, `person` → `people`), while names of a concern rather than a resource stay as typed — `auth`, `health`, `news`, `metadata`.

Pluralize the folder and file names too, per command or for the project:

```bash
kick g module user --pluralize    # → src/modules/users/, route /users
```

Or keep the route as typed:

```bash
kick g module user --no-pluralize-routes    # → src/modules/user/, route /user
```

```ts
// kick.config.ts — for the project (applies to `g module` and `g scaffold`)
export default defineConfig({
  modules: {
    pluralize: true, // folders: users/ (default false)
    pluralizeRoutes: false, // routes: /user (default true)
  },
})
```

A flag (`--pluralize` / `--no-pluralize`, `--pluralize-routes` / `--no-pluralize-routes`) always wins over the config value.

### Config-Aware Defaults

The generator reads `kick.config.ts` for defaults. Module-specific settings live under the `modules` key:

```ts
// kick.config.ts
export default defineConfig({
  pattern: 'rest',
  modules: {
    dir: 'src/modules',
    // deprecated — the name no longer changes the generated code, only
    // the TODO text in the stub body
    repo: { name: 'postgres' },
    pluralize: false, // the default; true → users/ for `kick g module user`
    pluralizeRoutes: true, // the default; false → mounts at /user instead of /users
    schemaDir: 'src/db/schema',
    style: 'define', // 'define' (default) or 'class' — see below
  },
})
```

### Module declaration style

The `modules.style` field controls what `kick g module` and `kick g scaffold` emit for the module declaration:

- **`'define'`** (default) — `defineModule({ name, build: () => ({...}) })` factory form. Mirrors `defineAdapter` / `definePlugin` / `defineContextDecorator`. The orchestrator inserts the factory-call form (`TaskModule()`) into `src/modules/index.ts`.
- **`'class'`** — legacy `class FooModule implements AppModule { ... }` form. The orchestrator inserts the bare class reference (`TaskModule`) into the modules array.

The framework runtime accepts both shapes regardless of this setting — the flag controls codegen output only. `kick rm module` matches both forms, so flipping the flag mid-project doesn't break un-registration.

```bash
# Pin a project to class form (existing-codebase consistency, etc.)
# kick.config.ts → modules: { style: 'class' }
kick g module task
# → src/modules/task/task.module.ts emits:
#     export class TaskModule implements AppModule { register() {...} routes() {...} }
# → src/modules/index.ts: [TaskModule]
```

```bash
kick g module user                   # uses rest pattern + postgres repo (from config)
kick g module user --pattern minimal # overrides to minimal structure
kick g module user --repo mongo      # overrides repo, keeps rest pattern
kick g module user --pluralize       # overrides the config
```

::: tip Backward compatibility
Top-level `modulesDir`, `defaultRepo`, `pluralize`, and `schemaDir` are still supported but deprecated. Prefer the `modules` block.
:::

### Overwrite Protection

If you run the generator for a module that already exists, the CLI prompts for each file:

```
  File already exists: index.ts
  Overwrite? (y/n/a = yes/no/all)
```

- **y** — overwrite this file
- **n** — skip this file
- **a** — overwrite all remaining files without prompting

Use `--force` to skip all prompts and overwrite everything.

### Repository Variants

The `--repo` flag is name-based. There is exactly one built-in repository — `inmemory` — and any other name scaffolds a generic custom-repository stub.

| Value              | Generated file         | Body                                                             |
| ------------------ | ---------------------- | ---------------------------------------------------------------- |
| unset / `inmemory` | `{name}.repository.ts` | Working, zero-dependency Map-based store. The default.           |
| any name           | `{name}.repository.ts` | Unimplemented, with TODO markers naming the store you asked for. |

**The file name and identifiers are the same either way.** Only the body differs:

```bash
kick g module user                    # → user.repository.ts, working Map body
kick g module user --repo postgres    # → user.repository.ts, "write the postgres query"
```

The generator used to bake the store into the names — `postgres-user.repository.ts` exporting `PostgresUserRepository`, whose every method read and wrote a `Map`. An app could be booted and manually tested against a class asserting Postgres while every write went to a store that empties on restart. The name was the lie, not the Map, so the name is gone.

You can set the default via `kick.config.ts`. The CLI suggests the `{ name }` object form for any non-inmemory repo:

```ts
export default defineConfig({
  modules: {
    // Built-in — working in-memory code
    repo: 'inmemory',

    // Custom — generates stub with TODO markers (preferred object form)
    // deprecated — the name no longer changes the generated code, only
    // the TODO text in the stub body
    repo: { name: 'postgres' },
  },
})
```

::: tip Wiring a real database
The only built-in repository is `inmemory`. For persistence, scaffold a generic custom repository (any name, e.g. `postgres`) and wire it to your own client, or install the first-party DB layer with `kick add db` (`@forinda/kickjs-db`, whose `/pg`, `/sqlite` and `/mysql` subpaths carry the dialects) and implement the generated stub against it.
:::

### Auto-Registration

When you generate a module, the generator automatically updates `src/modules/index.ts`. `defineModule` factories are called at the registration site — the generator emits `Module()` so bootstrap receives the module instance. If the file does not exist, it creates one:

```ts
import { defineModules } from '@forinda/kickjs'
import { ProductModule } from './products/product.module'

export const modules = defineModules().mount(ProductModule())
```

If `index.ts` already exists, it adds the import and a `.mount(...)` call. The file is then formatted with the project's oxfmt, as every generated file is — two mounts stay on one line, three or more go one per line:

```ts
import { defineModules } from '@forinda/kickjs'
import { HelloModule } from './hello/hello.module'
import { UserModule } from './users/user.module'
import { ProductModule } from './products/product.module'

export const modules = defineModules()
  .mount(HelloModule())
  .mount(UserModule())
  .mount(ProductModule())
```

### Generated Module Declaration

The module file (`product.module.ts`) registers the repository binding in the DI container and declares routes. With the default `'define'` style:

```ts
import { defineModule } from '@forinda/kickjs'
import { PRODUCT_REPOSITORY, createProductRepository } from './product.repository'
import { ProductController } from './product.controller'

export const ProductModule = defineModule({
  name: 'ProductModule',
  build: () => ({
    register(container) {
      container.registerFactory(PRODUCT_REPOSITORY, () => createProductRepository())
    },
    routes() {
      return {
        path: '/products',
        controller: ProductController, // framework derives the router via buildRoutes()
      }
    },
  }),
})
```

## kick g scaffold

Generate a full CRUD module from field definitions. Unlike `kick g module`, which creates empty DTOs, scaffold generates Zod schemas with concrete fields and a working repository — ready to use immediately. It produces the same flat REST layout as `kick g module` (controller + service + field-aware DTOs + repository), not a layered DDD structure.

::: code-group pm
```sh [pnpm]
pnpm exec kick g scaffold Post title:string body:text:optional published:boolean:optional
```

```sh [npm]
npx kick g scaffold Post title:string body:text:optional published:boolean:optional
```

```sh [yarn]
yarn kick g scaffold Post title:string body:text:optional published:boolean:optional
```

```sh [bun]
bunx kick g scaffold Post title:string body:text:optional published:boolean:optional
```
:::

### Field Syntax

Each field uses the format `name:type` or `name:type:optional`:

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

### Optional Fields

Append `:optional` to make a field optional (shell-safe, no quoting needed):

::: code-group pm
```sh [pnpm]
pnpm exec kick g scaffold Post title:string body:text:optional published:boolean:optional
```

```sh [npm]
npx kick g scaffold Post title:string body:text:optional published:boolean:optional
```

```sh [yarn]
yarn kick g scaffold Post title:string body:text:optional published:boolean:optional
```

```sh [bun]
bunx kick g scaffold Post title:string body:text:optional published:boolean:optional
```
:::

The `?` syntax also works but requires quoting in bash/zsh because `?` is a shell glob character:

```bash
# These need quotes — ? triggers shell glob expansion without them
kick g scaffold Post title:string "body:text?" "published:boolean?"
kick g scaffold Post title:string "body?:text" "published?:boolean"
```

::: warning Shell glob expansion
`body:text?` without quotes is interpreted by bash/zsh as a file glob pattern — the `?` matches any single character. Always use `:optional` for unquoted usage, or wrap the field in quotes.
:::

### Generated Structure

Scaffold emits the same flat REST module layout as `kick g module`, but with field-aware DTOs and a working repository instead of empty stubs. `kick g scaffold Post …` writes `src/modules/post/` and mounts it at `/posts` (see [Pluralization](#pluralization)):

| File                        | Description                                             |
| --------------------------- | ------------------------------------------------------- |
| `post.module.ts`            | Module declaration (register + routes)                  |
| `post.constants.ts`         | Query config (filterable, sortable, searchable) + token |
| `post.controller.ts`        | Full CRUD with typed `Ctx`                              |
| `post.service.ts`           | `@Service` wrapping the repository                      |
| `post.repository.ts`        | Factory + derived contract + DI token, one file         |
| `dtos/create-post.dto.ts`   | Zod schema built from the fields                        |
| `dtos/update-post.dto.ts`   | All fields optional                                     |
| `dtos/post-response.dto.ts` | Response interface                                      |
| `__tests__/`                | Controller + repository tests                           |

`post.constants.ts` is built from the fields: string fields (`string`, `text`, `email`, `url`) are filterable, sortable and searchable; every other scalar (`number`, `int`, `float`, `boolean`, `date`, `uuid`, `enum`) is filterable and sortable; `json` fields are neither; `createdAt` is always sortable. `kick g scaffold invoice amount:number dueDate:string` gives `filterable: ['amount', 'dueDate']`, `sortable: ['amount', 'dueDate', 'createdAt']`, `searchable: ['dueDate']`.

The Map-backed repository applies that config: `?filter=amount:gte:50` (every operator, `in` / `between` take comma-separated values), `?q=` across the searchable fields (case-insensitive), and `?sort=amount:desc` (several `sort` keys in order), before counting `total` and slicing the page.

`post.repository.ts` is always the Map-backed factory — `kick g scaffold` takes no `--repo` flag, so it can't name a store in the generated prose the way `kick g module --repo postgres` does. Replace the factory body with your own queries; the contract is `ReturnType<typeof createPostRepository>`, so nothing else changes.

### Scaffold Flags

| Flag                    | Description                                | Default                      |
| ----------------------- | ------------------------------------------ | ---------------------------- |
| `--no-entity`           | Skip entity + value object generation      | `false`                      |
| `--no-tests`            | Skip test file generation                  | `false`                      |
| `--pluralize`           | Pluralize folder and file names            | from config or off           |
| `--no-pluralize`        | Folder and file names as typed             | —                            |
| `--no-pluralize-routes` | Mount at the name as typed, not its plural | from config or plural        |
| `--modules-dir <dir>`   | Modules directory                          | from config or `src/modules` |

### Example

::: code-group pm
```sh [pnpm]
pnpm exec kick g scaffold User name:string email:email:optional age:int role:enum:admin,user,guest
```

```sh [npm]
npx kick g scaffold User name:string email:email:optional age:int role:enum:admin,user,guest
```

```sh [yarn]
yarn kick g scaffold User name:string email:email:optional age:int role:enum:admin,user,guest
```

```sh [bun]
bunx kick g scaffold User name:string email:email:optional age:int role:enum:admin,user,guest
```
:::

Generates DTOs like:

```ts
// create-user.dto.ts
import { z } from 'zod'

export const createUserSchema = z.object({
  name: z.string().min(1).max(200),
  email: z.email().optional(),
  age: z.number().int(),
  role: z.enum(['admin', 'user', 'guest']),
})

export type CreateUserDTO = z.infer<typeof createUserSchema>
```

## kick rm module

Remove one or more modules. Deletes the module directory and unregisters it from `src/modules/index.ts`.

```bash
kick rm module user                  # remove a single module
kick rm module user task project     # remove multiple at once
kick rm module user --force          # skip confirmation prompt
```

The command also supports `kick remove module` as the full form.

## kick g deploy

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

## kick g agents

`kick new` writes `.agents/AGENTS.md` and `CLAUDE.md`; this command adds the skills and the Gemini and Copilot files, or regenerates all of them from the latest CLI templates. Everything lands under `.agents/` except `CLAUDE.md`, which stays at the project root because Claude Code auto-loads it from there. Use this after a KickJS upgrade to pull in new conventions, decorator changes, and gotchas without manually copy-pasting between projects.

```bash
kick g agents                          # Refresh everything (prompts before overwrite)
kick g agents -f                       # Refresh everything, no prompt
kick g agents -f --only skills         # Just .agents/skills/<slug>/SKILL.md
kick g agents -f --only claude         # Just CLAUDE.md
kick g agents -f --only agents         # Just .agents/AGENTS.md
kick g agents -f --only gemini         # Just .agents/GEMINI.md
kick g agents -f --only copilot        # Just .agents/COPILOT.md
kick g agents -f --only both           # .agents/AGENTS.md + CLAUDE.md (skip skills)
```

Aliases: `kick g agent-docs`, `kick g ai-docs`.

The skills follow the app: every app gets the general ones, and a feature adds its own when its packages are in `package.json` — `@forinda/kickjs-view` brings `kickjs-views` and `kickjs-views-forms`.

The generator auto-detects:

- **Project name** from `package.json` `name` (strips `@scope/` prefix).
- **Package manager** from `package.json` `packageManager` (corepack convention).
- **Template** from `kick.config.ts` `pattern` field (defaults to `rest`).

Override any of those with `--name`, `--pm`, `--template`.

| Flag                    | Description                                                                  | Default               |
| ----------------------- | ---------------------------------------------------------------------------- | --------------------- |
| `--only <which>`        | `agents` \| `claude` \| `skills` \| `gemini` \| `copilot` \| `both` \| `all` | `all`                 |
| `--name <name>`         | Project name (overrides `package.json`)                                      | auto                  |
| `--pm <pm>`             | Package manager (overrides `package.json`)                                   | auto                  |
| `--template <template>` | `rest` \| `minimal`                                                          | from `kick.config.ts` |
| `-f, --force`           | Overwrite without prompting                                                  | `false`               |

::: tip Local customisations
Generated files are overwritten on regeneration. Keep project-specific notes in `.agents/AGENTS.local.md`, `.agents/GEMINI.local.md`, or a per-skill `.agents/skills/<slug>/SKILL.local.md` — `.local.md` siblings are never overwritten.
:::

### What's in each file

- **`.agents/AGENTS.md`** — narrative reference: project structure, conventions, decorator patterns, env wiring, common pitfalls. Read first by every AI agent.
- **`CLAUDE.md`** (project root) — thin redirect to `.agents/AGENTS.md` plus Claude-specific affordances (slash commands, persistent memory, `/loop`, `/schedule`).
- **`.agents/GEMINI.md`**, **`.agents/COPILOT.md`** — the same context shaped for Gemini and Copilot.
- **`.agents/skills/<slug>/SKILL.md`** — one folder per skill, each a short rigid recipe keyed to a trigger (`add-module`, `add-adapter`, `write-controller-test`, `bootstrap-export`, `thin-entry-file`, `context-contributor`, `env-wiring-check`, `refresh-agent-docs`, `deny-list`). Agents that auto-discover skills pick each up from its frontmatter — no top-level index file.

## Module-Scoped vs Global Generation

::: tip When to use `kick g module` vs standalone generators
**`kick g module <name>`** creates a full flat REST module in one shot — controller, service, DTOs, repository (factory + contract + token in one file), and tests. Use this when starting a new feature.

**Standalone generators** (`kick g controller`, `kick g service`, `kick g dto`, `kick g guard`, `kick g middleware`) create a single file. Use these to **add files to an existing module** or to create **app-level** artifacts that don't belong to any module.
:::

### The `--module` flag

Standalone generators support `-m, --module <name>` to place the file inside an existing module's folder structure:

```bash
# Module-scoped — file goes into the module's flat structure
kick g controller auth -m users     # → src/modules/users/auth.controller.ts
kick g service payment -m orders    # → src/modules/orders/payment.service.ts
kick g dto create-user -m users     # → src/modules/users/dtos/create-user.dto.ts
kick g guard admin -m users         # → src/modules/users/guards/admin.guard.ts
kick g middleware cache -m products # → src/modules/products/middleware/cache.middleware.ts

# Global / app-level — file goes to the standalone default directory
kick g controller health            # → src/controllers/health.controller.ts
kick g middleware logger             # → src/middleware/logger.middleware.ts
kick g guard rate-limit              # → src/guards/rate-limit.guard.ts
```

The `--module` flag respects `modules.dir` from `kick.config.ts`. If you also pass `-o, --out <dir>`, the explicit output directory always wins.

::: warning Adapters are always app-level
Adapters (`kick g adapter`) do not support `--module` because they configure app-wide lifecycle hooks and are not scoped to a single module.
:::

### Folder mapping

When `--module` is used, each artifact type maps to a folder inside the module's flat layout:

| Generator  | Module folder |
| ---------- | ------------- |
| controller | module root   |
| service    | module root   |
| dto        | `dtos/`       |
| guard      | `guards/`     |
| middleware | `middleware/` |

## Standalone Generators

Each generator creates a single file. Use `-m <module>` to scope it to a module, or `-o <dir>` for a custom directory.

### kick g controller

```bash
kick g controller auth
kick g controller auth -o src/modules/auth
```

Generates a `@Controller()` class with basic `@Get('/')` route. Default output: `src/controllers/`.

### kick g service

::: code-group pm
```sh [pnpm]
pnpm exec kick g service payment
```

```sh [npm]
npx kick g service payment
```

```sh [yarn]
yarn kick g service payment
```

```sh [bun]
bunx kick g service payment
```
:::

Generates a `@Service()` class. Default output: `src/services/`.

### kick g middleware

::: code-group pm
```sh [pnpm]
pnpm exec kick g middleware logger
```

```sh [npm]
npx kick g middleware logger
```

```sh [yarn]
yarn kick g middleware logger
```

```sh [bun]
bunx kick g middleware logger
```
:::

Generates a connect-style middleware function (runs on Express, Fastify and h3 through the runtime seam). Default output: `src/middleware/`.

### kick g guard

::: code-group pm
```sh [pnpm]
pnpm exec kick g guard admin
```

```sh [npm]
npx kick g guard admin
```

```sh [yarn]
yarn kick g guard admin
```

```sh [bun]
bunx kick g guard admin
```
:::

Generates a route guard function. Default output: `src/guards/`.

### kick g adapter

::: code-group pm
```sh [pnpm]
pnpm exec kick g adapter websocket
```

```sh [npm]
npx kick g adapter websocket
```

```sh [yarn]
yarn kick g adapter websocket
```

```sh [bun]
bunx kick g adapter websocket
```
:::

Generates a `defineAdapter()` factory with all lifecycle hooks stubbed out. Default output: `src/adapters/`.

### kick g plugin

```bash
kick g plugin analytics                      # → src/plugins/analytics.plugin.ts
kick g plugin feature-flags -o ./src/plugins # explicit output dir
```

Generates a `KickPlugin` factory function with every optional hook (`register`, `modules`, `adapters`, `middleware`, `onReady`, `shutdown`) stubbed out and commented, plus an options interface. Default output: `src/plugins/`.

The generated factory is camelCased from the plugin name — `kick g plugin feature-flags` emits `featureFlagsPlugin` so it can be imported and called inline at bootstrap time:

```ts
import { bootstrap } from '@forinda/kickjs'
import { featureFlagsPlugin } from './plugins/feature-flags.plugin'

export const app = await bootstrap({
  modules,
  plugins: [featureFlagsPlugin({ enabled: true })],
})
```

Plugins are the canonical place to wire DI bindings, contribute modules or adapters, and register middleware without writing a full adapter. See the [plugins guide](./plugins.md) for the full lifecycle and patterns.

### kick g dto

::: code-group pm
```sh [pnpm]
pnpm exec kick g dto create-user
```

```sh [npm]
npx kick g dto create-user
```

```sh [yarn]
yarn kick g dto create-user
```

```sh [bun]
bunx kick g dto create-user
```
:::

Generates a schema with its inferred TypeScript type. Default output: `src/dtos/`.

The schema is written against whichever validation library the project depends on — Zod, Valibot, or Yup — so a scaffold created with `--schema valibot` gets a Valibot schema rather than an import it cannot resolve. Same for the DTOs `kick g module` emits.

### kick g test

```bash
kick g test user-service                  # → src/__tests__/user-service.test.ts
kick g test user-service -m users         # → src/modules/users/__tests__/user-service.test.ts
```

Generates a Vitest test scaffold with `Container.reset()` setup. Default output: `src/__tests__/`.

Generated tests — these and the ones `kick g module` writes — import from `vitest`, or from `vite-plus/test` when the project depends on `vite-plus` and not `vitest` (what `vp migrate` leaves; see [Using Vite+](./vite-plus.md)).

### kick g contributor

Generate a [Context Contributor](./context-decorators.md) — the typed alternative to `@Middleware()` when the job is to compute a value other code reads off `ctx`.

```bash
kick g contributor tenant
kick g contributor tenant -m users                        # inside a module folder
kick g contributor tenant --params "source:string"        # emits the withParams<T>() form
kick g contributor trace -t bare                          # ExecutionContext instead of RequestContext
```

| Flag                    | Description                                                                     |
| ----------------------- | ------------------------------------------------------------------------------- |
| `-t, --type <type>`     | `http` (default, `RequestContext`) or `bare` (`ExecutionContext`)               |
| `-k, --key <key>`       | Context key it writes. Defaults to the camelCase of the name                    |
| `--params <fields>`     | Per-call params, e.g. `"source:string,region:number"` — emits `withParams<T>()` |
| `-m, --module <module>` | Place inside a module folder                                                    |
| `-o, --out <dir>`       | Output directory (overrides `--module`)                                         |

## Common Options

All standalone generators accept:

| Flag                  | Description                  | Default        |
| --------------------- | ---------------------------- | -------------- |
| `-o, --out <dir>`     | Output directory             | Varies by type |
| `-m, --module <name>` | Place inside a module folder | -              |

Names are automatically converted: `kick g module user-profile` produces `UserProfile` (PascalCase) for classes and `user-profile` (kebab-case) for file names. The directory uses the name as typed (`user-profile/`); with `--pluralize` or `modules: { pluralize: true }` it is pluralized (`user-profiles/`). The route is plural either way (`/user-profiles`) unless `--no-pluralize-routes` or `modules: { pluralizeRoutes: false }`.
