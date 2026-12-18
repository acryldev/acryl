// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  LIVE_CHAT_MESSAGE,
  type BoxesResult,
  type BoxStatusResult,
  type BringBackResult,
  type CloudRecordView,
  type CloudView,
  type InspectResponse,
  type MessageResult,
  type PrepareResult,
  type RetryMergeResult,
  type SaveTokenResult,
  type SendResult,
} from '../../src/shared.ts'
import { CloudApi, CloudState, type CloudActions, type CloudStore } from '../../src/client/api.ts'
import { CloudDock } from '../../src/client/CloudDock.tsx'
import { CloudHeaderAction } from '../../src/client/CloudHeaderAction.tsx'
import { CloudRowAction, type UseSessionsLike } from '../../src/client/CloudRowAction.tsx'
import { en } from '../../src/client/locales.ts'
import { apply } from '../../src/client/index.ts'

afterEach(cleanup)
const t = (key: keyof typeof en): string => en[key]
const BOX_ID = 'b0000000-0000-4000-8000-000000000001'
const BOX = {
  id: BOX_ID,
  name: 'sandbox-box',
  title: 'Sandbox',
  state: 'running',
  url: 'https://webboxes.ai/dashboard/webboxes/sandbox-box',
}
const WHO_WRITE = { name: 'Alex', level: 'write', reach: 'all' }
const WHO_FULL = { name: 'Alex', level: 'full', reach: 'all' }
const WHO_READ = { name: 'Alex', level: 'read', reach: 'all' }
const ORGS = [{ id: 'org-1', name: 'Dysprosium', slug: 'dysprosium', role: 'owner' }]
const VIEW: CloudView = {
  base: 'https://webboxes.ai',
  token: { configured: false, source: null },
  live: [],
  records: {},
}
const CONFIGURED: CloudView = { ...VIEW, token: { configured: true, source: 'file' } }

const makeRecord = (overrides: Partial<CloudRecordView> = {}): CloudRecordView => ({
  version: 1,
  sessionId: 's2',
  thread: 's2',
  box: { id: BOX.id, name: BOX.name, url: BOX.url },
  base: 'https://webboxes.ai',
  since: '2026-12-15T10:00:00.000Z',
  lease: 'box',
  status: 'following',
  entries: [],
  updatedAt: 1,
  ...overrides,
})

class Store implements CloudStore {
  private readonly listeners = new Set<() => void>()
  constructor(public view: CloudView | undefined) {}
  getSnapshot = (): CloudView | undefined => this.view
  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }
  set(next: CloudView | undefined): void {
    this.view = next
    for (const listener of [...this.listeners]) listener()
  }
}

interface FakeOptions {
  readonly inspect?: InspectResponse | Error
  readonly saveToken?: SaveTokenResult
  readonly boxes?: BoxesResult
  readonly boxStatus?: BoxStatusResult
  readonly prepare?: PrepareResult
  readonly send?: SendResult
  readonly message?: MessageResult
  readonly bringBack?: BringBackResult
  readonly retryMerge?: RetryMergeResult
}

function fakeApi(
  options: FakeOptions = {},
): CloudActions & {
  inspected: string[]
  sent: Array<[string, string, boolean]>
  messages: Array<[string, string, string | undefined]>
} {
  const inspected: string[] = []
  const sent: Array<[string, string, boolean]> = []
  const messages: Array<[string, string, string | undefined]> = []
  const api: CloudActions = {
    async state() {
      return VIEW
    },
    async inspect(sessionId) {
      inspected.push(sessionId)
      const answer = options.inspect ?? { live: false, inspection: { ok: true, findings: [] } }
      if (answer instanceof Error) throw answer
      return answer
    },
    async saveToken() {
      return options.saveToken ?? { ok: true, whoami: WHO_WRITE }
    },
    async boxes() {
      return options.boxes ?? { ok: true, whoami: WHO_WRITE, boxes: [BOX], organizations: ORGS }
    },
    async createBox() {
      return { ok: true, box: { ...BOX, state: 'creating' } }
    },
    async boxStatus() {
      return options.boxStatus ?? { ok: true, box: { ...BOX, phase: 'ready', ready: true } }
    },
    async prepare() {
      return options.prepare ?? { ok: true, findings: [] }
    },
    async send(sessionId, boxId, confirmed) {
      sent.push([sessionId, boxId, confirmed])
      return options.send ?? { ok: true, record: makeRecord() }
    },
    async cancel() {
      return { ok: true }
    },
    async message(sessionId, text, messageId) {
      messages.push([sessionId, text, messageId])
      return options.message ?? { ok: true, status: 'queued', messageId: 'm1' }
    },
    async bringBack() {
      return (
        options.bringBack ?? {
          ok: true,
          file: '/home/session-move/s2/released.sqlite',
          newTurns: 1,
          appended: 6,
        }
      )
    },
    async retryMerge() {
      return options.retryMerge ?? { ok: true, newTurns: 1, appended: 6 }
    },
  }
  return Object.assign(api, { inspected, sent, messages })
}

