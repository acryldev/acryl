/**
 * Preflight before `acryl cloud send` uploads anything: the token is accepted and may write, the box exists and this token
 * reaches it, the box's agent is on the durable engine, and a model key is set. Uses the existing WebBoxes MCP route (/mcp)
 * tools `whoami`, `box_get` and `box_model_key_get`; no new platform route is needed. The token is only the Authorization
 * header and every server sentence is redacted of it; the failure messages are single actionable sentences.
 * The box engine compatibility check uses the platform's session engine route (GET /api/webboxes/<id>/sessions/engine)
 * when it exists, reading its wrapped `{ engine: { documents, schema } }` answer (a bare engine object is also accepted),
 * and skips silently when that route answers 404, `{ engine: null }`, or an unreadable body. A later `box_get` field would
 * let the same check run with the other setup reads; until then cli.ts also turns the import's newer_session refusal into one sentence.
 */

import { DatabaseSync } from 'node:sqlite'
import { redactToken } from './auth.ts'
import { TOKEN_URL } from './config.ts'

export interface BoxPreflightTarget {
  readonly base: string
  readonly boxId: string
  readonly token: string
  /** The file the token is read from or saved in, named in token failure sentences. */
  readonly tokenFile: string
  readonly fetch: (url: string, init?: RequestInit) => Promise<Response>
}

export type BoxPreflight = { readonly ok: true } | { readonly ok: false; readonly message: string }

type FailureKind = 'network' | 'http' | 'tool'

class McpCallError extends Error {
  readonly kind: FailureKind
  readonly status: number | undefined

  constructor(kind: FailureKind, status: number | undefined, message: string) {
    super(message)
    this.kind = kind
    this.status = status
  }
}

const parseBody = (text: string): unknown => {
  const trimmed = text.trim()
  if (trimmed === '') return {}
  if (trimmed.startsWith('{')) return JSON.parse(trimmed) as unknown
  for (const line of trimmed.split(/\r?\n/)) {
    if (!line.startsWith('data:')) continue
    const payload = line.slice(5).trim()
    if (payload !== '' && payload !== '[DONE]') {
      try {
        return JSON.parse(payload) as unknown
      } catch {
        // Try the next data line.
      }
    }
  }
  throw new Error('The server answered with something that is not JSON.')
}

const sentenceOf = (body: unknown, fallback: string): string => {
  if (typeof body === 'object' && body !== null) {
    const record = body as { message?: unknown; error?: unknown }
    if (typeof record.message === 'string' && record.message !== '') return record.message
    if (typeof record.error === 'string' && record.error !== '') return record.error
  }
  return fallback
}

const contentText = (record: { content?: unknown }): string =>
  Array.isArray(record.content)
    ? record.content
        .flatMap((part) =>
          typeof part === 'object' &&
          part !== null &&
          typeof (part as { text?: unknown }).text === 'string'
            ? [(part as { text: string }).text]
            : [],
        )
        .join('')
    : ''

class BoxMcp {
  private readonly base: string
  private readonly token: string
  private readonly fetchImpl: (url: string, init?: RequestInit) => Promise<Response>
  private sessionId: string | undefined
  private nextId = 0
  private initialized: Promise<void> | undefined

  constructor(target: Pick<BoxPreflightTarget, 'base' | 'token' | 'fetch'>) {
    this.base = target.base
    this.token = target.token
    this.fetchImpl = target.fetch
  }

  private async post(payload: Record<string, unknown>): Promise<unknown> {
    let response: Response
    try {
      response = await this.fetchImpl(`${this.base.replace(/\/+$/, '')}/mcp`, {
        method: 'POST',
        headers: {
          authorization: `Bearer ${this.token}`,
          'content-type': 'application/json',
          accept: 'application/json, text/event-stream',
          ...(this.sessionId === undefined ? {} : { 'mcp-session-id': this.sessionId }),
        },
        body: JSON.stringify(payload),
      })
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      throw new McpCallError('network', undefined, redactToken(message, this.token))
    }
    const session = response.headers.get('mcp-session-id')
    if (session !== null && session !== '') this.sessionId = session
    const text = await response.text().catch(() => '')
    if (!response.ok) {
      let parsed: unknown
      try {
        parsed = text.trim() === '' ? undefined : (JSON.parse(text) as unknown)
      } catch {
        parsed = undefined
      }
      const fallback =
        response.status === 401
          ? 'A valid WebBoxes access token is needed.'
          : `The server answered ${String(response.status)}.`
      throw new McpCallError('http', response.status, redactToken(sentenceOf(parsed, fallback), this.token))
    }
    try {
      return parseBody(text)
    } catch (error) {
      throw new McpCallError(
        'http',
        response.status,
        redactToken(error instanceof Error ? error.message : String(error), this.token),
      )
    }
  }

