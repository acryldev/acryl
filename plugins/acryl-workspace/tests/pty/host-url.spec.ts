import { afterEach, describe, expect, it, vi } from 'vitest'
import { browserStreamUrl } from '../../src/client/terminal/pty-stream.ts'

afterEach(() => { vi.unstubAllGlobals() })

describe('browserStreamUrl: which host the terminal stream dials', () => {
  it('uses the page origin when the page is served by the host (the web app, no transport hook)', () => {
    vi.stubGlobal('window', { location: { href: 'http://127.0.0.1:3080/' } })
    expect(browserStreamUrl('t 1', 7)).toBe('ws://127.0.0.1:3080/api/acryl-workspace/pty/stream?id=t%201&since=7')
  })

  it("uses the shell's stream base when the page comes from a custom origin (Desktop loads dsh-app://app/)", () => {
    vi.stubGlobal('window', { location: { href: 'dsh-app://app/' } })
    vi.stubGlobal('__DSH_TRANSPORT__', { ownsHost: true, streamBaseUrl: 'http://127.0.0.1:19387' })
    expect(browserStreamUrl('t1', 0)).toBe('ws://127.0.0.1:19387/api/acryl-workspace/pty/stream?id=t1&since=0')
  })
})
