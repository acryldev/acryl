/**
 * Appending the turns a box added to a session through DSH's own persistence (`ctx.sessionPersistence`), so the rows are framed, checksummed and
 * admitted by DSH itself. The write handle is DSH's single-writer ownership: a session that ACRYL has open in a window is refused by DSH, and nothing
 * is written. The events are numbered from what the handle reads, after it is owned, so a log that changed since it was planned is not misnumbered.
 *
 * Structural types only: this package imports nothing from DSH, and takes the persistence service from whoever composes it.
 */

import { dshEventsForTurns, type AppendOptions } from './dsh-events.ts'
import { planMove, type PlannedTurn } from './plan.ts'
import { stripKeys } from './secrets.ts'

interface HandleLike {
  read(): Promise<{ readonly events: ReadonlyArray<{ readonly type: string; readonly seq: number; readonly data: Readonly<Record<string, unknown>> }> }>
  append(events: never): Promise<void>
  flush(): Promise<void>
  close(): Promise<void>
}

/** The part of DSH's `SessionPersistence` this uses. */
export interface PersistenceLike {
  open(id: never, access: 'write'): Promise<HandleLike>
}

export class DshSessionError extends Error {
  override readonly name = 'DshSessionError'
}

export async function appendTurnsToDshSession(persistence: PersistenceLike, id: unknown, turns: readonly PlannedTurn[], options: AppendOptions): Promise<{ appended: number }> {
  const handle = await persistence.open(id as never, 'write')
  try {
    const { events } = await handle.read()
    let open = 0
    for (const event of events) {
      if (event.type === 'turn/start') open += 1
      else if (event.type === 'turn/end') open -= 1
    }
    if (open !== 0) throw new DshSessionError('the local session ends inside a turn: open the session in ACRYL once so DSH closes it, then bring the box\'s turns back')
    const added = dshEventsForTurns({ events: events.map((event) => ({ seq: event.seq, type: event.type, data: event.data })) }, turns, options)
    await handle.append(added as never)
    await handle.flush()
    return { appended: added.length }
  } finally {
    await handle.close()
  }
}

/**
 * The way back: what a box released holds the turns that moved there and any it ran since. Under DSH's write ownership, the local log is planned again;
 * the released turns must start with the local turns (same messages from the person, in order), and only the ones after them are appended. A turn that
 * the box left open (it stopped with the model still to answer) is not appended: DSH would read it as finished, which it is not.
 */
export async function mergeBoxTurns(persistence: PersistenceLike, id: unknown, released: readonly PlannedTurn[], options: AppendOptions): Promise<{ appended: number; newTurns: number }> {
  const handle = await persistence.open(id as never, 'write')
  try {
    const { events } = await handle.read()
    const local = planMove({ events: events.map((event) => ({ seq: event.seq, type: event.type, data: event.data })) })
    if (!local.ok) throw new DshSessionError(`the local session cannot take the box's turns: ${local.refusals.map((refusal) => refusal.reason).join('; ')}`)
    // The box holds the copy that was sent, keys removed; compare against the same removal, not the local text that still has them.
    const sent = stripKeys(local).plan
    if (released.length < sent.turns.length || sent.turns.some((turn, index) => released[index]!.input !== turn.input)) {
      throw new DshSessionError('the released session does not continue this one: its first turns are not the ones that moved')
    }
    const added = released.slice(sent.turns.length).map((turn) => ({ ...turn, endedBy: 'completed' as const }))
    if (added.some((turn) => turn.endsOpen)) throw new DshSessionError('the box stopped a turn with the model still to answer; continue it in the box, or finish it there, then take the session back')
    if (added.length === 0) return { appended: 0, newTurns: 0 }
    const appended = dshEventsForTurns({ events: events.map((event) => ({ seq: event.seq, type: event.type, data: event.data })) }, added, options)
    await handle.append(appended as never)
    await handle.flush()
    return { appended: appended.length, newTurns: added.length }
  } finally {
    await handle.close()
  }
}
