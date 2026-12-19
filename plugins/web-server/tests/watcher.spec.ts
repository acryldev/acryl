/** Raw JSON routes through webServer: a watcher-level person gets secret files removed or refused, while prompt and local callers stay unchanged. */
import { gzipSync } from 'node:zlib'
import { Context } from '@deepseek-ai/cordis'
import { apply as routerApply, name as routerName } from '@acryldev/router'
import { afterEach, describe, expect, it } from 'vitest'
import * as nodeServer from '@acryldev/node-server'
import * as webServer from '../src/index.ts'

const PERSON = '00000000-0000-4000-8000-000000000001'
const contexts: Context[] = []
afterEach(async () => {
  while (contexts.length > 0) await contexts.pop()?.fiber.dispose()
})

async function boot(): Promise<Context> {
  const ctx = new Context()
  contexts.push(ctx)
  await ctx.plugin({ name: routerName, apply: routerApply })
  await ctx.plugin(nodeServer, { port: 0, scan: 0 })
  await ctx.plugin(webServer)
  return ctx
}

async function owner(ctx: Context, apply: (ctx: Context) => void) {
  const fiber = ctx.plugin({ name: 'watcher-owner', inject: ['webServer'], apply })
  await fiber
  return fiber
}

const gate = (level: number, accept?: string): Record<string, string> => ({
  'x-webbox-person': PERSON,
  'x-webbox-name': Buffer.from('Ana').toString('base64url'),
  'x-webbox-level': String(level),
  ...(accept === undefined ? {} : { 'accept-encoding': accept }),
})

