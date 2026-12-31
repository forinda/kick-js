/**
 * The process-wide DI state, shared across installed copies of this package
 * (forinda/kick-js#1230).
 *
 * An adopter does not install this package and cannot dedupe it either:
 * `@forinda/kickjs` carries it, so two kickjs versions anywhere in a tree —
 * typically one pulled by the app and another by a `@forinda/kickjs-*`
 * package — bring a copy of this one each. Each copy has its own module
 * scope, and everything the DI layer treats as process-wide lives there:
 *
 * - the global container,
 * - the container's runtime hooks (logger, error factory, env resolver,
 *   request-store provider, property injectors, and the decorator-lifecycle
 *   callbacks),
 * - the decorator registry, its pending queue, and the container decorators
 *   currently register into.
 *
 * Splitting any ONE of those across copies breaks the others: a shared
 * container running on one copy's hooks ignores the request-store provider
 * the other installed, and a shared container with per-copy decorator state
 * loses one copy's registrations on the other's `reset()`. So all of it moves
 * here, behind one contract, and copies either share the whole thing or
 * nothing.
 */
import { defaultLogger, diError, type DiLogger } from './errors'
import type { Scope } from './interfaces'
// Type-only: erased at build, so this does not make a runtime cycle with
// container.ts (which imports this module's values). The container owns these
// public types; this module stores the values they describe.
import type { EnvResolver, ErrorFactory, PropertyInjector, RequestStoreProvider } from './container'

/**
 * The version of this state's cross-copy contract. Bump it in the same change
 * that alters what a sibling copy's code may call on anything in here — a new
 * method a shared container must carry, a new field the decorator state must
 * hold, or a change to the meaning of one.
 *
 * Copies that disagree do NOT share: an older copy must never be handed state
 * whose shape it predates, because the resulting `TypeError` is worse than the
 * isolation it replaced. They fall back to one state each, which is the
 * behaviour this whole mechanism replaces, and `instance-guard.ts` says so.
 */
export const CONTAINER_CONTRACT = 2

const SHARED_STATE_KEY = Symbol.for('@forinda/kickjs-di:global-state')

/**
 * The container's process-wide hooks, set through `Container.set*`. Kept out
 * of the class so they're not part of its public shape — and out of module
 * scope so a copy that adopts another's container configures the container it
 * actually resolves through.
 */
export interface DiHooks {
  logger: DiLogger
  errorFactory: ErrorFactory
  envResolver: EnvResolver | null
  requestStoreProvider: RequestStoreProvider | null
  propertyInjectors: Map<string, PropertyInjector>
  /** The decorators module's: flush registrations queued before the container existed. */
  onReady: ((container: any) => void) | null
  /** The decorators module's: re-target and re-seed after a reset. */
  onReset: ((container: any) => void) | null
  /**
   * The decorators module's: seed a NEWLY CREATED container with the decorator
   * registrations, without adopting it as the global one. `onReset` does both;
   * an isolated container must only have the first half, or it would capture
   * every subsequent decorator registration in the process.
   */
  onCreate: ((container: any) => void) | null
}

/** One class waiting for a container to exist. */
export interface PendingRegistration {
  target: any
  scope: Scope
}

/**
 * What the decorators module keeps between calls. `containerRef` is a field
 * rather than a module `let` so a reset in one copy re-targets every copy's
 * decorators, instead of leaving the others registering into a container
 * nothing resolves through any more.
 */
export interface DecoratorState {
  pending: PendingRegistration[]
  /**
   * Keyed by class name to prevent memory leaks during HMR — a new class with
   * the same name replaces the old entry instead of accumulating references.
   */
  all: Map<string, PendingRegistration>
  containerRef: any
}

export interface SharedDiState {
  contract: number
  /** The process-wide container; `null` until the first one is built. */
  container: any
  hooks: DiHooks
  decorators: DecoratorState
}

function freshState(): SharedDiState {
  return {
    contract: CONTAINER_CONTRACT,
    container: null,
    hooks: {
      logger: defaultLogger,
      errorFactory: diError,
      envResolver: null,
      requestStoreProvider: null,
      propertyInjectors: new Map(),
      onReady: null,
      onReset: null,
      onCreate: null,
    },
    decorators: { pending: [], all: new Map(), containerRef: null },
  }
}

/** This copy's own state — used only when the slot belongs to another contract. */
let ownState: SharedDiState | undefined

/**
 * The DI state this copy works through: the shared one when the slot is free
 * or held by this contract, otherwise this copy's own. A slot another
 * contract holds is never overwritten.
 */
export function diState(): SharedDiState {
  const globals = globalThis as Record<symbol, unknown>
  const slot = globals[SHARED_STATE_KEY] as SharedDiState | undefined
  if (slot) {
    if (slot.contract === CONTAINER_CONTRACT) return slot
    ownState ??= freshState()
    return ownState
  }
  const created = ownState ?? freshState()
  ownState = created
  globals[SHARED_STATE_KEY] = created
  return created
}

/** The container's runtime hooks, shared with every copy on this contract. */
export function diHooks(): DiHooks {
  return diState().hooks
}

/** The decorator registry, pending queue and current container reference. */
export function decoratorState(): DecoratorState {
  return diState().decorators
}
