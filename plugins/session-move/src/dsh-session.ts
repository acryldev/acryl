/**
 * Appending the turns a box added to a session through DSH's own persistence (`ctx.sessionPersistence`), so the rows are framed, checksummed and
 * admitted by DSH itself. The write handle is DSH's single-writer ownership: a session that ACRYL has open in a window is refused by DSH, and nothing
 * is written. The events are numbered from what the handle reads, after it is owned, so a log that changed since it was planned is not misnumbered.
 *
 * Structural types only: this package imports nothing from DSH, and takes the persistence service from whoever composes it.
 */

import { dshEventsForTurns, type AppendOptions } from './dsh-events.ts'
import type { PlannedTurn } from './plan.ts'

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
