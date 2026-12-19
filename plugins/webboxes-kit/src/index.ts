import type { IncomingMessage, ServerResponse } from 'node:http'
import { localKit, type LocalOptions } from './local.ts'
import { platformKit } from './platform.ts'
import { isKitPath } from './serve.ts'
import { type Kit, KitError } from './types.ts'

export { defaultLocalDir, localKit, type LocalOptions } from './local.ts'
export { platformKit, type PlatformEnv } from './platform.ts'
export { PERMISSION_TIMEOUT_MS } from './permissions.ts'
export { AGENT_PATH, EVENTS_PATH, OPERATIONS_PREFIX } from './serve.ts'
export * from './types.ts'

type Env = Record<string, string | undefined>

/**
 * The one kit of a Blend, made from its environment: a box on webboxes.ai has WEBBOXES_BROKER_URL and WEBBOXES_BOX_TOKEN (and
 * WEBBOXES_WEBHOOK_SECRET), and gets the platform provider; anywhere else the local provider runs, named by WEBBOXES_BOX_NAME and
 * reached at WEBBOXES_APP_URL (default http://127.0.0.1:$PORT), finding the other boxes in WEBBOXES_LOCAL_DIR. `local` supplies the same
 * for code that does not use the environment, and is ignored on the platform.
 */
export function createKit(options: { env?: Env; local?: Partial<LocalOptions> } = {}): Kit {
  const env = options.env ?? process.env
  if (env.WEBBOXES_BROKER_URL && env.WEBBOXES_BOX_TOKEN)
    return platformKit({
      brokerUrl: env.WEBBOXES_BROKER_URL,
      boxToken: env.WEBBOXES_BOX_TOKEN,
      boxId: env.WEBBOX_ID,
      webhookSecret: env.WEBBOXES_WEBHOOK_SECRET,
    })

  const name = options.local?.name ?? env.WEBBOXES_BOX_NAME
  const url = options.local?.url ?? env.WEBBOXES_APP_URL ?? (env.PORT ? `http://127.0.0.1:${env.PORT}` : undefined)
  if (!name || !url)
    throw new KitError('bad_input', 'Outside webboxes.ai the kit runs locally and needs this box\'s name and address: set WEBBOXES_BOX_NAME and WEBBOXES_APP_URL (or PORT).')
  return localKit({ ...options.local, name, url, dir: options.local?.dir ?? env.WEBBOXES_LOCAL_DIR })
}

const MAX_BODY_BYTES = 1_000_000

/**
 * Mounts the kit on a `node:http` server: call it first in the request listener, and carry on when it answers false.
 * `server = createServer(async (req, res) => { if (await serve(req, res)) return; ... })`
 */
export function nodeHandler(kit: Pick<Kit, 'handle'>) {
  return async (req: IncomingMessage, res: ServerResponse): Promise<boolean> => {
    const url = new URL(req.url ?? '/', 'http://localhost')
    if (!isKitPath(url.pathname)) return false

    const chunks: Buffer[] = []
    let size = 0
    for await (const chunk of req as AsyncIterable<Buffer>) {
      size += chunk.length
      if (size > MAX_BODY_BYTES) {
        res.writeHead(413, { 'content-type': 'application/json' }).end('{"error":"The request is too large."}')
        return true
      }
      chunks.push(chunk)
    }
    const headers = new Headers()
    for (const [name, value] of Object.entries(req.headers)) if (value !== undefined) headers.set(name, Array.isArray(value) ? value.join(', ') : value)
    const method = req.method ?? 'GET'
    const answer = await kit.handle(new Request(url, { method, headers, ...(method === 'GET' || method === 'HEAD' ? {} : { body: Buffer.concat(chunks) }) }))
    if (!answer) return false

    res.writeHead(answer.status, Object.fromEntries(answer.headers)).end(Buffer.from(await answer.arrayBuffer()))
    return true
  }
}
