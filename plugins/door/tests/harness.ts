/**
 * The door as a framework app mounts it: the real `@acryldev/router` and `@acryldev/node-server` plugins on a loopback port, an `appInstance` for
 * a temporary app folder, and the door. A test page answers the Host the way a browser does: an event stream opened with the page's
 * headers (`Sec-Fetch-Site: same-origin`, a `Referer` from the app) and answers posted with its `Origin`.
 */

import { execFile } from 'node:child_process'
import { existsSync, mkdtempSync, realpathSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Context } from '@deepseek-ai/cordis'
import { JSDOM } from 'jsdom'
import * as router from '@acryldev/router'
import * as nodeServer from '@acryldev/node-server'
import * as door from '../src/index.ts'
import { PageChannel, type ChannelSource } from '../src/page/channel.ts'
import type { UiDriver } from '../src/page/driver/driver.ts'
import { doorFilePath } from '../src/host/door-file.ts'

/** Wait for a condition, up to five seconds. */
export async function until(check: () => boolean, what = 'the condition'): Promise<void> {
  for (let at = 0; at < 500; at += 1) {
    if (check()) return
    await new Promise(resolve => setTimeout(resolve, 10))
  }
  throw new Error(`timed out waiting for ${what}`)
}

export interface Running {
  readonly ctx: Context
  readonly root: string
  /** The app's origin, e.g. `http://127.0.0.1:51234`. */
  readonly origin: string
  readonly doorFiber: ReturnType<Context['plugin']>
  /** Every index transform the door registered on the web server (DSH's index-inject hook); the last one is live while the door is up. */
  readonly indexTaps: Array<(html: string) => string>
  close(): Promise<void>
}

const roots: string[] = []

/** A fresh app folder. */
export function appFolder(): string {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'acryl-door-')))
  roots.push(root)
  return root
}

export function removeFolders(): void {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true })
}

/** Start the app with the door. `services` are provided before it (e.g. a fake `extensions`). */
export async function startApp(options: { root?: string; config?: door.Config; services?: Record<string, unknown>; withServer?: boolean; core?: boolean } = {}): Promise<Running> {
  const root = options.root ?? appFolder()
  const ctx = new Context()
  ctx.plugin(router)
  ctx.plugin({
    name: 'app-instance',
    apply: (inner: Context) => { inner.effect(function* () { yield inner.reflect.provide('appInstance', { root, name: 'demo' }) }) },
  })
  // By default the test app is a full app: the frame and the desktop shell are provided. A test of a CORE app passes core: true and gets neither.
  const services = { ...(options.core === true ? {} : { frameAppPlugins: {}, desktopShell: {} }), ...options.services }
  for (const [name, value] of Object.entries(services)) {
    ctx.plugin({ name: `service-${name}`, apply: (inner: Context) => { inner.effect(function* () { yield inner.reflect.provide(name, value) }) } })
  }
  if (options.withServer !== false) ctx.plugin(nodeServer, { port: 0 })
  // DSH's side of the host, as much of it as the door reads: the carrier's address (`acrylWeb`), the router's HTTP mount and upgrade port (`routerHttp`), and the web
  // server's index-inject hook (`webServer.tapIndex`). The real node server above keeps serving the socket, as it did before the adaptation.
  const indexTaps: Array<(html: string) => string> = []
  if (options.withServer !== false) {
    const serverNow = () => ctx.get('nodeServer') as { port: number, host: string, url: string, upgrades(): unknown } | undefined
    ctx.plugin({ name: 'host-shims', inject: ['nodeServer'], apply: (inner: Context) => { inner.effect(function* () {
      yield inner.reflect.provide('acrylWeb', {
        get host() { return serverNow()?.host ?? '127.0.0.1' },
        get port() { return serverNow()?.port ?? 0 },
      })
      yield inner.reflect.provide('routerHttp', { mount: () => () => {}, upgrades: () => serverNow()?.upgrades() })
      yield inner.reflect.provide('webServer', {
        get host() { return serverNow()?.host ?? '127.0.0.1' },
        get port() { return serverNow()?.port ?? 0 },
        tapIndex(transform: (html: string) => string) {
          indexTaps.push(transform)
          return () => { const at = indexTaps.indexOf(transform); if (at !== -1) indexTaps.splice(at, 1) }
        },
      })
    }) } })
  }
  const doorFiber = ctx.plugin(door, options.config ?? {})
  // The door is up once it has written its connection file (after the server listens).
  if (options.withServer !== false) await until(() => existsSync(doorFilePath(root)))
  const server = ctx.get('nodeServer') as { port: number } | undefined
  const origin = server === undefined ? '' : `http://127.0.0.1:${String(server.port)}`
  return { ctx, root, origin, doorFiber, indexTaps, close: async () => { await ctx.fiber.dispose() } }
}

/** The headers a browser sends with the app's own page's requests. */
export function pageHeaders(origin: string): Record<string, string> {
  return { origin, referer: `${origin}/`, 'sec-fetch-site': 'same-origin' }
}

