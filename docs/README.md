# KickJS Docs

Documentation site for [KickJS](https://github.com/forinda/kick-js), built with [clarusjs](https://github.com/forinda/clarusjs) and `@clarusjs/theme-docs`. Self-contained workspace package — builds and deploys independently. Needs Node 22.12+.

## Local development

```bash
pnpm install          # from repo root
pnpm docs:dev         # or, from docs/: pnpm dev
```

Build + preview:

```bash
pnpm docs:build
pnpm docs:preview
```

The build writes `dist/client/` and fails on a broken internal link.

## Layout

| Path                    | What                                                   |
| ----------------------- | ------------------------------------------------------ |
| `src/pages/`            | the pages (Markdown; the home page is `index.tscl`)    |
| `src/sidebar-data.ts`   | the sidebars — add new pages here                      |
| `src/nav.ts`            | sections, group icons, header links, edit link         |
| `vite.config.ts`        | site name, head tags, Markdown options                 |
| `src/styles/`           | site colours and fonts (`site.css`), home (`home.css`) |
| `src/theme/footer.tscl` | the footer                                             |

Links between pages are relative and point at the `.md` file (`./routing.md#params`).

## Deploying

The canonical site is **[kickjs.app](https://kickjs.app/)**, served from the domain root.

**Netlify** — the repo-root `netlify.toml` is authoritative (`base = "docs"`, `command = "pnpm build"`, `publish = "dist/client"`). Leave **Base directory**, **Build command** and **Publish directory** blank in the Netlify UI so they don't override the file.

**Vercel** — set the project's **root directory to `docs`**; `docs/vercel.json` supplies the build command and output dir.

Set `DOCS_GA_ID` to add Google Analytics.
