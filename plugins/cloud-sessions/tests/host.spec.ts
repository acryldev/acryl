import { spawnSync } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { createServer, type IncomingMessage, type Server } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { CloudSessions } from '../src/state.ts'

const BOX_ID = '09ff358c-c8a9-4788-bc01-98f868382eac'
const BOX_NAME = 'proof-box'
const KEY = 'sk-A1b2C3d4E5A1b2C3d4E5A1b2C3d4E5'

const cleanup: Array<() => Promise<void> | void> = []
afterEach(async () => {
  for (const step of cleanup.splice(0).reverse()) await step()
})

const events = (text = 'Build a page', keyed = false): Array<Record<string, unknown>> => [
  { type: 'turn/start', seq: 0, data: { turn: 1 } },
  {
    type: 'user/message',
    seq: 1,
    surfaceOp: 'append',
    data: {
      id: 'u1',
      role: 'user',
      content: [{ type: 'text', text: keyed ? `${text} ${KEY}` : text }],
      source: { kind: 'user' },
    },
  },
  { type: 'step/start', seq: 2, data: { turn: 1, step: 1 } },
  {
    type: 'assistant/message',
    seq: 3,
    surfaceOp: 'append',
    data: {
      turn: 1,
      step: 1,
      message: {
        id: 'a1',
        role: 'assistant',
        content: [{ type: 'text', text: 'Ready.' }],
        source: { kind: 'model', provider: 'deepseek', model: 'deepseek-flash' },
      },
      stream: [],
    },
  },
  { type: 'step/end', seq: 4, data: { turn: 1, step: 1 } },
  { type: 'turn/end', seq: 5, data: { turn: 1, reason: { kind: 'completed' } } },
]

interface FakeBox {
  readonly requests: {
    imports: number
    workspaces: number
    messages: unknown[]
    releases: number
    watch: number
  }
  lease: { owner: 'box' | 'local' | null; releasedSha256: string | null }
  watchStatus: number
  releaseStatus: number
  releaseHeaders: { sha: string; bytes: number }
  origin: string
  close: () => Promise<void>
}

