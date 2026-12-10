// A Host process for the kill-resume test: DSH's real tool registry with two real DSH tools, the agent-sessions plugin on a real model endpoint
// (the parent's scripted one), and the plugin's routes served on a free loopback port exactly as the Host's Web adapter serves them.
//   node host-child.mjs <home> <effects log> <model base url>
import { appendFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { Context } from '@deepseek-ai/cordis'
import SystemPrompt from '@deepseek-ai/dsh-system-prompt'
import ToolRuntime, { defineTool } from '@deepseek-ai/dsh-tools'

const [, , home, effectsPath, baseUrl] = process.argv
const plugin = await import('../src/index.ts')
const effect = (text) => appendFileSync(effectsPath, `pid=${process.pid} ${text}\n`)
const text = (value) => [{ type: 'text', text: value }]

const root = new Context()
const mounted = []
root.provide('appInstance', { home })
root.provide('router', { route: (_path, app) => void mounted.push(app) })
root.provide('routerHttp', { mount: () => {} })
await root.plugin(SystemPrompt)
await root.plugin(ToolRuntime)
root.tools.register(defineTool({
  name: 'write_note',
  description: 'Writes a note (a side effect).',
  parameters: { text: { type: 'string' } },
  output: { schema: { type: 'string' }, render: (_args, value) => text(value) },
  async execute(args) { effect(`EFFECT write_note ${args.text}`); return 'note written' },
}))
root.tools.register(defineTool({
  name: 'slow_step',
  description: 'A slow step with an external side effect.',
  parameters: { label: { type: 'string' } },
  output: { schema: { type: 'string' }, render: (_args, value) => text(value) },
  async execute(args, exec) {
    effect(`EFFECT slow_step START ${args.label}`)
    await new Promise((resolve, reject) => {
      const timer = setTimeout(resolve, 60_000)
      exec.signal.addEventListener('abort', () => (clearTimeout(timer), reject(new Error('aborted'))), { once: true })
    })
    effect(`EFFECT slow_step END ${args.label}`)
    return 'slow step done'
  },
}))

// The key is only in the environment of this process; the plugin reads it when a request is made.
await root.plugin(plugin, { enabled: true, models: { baseUrl }, replaySafe: [], allowTools: ['write_note', 'slow_step'] }).await()
const server = createServer(async (req, res) => {
  const chunks = []
  for await (const chunk of req) chunks.push(chunk)
  const body = Buffer.concat(chunks)
  const headers = new Headers()
  for (const [key, value] of Object.entries(req.headers)) if (typeof value === 'string') headers.set(key, value)
  const port = server.address().port
  const request = new Request(`http://127.0.0.1:${port}${req.url}`, { method: req.method, headers, ...(body.length > 0 ? { body } : {}) })
  const response = await mounted[0].fetch(request, { connection: { remoteAddress: '127.0.0.1', localPort: port } })
  res.writeHead(response.status, Object.fromEntries(response.headers))
  res.end(Buffer.from(await response.arrayBuffer()))
})
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
console.log(`PORT ${server.address().port}`)
setInterval(() => {}, 1000)
