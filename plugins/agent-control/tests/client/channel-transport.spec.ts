// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest'
import { apply } from '../../src/client/index.ts'

afterEach(() => { vi.unstubAllGlobals() })

it('opens the page channel as an event stream and never as a WebSocket', () => {
  const streams: string[] = []
  const sockets: string[] = []
  class FakeSource { constructor(url: string) { streams.push(url) } addEventListener(): void {} close(): void {} }
  class FakeSocket { constructor(url: string) { sockets.push(url) } addEventListener(): void {} close(): void {} send(): void {} }
  vi.stubGlobal('EventSource', FakeSource)
  vi.stubGlobal('WebSocket', FakeSocket)
  const disposers: Array<() => void> = []
  apply({
    effect: (start: () => () => void) => { disposers.push(start()) },
    locale: { register: () => () => {}, bind: () => (key: string) => key },
    slots: { inject: () => {}, register: () => () => {} },
    inject: () => {},
  } as never)
  for (const dispose of disposers.reverse()) dispose()
  expect(sockets).toEqual([])
  expect(streams).toHaveLength(1)
  expect(streams[0]).toMatch(/^\/api\/acryl-agent-control\/channel\?/u)
})
