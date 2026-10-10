// The Welcome window's way to ACRYL's sign-in routes (plugins/acryl-sign-in).
//
// DeepSeek's Welcome window can only sign in to DeepSeek. ACRYL's window also offers Claude, Codex and the other providers, by account or API key,
// over the Host routes of `acryl-sign-in`. The window is sandboxed, so every call goes through the main process: this bridge is the one handler of
// the `acryl-welcome:call` channel and the one HTTP client to those routes (the authenticated `send` the shell already uses for the Host).
//
// DeepSeek's shell reaches it through four small hooks (scripts/shell-hooks.mjs): `connect` when its Welcome backend connects, `signedIn` when it
// decides whether the Welcome window is needed, `attach` when the window opens, and the window's preload exposing `call`.
// A window can ask for these methods only, with these fields only; it never supplies a URL or a path.

export const CALL_CHANNEL = 'acryl-welcome:call'

const PATHS = {
  providers: '/api/acryl-sign-in/providers',
  attempt: '/api/acryl-sign-in/attempt',
  begin: '/api/acryl-sign-in/begin',
  answer: '/api/acryl-sign-in/answer',
  cancel: '/api/acryl-sign-in/cancel',
}

const text = (value, max = 8192) => typeof value === 'string' && value.length > 0 && value.length <= max

/** Only https pages, or a loopback page (an OAuth redirect catcher), leave the app. */
export function isBrowserDestination(value) {
  try {
    const url = new URL(value)
    if (url.username !== '' || url.password !== '') return false
    return url.protocol === 'https:' || (url.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname))
  } catch {
    return false
  }
}

/** The request each method makes, or undefined when the window's arguments are not what the method takes. */
function request(method, payload) {
  const body = typeof payload === 'object' && payload !== null && !Array.isArray(payload) ? payload : undefined
  switch (method) {
    case 'providers': case 'attempt': case 'copyLink':
      return payload === undefined || payload === null ? { get: PATHS[method === 'copyLink' ? 'attempt' : method] } : undefined
    case 'begin':
      return body !== undefined && text(body.key, 512) && (body.method === undefined || text(body.method, 512))
        ? { post: PATHS.begin, body: { key: body.key, ...body.method === undefined ? {} : { method: body.method } } } : undefined
    case 'answer':
      return body !== undefined && text(body.attemptId, 512) && text(body.promptId, 512) && text(body.value)
        ? { post: PATHS.answer, body: { attemptId: body.attemptId, promptId: body.promptId, value: body.value } } : undefined
    case 'cancel':
      return body !== undefined && text(body.attemptId, 512) ? { post: PATHS.cancel, body: { attemptId: body.attemptId } } : undefined
    default:
      return undefined
  }
}

/**
 * @param {{ shell: { openExternal(url: string): Promise<void> }, clipboard: { writeText(text: string): void } }} electron
 */
export function createWelcomeBridge({ shell, clipboard }) {
  let client
  /** `attempt id + url` already opened, so polling never opens a page twice. */
  const opened = new Set()

  async function send(path, init) {
    if (client === undefined) throw new Error('ACRYL sign-in is not connected')
    const response = await client.send(new URL(path, client.origin).href, { credentials: 'include', redirect: 'error', ...init })
    const value = await response.json().catch(() => undefined)
    if (!response.ok) return { ok: false, error: typeof value?.error === 'string' ? value.error : 'Sign-in is unavailable.' }
    return { ok: true, value }
  }

  const latestUrl = attempt => [...attempt?.notices ?? []].reverse().find(notice => typeof notice.url === 'string')?.url

  function openNewPages(attempt) {
    if (attempt === null || attempt === undefined) return
    for (const notice of attempt.notices ?? []) {
      if (typeof notice.url !== 'string' || !isBrowserDestination(notice.url)) continue
      const id = `${attempt.id} ${notice.url}`
      if (opened.has(id)) continue
      opened.add(id)
      shell.openExternal(notice.url).catch(() => undefined)
    }
  }

  async function call(method, payload) {
    const plan = request(method, payload)
    if (plan === undefined) return { ok: false, error: 'Unsupported sign-in request.' }
    const result = await send(plan.get ?? plan.post, plan.post === undefined ? { method: 'GET' } : { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(plan.body) })
    if (!result.ok) return result
    if (method === 'copyLink') {
      const url = latestUrl(result.value.attempt)
      if (url === undefined || !isBrowserDestination(url)) return { ok: false, error: 'There is no sign-in link to copy.' }
      clipboard.writeText(url)
      return { ok: true, value: null }
    }
    if (method !== 'providers') openNewPages(result.value.attempt)
    return result
  }

  return {
    /** DeepSeek's Welcome backend connected to the Host: from now on `call` reaches the routes. */
    connect(origin, authenticatedSend) { client = { origin, send: authenticatedSend } },
    /** Whether a provider is already signed into (the Welcome window is skipped); false when the routes are not there. */
    async signedIn() {
      try {
        const result = await send(PATHS.providers, { method: 'GET' })
        return result.ok && result.value.signedIn === true
      } catch {
        return false
      }
    },
    /** The window opened: serve its calls, but only from that window's own frame. @returns the disposer. */
    attach({ ipcMain, assertSender }) {
      ipcMain.removeHandler(CALL_CHANNEL)
      ipcMain.handle(CALL_CHANNEL, (event, method, payload) => {
        assertSender(event)
        return call(method, payload)
      })
      return () => { ipcMain.removeHandler(CALL_CHANNEL) }
    },
    call,
  }
}
