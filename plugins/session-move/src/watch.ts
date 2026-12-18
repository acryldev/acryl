/**
 * Watching a run that continues in a box, and resuming it there (webboxesai spec 030, "Resume and watch"). The watch is server-sent events: `entry`
 * events with the entry id as `id:`, and `presence` events. A dropped stream is opened again from the last entry seen (`Last-Event-ID`); a refusal
 * (401 a token that is not live, 403, 409 the box does not hold the thread) ends the watch with the box's words and is not retried.
 */

import { boxSaid, THREAD, type SendTarget } from './send.ts'

export interface BoxEvent {
  readonly event: string
  readonly id?: string
  readonly data: unknown
}

export interface WatchOptions {
  /** The last entry id already shown here; the box sends what follows it. */
  readonly after?: string
  readonly onEvent: (event: BoxEvent) => void
  /** Aborting ends the watch. */
  readonly signal: AbortSignal
  /** Open the stream again when it ends (default true). */
  readonly reconnect?: boolean
  /** Wait before opening it again, in milliseconds (default 2000). */
  readonly retryMs?: number
}

export type WatchEnded =
  | { readonly reason: 'aborted' | 'ended'; readonly lastEventId?: string }
  | { readonly reason: 'refused'; readonly status: number; readonly message: string }

const url = (target: SendTarget, action: string): string =>
  `${target.base.replace(/\/+$/, '')}/api/webboxes/${encodeURIComponent(target.boxId)}/sessions/${encodeURIComponent(target.thread)}/${action}`

/** One block of an event stream (the lines up to a blank line), as an event; undefined for a comment-only block. */
function parseBlock(block: string): BoxEvent | undefined {
  let event = 'message'
  let id: string | undefined
  const data: string[] = []
  for (const line of block.split('\n')) {
    if (line === '' || line.startsWith(':')) continue
    const colon = line.indexOf(':')
    const field = colon < 0 ? line : line.slice(0, colon)
    const value = colon < 0 ? '' : line.slice(colon + 1).replace(/^ /, '')
    if (field === 'event') event = value
    else if (field === 'id') id = value
    else if (field === 'data') data.push(value)
  }
  if (data.length === 0) return undefined
  const text = data.join('\n')
  let parsed: unknown = text
  try {
    parsed = JSON.parse(text)
  } catch {
    // Plain text data stays text.
  }
  return { event, ...(id === undefined ? {} : { id }), data: parsed }
}

const pause = (ms: number, signal: AbortSignal): Promise<void> =>
  new Promise((resolve) => {
    const timer = setTimeout(resolve, ms)
    signal.addEventListener('abort', () => (clearTimeout(timer), resolve()), { once: true })
  })

export async function watchBox(target: SendTarget, options: WatchOptions): Promise<WatchEnded> {
  if (!THREAD.test(target.thread)) return { reason: 'refused', status: 400, message: 'A thread name is letters, digits, - and _, at most 80.' }
  let lastEventId = options.after
  const result = (reason: 'aborted' | 'ended'): WatchEnded => ({ reason, ...(lastEventId === undefined ? {} : { lastEventId }) })
  for (;;) {
    if (options.signal.aborted) return result('aborted')
    let response: Response
    try {
      response = await target.fetch(url(target, 'watch'), {
        method: 'GET',
        headers: { ...target.headers, accept: 'text/event-stream', ...(lastEventId === undefined ? {} : { 'last-event-id': lastEventId }) },
        signal: options.signal,
      })
    } catch (error) {
      if (options.signal.aborted) return result('aborted')
      if (options.reconnect === false) throw error
      await pause(options.retryMs ?? 2000, options.signal)
      continue
    }
    if (!response.ok) return { reason: 'refused', status: response.status, message: await boxSaid(response) }
    if (response.body !== null) {
      const decoder = new TextDecoder()
      let buffer = ''
      try {
        for await (const chunk of response.body) {
          buffer += decoder.decode(chunk, { stream: true }).replace(/\r\n?/g, '\n')
          let end = buffer.indexOf('\n\n')
          while (end >= 0) {
            const event = parseBlock(buffer.slice(0, end))
            buffer = buffer.slice(end + 2)
            if (event !== undefined) {
              if (event.id !== undefined) lastEventId = event.id
              options.onEvent(event)
            }
            end = buffer.indexOf('\n\n')
          }
        }
      } catch (error) {
        if (options.signal.aborted) return result('aborted')
        if (options.reconnect === false) throw error
      }
    }
    if (options.signal.aborted) return result('aborted')
    if (options.reconnect === false) return result('ended')
    await pause(options.retryMs ?? 2000, options.signal)
  }
}

export type Resumed = { readonly ok: true; readonly status: unknown } | { readonly ok: false; readonly status: number; readonly message: string }

export type Messaged =
  | { readonly ok: true; readonly status: string; readonly reason?: string }
  /** `uncertain`: the answer was lost or a server failed, so the box may have the message; sending the same id again cannot run it twice. */
  | { readonly ok: false; readonly uncertain: boolean; readonly status?: number; readonly message: string }

/** A message into the moved session: the turn it starts runs in the box. The same `messageId` again is the same turn. */
export async function messageInBox(target: SendTarget, input: { readonly messageId: string; readonly content: string }): Promise<Messaged> {
  let response: Response
  try {
    response = await target.fetch(url(target, 'message'), {
      method: 'POST',
      headers: { ...target.headers, 'content-type': 'application/json' },
      body: JSON.stringify(input),
    })
  } catch (error) {
    return { ok: false, uncertain: true, message: error instanceof Error ? error.message : String(error) }
  }
  if (!response.ok) return { ok: false, uncertain: response.status >= 500, status: response.status, message: await boxSaid(response) }
  const answer = (await response.json().catch(() => ({}))) as { status?: unknown; reason?: unknown }
  return { ok: true, status: typeof answer.status === 'string' ? answer.status : 'queued', ...(typeof answer.reason === 'string' ? { reason: answer.reason } : {}) }
}

/** Open the session in the box if it is not open (opening is what resumes it); only while the box holds the lease. */
export async function resumeInBox(target: SendTarget): Promise<Resumed> {
  const response = await target.fetch(url(target, 'resume'), { method: 'POST', headers: { ...target.headers } })
  if (!response.ok) return { ok: false, status: response.status, message: await boxSaid(response) }
  return { ok: true, status: await response.json() }
}
