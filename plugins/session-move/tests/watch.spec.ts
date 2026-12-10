import { describe, expect, test } from 'vitest'
import type { SendTarget } from '../src/send.ts'
import { resumeInBox, watchBox } from '../src/watch.ts'

const base = { base: 'https://webboxes.test', boxId: 'b0000000-0000-4000-8000-000000000001', thread: 'moved-1', headers: { authorization: 'Bearer t' } }

/** A stream that sends `chunks` (split anywhere, as a network does) and stays open until aborted or `close` is set. */
function sse(chunks: string[], close = true): Response {
  const encoder = new TextEncoder()
  return new Response(new ReadableStream({
    start(controller) {
      for (const chunk of chunks) controller.enqueue(encoder.encode(chunk))
      if (close) controller.close()
    },
  }), { headers: { 'content-type': 'text/event-stream' } })
}

describe('watching a run in the box', () => {
  test('entry and presence events arrive in order, with their ids; events split across chunks are put together', async () => {
    const seen: Array<{ url: string; lastEventId: string | null; auth: string | null }> = []
    const target: SendTarget = { ...base, fetch: async (url, init) => {
      const headers = new Headers(init?.headers)
      seen.push({ url, lastEventId: headers.get('last-event-id'), auth: headers.get('authorization') })
      return sse(['id: 7\nevent: entry\ndata: {"kind":"pi.us', 'er"}\n\n', ': keep-alive\n\nevent: presence\ndata: {"viewers":1}\n\n', 'id: 8\nevent: entry\ndata: {"kind":"pi.assistant"}\n\n'])
    } }
    const events: Array<{ event: string; id?: string; data: unknown }> = []
    const result = await watchBox(target, { after: '6', onEvent: (event) => void events.push(event), signal: new AbortController().signal, reconnect: false })
    expect(seen).toEqual([{ url: 'https://webboxes.test/api/webboxes/b0000000-0000-4000-8000-000000000001/sessions/moved-1/watch', lastEventId: '6', auth: 'Bearer t' }])
    expect(events).toEqual([
      { event: 'entry', id: '7', data: { kind: 'pi.user' } },
      { event: 'presence', data: { viewers: 1 } },
      { event: 'entry', id: '8', data: { kind: 'pi.assistant' } },
    ])
    expect(result).toEqual({ lastEventId: '8', reason: 'ended' })
  })

  test('after the stream drops, it reconnects from the last entry it saw', async () => {
    const lastIds: Array<string | null> = []
    let calls = 0
    const controller = new AbortController()
    const target: SendTarget = { ...base, fetch: async (_url, init) => {
      lastIds.push(new Headers(init?.headers).get('last-event-id'))
      calls += 1
      if (calls === 1) return sse(['id: 3\nevent: entry\ndata: {}\n\n'])
      controller.abort()
      return sse([])
    } }
    await watchBox(target, { onEvent: () => {}, signal: controller.signal, retryMs: 1 })
    expect(lastIds).toEqual([null, '3'])
  })

  test('a refused token (401) or no lease (409) ends the watch with the box\'s words, and does not retry', async () => {
    let calls = 0
    const target: SendTarget = { ...base, fetch: async () => {
      calls += 1
      return Response.json({ error: 401, message: 'The token is not live.' }, { status: 401 })
    } }
    expect(await watchBox(target, { onEvent: () => {}, signal: new AbortController().signal, retryMs: 1 })).toEqual({ reason: 'refused', status: 401, message: 'The token is not live.' })
    expect(calls).toBe(1)
  })
})

describe('resuming the run in the box', () => {
  test('POST resume with the access header; the engine status comes back', async () => {
    const seen: string[] = []
    const target: SendTarget = { ...base, fetch: async (url, init) => {
      seen.push(`${init?.method} ${url} ${new Headers(init?.headers).get('authorization')}`)
      return Response.json({ running: true })
    } }
    expect(await resumeInBox(target)).toEqual({ ok: true, status: { running: true } })
    expect(seen).toEqual(['POST https://webboxes.test/api/webboxes/b0000000-0000-4000-8000-000000000001/sessions/moved-1/resume Bearer t'])
  })
})
