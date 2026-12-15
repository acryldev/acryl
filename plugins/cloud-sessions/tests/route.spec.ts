import { describe, expect, it, vi } from 'vitest'
import {
  CLOUD_BOXES_PATH,
  CLOUD_EVENTS_PATH,
  CLOUD_INSPECT_PATH,
  CLOUD_STATE_PATH,
  CLOUD_TOKEN_PATH,
  cloudBoxPath,
  cloudSessionPath,
} from '../src/shared.ts'
import { cloudRoutes } from '../src/routes.ts'
import { CloudSessions } from '../src/state.ts'
import { call, post } from './call.ts'

const EVENTS = [
  { seq: 0, type: 'turn/start', data: { turn: 1 } },
  {
    seq: 1,
    type: 'user/message',
    surfaceOp: 'append',
    data: {
      id: 'm1',
      role: 'user',
      content: [{ type: 'text', text: 'private question' }],
      source: { kind: 'user' },
    },
  },
  { seq: 2, type: 'step/start', data: { turn: 1, step: 1 } },
  {
    seq: 3,
    type: 'assistant/message',
    surfaceOp: 'append',
    data: {
      turn: 1,
      step: 1,
      message: {
        id: 'a1',
        role: 'assistant',
        content: [{ type: 'text', text: 'private answer' }],
        source: { kind: 'model', provider: 'p', model: 'm' },
      },
      stream: [],
    },
  },
  { seq: 4, type: 'step/end', data: { turn: 1, step: 1 } },
  { seq: 5, type: 'turn/end', data: { turn: 1, reason: { kind: 'completed' } } },
]

function setup(options: { live?: string[]; withPersistence?: boolean } = {}) {
  const open = vi.fn(async (_id: unknown, access: string) => {
    if (access !== 'read') throw new Error(`expected a read open, got ${access}`)
    return {
      read: async () => ({ events: EVENTS }),
      close: async () => {},
    }
  })
  const ctx = {
    get(name: string) {
      if (name === 'sessions') return { list: () => (options.live ?? []).map((id) => ({ id })) }
      if (name === 'sessionPersistence' && options.withPersistence !== false) return { open }
      return undefined
    },
  } as never
  const state = new CloudSessions(ctx)
  const app = cloudRoutes(state, ctx)
  return { app, state, open }
}

