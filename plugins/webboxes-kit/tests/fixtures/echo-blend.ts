/**
 * A tiny Blend that uses only the kit's four calls, run unchanged on a laptop (local provider) and in a box (platform provider): SC-004.
 * It answers one operation, listens for one event, and has a control route (POST /do) with which a test makes this Blend call, publish and ask.
 */
import { createServer } from 'node:http'
import { createKit, nodeHandler } from '../../src/index.ts'

const kit = createKit({ local: { agent: (message, from) => `${process.env.WEBBOXES_BOX_NAME} heard "${message}" from ${from}` } })
const seen: unknown[] = []

kit.boxes.offer('echo.say', (input, caller) => ({ said: input, by: process.env.WEBBOXES_BOX_NAME, from: caller.box ?? null, person: caller.person ?? null }))
kit.boxes.offer('echo.seen', () => ({ seen }))
kit.events.on('echo.ping', (event) => void seen.push({ type: event.type, source: event.source, data: event.data }))

const serve = nodeHandler(kit)
const server = createServer(async (req, res) => {
  if (await serve(req, res)) return
  if (req.method === 'POST' && req.url === '/do') {
    let text = ''
    for await (const chunk of req) text += chunk
    const { action, box, name, input } = JSON.parse(text)
    try {
      const result =
        action === 'call' ? await kit.boxes.call(box, name, input) : action === 'publish' ? await kit.events.publish(name, input) : await kit.agents.ask(box, input)
      res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ result }))
    } catch (error) {
      res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ error: { code: (error as { code?: string }).code, message: (error as Error).message } }))
    }
    return
  }
  res.writeHead(200).end('ok')
})
server.listen(Number(process.env.PORT), '127.0.0.1', () => console.log('ready'))
process.on('SIGTERM', async () => {
  await kit.close()
  process.exit(0)
})
