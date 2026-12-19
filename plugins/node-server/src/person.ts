/**
 * Who is attached to this app, as the box's gate tells it (WebBoxes spec 039): the gate in front of a hosted box sets `x-webbox-person` (the account id),
 * `x-webbox-name` (their name, base64url) and `x-webbox-level` (1 watch, 2 prompt, 3 deploy, 4 admin) on every request and upgrade it passes, after it has
 * dropped any such header the client sent. This file turns those headers into one `Person` and decides, in one place, what a person of that level may do to the
 * app: at the watch level every change is refused, every read and every live stream stays open.
 *
 * No `x-webbox-level` means the app is not behind such a gate (a laptop, a server of its own): `personOf` returns nothing and the Host behaves as it always did,
 * one local person at full level. The level is never taken from a message body or a query: only the header, which the gate owns.
 */
import { AsyncLocalStorage } from 'node:async_hooks'
import type { IncomingHttpHeaders } from 'node:http'

/** The lowest level: reads everything, changes nothing. */
export const WATCH_LEVEL = 1
/** The path the gate asks to learn that this Host enforces levels; answered before any other rule, for everyone. */
export const LEVELS_PATH = '/__webbox/levels'

export interface Person {
  /** The account id the gate vouches for; absent when the gate knew a level but not who (a session whose person cookie is gone). */
  readonly id: string | undefined
  readonly name: string | undefined
  /** 1 watch, 2 prompt, 3 deploy, 4 admin: the person's box level at the gate. */
  readonly level: number
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/u
const first = (value: string | string[] | undefined): string | undefined => (Array.isArray(value) ? value[0] : value)

/** The person of a request, or undefined when it did not come through a gate that says who people are. */
export function personOf(headers: IncomingHttpHeaders): Person | undefined {
  const level = Number(first(headers['x-webbox-level']))
  if (!Number.isInteger(level) || level < 1 || level > 4) return undefined
  const id = first(headers['x-webbox-person'])
  let name: string | undefined
  try {
    const raw = first(headers['x-webbox-name'])
    name = raw ? Buffer.from(raw, 'base64url').toString('utf8').slice(0, 80) || undefined : undefined
  } catch {
    name = undefined
  }
  return { id: id && UUID.test(id) ? id : undefined, name, level }
}

/** The person whose request is being served, for any code that runs because of it (a route, a tool, a stream); undefined for a local person. */
// One store per process, whichever copy of this module a plugin loaded (the package's built entry or its source): the request is run in it once.
const STORE_KEY = Symbol.for('@acryldev/node-server/person')
const holder = globalThis as { [STORE_KEY]?: AsyncLocalStorage<Person> }
const store = (holder[STORE_KEY] ??= new AsyncLocalStorage<Person>())
export const currentPerson = (): Person | undefined => store.getStore()
export const runAs = <T>(person: Person | undefined, work: () => T): T => (person === undefined ? work() : store.run(person, work))

/**
 * Requests that read although they are POSTs: the Host's remote calls are POSTs of every kind (`/api/session/list` reads, `/api/session/create` writes), so a
 * method alone cannot tell. The last path segment names the read; a verb not here is a write at the watch level, so a call this list has not met fails
 * closed, with a message, and is added here once someone has looked at it.
 */
const READ_VERBS = new Set([
  'list', 'get', 'catalog', 'describe', 'modelCatalog', 'read', 'tree', 'entry', 'status', 'diff', 'log', 'search', 'repo', 'checks', 'brief', 'capabilities',
  'agent-status', 'shared', 'state', 'summary', 'stats', 'outline', 'info', 'projects',
])
/** The page driver of the agent (the door): a person's page that answers it is acted upon, which a watcher's is not to be. Refused at the watch level whatever the method. */
const DOOR = /^\/api\/(acryl-)?door\/(channel|call)(\/|$)/u
/**
 * GET requests that act: they start, fetch or create something although they are GETs (audited in the frame, the workspace, the agent panel and the DSH routes the
 * Host mounts on 2026-12-14; every other GET reads). `git/remote?fetch=1` runs `git fetch`; the others open a file in an app, host a presentation, mint a frame token or
 * capture a snapshot. Refused at the watch level.
 */
const GET_THAT_ACTS = /(\.(open|host)|\/token\/new|\/snapshot\/capture)$/u
const GIT_REMOTE = /^\/api\/acryl-blends-frame\/git\/remote$/u
/**
 * The WebSockets a watcher may open, by exact path: the DSH gateway's multiplexed streams (the live session, job, workspace and settings feeds; the sessions' writes are the
 * POST calls above, the mux only opens feeds), the state plugin's key subscriptions (`sub` and `unsub` only) and a terminal's output-only stream
 * (`/api/acryl-workspace/pty/watch`, which ignores what is sent up). Every other socket is refused at the watch level: the
 * terminal's keystrokes (`/api/acryl-workspace/pty/stream`), the agent panel's `run/ws` (it starts an agent run), the door's channel, and any socket an app of its own opens.
 */
const READ_SOCKETS = new Set(['/api/remote.mux', '/api/state/ws', '/api/acryl-workspace/pty/watch'])

/** The query of a request target, for the one rule that needs it. */
const searchOf = (target: string | undefined): URLSearchParams => {
  try {
    return new URL(target ?? '/', 'http://host.invalid').searchParams
  } catch {
    return new URLSearchParams()
  }
}

/** The path alone, without a query: a rule that reads the path never reads a query, which the client writes. */
const pathOf = (target: string | undefined): string => {
  if (target === undefined) return '/'
  try {
    return new URL(target, 'http://host.invalid').pathname
  } catch {
    return '/'
  }
}

/**
 * Files a watcher does not read (WebBoxes spec 039, decided 2026-12-14): a box's secrets kept as files, the same kinds the WebBoxes MCP file tools never
 * reach. A watcher reads every other file. Matched on the file's own name, in any folder.
 */
const SECRET_FILE = /^(\.env(\..*)?|.*\.(pem|key|p12|pfx|keystore|jks)|id_(rsa|dsa|ecdsa|ed25519)(\.pub)?|\.npmrc|\.netrc|\.pgpass|credentials(\.json)?|secrets?\.(json|ya?ml|toml))$/iu
/** The workspace's file reads, whose `file` query names the file. */
const FILE_READS = /^\/api\/acryl-workspace\/files\/(read|entry)$/u
/** The workspace's per-file diff, whose `file` query names the file. */
const GIT_DIFF = /^\/api\/acryl-workspace\/git\/diff$/u
/**
 * POST paths that write even though their last segment looks like a read verb: a watcher may look at the project list, a brief or an agent's
 * status with GET, never change them with POST. (files/entry renames or deletes a file; left open, a watcher could rename a .env to a plain name
 * and read it.)
 */
const WATCH_REFUSED_POST = new Set([
  '/api/acryl-workspace/files/entry',
  '/api/acryl-workspace/projects',
  '/api/acryl-workspace/brief',
  '/api/acryl-workspace/agent-status',
])

/** Whether a file, by its path in the workspace, is one a watcher does not read. */
export function isSecretFile(file: string): boolean {
  const parts = file.split(/[\\/]+/u).filter(part => part !== '' && part !== '.')
  const name = parts.at(-1) ?? ''
  return SECRET_FILE.test(name)
}

/** Whether the request names a secret file in its `file` query. */
function secretFileQuery(path: string, target: string | undefined): boolean {
  return (FILE_READS.test(path) || GIT_DIFF.test(path)) && isSecretFile(searchOf(target).get('file') ?? '')
}

/** Whether a person of this level may make this request. Today only the watch level is limited: everything above it is as before. */
export function mayRequest(person: Person, method: string, target: string | undefined): boolean {
  if (person.level > WATCH_LEVEL) return true
  const path = pathOf(target)
  if (DOOR.test(path)) return false
  const verb = method.toUpperCase()
  if (verb === 'GET' || verb === 'HEAD' || verb === 'OPTIONS') {
    if (GET_THAT_ACTS.test(path)) return false
    if (secretFileQuery(path, target)) return false
    // the one GET that acts by a query: the remote's state is read, `fetch=1` also fetches it
    return !(GIT_REMOTE.test(path) && searchOf(target).get('fetch') === '1')
  }
  if (WATCH_REFUSED_POST.has(path)) return false
  return READ_VERBS.has(path.slice(path.lastIndexOf('/') + 1))
}

/** Whether a person of this level may open this WebSocket: at the watch level only the read sockets (`READ_SOCKETS`), by exact path; everything else is refused. */
export function mayUpgrade(person: Person, target: string | undefined): boolean {
  return person.level > WATCH_LEVEL || READ_SOCKETS.has(pathOf(target))
}

const WATCH_MESSAGE = 'You can watch this box but not change it. Changing it needs the Prompt level; ask the owner.'
const SECRET_MESSAGE = 'This file holds secrets: watchers of this box do not read it. Reading it needs the Prompt level; ask the owner.'

/**
 * The answer to a refused change. The page's RPC client turns any non-200 answer into "transport failure ... HTTP 403", which hides the reason; it shows a message only for
 * the Host's own error envelope, so a refused call of the Host's remote protocol (a POST carrying `{ type: 'client-request', rpcId, ... }`) is answered with that envelope,
 * `{ type: 'server-response', rpcId, result: { ok: false, error: { code: 'watch_only', message, details: {} } } }`, status 200. Anything else (a GET, a body that is not that
 * call, one too large) gets a plain 403 with the message.
 */
export async function refusal(request: Request): Promise<Response> {
  const headers = { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-webbox-refused': 'watch' }
  const secret = secretFileQuery(pathOf(request.url), request.url)
  const error = secret ? { code: 'watch_secret', message: SECRET_MESSAGE } : { code: 'watch_only', message: WATCH_MESSAGE }
  if (request.method === 'POST' && Number(request.headers.get('content-length') ?? 0) <= 262_144) {
    try {
      const call = (await request.json()) as { type?: unknown; rpcId?: unknown }
      if (call !== null && typeof call === 'object' && call.type === 'client-request' && typeof call.rpcId === 'string')
        return new Response(JSON.stringify({ type: 'server-response', rpcId: call.rpcId, result: { ok: false, error: { ...error, details: {} } } }), { status: 200, headers })
    } catch {
      // not that call: the plain refusal below
    }
  }
  return new Response(JSON.stringify({ error, message: error.message }), { status: 403, headers })
}


const SECRET_PATH_KEYS = ['path', 'file', 'oldPath', 'display', 'absolutePath', 'filePath', 'dir'] as const
const SECRET_STRING_ARRAYS = new Set(['files', 'paths'])
const SECRET_NAME_ARRAYS = new Set(['entries', 'files'])

function isRecordValue(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function recordNamesSecretFile(record: Record<string, unknown>): boolean {
  for (const key of SECRET_PATH_KEYS) {
    const value = record[key]
    if (typeof value === 'string' && value !== '' && isSecretFile(value)) return true
  }
  return false
}

interface RemovedChangedFile {
  readonly added: number
  readonly deleted: number
}

/** One JSON value cleaned for a watcher: secret file paths are dropped from collections, and a response about one secret file is refused. */
export interface WatcherJsonFilter {
  readonly value: unknown
  /** True when the response describes a secret file's content (a diff, a read, file metadata) and must be refused as a whole. */
  readonly secret: boolean
}

function filterArray(items: readonly unknown[], key: string): { value: unknown[]; secret: boolean; removed: RemovedChangedFile[] } {
  const kept: unknown[] = []
  const removed: RemovedChangedFile[] = []
  for (const item of items) {
    if (typeof item === 'string') {
      if (SECRET_STRING_ARRAYS.has(key) && isSecretFile(item)) continue
      kept.push(item)
      continue
    }
    if (Array.isArray(item)) {
      const nested = filterArray(item, key)
      if (nested.secret) return { value: [], secret: true, removed }
      kept.push(nested.value)
      continue
    }
    if (isRecordValue(item)) {
      const named = recordNamesSecretFile(item) || (SECRET_NAME_ARRAYS.has(key) && typeof item.name === 'string' && isSecretFile(item.name))
      if (named) {
        if (key === 'files' && typeof item.added === 'number' && typeof item.deleted === 'number') removed.push({ added: item.added, deleted: item.deleted })
        continue
      }
      const nested = filterObject(item)
      if (nested.secret) return { value: [], secret: true, removed }
      kept.push(nested.value)
      continue
    }
    kept.push(item)
  }
  return { value: kept, secret: false, removed }
}

function filterObject(record: Record<string, unknown>): { value: Record<string, unknown>; secret: boolean } {
  if (recordNamesSecretFile(record)) return { value: {}, secret: true }
  const kept: Record<string, unknown> = {}
  let removedFiles: RemovedChangedFile[] | undefined
  for (const [key, value] of Object.entries(record)) {
    if (Array.isArray(value)) {
      const nested = filterArray(value, key)
      if (nested.secret) return { value: {}, secret: true }
      kept[key] = nested.value
      if (key === 'files' && nested.removed.length > 0) removedFiles = nested.removed
    } else if (isRecordValue(value)) {
      const nested = filterObject(value)
      if (nested.secret) return { value: {}, secret: true }
      kept[key] = nested.value
    } else {
      kept[key] = value
    }
  }
  if (removedFiles !== undefined && typeof record.total === 'number' && Number.isSafeInteger(record.total)) {
    kept.total = Math.max(0, record.total - removedFiles.length)
    if (typeof record.added === 'number') kept.added = Math.max(0, record.added - removedFiles.reduce((sum, file) => sum + file.added, 0))
    if (typeof record.deleted === 'number') kept.deleted = Math.max(0, record.deleted - removedFiles.reduce((sum, file) => sum + file.deleted, 0))
  }
  return { value: kept, secret: false }
}

/**
 * Clean one JSON response before a watcher-level person receives it. Secret file entries are dropped from every diff, search, status, tree,
 * changes summary, chat-save or RPC list (including the entries' content), and a response describing one secret file (a diff or read) is marked
 * secret so the caller refuses it. Prompt-level and local persons are never filtered.
 */
export function filterWatcherJson(value: unknown): WatcherJsonFilter {
  if (Array.isArray(value)) {
    const { value: filtered, secret } = filterArray(value, '')
    return { value: filtered, secret }
  }
  if (isRecordValue(value)) return filterObject(value)
  return { value, secret: false }
}

/** The plain 403 a watcher gets when a response describes a secret file's content. */
export const SECRET_REFUSAL = {
  status: 403,
  headers: {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    'x-webbox-refused': 'watch',
  },
  body: JSON.stringify({ error: { code: 'watch_secret', message: SECRET_MESSAGE }, message: SECRET_MESSAGE }),
} as const

/** A 403 Response for a secret file's content refused to a watcher. */
export function secretRefusal(): Response {
  return new Response(SECRET_REFUSAL.body, { status: SECRET_REFUSAL.status, headers: SECRET_REFUSAL.headers })
}

/**
 * Filter a Fetch response for a watcher-level person: JSON responses have secret file entries removed, and a response describing a secret file
 * itself becomes the 403 secret refusal. Non-JSON and already encoded responses pass unchanged.
 */
export async function filterWatcherResponse(response: Response): Promise<Response> {
  const type = response.headers.get('content-type') ?? ''
  if (!/^application\/(?:json|[^;]+\+json)(?:;|$)/iu.test(type.trim())) return response
  if (response.headers.get('content-encoding') !== null) return response
  let text: string
  try {
    text = await response.text()
  } catch {
    return response
  }
  let parsed: unknown
  try {
    parsed = JSON.parse(text) as unknown
  } catch {
    const headers = new Headers(response.headers)
    headers.delete('content-length')
    return new Response(text, { status: response.status, statusText: response.statusText, headers })
  }
  const filtered = filterWatcherJson(parsed)
  if (filtered.secret) return secretRefusal()
  const headers = new Headers(response.headers)
  headers.delete('content-length')
  headers.delete('etag')
  headers.delete('content-encoding')
  return new Response(JSON.stringify(filtered.value), { status: response.status, statusText: response.statusText, headers })
}