describe('cloud-sessions Host routes', () => {
  it('serve the cloud view: base, token status, live sessions, no conversation and no token value', async () => {
    const { app } = setup({ live: ['s-live'] })
    const response = await call(app, CLOUD_STATE_PATH)
    expect(response.status).toBe(200)
    const view = (await response.json()) as {
      base: string
      token: { configured: boolean; source: string | null }
      live: string[]
      records: Record<string, unknown>
    }
    expect(view.base).toBe('https://webboxes.ai')
    expect(view.live).toEqual(['s-live'])
    expect(view.records).toEqual({})
    expect(JSON.stringify(view)).not.toContain('private question')
  })

  it('report a live session without opening persistence, and check a cold session read-only without sending its text', async () => {
    const live = setup({ live: ['s-live'] })
    expect(
      await post(live.app, `${CLOUD_INSPECT_PATH}?sessionId=s-live`, {}).then((r) => r.json()),
    ).toEqual({ live: true })
    expect(live.open).not.toHaveBeenCalled()

    const cold = setup()
    const response = await post(cold.app, `${CLOUD_INSPECT_PATH}?sessionId=s-cold`, {})
    const body = (await response.json()) as {
      live: boolean
      inspection?: { ok: boolean; findings: unknown[] }
    }
    expect(body.live).toBe(false)
    expect(body.inspection?.ok).toBe(true)
    expect(body.inspection?.findings).toEqual([])
    expect(cold.open).toHaveBeenCalledWith('s-cold', 'read')
    expect(JSON.stringify(body)).not.toContain('private question')
    expect(JSON.stringify(body)).not.toContain('private answer')
  })

  it('refuse an id that cannot be a thread and a missing sessionId in words', async () => {
    const { app, open } = setup()
    expect(
      await post(app, `${CLOUD_INSPECT_PATH}?sessionId=bad%20id`, {}).then((r) => r.json()),
    ).toEqual({
      live: false,
      error:
        'This session id cannot be a box thread name (letters, digits, - and _, at most 80), so it cannot be moved.',
    })
    expect((await post(app, CLOUD_INSPECT_PATH, {})).status).toBe(400)
    expect(open).not.toHaveBeenCalled()
  })

  it('refuse a foreign origin, a cross-site request, a non-loopback peer and a wrong method', async () => {
    const { app } = setup()
    expect(
      (await call(app, CLOUD_STATE_PATH, { headers: { origin: 'http://evil.example' } })).status,
    ).toBe(403)
    expect(
      (await call(app, CLOUD_STATE_PATH, { headers: { 'sec-fetch-site': 'cross-site' } })).status,
    ).toBe(403)
    expect((await call(app, CLOUD_STATE_PATH, { remoteAddress: '10.0.0.2' })).status).toBe(403)
    expect((await call(app, CLOUD_STATE_PATH, { method: 'POST' })).status).toBe(405)
    expect((await call(app, CLOUD_INSPECT_PATH, { method: 'GET' })).status).toBe(405)
  })

  it('stream the view on connect and send a new one when the live session set changes', async () => {
    const { app, state } = setup({ live: ['s1'] })
    const response = await call(app, CLOUD_EVENTS_PATH)
    expect(response.status).toBe(200)
    expect(response.headers.get('content-type')).toContain('text/event-stream')
    const reader = response.body!.getReader()
    const decoder = new TextDecoder()
    const first = decoder.decode((await reader.read()).value)
    expect(first).toContain(`"live":["s1"]`)
    const next = reader.read()
    // The notifier broadcasts to every open stream; a second event arrives without reconnecting.
    ;(state as unknown as { emit(): void }).emit()
    const second = decoder.decode((await next).value)
    expect(second).toContain(`"live":["s1"]`)
    await reader.cancel()
  })

  it('route the token, boxes and session move actions with JSON bodies and method guards', async () => {
    const { app, state } = setup()
    const saveToken = vi
      .spyOn(state, 'saveToken')
      .mockResolvedValue({ ok: true, whoami: { name: 'Dev', level: 'full', reach: 'all' } })
    const boxes = vi
      .spyOn(state, 'boxes')
      .mockResolvedValue({
        ok: true,
        whoami: { name: 'Dev', level: 'full', reach: 'all' },
        boxes: [],
        organizations: [],
      })
    const createBox = vi
      .spyOn(state, 'createBox')
      .mockResolvedValue({
        ok: true,
        box: {
          id: 'b0000000-0000-4000-8000-000000000001',
          name: 'new-box',
          title: null,
          state: 'creating',
          url: 'https://webboxes.ai/dashboard/webboxes/new-box',
        },
      })
    const boxStatus = vi
      .spyOn(state, 'boxStatus')
      .mockResolvedValue({ ok: false, error: 'No such box.' })
    const prepare = vi.spyOn(state, 'prepare').mockResolvedValue({ ok: true, findings: [] })
    const send = vi.spyOn(state, 'send').mockResolvedValue({ ok: false, code: 'newer-copy' })
    const cancel = vi.spyOn(state, 'cancel').mockResolvedValue({ ok: true })
    const message = vi
      .spyOn(state, 'message')
      .mockResolvedValue({ ok: true, status: 'placed', messageId: 'm1' })
    const bringBack = vi
      .spyOn(state, 'bringBack')
      .mockResolvedValue({ ok: false, reason: 'newer-copy' })
    const retryMerge = vi
      .spyOn(state, 'retryMerge')
      .mockResolvedValue({ ok: true, newTurns: 1, appended: 6 })

    expect(
      await post(app, CLOUD_TOKEN_PATH, { token: 'wbx_pat_test' }).then((r) => r.json()),
    ).toEqual({ ok: true, whoami: { name: 'Dev', level: 'full', reach: 'all' } })
    expect((await post(app, CLOUD_TOKEN_PATH, {})).status).toBe(400)
    expect((await call(app, CLOUD_TOKEN_PATH)).status).toBe(405)
    expect(await call(app, `${CLOUD_BOXES_PATH}?sessionId=s1`).then((r) => r.json())).toMatchObject(
      { ok: true },
    )
    expect((await call(app, CLOUD_BOXES_PATH)).status).toBe(400)
    expect(
      await post(app, CLOUD_BOXES_PATH, {
        sessionId: 's1',
        name: 'new-box',
        organizationId: 'org',
      }).then((r) => r.json()),
    ).toMatchObject({ ok: true })
    expect((await post(app, CLOUD_BOXES_PATH, { sessionId: 's1' })).status).toBe(400)
    expect(await call(app, cloudBoxPath('box/1')).then((r) => r.json())).toEqual({
      ok: false,
      error: 'No such box.',
    })
    expect((await post(app, cloudSessionPath('s1', 'inspect'), {})).status).toBe(200)
    expect(
      await post(app, cloudSessionPath('s1', 'prepare'), { boxId: 'box1' }).then((r) => r.json()),
    ).toEqual({ ok: true, findings: [] })
    expect((await post(app, cloudSessionPath('s1', 'prepare'), {})).status).toBe(400)
    expect(
      await post(app, cloudSessionPath('s1', 'send'), {
        boxId: 'box1',
        keyRemovalConfirmed: true,
      }).then((r) => r.json()),
    ).toEqual({ ok: false, code: 'newer-copy' })
    expect((await post(app, cloudSessionPath('s1', 'send'), {})).status).toBe(400)
    expect(await post(app, cloudSessionPath('s1', 'cancel'), {}).then((r) => r.json())).toEqual({
      ok: true,
    })
    expect(
      await post(app, cloudSessionPath('s1', 'message'), { text: 'hi' }).then((r) => r.json()),
    ).toEqual({ ok: true, status: 'placed', messageId: 'm1' })
    expect((await post(app, cloudSessionPath('s1', 'message'), {})).status).toBe(400)
    expect(await post(app, cloudSessionPath('s1', 'bring-back'), {}).then((r) => r.json())).toEqual(
      { ok: false, reason: 'newer-copy' },
    )
    expect(
      await post(app, cloudSessionPath('s1', 'retry-merge'), {}).then((r) => r.json()),
    ).toEqual({ ok: true, newTurns: 1, appended: 6 })
    expect(saveToken).toHaveBeenCalledWith('wbx_pat_test')
    expect(boxes).toHaveBeenCalledWith('s1')
    expect(createBox).toHaveBeenCalledWith('s1', 'new-box', 'org')
    expect(boxStatus).toHaveBeenCalledWith('box/1')
    expect(prepare).toHaveBeenCalledWith('s1', 'box1')
    expect(send).toHaveBeenCalledWith('s1', 'box1', true)
    expect(cancel).toHaveBeenCalledWith('s1')
    expect(message).toHaveBeenCalledWith('s1', 'hi', undefined)
    expect(bringBack).toHaveBeenCalledWith('s1')
    expect(retryMerge).toHaveBeenCalledWith('s1')
  })
})
