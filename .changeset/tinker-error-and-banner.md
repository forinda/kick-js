---
'@forinda/kickjs-cli': patch
---

`kick tinker` now says what went wrong when the entry fails to load. It reported `'  Warning: ' + err.message`, so an error with an empty message — a bare `new TypeError()`, say — printed `Warning:` and nothing else, leaving only "Container may be partially initialized" to go on. It now names the entry and prints the stack, and a thrown non-Error is reported too.

The globals banner also prints before the REPL starts. `repl.start()` writes its prompt at once, so the banner used to land beside it as `kick>   Available globals:`.
