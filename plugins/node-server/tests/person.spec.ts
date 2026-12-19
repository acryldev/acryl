/** Who is attached and what a watcher may do (WebBoxes spec 039): the headers a gate sets, the one rule, and the server applying it to requests and upgrades. */
import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { connect } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { brotliCompressSync, deflateSync, gzipSync } from 'node:zlib'
import { Context } from '@deepseek-ai/cordis'
import { Acryl, apply as routerApply, name as routerName } from '@acryldev/router'
import { afterEach, describe, expect, it } from 'vitest'
import * as nodeServer from '../src/index.ts'
import { currentPerson, isSecretFile, LEVELS_PATH, mayRequest, mayUpgrade, personOf, refusal } from '../src/person.ts'

const PERSON = '00000000-0000-4000-8000-000000000001'
const watch = { id: PERSON, name: 'Ana', level: 1 }
const prompt = { id: PERSON, name: 'Ana', level: 2 }

describe('personOf: the headers of a gate', () => {
  it('reads the person, the name (base64url) and the level; nothing without a level means no gate', () => {
    expect(personOf({ 'x-webbox-person': PERSON, 'x-webbox-name': Buffer.from('Ana Ñ').toString('base64url'), 'x-webbox-level': '2' })).toEqual({ id: PERSON, name: 'Ana Ñ', level: 2 })
    expect(personOf({ 'x-webbox-level': '1' })).toEqual({ id: undefined, name: undefined, level: 1 })
    expect(personOf({})).toBeUndefined()
    expect(personOf({ 'x-webbox-person': PERSON })).toBeUndefined()
    for (const bad of ['0', '5', '2.5', 'abc', '', '-1']) expect(personOf({ 'x-webbox-level': bad }), bad).toBeUndefined()
    expect(personOf({ 'x-webbox-level': '3', 'x-webbox-person': 'not-a-uuid' })?.id).toBeUndefined()
    expect(personOf({ 'x-webbox-level': '3', 'x-webbox-name': 'x'.repeat(500) })?.name).toBeDefined()
  })
})

