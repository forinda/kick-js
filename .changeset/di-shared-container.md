---
'@forinda/kickjs-di': minor
'@forinda/kickjs': patch
---

di: share the global container across installed copies, and point the duplicate warning at what an adopter can actually fix

`@forinda/kickjs` carries this package, so an adopter never installs it — and cannot dedupe it either: two `@forinda/kickjs` versions anywhere in the tree bring a copy each. The old warning told them to "install a single version (it comes with @forinda/kickjs; don't add it separately)", which names no action they can take.

The process-wide DI state no longer lives in the module scope a duplicate splits. The container, the container's runtime hooks (logger, error factory, env resolver, request-store provider, property injectors, decorator-lifecycle callbacks) and the decorator registry with its pending queue all live on `globalThis` behind a contract version, in `shared-state.ts`. Copies that agree on the contract share all of it, so a class decorated against either is registered in the container both read, a request-store provider installed by either reaches the container both resolve through, and a `reset()` in either replays every copy's registrations. Sharing only one of the three breaks the others, which is why they travel together. That case is now a `console.debug` note, not a warning.

Copies that disagree on the contract keep a state each — an older copy must never be handed state whose shape it predates — and still warn, now pointing at `pnpm why @forinda/kickjs` and the `@forinda/kickjs-*` packages that pull a second version.

`@forinda/kickjs` also depends on this package by caret range instead of an exact pin, so package managers can dedupe adjacent versions.
