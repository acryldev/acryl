/**
 * Who has this app's frame open (WebBoxes spec 039, the Host's `../presence.ts`): the page asks the Host in a long poll, with its own page id, so asking is
 * being here; the bar shows the people and, for a person at the watch level, that they are watching. Leaving the page says so, so the others see it at once.
 */

import { FRAME_PRESENCE_PATH, parsePresenceView, type PresentPerson } from '../contract.ts'

type FetchLike = (input: string, init?: RequestInit) => Promise<Response>

export interface PresenceSnapshot {
  readonly people: readonly PresentPerson[]
  readonly me: PresentPerson | null
}

const RETRY_MS = 3000
const EMPTY: PresenceSnapshot = Object.freeze({ people: [], me: null })

/** A page id the Host accepts (8 to 64 letters, digits, `-` or `_`). */
export function newTabId(random: () => string = () => crypto.randomUUID()): string {
  return random().replace(/[^A-Za-z0-9_-]/gu, '').slice(0, 64)
}

export class PresenceStore {
  private snapshot: PresenceSnapshot = EMPTY
  private readonly listeners = new Set<() => void>()
  readonly tab: string

  constructor(
    private readonly fetchImpl: FetchLike = (input, init) => fetch(input, init),
    tab: string = newTabId(),
    private readonly delay: (ms: number, signal: AbortSignal) => Promise<void> = (ms, signal) => new Promise((resolve) => {
      const timer = setTimeout(resolve, ms)
      signal.addEventListener('abort', () => { clearTimeout(timer); resolve() }, { once: true })
    }),
  ) {
    this.tab = tab
  }

  getSnapshot(): PresenceSnapshot {
    return this.snapshot
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener)
    return () => { this.listeners.delete(listener) }
  }

  /** Be here until `signal` aborts. */
  async run(signal: AbortSignal): Promise<void> {
    let seq: number | undefined
    const base = `${FRAME_PRESENCE_PATH}?tab=${encodeURIComponent(this.tab)}`
    while (!signal.aborted) {
      try {
        const response = await this.fetchImpl(seq === undefined ? base : `${base}&after=${String(seq)}`, { method: 'POST', credentials: 'same-origin', cache: 'no-store', signal })
        // A Host without presence (an older frame): nothing to show.
        if (response.status === 404) return
        if (!response.ok) throw new Error(`HTTP ${String(response.status)}`)
        const view = parsePresenceView(await response.json())
        seq = view.seq
        this.set({ people: view.people, me: view.me ?? null })
      } catch {
        if (signal.aborted) return
        seq = undefined
        await this.delay(RETRY_MS, signal)
      }
    }
  }

  /** The page is going: tell the Host now rather than after the away time. */
  leave(): void {
    void this.fetchImpl(`${FRAME_PRESENCE_PATH}?tab=${encodeURIComponent(this.tab)}&leave=1`, { method: 'POST', credentials: 'same-origin', cache: 'no-store', keepalive: true }).catch(() => {})
  }

  private set(next: PresenceSnapshot): void {
    this.snapshot = Object.freeze(next)
    for (const listener of [...this.listeners]) listener()
  }
}

/** Two letters for a person's circle: their initials, or "?" for a page whose person the Host does not know. */
export function initialsOf(name: string | null): string {
  if (name === null || name.trim() === '') return '?'
  const words = name.trim().split(/\s+/u)
  const letters = words.length > 1 ? `${words[0]?.[0] ?? ''}${words[words.length - 1]?.[0] ?? ''}` : (words[0] ?? '').slice(0, 2)
  return letters.toUpperCase()
}

export const LEVEL_NAMES: Readonly<Record<number, string>> = { 1: 'Watch', 2: 'Prompt', 3: 'Deploy', 4: 'Admin' }