const sessionsHook =
  (openIds: readonly string[], titles: Readonly<Record<string, string>> = {}): UseSessionsLike =>
  <T,>(
    selector: (
      state: { byId: Readonly<Record<string, { retainedBy?: { mainView?: number }; title?: string }>> },
    ) => T,
  ): T =>
    selector({
      byId: Object.fromEntries(
        ['s1', 's2'].map((id) => [
          id,
          {
            retainedBy: openIds.includes(id) ? { mainView: 1 } : {},
            ...(titles[id] === undefined ? {} : { title: titles[id] }),
          },
        ]),
      ),
    })

const openConfiguredRow = async (api: CloudActions, store = new Store(CONFIGURED)) => {
  render(
    <CloudRowAction
      sessionId="s2"
      t={t}
      api={api}
      store={store}
      useSessions={sessionsHook(['s1'])}
    />,
  )
  fireEvent.click(screen.getByRole('button', { name: 'Continue in the cloud' }))
  await screen.findByText('Choose a box')
}

describe('the cloud API and state', () => {
  it('asks the Host on same-origin fetch and throws a sentence on a failed response', async () => {
    const fetchImpl = vi.fn(async (input: string) =>
      input.includes('/inspect')
        ? new Response(JSON.stringify({ live: true } satisfies InspectResponse), { status: 200 })
        : new Response(JSON.stringify(VIEW), { status: 200 }),
    )
    const api = new CloudApi(fetchImpl)
    expect(await api.state()).toEqual(VIEW)
    expect(await api.inspect('a/b')).toEqual({ live: true })
    const calls = fetchImpl.mock.calls as unknown as Array<[string, RequestInit]>
    expect(calls[0]![0]).toBe('/api/acryl-cloud-sessions/state')
    expect(calls[0]![1]).toMatchObject({ method: 'GET', credentials: 'same-origin' })
    expect(calls[1]![0]).toBe('/api/acryl-cloud-sessions/inspect?sessionId=a%2Fb')
    expect(calls[1]![1]).toMatchObject({ method: 'POST', credentials: 'same-origin' })
    const failing = new CloudApi(async () => new Response('no', { status: 500 }))
    await expect(failing.state()).rejects.toThrow('HTTP 500')
    await expect(failing.inspect('s')).rejects.toThrow('HTTP 500')
  })

  it('sends JSON bodies to the session actions with the right paths', async () => {
    const fetchImpl = vi.fn(async () => new Response(JSON.stringify({ ok: true }), { status: 200 }))
    const api = new CloudApi(fetchImpl)
    await api.send('s/2', BOX_ID, true)
    await api.message('s2', 'hello', 'mid')
    const calls = fetchImpl.mock.calls as unknown as Array<[string, RequestInit]>
    expect(calls[0]![0]).toBe(`/api/acryl-cloud-sessions/sessions/s%2F2/send`)
    expect(calls[0]![1]).toMatchObject({
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ boxId: BOX_ID, keyRemovalConfirmed: true }),
    })
    expect(calls[1]![0]).toBe('/api/acryl-cloud-sessions/sessions/s2/message')
    expect(calls[1]![1]).toMatchObject({
      body: JSON.stringify({ text: 'hello', messageId: 'mid' }),
    })
  })

  it('publishes the state view to subscribers when refreshed and compares unchanged views', async () => {
    const api = fakeApi()
    const state = new CloudState(api)
    const seen = vi.fn()
    const stop = state.subscribe(seen)
    await state.refresh()
    expect(state.getSnapshot()).toEqual(VIEW)
    expect(seen).toHaveBeenCalledTimes(1)
    await state.refresh()
    expect(seen).toHaveBeenCalledTimes(1)
    stop()
    state.dispose()
  })
})

