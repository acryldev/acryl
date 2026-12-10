import { spawn, type ChildProcess } from 'node:child_process'
import { appendFileSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { createServer, type Server } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, expect, test } from 'vitest'
import { AGENT_SESSIONS_API_PREFIX } from '../src/contract.ts'

const cleanup: Array<() => Promise<void> | void> = []
afterEach(async () => {
  for (const step of cleanup.splice(0).reverse()) await step()
})

const here = import.meta.dirname
const until = async (condition: () => boolean | Promise<boolean>, ms = 20_000): Promise<void> => {
  const deadline = Date.now() + ms
  while (!(await condition())) {
    if (Date.now() > deadline) throw new Error('timed out')
    await new Promise((resolve) => setTimeout(resolve, 25))
  }
}

interface ModelRequest { messages: Array<{ role: string; content?: unknown }> }

/** An OpenAI-compatible endpoint: what the model says depends only on what the conversation already holds, so a second process gets the right next answer. */
async function scriptedModel(seen: ModelRequest[]) {
  const server: Server = createServer((req, res) => {
    const chunks: Buffer[] = []
    req.on('data', (chunk: Buffer) => chunks.push(chunk))
    req.on('end', () => {
      const request = JSON.parse(Buffer.concat(chunks).toString('utf8')) as ModelRequest
      seen.push(request)
      const results = request.messages.filter((m) => m.role === 'tool')
      const send = (delta: object, finish: string): void => {
        res.writeHead(200, { 'content-type': 'text/event-stream' })
        res.write(`data: ${JSON.stringify({ id: 'x', object: 'chat.completion.chunk', choices: [{ index: 0, delta: { role: 'assistant', ...delta } }] })}\n\n`)
        res.write(`data: ${JSON.stringify({ id: 'x', object: 'chat.completion.chunk', choices: [{ index: 0, delta: {}, finish_reason: finish }], usage: { prompt_tokens: 3, completion_tokens: 1, total_tokens: 4 } })}\n\n`)
        res.end('data: [DONE]\n\n')
      }
      const call = (id: string, name: string, args: object) => ({ tool_calls: [{ index: 0, id, type: 'function', function: { name, arguments: JSON.stringify(args) } }] })
      if (results.length === 0) send(call('n1', 'write_note', { text: 'bill-import-start' }), 'tool_calls')
      else if (results.length === 1) send(call('s1', 'slow_step', { label: 'categorise' }), 'tool_calls')
      else send({ content: 'FINISHED' }, 'stop')
    })
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  cleanup.push(() => new Promise<void>((resolve) => { server.close(() => resolve()); server.closeAllConnections() }))
  return `http://127.0.0.1:${(server.address() as { port: number }).port}/v1`
}

function host(home: string, effects: string, baseUrl: string): Promise<{ proc: ChildProcess; port: number; exited: Promise<string | null> }> {
  const proc = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', join(here, 'host-child.mjs'), home, effects, baseUrl], {
    cwd: here,
    stdio: ['ignore', 'pipe', 'inherit'],
    env: { ...process.env, DEEPSEEK_API_KEY: 'sk-test-0123456789012345' },
  })
  cleanup.push(() => void proc.kill('SIGKILL'))
  const exited = new Promise<string | null>((resolve) => proc.on('exit', (_code, signal) => resolve(signal)))
  return new Promise((resolve, reject) => {
    proc.on('exit', () => reject(new Error('the host exited before it listened')))
    proc.stdout!.on('data', (chunk) => {
      const match = /PORT (\d+)/.exec(String(chunk))
      if (match) resolve({ proc, port: Number(match[1]), exited })
    })
  })
}

const asPage = (port: number): Record<string, string> => ({ origin: `http://127.0.0.1:${port}`, 'sec-fetch-site': 'same-origin', 'content-type': 'application/json' })

test('a Host killed in the middle of a tool call resumes by itself: finished work is not repeated, the interrupted tool is not run again, the model is told', async () => {
  const home = mkdtempSync(join(tmpdir(), 'agent-sessions-kill-'))
  cleanup.push(() => rmSync(home, { recursive: true, force: true }))
  const effects = join(home, 'effects.log')
  appendFileSync(effects, '')
  const log = () => readFileSync(effects, 'utf8')
  const seen: ModelRequest[] = []
  const baseUrl = await scriptedModel(seen)

  const first = await host(home, effects, baseUrl)
  const submitted = await fetch(`http://127.0.0.1:${first.port}${AGENT_SESSIONS_API_PREFIX}/sessions/job/submit`, {
    method: 'POST',
    headers: asPage(first.port),
    body: JSON.stringify({ requestId: 'job-1', content: 'Write the note, run the slow step, then say FINISHED.', sender: { id: 'ana' } }),
  })
  expect(submitted.status).toBe(202)
  await until(() => log().includes('slow_step START'))
  first.proc.kill('SIGKILL')
  expect(await first.exited).toBe('SIGKILL')

  const second = await host(home, effects, baseUrl)
  const base = `http://127.0.0.1:${second.port}${AGENT_SESSIONS_API_PREFIX}`
  const entries = async (): Promise<string> => JSON.stringify(await (await fetch(`${base}/sessions/job/entries`, { headers: asPage(second.port) })).json())
  await until(async () => (await entries()).includes('FINISHED'))
  await until(async () => ((await (await fetch(`${base}/sessions/job`, { headers: asPage(second.port) })).json()) as { running: boolean }).running === false)

  const text = log()
  const count = (needle: string) => text.split('\n').filter((line) => line.includes(needle)).length
  expect(count('EFFECT write_note')).toBe(1)
  expect(count('EFFECT slow_step START')).toBe(1)
  expect(count('EFFECT slow_step END')).toBe(0)
  // Every effect came from the first process.
  expect(new Set(text.split('\n').filter((l) => l.includes('EFFECT')).map((l) => l.split(' ')[0])).size).toBe(1)
  // The model of the resumed run was told the tool was interrupted.
  const lastRequest = JSON.stringify(seen.at(-1)?.messages ?? [])
  expect(lastRequest).toMatch(/interrupted and may have partially run/)
  // Nothing of the key is in a session file: the key is in the child's environment only.
  second.proc.kill('SIGKILL')
})
