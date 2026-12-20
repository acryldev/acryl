// @vitest-environment jsdom

/** The speaker note's browser side: arming while a named person is here, and posting the note at the send gesture. */

import { act } from 'react'
import { cleanup, fireEvent, render } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { SpeakerNote } from '../src/client/SpeakerNote.tsx'
import { armSpeaker, disarmSpeaker, noteSpeaker } from '../src/client/speaker.ts'
import { SPEAKER_ARM_REARM_MS } from '../src/contract.ts'

afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  document.body.innerHTML = ''
})

function namedStore(initial?: string) {
  let name = initial
  const listeners = new Set<() => void>()
  return {
    named: () => name !== undefined,
    subscribe: (listener: () => void) => {
      listeners.add(listener)
      return () => { listeners.delete(listener) }
    },
    set(next?: string): void {
      name = next
      for (const listener of [...listeners]) listener()
    },
  }
}

function mockFetch() {
  const mock = vi.fn(async (_input: string, _init?: RequestInit) => new Response(null, { status: 202 }))
  vi.stubGlobal('fetch', mock)
  return mock
}

const callsTo = (mock: ReturnType<typeof mockFetch>, path: string) =>
  mock.mock.calls.filter(([url]) => url === path || url.startsWith(`${path}?`))

describe('the speaker note requests', () => {
  it('arms and disarms a chat and posts its note with keepalive', async () => {
    const calls: { url: string; method: string; body: unknown; keepalive: unknown }[] = []
    const fetcher = async (url: string, init?: RequestInit): Promise<Response> => {
      calls.push({
        url,
        method: init?.method ?? 'GET',
        body: typeof init?.body === 'string' ? JSON.parse(init.body) : undefined,
        keepalive: init?.keepalive,
      })
      return new Response(null, { status: 202 })
    }
    expect(await armSpeaker(fetcher, 'chat-1')).toBe(true)
    expect(await armSpeaker(fetcher, 'chat-1', 'page-a')).toBe(true)
    expect(await noteSpeaker(fetcher, 'chat-1')).toBe(true)
    expect(await disarmSpeaker(fetcher, 'chat-1')).toBe(true)
    expect(await disarmSpeaker(fetcher, 'chat-1', 'page-a')).toBe(true)
    expect(calls).toEqual([
      { url: '/api/acryl-blends-frame/speaker/arm', method: 'POST', body: { session: 'chat-1' }, keepalive: true },
      { url: '/api/acryl-blends-frame/speaker/arm', method: 'POST', body: { session: 'chat-1', tab: 'page-a' }, keepalive: true },
      { url: '/api/acryl-blends-frame/speaker', method: 'POST', body: { session: 'chat-1' }, keepalive: true },
      { url: '/api/acryl-blends-frame/speaker/arm?session=chat-1', method: 'DELETE', body: undefined, keepalive: true },
      { url: '/api/acryl-blends-frame/speaker/arm?session=chat-1&tab=page-a', method: 'DELETE', body: undefined, keepalive: true },
    ])
  })

  it('reports false when the Host refuses or the request fails', async () => {
    const refused = async () => new Response(null, { status: 400 })
    const offline = async (): Promise<Response> => { throw new Error('offline') }
    for (const call of [armSpeaker, disarmSpeaker, noteSpeaker]) {
      expect(await call(refused, 'chat-1')).toBe(false)
      expect(await call(offline, 'chat-1')).toBe(false)
    }
  })
})

