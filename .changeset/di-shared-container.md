---
'@forinda/kickjs-di': minor
'@forinda/kickjs': patch
---

di: share the global container across installed copies, and point the duplicate warning at what an adopter can actually fix

`@forinda/kickjs` carries this package, so an adopter never installs it — and cannot dedupe it either: two `@forinda/kickjs` versions anywhere in the tree bring a copy each. The old warning told them to "install a single version (it comes with @forinda/kickjs; don't add it separately)", which names no action they can take.

The container no longer lives in the module scope a duplicate splits. It lives on `globalThis` behind a contract version, so copies that agree on the contract resolve against one container and a class decorated against either is registered in the container both read. That case is now a `console.debug` note, not a warning. Copies that disagree on the contract keep a container each — an older copy must never be handed a container whose shape it predates — and still warn, now pointing at `pnpm why @forinda/kickjs` and the `@forinda/kickjs-*` packages that pull a second version.

`@forinda/kickjs` also depends on this package by caret range instead of an exact pin, so package managers can dedupe adjacent versions.
