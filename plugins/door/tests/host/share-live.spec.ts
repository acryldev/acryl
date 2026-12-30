/** Share live's operator route: the Control Center's call, not a verb; an old app without the service answers 404 as "update it". */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { removeFolders, startApp } from '../harness.ts'

afterEach(removeFolders)

const post = (origin: string, secret: string, body: unknown) => fetch(`${origin}/api/acryl-door/share-live`, {
  method: 'POST', headers: { authorization: `Bearer ${secret}`, 'content-type': 'application/json' }, body: JSON.stringify(body),
})

describe('Share live through the door', () => {
  it('calls the app\'s shareLive service with the operator secret and is absent from the verbs', async () => {
    const calls: string[] = []
    const service = {
      status: async () => { calls.push('status'); return { available: true, phase: 'live', url: 'https://shop.webboxes.ai', gate: false, web: 'https://webboxes.ai' } },
      describe: async () => { calls.push('describe'); return { available: true, gate: false, routes: [], web: 'https://webboxes.ai' } },
      start: async () => { calls.push('start'); return { available: true, phase: 'approving', code: 'ABCD-EFGH', approveUrl: 'https://webboxes.ai/share/allow?code=ABCD-EFGH', gate: false, web: 'https://webboxes.ai' } },
      stop: async () => { calls.push('stop'); return { available: true, phase: 'stopped', gate: false, web: 'https://webboxes.ai' } },
      cancel: async () => { calls.push('cancel'); return { available: true, phase: 'off', gate: false, web: 'https://webboxes.ai' } },
    }
    const app = await startApp({ services: { shareLive: service } })
    try {
      const { secret } = JSON.parse(readFileSync(join(app.root, '.acryl', 'door.json'), 'utf8')) as { secret: string }
      for (const op of ['status', 'describe', 'start', 'stop', 'cancel'] as const) {
        const res = await post(app.origin, secret, { op })
        expect(res.status).toBe(200)
        expect(await res.json()).toMatchObject({ ok: true, value: { available: true } })
      }
      expect(calls).toEqual(['status', 'describe', 'start', 'stop', 'cancel'])
      expect((await post(app.origin, 'wrong', { op: 'status' })).status).toBe(403)
      expect((await post(app.origin, secret, { op: 'nope' })).status).toBe(400)
      expect((app.ctx.get('door') as unknown as { availableVerbs(): readonly string[] }).availableVerbs()).not.toContain('share-live')
    } finally {
      await app.close()
    }
  })

  it('an app without the service answers 404 unavailable', async () => {
    const app = await startApp()
    try {
      const { secret } = JSON.parse(readFileSync(join(app.root, '.acryl', 'door.json'), 'utf8')) as { secret: string }
      const res = await post(app.origin, secret, { op: 'status' })
      expect(res.status).toBe(404)
      expect(await res.json()).toMatchObject({ ok: false, code: 'unavailable' })
    } finally {
      await app.close()
    }
  })
})
