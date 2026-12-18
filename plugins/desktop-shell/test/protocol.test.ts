import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { test } from 'node:test'
import {
  APP_MOUNT_PREFIX,
  findProtocolUrl,
  LAUNCHER_LINK_PATH,
  postLink,
  protocolsOf,
} from '../protocol.ts'

test('the declared schemes come from acrylblends.protocols, lower-cased, valid and unique only', () => {
  assert.deepEqual(protocolsOf({ acrylblends: { protocols: ['acryl'] } }), ['acryl'])
  assert.deepEqual(
    protocolsOf({ acrylblends: { protocols: ['ACRYL', 'acryl', 'bad scheme', '1x', 'x', 7] } }),
    ['acryl', 'x'],
  )
  assert.deepEqual(protocolsOf({}), [])
  assert.deepEqual(protocolsOf({ acrylblends: {} }), [])
  assert.deepEqual(protocolsOf({ acrylblends: { protocols: 'acryl' } }), [])
  assert.deepEqual(protocolsOf(null), [])
  assert.deepEqual(protocolsOf({ acrylblends: { protocols: ['javascript'] } }), ['javascript'])
})

test('a launch argument is a link only when it names a declared scheme, within the length bound', () => {
  const schemes = ['acryl']
  assert.equal(
    findProtocolUrl(['--no-sandbox', 'acryl://blend/acrylblends.notes'], schemes),
    'acryl://blend/acrylblends.notes',
  )
  assert.equal(
    findProtocolUrl(['ACRYL://blend/acrylblends.notes'], schemes),
    'ACRYL://blend/acrylblends.notes',
  )
  assert.equal(
    findProtocolUrl(['http://example.com', 'acryl://blend/x'], schemes),
    'acryl://blend/x',
  )
  assert.equal(findProtocolUrl(['https://example.com'], schemes), undefined)
  assert.equal(findProtocolUrl(['acryl://blend/acrylblends.notes'], []), undefined)
  assert.equal(findProtocolUrl([`acryl://blend/${'a'.repeat(600)}`], schemes), undefined)
  assert.equal(findProtocolUrl([], schemes), undefined)
})

test('postLink sends the raw URL as JSON with the Host origin, and resolves with its status', async () => {
  const seen: Array<{
    method?: string
    url?: string
    origin?: string
    type?: string
    body: string
  }> = []
  let status = 200
  const server = createServer((req, res) => {
    let body = ''
    req.on('data', (chunk: Buffer) => {
      body += chunk.toString('utf8')
    })
    req.on('end', () => {
      seen.push({
        method: req.method,
        url: req.url,
        origin: req.headers.origin,
        type: req.headers['content-type'],
        body,
      })
      res.statusCode = status
      res.end('{}')
    })
  })
  await new Promise<void>((resolve) => {
    server.listen(0, '127.0.0.1', resolve)
  })
  const port = (server.address() as { port: number }).port
  const origin = `http://127.0.0.1:${String(port)}`
  try {
    assert.deepEqual(await postLink(origin, 'acryl://blend/acrylblends.notes'), { status: 200 })
    status = 429
    assert.deepEqual(await postLink(origin, 'acryl://blend/acrylblends.dental-clinic'), {
      status: 429,
    })
    assert.equal(seen.length, 2)
    assert.equal(seen[0]?.method, 'POST')
    assert.equal(seen[0]?.url, `${APP_MOUNT_PREFIX}${LAUNCHER_LINK_PATH}`)
    assert.equal(seen[0]?.origin, origin)
    assert.equal(seen[0]?.type, 'application/json')
    assert.deepEqual(JSON.parse(seen[0]?.body ?? 'null'), {
      url: 'acryl://blend/acrylblends.notes',
    })
    assert.deepEqual(JSON.parse(seen[1]?.body ?? 'null'), {
      url: 'acryl://blend/acrylblends.dental-clinic',
    })
  } finally {
    await new Promise<void>((resolve) => {
      server.close(() => {
        resolve()
      })
    })
  }
})

test('postLink refuses anything but a loopback http address', async () => {
  await assert.rejects(
    postLink('https://example.com', 'acryl://blend/x'),
    /not a loopback address/u,
  )
  await assert.rejects(
    postLink('http://192.168.178.10:54321', 'acryl://blend/x'),
    /not a loopback address/u,
  )
  await assert.rejects(postLink('not a url', 'acryl://blend/x'), /not an address/u)
})

test('postLink retries the bare route when the framed /app path is 404', async () => {
  const seen: string[] = []
  const server = createServer((req, res) => {
    seen.push(req.url ?? '')
    res.statusCode = (req.url ?? '').startsWith('/app/') ? 404 : 200
    res.end('{}')
  })
  await new Promise<void>((resolve) => {
    server.listen(0, '127.0.0.1', resolve)
  })
  const port = (server.address() as { port: number }).port
  const origin = `http://127.0.0.1:${String(port)}`
  try {
    assert.deepEqual(await postLink(origin, 'acryl://blend/acrylblends.notes'), { status: 200 })
    assert.deepEqual(seen, [`${APP_MOUNT_PREFIX}${LAUNCHER_LINK_PATH}`, LAUNCHER_LINK_PATH])
  } finally {
    await new Promise<void>((resolve) => {
      server.close(() => {
        resolve()
      })
    })
  }
})