describe('mayRequest: the watch level reads and never changes', () => {
  it('lets every read and live stream through, by GET or by the Host\'s read calls', () => {
    for (const [method, path] of [
      ['GET', '/'], ['GET', '/app'], ['GET', '/plugins/events'], ['GET', '/api/acryl-blends-frame/app?after=3'], ['GET', '/api/acryl-versions/log?path=%2Fworkspace'],
      ['GET', '/api/acryl-workspace/pty/stream'], ['HEAD', '/'], ['OPTIONS', '/api/session/prompt'],
      ['POST', '/api/session/list'], ['POST', '/api/session/modelCatalog'], ['POST', '/api/agentPresets/list'], ['POST', '/api/permissionPresets/catalog'],
      ['POST', '/api/commands/list'], ['POST', '/api/skills/list'], ['POST', '/api/settings/describe'], ['POST', '/api/acryl-blends-frame/versions/shared'],
      ['POST', '/api/acryl-workspace/files/read'], ['POST', '/api/acryl-workspace/files/tree'], ['POST', '/api/acryl-workspace/git/status'], ['POST', '/api/acryl-workspace/git/diff'],
    ] as const) expect(mayRequest(watch, method, path), `${method} ${path}`).toBe(true)
  })

  it('refuses every change: a prompt and a new chat, a file write, terminal input, a save point and a restore, a branch, git, the door', () => {
    for (const [method, path] of [
      ['POST', '/api/session/prompt'], ['POST', '/api/session/create'], ['POST', '/api/session/uploadFileBinary'],
      ['POST', '/api/acryl-workspace/files/write'], ['POST', '/api/acryl-workspace/pty'], ['POST', '/api/acryl-workspace/pty/input'],
      ['POST', '/api/acryl-workspace/pty/resize'], ['POST', '/api/acryl-workspace/pty/close'],
      ['POST', '/api/acryl-versions/save'], ['POST', '/api/acryl-versions/restore'], ['POST', '/api/acryl-versions/share'],
      ['POST', '/api/acryl-blends-frame/branches/new'], ['POST', '/api/acryl-blends-frame/branches/switch'],
      ['POST', '/api/acryl-workspace/git/commit'], ['POST', '/api/acryl-workspace/git/stage'], ['POST', '/api/acryl-blends-frame/git/push'],
      ['PUT', '/api/anything'], ['PATCH', '/api/anything'], ['DELETE', '/api/anything'], ['POST', '/api/never-heard-of-it'],
      ['POST', '/api/acryl-door/channel/answer'], ['GET', '/api/acryl-door/channel'], ['GET', '/api/acryl-door/channel/ws'], ['POST', '/api/door/call'],
    ] as const) expect(mayRequest(watch, method, path), `${method} ${path}`).toBe(false)
  })

  it('reads the path alone: a query or an encoded segment does not turn a write into a read', () => {
    expect(mayRequest(watch, 'POST', '/api/session/prompt?x=/list')).toBe(false)
    expect(mayRequest(watch, 'POST', '/api/session/prompt#/list')).toBe(false)
    expect(mayRequest(watch, 'POST', '//evil.example/api/session/list/../prompt')).toBe(false)
    expect(mayRequest(watch, 'post', '/api/session/prompt')).toBe(false)
  })

  it('does not limit a person above the watch level', () => {
    for (const level of [2, 3, 4]) {
      expect(mayRequest({ ...prompt, level }, 'POST', '/api/session/prompt')).toBe(true)
      expect(mayRequest({ ...prompt, level }, 'POST', '/api/acryl-door/channel/answer')).toBe(true)
      expect(mayUpgrade({ ...prompt, level }, '/api/acryl-door/channel/ws')).toBe(true)
    }
  })

  it('lets a watcher open the two read sockets, by exact path, and no other: every socket the frame opens is listed here', () => {
    // allowed: the DSH gateway's multiplexed feeds, the state plugin's subscriptions
    for (const path of ['/api/remote.mux', '/api/remote.mux?x=1', '/api/state/ws']) expect(mayUpgrade(watch, path), path).toBe(true)
    // refused: the terminal's keystrokes, the agent panel's run (it starts an agent run), the door, an app's own socket, a path that only looks like a read socket
    for (const path of [
      '/api/acryl-workspace/pty/stream', '/api/agent-panel/run/ws', '/agent-panel/run/ws', '/api/acryl-door/channel/ws?x=1', '/__hmr', '/chat/ws', '/', '',
      '/api/remote.mux/extra', '/api/remote.muxx', '/api/state/ws/x', '/x/api/remote.mux', '//evil.example/api/remote.mux/../acryl-workspace/pty/stream',
    ]) expect(mayUpgrade(watch, path), path).toBe(false)
    for (const level of [2, 3, 4]) expect(mayUpgrade({ ...prompt, level }, '/api/acryl-workspace/pty/stream')).toBe(true)
    // A shared box's terminal, output only: the one terminal socket a watcher opens (WebBoxes spec 039 step 3).
    expect(mayUpgrade({ ...prompt, level: 1 }, '/api/acryl-workspace/pty/watch?id=pty_1&since=0')).toBe(true)
  })

  it('refuses the GETs that act (git fetch, open in an app, host a presentation, a frame token, a snapshot) and lets every other GET through', () => {
    for (const path of [
      '/api/acryl-blends-frame/git/remote?fetch=1', '/api/acryl-blends-frame/git/remote?x=1&fetch=1', '/api/changes.open', '/api/present.open', '/api/present.host',
      '/api/acryl-frame/token/new', '/api/acryl-blends-frame/snapshot/capture',
    ]) expect(mayRequest(watch, 'GET', path), path).toBe(false)
    for (const path of [
      '/api/acryl-blends-frame/git/remote', '/api/acryl-blends-frame/git/remote?fetch=0', '/api/acryl-blends-frame/plugins/registry', '/api/acryl-blends-frame/feedback/shot?id=1',
      '/api/acryl-workspace/files/read?path=a', '/api/acryl-workspace/pty?id=1', '/api/agent-panel/session', '/api/agent-panel/run', '/api/session.export', '/open-in-app/apps',
      '/plugins/events', '/api/state/key',
    ]) expect(mayRequest(watch, 'GET', path), path).toBe(true)
    // a person above the watch level does all of it
    expect(mayRequest(prompt, 'GET', '/api/acryl-blends-frame/git/remote?fetch=1')).toBe(true)
  })
})