describe('the Continue in the cloud header button', () => {
  it('renders, opens the dialog, shows the exact live sentence, and closes', async () => {
    const api = fakeApi({ inspect: { live: true } })
    render(<CloudHeaderAction sessionId="s1" t={t} api={api} store={new Store(VIEW)} />)
    fireEvent.click(screen.getByRole('button', { name: 'Continue in the cloud' }))
    expect(await screen.findByRole('alert')).toHaveProperty('textContent', LIVE_CHAT_MESSAGE)
    expect(api.inspected).toEqual(['s1'])
    fireEvent.click(screen.getByRole('button', { name: 'Close' }))
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('offers the move for a live chat when the Host returns its inspection', async () => {
    const api = fakeApi({
      inspect: { live: false, inspection: { ok: true, findings: [] } },
    })
    render(
      <CloudHeaderAction
        sessionId="s1"
        t={t}
        api={api}
        store={new Store({ ...CONFIGURED, live: ['s1'] })}
      />,
    )
    fireEvent.click(screen.getByRole('button', { name: 'Continue in the cloud' }))
    expect(await screen.findByText('Choose a box')).toBeTruthy()
    expect(screen.queryByText(LIVE_CHAT_MESSAGE)).toBeNull()
  })

  it('is hidden for a blank or subagent chat', () => {
    const hook =
      (row: { readonly subagent?: unknown; readonly blank?: boolean }): UseHeaderSessionsLike =>
      <T,>(selector: (state: { byId: Record<string, typeof row> }) => T): T =>
        selector({ byId: { s1: row } })
    const first = render(
      <CloudHeaderAction
        sessionId="s1"
        t={t}
        api={fakeApi()}
        store={new Store(VIEW)}
        useSessions={hook({ blank: true })}
      />,
    )
    expect(screen.queryByRole('button', { name: 'Continue in the cloud' })).toBeNull()
    first.unmount()
    render(
      <CloudHeaderAction
        sessionId="s1"
        t={t}
        api={fakeApi()}
        store={new Store(VIEW)}
        useSessions={hook({ subagent: { address: {} }, blank: false })}
      />,
    )
    expect(screen.queryByRole('button', { name: 'Continue in the cloud' })).toBeNull()
  })

  it('shows the in-cloud pill instead of the button once a cloud record exists, and opens the cloud panel', async () => {
    const store = new Store({
      ...VIEW,
      records: { s1: makeRecord({ sessionId: 's1', thread: 's1' }) },
    })
    render(<CloudHeaderAction sessionId="s1" t={t} api={fakeApi()} store={store} />)
    expect(screen.getByText('In the cloud')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Continue in the cloud' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'In the cloud' }))
    expect(await screen.findByText('Running in the cloud on sandbox-box')).toBeTruthy()
  })
})

describe('the chat-row Continue in the cloud action', () => {
  it('is offered only for a cold, not-open chat row, and as the cloud panel opener once a record exists', () => {
    const openStore = new Store(VIEW)
    render(
      <CloudRowAction
        sessionId="s1"
        t={t}
        api={fakeApi()}
        store={openStore}
        useSessions={sessionsHook(['s1'])}
      />,
    )
    expect(screen.queryByRole('button', { name: 'Continue in the cloud' })).toBeNull()
    cleanup()
    const coldStore = new Store(VIEW)
    render(
      <CloudRowAction
        sessionId="s2"
        t={t}
        api={fakeApi()}
        store={coldStore}
        useSessions={sessionsHook(['s1'])}
      />,
    )
    const button = screen.getByRole('button', { name: 'Continue in the cloud' })
    expect(button.getAttribute('title')).toBe('Continue in the cloud')
    expect(button.textContent).toBe('')
    expect(button.querySelector('svg')).not.toBeNull()
    expect((button as HTMLButtonElement).tabIndex).toBe(0)
    expect((button as HTMLButtonElement).disabled).toBe(false)
    cleanup()
    const liveStore = new Store({ ...VIEW, live: ['s2'] })
    render(
      <CloudRowAction
        sessionId="s2"
        t={t}
        api={fakeApi()}
        store={liveStore}
        useSessions={sessionsHook(['s1'])}
      />,
    )
    expect(screen.queryByRole('button', { name: 'Continue in the cloud' })).toBeNull()
    cleanup()
    render(
      <CloudRowAction
        sessionId="s2"
        t={t}
        api={fakeApi()}
        store={new Store(undefined)}
        useSessions={sessionsHook([])}
      />,
    )
    expect(screen.queryByRole('button', { name: 'Continue in the cloud' })).toBeNull()
    cleanup()
    const cloudStore = new Store({ ...VIEW, records: { s2: makeRecord() } })
    render(
      <CloudRowAction
        sessionId="s2"
        t={t}
        api={fakeApi()}
        store={cloudStore}
        useSessions={sessionsHook([])}
      />,
    )
    const openCloud = screen.getByRole('button', { name: 'Open the cloud session' })
    expect(openCloud.getAttribute('title')).toBe('Open the cloud session')
  })

  it('opens the cloud panel in the dialog and names the chat by its title there too', async () => {
    const api = fakeApi({
      bringBack: {
        ok: true,
        file: '/home/session-move/s2/released.sqlite',
        newTurns: 1,
        appended: 6,
      },
    })
    render(
      <CloudRowAction
        sessionId="s2"
        t={t}
        api={api}
        store={new Store({ ...VIEW, records: { s2: makeRecord() } })}
        useSessions={sessionsHook([], { s2: 'CC old chat' })}
      />,
    )
    fireEvent.click(screen.getByRole('button', { name: 'Open the cloud session' }))
    const dialog = await screen.findByRole('dialog')
    fireEvent.click(within(dialog).getByRole('button', { name: 'Bring it back' }))
    expect(
      await within(dialog).findByText(
        'Took "CC old chat" back: 1 new turn from the box added here (6 log lines).',
      ),
    ).toBeTruthy()
    expect(
      within(dialog).queryByText(/The box's copy is saved at \/home\/session-move\/s2\/released\.sqlite/),
    ).toBeNull()
    fireEvent.click(within(dialog).getByRole('button', { name: "Show the box's copy" }))
    expect(
      within(dialog).getByText("The box's copy is saved at /home/session-move/s2/released.sqlite"),
    ).toBeTruthy()
  })

  it('shows refused reasons and a failed preflight check', async () => {
    const refused = fakeApi({
      inspect: {
        live: false,
        inspection: {
          ok: false,
          refusals: [
            {
              type: 'turn/end',
              reason: 'the turn ended in error; only completed and stopped turns are carried',
            },
          ],
        },
      },
    })
    render(
      <CloudRowAction
        sessionId="s2"
        t={t}
        api={refused}
        store={new Store(VIEW)}
        useSessions={sessionsHook(['s1'])}
      />,
    )
    fireEvent.click(screen.getByRole('button', { name: 'Continue in the cloud' }))
    expect(await screen.findByText('This session cannot move yet:')).toBeTruthy()
    expect(
      screen.getByText('the turn ended in error; only completed and stopped turns are carried'),
    ).toBeTruthy()
    cleanup()
    const failed = fakeApi({ inspect: new Error('The session check failed (HTTP 500).') })
    render(
      <CloudRowAction
        sessionId="s2"
        t={t}
        api={failed}
        store={new Store(CONFIGURED)}
        useSessions={sessionsHook(['s1'])}
      />,
    )
    fireEvent.click(screen.getByRole('button', { name: 'Continue in the cloud' }))
    expect(await screen.findByRole('alert')).toHaveProperty(
      'textContent',
      'The session check failed (HTTP 500).',
    )
  })
})

describe('the cloud dialog: token, boxes and move', () => {
  it('asks for the token when none is configured, saves it, then shows the boxes', async () => {
    const api = fakeApi()
    render(
      <CloudRowAction
        sessionId="s2"
        t={t}
        api={api}
        store={new Store(VIEW)}
        useSessions={sessionsHook(['s1'])}
      />,
    )
    fireEvent.click(screen.getByRole('button', { name: 'Continue in the cloud' }))
    expect(await screen.findByRole('heading', { name: 'Connect WebBoxes' })).toBeTruthy()
    expect(screen.getByText(en.tokenBody)).toBeTruthy()
    expect(
      screen.getByRole('link', { name: 'Open WebBoxes access tokens' }).getAttribute('href'),
    ).toBe('https://webboxes.ai/settings/tokens')
    expect(screen.getByText(en.tokenHelper)).toBeTruthy()
    fireEvent.change(screen.getByLabelText('WebBoxes access token'), {
      target: { value: 'wbx_pat_test' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Save token' }))
    expect(await screen.findByText('Choose a box')).toBeTruthy()
    expect(screen.getByText('Connected as Alex. Token level: write.')).toBeTruthy()
    expect(screen.getByText('sandbox-box')).toBeTruthy()
    expect(document.body.textContent).not.toContain('wbx_pat_test')
  })

  it('shows the WebBoxes sentence when saving the token is refused, and hides replacement for an env token', async () => {
    const refused = fakeApi({
      saveToken: { ok: false, error: 'A valid WebBoxes access token is needed.' },
    })
    const first = render(
      <CloudRowAction
        sessionId="s2"
        t={t}
        api={refused}
        store={new Store(VIEW)}
        useSessions={sessionsHook(['s1'])}
      />,
    )
    fireEvent.click(screen.getByRole('button', { name: 'Continue in the cloud' }))
    await screen.findByRole('heading', { name: 'Connect WebBoxes' })
    fireEvent.change(screen.getByLabelText('WebBoxes access token'), { target: { value: 'bad' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save token' }))
    expect(await screen.findByRole('alert')).toHaveProperty(
      'textContent',
      'A valid WebBoxes access token is needed.',
    )
    first.unmount()
    const envStore = new Store({ ...VIEW, token: { configured: true, source: 'env' } })
    const tokenProblem = fakeApi({
      boxes: { ok: false, error: 'A valid WebBoxes access token is needed.', tokenProblem: true },
    })
    render(
      <CloudRowAction
        sessionId="s2"
        t={t}
        api={tokenProblem}
        store={envStore}
        useSessions={sessionsHook(['s1'])}
      />,
    )
    fireEvent.click(screen.getByRole('button', { name: 'Continue in the cloud' }))
    expect(await screen.findByText(en.tokenEnv)).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Save token' })).toBeNull()
    expect(screen.getByRole('alert').textContent).toBe('A valid WebBoxes access token is needed.')
  })

  it('shows the key question and sends only after Send without them', async () => {
    const prepared: PrepareResult = {
      ok: true,
      findings: [{ what: 'a provider API key', where: 'the message from the person in turn 1' }],
    }
    const api = fakeApi({ prepare: prepared })
    await openConfiguredRow(api)
    fireEvent.click(
      within(screen.getByRole('dialog')).getByRole('button', { name: 'Continue in the cloud' }),
    )
    expect(
      await screen.findByText(
        'Found 1 thing that looks like keys. They are removed from the copy that is sent (your local session keeps them):',
      ),
    ).toBeTruthy()
    expect(
      screen.getByText('a provider API key in the message from the person in turn 1'),
    ).toBeTruthy()
    expect(api.sent).toEqual([])
    fireEvent.click(screen.getByRole('button', { name: 'Send without them' }))
    expect(await screen.findByText('Running in the cloud on sandbox-box')).toBeTruthy()
    expect(api.sent).toEqual([['s2', BOX_ID, true]])
  })

  it('shows the newer-copy refusal sentence with take it back first', async () => {
    const api = fakeApi({ send: { ok: false, code: 'newer-copy' } })
    await openConfiguredRow(api)
    fireEvent.click(
      within(screen.getByRole('dialog')).getByRole('button', { name: 'Continue in the cloud' }),
    )
    expect(await screen.findByRole('alert')).toHaveProperty('textContent', en.newerCopy)
    expect(en.newerCopy).toContain('take it back first')
  })

  it('cancels at the key question, reopens the local session and says nothing was sent', async () => {
    const cancel = vi.fn(async () => ({ ok: true }))
    const api = Object.assign(
      fakeApi({
        prepare: {
          ok: true,
          findings: [{ what: 'a private key', where: 'a tool result in turn 1, step 1' }],
        },
      }),
      { cancel },
    )
    await openConfiguredRow(api)
    fireEvent.click(
      within(screen.getByRole('dialog')).getByRole('button', { name: 'Continue in the cloud' }),
    )
    await screen.findByText(
      'Found 1 thing that looks like keys. They are removed from the copy that is sent (your local session keeps them):',
    )
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Cancel' }))
    await waitFor(() => {
      expect(screen.getByText('Nothing was sent. The session is open here again.')).toBeTruthy()
    })
    expect(cancel).toHaveBeenCalledWith('s2')
  })

  it("offers a new box only with a full token, and validates the name with WebBoxes's rule", async () => {
    const writeApi = fakeApi({
      boxes: {
        ok: true,
        whoami: WHO_WRITE,
        boxes: [],
        organizations: ORGS,
        newBox: { label: 'Notes', blend: 'acrylblends.notes' },
      },
    })
    const first = render(
      <CloudRowAction
        sessionId="s2"
        t={t}
        api={writeApi}
        store={new Store(CONFIGURED)}
        useSessions={sessionsHook(['s1'])}
      />,
    )
    fireEvent.click(screen.getByRole('button', { name: 'Continue in the cloud' }))
    expect(await screen.findByText('New box from Notes')).toBeTruthy()
    expect(screen.getByText(en.fullTokenHint)).toBeTruthy()
    expect((screen.getByRole('radio') as HTMLInputElement).disabled).toBe(true)
    first.unmount()

    const createBox = vi.fn(async () => ({ ok: true, box: { ...BOX, state: 'creating' } }))
    const fullApi = Object.assign(
      fakeApi({
        boxes: {
          ok: true,
          whoami: WHO_FULL,
          boxes: [],
          organizations: ORGS,
          newBox: { label: 'Notes', blend: 'acrylblends.notes' },
        },
        boxStatus: { ok: true, box: { ...BOX, phase: 'ready', ready: true } },
        prepare: {
          ok: false,
          error: 'This session cannot move yet: the session has no turn to move',
        },
      }),
      { createBox },
    )
    render(
      <CloudRowAction
        sessionId="s2"
        t={t}
        api={fullApi}
        store={new Store(CONFIGURED)}
        useSessions={sessionsHook(['s1'])}
      />,
    )
    fireEvent.click(screen.getByRole('button', { name: 'Continue in the cloud' }))
    await screen.findByText('New box from Notes')
    const field = screen.getByLabelText('Box name')
    fireEvent.change(field, { target: { value: 'Bad Name' } })
    fireEvent.click(
      within(screen.getByRole('dialog')).getByRole('button', { name: 'Continue in the cloud' }),
    )
    expect(await screen.findByRole('alert')).toHaveProperty('textContent', en.boxNameRule)
    expect(createBox).not.toHaveBeenCalled()
  })

  it('shows the read-only token hint and disables moving', async () => {
    const api = fakeApi({
      boxes: { ok: true, whoami: WHO_READ, boxes: [BOX], organizations: ORGS },
    })
    await openConfiguredRow(api)
    expect(screen.getByText(en.tokenReadOnly)).toBeTruthy()
    expect(screen.getByText(en.tokenReadOnlyHint)).toBeTruthy()
    expect(
      (
        within(screen.getByRole('dialog')).getByRole('button', {
          name: 'Continue in the cloud',
        }) as HTMLButtonElement
      ).disabled,
    ).toBe(true)
  })
})

describe('the cloud dock', () => {
  const renderDock = (
    api: CloudActions,
    record: CloudRecordView = makeRecord(),
    useSessions?: UseSessionsLike,
  ) => {
    const store = new Store({ ...VIEW, records: { s2: record } })
    render(
      <CloudDock
        sessionId="s2"
        t={t}
        api={api}
        store={store}
        {...(useSessions === undefined ? {} : { useSessions })}
      />,
    )
    return store
  }

  it('shows the header, watch status, entries, workspace note and message success', async () => {
    const api = fakeApi({ message: { ok: true, status: 'queued', messageId: 'm1' } })
    renderDock(
      api,
      makeRecord({
        entries: [{ event: 'entry', id: '7', summary: 'working in the box', at: 1 }],
        workspace: {
          kind: 'sent',
          project: '/work/app',
          branch: 'import/s2',
          commit: 'abcdef1234567890',
        },
      }),
    )
    expect(screen.getByText('Running in the cloud on sandbox-box')).toBeTruthy()
    expect(screen.getByRole('link', { name: 'Open on WebBoxes' }).getAttribute('href')).toBe(
      BOX.url,
    )
    expect(screen.getByText('Following the run')).toBeTruthy()
    expect(screen.getByText('entry #7')).toBeTruthy()
    expect(screen.getByText('working in the box')).toBeTruthy()
    expect(
      screen.getByText('Sent the project folder /work/app: commit abcdef123456 on import/s2.'),
    ).toBeTruthy()
    fireEvent.change(screen.getByLabelText('Message the box'), { target: { value: 'keep going' } })
    fireEvent.click(screen.getByRole('button', { name: 'Send' }))
    expect(await screen.findByText('The box has the message (queued).')).toBeTruthy()
    expect(api.messages).toEqual([['s2', 'keep going', undefined]])
  })

  it('retries an uncertain message with the same message id', async () => {
    let call = 0
    const message = vi.fn(async (): Promise<MessageResult> => {
      call += 1
      return call === 1
        ? { ok: false, uncertain: true, message: 'offline', messageId: 'fixed-id' }
        : { ok: true, status: 'queued', messageId: 'fixed-id' }
    })
    const api = Object.assign(fakeApi(), { message })
    renderDock(api)
    fireEvent.change(screen.getByLabelText('Message the box'), { target: { value: 'hello' } })
    fireEvent.click(screen.getByRole('button', { name: 'Send' }))
    expect(await screen.findByText('No answer from the server: offline')).toBeTruthy()
    expect(screen.getByText(en.messageUncertainHint)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Send again' }))
    await screen.findByText('The box has the message (queued).')
    expect(message).toHaveBeenCalledTimes(2)
    expect(message.mock.calls[1]).toEqual(['s2', 'hello', 'fixed-id'])
  })

  it('refuses a blank message locally', () => {
    const api = fakeApi()
    renderDock(api)
    fireEvent.click(screen.getByRole('button', { name: 'Send' }))
    expect(screen.getByRole('alert').textContent).toBe('Write a message first.')
    expect(api.messages).toEqual([])
  })

  it('brings the session back, falls back to the session id and hides the saved copy behind the link', async () => {
    const api = fakeApi({
      bringBack: {
        ok: true,
        file: '/home/session-move/s2/released.sqlite',
        newTurns: 1,
        appended: 6,
      },
    })
    renderDock(api)
    fireEvent.click(screen.getByRole('button', { name: 'Bring it back' }))
    expect(
      await screen.findByText('Took "s2" back: 1 new turn from the box added here (6 log lines).'),
    ).toBeTruthy()
    const savedCopy = "The box's copy is saved at /home/session-move/s2/released.sqlite"
    expect(screen.queryByText(savedCopy)).toBeNull()
    const show = screen.getByRole('button', { name: "Show the box's copy" })
    expect(show.getAttribute('aria-expanded')).toBe('false')
    fireEvent.click(show)
    expect(show.getAttribute('aria-expanded')).toBe('true')
    expect(screen.getByText(savedCopy)).toBeTruthy()
    const hide = screen.getByRole('button', { name: "Hide the box's copy" })
    fireEvent.click(hide)
    expect(screen.queryByText(savedCopy)).toBeNull()
  })

  it("names the chat by its title in the brought-back line, not by its session id", async () => {
    const api = fakeApi({
      bringBack: {
        ok: true,
        file: '/home/session-move/s2/released.sqlite',
        newTurns: 1,
        appended: 6,
      },
    })
    renderDock(api, makeRecord(), sessionsHook([], { s2: 'CC 0.2.38 old chat' }))
    fireEvent.click(screen.getByRole('button', { name: 'Bring it back' }))
    expect(
      await screen.findByText(
        'Took "CC 0.2.38 old chat" back: 1 new turn from the box added here (6 log lines).',
      ),
    ).toBeTruthy()
    expect(screen.queryByText(/\bTook s2 back\b/)).toBeNull()
  })

  it('uses the title recorded when the chat moved when the sessions list has none', async () => {
    const api = fakeApi({
      bringBack: { ok: true, file: '/home/session-move/s2/released.sqlite', newTurns: 1, appended: 6 },
    })
    renderDock(api, makeRecord({ title: 'CC old chat' }))
    fireEvent.click(screen.getByRole('button', { name: 'Bring it back' }))
    expect(
      await screen.findByText('Took "CC old chat" back: 1 new turn from the box added here (6 log lines).'),
    ).toBeTruthy()
  })

  it('uses the session id when the chat title is blank', async () => {
    const api = fakeApi({
      bringBack: { ok: true, file: '/home/session-move/s2/released.sqlite', newTurns: 2, appended: 9 },
    })
    renderDock(api, makeRecord(), sessionsHook([], { s2: '   ' }))
    fireEvent.click(screen.getByRole('button', { name: 'Bring it back' }))
    expect(
      await screen.findByText('Took "s2" back: 2 new turns from the box added here (9 log lines).'),
    ).toBeTruthy()
  })

  it('shows the turn-running refusal and its hint while keeping the record', async () => {
    const api = fakeApi({
      bringBack: {
        ok: false,
        reason: 'box-refused',
        status: 409,
        message:
          'A turn is running in this session in the box: wait for it to finish, then take the session back.',
        code: 'turn_running',
      },
    })
    renderDock(api)
    fireEvent.click(screen.getByRole('button', { name: 'Bring it back' }))
    expect(
      await screen.findByText(
        'The box refused it (409): A turn is running in this session in the box: wait for it to finish, then take the session back.',
      ),
    ).toBeTruthy()
    expect(screen.getByText(en.turnRunningHint)).toBeTruthy()
    expect(screen.getByText('Running in the cloud on sandbox-box')).toBeTruthy()
  })

  it('shows the newer-copy refusal with take it back first', async () => {
    const api = fakeApi({ bringBack: { ok: false, reason: 'newer-copy' } })
    renderDock(api)
    fireEvent.click(screen.getByRole('button', { name: 'Bring it back' }))
    expect(await screen.findByRole('alert')).toHaveProperty('textContent', en.newerCopy)
  })

  it('shows a not-merged copy and retries adding its turns', async () => {
    const api = fakeApi({
      bringBack: {
        ok: false,
        reason: 'not-merged',
        file: '/home/session-move/s2/released.sqlite',
        message: "the local session cannot take the box's turns: ...",
      },
      retryMerge: { ok: true, newTurns: 1, appended: 6 },
    })
    renderDock(
      api,
      makeRecord({
        lease: 'local',
        status: 'released-unmerged',
        release: {
          file: '/home/session-move/s2/released.sqlite',
          message: "the local session cannot take the box's turns: ...",
        },
      }),
    )
    expect(screen.getByText(en.retryMerge) !== null).toBe(true)
    const savedCopy = "The box's copy is saved at /home/session-move/s2/released.sqlite"
    expect(screen.queryByText(savedCopy)).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: "Show the box's copy" }))
    expect(screen.getByText(savedCopy)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Try adding the turns again' }))
    expect(
      await screen.findByText('Took "s2" back: 1 new turn from the box added here (6 log lines).'),
    ).toBeTruthy()
    expect(screen.queryByText(savedCopy)).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: "Show the box's copy" }))
    expect(screen.getByText(savedCopy)).toBeTruthy()
  })
})

describe('the client plugin', () => {
  it('registers the header, row and dock actions with the locale and injected face, and cleans up', async () => {
    const registered: Array<{
      options: {
        name: string
        id: string
        order?: number
        locale?: string
        inject?: () => Record<string, unknown>
      }
      component: unknown
    }> = []
    const effects: Array<() => void> = []
    const block = vi.fn(() => true)
    const ctx = {
      effect(fn: () => (() => void) | void) {
        const dispose = fn()
        if (typeof dispose === 'function') effects.push(dispose)
      },
      locale: {
        register: vi.fn(() => () => {}),
        bind: () => t,
      },
      acrylChat: { block, phase: () => undefined, notice: () => false },
      slots: {
        inject: (_slot: string, cb: () => unknown) => {
          cb()
          return () => {}
        },
        register: (
          options: {
            name: string
            id: string
            order?: number
            locale?: string
            inject?: () => Record<string, unknown>
          },
          component: unknown,
        ) => {
          registered.push({ options, component })
          return () => {}
        },
      },
    } as never
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({ ok: true, json: async () => VIEW }) as Response),
    )
    try {
      apply(ctx as never)
      expect(registered.map((entry) => [entry.options.name, entry.options.id])).toEqual([
        ['conversation.session.header.actions', 'cloud-sessions'],
        ['workspace.session.action', 'cloud-sessions'],
        ['conversation.input.dock', 'cloud-sessions'],
      ])
      for (const entry of registered) {
        expect(entry.options.locale).toBe('acryl.cloudSessions')
        expect(entry.options.inject?.()).toMatchObject({
          api: expect.any(Object),
          store: expect.any(Object),
        })
      }
      expect(document.getElementById('acryl-cloud-sessions-styles')).not.toBeNull()
      for (const dispose of effects) dispose()
      expect(document.getElementById('acryl-cloud-sessions-styles')).toBeNull()
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('blocks the composer for an in-cloud session and clears the block when the record disappears or the plugin unloads', async () => {
    const registered: unknown[] = []
    const effects: Array<() => void> = []
    const block = vi.fn(() => true)
    const stateView = { ...VIEW, records: { s2: makeRecord() } }
    const ctx = {
      effect(fn: () => (() => void) | void) {
        const dispose = fn()
        if (typeof dispose === 'function') effects.push(dispose)
      },
      locale: { register: vi.fn(() => () => {}), bind: () => t },
      acrylChat: { block, phase: () => undefined, notice: () => false },
      slots: {
        inject: (_slot: string, cb: () => unknown) => {
          cb()
          return () => {}
        },
        register: (options: unknown) => {
          registered.push(options)
          return () => {}
        },
      },
    } as never
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({ ok: true, json: async () => stateView }) as Response),
    )
    try {
      apply(ctx as never)
      await waitFor(() => {
        expect(block).toHaveBeenCalledWith(
          's2',
          'This session is running in the cloud on sandbox-box. Bring it back to continue here.',
        )
      })
      for (const dispose of effects) dispose()
      expect(block).toHaveBeenLastCalledWith('s2', undefined)
      expect(registered).toHaveLength(3)
    } finally {
      vi.unstubAllGlobals()
    }
  })
})

type UseHeaderSessionsLike = <T>(
  selector: (state: {
    readonly byId: Readonly<
      Record<string, { readonly subagent?: unknown; readonly blank?: boolean }>
    >
  }) => T,
) => T