async function startFakeBox(
  options: { releases?: { body: Buffer; declaredSha: string; declaredBytes: number } } = {},
): Promise<FakeBox> {
  const requests = { imports: 0, workspaces: 0, messages: [] as unknown[], releases: 0, watch: 0 }
  const lease = { owner: 'box' as 'box' | 'local' | null, releasedSha256: null as string | null }
  const state: FakeBox = {
    requests,
    lease,
    watchStatus: 200,
    releaseStatus: 409,
    releaseHeaders: { sha: '', bytes: 0 },
    origin: '',
    close: async () => {},
  }
  const server: Server = createServer((req: IncomingMessage, res) => {
    const chunks: Buffer[] = []
    req.on('data', (chunk) => {
      chunks.push(chunk as Buffer)
    })
    req.on('end', () => {
      const body = Buffer.concat(chunks)
      const url = new URL(req.url ?? '/', 'http://x')
      const sendJson = (status: number, value: unknown): void => {
        res.writeHead(status, { 'content-type': 'application/json' })
        res.end(JSON.stringify(value))
      }
      if (url.pathname === '/mcp') {
        const call = JSON.parse(body.toString('utf8')) as {
          id?: number
          method: string
          params?: { name?: string; arguments?: Record<string, unknown> }
        }
        if (call.method === 'notifications/initialized') {
          res.writeHead(202)
          res.end()
          return
        }
        if (call.method === 'initialize') {
          sendJson(200, { jsonrpc: '2.0', id: call.id, result: { protocolVersion: '2025-03-26' } })
          return
        }
        const tool = call.params?.name
        const result = (value: unknown) => ({
          jsonrpc: '2.0',
          id: call.id,
          result: {
            content: [{ type: 'text', text: JSON.stringify(value) }],
            structuredContent: value,
          },
        })
        if (tool === 'whoami') {
          sendJson(200, result({ id: 'u1', name: 'Dev', level: 'full', reach: 'all' }))
          return
        }
        if (tool === 'boxes_list') {
          sendJson(
            200,
            result({
              boxes: [
                {
                  id: BOX_ID,
                  name: BOX_NAME,
                  title: null,
                  state: 'running',
                  url: `https://webboxes.ai/dashboard/webboxes/${BOX_NAME}`,
                  organization_id: 'org-1',
                },
              ],
            }),
          )
          return
        }
        if (tool === 'organizations_list') {
          sendJson(
            200,
            result({
              organizations: [
                { id: 'org-1', name: 'Dysprosium', slug: 'dysprosium', role: 'owner' },
              ],
            }),
          )
          return
        }
        if (tool === 'box_create') {
          expect(call.params?.arguments).toMatchObject({
            organization_id: 'org-1',
            name: 'new-box',
          })
          sendJson(
            200,
            result({
              id: BOX_ID,
              name: 'new-box',
              title: null,
              state: 'creating',
              url: `https://webboxes.ai/dashboard/webboxes/new-box`,
            }),
          )
          return
        }
        if (tool === 'box_get') {
          sendJson(
            200,
            result({
              id: BOX_ID,
              name: BOX_NAME,
              title: null,
              state: 'running',
              url: `https://webboxes.ai/dashboard/webboxes/${BOX_NAME}`,
              phase: 'ready',
              ready: true,
              engine: 'durable',
            }),
          )
          return
        }
        sendJson(200, {
          jsonrpc: '2.0',
          id: call.id,
          result: { isError: true, content: [{ type: 'text', text: 'unknown tool' }] },
        })
        return
      }
      const importRoute = /^\/api\/webboxes\/([^/]+)\/sessions\/import$/.exec(url.pathname)
      if (importRoute !== null && req.method === 'POST') {
        requests.imports += 1
        const thread = url.searchParams.get('thread') ?? ''
        sendJson(200, {
          imported: thread,
          sha256: 'a'.repeat(64),
          bytes: body.length,
          notRepeated: 0,
          resumed: false,
        })
        return
      }
      const session = /^\/api\/webboxes\/([^/]+)\/sessions\/([^/]+)(?:\/([a-z]+))?$/.exec(
        url.pathname,
      )
      if (session !== null) {
        const action = session[3]
        if (action === undefined && req.method === 'GET') {
          sendJson(200, {
            owner: state.lease.owner,
            since: null,
            sentSha256: null,
            releasedSha256: state.lease.releasedSha256,
            releasedBytes: null,
          })
          return
        }
        if (action === 'watch') {
          requests.watch += 1
          if (state.watchStatus !== 200) {
            sendJson(state.watchStatus, {
              error: state.watchStatus,
              message: 'The box refused the watch.',
            })
            return
          }
          res.writeHead(200, { 'content-type': 'text/event-stream' })
          res.write(
            `id: 7\nevent: entry\ndata: ${JSON.stringify({ role: 'assistant', text: 'working in the box' })}\n\n`,
          )
          res.write(`event: presence\ndata: ${JSON.stringify({ viewers: 1 })}\n\n`)
          req.on('close', () => {
            res.end()
          })
          return
        }
        if (action === 'import') {
          requests.imports += 1
          sendJson(200, {
            imported: session[2],
            sha256: 'a'.repeat(64),
            bytes: body.length,
            notRepeated: 0,
            resumed: false,
          })
          return
        }
        if (action === 'workspace') {
          requests.workspaces += 1
          sendJson(200, { branch: `import/${session[2]}`, commit: 'abcdef1234567890' })
          return
        }
        if (action === 'message') {
          requests.messages.push(JSON.parse(body.toString('utf8')))
          sendJson(202, { thread: session[2], messageId: 'm', status: 'placed' })
          return
        }
        if (action === 'release') {
          requests.releases += 1
          if (state.releaseStatus !== 200) {
            sendJson(state.releaseStatus, {
              error: state.releaseStatus,
              code: 'turn_running',
              message:
                'A turn is running in this session in the box: wait for it to finish, then take the session back.',
            })
            return
          }
          const response = options.releases
          if (response === undefined) {
            sendJson(500, { error: 'unexpected' })
            return
          }
          res.writeHead(200, {
            'content-type': 'application/vnd.sqlite3',
            'x-session-sha256': response.declaredSha,
            'x-session-bytes': String(response.declaredBytes),
          })
          res.end(response.body)
          return
        }
      }
      sendJson(404, { error: 404, message: 'no route' })
    })
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const port = (server.address() as { port: number }).port
  state.origin = `http://127.0.0.1:${String(port)}`
  state.close = () =>
    new Promise<void>((resolve) => {
      server.closeAllConnections()
      server.close(() => {
        resolve()
      })
    })
  cleanup.push(state.close)
  return state
}

function projectFolder(blend = false): string {
  const root = mkdtempSync(join(tmpdir(), 'cloud-host-project-'))
  cleanup.push(() => {
    rmSync(root, { recursive: true, force: true })
  })
  writeFileSync(join(root, 'README.md'), '# Host test\n')
  const git = (...args: string[]) =>
    spawnSync(
      'git',
      ['-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'commit.gpgsign=false', ...args],
      { cwd: root, encoding: 'utf8' },
    )
  git('init', '-q', '-b', 'main')
  git('add', '-A')
  git('commit', '-q', '-m', 'first')
  if (blend) {
    writeFileSync(
      join(root, 'blend.yaml'),
      [
        'apiVersion: blends.acryl.dev/v1alpha1',
        'kind: Blueprint',
        'metadata:',
        '  id: acrylblends.notes',
        '  name: Notes',
        '  version: 0.1.0',
        'spec:',
        '  runtime: cordis',
        '',
      ].join('\n'),
    )
    writeFileSync(
      join(root, 'package.json'),
      JSON.stringify({ name: 'notes', acryl: { from: 'github:ana/notes#v0.2.0' } }),
    )
  }
  return root
}

function makeCtx(
  home: string,
  cwd: string,
  options: {
    keyed?: boolean
    live?: string[]
    close?: (id: string) => Promise<void>
    flush?: (id: string) => Promise<void> | void
    stillLocked?: boolean
    title?: string
  } = {},
) {
  let stored = events('Build a page', options.keyed)
  if (options.title !== undefined) {
    stored = [
      ...stored,
      {
        type: 'session/title',
        seq: 6,
        data: { title: options.title, messageSeqs: [], source: { kind: 'user' } },
      },
    ]
  }
  const resolved: string[] = []
  const closed: string[] = []
  const flushed: string[] = []
  const opens: Array<{ id: string; access: 'read' | 'write' }> = []
  const owned = new Set(options.live ?? [])
  const handle = (access: 'read' | 'write') => ({
    access,
    header: { cwd },
    read: async () => ({ events: stored }),
    append: async (added: Record<string, unknown>[]) => {
      stored = [...stored, ...added]
    },
    flush: async () => {},
    close: async () => {},
  })
  const persistence = {
    open: async (id: unknown, access: 'read' | 'write') => {
      opens.push({ id: String(id), access })
      if (access === 'write' && (owned.has(String(id)) || options.stillLocked === true)) {
        throw Object.assign(new Error(`session "${String(id)}" is already owned`), {
          name: 'SessionAlreadyOwnedError',
        })
      }
      return handle(access)
    },
  }
  const controller: Record<string, unknown> = {
    resolveAgent: async (id: string) => {
      resolved.push(id)
      return {}
    },
  }
  if (options.close !== undefined) {
    controller.close = async (id: string) => {
      closed.push(id)
      await options.close!(id)
      owned.delete(id)
    }
  }
  const services = new Map<string, unknown>([
    ['appInstance', { home, dshHome: join(home, '.dsh') }],
    [
      'sessions',
      {
        list: () => (options.live ?? []).map((id) => ({ id })),
        flush: async (session: { readonly id: string }) => {
          flushed.push(String(session.id))
          await options.flush?.(String(session.id))
        },
      },
    ],
    ['sessionPersistence', persistence],
    ['sessionController', controller],
  ])
  const ctx = {
    get: (name: string) => services.get(name),
    on: () => () => {},
  } as never
  return { ctx, resolved, closed, flushed, opens }
}

function envFor(origin: string): () => void {
  const previous = { url: process.env.WEBBOXES_URL, token: process.env.WEBBOXES_TOKEN }
  process.env.WEBBOXES_URL = origin
  process.env.WEBBOXES_TOKEN = 'wbx_pat_host_test'
  return () => {
    if (previous.url === undefined) delete process.env.WEBBOXES_URL
    else process.env.WEBBOXES_URL = previous.url
    if (previous.token === undefined) delete process.env.WEBBOXES_TOKEN
    else process.env.WEBBOXES_TOKEN = previous.token
  }
}

describe('CloudSessions Host move flow', () => {
  it('lists boxes, a Blend new-box descriptor, saves the token file through MCP and validates names', async () => {
    const box = await startFakeBox()
    const home = mkdtempSync(join(tmpdir(), 'cloud-host-home-'))
    cleanup.push(() => {
      rmSync(home, { recursive: true, force: true })
    })
    const cwd = projectFolder(true)
    const { ctx } = makeCtx(home, cwd)
    const restore = envFor(box.origin)
    cleanup.push(restore)
    const state = new CloudSessions(ctx)
    state.start()
    cleanup.push(() => state.dispose())

    const listed = await state.boxes('s1')
    expect(listed).toMatchObject({
      ok: true,
      whoami: { name: 'Dev', level: 'full' },
      boxes: [{ id: BOX_ID, name: BOX_NAME }],
      newBox: { label: 'Notes', repo: 'https://github.com/ana/notes' },
    })
    const badName = await state.createBox('s1', 'Bad Name', 'org-1')
    expect(badName).toEqual({
      ok: false,
      error:
        'Use 2 to 40 lowercase letters, digits or dashes. Start and end with a letter or digit.',
    })
    const made = await state.createBox('s1', 'new-box', 'org-1')
    expect(made).toMatchObject({
      ok: true,
      box: { id: BOX_ID, name: 'new-box', state: 'creating' },
    })
    const status = await state.boxStatus(BOX_ID)
    expect(status).toMatchObject({
      ok: true,
      box: { phase: 'ready', ready: true, engine: 'durable' },
    })
  })

  it('validates a token through MCP whoami, saves it owner-only and never returns the value', async () => {
    const box = await startFakeBox()
    const home = mkdtempSync(join(tmpdir(), 'cloud-host-home-'))
    cleanup.push(() => {
      rmSync(home, { recursive: true, force: true })
    })
    const cwd = projectFolder()
    const previous = {
      home: process.env.HOME,
      userProfile: process.env.USERPROFILE,
      url: process.env.WEBBOXES_URL,
      token: process.env.WEBBOXES_TOKEN,
    }
    process.env.HOME = home
    // On Windows the person's home is USERPROFILE, not HOME: keep both inside the temporary home.
    process.env.USERPROFILE = home
    process.env.WEBBOXES_URL = box.origin
    delete process.env.WEBBOXES_TOKEN
    cleanup.push(() => {
      if (previous.home === undefined) delete process.env.HOME
      else process.env.HOME = previous.home
      if (previous.userProfile === undefined) delete process.env.USERPROFILE
      else process.env.USERPROFILE = previous.userProfile
      if (previous.url === undefined) delete process.env.WEBBOXES_URL
      else process.env.WEBBOXES_URL = previous.url
      if (previous.token === undefined) delete process.env.WEBBOXES_TOKEN
      else process.env.WEBBOXES_TOKEN = previous.token
    })
    const { ctx } = makeCtx(home, cwd)
    const state = new CloudSessions(ctx)
    state.start()
    cleanup.push(() => state.dispose())

    const saved = await state.saveToken('wbx_pat_fake_token')
    expect(saved).toMatchObject({ ok: true, whoami: { name: 'Dev', level: 'full' } })
    expect(JSON.stringify(saved)).not.toContain('wbx_pat_fake_token')
    const file = join(home, '.secure-storage', 'webboxes', 'token')
    expect(readFileSync(file, 'utf8')).toBe('wbx_pat_fake_token')
    if (process.platform !== 'win32') expect(statSync(file).mode & 0o777).toBe(0o600)
    expect(state.view().token).toEqual({ configured: true, source: 'file' })
    expect(JSON.stringify(state.view())).not.toContain('wbx_pat_fake_token')
    expect(JSON.stringify(await state.boxes('s1'))).not.toContain('wbx_pat_fake_token')
  })

  it('runs inspect, prepare, key confirmation, send, watch entries and message for a cold session', async () => {
    const box = await startFakeBox()
    const home = mkdtempSync(join(tmpdir(), 'cloud-host-home-'))
    cleanup.push(() => {
      rmSync(home, { recursive: true, force: true })
    })
    const cwd = projectFolder()
    const { ctx, resolved } = makeCtx(home, cwd, { keyed: true })
    const restore = envFor(box.origin)
    cleanup.push(restore)
    const state = new CloudSessions(ctx)
    state.start()
    cleanup.push(() => state.dispose())

    const inspected = await state.inspect('s-key')
    expect(inspected).toMatchObject({
      live: false,
      inspection: {
        ok: true,
        findings: [{ what: 'a provider API key', where: 'the message from the person in turn 1' }],
      },
    })
    const prepared = await state.prepare('s-key', BOX_ID)
    expect(prepared).toMatchObject({ ok: true, findings: [{ what: 'a provider API key' }] })
    expect(await state.send('s-key', BOX_ID, false)).toMatchObject({ ok: false, needsKeys: true })
    expect(box.requests.imports).toBe(0)
    expect(resolved).toEqual([])

    const sent = await state.send('s-key', BOX_ID, true)
    expect(sent.ok).toBe(true)
    if (!sent.ok) throw new Error('send failed')
    expect(box.requests.imports).toBe(1)
    expect(box.requests.workspaces).toBe(1)
    expect(sent.record.workspace).toEqual({
      kind: 'sent',
      project: cwd,
      branch: 'import/s-key',
      commit: 'abcdef1234567890',
    })
    const recordFile = join(home, 'cloud-sessions', 's-key.json')
    expect(existsSync(recordFile)).toBe(true)
    expect(readFileSync(recordFile, 'utf8')).not.toContain(KEY)
    expect(readFileSync(recordFile, 'utf8')).not.toContain('wbx_pat_host_test')
    expect(existsSync(join(home, 'cloud-sessions', 's-key', 'prepared', 'session.sqlite'))).toBe(
      false,
    )

    await expect.poll(() => state.view().records['s-key']?.entries.length ?? 0).toBeGreaterThan(0)
    expect(state.view().records['s-key']?.entries[0]).toMatchObject({
      event: 'entry',
      id: '7',
      summary: 'working in the box',
    })
    expect(state.view().records['s-key']?.watchers).toBe(1)

    const messaged = await state.message('s-key', 'keep going')
    expect(messaged).toMatchObject({ ok: true, status: 'placed' })
    expect(box.requests.messages).toEqual([
      { messageId: expect.any(String), content: 'keep going' },
    ])
    expect(await state.message('s-key', '   ')).toMatchObject({
      ok: false,
      message: 'Write a message first.',
    })
  })

  it('refuses sending over a released copy that is not merged here, and removes the prepared snapshot on cancel', async () => {
    const box = await startFakeBox()
    const home = mkdtempSync(join(tmpdir(), 'cloud-host-home-'))
    cleanup.push(() => {
      rmSync(home, { recursive: true, force: true })
    })
    const cwd = projectFolder()
    const { ctx } = makeCtx(home, cwd)
    const restore = envFor(box.origin)
    cleanup.push(restore)
    const state = new CloudSessions(ctx)
    state.start()
    cleanup.push(() => state.dispose())

    box.lease = { owner: 'local', releasedSha256: 'b'.repeat(64) }
    expect(await state.prepare('s-copy', BOX_ID)).toMatchObject({ ok: true })
    expect(await state.send('s-copy', BOX_ID, true)).toEqual({ ok: false, code: 'newer-copy' })
    expect(box.requests.imports).toBe(0)

    expect(await state.prepare('s-cancel', BOX_ID)).toMatchObject({ ok: true })
    expect(existsSync(join(home, 'cloud-sessions', 's-cancel', 'prepared'))).toBe(true)
    expect(await state.cancel('s-cancel')).toEqual({ ok: true })
    expect(existsSync(join(home, 'cloud-sessions', 's-cancel', 'prepared'))).toBe(false)
  })

  it('keeps the record on a 409 turn-running refusal and records a damaged released copy', async () => {
    const box = await startFakeBox({
      releases: { body: Buffer.from('abc'), declaredSha: 'wrong', declaredBytes: 3 },
    })
    const home = mkdtempSync(join(tmpdir(), 'cloud-host-home-'))
    cleanup.push(() => {
      rmSync(home, { recursive: true, force: true })
    })
    const cwd = projectFolder()
    const { ctx } = makeCtx(home, cwd)
    const restore = envFor(box.origin)
    cleanup.push(restore)
    const state = new CloudSessions(ctx)
    state.start()
    cleanup.push(() => state.dispose())

    expect(await state.prepare('s-bring', BOX_ID)).toMatchObject({ ok: true })
    expect((await state.send('s-bring', BOX_ID, true)).ok).toBe(true)
    const refused = await state.bringBack('s-bring')
    expect(refused).toMatchObject({
      ok: false,
      reason: 'box-refused',
      status: 409,
      code: 'turn_running',
    })
    expect(state.view().records['s-bring']?.lease).toBe('box')

    box.releaseStatus = 200
    box.releaseHeaders = { sha: 'wrong', bytes: 3 }
    const damaged = await state.bringBack('s-bring')
    expect(damaged).toMatchObject({ ok: false, reason: 'damaged' })
    if (damaged.ok || (damaged.reason !== 'damaged' && damaged.reason !== 'not-merged'))
      throw new Error('expected damaged')
    expect(existsSync(damaged.file)).toBe(true)
    expect(state.view().records['s-bring']).toMatchObject({ lease: 'local', status: 'damaged' })
  })

  it("records the chat's title from its session log when the session moves", async () => {
    const box = await startFakeBox()
    const home = mkdtempSync(join(tmpdir(), 'cloud-host-home-'))
    cleanup.push(() => {
      rmSync(home, { recursive: true, force: true })
    })
    const cwd = projectFolder()
    const { ctx } = makeCtx(home, cwd, { title: 'CC old chat' })
    const restore = envFor(box.origin)
    cleanup.push(restore)
    const state = new CloudSessions(ctx)
    state.start()
    cleanup.push(() => state.dispose())

    expect(await state.prepare('s-title', BOX_ID)).toMatchObject({ ok: true })
    const sent = await state.send('s-title', BOX_ID, true)
    expect(sent.ok).toBe(true)
    if (!sent.ok) throw new Error('send failed')
    expect(sent.record.title).toBe('CC old chat')
    expect(state.view().records['s-title']?.title).toBe('CC old chat')
    expect(JSON.parse(readFileSync(join(home, 'cloud-sessions', 's-title.json'), 'utf8'))).toMatchObject({
      title: 'CC old chat',
    })
  })

  it('rechecks a live session without opening persistence', async () => {
    const home = mkdtempSync(join(tmpdir(), 'cloud-host-home-'))
    cleanup.push(() => {
      rmSync(home, { recursive: true, force: true })
    })
    const cwd = projectFolder()
    const { ctx, closed, flushed, opens } = makeCtx(home, cwd, { live: ['s-live'] })
    const state = new CloudSessions(ctx)
    state.start()
    cleanup.push(() => state.dispose())
    expect(await state.inspect('s-live')).toEqual({ live: true })
    const prepared = await state.prepare('s-live', BOX_ID)
    expect(prepared).toEqual({
      ok: false,
      error:
        'This chat is open here, so it cannot move yet: a running chat holds its session. Close ACRYL and reopen it without opening this chat, then use Continue in the cloud on its row in the chat list. Nothing was changed.',
    })
    expect(closed).toEqual([])
    expect(flushed).toEqual([])
    expect(opens).toEqual([])
  })

  it('flushes a live session for the read-only preflight, then closes it before preparing and reopens on cancel', async () => {
    const home = mkdtempSync(join(tmpdir(), 'cloud-host-home-'))
    cleanup.push(() => {
      rmSync(home, { recursive: true, force: true })
    })
    const cwd = projectFolder()
    const { ctx, resolved, closed, flushed, opens } = makeCtx(home, cwd, {
      live: ['s-live'],
      close: async () => {},
    })
    const state = new CloudSessions(ctx)
    state.start()
    cleanup.push(() => state.dispose())

    expect(await state.inspect('s-live')).toEqual({
      live: false,
      inspection: { ok: true, findings: [] },
    })
    expect(flushed).toEqual(['s-live'])
    expect(closed).toEqual([])
    expect(opens.every((entry) => entry.access === 'read')).toBe(true)

    expect(await state.prepare('s-live', BOX_ID)).toMatchObject({ ok: true })
    expect(closed).toEqual(['s-live'])
    expect(opens).toContainEqual({ id: 's-live', access: 'write' })

    expect(await state.cancel('s-live')).toEqual({ ok: true })
    expect(resolved).toEqual(['s-live'])
  })

  it('reports a close failure, leaves the session open, and reopens it when preparing fails after close', async () => {
    const home = mkdtempSync(join(tmpdir(), 'cloud-host-home-'))
    cleanup.push(() => {
      rmSync(home, { recursive: true, force: true })
    })
    const cwd = projectFolder()
    const failing = makeCtx(home, cwd, {
      live: ['s-live'],
      close: async () => {
        throw new Error('close refused')
      },
    })
    const failingState = new CloudSessions(failing.ctx)
    failingState.start()
    cleanup.push(() => failingState.dispose())
    expect(await failingState.prepare('s-live', BOX_ID)).toEqual({
      ok: false,
      error: 'The session could not be stopped here: close refused',
    })
    expect(failing.resolved).toEqual([])
    expect(failing.opens.filter((entry) => entry.access === 'write')).toEqual([])

    const relocked = makeCtx(home, cwd, {
      live: ['s-live'],
      close: async () => {},
      stillLocked: true,
    })
    const relockedState = new CloudSessions(relocked.ctx)
    relockedState.start()
    cleanup.push(() => relockedState.dispose())
    expect(await relockedState.prepare('s-live', BOX_ID)).toEqual({
      ok: false,
      error: 'The session is open in a window or another process. Stop it there first, then move it.',
    })
    expect(relocked.closed).toEqual(['s-live'])
    expect(relocked.resolved).toEqual(['s-live'])
  })
})
