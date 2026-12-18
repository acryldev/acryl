/**
 * Reading an attached agent's shared session from the bar (WebBoxes spec 039 step 6, attach level 2): the Host's `GET presence/session` gives the
 * events after the last one read; the panel asks again every few seconds while it is open. Read-only, in memory, gone when the panel closes.
 */

import { FRAME_PRESENCE_SESSION_PATH, type SessionEvent } from '../contract.ts'

type FetchLike = (input: string, init?: RequestInit) => Promise<Response>

export type SessionPanelState =
  | { readonly kind: 'loading' }
  | { readonly kind: 'open'; readonly events: readonly SessionEvent[]; readonly status: string }
  | { readonly kind: 'refused' }
  | { readonly kind: 'gone' }
  | { readonly kind: 'failed'; readonly message: string }

export const SESSION_POLL_MS = 3000
/** What the panel keeps: the newest events, as the Host holds at most 200. */
const KEEP_EVENTS = 200

const KINDS = new Set(['user', 'assistant', 'tool', 'result', 'note'])

function eventsOf(value: unknown): { last: number; readTo: number; status: string; events: SessionEvent[] } {
  const body = value as { last?: unknown; status?: unknown; events?: unknown } | null
  if (body === null || typeof body !== 'object' || typeof body.last !== 'number' || !Array.isArray(body.events)) throw new Error('the session answer is not one')
  const events = (body.events as unknown[]).filter((e): e is SessionEvent => {
    const event = e as Partial<SessionEvent> | null
    return event !== null && typeof event === 'object' && typeof event.n === 'number' && typeof event.text === 'string' && KINDS.has(String(event.kind))
  })
  const rawLast = (body.events as unknown[]).at(-1) as { n?: unknown } | undefined
  // How far this answer reaches, from the Host's own list, so a dropped malformed event never stalls the reading.
  const readTo = typeof rawLast?.n === 'number' ? rawLast.n : body.last
  return { last: body.last, readTo, status: typeof body.status === 'string' ? body.status : 'attached', events }
}

export class SessionReader {
  private state: SessionPanelState = { kind: 'loading' }
  private readonly listeners = new Set<() => void>()

  constructor(
    private readonly owner: string,
    private readonly tab: string,
    private readonly fetchImpl: FetchLike = (input, init) => fetch(input, init),
    private readonly delay: (ms: number, signal: AbortSignal) => Promise<void> = (ms, signal) => new Promise((resolve) => {
      const timer = setTimeout(resolve, ms)
      signal.addEventListener('abort', () => { clearTimeout(timer); resolve() }, { once: true })
    }),
  ) {}

  getSnapshot(): SessionPanelState {
    return this.state
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener)
    return () => { this.listeners.delete(listener) }
  }

  /** Read until `signal` aborts (the panel closed), or until the Host says no (403) or the session is gone (404). */
  async run(signal: AbortSignal): Promise<void> {
    let after = 0
    let events: SessionEvent[] = []
    while (!signal.aborted) {
      try {
        const query = `owner=${encodeURIComponent(this.owner)}&tab=${encodeURIComponent(this.tab)}&after=${String(after)}`
        const response = await this.fetchImpl(`${FRAME_PRESENCE_SESSION_PATH}?${query}`, { credentials: 'same-origin', cache: 'no-store', signal })
        if (response.status === 403) return this.set({ kind: 'refused' })
        if (response.status === 404) return this.set({ kind: 'gone' })
        if (!response.ok) throw new Error(`The box answered ${String(response.status)}.`)
        const view = eventsOf(await response.json())
        // A last below what was read means the agent started over (a new attach on the same tab): read it again from the start.
        if (view.last < after) {
          after = 0
          events = []
          continue
        }
        events = [...events, ...view.events].slice(-KEEP_EVENTS)
        after = view.readTo
        this.set({ kind: 'open', events, status: view.status })
        // One read gives at most a page: fetch the rest at once.
        if (view.readTo < view.last) continue
      } catch (cause) {
        if (signal.aborted) return
        if (this.state.kind !== 'open') this.set({ kind: 'failed', message: cause instanceof Error && cause.message !== '' ? cause.message : 'The session could not be read.' })
      }
      await this.delay(SESSION_POLL_MS, signal)
    }
  }

  private set(next: SessionPanelState): void {
    this.state = next
    for (const listener of [...this.listeners]) listener()
  }
}

/** The label a reader sees over each event. */
export function eventLabel(event: SessionEvent): string {
  switch (event.kind) {
    case 'user': return 'Asked'
    case 'assistant': return 'Agent'
    case 'tool': return 'Ran'
    case 'result': return event.tool === undefined ? 'Output' : `Output · ${event.tool}`
    case 'note': return 'Note'
  }
}
