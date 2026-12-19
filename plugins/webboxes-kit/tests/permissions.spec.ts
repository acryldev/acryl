import { createHmac } from 'node:crypto'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createKit, localKit, PERMISSION_TIMEOUT_MS, PERMISSIONS, platformKit, type Permission } from '../src/index.ts'
import { BOX, fakeBroker, OTHER, TOKEN } from './fake-broker.ts'

// The proof vector from the platform documentation: the platform verifies it; the kit only hands the opaque header back.
const VECTOR_SECRET = 'walk-only-gate-secret-walk-only-gate-secret'
const VECTOR_BOX = 'b0000000-0000-4000-8000-000000000001'
const VECTOR_PERSON = '7f3a9c21-5d2e-4b6a-9c8f-1a2b3c4d5e6f'
const VECTOR_EXPIRES_AT = 1000600
const VECTOR_PROOF =
  '1000600.7f3a9c21-5d2e-4b6a-9c8f-1a2b3c4d5e6f.B7FMj2UOdqU-uv1NKa8BdIX9j4dsjMWRNh0I2cWdBb0'

function proofFor(options: { secret: string; box: string; person: string; expiresAt: number }): string {
  const key = createHmac('sha256', options.secret).update('webbox-gate-person-proof-key-v1').digest()
  const mac = createHmac('sha256', key).update(`${options.box}.${options.person}.${options.expiresAt}`).digest('base64url')
  return `${options.expiresAt}.${options.person}.${mac}`
}

const requestWithProof = (proof?: string) =>
  new Request('http://box/app', {
    headers: proof === undefined ? {} : { 'webboxes-person-proof': proof },
  })

let broker: Awaited<ReturnType<typeof fakeBroker>>
let kit: ReturnType<typeof platformKit>
const env = () => ({ brokerUrl: broker.url, boxToken: TOKEN, boxId: BOX })

beforeEach(async () => {
  broker = await fakeBroker()
  kit = platformKit(env())
})
afterEach(async () => {
  vi.restoreAllMocks()
  await broker.close()
})

