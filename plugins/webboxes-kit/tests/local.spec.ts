import { type ChildProcess, spawn } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createKit, KitError, localKit } from '../src/index.ts'
import { BOX, fakeBroker, gave, OTHER, SECRET, signed, signedCall, TOKEN, toolResult } from './fake-broker.ts'

const freePort = () =>
  new Promise<number>((resolve) => {
    const probe = createServer().listen(0, '127.0.0.1', () => {
      const { port } = probe.address() as { port: number }
      probe.close(() => resolve(port))
    })
  })

type Running = { name: string; port: number; process: ChildProcess; stop(): Promise<void>; act(body: Record<string, unknown>): Promise<any> }

/** Starts the echo Blend as its own process, with `env` as its environment. */
async function startBlend(name: string, env: Record<string, string>): Promise<Running> {
  const port = await freePort()
  const child = spawn(process.execPath, [new URL('./fixtures/echo-blend.ts', import.meta.url).pathname], {
    env: { PATH: process.env.PATH ?? '', PORT: String(port), WEBBOXES_BOX_NAME: name, ...env },
    stdio: ['ignore', 'pipe', 'inherit'],
  })
  await new Promise<void>((resolve, reject) => {
    child.once('exit', (code) => reject(new Error(`${name} exited with ${code}`)))
    child.stdout?.on('data', (chunk: Buffer) => chunk.toString().includes('ready') && resolve())
  })
  return {
    name,
    port,
    process: child,
    stop: () =>
      new Promise((resolve) => {
        child.removeAllListeners('exit')
        child.once('exit', () => resolve())
        child.kill('SIGTERM')
      }),
    act: async (body) => (await fetch(`http://127.0.0.1:${port}/do`, { method: 'POST', body: JSON.stringify(body) })).json(),
  }
}

describe('SC-004: two Blends on a laptop, as separate processes, talking the same way', () => {
  let dir: string
  let ledger: Running
  let notes: Running

  beforeAll(async () => {
    dir = mkdtempSync(join(tmpdir(), 'webboxes-kit-'))
    ;[ledger, notes] = await Promise.all([
      startBlend('ledger', { WEBBOXES_LOCAL_DIR: dir }),
      startBlend('notes', { WEBBOXES_LOCAL_DIR: dir }),
    ])
  })
  afterAll(async () => {
    await Promise.all([ledger?.stop(), notes?.stop()])
    rmSync(dir, { recursive: true, force: true })
  })

  it('calls the other Blend\'s operation, which sees the caller box and the one local person', async () => {
    expect(await ledger.act({ action: 'call', box: 'notes', name: 'echo.say', input: { n: 1 } })).toEqual({
      result: { said: { n: 1 }, by: 'notes', from: 'ledger', person: 'local' },
    })
    expect((await notes.act({ action: 'call', box: 'ledger', name: 'echo.say', input: { n: 2 } })).result.from).toBe('notes')
  })

  it('publishes an event that the other Blend receives, and not the publisher itself', async () => {
    expect(await ledger.act({ action: 'publish', name: 'echo.ping', input: { hello: 'world' } })).toEqual({ result: { attempted: 1 } })
    const { result } = await notes.act({ action: 'call', box: 'notes', name: 'echo.seen' })
    expect(result.seen).toEqual([{ type: 'echo.ping', source: 'ledger', data: { hello: 'world' } }])
    expect((await ledger.act({ action: 'call', box: 'ledger', name: 'echo.seen' })).result.seen).toEqual([])
  })

  it('asks the other Blend\'s agent', async () => {
    const { result } = await ledger.act({ action: 'ask', box: 'notes', input: 'what changed?' })
    expect(result).toMatchObject({ state: 'completed', text: 'notes heard "what changed?" from ledger' })
  })

  it('says so in plain words for a box that is not running, and for an operation it does not offer', async () => {
    expect((await ledger.act({ action: 'call', box: 'ghost', name: 'echo.say' })).error).toMatchObject({ code: 'not_found', message: expect.stringContaining('No box named ghost is running on this machine') })
    expect((await ledger.act({ action: 'call', box: 'notes', name: 'echo.nope' })).error).toMatchObject({ code: 'not_found', message: 'Box notes does not offer echo.nope.' })
  })

  it('forgets a Blend that stopped', async () => {
    const third = await startBlend('third', { WEBBOXES_LOCAL_DIR: dir })
    expect((await ledger.act({ action: 'call', box: 'third', name: 'echo.say', input: 1 })).result.by).toBe('third')
    await third.stop()
    expect((await ledger.act({ action: 'call', box: 'third', name: 'echo.say', input: 1 })).error.code).toBe('not_found')
  })
})