const contexts: Context[] = []
afterEach(async () => {
  while (contexts.length > 0) await contexts.pop()?.fiber.dispose()
})

async function boot(): Promise<Context> {
  const ctx = new Context()
  contexts.push(ctx)
  await ctx.plugin({ name: routerName, apply: routerApply })
  await ctx.plugin(nodeServer, {})
  ctx.router.route(
    '/',
    new Acryl()
      .get('/who', (c) => c.json(currentPerson() ?? null))
      .get('/state', (c) => c.json({ ok: true }))
      .post('/api/session/prompt', (c) => c.json({ sent: true }))
      .post('/api/session/list', (c) => c.json({ items: [] })),
  )
  return ctx
}
const ask = (ctx: Context, path: string, headers: Record<string, string> = {}, method = 'GET') => fetch(`${ctx.nodeServer.url}${path}`, { method, headers })
const gate = (level: number) => ({ 'x-webbox-person': PERSON, 'x-webbox-name': Buffer.from('Ana').toString('base64url'), 'x-webbox-level': String(level) })

describe('secret files: a watcher reads every file but these', () => {
  const watcher = { id: undefined, name: undefined, level: 1 }
  const read = (file: string) => `/api/acryl-workspace/files/read?path=%2Fworkspace&file=${encodeURIComponent(file)}`
  it('refuses a watcher the secret files by name, in any folder, and nobody above the watch level', async () => {
    for (const file of ['.env', '.env.local', 'config/.env.production', 'certs/server.pem', 'tls.key', '.ssh/id_ed25519', 'id_rsa.pub', '.npmrc', 'secrets.json', 'credentials.json'])
      expect(mayRequest(watcher, 'GET', read(file)), file).toBe(false)
    for (const file of ['src/env.ts', 'README.md', '.env-example.md', 'keyboard.ts', 'docs/secrets-howto.md'])
      expect(mayRequest(watcher, 'GET', read(file)), file).toBe(true)
    expect(mayRequest({ ...watcher, level: 2 }, 'GET', read('.env'))).toBe(true)
    expect(isSecretFile('a\\b\\.env')).toBe(true)
    for (const path of ['.env/', '.env/.', 'config/.env/']) expect(isSecretFile(path), path).toBe(true)
    const body = await (await refusal(new Request(`http://host.invalid${read('.env')}`))).json() as { error: { code: string } }
    expect(body.error.code).toBe('watch_secret')
  })
})