  private initialize(): Promise<void> {
    this.initialized ??= (async () => {
      const answer = await this.post({
        jsonrpc: '2.0',
        id: ++this.nextId,
        method: 'initialize',
        params: {
          protocolVersion: '2025-03-26',
          capabilities: {},
          clientInfo: { name: 'acryl', version: '0.1.0' },
        },
      })
      if (typeof answer === 'object' && answer !== null && 'error' in answer) {
        const message = sentenceOf(
          (answer as { error?: unknown }).error,
          'The WebBoxes server could not be initialized.',
        )
        throw new McpCallError('tool', undefined, redactToken(message, this.token))
      }
      await this.post({ jsonrpc: '2.0', method: 'notifications/initialized' })
    })()
    return this.initialized
  }

  async callTool(name: string, args: Record<string, unknown>): Promise<Record<string, unknown>> {
    await this.initialize()
    const answer = await this.post({
      jsonrpc: '2.0',
      id: ++this.nextId,
      method: 'tools/call',
      params: { name, arguments: args },
    })
    if (typeof answer !== 'object' || answer === null)
      throw new McpCallError('http', undefined, 'The WebBoxes server answered nothing.')
    if ('error' in answer) {
      const message = sentenceOf(
        (answer as { error?: unknown }).error,
        `The WebBoxes call ${name} failed.`,
      )
      throw new McpCallError('tool', undefined, redactToken(message, this.token))
    }
    const result = (answer as { result?: unknown }).result
    if (typeof result !== 'object' || result === null)
      throw new McpCallError('http', undefined, `The WebBoxes call ${name} returned no result.`)
    const record = result as { content?: unknown; structuredContent?: unknown; isError?: unknown }
    if (record.isError === true) {
      const text = contentText(record)
      throw new McpCallError(
        'tool',
        undefined,
        redactToken(text === '' ? `The WebBoxes call ${name} was refused.` : text, this.token),
      )
    }
    if (typeof record.structuredContent === 'object' && record.structuredContent !== null)
      return record.structuredContent as Record<string, unknown>
    const text = contentText(record)
    if (text === '')
      throw new McpCallError('tool', undefined, `The WebBoxes call ${name} returned no content.`)
    try {
      const parsed: unknown = JSON.parse(text)
      if (typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed))
        return parsed as Record<string, unknown>
    } catch {
      // Fall through to the redacted server sentence.
    }
    throw new McpCallError('tool', undefined, redactToken(text, this.token))
  }
}

const tokenRefused = (tokenFile: string): string =>
  `The WebBoxes access token was refused: make a live token with write access at ${TOKEN_URL}, then set WEBBOXES_TOKEN or save it in ${tokenFile} and send again.`

const tokenCannotWrite = (tokenFile: string): string =>
  `This WebBoxes token cannot write: make one with write access at ${TOKEN_URL}, then set WEBBOXES_TOKEN or save it in ${tokenFile} and send again.`

const tokenUnchecked = (base: string): string =>
  `Could not check the WebBoxes access token at ${base}: check the network or WEBBOXES_URL and send again.`

const boxNotReached = (boxId: string): string =>
  `Box ${boxId} does not exist or this token cannot reach it: check the box id on webboxes.ai, or make a token that reaches it at ${TOKEN_URL}, and send again.`

const boxUnchecked = (boxId: string, base: string): string =>
  `Could not check box ${boxId} at ${base}: check the box id on webboxes.ai, the network or WEBBOXES_URL and send again.`

const boxNotDurable = (boxId: string): string =>
  `Box ${boxId} is not on the durable agent: on its box page at webboxes.ai choose Durable under Agent engine and send again.`

const boxModelKeyMissing = (boxId: string): string =>
  `Box ${boxId} has no model key: add one on its box page or in the organization's Settings under Models at webboxes.ai and send again.`

const boxModelKeyUnchecked = (boxId: string): string =>
  `Could not check box ${boxId}'s model key: check the box page at webboxes.ai and the network and send again.`

/** The one sentence for an engine older than the session (also used when the import refuses with newer_session). */
export const ENGINE_OLDER_MESSAGE =
  "This box's engine is older than your session; update the box (Update from GitHub, or restart after the next platform deploy) and send again."

interface EngineVersions {
  readonly schema: number
  readonly documents: Readonly<Record<string, number>>
}

