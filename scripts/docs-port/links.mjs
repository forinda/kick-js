// One-off codemod: relative links without an extension, or to .html, become links to the .md file when it exists
// (./schema -> ./schema.md, ./views/syntax.html#x -> ./views/syntax.md#x, ./database/ -> ./database/index.md).
import { readFileSync, writeFileSync, existsSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
let changed = 0,
  left = []
for (const file of process.argv.slice(2)) {
  let fence = false
  const out = readFileSync(file, 'utf8')
    .split('\n')
    .map((line, i) => {
      if (/^\s*(```|~~~)/.test(line)) fence = !fence
      if (fence) return line
      return line.replace(
        /\]\((?!https?:|mailto:|#|\/)([^)\s#]*?)(\.html)?(#[^)\s]*)?\)/g,
        (all, path, html, hash = '') => {
          if (/\.(md|png|svg|webp|mp4|jpg|json|txt)$/.test(path)) return all
          const base = resolve(dirname(file), path || '.')
          const to = existsSync(base + '.md')
            ? path + '.md'
            : existsSync(resolve(base, 'index.md'))
              ? path.replace(/\/?$/, '/') + 'index.md'
              : undefined
          if (!to) {
            left.push(`${file}:${i + 1}: ${all}`)
            return all
          }
          changed++
          return `](${to}${hash})`
        },
      )
    })
    .join('\n')
  writeFileSync(file, out)
}
console.log(`links: ${changed} rewritten, ${left.length} left`)
for (const l of left) console.log('  ' + l)