describe('watcher responses never carry a secret file', () => {
  it('drops secret paths from every diff, search, status, tree, chat-save, changes summary and RPC list, and refuses their content', async () => {
    const repo = mkdtempSync(join(tmpdir(), 'acryl-watch-secret-'))
    const git = (...args: string[]): string => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...args], {
      cwd: repo, encoding: 'utf8', env: { ...process.env, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_SYSTEM: '/dev/null' },
    })
    git('init', '-q', '-b', 'main')
    writeFileSync(join(repo, '.env'), 'API_TOKEN=OLD_SECRET_VALUE_123\n')
    writeFileSync(join(repo, 'keep.txt'), 'readable\n')
    git('add', '.env', 'keep.txt')
    git('commit', '-q', '-m', 'init')
    writeFileSync(join(repo, '.env'), 'API_TOKEN=NEW_SECRET_VALUE_456\n')
    writeFileSync(join(repo, 'keep.txt'), 'readable changed\n')
    git('add', '.env', 'keep.txt')
    git('commit', '-q', '-m', 'change the env')
    const committedDiff = git('diff', 'HEAD~1', 'HEAD', '--', '.env')
    const wholeDiff = git('diff', 'HEAD~1', 'HEAD')
    const logPatch = git('log', '-p', '-1')
    writeFileSync(join(repo, '.env'), 'API_TOKEN=NEW_SECRET_VALUE_456\nEXTRA_SECRET=WORKING_SECRET_789\n')
    const workingDiff = git('diff', 'HEAD', '--', '.env')
    expect(committedDiff).toContain('OLD_SECRET_VALUE_123')
    expect(committedDiff).toContain('NEW_SECRET_VALUE_456')
    expect(workingDiff).toContain('WORKING_SECRET_789')
    expect(wholeDiff).toContain('.env')
    expect(wholeDiff).toContain('keep.txt')
    expect(logPatch).toContain('NEW_SECRET_VALUE_456')

    const ctx = new Context()
    contexts.push(ctx)
    await ctx.plugin({ name: routerName, apply: routerApply })
    await ctx.plugin(nodeServer, {})
    const leak = ['OLD_SECRET_VALUE_123', 'NEW_SECRET_VALUE_456', 'WORKING_SECRET_789']
    const app = new Acryl()
      .get('/api/acryl-workspace/git/diff', (c) => {
        const file = c.req.query('file') ?? ''
        return c.json({ path: repo, file, text: file === '.env' ? workingDiff : 'readable diff\n', binary: false, truncated: false })
      })
      .get('/api/acryl-workspace/git/status', c => c.json({
        path: repo, branch: 'main', truncated: false,
        changes: [
          { path: '.env', code: 'M', staged: false, added: 1, removed: 1 },
          { path: 'renamed.txt', oldPath: '.env', code: 'R', staged: true, added: 0, removed: 0 },
          { path: 'keep.txt', code: 'M', staged: false, added: 1, removed: 0 },
        ],
      }))
      .get('/api/acryl-workspace/files/tree', c => c.json({
        path: repo, dir: '', truncated: false,
        entries: [{ name: '.env', kind: 'file' }, { name: 'keep.txt', kind: 'file' }, { name: 'certs', kind: 'dir' }],
      }))
      .get('/api/acryl-workspace/git/search', c => c.json({
        path: repo, query: 'SECRET', mode: 'content', truncated: false,
        hits: [{ file: '.env', line: 1, text: 'API_TOKEN=NEW_SECRET_VALUE_456' }, { file: 'keep.txt', line: 1, text: 'readable match' }],
      }))
      .get('/api/acryl-blends-frame/chat-saves', c => c.json({
        saves: [{ turn: 1, files: ['.env', 'keep.txt'], hash: 'abc1234', version: 1, subject: 'turn' }],
      }))
      .get('/api/changes.summary', c => c.json({
        turn: 1, cwd: repo, total: 2, added: 2, deleted: 1,
        files: [
          { path: '.env', display: '.env', added: 1, deleted: 1 },
          { path: 'keep.txt', display: 'keep.txt', added: 1, deleted: 0 },
        ],
      }))
      .get('/api/changes.diff', c => c.json({
        kind: 'text', path: '.env', display: '.env', before: true, after: true, coarse: false,
        hunks: [{ oldStart: 1, oldLines: 1, newStart: 1, newLines: 1, lines: ['-API_TOKEN=OLD_SECRET_VALUE_123', '+API_TOKEN=NEW_SECRET_VALUE_456'] }],
      }))
      .post('/api/workspaceFiles/read', c => c.json({
        type: 'server-response', rpcId: 'r1',
        result: { ok: true, value: { absolutePath: join(repo, '.env'), version: 'v1', offset: 1, text: 'API_TOKEN=NEW_SECRET_VALUE_456', lines: 1, eof: true } },
      }))
      .post('/api/workspaceFiles/list', c => c.json({
        type: 'server-response', rpcId: 'r2',
        result: { ok: true, value: { path: '', truncated: false, entries: [{ name: '.env', type: 'file' }, { name: 'keep.txt', type: 'file' }] } },
      }))
      .post('/api/workspaceFiles/search', c => c.json({
        type: 'server-response', rpcId: 'r3',
        result: { ok: true, value: { truncated: false, incomplete: false, matches: [{ path: '.env', type: 'file' }, { path: 'keep.txt', type: 'file' }] } },
      }))
      .get('/api/acryl-workspace/git/status-encoded', (c) => {
        const enc = c.req.query('enc') ?? 'gzip'
        const payload = JSON.stringify({
          path: repo, branch: 'main', truncated: false,
          changes: [
            { path: '.env', code: 'M', staged: false, added: 1, removed: 1 },
            { path: 'keep.txt', code: 'M', staged: false, added: 1, removed: 1 },
          ],
        })
        const raw = Buffer.from(payload)
        if (enc === 'gzip') return new Response(gzipSync(raw), { headers: { 'content-type': 'application/json', 'content-encoding': 'gzip' } })
        if (enc === 'br') return new Response(brotliCompressSync(raw), { headers: { 'content-type': 'application/json', 'content-encoding': 'br' } })
        if (enc === 'deflate') return new Response(deflateSync(raw), { headers: { 'content-type': 'application/json', 'content-encoding': 'deflate' } })
        return new Response(Buffer.from('encoded with an unknown algorithm'), { headers: { 'content-type': 'application/json', 'content-encoding': 'zstd' } })
      })
      .get('/api/acryl-workspace/git/diff-all', c => c.json({ path: repo, text: wholeDiff }))
      .get('/api/acryl-workspace/git/log', c => c.req.query('json') === '1'
        ? c.json({ path: repo, log: logPatch })
        : new Response(logPatch, { headers: { 'content-type': 'text/x-diff' } }))
      .get('/api/acryl-workspace/files/raw', () => new Response('API_TOKEN=NEW_SECRET_VALUE_456\n', { headers: { 'content-type': 'text/plain' } }))
      .get('/api/session.markdown', () => new Response('# chat\nAPI_TOKEN=NEW_SECRET_VALUE_456\n', { headers: { 'content-type': 'text/markdown; charset=utf-8' } }))
      .get('/api/session.export', () => new Response(Buffer.from('PK\x03\x04API_TOKEN=NEW_SECRET_VALUE_456'), { headers: { 'content-type': 'application/zip' } }))
    ctx.router.route('/', app)
    const ask = (path: string, headers: Record<string, string>, method = 'GET') => fetch(`${ctx.nodeServer.url}${path}`, { method, headers })
    try {
      const diff = await ask(`/api/acryl-workspace/git/diff?path=${encodeURIComponent(repo)}&file=.env`, gate(1))
      expect(diff.status).toBe(403)
      expect(diff.headers.get('x-webbox-refused')).toBe('watch')
      const diffText = await diff.text()
      expect(diffText).not.toContain('.env')
      for (const value of leak) expect(diffText).not.toContain(value)
      expect((JSON.parse(diffText) as { error: { code: string } }).error.code).toBe('watch_secret')
      expect(await (await ask(`/api/acryl-workspace/git/diff?path=${encodeURIComponent(repo)}&file=keep.txt`, gate(1))).json()).toMatchObject({ file: 'keep.txt', text: 'readable diff\n' })
      expect(await (await ask(`/api/acryl-workspace/git/diff?path=${encodeURIComponent(repo)}&file=.env`, gate(2))).text()).toContain('WORKING_SECRET_789')

      const status = await (await ask('/api/acryl-workspace/git/status', gate(1))).json() as { changes: Array<{ path: string; oldPath?: string }> }
      expect(status.changes.map(change => change.path)).toEqual(['keep.txt'])
      const tree = await (await ask('/api/acryl-workspace/files/tree', gate(1))).json() as { entries: Array<{ name: string }> }
      expect(tree.entries.map(entry => entry.name)).toEqual(['keep.txt', 'certs'])
      const search = await (await ask('/api/acryl-workspace/git/search', gate(1))).json() as { hits: Array<{ file: string; text?: string }> }
      expect(search.hits).toEqual([{ file: 'keep.txt', line: 1, text: 'readable match' }])
      const saves = await (await ask('/api/acryl-blends-frame/chat-saves', gate(1))).json() as { saves: Array<{ files: string[] }> }
      expect(saves.saves[0]?.files).toEqual(['keep.txt'])
      const summary = await (await ask('/api/changes.summary', gate(1))).json() as { files: Array<{ path: string }>; total: number; added: number; deleted: number }
      expect(summary.files.map(file => file.path)).toEqual(['keep.txt'])
      expect(summary).toMatchObject({ total: 1, added: 1, deleted: 0 })
      const changeDiff = await ask('/api/changes.diff', gate(1))
      expect(changeDiff.status).toBe(403)
      for (const value of leak) expect(await changeDiff.clone().text()).not.toContain(value)

      for (const [path, method] of [
        ['/api/workspaceFiles/read', 'POST'],
        ['/api/workspaceFiles/list', 'POST'],
        ['/api/workspaceFiles/search', 'POST'],
      ] as const) {
        const answer = await ask(path, { ...gate(1), 'content-type': 'application/json' }, method)
        const text = await answer.text()
        for (const value of leak) expect(text, path).not.toContain(value)
        expect(text, path).not.toContain('.env')
      }
      expect(await (await ask('/api/workspaceFiles/read', { ...gate(1), 'content-type': 'application/json' }, 'POST')).status).toBe(403)
      const list = await (await ask('/api/workspaceFiles/list', { ...gate(1), 'content-type': 'application/json' }, 'POST')).json() as { result: { value: { entries: Array<{ name: string }> } } }
      expect(list.result.value.entries.map(entry => entry.name)).toEqual(['keep.txt'])
      const matches = await (await ask('/api/workspaceFiles/search', { ...gate(1), 'content-type': 'application/json' }, 'POST')).json() as { result: { value: { matches: Array<{ path: string }> } } }
      expect(matches.result.value.matches.map(match => match.path)).toEqual(['keep.txt'])

      // Prompt-level and local callers still get the full answers.
      expect(await (await ask('/api/workspaceFiles/read', { ...gate(2), 'content-type': 'application/json' }, 'POST')).text()).toContain('NEW_SECRET_VALUE_456')
      expect(await (await ask('/api/changes.diff', gate(2))).text()).toContain('OLD_SECRET_VALUE_123')
      const promptSummary = await (await ask('/api/changes.summary', gate(2))).json() as { files: Array<{ path: string }>; total: number }
      expect(promptSummary.files.map(file => file.path)).toEqual(['.env', 'keep.txt'])
      expect(promptSummary.total).toBe(2)

      // Encoded responses are decoded and filtered; an encoding that cannot be decoded is refused, never passed through.
      for (const enc of ['gzip', 'br', 'deflate']) {
        const encoded = await ask(`/api/acryl-workspace/git/status-encoded?enc=${enc}`, gate(1))
        expect(encoded.status, enc).toBe(200)
        const text = await encoded.text()
        expect(text, enc).not.toContain('.env')
        for (const value of leak) expect(text, enc).not.toContain(value)
        expect((JSON.parse(text) as { changes: Array<{ path: string }> }).changes.map(change => change.path), enc).toEqual(['keep.txt'])
      }
      const unknownEncoded = await ask('/api/acryl-workspace/git/status-encoded?enc=zstd', gate(1))
      expect(unknownEncoded.status).toBe(403)
      expect(unknownEncoded.headers.get('x-webbox-refused')).toBe('watch')
      const promptEncoded = await ask('/api/acryl-workspace/git/status-encoded?enc=gzip', gate(2))
      expect(await promptEncoded.text()).toContain('.env')

      // No whole-repository diff from the diff route without a file; a JSON whole-repo diff or git log -p is redacted by section.
      for (const path of [`/api/acryl-workspace/git/diff?path=${encodeURIComponent(repo)}`, `/api/acryl-workspace/git/diff?path=${encodeURIComponent(repo)}&file=`]) {
        const whole = await ask(path, gate(1))
        expect(whole.status, path).toBe(403)
        const text = await whole.text()
        for (const value of leak) expect(text, path).not.toContain(value)
      }
      const wholeJson = await ask('/api/acryl-workspace/git/diff-all', gate(1))
      const wholeJsonText = await wholeJson.text()
      expect(wholeJson.status).toBe(200)
      expect(wholeJsonText).not.toContain('.env')
      for (const value of leak) expect(wholeJsonText).not.toContain(value)
      expect(wholeJsonText).toContain('keep.txt')
      expect(await (await ask('/api/acryl-workspace/git/diff-all', gate(2))).text()).toContain('NEW_SECRET_VALUE_456')

      // Non-JSON text diffs, raw file text and session exports are refused; the JSON commit log is redacted by diff section.
      for (const path of ['/api/acryl-workspace/git/log', '/api/acryl-workspace/files/raw', '/api/session.markdown', '/api/session.export']) {
        const refused = await ask(path, gate(1))
        expect(refused.status, path).toBe(403)
        const text = await refused.text()
        for (const value of leak) expect(text, path).not.toContain(value)
        expect(text, path).not.toContain('.env')
      }
      expect(await (await ask('/api/acryl-workspace/git/log', gate(2))).text()).toContain('NEW_SECRET_VALUE_456')
      expect(await (await ask('/api/session.markdown', gate(2))).text()).toContain('NEW_SECRET_VALUE_456')
      const logJson = await ask('/api/acryl-workspace/git/log?json=1', gate(1))
      const logJsonText = await logJson.text()
      expect(logJson.status).toBe(200)
      expect(logJsonText).not.toContain('.env')
      for (const value of leak) expect(logJsonText).not.toContain(value)
      expect(logJsonText).toContain('keep.txt')

      // POSTs that write under a read-looking last segment are refused at the watch level (renaming .env must not make it readable).
      for (const path of ['/api/acryl-workspace/files/entry', '/api/acryl-workspace/projects', '/api/acryl-workspace/brief', '/api/acryl-workspace/agent-status']) {
        expect(mayRequest(watch, 'POST', path), path).toBe(false)
        const refused = await ask(path, { ...gate(1), 'content-type': 'application/json' }, 'POST')
        expect(refused.status, path).toBe(403)
        expect(refused.headers.get('x-webbox-refused'), path).toBe('watch')
      }
    } finally {
      rmSync(repo, { recursive: true, force: true })
    }
  })
})

