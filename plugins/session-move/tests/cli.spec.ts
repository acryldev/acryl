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
import JsonlSessionPersistence from '@deepseek-ai/dsh-session-persistence-jsonl'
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
}

/**
 * A box that answers as WebBoxes does for a moved session: it applies the box's own import check to the uploaded file (tests/box-session-move.mjs), keeps
 * what it received, streams two entries on watch, and releases a copy that holds the turns it was given.
 */
async function fakeBox(
  options: {
    release?: PlannedTurn[]
    refuse?: { status: number; message: string; code?: string }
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
    seen.push({
      method: request.method ?? 'GET',
      url: `${url.pathname}${url.search}`,
      authorization: request.headers.authorization,
    })
    const json = (status: number, value: unknown): void => {
      response.writeHead(status, { 'content-type': 'application/json' })
      response.end(JSON.stringify(value))
    }
    if (request.headers.authorization !== `Bearer ${TOKEN}`)
      return json(401, { error: 401, message: 'A live access token is needed.' })
    if (options.refuse !== undefined)
      return json(options.refuse.status, {
        error: options.refuse.status,
        ...(options.refuse.code ? { code: options.refuse.code } : {}),
        message: options.refuse.message,
      })
    const data = await body(request)
    const prefix = `/api/webboxes/${BOX}/sessions/`
    if (url.pathname === `${prefix}import`) {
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
      return json(200, {
        imported: true,
        sha256: declared.sha256,
        bytes: data.length,
        notRepeated: 0,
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
      response.writeHead(200, {
        'content-type': 'application/octet-stream',
        'x-session-bytes': String(release.length),
        'x-session-sha256': createHash('sha256').update(release).digest('hex'),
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
    expect(box.seen).toEqual([])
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
    expect(box.seen).toEqual([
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
    expect(box.seen).toEqual([])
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
    expect(box.seen.map((call) => call.url)).toEqual([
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