describe('watcher JSON responses through the raw web server', () => {
  it('filters complete and chunked JSON, refuses a secret diff, and never caches the filtered body for a prompt caller', async () => {
    const ctx = await boot()
    await owner(ctx, (inner) => {
      inner.webServer.register({
        kind: 'prefix', path: '/api/acryl-workspace', auth: 'anonymous',
        handler: (req, res) => {
          const url = req.url ?? ''
          if (url.includes('/diff')) {
            res.writeHead(200, { 'content-type': 'application/json' })
            res.end(JSON.stringify({ path: '/workspace', file: '.env', text: 'SECRET_VALUE_123', binary: false, truncated: false }))
            return
          }
          if (url.includes('/summary')) {
            // The DSH connection bridge writes JSON in chunks without a Content-Length; no Accept-Encoding is needed for the filter to run.
            res.writeHead(200, { 'content-type': 'application/json; charset=utf-8' })
            res.write(JSON.stringify({ turn: 1, cwd: '/workspace', files: [{ path: '.env', display: '.env', added: 1, deleted: 1 }, { path: 'keep.txt', display: 'keep.txt', added: 0, deleted: 0 }], total: 2, added: 1, deleted: 1 }))
            res.end()
            return
          }
          if (url.includes('/immutable')) {
            res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'immutable' })
            res.end(JSON.stringify({ files: ['.env', 'keep.txt'] }))
            return
          }
          if (url.includes('/read')) {
            res.writeHead(200, { 'content-type': 'application/json' })
            res.end(JSON.stringify({ type: 'server-response', rpcId: 'r1', result: { ok: true, value: { absolutePath: '/workspace/.env', version: 'v1', offset: 1, text: 'SECRET_VALUE_123', lines: 1, eof: true } } }))
            return
          }
          if (url.includes('/flushed')) {
            res.setHeader('content-type', 'application/json')
            res.flushHeaders()
            res.write(JSON.stringify({ hits: [{ file: '.env', text: 'SECRET_VALUE_123' }, { file: 'keep.txt', text: 'readable' }] }))
            res.end()
            return
          }
          if (url.includes('/encoded')) {
            res.writeHead(200, { 'content-type': 'application/json', 'content-encoding': 'gzip' })
            res.end(gzipSync(JSON.stringify({ changes: [{ path: '.env', code: 'M' }, { path: 'keep.txt', code: 'M' }] })))
            return
          }
          if (url.includes('/text')) {
            res.writeHead(200, { 'content-type': 'text/x-diff' })
            res.end('diff --git a/.env b/.env\n--- a/.env\n+++ b/.env\n+API_TOKEN=SECRET_VALUE_123\n')
            return
          }
          res.writeHead(404)
          res.end()
        },
      })
    })
    const base = ctx.nodeServer.url
    try {
      const secretDiff = await fetch(`${base}/api/acryl-workspace/diff`, { headers: gate(1) })
      expect(secretDiff.status).toBe(403)
      expect(await secretDiff.text()).not.toContain('SECRET_VALUE_123')
      expect(await (await fetch(`${base}/api/acryl-workspace/diff`, { headers: gate(2) })).text()).toContain('SECRET_VALUE_123')

      for (const accept of [undefined, 'gzip']) {
        const watcher = await fetch(`${base}/api/acryl-workspace/summary`, { headers: gate(1, accept) })
        const watcherText = await watcher.text()
        expect(watcher.status, String(accept)).toBe(200)
        expect(watcherText).not.toContain('.env')
        expect(JSON.parse(watcherText)).toMatchObject({ files: [{ path: 'keep.txt' }], total: 1, added: 0, deleted: 0 })
        const prompt = await fetch(`${base}/api/acryl-workspace/summary`, { headers: gate(2, accept) })
        const promptText = await prompt.text()
        expect(promptText).toContain('.env')
        expect(JSON.parse(promptText)).toMatchObject({ files: [{ path: '.env' }, { path: 'keep.txt' }], total: 2 })
      }

      for (const accept of ['gzip', undefined]) {
        const cachedWatcher = await (await fetch(`${base}/api/acryl-workspace/immutable`, { headers: gate(1, accept) })).json() as { files: string[] }
        expect(cachedWatcher.files, String(accept)).toEqual(['keep.txt'])
        const cachedPrompt = await (await fetch(`${base}/api/acryl-workspace/immutable`, { headers: gate(2, accept) })).json() as { files: string[] }
        expect(cachedPrompt.files, String(accept)).toEqual(['.env', 'keep.txt'])
      }

      const read = await fetch(`${base}/api/acryl-workspace/read`, { headers: gate(1) })
      expect(read.status).toBe(403)
      expect(await read.text()).not.toContain('SECRET_VALUE_123')
      expect(await (await fetch(`${base}/api/acryl-workspace/read`, { headers: gate(2) })).text()).toContain('SECRET_VALUE_123')

      const flushedWatcher = await (await fetch(`${base}/api/acryl-workspace/flushed`, { headers: gate(1) })).text()
      expect(flushedWatcher).not.toContain('.env')
      expect(flushedWatcher).not.toContain('SECRET_VALUE_123')
      expect(flushedWatcher).toContain('keep.txt')
      expect(await (await fetch(`${base}/api/acryl-workspace/flushed`, { headers: gate(2) })).text()).toContain('SECRET_VALUE_123')

      const encodedWatcher = await fetch(`${base}/api/acryl-workspace/encoded`, { headers: gate(1) })
      const encodedText = await encodedWatcher.text()
      expect(encodedWatcher.status).toBe(200)
      expect(encodedText).not.toContain('.env')
      expect(encodedText).toContain('keep.txt')
      const encodedPrompt = await fetch(`${base}/api/acryl-workspace/encoded`, { headers: gate(2) })
      expect(await encodedPrompt.text()).toContain('.env')

      const textWatcher = await fetch(`${base}/api/acryl-workspace/text`, { headers: gate(1) })
      expect(textWatcher.status).toBe(403)
      expect(await textWatcher.text()).not.toContain('SECRET_VALUE_123')
      const textPrompt = await fetch(`${base}/api/acryl-workspace/text`, { headers: gate(2) })
      expect(textPrompt.status).toBe(200)
      expect(await textPrompt.text()).toContain('SECRET_VALUE_123')
    } finally {
      // afterEach disposes the context and its routes.
    }
  })
})