describe('SC-004: the same Blend, unchanged, in a box (platform provider)', () => {
  it('serves the broker\'s calls and signed events, and its own calls reach the platform', async () => {
    const broker = await fakeBroker()
    const box = await startBlend('accounting', {
      WEBBOXES_BROKER_URL: broker.url,
      WEBBOXES_BOX_TOKEN: TOKEN,
      WEBBOXES_WEBHOOK_SECRET: SECRET.toString('base64'),
    })
    try {
      // the platform calls an operation of the box, signed, with its envelope
      const callBody = JSON.stringify({ n: 3 })
      const call = await fetch(`http://127.0.0.1:${box.port}/operations/echo.say`, {
        method: 'POST',
        headers: signedCall('/operations/echo.say', callBody, { org: 'org1', person: 'u1', callerBox: OTHER }),
        body: callBody,
      })
      expect(await call.json()).toEqual({ said: { n: 3 }, by: 'accounting', from: OTHER, person: 'u1' })

      // the platform delivers a signed event
      const body = JSON.stringify({ specversion: '1.0', id: 'evt_9', type: 'echo.ping', source: OTHER, time: 'now', data: { n: 4 } })
      const delivered = await fetch(`http://127.0.0.1:${box.port}/webboxes/events`, { method: 'POST', headers: signed(body), body })
      expect(delivered.status).toBe(200)
      const seen = await fetch(`http://127.0.0.1:${box.port}/operations/echo.seen`, { method: 'POST', headers: signedCall('/operations/echo.seen', '', { org: 'org1' }) })
      expect(await seen.json()).toEqual({ seen: [{ type: 'echo.ping', source: OTHER, data: { n: 4 } }] })

      // the box's own call goes out to the broker with the box credential
      broker.state.reply = (r) => ({ body: toolResult(r.body.id, gave({ said: 'x', by: 'planner' })) })
      expect(await box.act({ action: 'call', box: OTHER, name: 'echo.say', input: 5 })).toEqual({ result: { said: 'x', by: 'planner' } })
      expect(broker.seen.at(-1)).toMatchObject({ path: `/api/boxes/${OTHER}/mcp`, authorization: `Bearer ${TOKEN}` })

      broker.state.reply = () => ({ status: 202, body: { ok: true, attempted: 1 } })
      expect(await box.act({ action: 'publish', name: 'echo.ping', input: {} })).toEqual({ result: { attempted: 1 } })
      expect(broker.seen.at(-1)?.path).toBe(`/api/boxes/${BOX}/events`)
    } finally {
      await box.stop()
      await broker.close()
    }
  })
})

describe('local provider: no signatures', () => {
  it('answers an unsigned call that carries the envelope and refuses a request without it, as before', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'webboxes-kit-'))
    const kit = localKit({ name: 'solo', url: 'http://127.0.0.1:1', dir })
    kit.boxes.offer('echo.say', (input, caller) => ({ input, caller }))
    try {
      const answer = await kit.handle(
        new Request('http://box/operations/echo.say', { method: 'POST', headers: { 'webboxes-org': 'local', 'webboxes-caller-box': 'ledger' }, body: '{"n":1}' }),
      )
      expect(answer?.status).toBe(200)
      expect(await answer?.json()).toEqual({ input: { n: 1 }, caller: { org: 'local', box: 'ledger' } })
      expect((await kit.handle(new Request('http://box/operations/echo.say', { method: 'POST', body: '{}' })))?.status).toBe(404)
    } finally {
      await kit.close()
      rmSync(dir, { recursive: true, force: true })
    }
  })
})

describe('createKit', () => {
  it('uses the platform provider when the box environment is there, and the local one otherwise', () => {
    expect(createKit({ env: { WEBBOXES_BROKER_URL: 'http://x/api/boxes', WEBBOXES_BOX_TOKEN: TOKEN } }).provider).toBe('platform')
    const dir = mkdtempSync(join(tmpdir(), 'webboxes-kit-'))
    try {
      expect(createKit({ env: { WEBBOXES_BOX_NAME: 'solo', PORT: '4000', WEBBOXES_LOCAL_DIR: dir } }).provider).toBe('local')
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  it('says what is missing outside the platform', () => {
    expect(() => createKit({ env: {} })).toThrow(KitError)
    expect(() => createKit({ env: {} })).toThrow(/WEBBOXES_BOX_NAME/)
  })

  it('refuses a local name that is not safe as a file name', () => {
    expect(() => localKit({ name: '../x', url: 'http://127.0.0.1:1' })).toThrow(/lowercase letters/)
  })
})
