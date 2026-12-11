/**
 * Preparing a session to move to a box: own it, plan it, strip it, snapshot it. Sending stops the run first, and DSH's single-writer ownership is how
 * that is known: the session is opened for write through DSH's persistence, so a session a window or another process has open is refused by DSH, and
 * nothing is read or written. While this holds the session, its log is read through DSH's own decoder, planned, stripped of keys, written as a durable
 * file and snapshotted with `VACUUM INTO` (the consistent copy the box's import expects), and only then released.
 */

import { createHash } from 'node:crypto'
import { mkdirSync, readFileSync, rmSync, statSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import { join } from 'node:path'
import { writeDurableSession } from './durable-session.ts'
import { CONTINUE_TEXT, planMove, type MovePlan, type Refusal } from './plan.ts'
import { stripKeys, type KeyFinding } from './secrets.ts'

interface HandleLike {
  read(): Promise<{ readonly events: ReadonlyArray<{ readonly type: string; readonly seq: number; readonly data: Readonly<Record<string, unknown>>; readonly surfaceOp?: unknown }> }>
  close(): Promise<void>
}

/** The part of DSH's `SessionPersistence` this uses. */
export interface OwnerLike {
  open(id: never, access: 'write'): Promise<HandleLike>
}

export interface PrepareOptions {
  /** A folder for the snapshot. It is created; the working copy is removed, and only the snapshot stays. */
  readonly workDir: string
  /** The model the session continues with in the box. */
  readonly model: { readonly provider: string; readonly modelId: string }
}

export type Prepared =
  | {
      readonly ok: true
      /** The snapshot to send. */
      readonly file: string
      readonly bytes: number
      readonly sha256: string
      readonly plan: Extract<MovePlan, { ok: true }>
      /** What was removed from the copy, by what and where, never the text. The person is told before anything is sent. */
      readonly findings: readonly KeyFinding[]
      /** Present when the session stopped mid-work: the message offered to the person, to edit, to send to the box after the move. */
      readonly continueText?: string
    }
  | { readonly ok: false; readonly reason: 'in-use'; readonly message: string }
  | { readonly ok: false; readonly reason: 'refused'; readonly refusals: readonly Refusal[] }

const ownershipRefused = (error: unknown): boolean => error instanceof Error && /owned|ownership|already/i.test(`${error.name} ${error.message}`)

export async function prepareMoveToBox(persistence: OwnerLike, id: unknown, options: PrepareOptions): Promise<Prepared> {
  let handle: HandleLike
  try {
    handle = await persistence.open(id as never, 'write')
  } catch (error) {
    if (ownershipRefused(error)) return { ok: false, reason: 'in-use', message: 'The session is open in a window or another process. Stop it there first, then move it.' }
    throw error
  }
  try {
    const { events } = await handle.read()
    const plan = planMove({ events: events.map((event) => ({ seq: event.seq, type: event.type, data: event.data, ...(event.surfaceOp === undefined ? {} : { surfaceOp: event.surfaceOp }) })) })
    if (!plan.ok) return { ok: false, reason: 'refused', refusals: plan.refusals }
    const stripped = stripKeys(plan)
    mkdirSync(options.workDir, { recursive: true })
    const working = join(options.workDir, 'working.sqlite')
    const snapshot = join(options.workDir, 'session.sqlite')
    try {
      await writeDurableSession(stripped.plan, { file: working, model: options.model })
      const db = new DatabaseSync(working, { readOnly: true })
      try {
        db.exec(`VACUUM INTO '${snapshot.replaceAll("'", "''")}'`)
      } finally {
        db.close()
      }
    } finally {
      for (const name of ['working.sqlite', 'working.sqlite-wal', 'working.sqlite-shm']) rmSync(join(options.workDir, name), { force: true })
    }
    const bytes = readFileSync(snapshot)
    return {
      ok: true,
      file: snapshot,
      bytes: statSync(snapshot).size,
      sha256: createHash('sha256').update(bytes).digest('hex'),
      plan: stripped.plan,
      findings: stripped.findings,
      ...(plan.continueSuggested ? { continueText: CONTINUE_TEXT } : {}),
    }
  } finally {
    await handle.close()
  }
}
