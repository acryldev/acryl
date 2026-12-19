/**
 * The page of a framework-hosted app. The document is ours: a minimal index (doctype, title, the root div) with the index taps applied per request,
 * which is where the client-module row inserts `window.__DSH_BOOT__` and its registration scripts. DSH's built frontend is used only as the client
 * runtime library the frame's client plugins load through: its own index is read for the entry script and stylesheet tags it genuinely needs, and its
 * `dist/assets/` files are served beside our document. No DSH web server, web runtime or web-startup row is involved.
 */
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { createRequire } from 'node:module'
import { basename, dirname, extname, join, normalize, sep } from 'node:path'
import type { IncomingMessage, ServerResponse } from 'node:http'
import type { Context } from '@deepseek-ai/cordis'
import type {} from '@acryldev/web-server'
import { ACRYL_FAVICON_SVG, pageManifest } from './favicon.ts'

/** Stable Cordis plugin name, equal to the package name and the Loader row id. */
export const name = 'acryl-page'

/** The page is served through the host's webServer port. */
export const inject = ['webServer']

export interface Config {
  /** The document's title. */
  title: string
  /** The app's own icon, a PNG (`<app>/assets/icon.png`, the file the desktop window shows too): the tab's icon when it exists. Default: that path under the folder the host runs in. */
  icon?: string
}

const CONTENT_TYPES: Readonly<Record<string, string>> = {
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.wasm': 'application/wasm',
}

/** The frontend package's `dist` directory: anchored on its manifest, as DSH itself does. */
export function frontendDist(): string {
  const require = createRequire(import.meta.url)
  return join(dirname(require.resolve('@deepseek-ai/dsh-web-frontend/package.json')), 'dist')
}

/** The tags the built client runtime genuinely needs from the frontend's own index: the entry script, its preloads and its stylesheets. */
export function clientAssetTags(indexHtml: string): string {
  const tags = [...indexHtml.matchAll(/<(?:script|link)\b[^>]*>/gu)]
    .map((match) => match[0])
    .filter(
      (tag) =>
        /^<script\b[^>]*\bsrc=/u.test(tag) ||
        /^<link\b[^>]*\brel="(?:stylesheet|modulepreload)"/u.test(tag),
    )
  // A copied `<script src>` without its closing tag turns every tag after it (the stylesheet links) into its text: DSH's component stylesheet then never
  // loads, and the frame draws its dialogs, buttons and inputs with browser defaults instead of the product's. The frontend's own script tags are empty,
  // so the closing tag is this side's to add.
  return tags.map((tag) => (tag.startsWith('<script') ? `${tag}</script>` : tag)).join('\n    ')
}

