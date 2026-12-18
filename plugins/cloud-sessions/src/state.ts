/** Host-owned cloud state: the cold preflight, box metadata, move/watch/message/bring-back lifecycle and durable in-cloud records. */

import { createHash, randomUUID } from 'node:crypto'
import { existsSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import { mkdir, rename, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { Context } from '@deepseek-ai/cordis'
import {
  checkNewerCopy,
  DEFAULT_BACK_MODEL,
  DEFAULT_BASE,
  DEFAULT_BOX_MODEL,
  DshSessionError,
  inspectMoveToBox,
  KEY_SHAPES,
  mergeBoxTurns,
  messageInBox,
  prepareMoveToBox,
  readBase,
  readDurableTurns,
  readWebBoxesToken,
  rememberMerged,
  saveWebBoxesToken,
  sendSessionToBox,
  sendWorkspaceForMove,
  sessionMoveFolder,
  takeBackFromBox,
  threadProblem,
  watchBox,
  WebBoxesConfigError,
  type BoxEvent,
  type Inspection,
  type OwnerLike,
  type PersistenceLike,
  type Prepared,
  type ReadOnlyOwnerLike,
  type SendTarget,
  type Sent,
  type TakenBack,
  type WorkspaceMoveResult,
} from '@acryldev/session-move'
import { blendDescriptor } from './blend.ts'
import { WebBoxesMcp } from './mcp.ts'
import {
  LIVE_CHAT_MESSAGE,
  type BoxesResult,
  type BoxStatusResult,
  type BoxView,
  type BringBackResult,
  type CloudEntry,
  type CloudRecordView,
  type CloudView,
  type CreateBoxResult,
  type InspectionView,
  type InspectResponse,
  type MessageResult,
  type NewBoxView,
  type PrepareResult,
  type RetryMergeResult,
  type SaveTokenResult,
  type SendResult,
  type TokenStatus,
  type WorkspaceResultView,
} from './shared.ts'

interface SessionLike {
  readonly id: string
}
interface SessionStoreLike {
  list(): ReadonlyArray<SessionLike>
  flush?(session: SessionLike): Promise<unknown> | unknown
}
interface ServiceGetter {
  get(name: string): unknown
}
interface AppInstanceLike {
  readonly home: string
}
interface SessionControllerLike {
  close?(sessionId: string): Promise<void>
  resolveAgent?(sessionId: string): Promise<{ readonly error?: unknown } | undefined>
}
interface HeaderHandle {
  readonly header?: { readonly cwd?: string }
  close(): Promise<void>
}
interface HeaderPersistence {
  open(id: never, access: 'read'): Promise<HeaderHandle>
}
interface PendingMove {
  readonly prepared: Extract<Prepared, { ok: true }>
  readonly boxId: string
  readonly cwd: string | undefined
  readonly closed: boolean
  readonly createdAt: number
}
interface WatchTask {
  readonly abort: AbortController
  readonly done: Promise<void>
}

const MAX_ENTRIES = 200
const MAX_ENTRY_BYTES = 512 * 1024
const BOX_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const BOX_NAME = /^[a-z0-9][a-z0-9-]{0,38}[a-z0-9]$/
const INVALID_BOX_NAME =
  'Use 2 to 40 lowercase letters, digits or dashes. Start and end with a letter or digit.'
const SESSION_NOT_FOUND = 'This session could not be found on this computer.'
const splitModel = (text: string): { provider: string; model: string } => {
  const slash = text.indexOf('/')
  return slash < 0
    ? { provider: text, model: text }
    : { provider: text.slice(0, slash), model: text.slice(slash + 1) }
}
const modelOf = (text: string): { provider: string; model: string } => splitModel(text)
const boxModelOf = (text: string): { provider: string; modelId: string } => {
  const model = splitModel(text)
  return { provider: model.provider, modelId: model.model }
}

const serviceOf = <T>(ctx: Context, name: string): T | undefined => {
  const services = ctx as unknown as ServiceGetter
  return typeof services.get === 'function' ? (services.get(name) as T | undefined) : undefined
}

const messageOf = (error: unknown): string =>
  error instanceof Error ? error.message : String(error)
const isNotFound = (error: unknown): boolean =>
  error instanceof Error &&
  /not.?found|does not exist|no such/i.test(`${error.name} ${error.message}`)
const isTokenProblem = (message: string): boolean =>
  message === 'A valid WebBoxes access token is needed.'

/** The chat's title from its session log: the last `session/title` event, with anything key-shaped removed. */
const titleOfEvents = (
  events: ReadonlyArray<{ readonly type: string; readonly data: Readonly<Record<string, unknown>> }>,
): string | undefined => {
  let given: string | undefined
  for (const event of events) {
    if (event.type !== 'session/title') continue
    const title = event.data?.title
    if (typeof title === 'string' && title.trim() !== '') given = title.trim()
  }
  if (given === undefined) return undefined
  let clean = given
  for (const [shape, what] of KEY_SHAPES) clean = clean.replace(shape, `[removed: ${what}]`)
  const trimmed = clean.trim()
  return trimmed === '' ? undefined : trimmed
}

/** The session's title when its log can be read, never throwing. */
async function readSessionTitle(ctx: Context, sessionId: string): Promise<string | undefined> {
  const persistence = serviceOf<ReadOnlyOwnerLike>(ctx, 'sessionPersistence')
  if (persistence === undefined) return undefined
  try {
    const handle = await persistence.open(sessionId as never, 'read')
    try {
      const { events } = await handle.read()
      return titleOfEvents(events)
    } finally {
      await handle.close()
    }
  } catch {
    return undefined
  }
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
        findings: inspection.findings.map((finding) => ({
          what: finding.what,
          where: finding.where,
        })),
        ...(inspection.continueText === undefined ? {} : { continueText: inspection.continueText }),
      }
    : {
        ok: false,
        refusals: inspection.refusals.map((refusal) => ({
          ...(refusal.seq === undefined ? {} : { seq: refusal.seq }),
          type: refusal.type,
          reason: refusal.reason,
        })),
      }

const oneLine = (text: string): string => text.replace(/\s+/g, ' ')
const summariseBoxEvent = (data: unknown): string => {
  const raw =
    typeof data === 'string'
      ? data
      : typeof data === 'object' &&
          data !== null &&
          typeof (data as { text?: unknown }).text === 'string'
        ? (data as { text: string }).text
        : JSON.stringify(data)
  const line = oneLine(raw)
  return line.length > 400
    ? `${line.slice(0, 400)}... (${line.length - 400} more characters)`
    : line
}
const capEntries = (entries: readonly CloudEntry[]): CloudEntry[] => {
  const bounded = entries.slice(-MAX_ENTRIES)
  while (bounded.length > 1 && Buffer.byteLength(JSON.stringify(bounded), 'utf8') > MAX_ENTRY_BYTES)
    bounded.shift()
  return bounded
}

const withoutPendingMessage = (record: CloudRecordView): CloudRecordView => {
  if (record.pendingMessageId === undefined && record.pendingMessageText === undefined)
    return record
  const { pendingMessageId: _id, pendingMessageText: _text, ...rest } = record
  void _id
  void _text
  return rest
}

/** The cloud view: read from the Host services, and broadcast to open pages when state changes. */
export class CloudSessions {
  private readonly listeners = new Set<() => void>()
  private readonly offs: Array<() => void> = []
  private readonly records = new Map<string, CloudRecordView>()
  private readonly pending = new Map<string, PendingMove>()
  private readonly watches = new Map<string, WatchTask>()
  private readonly locks = new Map<string, Promise<void>>()
  private readonly writes = new Map<string, Promise<void>>()
  private readonly home: string | undefined
  private started = false
  private disposed = false

  constructor(private readonly ctx: Context) {
    this.home = serviceOf<AppInstanceLike>(ctx, 'appInstance')?.home
  }

  private get root(): string | undefined {
    return this.home === undefined ? undefined : join(this.home, 'cloud-sessions')
  }

  /** Watch Host session lifecycle events, load durable records and resume their watches. */
  start(): void {
    if (this.started) return
    this.started = true
    this.loadRecords()
    const on = (
      this.ctx as unknown as { on?: (name: string, listener: () => void) => (() => void) | void }
    ).on
    if (typeof on === 'function') {
      for (const name of [
        'session/created',
        'session/disposed',
        'agent/created',
        'agent/disposed',
      ]) {
        const off = on.call(this.ctx, name, () => {
          this.emit()
        })
        if (typeof off === 'function') this.offs.push(off)
      }
    }
    for (const record of this.records.values()) {
      if (
        record.lease === 'box' &&
        (record.status === 'following' || record.status === 'watch-stopped')
      )
        this.startWatch(record)
    }
  }

  async dispose(): Promise<void> {
    this.disposed = true
    for (const off of this.offs.splice(0)) off()
    for (const watch of this.watches.values()) watch.abort.abort()
    await Promise.allSettled([...this.watches.values()].map((watch) => watch.done))
    this.watches.clear()
    for (const [sessionId, pending] of [...this.pending.entries()])
      await this.cleanupPending(sessionId, pending)
    await Promise.allSettled([...this.writes.values()])
    this.listeners.clear()
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }

  private sessionList(): readonly SessionLike[] {
    const sessions = serviceOf<SessionStoreLike>(this.ctx, 'sessions')
    if (sessions === undefined) return []
    try {
      return sessions.list()
    } catch {
      // The store is unavailable while the engine unloads; an empty live set is the safe answer.
      return []
    }
  }

  liveSessions(): string[] {
    return this.sessionList().map((session) => String(session.id))
  }

  private liveSession(sessionId: string): SessionLike | undefined {
    return this.sessionList().find((session) => String(session.id) === sessionId)
  }

  private async flushLive(session: SessionLike): Promise<void> {
    const sessions = serviceOf<SessionStoreLike>(this.ctx, 'sessions')
    if (sessions?.flush === undefined) return
    try {
      await sessions.flush(session)
    } catch {
      // A failed flush leaves the read to the durable log; preparing rescans after close.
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
    const records: Record<string, CloudRecordView> = {}
    for (const [sessionId, record] of this.records) records[sessionId] = record
    return {
      base,
      ...(baseError === undefined ? {} : { baseError }),
      token: tokenStatus(env),
      live: this.liveSessions(),
      records,
    }
  }

  async inspect(sessionId: string): Promise<InspectResponse> {
    const problem = threadProblem(sessionId)
    if (problem !== undefined) return { live: false, error: problem }
    const live = this.liveSession(sessionId)
    if (live !== undefined) {
      const controller = serviceOf<SessionControllerLike>(this.ctx, 'sessionController')
      if (controller?.close === undefined) return { live: true }
      await this.flushLive(live)
    }
    const persistence = serviceOf<ReadOnlyOwnerLike>(this.ctx, 'sessionPersistence')
    if (persistence === undefined)
      return { live: false, error: 'Session storage is not available here.' }
    try {
      return { live: false, inspection: summarize(await inspectMoveToBox(persistence, sessionId)) }
    } catch (error) {
      return { live: false, error: messageOf(error) }
    }
  }

  async saveToken(token: string): Promise<SaveTokenResult> {
    const value = token.trim()
    if (value === '') return { ok: false, error: 'A WebBoxes access token cannot be empty.' }
    let base: string
    try {
      base = readBase(process.env)
    } catch (error) {
      return { ok: false, error: messageOf(error) }
    }
    try {
      const whoami = await new WebBoxesMcp(base, value).whoami()
      await saveWebBoxesToken(value, { env: process.env, platform: process.platform })
      this.emit()
      return { ok: true, whoami }
    } catch (error) {
      return { ok: false, error: messageOf(error) }
    }
  }

  private credentials(): { ok: true; base: string; token: string } | { ok: false; error: string } {
    try {
      const base = readBase(process.env)
      const token = readWebBoxesToken({ env: process.env, platform: process.platform })
      return { ok: true, base, token }
    } catch (error) {
      return { ok: false, error: messageOf(error) }
    }
  }

  private async mcp(
    sessionId?: string,
  ): Promise<
    | { ok: true; client: WebBoxesMcp; base: string; token: string; cwd?: string | undefined }
    | { ok: false; error: string; tokenProblem?: boolean }
  > {
    if (sessionId !== undefined) {
      const problem = threadProblem(sessionId)
      if (problem !== undefined) return { ok: false, error: problem }
    }
    const creds = this.credentials()
    if (!creds.ok) return { ok: false, error: creds.error, tokenProblem: true }
    return {
      ok: true,
      client: new WebBoxesMcp(creds.base, creds.token),
      base: creds.base,
      token: creds.token,
      ...(sessionId === undefined ? {} : { cwd: await this.sessionCwd(sessionId) }),
    }
  }

  async boxes(sessionId: string): Promise<BoxesResult> {
    const prepared = await this.mcp(sessionId)
    if (!prepared.ok) return prepared
    try {
      const whoami = await prepared.client.whoami()
      const boxes = await prepared.client.boxes()
      const newBox: NewBoxView | undefined = blendDescriptor(prepared.cwd)
      const organizations = newBox === undefined ? [] : await prepared.client.organizations()
      return { ok: true, whoami, boxes, organizations, ...(newBox === undefined ? {} : { newBox }) }
    } catch (error) {
      return {
        ok: false,
        error: messageOf(error),
        ...(isTokenProblem(messageOf(error)) ? { tokenProblem: true } : {}),
      }
    }
  }

  async createBox(
    sessionId: string,
    name: string,
    organizationId: string,
  ): Promise<CreateBoxResult> {
    if (!BOX_NAME.test(name)) return { ok: false, error: INVALID_BOX_NAME }
    if (organizationId.trim() === '')
      return { ok: false, error: 'Choose an organization for the new box.' }
    const prepared = await this.mcp(sessionId)
    if (!prepared.ok) return prepared
    const descriptor = blendDescriptor(prepared.cwd)
    if (descriptor === undefined) {
      return {
        ok: false,
        error:
          'This project is not an ACRYL Blend. Pick an existing box, or create one on WebBoxes.ai.',
      }
    }
    try {
      const box: BoxView = await prepared.client.createBox({
        organizationId,
        name,
        ...(descriptor.blend === undefined ? {} : { blend: descriptor.blend }),
        ...(descriptor.repo === undefined ? {} : { repo: descriptor.repo }),
      })
      return { ok: true, box }
    } catch (error) {
      return { ok: false, error: messageOf(error) }
    }
  }

  async boxStatus(boxId: string): Promise<BoxStatusResult> {
    if (!BOX_ID.test(boxId)) return { ok: false, error: 'No such box.' }
    const prepared = await this.mcp()
    if (!prepared.ok) return prepared
    try {
      return { ok: true, box: await prepared.client.boxStatus(boxId) }
    } catch (error) {
      return { ok: false, error: messageOf(error) }
    }
  }

  private async sessionCwd(sessionId: string): Promise<string | undefined> {
    const persistence = serviceOf<HeaderPersistence>(this.ctx, 'sessionPersistence')
    if (persistence === undefined) return undefined
    let handle: HeaderHandle | undefined
    try {
      handle = await persistence.open(sessionId as never, 'read')
      return handle.header?.cwd
    } catch {
      return undefined
    } finally {
      await handle?.close().catch(() => {})
    }
  }

  private async readCwd(
    sessionId: string,
  ): Promise<{ ok: true; cwd?: string } | { ok: false; error: string }> {
    const persistence = serviceOf<HeaderPersistence>(this.ctx, 'sessionPersistence')
    if (persistence === undefined)
      return { ok: false, error: 'Session storage is not available here.' }
    let handle: HeaderHandle | undefined
    try {
      handle = await persistence.open(sessionId as never, 'read')
      return { ok: true, ...(handle.header?.cwd === undefined ? {} : { cwd: handle.header.cwd }) }
    } catch (error) {
      return { ok: false, error: isNotFound(error) ? SESSION_NOT_FOUND : messageOf(error) }
    } finally {
      await handle?.close().catch(() => {})
    }
  }

  private withLock<T>(sessionId: string, run: () => Promise<T>): Promise<T> {
    const previous = this.locks.get(sessionId) ?? Promise.resolve()
    const result = previous.catch(() => {}).then(run)
    const tail = result.then(
      () => {},
      () => {},
    )
    this.locks.set(sessionId, tail)
    void tail.finally(() => {
      if (this.locks.get(sessionId) === tail) this.locks.delete(sessionId)
    })
    return result
  }

  private prepareDir(sessionId: string): string | undefined {
    return this.root === undefined ? undefined : join(this.root, sessionId, 'prepared')
  }

  private discardPrepared(sessionId: string): void {
    const dir = this.prepareDir(sessionId)
    if (dir !== undefined) rmSync(dir, { recursive: true, force: true })
  }

  private async reopenLocal(sessionId: string): Promise<void> {
    const controller = serviceOf<SessionControllerLike>(this.ctx, 'sessionController')
    if (controller?.resolveAgent === undefined) return
    try {
      await controller.resolveAgent(sessionId)
    } catch {
      // The copy is safe; the local chat simply stays cold until it is opened.
    }
  }

  private async cleanupPending(sessionId: string, pending: PendingMove): Promise<void> {
    this.discardPrepared(sessionId)
    if (this.pending.get(sessionId) === pending) this.pending.delete(sessionId)
    if (pending.closed) await this.reopenLocal(sessionId)
  }

  async prepare(sessionId: string, boxId: string): Promise<PrepareResult> {
    return this.withLock(sessionId, async () => {
      const problem = threadProblem(sessionId)
      if (problem !== undefined) return { ok: false, error: problem }
      if (!BOX_ID.test(boxId)) return { ok: false, error: 'No such box.' }
      if (this.records.has(sessionId))
        return { ok: false, error: 'This session is already in the cloud.' }
      const previous = this.pending.get(sessionId)
      if (previous !== undefined) await this.cleanupPending(sessionId, previous)
      let closed = false
      if (this.liveSession(sessionId) !== undefined) {
        const controller = serviceOf<SessionControllerLike>(this.ctx, 'sessionController')
        if (controller?.close === undefined) return { ok: false, error: LIVE_CHAT_MESSAGE }
        try {
          await controller.close(sessionId)
          closed = true
        } catch (error) {
          return { ok: false, error: `The session could not be stopped here: ${messageOf(error)}` }
        }
      }
      const cwd = await this.readCwd(sessionId)
      if (!cwd.ok) {
        if (closed) await this.reopenLocal(sessionId)
        return { ok: false, error: cwd.error }
      }
      const persistence = serviceOf<OwnerLike>(this.ctx, 'sessionPersistence')
      const workDir = this.prepareDir(sessionId)
      if (persistence === undefined || workDir === undefined) {
        if (closed) await this.reopenLocal(sessionId)
        return { ok: false, error: 'Session storage is not available here.' }
      }
      rmSync(workDir, { recursive: true, force: true })
      let prepared: Prepared
      try {
        prepared = await prepareMoveToBox(persistence, sessionId, {
          workDir,
          model: boxModelOf(DEFAULT_BOX_MODEL),
        })
      } catch (error) {
        rmSync(workDir, { recursive: true, force: true })
        if (closed) await this.reopenLocal(sessionId)
        return { ok: false, error: `The session could not be prepared: ${messageOf(error)}` }
      }
      if (!prepared.ok) {
        rmSync(workDir, { recursive: true, force: true })
        if (closed) await this.reopenLocal(sessionId)
        const error =
          prepared.reason === 'refused'
            ? `This session cannot move yet: ${prepared.refusals.map((refusal) => refusal.reason).join('; ')}`
            : prepared.message
        return { ok: false, error }
      }
      this.pending.set(sessionId, { prepared, boxId, cwd: cwd.cwd, closed, createdAt: Date.now() })
      return {
        ok: true,
        findings: prepared.findings.map((finding) => ({
          what: finding.what,
          where: finding.where,
        })),
        ...(prepared.continueText === undefined ? {} : { continueText: prepared.continueText }),
      }
    })
  }

  private targetFor(record: CloudRecordView, token: string): SendTarget {
    return {
      base: record.base,
      boxId: record.box.id,
      thread: record.thread,
      headers: { authorization: `Bearer ${token}` },
      fetch: (url, init) => fetch(url, init),
    }
  }

  async send(sessionId: string, boxId: string, keyRemovalConfirmed: boolean): Promise<SendResult> {
    return this.withLock(sessionId, async () => {
      const problem = threadProblem(sessionId)
      if (problem !== undefined) return { ok: false, error: problem }
      if (!BOX_ID.test(boxId)) return { ok: false, error: 'No such box.' }
      const pending = this.pending.get(sessionId)
      if (pending === undefined)
        return { ok: false, error: 'The move was not prepared. Try again.' }
      if (pending.boxId !== boxId)
        return { ok: false, error: 'The move was not prepared for this box. Try again.' }
      if (this.records.has(sessionId)) {
        await this.cleanupPending(sessionId, pending)
        return { ok: false, error: 'This session is already in the cloud.' }
      }
      const { prepared } = pending
      if (prepared.findings.length > 0 && !keyRemovalConfirmed) {
        return {
          ok: false,
          needsKeys: true,
          findings: prepared.findings.map((finding) => ({
            what: finding.what,
            where: finding.where,
          })),
        }
      }
      const creds = this.credentials()
      if (!creds.ok) {
        await this.cleanupPending(sessionId, pending)
        return { ok: false, error: creds.error }
      }
      let box: { id: string; name: string; url: string }
      try {
        const status = await new WebBoxesMcp(creds.base, creds.token).boxStatus(boxId)
        box = { id: status.id, name: status.name, url: status.url }
      } catch (error) {
        await this.cleanupPending(sessionId, pending)
        return { ok: false, error: messageOf(error) }
      }
      const target: SendTarget = {
        base: creds.base,
        boxId,
        thread: sessionId,
        headers: { authorization: `Bearer ${creds.token}` },
        fetch: (url, init) => fetch(url, init),
      }
      const folder = this.home === undefined ? undefined : sessionMoveFolder(this.home, sessionId)
      if (folder !== undefined) {
        const check = await checkNewerCopy(target, folder)
        if (!check.ok) {
          await this.cleanupPending(sessionId, pending)
          return {
            ok: false,
            error: `Could not check whether the box has a newer copy of this session${check.status === undefined ? '' : ` (HTTP ${String(check.status)})`}: ${check.message}. Nothing was sent.`,
          }
        }
        if (check.newerCopy) {
          await this.cleanupPending(sessionId, pending)
          return { ok: false, code: 'newer-copy' }
        }
      }
      let sent: Sent
      try {
        sent = await sendSessionToBox(prepared, target, { keyRemovalConfirmed: true })
      } catch (error) {
        await this.cleanupPending(sessionId, pending)
        return { ok: false, error: `The session could not be sent: ${messageOf(error)}` }
      }
      if (!sent.ok) {
        await this.cleanupPending(sessionId, pending)
        if (sent.reason === 'confirm-key-removal') {
          return {
            ok: false,
            needsKeys: true,
            findings: sent.findings.map((finding) => ({
              what: finding.what,
              where: finding.where,
            })),
          }
        }
        if (sent.reason === 'box-refused')
          return { ok: false, error: `The box refused it (${sent.status}): ${sent.message}` }
        return { ok: false, error: sent.message }
      }
      let workspace: WorkspaceResultView = { kind: 'none' }
      if (pending.cwd !== undefined && this.root !== undefined) {
        const file = join(this.root, sessionId, 'workspace.bundle')
        try {
          const result: WorkspaceMoveResult = await sendWorkspaceForMove(target, {
            thread: sessionId,
            file,
            cwd: pending.cwd,
          })
          workspace = result
        } catch (error) {
          workspace = {
            kind: 'failed',
            project: pending.cwd,
            message: `The session moved, but the project folder did not: ${messageOf(error)}`,
          }
        }
        rmSync(file, { force: true })
      }
      this.discardPrepared(sessionId)
      this.pending.delete(sessionId)
      const title = await readSessionTitle(this.ctx, sessionId)
      const record: CloudRecordView = {
        version: 1,
        sessionId,
        thread: sessionId,
        ...(title === undefined ? {} : { title }),
        box,
        base: creds.base,
        since: new Date().toISOString(),
        lease: 'box',
        status: 'following',
        entries: [],
        ...(prepared.continueText === undefined ? {} : { continueText: prepared.continueText }),
        workspace,
        updatedAt: Date.now(),
      }
      this.records.set(sessionId, record)
      this.emit()
      await this.persistRecord(record)
      this.startWatch(record)
      return { ok: true, record }
    })
  }

  async cancel(sessionId: string): Promise<{ ok: true } | { ok: false; error: string }> {
    return this.withLock(sessionId, async () => {
      const pending = this.pending.get(sessionId)
      if (pending !== undefined) await this.cleanupPending(sessionId, pending)
      return { ok: true }
    })
  }

  async message(sessionId: string, text: string, requestedId?: string): Promise<MessageResult> {
    const messageId =
      requestedId !== undefined && requestedId.trim() !== '' ? requestedId.trim() : randomUUID()
    if (text.trim() === '')
      return { ok: false, uncertain: false, message: 'Write a message first.', messageId }
    return this.withLock(sessionId, async () => {
      const record = this.records.get(sessionId)
      if (record === undefined)
        return {
          ok: false,
          uncertain: false,
          message: 'This session is not in the cloud.',
          messageId,
        }
      if (record.lease !== 'box') {
        return {
          ok: false,
          uncertain: false,
          status: 409,
          message: 'The box does not run this session: it was released, or is on your computer.',
          messageId,
        }
      }
      const creds = this.credentials()
      if (!creds.ok) return { ok: false, uncertain: false, message: creds.error, messageId }
      const result = await messageInBox(this.targetFor(record, creds.token), {
        messageId,
        content: text,
      })
      if (!result.ok) {
        const failed: CloudRecordView = {
          ...record,
          ...(result.uncertain ? { pendingMessageId: messageId, pendingMessageText: text } : {}),
          messageStatus: result.uncertain ? 'uncertain' : 'refused',
          updatedAt: Date.now(),
        }
        this.records.set(sessionId, failed)
        this.emit()
        await this.persistRecord(failed)
        return {
          ok: false,
          uncertain: result.uncertain,
          ...(result.status === undefined ? {} : { status: result.status }),
          message: result.message,
          messageId,
        }
      }
      const updated: CloudRecordView = {
        ...withoutPendingMessage(record),
        messageStatus: result.status,
        ...(record.continueText === text ? { continueSent: true } : {}),
        updatedAt: Date.now(),
      }
      this.records.set(sessionId, updated)
      this.emit()
      await this.persistRecord(updated)
      return {
        ok: true,
        status: result.status,
        ...(result.reason === undefined ? {} : { reason: result.reason }),
        messageId,
      }
    })
  }

  async bringBack(sessionId: string): Promise<BringBackResult> {
    return this.withLock(sessionId, async () => {
      const record = this.records.get(sessionId)
      if (record === undefined)
        return { ok: false, reason: 'error', message: 'This session is not in the cloud.' }
      const creds = this.credentials()
      if (!creds.ok) return { ok: false, reason: 'error', message: creds.error }
      if (record.lease === 'local') {
        return {
          ok: false,
          reason: 'error',
          message: 'The box already released this session. Try adding its turns again.',
        }
      }
      const target = this.targetFor(record, creds.token)
      const folder =
        this.home === undefined ? undefined : sessionMoveFolder(this.home, record.thread)
      if (folder !== undefined) {
        const check = await checkNewerCopy(target, folder)
        if (check.ok && check.newerCopy) return { ok: false, reason: 'newer-copy' }
      }
      const persistence = serviceOf<PersistenceLike>(this.ctx, 'sessionPersistence')
      if (persistence === undefined)
        return { ok: false, reason: 'error', message: 'Session storage is not available here.' }
      const workDir =
        folder === undefined
          ? undefined
          : join(folder, new Date().toISOString().replace(/[:.]/g, '-'))
      if (workDir === undefined)
        return { ok: false, reason: 'error', message: 'The app home is not available here.' }
      let result: TakenBack
      try {
        result = await takeBackFromBox(target, persistence, sessionId, {
          workDir,
          model: modelOf(DEFAULT_BACK_MODEL),
        })
      } catch (error) {
        return {
          ok: false,
          reason: 'error',
          message: `No answer from the server: ${messageOf(error)}`,
        }
      }
      if (result.ok) {
        if (folder !== undefined) rememberMerged(folder, result.sha256)
        this.stopWatch(sessionId)
        this.records.delete(sessionId)
        this.emit()
        await this.removeRecordFile(sessionId)
        await this.reopenLocal(sessionId)
        return { ok: true, file: result.file, newTurns: result.newTurns, appended: result.appended }
      }
      if (result.reason === 'box-refused') {
        if (result.status === 409 && result.code === undefined && folder !== undefined) {
          const late = await checkNewerCopy(target, folder)
          if (late.ok && late.newerCopy) return { ok: false, reason: 'newer-copy' }
        }
        return {
          ok: false,
          reason: 'box-refused',
          status: result.status,
          message: result.message,
          ...(result.code === undefined ? {} : { code: result.code }),
        }
      }
      if (result.reason === 'damaged' || result.reason === 'not-merged') {
        const file =
          result.reason === 'not-merged'
            ? result.file
            : join(workDir, `${record.thread}.released.sqlite`)
        this.stopWatch(sessionId)
        const updated: CloudRecordView = {
          ...record,
          lease: 'local',
          status: result.reason === 'damaged' ? 'damaged' : 'released-unmerged',
          release: { file, message: result.message },
          updatedAt: Date.now(),
        }
        this.records.set(sessionId, updated)
        this.emit()
        await this.persistRecord(updated)
        return { ok: false, reason: result.reason, message: result.message, file }
      }
      return { ok: false, reason: result.reason, message: result.message }
    })
  }

  async retryMerge(sessionId: string): Promise<RetryMergeResult> {
    return this.withLock(sessionId, async () => {
      const record = this.records.get(sessionId)
      if (record === undefined || record.release === undefined)
        return { ok: false, message: 'There is no released copy to add here.' }
      const persistence = serviceOf<PersistenceLike>(this.ctx, 'sessionPersistence')
      if (persistence === undefined)
        return { ok: false, message: 'Session storage is not available here.' }
      try {
        const turns = await readDurableTurns(record.release.file)
        const merged = await mergeBoxTurns(persistence, sessionId, turns, {
          model: modelOf(DEFAULT_BACK_MODEL),
        })
        const folder =
          this.home === undefined ? undefined : sessionMoveFolder(this.home, record.thread)
        if (folder !== undefined && existsSync(record.release.file)) {
          const sha = createHash('sha256').update(readFileSync(record.release.file)).digest('hex')
          rememberMerged(folder, sha)
        }
        this.records.delete(sessionId)
        this.emit()
        await this.removeRecordFile(sessionId)
        await this.reopenLocal(sessionId)
        return { ok: true, newTurns: merged.newTurns, appended: merged.appended }
      } catch (error) {
        const message =
          error instanceof DshSessionError
            ? error.message
            : `the turns could not be added here: ${messageOf(error)}`
        return { ok: false, message }
      }
    })
  }

  private loadRecords(): void {
    const dir = this.root
    if (dir === undefined || !existsSync(dir)) return
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const path = join(dir, entry.name)
      if (entry.isDirectory()) {
        rmSync(join(path, 'prepared'), { recursive: true, force: true })
        rmSync(join(path, 'workspace.bundle'), { force: true })
        continue
      }
      if (!entry.name.endsWith('.json')) continue
      try {
        const parsed = JSON.parse(readFileSync(path, 'utf8')) as Partial<CloudRecordView>
        if (
          parsed.version === 1 &&
          typeof parsed.sessionId === 'string' &&
          typeof parsed.thread === 'string' &&
          parsed.box !== undefined &&
          Array.isArray(parsed.entries) &&
          typeof parsed.updatedAt === 'number'
        ) {
          this.records.set(parsed.sessionId, parsed as CloudRecordView)
        }
      } catch {
        // An unreadable record is ignored; the session stays local and movable.
      }
    }
  }

  private persistRecord(record: CloudRecordView): Promise<void> {
    const root = this.root
    if (root === undefined) return Promise.resolve()
    const previous = this.writes.get(record.sessionId) ?? Promise.resolve()
    const next = previous
      .catch(() => {})
      .then(async () => {
        await mkdir(root, { recursive: true })
        const file = join(root, `${record.sessionId}.json`)
        const temp = `${file}.${String(process.pid)}.${randomUUID()}.tmp`
        await writeFile(temp, `${JSON.stringify(record, null, 2)}\n`)
        await rename(temp, file)
      })
    const tail = next.then(
      () => {},
      () => {},
    )
    this.writes.set(record.sessionId, tail)
    void tail.finally(() => {
      if (this.writes.get(record.sessionId) === tail) this.writes.delete(record.sessionId)
    })
    return next
  }

  private async removeRecordFile(sessionId: string): Promise<void> {
    const root = this.root
    if (root !== undefined) {
      const pending = this.writes.get(sessionId)
      if (pending !== undefined) await pending
      await rm(join(root, `${sessionId}.json`), { force: true })
    }
    const dir = this.prepareDir(sessionId)
    if (dir !== undefined) rmSync(dir, { recursive: true, force: true })
  }

  private stopWatch(sessionId: string): void {
    const watch = this.watches.get(sessionId)
    if (watch !== undefined) watch.abort.abort()
  }

  private startWatch(record: CloudRecordView): void {
    this.stopWatch(record.sessionId)
    const creds = this.credentials()
    if (!creds.ok) {
      const updated: CloudRecordView = {
        ...record,
        status: 'watch-refused',
        watchError: creds.error,
        updatedAt: Date.now(),
      }
      this.records.set(record.sessionId, updated)
      this.emit()
      void this.persistRecord(updated)
      return
    }
    const abort = new AbortController()
    const target: SendTarget = {
      base: record.base,
      boxId: record.box.id,
      thread: record.thread,
      headers: { authorization: `Bearer ${creds.token}` },
      fetch: (url, init) => fetch(url, init),
    }
    let done: Promise<void>
    done = (async () => {
      let ended: Awaited<ReturnType<typeof watchBox>> | undefined
      for (let attempt = 0; attempt < 15; attempt += 1) {
        ended = await watchBox(target, {
          ...(record.lastEventId === undefined ? {} : { after: record.lastEventId }),
          signal: abort.signal,
          retryMs: 2000,
          onEvent: (event) => {
            this.onWatchEvent(record.sessionId, event)
          },
        })
        if (abort.signal.aborted || ended.reason !== 'refused') break
        if (ended.status !== 502 && ended.status !== 503 && ended.status !== 504) break
        await new Promise<void>((resolve) => {
          const timer = setTimeout(resolve, 2000)
          abort.signal.addEventListener(
            'abort',
            () => {
              clearTimeout(timer)
              resolve()
            },
            { once: true },
          )
        })
      }
      if (ended === undefined) return
      if (this.disposed || abort.signal.aborted) return
      const current = this.records.get(record.sessionId)
      if (current === undefined || current.lease !== 'box') return
      if (ended.reason === 'refused') {
        const updated: CloudRecordView = {
          ...current,
          status: 'watch-refused',
          watchError: `The box refused the watch (${String(ended.status)}): ${ended.message}`,
          updatedAt: Date.now(),
        }
        this.records.set(record.sessionId, updated)
        this.emit()
        await this.persistRecord(updated)
      } else if (ended.reason === 'ended') {
        const updated: CloudRecordView = {
          ...current,
          status: 'watch-stopped',
          updatedAt: Date.now(),
        }
        this.records.set(record.sessionId, updated)
        this.emit()
        await this.persistRecord(updated)
      }
    })()
      .catch((error: unknown) => {
        if (this.disposed || abort.signal.aborted) return
        const current = this.records.get(record.sessionId)
        if (current === undefined || current.lease !== 'box') return
        const updated: CloudRecordView = {
          ...current,
          status: 'watch-refused',
          watchError: `The box refused the watch (0): ${messageOf(error)}`,
          updatedAt: Date.now(),
        }
        this.records.set(record.sessionId, updated)
        this.emit()
        void this.persistRecord(updated)
      })
      .finally(() => {
        if (this.watches.get(record.sessionId)?.done === done) this.watches.delete(record.sessionId)
      })
    this.watches.set(record.sessionId, { abort, done })
  }

  private onWatchEvent(sessionId: string, event: BoxEvent): void {
    const record = this.records.get(sessionId)
    if (record === undefined || record.lease !== 'box') return
    if (event.event === 'presence') {
      const viewers =
        typeof event.data === 'object' && event.data !== null
          ? (event.data as { viewers?: unknown }).viewers
          : undefined
      const updated: CloudRecordView = {
        ...record,
        ...(typeof viewers === 'number' ? { watchers: viewers } : {}),
        updatedAt: Date.now(),
      }
      this.records.set(sessionId, updated)
      this.emit()
      void this.persistRecord(updated)
      return
    }
    if (event.event !== 'entry') return
    const entry: CloudEntry = {
      event: 'entry',
      ...(event.id === undefined ? {} : { id: event.id }),
      summary: summariseBoxEvent(event.data),
      at: Date.now(),
    }
    const updated: CloudRecordView = {
      ...record,
      entries: capEntries([...record.entries, entry]),
      ...(event.id === undefined ? {} : { lastEventId: event.id }),
      updatedAt: Date.now(),
    }
    this.records.set(sessionId, updated)
    this.emit()
    void this.persistRecord(updated)
  }

  private emit(): void {
    for (const listener of [...this.listeners]) listener()
  }
}
