// One-off: docs/src/pages/index.md (VitePress home frontmatter) + HomeHero.vue's text -> index.tscl.
import { readFileSync, writeFileSync, rmSync } from 'node:fs'
import { createRequire } from 'node:module'
const { parse } = createRequire(
  createRequire(import.meta.url).resolve('../../docs/node_modules/@clarusjs/content/package.json'),
)('yaml')
const md = readFileSync('src/pages/index.md', 'utf8')
const { features } = parse(md.match(/^---\n([\s\S]*?)\n---/)[1])
const esc = (s) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/@/g, '&#64;').replace(/\{/g, '&#123;')
const href = (l) => (l.length > 1 ? l.replace(/\/$/, '') : l)
const cards = features
  .map(
    (f) =>
      `    <a class="feature" href="${href(f.link)}"><span class="icon" aria-hidden="true">${f.icon}</span><h2>${esc(f.title)}</h2><p>${esc(f.details)}</p><span class="more">${esc(f.linkText)} →</span></a>`,
  )
  .join('\n')
writeFileSync(
  'src/pages/index.tscl',
  `@import docsLayout from '~/layouts/docs.tscl'
@import copyButton from '@clarusjs/theme-docs/copy.tscl'
@import '~/styles/home.css'

<docsLayout [title]="'KickJS — Modern type-safe backend framework, powered by Vite'">
  <section class="hero">
    <div class="hero-content">
      <p class="hero-badge">Open Source · MIT Licensed</p>
      <h1>Kick<span class="accent">JS</span></h1>
      <p class="hero-text">Modern type-safe backend framework, powered by Vite.</p>
      <p class="hero-tagline">
        Built for developer experience, and pluggable as you need: database, jobs, real-time, AI and a typed client
        when you want them, down to the HTTP engine (Express, Fastify or h3). Types flow from your database to your
        frontend, and the dev server reloads as you save.
      </p>
      <p class="actions">
        <a class="button" href="/guide/getting-started">Get Started</a>
        <a class="button ghost" href="/guide/what-is-kickjs">Why KickJS?</a>
        <a class="button ghost" href="https://github.com/forinda/kick-js">GitHub</a>
      </p>
      <div class="install"><code tabindex="0" verbatim>pnpm dlx @forinda/kickjs-cli new my-api</code><copyButton attach="interaction" [label]="'install'" /></div>
    </div>
    <div class="hero-code">
      <p class="code-title">src/index.ts</p>
      <pre tabindex="0"><code verbatim lang="ts">import { bootstrap } from '@forinda/kickjs'
import { fastifyRuntime } from '@forinda/kickjs/fastify'
import { modules } from './modules'

export const app = await bootstrap({
  modules,
  runtime: fastifyRuntime(), // or h3Runtime(), or Express
})</code></pre>
    </div>
  </section>
  <section class="features" aria-label="Features">
${cards}
  </section>
</docsLayout>
`,
)
rmSync('src/pages/index.md')