/** Our document: minimal on purpose; the frame renders into `#root`, and the taps add the boot wire before `</head>`. */
export function pageDocument(tags: string, title: string, taps: (html: string) => string): string {
  // The title is an app's name, typed by a person: markup in it is text, never the page's.
  const text = title.replace(/[&<>"']/gu, (character) => `&#${String(character.charCodeAt(0))};`)
  const document = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>${text}</title>
    <meta name="application-name" content="${text}" />
    <link rel="icon" href="/favicon.svg" />
    <link rel="manifest" href="/manifest.webmanifest" />
    ${tags}
  </head>
  <body>
    <div id="root"></div>
  </body>
</html>
`
  return taps(document)
}

/** The launcher-owned frame token service: exchanges `/?token=` for the cookie the connection admits, and checks that cookie. */
interface FrameAuthPort {
  /** Answer a `/?token=` request (cookie redirect or 401) and return true; false leaves it to the page. */
  exchange(req: IncomingMessage, res: ServerResponse): boolean
}

/** Answer with a file under `root`, or 404: a path that escapes `root` and a missing file both 404. */
async function serveFile(root: string, target: string, response: ServerResponse, method: string): Promise<void> {
  const path = normalize(join(root, target))
  if (path !== root && !path.startsWith(root + sep)) {
    response.writeHead(404).end('not found')
    return
  }
  try {
    const bytes = await readFile(path)
    // The frontend build puts a content hash before the extension (`index-5SrrfWpU.js`): that URL's bytes never change, so cache it for good.
    const hashed = /-[A-Za-z0-9_-]{8,}\.[A-Za-z0-9]+$/u.test(basename(path))
    response.writeHead(200, {
      'content-type': CONTENT_TYPES[extname(path).toLowerCase()] ?? 'application/octet-stream',
      'content-length': String(bytes.byteLength),
      'cache-control': hashed ? 'public, max-age=31536000, immutable' : 'no-cache',
    })
    response.end(method === 'HEAD' ? undefined : bytes)
  } catch {
    response.writeHead(404).end('not found')
  }
}

/** Serve `/` (our document), `/index.html`, the built assets and the root files the index names. */
export function apply(ctx: Context, config: Partial<Config> = {}): void {
  const title = config.title ?? 'ACRYL'
  const dist = frontendDist()
  const assets = join(dist, 'assets')
  const frameAuth = (): FrameAuthPort | undefined => (ctx as unknown as { get(name: string): unknown }).get('acrylFrameAuth') as FrameAuthPort | undefined
  // The launcher's token exchange runs before route authentication (DSH's webserver/request waterfall): `/?token=` becomes a cookie redirect,
  // and every other request goes on to the route's `required` policy (the connection admits the cookie's Peer).
  ctx.effect(() => (ctx as unknown as {
    on(name: string, listener: (req: IncomingMessage, res: ServerResponse, next: () => Promise<void>) => Promise<void>): () => void
  }).on('webserver/request', async (req, res, next) => {
    const auth = frameAuth()
    const method = (req.method ?? 'GET').toUpperCase()
    if (auth !== undefined && (method === 'GET' || method === 'HEAD') && new URL(req.url ?? '/', 'http://page.invalid').pathname === '/') {
      if (auth.exchange(req, res)) return
    }
    await next()
  }), '@acryldev/page: frame token exchange')
  ctx.webServer.register({
    kind: 'exact',
    path: '/',
    auth: 'required',
    handler: async (req, res, peer) => {
      const index = await readFile(join(dist, 'index.html'), 'utf8')
      const document = pageDocument(clientAssetTags(index), title, (html) => ctx.webServer.index(html, peer))
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' })
      res.end(req.method === 'HEAD' ? undefined : document)
    },
  })
  ctx.webServer.register({
    kind: 'exact',
    path: '/index.html',
    auth: 'required',
    handler: async (req, res, peer) => {
      const index = await readFile(join(dist, 'index.html'), 'utf8')
      const document = pageDocument(clientAssetTags(index), title, (html) => ctx.webServer.index(html, peer))
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' })
      res.end(req.method === 'HEAD' ? undefined : document)
    },
  })
  ctx.webServer.register({
    kind: 'prefix',
    path: '/assets',
    auth: 'anonymous',
    handler: async (req: IncomingMessage, res: ServerResponse) => {
      const pathname = new URL(req.url ?? '/', 'http://page.invalid').pathname
      await serveFile(assets, pathname.slice('/assets'.length), res, req.method ?? 'GET')
    },
  })
  // Browsers ask for /favicon.ico unconditionally. The icon is the app's own when it has one (read per request, so one chosen in Settings shows at
  // once), else ours (the ACRYL mark), never the frontend package's DeepSeek whale.
  const ownIcon = config.icon ?? resolve('assets', 'icon.png')
  const sendIcon = async (req: IncomingMessage, res: ServerResponse): Promise<void> => {
    let body: Uint8Array | string = ACRYL_FAVICON_SVG
    let type = 'image/svg+xml'
    try {
      body = await readFile(ownIcon)
      type = 'image/png'
    } catch {
      // no icon of its own
    }
    res.writeHead(200, { 'content-type': type, 'content-length': String(typeof body === 'string' ? Buffer.byteLength(body) : body.byteLength), 'cache-control': 'no-cache' })
    res.end(req.method === 'HEAD' ? undefined : body)
  }
  for (const path of ['/favicon.ico', '/favicon.svg', '/favicon-dark.svg'])
    ctx.webServer.register({ kind: 'exact', path, auth: 'anonymous', handler: sendIcon })
  ctx.webServer.register({
    kind: 'exact',
    path: '/manifest.webmanifest',
    auth: 'anonymous',
    handler: async (req: IncomingMessage, res: ServerResponse) => {
      const manifest = pageManifest(title)
      res.writeHead(200, { 'content-type': 'application/manifest+json', 'content-length': String(Buffer.byteLength(manifest)) })
      res.end(req.method === 'HEAD' ? undefined : manifest)
    },
  })
}
