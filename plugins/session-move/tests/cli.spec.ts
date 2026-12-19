import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createServer, type IncomingMessage, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { Context } from '@deepseek-ai/cordis'
import { type SessionEvent, SessionId, SessionSeq } from '@deepseek-ai/dsh-session'
import { JsonlSessionPersistence } from '@deepseek-ai/dsh-session-persistence-jsonl'
import { afterEach, describe, expect, test } from 'vitest'
import { type CliIo, runCli } from '../src/cli.ts'
import { writeDurableSession } from '../src/durable-session.ts'
import { type PlannedTurn, planMove } from '../src/plan.ts'
// @ts-expect-error a plain .mjs copy of the box's own check, without types
import { checkSession, findKey, schemaOf } from './box-session-move.mjs'

const TOKEN = 'wbx_pat_TESTTOKEN0123456789abcdef'
const BOX = 'b0000000-0000-4000-8000-000000000001'
const MODEL = { provider: 'deepseek', modelId: 'deepseek-flash' }
const KEY = `sk-${'a1B2c3D4e5'.repeat(3)}`

const cleanup: Array<() => Promise<void> | void> = []
afterEach(async () => {
  for (const step of cleanup.splice(0).reverse()) await step()
})
const temp = (name: string): string => {
  const folder = mkdtempSync(join(tmpdir(), `session-move-cli-${name}-`))
  cleanup.push(() => rmSync(folder, { recursive: true, force: true }))
  return folder
}

interface Handle {
  read(): Promise<{ events: readonly SessionEvent[] }>
  append(events: readonly SessionEvent[]): Promise<void>
  flush(): Promise<void>
  close(): Promise<void>
}
interface Persistence {
  create(header: never): Promise<Handle>
  open(id: SessionId, access: 'read' | 'write'): Promise<Handle>
}

async function withPersistence<T>(
  root: string,
  use: (persistence: Persistence) => Promise<T>,
): Promise<T> {
  const ctx = new Context()
  await ctx.plugin(JsonlSessionPersistence, { root, compression: 'zstd' })
  try {
    return await use((ctx as unknown as { sessionPersistence: Persistence }).sessionPersistence)
  } finally {
    await ctx.fiber.dispose()
  }
}

type Row = [string, Record<string, unknown>, unknown?, unknown?]
const say = (
  text: string,
  role: 'user' | 'assistant',
  source: object,
): Record<string, unknown> => ({
  id: `${role}-${text.length}`,
  role,
  content: [{ type: 'text', text }],
  source,
})
const finished = (prompt = 'hi'): Row[] => [
  ['turn/start', { turn: 1 }],
  ['user/message', say(prompt, 'user', { kind: 'user' }), 'append'],
  ['step/start', { turn: 1, step: 1 }],
  [
    'assistant/message',
    {
      turn: 1,
      step: 1,
      message: say('hello', 'assistant', { kind: 'model', provider: 'p', model: 'm' }),
      stream: [],
    },
    'append',
  ],
  ['step/end', { turn: 1, step: 1 }],
  ['turn/end', { turn: 1, reason: { kind: 'completed' } }],
]

/** One session stored as DSH stores it, and the folder it is in. */
async function seed(root: string, id: string, rows: Row[]): Promise<void> {
  await withPersistence(root, async (persistence) => {
    const handle = await persistence.create({
      version: 4,
      id: SessionId(id),
      createdAt: 1000,
      isSeeded: false,
      cwd: '/no/such/folder',
    } as never)
    await handle.append(
      rows.map(([type, data, op, sources], index) => ({
        type,
        seq: SessionSeq(index),
        time: index + 1,
        data,
        ...(op === undefined ? {} : { surfaceOp: op }),
        ...(sources === undefined ? {} : { sourceEventSeqs: sources }),
      })) as unknown as SessionEvent[],
    )
    await handle.flush()
    await handle.close()
  })
}

async function inputsOf(root: string, id: string): Promise<string[]> {
  return withPersistence(root, async (persistence) => {
    const reader = await persistence.open(SessionId(id), 'read')
    const { events } = await reader.read()
    await reader.close()
    const plan = planMove({
      events: events.map((event) => ({
        seq: Number(event.seq),
        type: event.type,
        data: event.data as Record<string, unknown>,
      })),
    })
    return plan.ok ? plan.turns.map((turn) => turn.input) : ['REFUSED']
  })
}

const turn = (input: string, answer: string): PlannedTurn => ({
  input,
  endedBy: 'completed',
  endsOpen: false,
  steps: [{ blocks: [{ kind: 'text', text: answer }], results: [] }],
})
const planOf = (turns: PlannedTurn[]) => ({
  ok: true as const,
  turns,
  leftHere: {},
  synthesizedResults: 0,
  continueSuggested: false,
  eventsSeen: 0,
  eventsCarried: 0,
  eventsBoundary: 0,
})

interface Seen {
  method: string
  url: string
  authorization: string | undefined
  tool?: string
}

interface EngineVersion {
  readonly documents: Record<string, number>
  readonly schema: number
  readonly image?: string
}

/**
 * A box that answers as WebBoxes does for a moved session: it applies the box's own import check to the uploaded file (tests/box-session-move.mjs), keeps
 * what it received, streams two entries on watch, and releases a copy that holds the turns it was given.
 */
