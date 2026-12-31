/**
 * Two installed copies of this package each keep their own decorator
 * registry, so half the app's registrations could be missing from whichever
 * copy resolves them — with no error. The container itself is shared across
 * copies through `globalThis` (see `SHARED_CONTAINER_KEY` in container.ts),
 * which removes that failure for copies that agree on the container
 * contract. Copies that do not agree each keep their own container, and that
 * is what this guard warns about. The same file evaluated again (HMR, a test
 * re-import) is one copy, not two.
 */
import { CONTAINER_CONTRACT } from './shared-state'

const KEY = Symbol.for('@forinda/kickjs-di:loaded-from')

/**
 * What a copy records about itself. Copies before the shared container
 * stored a bare URL string, so a string means "a copy that cannot share".
 */
interface LoadMarker {
  url: string
  contract: number
}

const store = globalThis as { [KEY]?: string | LoadMarker }
const here = import.meta.url
const existing = store[KEY]

if (existing === undefined) {
  store[KEY] = { url: here, contract: CONTAINER_CONTRACT } satisfies LoadMarker
} else {
  const existingUrl = typeof existing === 'string' ? existing : existing.url
  const existingContract = typeof existing === 'string' ? null : existing.contract
  // Same file evaluated again (HMR, a test re-import) is one copy, and says
  // nothing about duplicates.
  if (existingUrl !== here && existingContract === CONTAINER_CONTRACT) {
    // Two copies that agree on the contract resolve against one shared
    // container, so the failure this guard exists for cannot happen. Still
    // worth saying: a duplicate is wasted bytes, and `Container.reset()`
    // only re-seeds the decorators of the copy it was called on.
    console.debug(
      `  @forinda/kickjs-di is loaded twice but the copies share one container:\n` +
        `    ${existingUrl}\n    ${here}\n` +
        `  Aligning the @forinda/kickjs versions in the tree drops the duplicate.`,
    )
  } else if (existingUrl !== here) {
    // The copies disagree on the container contract (or the other predates
    // it), so each keeps its own container and registrations split between
    // them. An adopter does not install this package — `@forinda/kickjs`
    // carries it — so the thing to look for is two kickjs versions.
    console.warn(
      `  @forinda/kickjs-di is loaded twice, and the two copies cannot share a container:\n` +
        `    ${existingUrl}\n    ${here}\n` +
        `  Each keeps its own container, so services registered in one are missing from the other.\n` +
        `  This comes from two @forinda/kickjs versions in the tree, not from installing this\n` +
        `  package: run \`pnpm why @forinda/kickjs\` (npm/yarn: \`npm ls\` / \`yarn why\`) and align\n` +
        `  them — including the versions your other @forinda/kickjs-* packages depend on.`,
    )
  }
}
