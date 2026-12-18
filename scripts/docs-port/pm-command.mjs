// One-off codemod: <PmCommand add="x" dev /> -> a `::: code-group pm` with pnpm/npm/yarn/bun tabs.
// The recipes are PmCommand.vue's, unchanged. Usage: node pm-command.mjs <file.md>...
import { readFileSync, writeFileSync } from 'node:fs'

const lines = (v) =>
  (v ?? '')
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean)
const RECIPES = {
  pnpm: (p) => [
    p.install && 'pnpm install',
    p.add && `pnpm add ${p.dev ? '-D ' : ''}${p.add}`,
    p.dlx && `pnpm dlx ${p.dlx}`,
    ...lines(p.run).map((c) => `pnpm ${c}`),
    ...lines(p.exec).map((c) => `pnpm exec ${c}`),
  ],
  npm: (p) => [
    p.install && 'npm install',
    p.add && `npm install ${p.dev ? '-D ' : ''}${p.add}`,
    p.dlx && `npx ${p.dlx}`,
    ...lines(p.run).map((c) => `npm run ${c}`),
    ...lines(p.exec).map((c) => `npx ${c}`),
  ],
  yarn: (p) => [
    p.install && 'yarn install',
    p.add && `yarn add ${p.dev ? '-D ' : ''}${p.add}`,
    p.dlx && `yarn dlx ${p.dlx}`,
    ...lines(p.run).map((c) => `yarn ${c}`),
    ...lines(p.exec).map((c) => `yarn ${c}`),
  ],
  bun: (p) => [
    p.install && 'bun install',
    p.add && `bun add ${p.dev ? '-d ' : ''}${p.add}`,
    p.dlx && `bunx ${p.dlx}`,
    ...lines(p.run).map((c) => `bun run ${c}`),
    ...lines(p.exec).map((c) => `bunx ${c}`),
  ],
}

function attrs(src) {
  const p = {}
  for (const m of src.matchAll(/([a-z]+)(?:="([^"]*)")?/g)) p[m[1]] = m[2] ?? true
  return p
}

let total = 0
for (const file of process.argv.slice(2)) {
  const text = readFileSync(file, 'utf8')
  const out = text.replace(/^([ \t]*)<PmCommand\b([\s\S]*?)\/>/gm, (_, indent, src) => {
    total++
    const p = attrs(src)
    const block = ['::: code-group pm']
    for (const [pm, recipe] of Object.entries(RECIPES)) {
      block.push(`\`\`\`sh [${pm}]`, ...recipe(p).filter(Boolean), '```')
    }
    block.push(':::')
    return block.map((l) => indent + l).join('\n')
  })
  if (out !== text) writeFileSync(file, out)
}
console.log(`PmCommand: ${total} replaced`)
