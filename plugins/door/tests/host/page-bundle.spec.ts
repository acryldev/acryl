/** The door page runtime is one prebuilt, minified, precompressed, immutable module served at `/page.js`, not a tree of source modules. */
import http from 'node:http'
import { readFileSync } from 'node:fs'
import { brotliDecompressSync, gunzipSync } from 'node:zlib'
import { afterEach, describe, expect, it } from 'vitest'
import { startApp, removeFolders, type Running } from '../harness.ts'

const apps: Running[] = []
afterEach(async () => {
  while (apps.length > 0) await apps.pop()?.close()
  removeFolders()
})

interface RawResponse {
  readonly status: number
  readonly headers: http.IncomingHttpHeaders
  readonly body: Buffer
}

function rawGet(url: string, headers: Record<string, string> = {}): Promise<RawResponse> {
  return new Promise((resolve, reject) => {
    const request = http.get(url, { headers }, (response) => {
      const chunks: Buffer[] = []
      response.on('data', (chunk: Buffer) => chunks.push(chunk))
      response.on('end', () => resolve({ status: response.statusCode ?? 0, headers: response.headers, body: Buffer.concat(chunks) }))
      response.on('error', reject)
    })
    request.on('error', reject)
  })
}

describe('the door page runtime bundle', () => {
  it('is one minified immutable file, compressed to match the request, and its source tree is no longer served', async () => {
    const running = await startApp()
    apps.push(running)
    const source = readFileSync(new URL('../../lib/page-runtime.js', import.meta.url))
    const url = `${running.origin}/api/acryl-door/page.js`

    const br = await rawGet(url, { 'accept-encoding': 'gzip, br' })
    expect(br.status).toBe(200)
    expect(br.headers['content-type']).toContain('javascript')
    expect(br.headers['content-encoding']).toBe('br')
    expect(br.headers['cache-control']).toBe('public, max-age=31536000, immutable')
    expect(br.headers.vary).toBe('Accept-Encoding')
    expect(br.headers.etag).toMatch(/^"[a-f0-9]{12}"$/u)
    expect(br.body.length).toBeLessThan(source.length)
    expect(brotliDecompressSync(br.body).equals(source)).toBe(true)
    expect(source.toString('utf8')).not.toContain('sourceMappingURL')

    const gz = await rawGet(url, { 'accept-encoding': 'gzip' })
    expect(gz.headers['content-encoding']).toBe('gzip')
    expect(gunzipSync(gz.body).equals(source)).toBe(true)

    const identity = await rawGet(url, { 'accept-encoding': 'identity' })
    expect(identity.headers['content-encoding']).toBeUndefined()
    expect(identity.body.equals(source)).toBe(true)

    const cached = await rawGet(url, { 'accept-encoding': 'br', 'if-none-match': String(br.headers.etag) })
    expect(cached.status).toBe(304)
    expect(cached.body).toHaveLength(0)

    const oldModule = await fetch(`${running.origin}/api/acryl-door/page/protocol.ts`)
    expect(oldModule.status).toBe(404)
  })
})