describe('SpeakerNote', () => {
  it('arms only while a named person is on the page, and disarms when they leave or the page unmounts', async () => {
    const fetchMock = mockFetch()
    const store = namedStore()
    const view = render(<SpeakerNote sessionId="chat-1" named={store.named} subscribe={store.subscribe} draft={() => 'hello'} />)
    await act(async () => {})
    expect(callsTo(fetchMock, '/api/acryl-blends-frame/speaker/arm')).toHaveLength(0)

    act(() => { store.set('Dana') })
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledWith('/api/acryl-blends-frame/speaker/arm', expect.objectContaining({
      method: 'POST',
      body: JSON.stringify({ session: 'chat-1' }),
    })))

    act(() => { store.set(undefined) })
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledWith('/api/acryl-blends-frame/speaker/arm?session=chat-1', expect.objectContaining({ method: 'DELETE' })))

    act(() => { store.set('Dana') })
    await vi.waitFor(() => expect(callsTo(fetchMock, '/api/acryl-blends-frame/speaker/arm').length).toBeGreaterThanOrEqual(3))
    view.unmount()
    await vi.waitFor(() => expect(callsTo(fetchMock, '/api/acryl-blends-frame/speaker/arm').filter(([, init]) => init?.method === 'DELETE').length).toBe(2))
  })

  it('re-arms before the arm expires while the named person stays, with its tab', async () => {
    vi.useFakeTimers()
    const fetchMock = mockFetch()
    const store = namedStore('Dana')
    render(<SpeakerNote sessionId="chat-1" tab="page-a" named={store.named} subscribe={store.subscribe} draft={() => 'hello'} />)
    await act(async () => { await Promise.resolve() })
    const arms = () => callsTo(fetchMock, '/api/acryl-blends-frame/speaker/arm')
    const posts = () => arms().filter(([, init]) => init?.method === 'POST')
    expect(posts()).toHaveLength(1)
    expect(posts()[0]?.[1]).toMatchObject({ body: JSON.stringify({ session: 'chat-1', tab: 'page-a' }) })
    await act(async () => { vi.advanceTimersByTime(SPEAKER_ARM_REARM_MS); await Promise.resolve() })
    expect(posts()).toHaveLength(2)
    await act(async () => { vi.advanceTimersByTime(SPEAKER_ARM_REARM_MS); await Promise.resolve() })
    expect(posts()).toHaveLength(3)
    expect(arms().filter(([, init]) => init?.method === 'DELETE')).toHaveLength(0)
  })

  it('posts the note on Enter and the primary button, and leaves other gestures and slash commands alone', async () => {
    const fetchMock = mockFetch()
    const store = namedStore('Dana')
    let draft = 'Who is asking?'
    render(<SpeakerNote sessionId="chat-1" named={store.named} subscribe={store.subscribe} draft={() => draft} />)
    await vi.waitFor(() => expect(callsTo(fetchMock, '/api/acryl-blends-frame/speaker/arm')).toHaveLength(1))

    document.body.insertAdjacentHTML('beforeend', `
      <div data-composer-card>
        <div contenteditable="true">Who is asking?</div>
        <div data-trigger-menu></div>
        <button type="button">Send</button>
      </div>`)
    const editable = document.querySelector('[contenteditable]') as HTMLElement
    const card = document.querySelector('[data-composer-card]') as HTMLElement
    const button = card.querySelector('button') as HTMLButtonElement
    const notes = () => callsTo(fetchMock, '/api/acryl-blends-frame/speaker')

    fireEvent.keyDown(editable, { key: 'Enter' })
    expect(notes()).toHaveLength(0)
    card.querySelector('[data-trigger-menu]')?.remove()

    fireEvent.keyDown(editable, { key: 'Enter', shiftKey: true })
    expect(notes()).toHaveLength(0)

    fireEvent.keyDown(editable, { key: 'Enter' })
    await vi.waitFor(() => expect(notes()).toHaveLength(1))
    expect(notes()[0]?.[1]).toMatchObject({ method: 'POST', body: JSON.stringify({ session: 'chat-1' }) })

    fireEvent.click(button)
    await vi.waitFor(() => expect(notes()).toHaveLength(2))

    draft = '/help'
    fireEvent.keyDown(editable, { key: 'Enter' })
    expect(notes()).toHaveLength(2)

    draft = 'Hello'
    act(() => { store.set(undefined) })
    fireEvent.click(button)
    expect(notes()).toHaveLength(2)
  })
})
