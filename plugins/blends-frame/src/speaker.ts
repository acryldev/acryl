/**
 * Who asked each turn of a chat in a shared box (WebBoxes spec 039): several people talk to the same agent in the same chat, so each turn names the
 * person who started it ("Asked by Dana"), under the answer, for everyone attached, and the agent itself reads the name from the pre-step context
 * (./speaker-context.ts).
 *
 * The composer's send gesture posts the chat's id to the Host out of band (`note`), and the Host, which hears the chat's `turn/start` on
 * `session/event` (as the auto-save does), gives the newest note to that turn. The note and the prompt race to the Host from the same gesture: a
 * note up to {@link RACE_MS} before or after the turn's start belongs to it. The page arms its chat while a named person is on it, so the
 * pre-step waits briefly for a hand-off still on its way; arms expire unless the page re-arms them, so a crashed page's arm goes away. Without a
 * gate (a laptop: one person) nothing is noted or armed.
 */

import { SPEAKER_ARM_TTL_MS } from './contract.ts'

/** The person a note names, as the gate told the Host. */
export interface Speaker {
  readonly id: string | undefined
  readonly name: string
}

/** Where speaker names outlive the Host: the frame's state file (./branch-chats.ts). */
export interface SpeakerStore {
  load(session: string): Promise<Readonly<Record<string, string>>>
  save(session: string, turn: number, name: string): Promise<void>
}

/** How far apart a note and its turn's start may be. */
export const RACE_MS = 5000
/** How long a step waits for a late speaker note when the chat's page is armed. */
export const SPEAKER_WAIT_MS = 1000
const WAIT_POLL_MS = 10
/** Turns remembered per chat; older ones are forgotten (the row then says nothing). */
const KEPT_TURNS = 500

const pause = (ms: number): Promise<void> =>
  new Promise(resolve => setTimeout(resolve, ms))

export class TurnSpeakers {
  private readonly notes = new Map<string, { readonly at: number; readonly speaker: Speaker }>()
  private readonly waiting = new Map<string, { readonly at: number; readonly turn: number }>()
  private readonly turns = new Map<string, Map<number, Speaker>>()
  private readonly armed = new Map<string, Map<string, number>>()
  private readonly loading = new Map<string, Promise<void>>()
  private readonly writing = new Set<Promise<void>>()

  constructor(
    private readonly now: () => number = Date.now,
    private readonly store?: SpeakerStore,
    private readonly report: (cause: unknown) => void = () => {},
  ) {}

  /** A named page is here (identified by its presence tab): its coming send may post a note after its turn has started. */
  arm(session: string, tab: string = ''): void {
    const tabs = this.armed.get(session) ?? new Map<string, number>()
    tabs.set(tab, this.now() + SPEAKER_ARM_TTL_MS)
    this.armed.set(session, tabs)
  }

  /** A page left or lost its named person: one fewer late note hand-off is expected. */
  disarm(session: string, tab: string = ''): void {
    const tabs = this.liveArms(session)
    if (tabs === undefined) return
    tabs.delete(tab)
    if (tabs.size === 0) this.armed.delete(session)
  }

  /** Drop expired arms and return the live ones of a chat. */
  private liveArms(session: string): Map<string, number> | undefined {
    const tabs = this.armed.get(session)
    if (tabs === undefined) return undefined
    const at = this.now()
    for (const [tab, expires] of tabs) if (expires <= at) tabs.delete(tab)
    if (tabs.size === 0) {
      this.armed.delete(session)
      return undefined
    }
    return tabs
  }

  private isArmed(session: string): boolean {
    return this.liveArms(session) !== undefined
  }

  /**
   * Load the speaker names persisted for a chat into memory once; a store failure is reported and leaves what is in memory.
   * @param session - the chat's session id.
   * @returns when the persisted names have been read.
   */
  async hydrate(session: string): Promise<void> {
    if (this.store === undefined) return
    let pending = this.loading.get(session)
    if (pending === undefined) {
      pending = this.store.load(session).then((names) => {
        for (const [key, name] of Object.entries(names)) {
          const turn = Number(key)
          if (!Number.isInteger(turn) || turn < 1 || typeof name !== 'string' || name === '') continue
          if (this.turns.get(session)?.has(turn)) continue
          this.remember(session, turn, { id: undefined, name })
        }
      }).catch((cause: unknown) => {
        this.report(cause)
      }).finally(() => {
        this.loading.delete(session)
      })
      this.loading.set(session, pending)
    }
    await pending
  }

