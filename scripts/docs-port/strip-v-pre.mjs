// One-off codemod: remove `::: v-pre` wrappers (and their closing fence). @clarusjs/content escapes {{ }} itself.
import { readFileSync, writeFileSync } from 'node:fs'
for (const file of process.argv.slice(2)) {
  const lines = readFileSync(file, 'utf8').split('\n')
  for (let i = 0; i < lines.length; i++) {
    const open = lines[i].match(/^(:{3,})\s*v-pre\s*$/)
    if (!open) continue
    const close = lines.findIndex((l, j) => j > i && l.trim() === open[1])
    if (close < 0) throw new Error(`${file}:${i + 1}: no closing ${open[1]}`)
    lines.splice(close, 1)
    lines.splice(i, 1)
    i--
  }
  writeFileSync(file, lines.join('\n'))
}
