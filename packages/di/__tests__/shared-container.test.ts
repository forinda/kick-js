import { afterEach, describe, expect, it, vi } from 'vitest'

import { Container } from '../src/container'
// Importing this installs the decorator lifecycle hooks on the container, as
// the package entry does. Without it `onReady` / `onReset` are null and no
// registry is replayed — which is not a state an adopter can be in.
import { registerInjectable } from '../src/decorators'
import { Scope } from '../src/interfaces'
import { CONTAINER_CONTRACT, diState } from '../src/shared-state'

// forinda/kick-js#1230 — two installed copies of this package each have their
// own module scope. Everything the DI layer treats as process-wide lives on
// `globalThis` instead, because an adopter cannot dedupe the copies:
// `@forinda/kickjs` carries this package, so two kickjs versions anywhere in
// a tree mean two di copies.

const SLOT = Symbol.for('@forinda/kickjs-di:global-state')
const globals = globalThis as Record<symbol, unknown>

interface Slot {
  contract: number
  container: Container | null
  hooks: Record<string, unknown>
  decorators: { pending: unknown[]; all: Map<string, unknown>; containerRef: unknown }
}

const slot = (): Slot => globals[SLOT] as Slot

afterEach(() => {
  Container.reset()
})

describe('the process-wide DI state lives on globalThis', () => {
  it('publishes the container under the shared slot', () => {
    const container = Container.getInstance()
    expect(slot().container).toBe(container)
    expect(slot().contract).toBe(CONTAINER_CONTRACT)
  })

  it('adopts a container another copy published', () => {
    const sibling = Container.create()
    const previous = slot().container
    slot().container = sibling
    try {
      expect(Container.getInstance()).toBe(sibling)
    } finally {
      slot().container = previous
    }
  })

  it('a token registered through one copy resolves through the other', () => {
    class Reporter {
      report(): string {
        return 'ok'
      }
    }
    Container.getInstance().register(Reporter, Reporter)
    // The copy that did not write the slot reads the same container.
    expect((slot().container as Container).resolve(Reporter).report()).toBe('ok')
  })

  it("reset() replaces the shared container, not just this copy's view", () => {
    const before = Container.getInstance()
    Container.reset()
    const after = Container.getInstance()
    expect(after).not.toBe(before)
    expect(slot().container).toBe(after)
  })

  it('keeps its own state when the slot is held by another contract', () => {
    const previous = globals[SLOT]
    const foreign = {
      contract: 999_999,
      container: Container.create(),
      hooks: {},
      decorators: { pending: [], all: new Map(), containerRef: null },
    }
    globals[SLOT] = foreign
    try {
      const container = Container.getInstance()
      expect(container).not.toBe(foreign.container)
      // The foreign slot is left alone — an older copy must never be handed
      // state whose shape it predates.
      expect((globals[SLOT] as { contract: number }).contract).toBe(999_999)
    } finally {
      globals[SLOT] = previous
    }
  })
})

describe('the container runtime hooks are shared too', () => {
  // A shared container carries the publishing copy's methods, so it reads
  // that copy's hooks. With the hooks in module scope, a second copy's
  // `setRequestStoreProvider` wrote where the adopted container never looked,
  // and REQUEST-scoped resolution threw KICK002 on a configured app.
  it('setRequestStoreProvider writes to the shared slot', () => {
    const provider = () => ({ instances: new Map(), values: new Map() })
    Container.setRequestStoreProvider(provider)
    try {
      expect(slot().hooks.requestStoreProvider).toBe(provider)
      expect(Container.requestStoreProvider).toBe(provider)
    } finally {
      Container.setRequestStoreProvider(null)
    }
  })

  it('honours a provider another copy installed', () => {
    class PerRequest {}
    const store = { instances: new Map(), values: new Map() }
    const container = Container.getInstance()
    container.register(PerRequest, PerRequest, Scope.REQUEST)
    // What a sibling copy's `setRequestStoreProvider` leaves behind.
    slot().hooks.requestStoreProvider = () => store
    try {
      expect(container.resolve(PerRequest)).toBeInstanceOf(PerRequest)
      // Built into the shared provider's store, not a fresh one.
      expect(store.instances.size).toBe(1)
    } finally {
      slot().hooks.requestStoreProvider = null
    }
  })

  it('setEnvResolver and definePropertyInjector write to the shared slot', () => {
    const resolver = () => 'value'
    const prepare = () => () => 'injected'
    Container.setEnvResolver(resolver)
    Container.definePropertyInjector('test:injector', prepare)
    const injectors = slot().hooks.propertyInjectors as Map<string, unknown>
    try {
      expect(slot().hooks.envResolver).toBe(resolver)
      expect(injectors.get('test:injector')).toBe(prepare)
    } finally {
      Container.setEnvResolver(null)
      injectors.delete('test:injector')
    }
  })
})