/** An `EventSource` for Node: `fetch` with the page's headers, read event by event. */
export function fetchSource(url: string, headers: Record<string, string>): ChannelSource & { readonly opened: Promise<void> } {
  const listeners = new Map<string, Array<(event: MessageEvent) => void>>()
  const controller = new AbortController()
  let state = 0
  let open = (): void => {}
  const opened = new Promise<void>((resolve) => { open = resolve })
  const source = {
    onerror: null as ((event: Event) => void) | null,
    get readyState() { return state },
    opened,
    addEventListener(type: string, listener: (event: MessageEvent) => void) {
      listeners.set(type, [...(listeners.get(type) ?? []), listener])
    },
    close() { state = 2; controller.abort() },
  }
  void (async () => {
    try {
      const response = await fetch(url, { headers: { ...headers, accept: 'text/event-stream' }, signal: controller.signal })
      if (!response.ok || response.body === null) throw new Error(`stream refused with ${String(response.status)}`)
      state = 1
      open()
      const reader = response.body.getReader()
      const decoder = new TextDecoder()
      let buffer = ''
      for (;;) {
        const { done, value } = await reader.read()
        if (done) break
        buffer += decoder.decode(value, { stream: true })
        let end: number
        while ((end = buffer.indexOf('\n\n')) !== -1) {
          const block = buffer.slice(0, end)
          buffer = buffer.slice(end + 2)
          let type = 'message'
          const data: string[] = []
          for (const line of block.split('\n')) {
            if (line.startsWith('event: ')) type = line.slice(7)
            else if (line.startsWith('data:')) data.push(line.slice(line.startsWith('data: ') ? 6 : 5))
          }
          for (const listener of listeners.get(type) ?? []) listener({ data: data.join('\n') } as MessageEvent)
        }
      }
    } catch {
      // Closed or refused.
    }
    state = 2
    source.onerror?.(new Event('error'))
  })()
  return source
}

/** Connect a page whose document `driver` drives to the running app. @returns the channel and the stream the first connection opened. */
export function connectPage(app: Running, driver: UiDriver, windowId = 'page-1'): { channel: PageChannel; sources: Array<ReturnType<typeof fetchSource>> } {
  const headers = pageHeaders(app.origin)
  const sources: Array<ReturnType<typeof fetchSource>> = []
  const channel = new PageChannel(driver, {
    windowId,
    focused: () => true,
    base: `${app.origin}/api/acryl-door`,
    createSource: (url) => { const source = fetchSource(url, headers); sources.push(source); return source },
    post: (url, body) => fetch(url, { method: 'POST', headers: { ...headers, 'content-type': 'application/json' }, body }),
  })
  channel.connect()
  return { channel, sources }
}

/** Run the operator client in the app folder. */
export async function operator(root: string, argv: readonly string[]): Promise<{ code: number; out: string; err: string }> {
  const { main } = await import('../src/cli/acryl.ts')
  let out = ''
  let err = ''
  const code = await main(argv, { cwd: root, out: (text) => { out += text }, err: (text) => { err += text } })
  return { code, out, err }
}

/** The DOM classes the driver names (`instanceof`, `new MouseEvent`), taken from one window so they match its document. */
const DOM_GLOBALS = ['Element', 'Node', 'HTMLElement', 'HTMLInputElement', 'HTMLTextAreaElement', 'HTMLSelectElement', 'HTMLButtonElement', 'MouseEvent', 'KeyboardEvent', 'ClipboardEvent', 'InputEvent', 'Event', 'DataTransfer', 'NodeFilter'] as const

/**
 * A page in Node: a JSDOM window whose DOM classes are the globals while it lives. The server tests run in the Node environment, because
 * Vitest's jsdom environment rewrites `new URL(path, import.meta.url)` to an http URL, which the server's file paths cannot use.
 * @returns the document and the function that removes the globals.
 */
export function domPage(html: string): { document: Document; window: Window; close(): void } {
  const dom = new JSDOM(`<!doctype html><html><head><title>Demo</title></head><body>${html}</body></html>`, { pretendToBeVisual: true })
  const window = dom.window as unknown as Window & Record<string, unknown>
  const host = globalThis as Record<string, unknown>
  const saved = DOM_GLOBALS.map(name => [name, Object.getOwnPropertyDescriptor(host, name)] as const)
  for (const name of DOM_GLOBALS) if (window[name] !== undefined) Object.defineProperty(host, name, { configurable: true, writable: true, value: window[name] })
  return {
    document: window.document,
    window,
    close() {
      for (const [name, descriptor] of saved) {
        if (descriptor === undefined) delete host[name]
        else Object.defineProperty(host, name, descriptor)
      }
      dom.window.close()
    },
  }
}

/** Run an app folder's own command (`.acryl/bin/acryl`, `acryl.cmd` on Windows) the way an agent's shell does, from `cwd`, with `path` as PATH. */
export function runCommand(root: string, args: readonly string[], options: { cwd: string; path?: string }): Promise<{ code: number; out: string; err: string }> {
  const env = { ...process.env, ...(options.path === undefined ? {} : { PATH: options.path }) }
  const [file, argv] = process.platform === 'win32'
    ? [process.env.ComSpec ?? 'cmd.exe', ['/d', '/c', join(root, '.acryl', 'bin', 'acryl.cmd'), ...args]]
    : [join(root, '.acryl', 'bin', 'acryl'), [...args]]
  return new Promise((resolve) => {
    execFile(file, argv, { cwd: options.cwd, env, timeout: 30_000 }, (error, out, err) => {
      resolve({ code: error === null ? 0 : typeof error.code === 'number' ? error.code : 1, out, err })
    })
  })
}