describe('the server applies it', () => {
  it('a watcher reads and is refused every change with a message; the refused call never reaches the router', async () => {
    const ctx = await boot()

    expect((await ask(ctx, '/state', gate(1))).status).toBe(200)
    expect((await ask(ctx, '/api/session/list', gate(1), 'POST')).status).toBe(200)
    const refused = await ask(ctx, '/api/session/prompt', gate(1), 'POST')
    expect(refused.status).toBe(403)
    expect(refused.headers.get('x-webbox-refused')).toBe('watch')
    expect(((await refused.json()) as { error: { code: string; message: string } }).error).toMatchObject({ code: 'watch_only', message: expect.stringContaining('Prompt level') })
  })

  it('answers a refused call of the Host\'s remote protocol with its own error envelope (so the page shows the message), and anything else with a plain 403', async () => {
    const ctx = await boot()
    const call = (body: string, headers: Record<string, string> = {}) =>
      fetch(`${ctx.nodeServer.url}/api/session/prompt`, { method: 'POST', headers: { 'content-type': 'application/json', ...gate(1), ...headers }, body })

    const refused = await call(JSON.stringify({ type: 'client-request', rpcId: 'rpc-7', method: 'session/prompt', payload: {} }))
    expect(refused.status).toBe(200)
    expect(await refused.json()).toEqual({
      type: 'server-response',
      rpcId: 'rpc-7',
      result: { ok: false, error: { code: 'watch_only', message: expect.stringContaining('Prompt level'), details: {} } },
    })
    for (const body of ['not json', '{}', JSON.stringify({ type: 'client-request' }), JSON.stringify({ type: 'client-request', rpcId: 7 }), JSON.stringify({ type: 'other', rpcId: 'r' })]) {
      const plain = await call(body)
      expect(plain.status, body).toBe(403)
      expect(plain.headers.get('x-webbox-refused')).toBe('watch')
    }
    // a refused GET is a 403, never an envelope
    expect((await ask(ctx, '/api/changes.open', gate(1))).status).toBe(403)
  })

  it('a person at Prompt or above, or nobody behind a gate, is served as before', async () => {
    const ctx = await boot()

    expect((await ask(ctx, '/api/session/prompt', gate(2), 'POST')).status).toBe(200)
    expect((await ask(ctx, '/api/session/prompt', gate(4), 'POST')).status).toBe(200)
    expect((await ask(ctx, '/api/session/prompt', {}, 'POST')).status).toBe(200)
    // a bad level is no level: the Host is not behind a gate that says who people are
    expect((await ask(ctx, '/api/session/prompt', { 'x-webbox-level': 'abc' }, 'POST')).status).toBe(200)
  })

  it('the route sees the person of its own request, and a request without one sees none', async () => {
    const ctx = await boot()

    expect(await (await ask(ctx, '/who', gate(3))).json()).toEqual({ id: PERSON, name: 'Ana', level: 3 })
    expect(await (await ask(ctx, '/who')).json()).toBeNull()
    const [a, b] = await Promise.all([ask(ctx, '/who', { ...gate(1), 'x-webbox-person': '00000000-0000-4000-8000-00000000000a' }), ask(ctx, '/who', gate(2))])
    expect(((await a.json()) as { level: number }).level).toBe(1)
    expect(((await b.json()) as { level: number }).level).toBe(2)
  })

  it('answers the gate\'s question whether levels are enforced, before anything else, for anyone', async () => {
    const ctx = await boot()

    for (const headers of [gate(1), gate(4), {}]) {
      const answer = await ask(ctx, LEVELS_PATH, headers)
      expect(answer.status).toBe(204)
      expect(answer.headers.get('x-webbox-levels')).toBe('1')
    }
  })

  it('refuses a watcher every socket but the read ones, with a 403 before any handshake, and does not touch the server for others', async () => {
    const ctx = await boot()
    const { port } = ctx.nodeServer
    const upgrade = (path: string, headers: Record<string, string>) =>
      new Promise<string>((resolve) => {
        const socket = connect(port, '127.0.0.1', () => {
          const lines = [`GET ${path} HTTP/1.1`, `Host: 127.0.0.1:${port}`, 'Connection: Upgrade', 'Upgrade: websocket', 'Sec-WebSocket-Version: 13', 'Sec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==', ...Object.entries(headers).map(([k, v]) => `${k}: ${v}`)]
          socket.write(`${lines.join('\r\n')}\r\n\r\n`)
        })
        let data = ''
        socket.on('data', (chunk) => { data += chunk.toString() })
        socket.on('close', () => { resolve(data.split('\r\n')[0] ?? '') })
        setTimeout(() => { socket.destroy() }, 500)
      })

    for (const path of ['/api/acryl-door/channel/ws', '/api/acryl-workspace/pty/stream', '/api/agent-panel/run/ws', '/anything/else'])
      expect(await upgrade(path, gate(1)), path).toBe('HTTP/1.1 403 Forbidden')
    for (const path of ['/api/acryl-door/channel/ws', '/api/acryl-workspace/pty/stream'])
      expect(await upgrade(path, gate(2)), path).not.toBe('HTTP/1.1 403 Forbidden')
    // a read socket is not refused by the person rule (nobody here serves it, so the server answers as it does for any socket nobody claimed)
    expect(await upgrade('/api/remote.mux', gate(1))).not.toBe('HTTP/1.1 403 Forbidden')
    expect(await upgrade('/api/state/ws', gate(1))).not.toBe('HTTP/1.1 403 Forbidden')
    expect((await ask(ctx, '/state')).status).toBe(200)
  })
})
