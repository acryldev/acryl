// The bridge between the sandboxed Welcome window and the Host's sign-in routes.
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { CALL_CHANNEL, createWelcomeBridge, isBrowserDestination } from '../src/welcome-bridge.mjs'

function setup(routes = {}) {
  const requests = []
  const opened = []
  const copied = []
  const bridge = createWelcomeBridge({
    shell: { openExternal: async url => { opened.push(url) } },
    clipboard: { writeText: value => { copied.push(value) } },
  })
  bridge.connect('http://127.0.0.1:4000', async (url, init) => {
    const { pathname } = new URL(url)
    requests.push({ pathname, method: init.method, body: init.body === undefined ? undefined : JSON.parse(init.body), credentials: init.credentials })
    const route = routes[pathname] ?? { status: 404, body: { error: 'missing' } }
    const answer = typeof route === 'function' ? route() : route
    return { ok: (answer.status ?? 200) < 400, json: async () => answer.body }
  })
  return { bridge, requests, opened, copied }
}

const attempt = (notices, id = 'a1') => ({ attempt: { id, key: 'llm-pi-ai/anthropic', method: 'oauth', phase: 'running', notices } })

describe('isBrowserDestination', () => {
  it('allows https pages and loopback http pages only', () => {
    assert.equal(isBrowserDestination('https://claude.ai/oauth/authorize?x=1'), true)
    assert.equal(isBrowserDestination('http://localhost:1455/auth/callback'), true)
    for (const bad of ['http://claude.ai/', 'file:///etc/passwd', 'javascript:alert(1)', 'https://user:pw@claude.ai/', 'not a url', 'http://evil.test:80/']) assert.equal(isBrowserDestination(bad), false, bad)
  })
})

describe('createWelcomeBridge', () => {
  it('serves only the methods it knows and refuses malformed arguments without a request', async () => {
    const { bridge, requests } = setup()
    for (const [method, payload] of [['nope', undefined], ['begin', {}], ['begin', { key: 'k', method: '' }], ['answer', { attemptId: 'a' }], ['cancel', 'a1'], ['providers', { x: 1 }]]) {
      assert.deepEqual(await bridge.call(method, payload), { ok: false, error: 'Unsupported sign-in request.' }, method)
    }
    assert.deepEqual(requests, [])
  })

  it('reads providers and begins a sign-in through the authenticated client', async () => {
    const { bridge, requests } = setup({
      '/api/acryl-sign-in/providers': { body: { providers: [], signedIn: false } },
      '/api/acryl-sign-in/begin': { body: attempt([]) },
    })
    assert.deepEqual(await bridge.call('providers'), { ok: true, value: { providers: [], signedIn: false } })
    await bridge.call('begin', { key: 'llm-pi-ai/anthropic', method: 'oauth' })
    assert.deepEqual(requests.map(r => [r.method, r.pathname, r.credentials]), [['GET', '/api/acryl-sign-in/providers', 'include'], ['POST', '/api/acryl-sign-in/begin', 'include']])
    assert.deepEqual(requests[1].body, { key: 'llm-pi-ai/anthropic', method: 'oauth' })
  })

  it('opens each sign-in page in the browser once, however often the attempt is polled, and never a page that may not leave the app', async () => {
    const notices = [{ message: 'Open this page', url: 'https://claude.ai/oauth/authorize' }, { message: 'x', url: 'file:///etc/passwd' }]
    const { bridge, opened } = setup({ '/api/acryl-sign-in/attempt': { body: attempt(notices) } })
    await bridge.call('attempt')
    await bridge.call('attempt')
    assert.deepEqual(opened, ['https://claude.ai/oauth/authorize'])
  })

  it('opens the same page again for a new attempt', async () => {
    let id = 'a1'
    const notices = [{ message: 'Open', url: 'https://claude.ai/oauth/authorize' }]
    const { bridge, opened } = setup({ '/api/acryl-sign-in/attempt': () => ({ body: attempt(notices, id) }) })
    await bridge.call('attempt')
    id = 'a2'
    await bridge.call('attempt')
    assert.equal(opened.length, 2)
  })

  it('copies the latest sign-in link from the Host, never one the window supplies', async () => {
    const notices = [{ message: 'a', url: 'https://claude.ai/first' }, { message: 'b', url: 'https://claude.ai/second' }]
    const { bridge, copied } = setup({ '/api/acryl-sign-in/attempt': { body: attempt(notices) } })
    assert.deepEqual(await bridge.call('copyLink'), { ok: true, value: null })
    assert.deepEqual(copied, ['https://claude.ai/second'])
    const none = setup({ '/api/acryl-sign-in/attempt': { body: attempt([]) } })
    assert.equal((await none.bridge.call('copyLink')).ok, false)
    assert.deepEqual(none.copied, [])
  })

  it('passes a refusal of the Host through as a message', async () => {
    const { bridge } = setup({ '/api/acryl-sign-in/answer': { status: 409, body: { error: 'That question is no longer being asked.' } } })
    assert.deepEqual(await bridge.call('answer', { attemptId: 'a', promptId: 'p', value: 'x' }), { ok: false, error: 'That question is no longer being asked.' })
  })

  it('reports signed in only when the Host says a provider is, and false when the routes are missing', async () => {
    assert.equal(await setup({ '/api/acryl-sign-in/providers': { body: { providers: [], signedIn: true } } }).bridge.signedIn(), true)
    assert.equal(await setup({ '/api/acryl-sign-in/providers': { body: { providers: [], signedIn: false } } }).bridge.signedIn(), false)
    assert.equal(await setup().bridge.signedIn(), false)
    assert.equal(await createWelcomeBridge({ shell: {}, clipboard: {} }).signedIn(), false)
  })

  it('serves the channel only from the window\'s own frame and lets go of it on dispose', async () => {
    const handlers = new Map()
    const ipcMain = { handle: (channel, fn) => handlers.set(channel, fn), removeHandler: channel => { handlers.delete(channel) } }
    const { bridge } = setup({ '/api/acryl-sign-in/providers': { body: { providers: [], signedIn: false } } })
    const dispose = bridge.attach({ ipcMain, assertSender: event => { if (event.foreign) throw new Error('rejected') } })
    const handler = handlers.get(CALL_CHANNEL)
    assert.deepEqual(await handler({}, 'providers'), { ok: true, value: { providers: [], signedIn: false } })
    assert.throws(() => handler({ foreign: true }, 'providers'), /rejected/u)
    // a second window replaces the first window's handler instead of colliding with it
    bridge.attach({ ipcMain, assertSender: () => {} })
    assert.equal(handlers.size, 1)
    dispose()
    assert.equal(handlers.size, 0)
  })
})
