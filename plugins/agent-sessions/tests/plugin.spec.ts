import { createServer, type Server } from 'node:http'
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Context } from '@deepseek-ai/cordis'
import SystemPrompt from '@deepseek-ai/dsh-system-prompt'
import ToolRuntime from '@deepseek-ai/dsh-tools'
import { acquireWriterLock } from '@acryldev/durable/plugin'
import type { Acryl } from '@acryldev/blends'
import { afterEach, describe, expect, test } from 'vitest'
import * as plugin from '../src/index.ts'
import { AGENT_SESSIONS_API_PREFIX } from '../src/contract.ts'
import { call, post } from './call.ts'

const cleanup: Array<() => unknown> = []
afterEach(async () => {
  while (cleanup.length > 0) await cleanup.pop()?.()
})

/** A model endpoint that answers every request with "pong", and the Authorization header of each. */
async function modelEndpoint() {
  const seen: string[] = []
  const server: Server = createServer((req, res) => {
    seen.push(String(req.headers.authorization))
    req.resume()
    res.writeHead(200, { 'content-type': 'text/event-stream' })
    res.write(`data: ${JSON.stringify({ id: 'x', object: 'chat.completion.chunk', choices: [{ index: 0, delta: { role: 'assistant', content: 'pong' } }] })}\n\n`)
    res.write(`data: ${JSON.stringify({ id: 'x', object: 'chat.completion.chunk', choices: [{ index: 0, delta: {}, finish_reason: 'stop' }], usage: { prompt_tokens: 3, completion_tokens: 1, total_tokens: 4 } })}\n\n`)
    res.end('data: [DONE]\n\n')
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  cleanup.push(() => new Promise<void>((resolve) => { server.close(() => resolve()); server.closeAllConnections() }))
  return { seen, baseUrl: `http://127.0.0.1:${(server.address() as { port: number }).port}/v1` }
}

/** The plugin's own fiber is up when `apply` returns; the child durable plugin follows (it waits for its model provider), so the route answers 503 until then. */
async function whenRunning(app: Acryl): Promise<void> {
  for (let i = 0; i < 100; i += 1) {
    if ((await call(app, `${AGENT_SESSIONS_API_PREFIX}/sessions/probe`)).status !== 503) return
    await new Promise((resolve) => setTimeout(resolve, 20))
  }
  throw new Error('the durable session server did not start')
}

/** The services the plugin injects: DSH's real tool registry, the app instance, and a router that keeps what is mounted. */
async function host(options: { withTools?: boolean } = {}) {
  const home = mkdtempSync(join(tmpdir(), 'agent-sessions-'))
  cleanup.push(() => rmSync(home, { recursive: true, force: true }))
  const root = new Context()
  const mounted: Acryl[] = []
  const prefixes: string[] = []
  root.provide('appInstance', { home })
  root.provide('router', { route: (_path: string, app: Acryl) => void mounted.push(app) })
  root.provide('routerHttp', { mount: (prefix: string) => void prefixes.push(prefix) })
  if (options.withTools !== false) {
    await root.plugin(SystemPrompt)
    await root.plugin(ToolRuntime)
  }
  return { root, home, mounted, prefixes }
}

describe('the agent-sessions Host plugin', () => {
  test('off by default: it mounts nothing and opens nothing', async () => {
    const { root, home, mounted } = await host()
    await root.plugin(plugin as never, {} as never).await()
    expect(mounted).toEqual([])
    expect(readdirSync(home)).toEqual([])
  })

  test('PENDING until the app has DSH tools; then the chat runs through the route, the key stays out of the session file, the tools are offered', async () => {
    const endpoint = await modelEndpoint()
    const { root, home, mounted, prefixes } = await host({ withTools: false })
    const key = 'sk-test-SECRET-0123456789'
    const fiber = root.plugin(plugin as never, { enabled: true, models: { apiKey: key, baseUrl: endpoint.baseUrl } } as never)
    await new Promise((resolve) => setTimeout(resolve, 50))
    expect(mounted).toEqual([])
    await root.plugin(SystemPrompt)
    await root.plugin(ToolRuntime)
    await fiber.await()
    expect(prefixes).toEqual([AGENT_SESSIONS_API_PREFIX])
    expect(mounted).toHaveLength(1)
    const app = mounted[0]!
    await whenRunning(app)
    const res = await post(app, `${AGENT_SESSIONS_API_PREFIX}/sessions/s1/submit`, { content: 'ping', wait: true })
    expect(await res.json()).toMatchObject({ status: 'done' })
    expect(endpoint.seen).toEqual([`Bearer ${key}`])
    expect((await call(app, `${AGENT_SESSIONS_API_PREFIX}/sessions/s1`)).status).toBe(200)
    await fiber.dispose()
    const dir = join(home, 'durable')
    for (const name of readdirSync(dir)) expect(readFileSync(join(dir, name)).includes(key), name).toBe(false)
  })

  test('disposal frees every writer lock: the same session file opens again', async () => {
    const endpoint = await modelEndpoint()
    const { root, home, mounted } = await host()
    const fiber = root.plugin(plugin as never, { enabled: true, models: { apiKey: 'sk-test-0123456789012345', baseUrl: endpoint.baseUrl } } as never)
    await fiber.await()
    await whenRunning(mounted[0]!)
    await post(mounted[0]!, `${AGENT_SESSIONS_API_PREFIX}/sessions/s1/submit`, { content: 'ping', wait: true })
    expect(() => acquireWriterLock(join(home, 'durable', 's1.sqlite'))).toThrow()
    await fiber.dispose()
    const lock = acquireWriterLock(join(home, 'durable', 's1.sqlite'))
    lock.release()
  })
})
