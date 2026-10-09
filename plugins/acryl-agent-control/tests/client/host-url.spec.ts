import { afterEach, describe, expect, it, vi } from 'vitest'
import { browserChannelUrl, CHANNEL_PATH } from '../../src/client/connection.ts'

afterEach(() => { vi.unstubAllGlobals() })

describe('browserChannelUrl: which host the page channel dials', () => {
  it('uses the page origin when the page is served by the host (the web app, no transport hook)', () => {
    vi.stubGlobal('window', { location: { href: 'http://127.0.0.1:3080/#a' } })
    expect(browserChannelUrl()).toBe(`ws://127.0.0.1:3080${CHANNEL_PATH}`)
    vi.stubGlobal('window', { location: { href: 'https://acryl.example/app' } })
    expect(browserChannelUrl()).toBe(`wss://acryl.example${CHANNEL_PATH}`)
  })

  it("uses the shell's stream base when the page comes from a custom origin (Desktop loads dsh-app://app/)", () => {
    vi.stubGlobal('window', { location: { href: 'dsh-app://app/' } })
    vi.stubGlobal('__DSH_TRANSPORT__', { ownsHost: true, streamBaseUrl: 'http://127.0.0.1:19387' })
    expect(browserChannelUrl()).toBe(`ws://127.0.0.1:19387${CHANNEL_PATH}`)
  })
})