describe('the decorator registry is shared too', () => {
  // With the registry in module scope, a `reset()` in one copy replaced the
  // shared container but replayed only that copy's registrations.
  it('replays a registration another copy made when this copy resets', () => {
    class FromSibling {}
    // What a sibling copy's `registerInjectable` leaves behind: the shared
    // registry is the only place it writes.
    registerInjectable(FromSibling, Scope.SINGLETON)
    expect(diState().decorators.all.has('FromSibling')).toBe(true)
    try {
      Container.reset()
      expect(Container.getInstance().has(FromSibling)).toBe(true)
    } finally {
      diState().decorators.all.delete('FromSibling')
    }
  })

  it('queues into the shared pending list before any container exists', () => {
    class Queued {}
    const state = diState().decorators
    const previousRef = state.containerRef
    // Before the first container, a decorator has nowhere to register. The
    // queue it waits in has to be the shared one, or a class decorated
    // against one copy is flushed into nothing when the other copy builds
    // the container and consumes the queue.
    state.containerRef = null
    try {
      registerInjectable(Queued, Scope.SINGLETON)
      expect(state.pending.map((entry) => entry.target)).toContain(Queued)
    } finally {
      state.containerRef = previousRef
      state.pending.length = 0
      state.all.delete('Queued')
    }
  })

  it('registers into the shared container reference once one exists', () => {
    class Late {}
    const container = Container.getInstance()
    expect(diState().decorators.containerRef).toBe(container)
    try {
      registerInjectable(Late, Scope.SINGLETON)
      // Straight into the container every copy resolves through.
      expect(container.has(Late)).toBe(true)
    } finally {
      diState().decorators.all.delete('Late')
    }
  })

  it("re-targets every copy's decorators on reset", () => {
    const before = Container.getInstance()
    Container.reset()
    // `containerRef` is a field on the shared state, so a sibling copy's
    // later decorations register into the container that reset produced.
    expect(diState().decorators.containerRef).not.toBe(before)
    expect(diState().decorators.containerRef).toBe(Container.getInstance())
  })
})

describe('instance-guard messages', () => {
  const KEY = Symbol.for('@forinda/kickjs-di:loaded-from')

  afterEach(() => {
    delete globals[KEY]
    vi.resetModules()
    vi.restoreAllMocks()
  })

  it('warns and points at the kickjs versions when a copy cannot share', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    // A copy that predates the shared state stored a bare URL string.
    globals[KEY] = 'file:///elsewhere/node_modules/@forinda/kickjs-di/dist/index.mjs'
    await import('../src/instance-guard')
    expect(warn).toHaveBeenCalledTimes(1)
    const message = warn.mock.calls[0]?.[0] as string
    expect(message).toContain('cannot share')
    expect(message).toContain('pnpm why @forinda/kickjs')
    expect(message).not.toContain("don't add it separately")
  })

  it('does not warn when the second copy shares the state', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const debug = vi.spyOn(console, 'debug').mockImplementation(() => {})
    globals[KEY] = {
      url: 'file:///elsewhere/node_modules/@forinda/kickjs-di/dist/index.mjs',
      contract: CONTAINER_CONTRACT,
    }
    await import('../src/instance-guard')
    expect(warn).not.toHaveBeenCalled()
    expect(debug).toHaveBeenCalledWith(expect.stringContaining('share one container'))
  })
})
