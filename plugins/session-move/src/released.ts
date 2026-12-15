/**
 * Released copies the box handed back: the platform records their sha256 on the thread's lease, and this computer remembers the hashes it has merged.
 * A box that released a newer copy than the local session holds must not be sent to again until that copy is taken here.
 */

import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { SendTarget } from './send.ts'
import { readSessionLease, type SessionLease } from './take-back.ts'

/** The message the CLI prints when the box released a copy the local session does not have yet. */
export function newerCopyMessage(thread: string, boxId: string): string {
  return `The box returned a newer copy of this session that is not here yet: take it with\n  acryl cloud back ${thread} --box ${boxId} --file ${thread}.sqlite\nor use --force to send anyway.`
}

/** The folder this computer keeps for a thread's taken-back copies and what was merged from them. */
export function sessionMoveFolder(home: string, thread: string): string {
  return join(home, 'session-move', thread)
}

/** The sha256 values of released copies already merged into the local session. */
export function mergedCopies(folder: string): readonly string[] {
  try {
    const parsed = JSON.parse(readFileSync(join(folder, 'merged.json'), 'utf8')) as { merged?: unknown }
    return Array.isArray(parsed?.merged) ? parsed.merged.filter((value): value is string => typeof value === 'string') : []
  } catch {
    return []
  }
}

/** Remember one released copy's sha256 as merged into the local session. */
export function rememberMerged(folder: string, sha256: string): void {
  mkdirSync(folder, { recursive: true })
  const merged = mergedCopies(folder)
  if (!merged.includes(sha256)) writeFileSync(join(folder, 'merged.json'), `${JSON.stringify({ merged: [...merged, sha256] }, null, 2)}\n`)
}

/** Whether a lease reports a copy the box released that is not among the merged copies on this computer. */
export function hasUnmergedRelease(lease: SessionLease, merged: readonly string[]): boolean {
  return lease.owner === 'local' && lease.releasedSha256 !== null && !merged.includes(lease.releasedSha256)
}

export type NewerCopyCheck =
  | { readonly ok: true; readonly newerCopy: boolean; readonly lease: SessionLease }
  | { readonly ok: false; readonly status?: number; readonly message: string }

/** Read the thread's lease and whether the box holds a released copy this computer has not merged yet. */
export async function checkNewerCopy(target: SendTarget, folder: string): Promise<NewerCopyCheck> {
  const lease = await readSessionLease(target)
  if (!lease.ok) return lease
  return { ok: true, newerCopy: hasUnmergedRelease(lease.lease, mergedCopies(folder)), lease: lease.lease }
}
