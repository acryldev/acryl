import { Acryl } from '@acryldev/router'
import { WebSocket, WebSocketServer } from 'ws'
import { connect } from 'node:net'
import type { AddressInfo } from 'node:net'
import { createAdaptorServer, upgradeWebSocket } from '../../src/adapter/index.ts'

describe('WebSocket', () => {
  const startServer = (app: Acryl) => {
    const wss = new WebSocketServer({ noServer: true })
    const server = createAdaptorServer({ fetch: app.fetch, websocket: { server: wss } })
    return new Promise<{ server: ReturnType<typeof createAdaptorServer>; address: AddressInfo }>(
      (resolve) => {
        server.listen(0, '127.0.0.1', () => {
          resolve({ server, address: server.address() as AddressInfo })
        })
      }
    )
  }

  it('should connect with upgradeWebSocket without manual injection', async () => {
    const app = new Acryl()

    app.get(
      '/ws',
      upgradeWebSocket(() => ({
        onMessage(event, ws) {
          ws.send(event.data as string)
        },
      }))
    )

    const { server, address } = await startServer(app)

    try {
      const ws = new WebSocket(`ws://127.0.0.1:${address.port}/ws`)
      await new Promise<void>((resolve, reject) => {
        ws.once('open', () => {
          ws.send('hello')
        })
        ws.once('message', (data) => {
          expect(data.toString()).toBe('hello')
          resolve()
        })
        ws.once('error', reject)
      })
      ws.close()
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()))
    }
  })

  it('should reject WebSocket upgrade when route is not upgraded', async () => {
    const app = new Acryl()
    app.get('/ws', (c) => c.text('ok'))

    const { server, address } = await startServer(app)

    try {
      const ws = new WebSocket(`ws://127.0.0.1:${address.port}/ws`)
      await new Promise<void>((resolve, reject) => {
        // With this listener, ws leaves the request to the caller: abort it, or its socket keeps server.close() waiting.
        ws.once('unexpected-response', (request, response) => {
          expect(response.statusCode).toBe(200)
          request.destroy()
          resolve()
        })
        ws.once('open', () => reject(new Error('WebSocket must not be upgraded')))
        ws.once('error', () => resolve())
      })
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()))
    }
  })

  it('should forward response headers set by middleware on a successful upgrade', async () => {
    const app = new Acryl()

    app.use(async (c, next) => {
      await next()
      c.header('x-auth-result', c.req.header('authorization') ? 'authorized' : 'missing')
    })
    app.get(
      '/ws',
      upgradeWebSocket(() => ({}))
    )

    const { server, address } = await startServer(app)

    try {
      const ws = new WebSocket(`ws://127.0.0.1:${address.port}/ws`, {
        headers: {
          authorization: 'Bearer token',
        },
      })
      const responseHeaders = await new Promise<Record<string, string | string[] | undefined>>(
        (resolve, reject) => {
          ws.once('upgrade', (response) => {
            resolve(response.headers)
          })
          ws.once('error', reject)
        }
      )
      expect(responseHeaders['x-auth-result']).toBe('authorized')
      ws.close()
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()))
    }
  })

  it('should forward response headers when the upgrade is rejected', async () => {
    const app = new Acryl()

    app.get(
      '/ws',
      () =>
        new Response(null, {
          status: 401,
          headers: {
            'x-auth-result': 'missing',
          },
        })
    )

    const { server, address } = await startServer(app)

    try {
      const ws = new WebSocket(`ws://127.0.0.1:${address.port}/ws`)
      const responseHeaders = await new Promise<Record<string, string | string[] | undefined>>(
        (resolve, reject) => {
          ws.once('unexpected-response', (request, response) => {
            request.destroy()
            resolve(response.headers)
          })
          ws.once('open', () => reject(new Error('WebSocket must not be upgraded')))
        }
      )
      expect(responseHeaders['x-auth-result']).toBe('missing')
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()))
    }
  })

  it('should not block other upgrade listeners', async () => {
    const app = new Acryl()
    const { server, address } = await startServer(app)
    const wss = new WebSocketServer({ noServer: true })

    server.on('upgrade', (request, socket, head) => {
      if (request.url !== '/custom') {
        return
      }
      wss.handleUpgrade(request, socket, head, (ws) => {
        wss.emit('connection', ws, request)
      })
    })

    try {
      const ws = new WebSocket(`ws://127.0.0.1:${address.port}/custom`)
      await new Promise<void>((resolve, reject) => {
        ws.once('open', resolve)
        ws.once('error', reject)
      })
      ws.close()
    } finally {
      wss.close()
      await new Promise<void>((resolve) => server.close(() => resolve()))
    }
  })

  it('should call onError with the underlying error when the raw socket errors', async () => {
    const app = new Acryl()
    const receivedError = new Error('boom')
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    let rawWs: any
    const onErrorCalled = new Promise<Event>((resolve) => {
      app.get(
        '/ws',
        upgradeWebSocket(() => ({
          onOpen(_evt, ws) {
            rawWs = ws.raw
          },
          onError(evt) {
            resolve(evt)
          },
        }))
      )
    })

    const { server, address } = await startServer(app)

    try {
      const ws = new WebSocket(`ws://127.0.0.1:${address.port}/ws`)
      await new Promise<void>((resolve, reject) => {
        ws.once('open', resolve)
        ws.once('error', reject)
      })

      rawWs.emit('error', receivedError)

      const evt = await onErrorCalled
      expect(evt).toBeInstanceOf(Event)
      expect((evt as ErrorEvent).error).toBe(receivedError)

      ws.close()
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()))
    }
  })

  it('should not leak the request when a handshake is aborted by an invalid Sec-WebSocket-Key', async () => {
    let liveCount = 0
    const registry = new FinalizationRegistry(() => {
      liveCount--
    })

    const app = new Acryl()
    app.use('/ws', async (c, next) => {
      liveCount++
      registry.register((c.env as { incoming: object }).incoming, 'incoming')
      await next()
    })
    app.get(
      '/ws',
      upgradeWebSocket(() => ({
        onOpen() {
          throw new Error('onOpen must not be called for an aborted handshake')
        },
      }))
    )

    const { server, address } = await startServer(app)

    try {
      // The refusal can reach the client as the 400 response or as a reset of the aborted connection, depending on how the two sides' close
      // orders land; both are refusals, and this test's subject is the leaked request, not which shape the refusal takes.
      const refusal = await new Promise<{ statusLine?: string; errorCode?: string }>((resolve) => {
        const socket = connect(address.port, '127.0.0.1', () => {
          socket.write(
            'GET /ws HTTP/1.1\r\n' +
              `Host: 127.0.0.1:${address.port}\r\n` +
              'Upgrade: websocket\r\n' +
              'Connection: Upgrade\r\n' +
              'Sec-WebSocket-Version: 13\r\n' +
              'Sec-WebSocket-Key: not-a-valid-key\r\n' +
              '\r\n'
          )
        })
        socket.once('data', (chunk) => {
          socket.destroy()
          resolve({ statusLine: chunk.toString('utf-8').split('\r\n')[0] })
        })
        socket.once('error', (error: NodeJS.ErrnoException) => {
          resolve({ errorCode: error.code })
        })
      })
      if (refusal.statusLine !== undefined) expect(refusal.statusLine).toContain('400')
      else expect(refusal.errorCode).toBe('ECONNRESET')

      for (let i = 0; i < 20 && liveCount > 0; i++) {
        global.gc?.()
        await new Promise((resolve) => setTimeout(resolve, 10))
      }
      expect(liveCount).toBe(0)
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()))
    }
  })
})