  /** Wait for every speaker-name write started so far. */
  async settled(): Promise<void> {
    await Promise.allSettled([...this.writing])
  }

  /** The page's send gesture: the gate's person is about to start a turn in this chat. */
  note(session: string, speaker: Speaker): void {
    const at = this.now()
    const turn = this.waiting.get(session)
    if (turn !== undefined && at - turn.at <= RACE_MS) {
      this.waiting.delete(session)
      this.give(session, turn.turn, speaker)
      return
    }
    this.notes.set(session, { at, speaker })
  }

  /** The chat started a turn: the fresh note is its person's; with none yet, the turn waits for one a moment. */
  started(session: string, turn: number): void {
    const at = this.now()
    const note = this.notes.get(session)
    this.notes.delete(session)
    if (note !== undefined && at - note.at <= RACE_MS) this.give(session, turn, note.speaker)
    else this.waiting.set(session, { at, turn })
  }

  /** Who asked each turn of a chat, by turn number. */
  of(session: string): Readonly<Record<number, string>> {
    const turns = this.turns.get(session)
    return turns === undefined ? {} : Object.fromEntries([...turns].map(([turn, speaker]) => [turn, speaker.name]))
  }

  /**
   * The person who asked this turn, for its pre-step context. A note that arrived before or at `turn/start` is already paired; when the turn
   * is waiting for a note and a named page is armed, wait up to `waitMs` for the hand-off still on its way.
   * @param session - the chat's session id.
   * @param turn - the turn whose step carries the person's message.
   * @param waitMs - the longest wait for a late note.
   * @returns the speaker, or undefined for a turn nobody noted.
   */
  async speakerFor(session: string, turn: number, waitMs: number = SPEAKER_WAIT_MS): Promise<Speaker | undefined> {
    const immediate = this.turns.get(session)?.get(turn)
    if (immediate !== undefined) return immediate
    if (!this.isArmed(session)) return undefined
    if (this.waiting.get(session)?.turn !== turn) return undefined
    const until = this.now() + waitMs
    while (this.now() < until) {
      await pause(WAIT_POLL_MS)
      if (!this.isArmed(session)) return undefined
      const found = this.turns.get(session)?.get(turn)
      if (found !== undefined) return found
      if (this.waiting.get(session)?.turn !== turn) break
    }
    return this.turns.get(session)?.get(turn)
  }

  /** For tests and diagnostics: how many chats are armed by a named page. */
  get armedSize(): number {
    let count = 0
    for (const session of [...this.armed.keys()]) if (this.liveArms(session) !== undefined) count += 1
    return count
  }

  private remember(session: string, turn: number, speaker: Speaker): void {
    let turns = this.turns.get(session)
    if (turns === undefined) this.turns.set(session, turns = new Map())
    turns.set(turn, speaker)
    if (turns.size > KEPT_TURNS) turns.delete(turns.keys().next().value as number)
  }

  private give(session: string, turn: number, speaker: Speaker): void {
    this.remember(session, turn, speaker)
    if (this.store === undefined || speaker.name === '') return
    const tracked = this.store.save(session, turn, speaker.name).catch((cause: unknown) => {
      this.report(cause)
    })
    this.writing.add(tracked)
    void tracked.finally(() => { this.writing.delete(tracked) })
  }
}

/** A page's arm id (its presence tab), or '' when none was sent; undefined when it is not a page id. */
export function armTabOf(value: unknown): string | undefined {
  if (value === undefined) return ''
  return typeof value === 'string' && /^[A-Za-z0-9_-]{1,64}$/u.test(value) ? value : undefined
}

/** A `turn/start` session event's turn number, or undefined for any other event. */
export function startedTurn(event: { readonly type: string; readonly data: unknown }): number | undefined {
  if (event.type !== 'turn/start') return undefined
  const turn = event.data !== null && typeof event.data === 'object' ? (event.data as { turn?: unknown }).turn : undefined
  return typeof turn === 'number' && Number.isInteger(turn) ? turn : undefined
}