describe('permissions.may', () => {
  it('builds the platform test vector with the documented key and MAC algorithm', () => {
    expect(proofFor({ secret: VECTOR_SECRET, box: VECTOR_BOX, person: VECTOR_PERSON, expiresAt: VECTOR_EXPIRES_AT })).toBe(VECTOR_PROOF)
  })

  it('asks the platform for each built-in permission with the box credential and returns allowed', async () => {
    broker.state.reply = () => ({ status: 200, body: { allowed: true } })
    for (const permission of PERMISSIONS) {
      expect(await kit.permissions.may(requestWithProof(VECTOR_PROOF), permission)).toBe(true)
    }
    expect(broker.seen).toHaveLength(PERMISSIONS.length)
    for (const [index, permission] of PERMISSIONS.entries()) {
      expect(broker.seen[index]).toMatchObject({
        path: `/api/boxes/${BOX}/permission`,
        authorization: `Bearer ${TOKEN}`,
        body: { proof: VECTOR_PROOF, permission },
      })
    }
  })

  it('accepts the proof header value directly, and lets the platform answer the verdict', async () => {
    broker.state.reply = () => ({ status: 200, body: { allowed: true } })
    expect(await kit.permissions.may(VECTOR_PROOF, 'box.edit')).toBe(true)
    expect(broker.seen[0]).toMatchObject({ body: { proof: VECTOR_PROOF, permission: 'box.edit' } })

    expect(await kit.permissions.may('not-a-real-proof', 'box.edit')).toBe(true)
    expect(broker.seen[1]).toMatchObject({ body: { proof: 'not-a-real-proof', permission: 'box.edit' } })
  })

  it('returns false when the platform refuses', async () => {
    broker.state.reply = () => ({ status: 200, body: { allowed: false } })
    expect(await kit.permissions.may(requestWithProof(VECTOR_PROOF), 'box.edit')).toBe(false)
  })

  it.each([400, 401, 429, 500, 503])('fails closed on HTTP %i', async (status) => {
    broker.state.reply = () => ({ status, body: { allowed: true, error: 'nope' } })
    expect(await kit.permissions.may(requestWithProof(VECTOR_PROOF), 'box.edit')).toBe(false)
  })

  it('fails closed on a malformed, non-JSON or non-true 200 answer', async () => {
    for (const body of [{}, { allowed: 'true' }, { allowed: 1 }, { allowed: null }, [], null]) {
      broker.state.reply = () => ({ status: 200, body })
      expect(await kit.permissions.may(requestWithProof(VECTOR_PROOF), 'box.edit')).toBe(false)
    }
    const malformed = platformKit(env(), async () => new Response('not json', { status: 200 }))
    expect(await malformed.permissions.may(requestWithProof(VECTOR_PROOF), 'box.edit')).toBe(false)
  })

  it('fails closed without asking the platform when the proof header is missing or empty', async () => {
    broker.state.reply = () => ({ status: 200, body: { allowed: true } })
    expect(await kit.permissions.may(requestWithProof(), 'box.edit')).toBe(false)
    expect(await kit.permissions.may(requestWithProof(''), 'box.edit')).toBe(false)
    expect(await kit.permissions.may('', 'box.edit')).toBe(false)
    expect(await kit.permissions.may(undefined, 'box.edit')).toBe(false)
    expect(await kit.permissions.may(null, 'box.edit')).toBe(false)
    expect(broker.seen).toHaveLength(0)
  })

  it('fails closed when the platform is unreachable', async () => {
    const url = broker.url
    await broker.close()
    const offline = platformKit({ brokerUrl: url, boxToken: TOKEN, boxId: BOX })
    expect(await offline.permissions.may(requestWithProof(VECTOR_PROOF), 'box.edit')).toBe(false)
    broker = await fakeBroker()
  })

  it('fails closed after the short timeout', async () => {
    const hangingFetch: typeof fetch = (_url, init) =>
      new Promise((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => reject(init.signal?.reason), { once: true })
      })
    const hanging = platformKit(env(), hangingFetch)
    const started = Date.now()
    expect(await hanging.permissions.may(requestWithProof(VECTOR_PROOF), 'box.edit')).toBe(false)
    expect(Date.now() - started).toBeLessThan(PERMISSION_TIMEOUT_MS + 500)
  })

  it('never logs the proof on any path', async () => {
    const calls: unknown[][] = []
    for (const method of ['log', 'info', 'warn', 'error', 'debug'] as const) {
      vi.spyOn(console, method).mockImplementation((...args: unknown[]) => {
        calls.push(args)
      })
    }
    try {
      broker.state.reply = () => ({ status: 200, body: { allowed: true } })
      await kit.permissions.may(requestWithProof(VECTOR_PROOF), 'box.edit')
      broker.state.reply = () => ({ status: 200, body: { allowed: false } })
      await kit.permissions.may(requestWithProof(VECTOR_PROOF), 'box.edit')
      broker.state.reply = () => ({ status: 401, body: { error: 'bad credential' } })
      await kit.permissions.may(requestWithProof(VECTOR_PROOF), 'box.edit')
      broker.state.reply = () => ({ status: 429, body: { error: 'slow down' } })
      await kit.permissions.may(VECTOR_PROOF, 'box.admin')
      const failing = platformKit(env(), async () => {
        throw new Error(`network failed while carrying ${VECTOR_PROOF}`)
      })
      expect(await failing.permissions.may(requestWithProof(VECTOR_PROOF), 'box.edit')).toBe(false)
    } finally {
      vi.restoreAllMocks()
    }
    expect(JSON.stringify(calls)).not.toContain(VECTOR_PROOF)
    expect(JSON.stringify(calls)).not.toContain(VECTOR_PERSON)
  })

  it('uses WEBBOX_ID from the environment, and the box credential\'s id when it is absent', async () => {
    broker.state.reply = () => ({ status: 200, body: { allowed: true } })
    const withId = createKit({ env: { WEBBOXES_BROKER_URL: broker.url, WEBBOXES_BOX_TOKEN: TOKEN, WEBBOX_ID: OTHER } })
    expect(await withId.permissions.may(requestWithProof(VECTOR_PROOF), 'box.edit')).toBe(true)
    expect(broker.seen.at(-1)).toMatchObject({ path: `/api/boxes/${OTHER}/permission`, authorization: `Bearer ${TOKEN}` })

    const withoutId = createKit({ env: { WEBBOXES_BROKER_URL: broker.url, WEBBOXES_BOX_TOKEN: TOKEN } })
    expect(await withoutId.permissions.may(requestWithProof(VECTOR_PROOF), 'box.edit')).toBe(true)
    expect(broker.seen.at(-1)).toMatchObject({ path: `/api/boxes/${BOX}/permission`, authorization: `Bearer ${TOKEN}` })
  })

  it('passes an unknown permission name to the platform and takes its verdict', async () => {
    broker.state.reply = () => ({ status: 200, body: { allowed: false } })
    expect(await kit.permissions.may(requestWithProof(VECTOR_PROOF), 'deal.edit' as Permission)).toBe(false)
    expect(broker.seen.at(-1)?.body).toEqual({ proof: VECTOR_PROOF, permission: 'deal.edit' })
  })
})

describe('local permissions', () => {
  it('answers true to the one local user, with or without a proof', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'webboxes-kit-permissions-'))
    const local = localKit({ name: 'solo', url: 'http://127.0.0.1:1', dir })
    try {
      expect(local.provider).toBe('local')
      expect(await local.permissions.may(undefined, 'box.view')).toBe(true)
      expect(await local.permissions.may(requestWithProof(), 'box.edit')).toBe(true)
      expect(await local.permissions.may(VECTOR_PROOF, 'box.admin')).toBe(true)

      const viaCreateKit = createKit({
        env: { WEBBOXES_BROKER_URL: 'http://127.0.0.1:1/api/boxes', WEBBOXES_BOX_NAME: 'solo', PORT: '4000', WEBBOXES_LOCAL_DIR: dir },
      })
      expect(viaCreateKit.provider).toBe('local')
      expect(await viaCreateKit.permissions.may(requestWithProof(), 'box.deploy')).toBe(true)
    } finally {
      await local.close()
      rmSync(dir, { recursive: true, force: true })
    }
  })
})