async function fakeBox(
  options: {
    release?: PlannedTurn[]
    refuse?: { status: number; message: string; code?: string }
    /** The lease and released-copy record the platform returns at GET /sessions/<thread>; an import or release updates it. */
    lease?: { owner?: 'box' | 'local' | null; since?: string | null; sentSha256?: string | null; releasedSha256?: string | null; releasedBytes?: number | null }
    notRepeated?: number
    /** Preflight answers from the stand-in WebBoxes MCP route (/mcp). */
    whoamiLevel?: 'read' | 'write' | 'full'
    boxMissing?: boolean
    engine?: 'standard' | 'durable'
    modelKey?: 'this box' | 'organization' | 'none'
    /** The import route answers the box's newer_session refusal. */
    newerSession?: boolean
    /** The newer_session refusal carries the code (default true); false is an older platform answer that drops it. */
    newerSessionCode?: boolean
    /** GET /sessions/engine answer: {engine:null}, null or 'missing' (404) skips; an engine body is compared with the local session. */
    engineVersion?:
      | EngineVersion
      | { readonly engine: EngineVersion | null }
      | null
      | 'missing'
  } = {},
) {
  const folder = temp('box')
  await writeDurableSession(planOf([turn('x', 'y')]), {
    file: join(folder, 'reference.sqlite'),
    model: MODEL,
  })
  const reference = schemaOf(join(folder, 'reference.sqlite'))
  const seen: Seen[] = []
  const received: {
    session?: Buffer
    sessionFile?: string
    workspace?: Buffer
    message?: { messageId: string; content: string }
  } = {}
  const streams: Array<() => void> = []
  const body = (request: IncomingMessage) =>
    new Promise<Buffer>((resolve) => {
      const chunks: Buffer[] = []
      request.on('data', (chunk: Buffer) => chunks.push(chunk))
      request.on('end', () => resolve(Buffer.concat(chunks)))
    })
  const lease = {
    owner: options.lease?.owner ?? null,
    since: options.lease?.since ?? null,
    sentSha256: options.lease?.sentSha256 ?? null,
    releasedSha256: options.lease?.releasedSha256 ?? null,
    releasedBytes: options.lease?.releasedBytes ?? null,
  }
  let release: Buffer | undefined
  if (options.release !== undefined) {
    await writeDurableSession(planOf(options.release), {
      file: join(folder, 'release.sqlite'),
      model: MODEL,
    })
    release = readFileSync(join(folder, 'release.sqlite'))
  }
  const server: Server = createServer(async (request, response) => {
    const url = new URL(request.url ?? '/', 'http://box.test')
    const seenEntry: Seen = {
      method: request.method ?? 'GET',
      url: `${url.pathname}${url.search}`,
      authorization: request.headers.authorization,
    }
    seen.push(seenEntry)
    const json = (status: number, value: unknown): void => {
      response.writeHead(status, { 'content-type': 'application/json' })
      response.end(JSON.stringify(value))
    }
    if (request.headers.authorization !== `Bearer ${TOKEN}`)
      return json(401, { error: 401, message: 'A live access token is needed.' })
    // The existing WebBoxes MCP route: whoami, box_get and box_model_key_get drive the send preflight.
    if (url.pathname === '/mcp' && request.method === 'POST') {
      const call = JSON.parse((await body(request)).toString('utf8')) as {
        id?: number
        method: string
        params?: { name?: string; arguments?: Record<string, unknown> }
      }
      if (call.method === 'notifications/initialized') {
        response.writeHead(202)
        response.end()
        return
      }
      if (call.method === 'initialize')
        return json(200, { jsonrpc: '2.0', id: call.id, result: { protocolVersion: '2025-03-26' } })
      const tool = call.params?.name
      if (tool !== undefined) seenEntry.tool = tool
      const result = (value: unknown) =>
        json(200, {
          jsonrpc: '2.0',
          id: call.id,
          result: {
            content: [{ type: 'text', text: JSON.stringify(value) }],
            structuredContent: value,
          },
        })
      if (tool === 'whoami')
        return result({
          id: 'u1',
          name: 'Test',
          level: options.whoamiLevel ?? 'full',
          reach: 'all',
        })
      if (tool === 'box_get') {
        if (options.boxMissing === true)
          return json(200, {
            jsonrpc: '2.0',
            id: call.id,
            result: {
              isError: true,
              content: [{ type: 'text', text: 'There is no such box within this token’s reach.' }],
            },
          })
        return result({
          id: BOX,
          name: 'box',
          title: null,
          state: 'running',
          url: `https://webboxes.ai/dashboard/webboxes/box`,
          phase: 'ready',
          ready: true,
          engine: options.engine ?? 'durable',
        })
      }
      if (tool === 'box_model_key_get')
        return result({
          box_id: BOX,
          in_use: options.modelKey ?? 'organization',
          box_key: null,
          organization_key: {
            name: 'DeepSeek',
            provider: 'deepseek',
            model: 'deepseek-flash',
            last4: 'test',
          },
        })
      return json(200, {
        jsonrpc: '2.0',
        id: call.id,
        result: { isError: true, content: [{ type: 'text', text: 'unknown tool' }] },
      })
    }
    if (options.refuse !== undefined)
      return json(options.refuse.status, {
        error: options.refuse.status,
        ...(options.refuse.code ? { code: options.refuse.code } : {}),
        message: options.refuse.message,
      })
    const prefix = `/api/webboxes/${BOX}/sessions/`
    // GET /sessions/engine: the box engine's readable schema and document versions (404 or null skips the check).
    if (request.method === 'GET' && url.pathname === `${prefix}engine`) {
      if (options.engineVersion === undefined || options.engineVersion === 'missing')
        return json(404, { error: 404, message: 'No such route.' })
      return json(200, options.engineVersion)
    }
    // GET /sessions/<thread>: the lease and the released copy the platform recorded.
    if (request.method === 'GET' && url.pathname.startsWith(prefix) && /^[^/]+$/u.test(url.pathname.slice(prefix.length)))
      return json(200, lease)
    const data = await body(request)
    if (url.pathname === `${prefix}import`) {
      if (options.newerSession === true)
        return json(422, {
          error: 422,
          ...(options.newerSessionCode === false ? {} : { code: 'newer_session' }),
          message:
            'This session was made by a newer ACRYL than this box runs: update the box image (its pi.live is version 5, this box reads up to 4).',
        })
      const declared = {
        bytes: Number(request.headers['x-session-bytes']),
        sha256: String(request.headers['x-session-sha256']),
      }
      const file = join(folder, 'imported.sqlite')
      writeFileSync(file, data)
      try {
        checkSession(file, data, declared, reference)
      } catch (error) {
        return json(400, {
          error: 400,
          message: error instanceof Error ? error.message : String(error),
        })
      }
      received.session = data
      received.sessionFile = file
      lease.owner = 'box'
      lease.since = '2026-12-15T12:00:00.000Z'
      lease.sentSha256 = declared.sha256
      lease.releasedSha256 = null
      lease.releasedBytes = null
      return json(200, {
        imported: true,
        sha256: declared.sha256,
        bytes: data.length,
        notRepeated: options.notRepeated ?? 0,
        resumed: true,
      })
    }
    const [, thread, action] = url.pathname.startsWith(prefix)
      ? (/^([^/]+)\/([^/]+)$/.exec(url.pathname.slice(prefix.length)) ?? [])
      : []
    if (thread === undefined) return json(404, { error: 404, message: 'No such route.' })
    if (action === 'workspace') {
      received.workspace = data
      return json(200, { branch: `import/${thread}`, commit: 'c0ffee'.repeat(6) })
    }
    if (action === 'message') {
      received.message = JSON.parse(data.toString())
      return json(202, { thread, messageId: received.message?.messageId, status: 'queued' })
    }
    if (action === 'resume') return json(200, { open: true, thread })
    if (action === 'watch') {
      response.writeHead(200, { 'content-type': 'text/event-stream' })
      response.write(
        `event: entry\nid: 1\ndata: ${JSON.stringify({ role: 'assistant', text: 'working in the box' })}\n\n`,
      )
      response.write(`event: presence\ndata: ${JSON.stringify({ viewers: 1 })}\n\n`)
      streams.push(() => response.end())
      return
    }
    if (action === 'release' && release !== undefined) {
      const releasedSha = createHash('sha256').update(release).digest('hex')
      lease.owner = 'local'
      lease.since = '2026-12-15T12:05:00.000Z'
      lease.releasedSha256 = releasedSha
      lease.releasedBytes = release.length
      response.writeHead(200, {
        'content-type': 'application/octet-stream',
        'x-session-bytes': String(release.length),
        'x-session-sha256': releasedSha,
      })
      return response.end(release)
    }
    return json(404, { error: 404, message: 'No such route.' })
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  cleanup.push(async () => {
    for (const end of streams) end()
    server.closeAllConnections()
    await new Promise((resolve) => server.close(resolve))
  })
  return { base: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, seen, received }
}

/** The MCP tool calls the stand-in answered, in order. */
const mcpTools = (box: { seen: Seen[] }): string[] =>
  box.seen.flatMap((call) => (call.tool === undefined ? [] : [call.tool]))

/** The session/box route calls (checks, lease and uploads), without the MCP preflight calls. */
const sessionCalls = (box: { seen: Seen[] }): Seen[] =>
  box.seen.filter((call) => call.url.startsWith('/api/webboxes/'))

/** The session/box route URLs, in order, for the engine preflight assertions. */
const boxUploadCalls = (box: { seen: Seen[] }): string[] =>
  sessionCalls(box).map((call) => call.url)

/** Everything every run printed: the token must be in none of it. */
const printed: string[] = []

function run(
  base: string,
  home: string,
  argv: string[],
  extra: Partial<CliIo> & { env?: Record<string, string> } = {},
) {
  const out: string[] = []
  const err: string[] = []
  const { env, out: tee, ...rest } = extra
  const io: CliIo = {
    env: { HOME: home, WEBBOXES_URL: base, WEBBOXES_TOKEN: TOKEN, ...env },
    platform: 'linux',
    out: (line) => {
      out.push(line)
      tee?.(line)
    },
    err: (line) => err.push(line),
    tty: false,
    ask: async () => 'n',
    fetch: (url, init) => fetch(url, init),
    ...rest,
  }
  return runCli(argv, io).then((code) => {
    printed.push(...out, ...err)
    return { code, out: out.join('\n'), err: err.join('\n') }
  })
}

afterEach(() => {
  expect(printed.filter((line) => line.includes(TOKEN) || line.includes('TESTTOKEN'))).toEqual([])
  printed.length = 0
})

describe('acryl cloud (the session-move CLI)', () => {
  test('list shows a session that can move, and one that cannot with its reasons as counts, never its text', async () => {
    const root = temp('sessions')
    const home = temp('home')
    await seed(root, 'local-1', finished('a private question about the garden'))
    const compacted = readFileSync(
      join(import.meta.dirname, 'fixtures', 'dsh-v4', 'session--compaction-output-reserve.jsonl'),
      'utf8',
    )
      .trim()
      .split('\n')
      .slice(1)
      .map(
        (line) =>
          JSON.parse(line) as {
            type: string
            data: Record<string, unknown>
            surfaceOp?: unknown
            sourceEventSeqs?: unknown
          },
      )
    await seed(
      root,
      'compacted-1',
      compacted.map((row): Row => [row.type, row.data, row.surfaceOp, row.sourceEventSeqs]),
    )
    const listed = await run('http://127.0.0.1:1', home, ['list', '--sessions', root], {
      env: { WEBBOXES_TOKEN: '' },
    })
    expect(listed.code).toBe(0)
    expect(listed.out).toContain(`sessions: ${root}`)
    expect(listed.out).toMatch(/local-1 .* can move/)
    expect(listed.out).toMatch(/compacted-1 .* cannot move: \d+ x compaction/)
    expect(listed.out).not.toContain('garden')
  })

  test('send checks token, box, durable switch and model key in order before uploading', async () => {
    const root = temp('sessions')
    const home = temp('home')
    await seed(root, 'local-1', finished())
    const box = await fakeBox()
    const sent = await run(box.base, home, ['send', 'local-1', '--box', BOX, '--sessions', root])
    expect(sent.code).toBe(0)
    expect(sent.err).toBe('')
    expect(mcpTools(box)).toEqual(['whoami', 'box_get', 'box_model_key_get'])
    const position = (tool: string) => box.seen.findIndex((call) => call.tool === tool)
    const engine = box.seen.findIndex(
      (call) => call.method === 'GET' && call.url === `/api/webboxes/${BOX}/sessions/engine`,
    )
    const lease = box.seen.findIndex(
      (call) => call.method === 'GET' && call.url === `/api/webboxes/${BOX}/sessions/local-1`,
    )
    expect(position('whoami')).toBeLessThan(position('box_get'))
    expect(position('box_get')).toBeLessThan(position('box_model_key_get'))
    expect(position('box_model_key_get')).toBeLessThan(engine)
    expect(engine).toBeLessThan(lease)
    expect(sessionCalls(box).map((call) => `${call.method} ${call.url}`)).toEqual([
      `GET /api/webboxes/${BOX}/sessions/engine`,
      `GET /api/webboxes/${BOX}/sessions/local-1`,
      `POST /api/webboxes/${BOX}/sessions/import?thread=local-1`,
    ])
    expect(sent.out).not.toContain(TOKEN)
    expect(sent.err).not.toContain(TOKEN)
  })

  test('send without a token stops at the first check with one sentence naming the page and where to save it', async () => {
    const home = temp('home')
    const box = await fakeBox()
    const refused = await run(box.base, home, ['send', 'local-1', '--box', BOX], {
      env: { WEBBOXES_TOKEN: '' },
    })
    expect(refused.code).toBe(1)
    expect(refused.err).not.toContain('\n')
    expect(refused.err).toContain('Access tokens')
    expect(refused.err).toContain('WEBBOXES_TOKEN')
    expect(refused.err).toContain(join(home, '.secure-storage', 'webboxes', 'token'))
    expect(box.seen).toEqual([])
  })

  test('send with a refused token stops before the box check; the token is never printed', async () => {
    const home = temp('home')
    const box = await fakeBox()
    const badToken = 'wbx_pat_THIS_IS_NOT_LIVE'
    const refused = await run(box.base, home, ['send', 'local-1', '--box', BOX], {
      env: { WEBBOXES_TOKEN: badToken },
    })
    expect(refused.code).toBe(1)
    expect(refused.err).toMatch(/^The WebBoxes access token was refused: .*Access tokens.*WEBBOXES_TOKEN.*token.* and send again\.$/u)
    expect(refused.err).not.toContain('\n')
    expect(refused.err).not.toContain(badToken)
    expect(mcpTools(box)).toEqual([])
    expect(sessionCalls(box)).toEqual([])
  })

  test('send with a read-only token says where to make a write token and uploads nothing', async () => {
    const home = temp('home')
    const box = await fakeBox({ whoamiLevel: 'read' })
    const refused = await run(box.base, home, ['send', 'local-1', '--box', BOX])
    expect(refused.code).toBe(1)
    expect(refused.err).toMatch(/^This WebBoxes token cannot write: .*Access tokens.*WEBBOXES_TOKEN.*token.* and send again\.$/u)
    expect(refused.err).not.toContain('\n')
    expect(mcpTools(box)).toEqual(['whoami'])
    expect(sessionCalls(box)).toEqual([])
  })

  test('send stops when the box does not exist or the token cannot reach it', async () => {
    const box = await fakeBox({ boxMissing: true })
    const refused = await run(box.base, temp('home'), ['send', 'local-1', '--box', BOX])
    expect(refused.code).toBe(1)
    expect(refused.err).toBe(
      `Box ${BOX} does not exist or this token cannot reach it: check the box id on webboxes.ai, or make a token that reaches it at webboxes.ai, your account Settings, Access tokens, and send again.`,
    )
    expect(mcpTools(box)).toEqual(['whoami', 'box_get'])
    expect(sessionCalls(box)).toEqual([])
  })

  test('send stops when the box is not on the durable agent', async () => {
    const box = await fakeBox({ engine: 'standard' })
    const refused = await run(box.base, temp('home'), ['send', 'local-1', '--box', BOX])
    expect(refused.code).toBe(1)
    expect(refused.err).toBe(
      `Box ${BOX} is not on the durable agent: on its box page at webboxes.ai choose Durable under Agent engine and send again.`,
    )
    expect(mcpTools(box)).toEqual(['whoami', 'box_get'])
    expect(sessionCalls(box)).toEqual([])
  })

  test('send stops when the box has no model key', async () => {
    const box = await fakeBox({ modelKey: 'none' })
    const refused = await run(box.base, temp('home'), ['send', 'local-1', '--box', BOX])
    expect(refused.code).toBe(1)
    expect(refused.err).toBe(
      `Box ${BOX} has no model key: add one on its box page or in the organization's Settings under Models at webboxes.ai and send again.`,
    )
    expect(mcpTools(box)).toEqual(['whoami', 'box_get', 'box_model_key_get'])
    expect(sessionCalls(box)).toEqual([])
  })

  test('send checks the box engine: an older document version or different schema refuses before upload', async () => {
    const root = temp('sessions')
    const home = temp('home')
    await seed(root, 'local-1', finished())
    const localDocuments = {
      'pi.agent': 1,
      'pi.inbox': 1,
      'pi.live': 4,
      'pi.provider': 1,
      'pi.usage': 1,
    }
    const older = await fakeBox({
      engineVersion: {
        engine: {
          documents: { ...localDocuments, 'pi.live': 3 },
          schema: 3,
          image: '0123456789ab',
        },
      },
    })
    const refusedOlder = await run(older.base, home, [
      'send',
      'local-1',
      '--box',
      BOX,
      '--sessions',
      root,
    ])
    expect(refusedOlder.code).toBe(1)
    expect(refusedOlder.err).toBe(
      "This box's engine is older than your session; update the box (Update from GitHub, or restart after the next platform deploy) and send again.",
    )
    expect(refusedOlder.out).not.toContain('Moved session')
    expect(boxUploadCalls(older).filter((url) => !url.endsWith('/sessions/engine'))).toEqual([])
    const differentSchema = await fakeBox({
      engineVersion: { engine: { documents: localDocuments, schema: 4, image: '0123456789ab' } },
    })
    const refusedSchema = await run(differentSchema.base, home, [
      'send',
      'local-1',
      '--box',
      BOX,
      '--sessions',
      root,
    ])
    expect(refusedSchema.code).toBe(1)
    expect(refusedSchema.err).toBe(
      "This box's engine is older than your session; update the box (Update from GitHub, or restart after the next platform deploy) and send again.",
    )
    expect(boxUploadCalls(differentSchema).filter((url) => !url.endsWith('/sessions/engine'))).toEqual([])
    const compatible = await fakeBox({
      engineVersion: {
        engine: {
          documents: { ...localDocuments, 'pi.live': 5 },
          schema: 3,
          image: '0123456789ab',
        },
      },
    })
    const sent = await run(compatible.base, home, [
      'send',
      'local-1',
      '--box',
      BOX,
      '--sessions',
      root,
    ])
    expect(sent.err).toBe('')
    expect(sent.code).toBe(0)
    expect(compatible.received.session).toBeDefined()
  })

  test('send accepts the production wrapped engine answer', async () => {
    const root = temp('sessions')
    const home = temp('home')
    await seed(root, 'local-1', finished())
    const box = await fakeBox({
      engineVersion: {
        engine: {
          documents: {
            'pi.agent': 1,
            'pi.inbox': 1,
            'pi.live': 4,
            'pi.provider': 1,
            'pi.tool.nested-call': 1,
            'pi.usage': 1,
          },
          schema: 3,
          image: '98aef1c135b2',
        },
      },
    })
    const sent = await run(box.base, home, [
      'send',
      'local-1',
      '--box',
      BOX,
      '--sessions',
      root,
    ])
    expect(sent.err).toBe('')
    expect(sent.code).toBe(0)
    expect(box.received.session).toBeDefined()
  })

  test('send skips the engine check silently when the engine route answers 404, null or {"engine":null}', async () => {
    const root = temp('sessions')
    const home = temp('home')
    await seed(root, 'local-1', finished())
    for (const [label, engineVersion] of [
      ['404', 'missing'],
      ['null', null],
      ['engine null', { engine: null }],
    ] as const) {
      const box = await fakeBox({ engineVersion })
      const sent = await run(box.base, home, [
        'send',
        'local-1',
        '--box',
        BOX,
        '--sessions',
        root,
      ])
      expect(sent.err, label).toBe('')
      expect(sent.code, label).toBe(0)
      expect(box.received.session, label).toBeDefined()
    }
  })

  test("send turns the import's newer_session refusal into one plain sentence about updating the box", async () => {
    const root = temp('sessions')
    const home = temp('home')
    await seed(root, 'local-1', finished())
    const box = await fakeBox({ newerSession: true })
    const refused = await run(box.base, home, ['send', 'local-1', '--box', BOX, '--sessions', root])
    expect(refused.code).toBe(1)
    expect(refused.err).toBe(
      "This box's engine is older than your session; update the box (Update from GitHub, or restart after the next platform deploy) and send again.",
    )
    expect(refused.out).not.toContain('Moved session')
    expect(sessionCalls(box).map((call) => `${call.method} ${call.url}`)).toEqual([
      `GET /api/webboxes/${BOX}/sessions/engine`,
      `GET /api/webboxes/${BOX}/sessions/local-1`,
      `POST /api/webboxes/${BOX}/sessions/import?thread=local-1`,
    ])
    expect(box.received.session).toBeUndefined()
    expect(box.received.workspace).toBeUndefined()
  })

  test('send turns a newer_session refusal without its code into the same sentence', async () => {
    const root = temp('sessions')
    const home = temp('home')
    await seed(root, 'local-1', finished())
    const box = await fakeBox({ newerSession: true, newerSessionCode: false })
    const refused = await run(box.base, home, ['send', 'local-1', '--box', BOX, '--sessions', root])
    expect(refused.code).toBe(1)
    expect(refused.err).toBe(
      "This box's engine is older than your session; update the box (Update from GitHub, or restart after the next platform deploy) and send again.",
    )
  })

  test('send with a key in the session is refused without confirmation: nothing reaches the box', async () => {
    const root = temp('sessions')
    const home = temp('home')
    await seed(root, 'local-1', finished(`use ${KEY}`))
    const box = await fakeBox()
    const sent = await run(box.base, home, ['send', 'local-1', '--box', BOX, '--sessions', root])
    expect(sent.code).toBe(1)
    expect(sent.out).toContain('a provider API key in the message from the person in turn 1')
    expect(sent.err).toContain('--yes-remove-keys')
    expect(sent.out + sent.err).not.toContain(KEY)
    expect(sessionCalls(box)).toEqual([])
  })

  test('send --yes-remove-keys: the box receives a file that passes its import check and holds no key; the local session keeps its text', async () => {
    const root = temp('sessions')
    const home = temp('home')
    await seed(root, 'local-1', finished(`use ${KEY}`))
    const box = await fakeBox()
    const sent = await run(box.base, home, [
      'send',
      'local-1',
      '--box',
      BOX,
      '--sessions',
      root,
      '--yes-remove-keys',
    ])
    expect(sent.err).toBe('')
    expect(sent.code).toBe(0)
    expect(sessionCalls(box)).toEqual([
      {
        method: 'GET',
        url: `/api/webboxes/${BOX}/sessions/engine`,
        authorization: `Bearer ${TOKEN}`,
      },
      {
        method: 'GET',
        url: `/api/webboxes/${BOX}/sessions/local-1`,
        authorization: `Bearer ${TOKEN}`,
      },
      {
        method: 'POST',
        url: `/api/webboxes/${BOX}/sessions/import?thread=local-1`,
        authorization: `Bearer ${TOKEN}`,
      },
    ])
    const db = new DatabaseSync(box.received.sessionFile as string, { readOnly: true })
    expect(findKey(db)).toBeNull()
    db.close()
    expect(box.received.session?.includes(Buffer.from(KEY))).toBe(false)
    expect(sent.out).toContain(`Open it: ${box.base}/dashboard/webboxes (box ${BOX})`)
    expect(sent.out).toContain('No project folder was sent')
  })

  test('on a terminal the person is asked: y sends, anything else sends nothing', async () => {
    const root = temp('sessions')
    const home = temp('home')
    await seed(root, 'local-1', finished(`use ${KEY}`))
    const box = await fakeBox()
    const no = await run(box.base, home, ['send', 'local-1', '--box', BOX, '--sessions', root], {
      tty: true,
      ask: async () => 'n',
    })
    expect(no.code).toBe(1)
    expect(sessionCalls(box)).toEqual([])
    const yes = await run(box.base, home, ['send', 'local-1', '--box', BOX, '--sessions', root], {
      tty: true,
      ask: async () => 'y',
    })
    expect(yes.code).toBe(0)
    expect(box.received.session).toBeDefined()
  })

  test('send --project: the session, then the project folder as a git bundle', async () => {
    const root = temp('sessions')
    const home = temp('home')
    const project = temp('project')
    const git = (...args: string[]) =>
      execFileSync(
        'git',
        ['-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'commit.gpgsign=false', ...args],
        { cwd: project, stdio: 'ignore' },
      )
    git('init', '-q')
    writeFileSync(join(project, 'a.txt'), 'one')
    git('add', '.')
    git('commit', '-q', '-m', 'one')
    writeFileSync(join(project, 'b.txt'), 'uncommitted')
    await seed(root, 'local-1', finished())
    const box = await fakeBox()
    const sent = await run(box.base, home, [
      'send',
      'local-1',
      '--box',
      BOX,
      '--sessions',
      root,
      '--project',
      project,
    ])
    expect(sent.code).toBe(0)
    expect(sessionCalls(box).map((call) => call.url)).toEqual([
      `/api/webboxes/${BOX}/sessions/engine`,
      `/api/webboxes/${BOX}/sessions/local-1`,
      `/api/webboxes/${BOX}/sessions/import?thread=local-1`,
      `/api/webboxes/${BOX}/sessions/local-1/workspace`,
    ])
    expect(box.received.workspace?.subarray(0, 15).toString()).toBe('# v2 git bundle')
    expect(sent.out).toContain('Sent the project folder')
  })

  test("watch prints the box's events one line each, and stops when told to, without a failure", async () => {
    const home = temp('home')
    const box = await fakeBox()
    const stop = new AbortController()
    const out: string[] = []
    const watching = run(box.base, home, ['watch', 'local-1', '--box', BOX], {
      out: (line) => out.push(line),
      signal: stop.signal,
    })
    for (
      let waited = 0;
      !out.some((line) => line.startsWith('presence')) && waited < 100;
      waited += 1
    )
      await new Promise((resolve) => setTimeout(resolve, 50))
    stop.abort()
    const watched = await watching
    expect(watched.code).toBe(0)
    expect(out).toContain('entry #1 {"role":"assistant","text":"working in the box"}')
    expect(out).toContain('presence {"viewers":1}')
    expect(box.seen[0]).toMatchObject({
      method: 'GET',
      url: `/api/webboxes/${BOX}/sessions/local-1/watch`,
      authorization: `Bearer ${TOKEN}`,
    })
  })

  test('message gives the moved session its next message, and says how to follow it', async () => {
    const box = await fakeBox()
    const sent = await run(box.base, temp('home'), ['message', 'local-1', 'go on, please', '--box', BOX])
    expect(sent.err).toBe('')
    expect(sent.code).toBe(0)
    expect(box.seen[0]).toMatchObject({
      method: 'POST',
      url: `/api/webboxes/${BOX}/sessions/local-1/message`,
      authorization: `Bearer ${TOKEN}`,
    })
    expect(box.received.message?.content).toBe('go on, please')
    expect(box.received.message?.messageId).toMatch(/^[A-Za-z0-9_-]{1,64}$/)
    expect(sent.out).toContain(`acryl cloud watch local-1 --box ${BOX}`)
  })

  test('message: a lost answer or a failing server names the id that repeats it safely; a refusal does not', async () => {
    const home = temp('home')
    const words = ['message', 'local-1', 'go on', '--box', BOX]
    const lost = await run('http://127.0.0.1:1', home, words, {
      fetch: async () => {
        throw new Error('network down')
      },
    })
    expect(lost.code).toBe(1)
    const id = /--message-id (\S+):/.exec(lost.err)?.[1] as string
    const box = await fakeBox()
    expect((await run(box.base, home, [...words, '--message-id', id])).code).toBe(0)
    expect(box.received.message?.messageId).toBe(id)
    const down = await fakeBox({ refuse: { status: 502, message: 'The agent did not answer.' } })
    expect((await run(down.base, home, words)).err).toContain('--message-id')
    const busy = await fakeBox({ refuse: { status: 409, message: 'The session is running a turn.' } })
    const refused = await run(busy.base, home, words)
    expect(refused.code).toBe(1)
    expect(refused.err).toBe('The box refused it (409): The session is running a turn.')
    expect((await run('', home, ['message', 'local-1', '--box', BOX])).code).toBe(2)
  })

  test('resume asks the box to open the session', async () => {
    const box = await fakeBox()
    const resumed = await run(box.base, temp('home'), ['resume', 'local-1', '--box', BOX])
    expect(resumed.code).toBe(0)
    expect(resumed.out).toContain('"open":true')
    expect(box.seen[0]).toMatchObject({
      method: 'POST',
      url: `/api/webboxes/${BOX}/sessions/local-1/resume`,
    })
  })

  test("back appends the box's new turns to the local session, read again through DSH, and says where the saved copy is", async () => {
    const root = temp('sessions')
    const home = temp('home')
    await seed(root, 'local-1', finished())
    const box = await fakeBox({
      release: [
        turn('hi', 'hello'),
        turn('Continue where you left off.', 'done in the box'),
        turn('one more', 'ok'),
      ],
    })
    const back = await run(box.base, home, ['back', 'local-1', '--box', BOX, '--sessions', root])
    expect(back.err).toBe('')
    expect(back.code).toBe(0)
    expect(await inputsOf(root, 'local-1')).toEqual([
      'hi',
      'Continue where you left off.',
      'one more',
    ])
    expect(back.out).toContain('2 new turns')
    const saved = /saved at (.+)$/m.exec(back.out)?.[1]
    expect(saved?.startsWith(join(home, '.acryl', 'session-move', 'local-1'))).toBe(true)
    expect(existsSync(saved as string)).toBe(true)
  })

  test('back after send --yes-remove-keys: the box holds the copy without the key, and its turns still come back', async () => {
    const root = temp('sessions')
    const home = temp('home')
    await seed(root, 'local-1', finished(`use ${KEY}`))
    const box = await fakeBox({
      release: [turn('use [removed: a provider API key]', 'hello'), turn('one more', 'ok')],
    })
    const sent = await run(box.base, home, [
      'send',
      'local-1',
      '--box',
      BOX,
      '--sessions',
      root,
      '--yes-remove-keys',
    ])
    expect(sent.code).toBe(0)
    const back = await run(box.base, home, ['back', 'local-1', '--box', BOX, '--sessions', root])
    expect(back.err).toBe('')
    expect(back.code).toBe(0)
    expect(back.out).toContain('1 new turn')
    expect(await inputsOf(root, 'local-1')).toEqual([`use ${KEY}`, 'one more'])
  })

  test("send counts the converter's neutralised tool call together with the tool calls the box did not repeat", async () => {
    const root = temp('sessions')
    const home = temp('home')
    await seed(root, 'local-1', [
      ['turn/start', { turn: 1 }],
      ['step/start', { turn: 1, step: 1 }],
      ['user/message', say('go', 'user', { kind: 'user' }), 'append'],
      [
        'assistant/message',
        {
          turn: 1,
          step: 1,
          message: {
            id: 'assistant-cut',
            role: 'assistant',
            content: [{ type: 'tool-call', id: 'c1', name: 'bash', arguments: '{}' }],
            source: { kind: 'model', provider: 'p', model: 'm' },
          },
          stream: [],
        },
        'append',
      ],
      ['tool/call', { turn: 1, step: 1, callId: 'c1', name: 'bash', arguments: '{}' }],
    ])
    const box = await fakeBox({ notRepeated: 2 })
    const sent = await run(box.base, home, ['send', 'local-1', '--box', BOX, '--sessions', root])
    expect(sent.err).toBe('')
    expect(sent.code).toBe(0)
    expect(sent.out).toContain('tool calls not repeated 3.')
  })

  test('back --file takes in the downloaded copy: it checks the released size and sha256, saves it, appends its turns and remembers the copy', async () => {
    const root = temp('sessions')
    const home = temp('home')
    await seed(root, 'local-1', finished())
    const download = join(temp('download'), 'local-1.sqlite')
    await writeDurableSession(planOf([
      turn('hi', 'hello'),
      turn('Continue where you left off.', 'done in the box'),
      turn('one more', 'ok'),
    ]), { file: download, model: MODEL })
    const bytes = readFileSync(download)
    const sha = createHash('sha256').update(bytes).digest('hex')
    const box = await fakeBox({
      lease: { owner: 'local', since: '2026-12-15T12:05:00.000Z', sentSha256: null, releasedSha256: sha, releasedBytes: bytes.length },
    })
    const result = await run(box.base, home, ['back', 'local-1', '--box', BOX, '--file', download, '--sessions', root])
    expect(result.err).toBe('')
    expect(result.code).toBe(0)
    expect(result.out).toContain('2 new turns')
    expect(await inputsOf(root, 'local-1')).toEqual(['hi', 'Continue where you left off.', 'one more'])
    const saved = /released copy is saved at (.+)$/m.exec(result.out)?.[1]
    expect(saved?.startsWith(join(home, '.acryl', 'session-move', 'local-1'))).toBe(true)
    expect(saved !== undefined && createHash('sha256').update(readFileSync(saved)).digest('hex')).toBe(sha)
    expect(sessionCalls(box).map((call) => `${call.method} ${call.url}`)).toEqual([
      `GET /api/webboxes/${BOX}/sessions/local-1`,
    ])
    expect(JSON.parse(readFileSync(join(home, '.acryl', 'session-move', 'local-1', 'merged.json'), 'utf8'))).toEqual({ merged: [sha] })
  })

  test('back --file refuses a file that is not the released copy (wrong sha256 or wrong size) and appends nothing', async () => {
    const root = temp('sessions')
    const home = temp('home')
    await seed(root, 'local-1', finished())
    const download = join(temp('download'), 'local-1.sqlite')
    await writeDurableSession(planOf([turn('hi', 'hello'), turn('more', 'ok')]), { file: download, model: MODEL })
    const bytes = readFileSync(download)
    const sha = createHash('sha256').update(bytes).digest('hex')
    const wrongHash = await fakeBox({ lease: { owner: 'local', releasedSha256: '0'.repeat(64), releasedBytes: bytes.length } })
    const badHash = await run(wrongHash.base, home, ['back', 'local-1', '--box', BOX, '--file', download, '--sessions', root])
    expect(badHash.code).toBe(1)
    expect(badHash.err).toMatch(/not the copy the box released \(size or sha256\)/u)
    expect(await inputsOf(root, 'local-1')).toEqual(['hi'])
    const wrongSize = await fakeBox({ lease: { owner: 'local', releasedSha256: sha, releasedBytes: bytes.length + 1 } })
    const badSize = await run(wrongSize.base, home, ['back', 'local-1', '--box', BOX, '--file', download, '--sessions', root])
    expect(badSize.code).toBe(1)
    expect(badSize.err).toMatch(/not the copy the box released \(size or sha256\)/u)
    expect(await inputsOf(root, 'local-1')).toEqual(['hi'])
  })

  test('send refuses when the box released a newer copy that is not here yet, and takes it once back --file merges it', async () => {
    const root = temp('sessions')
    const home = temp('home')
    await seed(root, 'local-1', finished())
    const download = join(temp('download'), 'local-1.sqlite')
    await writeDurableSession(planOf([
      turn('hi', 'hello'),
      turn('Continue where you left off.', 'done in the box'),
      turn('one more', 'ok'),
    ]), { file: download, model: MODEL })
    const bytes = readFileSync(download)
    const sha = createHash('sha256').update(bytes).digest('hex')
    const box = await fakeBox({
      lease: { owner: 'local', since: '2026-12-15T12:05:00.000Z', sentSha256: null, releasedSha256: sha, releasedBytes: bytes.length },
    })
    const refused = await run(box.base, home, ['send', 'local-1', '--box', BOX, '--sessions', root])
    expect(refused.code).toBe(1)
    expect(refused.err).toMatch(/newer copy of this session that is not here yet/u)
    expect(refused.err).toContain(`acryl cloud back local-1 --box ${BOX} --file`)
    expect(box.received.session).toBeUndefined()
    expect(sessionCalls(box).map((call) => `${call.method} ${call.url}`)).toEqual([
      `GET /api/webboxes/${BOX}/sessions/engine`,
      `GET /api/webboxes/${BOX}/sessions/local-1`,
    ])
    const back = await run(box.base, home, ['back', 'local-1', '--box', BOX, '--file', download, '--sessions', root])
    expect(back.code).toBe(0)
    expect(await inputsOf(root, 'local-1')).toEqual(['hi', 'Continue where you left off.', 'one more'])
    const sent = await run(box.base, home, ['send', 'local-1', '--box', BOX, '--sessions', root])
    expect(sent.err).toBe('')
    expect(sent.code).toBe(0)
    expect(box.received.session).toBeDefined()
  })

  test('send --force sends although the box released a newer copy that is not here yet', async () => {
    const root = temp('sessions')
    const home = temp('home')
    await seed(root, 'local-1', finished())
    const box = await fakeBox({
      lease: { owner: 'local', releasedSha256: 'a'.repeat(64), releasedBytes: 10 },
    })
    const sent = await run(box.base, home, ['send', 'local-1', '--box', BOX, '--sessions', root, '--force'])
    expect(sent.err).toBe('')
    expect(sent.code).toBe(0)
    expect(box.received.session).toBeDefined()
  })

  test('back without --file after the box released a copy that is not here says to take it with --file instead of asking the box again', async () => {
    const root = temp('sessions')
    const home = temp('home')
    await seed(root, 'local-1', finished())
    const box = await fakeBox({
      lease: { owner: 'local', since: '2026-12-15T12:05:00.000Z', sentSha256: null, releasedSha256: 'b'.repeat(64), releasedBytes: 10 },
    })
    const refused = await run(box.base, home, ['back', 'local-1', '--box', BOX, '--sessions', root])
    expect(refused.code).toBe(1)
    expect(refused.err).toMatch(/newer copy of this session that is not here yet/u)
    expect(refused.err).toContain(`acryl cloud back local-1 --box ${BOX} --file`)
    expect(sessionCalls(box).map((call) => `${call.method} ${call.url}`)).toEqual([
      `GET /api/webboxes/${BOX}/sessions/local-1`,
    ])
    expect(await inputsOf(root, 'local-1')).toEqual(['hi'])
  })

  test('send and back --file stop and say what the server must report when it cannot tell what copy the box released', async () => {
    const root = temp('sessions')
    const home = temp('home')
    await seed(root, 'local-1', finished())
    const box = await fakeBox({ refuse: { status: 404, message: 'No such route.' } })
    const sent = await run(box.base, home, ['send', 'local-1', '--box', BOX, '--sessions', root])
    expect(sent.code).toBe(1)
    expect(sent.err).toContain(`GET /api/webboxes/${BOX}/sessions/local-1`)
    expect(sent.err).toMatch(/releasedSha256/u)
    expect(box.received.session).toBeUndefined()
    const download = join(temp('download'), 'local-1.sqlite')
    const back = await run(box.base, home, ['back', 'local-1', '--box', BOX, '--file', download, '--sessions', root])
    expect(back.code).toBe(1)
    expect(back.err).toContain(`GET /api/webboxes/${BOX}/sessions/local-1`)
    expect(await inputsOf(root, 'local-1')).toEqual(['hi'])
  })

  test('a box that refuses is told in its words, and a token echoed in them is never printed', async () => {
    const root = temp('sessions')
    await seed(root, 'local-1', finished())
    const box = await fakeBox({
      refuse: { status: 403, message: `The token ${TOKEN} cannot write.` },
    })
    const refused = await run(box.base, temp('home'), [
      'back',
      'local-1',
      '--box',
      BOX,
      '--sessions',
      root,
    ])
    expect(refused.code).toBe(1)
    expect(refused.err).toContain('The box refused it (403): The token [token] cannot write.')
  })

  test('back while a turn runs in the box: refused, the local session untouched, and it says how to try again', async () => {
    const root = temp('sessions')
    await seed(root, 'local-1', finished())
    const box = await fakeBox({
      refuse: { status: 409, code: 'turn_running', message: 'A turn is running in this session in the box.' },
    })
    const refused = await run(box.base, temp('home'), ['back', 'local-1', '--box', BOX, '--sessions', root])
    expect(refused.code).toBe(1)
    expect(refused.err).toContain('The box refused it (409): A turn is running')
    expect(refused.err).toContain(`acryl cloud watch local-1 --box ${BOX}, then run back again`)
    expect(await inputsOf(root, 'local-1')).toEqual(['hi'])
  })

  test('without a token it says where to make one and where to save it, then uses the saved file', async () => {
    const home = temp('home')
    const box = await fakeBox()
    const none = await run(box.base, home, ['resume', 'local-1', '--box', BOX], {
      env: { WEBBOXES_TOKEN: '' },
    })
    const file = join(home, '.secure-storage', 'webboxes', 'token')
    expect(none.code).toBe(1)
    expect(none.err).toContain('Access tokens')
    expect(none.err).toContain(file)
    expect(box.seen).toEqual([])
    mkdirSync(join(home, '.secure-storage', 'webboxes'), { recursive: true })
    writeFileSync(file, `${TOKEN}\n`)
    const saved = await run(box.base, home, ['resume', 'local-1', '--box', BOX], {
      env: { WEBBOXES_TOKEN: '' },
    })
    expect(saved.code).toBe(0)
    expect(box.seen[0]?.authorization).toBe(`Bearer ${TOKEN}`)
  })

  test('the words are checked: help, an unknown command, a missing box, a plain address that is not https', async () => {
    const home = temp('home')
    expect((await run('', home, ['--help'])).out).toContain('acryl cloud <command>')
    expect((await run('', home, ['send', '--help'])).out).toContain('--yes-remove-keys')
    expect((await run('', home, ['fly'])).code).toBe(2)
    expect((await run('', home, ['resume', 'local-1'])).err).toContain('--box <box-id> is needed')
    const insecure = await run('http://webboxes.example', home, ['resume', 'local-1', '--box', BOX])
    expect(insecure.code).toBe(1)
    expect(insecure.err).toContain('must be https')
    expect(
      (await run('', home, ['help'])).out + (await run('', home, ['--help'])).out,
    ).not.toContain('—')
  })

  test('the sessions folder: --sessions, else DSH_HOME/sessions, else <ACRYL home>/.dsh/sessions; the one used is printed', async () => {
    const home = temp('home')
    const dsh = temp('dsh')
    mkdirSync(join(dsh, 'sessions'))
    const viaDsh = await run('', home, ['list'], { env: { DSH_HOME: dsh } })
    expect(viaDsh.out).toContain(`sessions: ${join(dsh, 'sessions')}`)
    expect(viaDsh.code).toBe(0)
    const viaAcryl = await run('', home, ['list'], { env: { ACRYL_HOME: join(home, 'elsewhere') } })
    expect(viaAcryl.out).toContain(`sessions: ${join(home, 'elsewhere', '.dsh', 'sessions')}`)
    const byDefault = await run('', home, ['list'])
    expect(byDefault.out).toContain(`sessions: ${join(home, '.acryl', '.dsh', 'sessions')}`)
  })
})
