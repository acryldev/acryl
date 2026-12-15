import { describe, expect, it, vi } from 'vitest'
import { CloudSessions } from '../src/state.ts'

describe('CloudSessions state', () => {
  it('reports live ids from the sessions service, and no services means no live ids', () => {
    const none = new CloudSessions({ get: () => undefined } as never)
    expect(none.liveSessions()).toEqual([])
    const some = new CloudSessions({ get: (name: string) => name === 'sessions' ? { list: () => [{ id: 's1' }, { id: 's2' }] } : undefined } as never)
    expect(some.liveSessions()).toEqual(['s1', 's2'])
  })

  it('notifies subscribers and releases its session listeners on dispose', () => {
    const offs: Array<ReturnType<typeof vi.fn>> = []
    const on = vi.fn(() => {
      const off = vi.fn()
      offs.push(off)
      return off
    })
    const state = new CloudSessions({ on } as never)
    const seen = vi.fn()
    const stop = state.subscribe(seen)
    state.start()
    expect(on).toHaveBeenCalledTimes(4)
    ;(state as unknown as { emit(): void }).emit()
    expect(seen).toHaveBeenCalledTimes(1)
    stop()
    state.dispose()
    expect(offs.every(off => off.mock.calls.length === 1)).toBe(true)
    ;(state as unknown as { emit(): void }).emit()
    expect(seen).toHaveBeenCalledTimes(1)
  })
})
