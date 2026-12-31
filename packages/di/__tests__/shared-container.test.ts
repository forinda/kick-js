import { afterEach, describe, expect, it, vi } from 'vitest'

import { Container } from '../src/container'

// forinda/kick-js#1230 — two installed copies of this package each have
// their own module scope. The process-wide container lives on `globalThis`
// so both copies resolve against one, because an adopter cannot dedupe the
// copies: `@forinda/kickjs` carries this package, so two kickjs versions
// anywhere in a tree mean two di copies.

const SLOT = Symbol.for('@forinda/kickjs-di:global-container')
const globals = globalThis as Record<symbol, unknown>

afterEach(() => {
  Container.reset()
})

describe('the global container lives on globalThis', () => {
  it('publishes the container under the shared slot', () => {
    const container = Container.getInstance()
    const slot = globals[SLOT] as { contract: number; container: Container }
    expect(slot.container).toBe(container)
    expect(typeof slot.contract).toBe('number')
  })

  it('adopts a container another copy published', () => {
    // What a sibling copy on the same contract would have left behind.
    const sibling = Container.create()
    const previous = globals[SLOT]
    const contract = (previous as { contract: number }).contract
    globals[SLOT] = { contract, container: sibling }
    try {
      expect(Container.getInstance()).toBe(sibling)
    } finally {
      globals[SLOT] = previous
    }
  })

  it('a token registered through one copy resolves through the other', () => {
    class Reporter {
      report(): string {
        return 'ok'
      }
    }
    // Copy A registers.
    Container.getInstance().register(Reporter, Reporter)
    // Copy B reads the slot it did not write.
    const slot = globals[SLOT] as { container: Container }
    expect(slot.container.resolve(Reporter).report()).toBe('ok')
  })

  it('keeps its own container when the slot is held by another contract', () => {
    const previous = globals[SLOT]
    const foreign = Container.create()
    globals[SLOT] = { contract: 999_999, container: foreign }
    try {
      const container = Container.getInstance()
      expect(container).not.toBe(foreign)
      // The foreign slot is left alone — an older copy must never be handed
      // a container whose shape it predates.
      expect((globals[SLOT] as { contract: number }).contract).toBe(999_999)
    } finally {
      globals[SLOT] = previous
    }
  })

  it("reset() replaces the shared container, not just this copy's view", () => {
    const before = Container.getInstance()
    Container.reset()
    const after = Container.getInstance()
    expect(after).not.toBe(before)
    expect((globals[SLOT] as { container: Container }).container).toBe(after)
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
    // A copy that predates the shared container stored a bare URL string.
    globals[KEY] = 'file:///elsewhere/node_modules/@forinda/kickjs-di/dist/index.mjs'
    await import('../src/instance-guard')
    expect(warn).toHaveBeenCalledTimes(1)
    const message = warn.mock.calls[0]?.[0] as string
    expect(message).toContain('cannot share a container')
    expect(message).toContain('pnpm why @forinda/kickjs')
    expect(message).not.toContain("don't add it separately")
  })

  it('does not warn when the second copy shares the container', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const debug = vi.spyOn(console, 'debug').mockImplementation(() => {})
    const { CONTAINER_CONTRACT } = await import('../src/container')
    globals[KEY] = {
      url: 'file:///elsewhere/node_modules/@forinda/kickjs-di/dist/index.mjs',
      contract: CONTAINER_CONTRACT,
    }
    await import('../src/instance-guard')
    expect(warn).not.toHaveBeenCalled()
    expect(debug).toHaveBeenCalledWith(expect.stringContaining('share one container'))
  })
})