/** The local durable session file's schema version and newest stored version per document kind. */
function sessionEngineVersions(file: string): EngineVersions {
  const db = new DatabaseSync(file, { readOnly: true })
  try {
    const schemaRow = db.prepare('SELECT version FROM durable_schema').get() as { readonly version?: unknown } | undefined
    const schema = Number(schemaRow?.version)
    const documents: Record<string, number> = {}
    const rows = db
      .prepare(
        'SELECT d.kind AS kind, MAX(r.version) AS version FROM documents d JOIN document_revisions r ON r.document_id = d.id GROUP BY d.kind',
      )
      .all() as Array<{ readonly kind?: unknown; readonly version?: unknown }>
    for (const row of rows) {
      if (typeof row.kind !== 'string') continue
      const version = Number(row.version)
      if (Number.isFinite(version)) documents[row.kind] = version
    }
    return { schema, documents }
  } finally {
    db.close()
  }
}

/**
 * Check the box engine against a prepared durable session through the session engine route. Refuses when the box's schema
 * differs or any local document kind is newer than the box reads; skips silently when the route is not there yet (404),
 * answers `{ engine: null }`, or cannot be read, leaving the import's own newer_session refusal as the backstop.
 */
export async function preflightBoxEngine(target: BoxPreflightTarget, sessionFile: string): Promise<BoxPreflight> {
  let response: Response
  try {
    response = await target.fetch(
      `${target.base.replace(/\/+$/, '')}/api/webboxes/${encodeURIComponent(target.boxId)}/sessions/engine`,
      { method: 'GET', headers: { authorization: `Bearer ${target.token}` } },
    )
  } catch {
    return { ok: true }
  }
  if (response.status === 404 || !response.ok) return { ok: true }
  let body: unknown
  try {
    body = await response.json()
  } catch {
    return { ok: true }
  }
  if (body === null || body === undefined || typeof body !== 'object' || Array.isArray(body))
    return { ok: true }
  const wrapper = body as { readonly engine?: unknown }
  const engine = 'engine' in wrapper ? wrapper.engine : body
  if (engine === null || engine === undefined || typeof engine !== 'object' || Array.isArray(engine))
    return { ok: true }
  const record = engine as { readonly documents?: unknown; readonly schema?: unknown }
  if (
    typeof record.schema !== 'number' ||
    typeof record.documents !== 'object' ||
    record.documents === null ||
    Array.isArray(record.documents)
  )
    return { ok: true }
  let local: EngineVersions
  try {
    local = sessionEngineVersions(sessionFile)
  } catch {
    return { ok: true }
  }
  if (local.schema !== record.schema) return { ok: false, message: ENGINE_OLDER_MESSAGE }
  const boxDocuments = record.documents as Readonly<Record<string, unknown>>
  for (const [kind, version] of Object.entries(local.documents)) {
    const boxReads = boxDocuments[kind]
    if (typeof boxReads === 'number' && version > boxReads) return { ok: false, message: ENGINE_OLDER_MESSAGE }
  }
  return { ok: true }
}

/** Check the send setup in order, before any session bytes or workspace bundle leave this computer. */
export async function preflightBoxSend(target: BoxPreflightTarget): Promise<BoxPreflight> {
  const mcp = new BoxMcp(target)

  let whoami: Record<string, unknown>
  try {
    whoami = await mcp.callTool('whoami', {})
  } catch (error) {
    if (error instanceof McpCallError) {
      if (error.kind === 'network') return { ok: false, message: tokenUnchecked(target.base) }
      if (error.kind === 'tool' || error.status === 401)
        return { ok: false, message: tokenRefused(target.tokenFile) }
      return { ok: false, message: tokenUnchecked(target.base) }
    }
    throw error
  }
  const level = typeof whoami.level === 'string' ? whoami.level : 'read'
  if (level !== 'write' && level !== 'full')
    return { ok: false, message: tokenCannotWrite(target.tokenFile) }

  let box: Record<string, unknown>
  try {
    box = await mcp.callTool('box_get', { box_id: target.boxId })
  } catch (error) {
    if (error instanceof McpCallError) {
      if (error.status === 401) return { ok: false, message: tokenRefused(target.tokenFile) }
      if (error.kind === 'tool') return { ok: false, message: boxNotReached(target.boxId) }
      if (error.kind === 'network')
        return { ok: false, message: boxUnchecked(target.boxId, target.base) }
      return { ok: false, message: boxNotReached(target.boxId) }
    }
    throw error
  }
  if (box.engine !== 'durable') return { ok: false, message: boxNotDurable(target.boxId) }

  let modelKey: Record<string, unknown>
  try {
    modelKey = await mcp.callTool('box_model_key_get', { box_id: target.boxId })
  } catch (error) {
    if (error instanceof McpCallError) {
      if (error.status === 401) return { ok: false, message: tokenRefused(target.tokenFile) }
      return { ok: false, message: boxModelKeyUnchecked(target.boxId) }
    }
    throw error
  }
  if (modelKey.in_use !== 'this box' && modelKey.in_use !== 'organization')
    return { ok: false, message: boxModelKeyMissing(target.boxId) }

  return { ok: true }
}
