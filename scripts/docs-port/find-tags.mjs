// Lists <Tag> / <tag-like> text outside code (fences and `inline code`) in Markdown pages.
import { readFileSync } from 'node:fs'
const html = new Set(
  'a abbr b br code del details div em h1 h2 h3 h4 h5 h6 hr i img kbd li ol p pre s small span strong sub summary sup table tbody td th thead tr u ul video source picture figure figcaption iframe section blockquote mark'.split(
    ' ',
  ),
)
for (const file of process.argv.slice(2)) {
  let fence = false
  readFileSync(file, 'utf8')
    .split('\n')
    .forEach((line, i) => {
      if (/^\s*(```|~~~)/.test(line)) {
        fence = !fence
        return
      }
      if (fence) return
      const text = line.replace(/(`+)[\s\S]*?\1/g, '')
      for (const m of text.matchAll(/<\/?([A-Za-z][\w.-]*)/g))
        if (!html.has(m[1].toLowerCase()) || /[A-Z]/.test(m[1]))
          console.log(`${file}:${i + 1}: ${m[0]}  | ${line.trim().slice(0, 100)}`)
    })
}
