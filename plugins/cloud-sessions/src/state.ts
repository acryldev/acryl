/** Host-owned cloud view and the read-only preflight: which chats are live, and whether a cold chat can move. */

import type { Context } from '@deepseek-ai/cordis'
import {
  DEFAULT_BASE,
  inspectMoveToBox,
  readBase,
  readWebBoxesToken,
  threadProblem,
  WebBoxesConfigError,
  type Inspection,
  type ReadOnlyOwnerLike,
} from '@acryldev/session-move'
import type { CloudView, InspectResponse, InspectionView, TokenStatus } from './shared.ts'

interface SessionStoreLike {
  list(): ReadonlyArray<{ readonly id: string }>
}

type ServiceGetter = { get(name: string): unknown }

const serviceOf = <T>(ctx: Context, name: string): T | undefined => {
  const services = ctx as unknown as ServiceGetter
  return typeof services.get === 'function' ? services.get(name) as T | undefined : undefined
}

const tokenStatus = (env: Readonly<Record<string, string | undefined>>): TokenStatus => {
  if (env.WEBBOXES_TOKEN?.trim()) return { configured: true, source: 'env' }
  try {
    readWebBoxesToken({ env, platform: process.platform })
    return { configured: true, source: 'file' }
  } catch (error) {
    if (error instanceof WebBoxesConfigError) return { configured: false, source: null }
    throw error
  }
}

const summarize = (inspection: Inspection): InspectionView =>
  inspection.ok
    ? {
        ok: true,
        findings: inspection.findings.map(finding => ({ what: finding.what, where: finding.where })),
        ...(inspection.continueText === undefined ? {} : { continueText: inspection.continueText }),
      }
    : {
        ok: false,
        refusals: inspection.refusals.map(refusal => ({
          ...(refusal.seq === undefined ? {} : { seq: refusal.seq }),
          type: refusal.type,
          reason: refusal.reason,
        })),
      }

/** The cloud view: read from the Host services on every ask, and broadcast to open pages when the live session set changes. */
export class CloudSessions {
  private readonly listeners = new Set<() => void>()
  private readonly offs: Array<() => void> = []

  constructor(private readonly ctx: Context) {}

  /** Watch Host session lifecycle events so a page learns when a chat becomes live or cold. */
  start(): void {
    const on = (this.ctx as unknown as { on?: (name: string, listener: () => void) => (() => void) | void }).on
    if (typeof on !== 'function') return
    for (const name of ['session/created', 'session/disposed', 'agent/created', 'agent/disposed']) {
      const off = on.call(this.ctx, name, () => { this.emit() })
      if (typeof off === 'function') this.offs.push(off)
    }
  }

  dispose(): void {
    for (const off of this.offs.splice(0)) off()
    this.listeners.clear()
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener)
    return () => { this.listeners.delete(listener) }
  }

  liveSessions(): string[] {
    const sessions = serviceOf<SessionStoreLike>(this.ctx, 'sessions')
    if (sessions === undefined) return []
    try {
      return sessions.list().map(session => String(session.id))
    } catch {
      // The store is unavailable while the engine unloads; an empty live set is the safe answer.
      return []
    }
  }

  view(): CloudView {
    const env = process.env
    let base = DEFAULT_BASE
    let baseError: string | undefined
    try {
      base = readBase(env)
    } catch (error) {
      if (!(error instanceof WebBoxesConfigError)) throw error
      baseError = error.message
    }
    return {
      base,
      ...(baseError === undefined ? {} : { baseError }),
      token: tokenStatus(env),
      live: this.liveSessions(),
      records: {},
    }
  }

  async inspect(sessionId: string): Promise<InspectResponse> {
    const problem = threadProblem(sessionId)
    if (problem !== undefined) return { live: false, error: problem }
    if (this.liveSessions().includes(sessionId)) return { live: true }
    const persistence = serviceOf<ReadOnlyOwnerLike>(this.ctx, 'sessionPersistence')
    if (persistence === undefined) return { live: false, error: 'Session storage is not available here.' }
    try {
      return { live: false, inspection: summarize(await inspectMoveToBox(persistence, sessionId)) }
    } catch (error) {
      return { live: false, error: error instanceof Error ? error.message : String(error) }
    }
  }

  private emit(): void {
    for (const listener of [...this.listeners]) listener()
  }
}
