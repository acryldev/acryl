import { createHmac, randomUUID } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { type SignCallInput, type VerifyCallInput, signCall, verifyCall } from '../src/call-signature.ts'

/**
 * Signed broker calls to a box's operations (WebBoxes spec 001 TD-013): the shared test vector, every signed field, the timestamp window, replay, the
 * derived key (an event signature never verifies as a call), the one-release allowUnsigned compatibility, and newline refusal.
 */
const SECRET = Buffer.from('0123456789abcdef0123456789abcdef', 'utf8')
const SECRET_B64 = 'MDEyMzQ1Njc4OWFiY2RlZjAxMjM0NTY3ODlhYmNkZWY='
const CALL_ID = 'call-7f3a9c21-5d2e-4b6a-9c8f-1a2b3c4d5e6f'
const AT = 1797590400
const METHOD = 'POST'
const PATH = '/operations/deals.create'
const BODY = '{"amount":12}'
const ENVELOPE = {
  org: 'org-1',
  callerBox: 'box-1',
  person: 'user-1',
  rule: 'rule-1',
}
const EXPECTED_SIGNATURE = 'v1,iE4oHrDVS9+DRwa+yfSP2nd4pQ/Mb1tt6UKSNictzos='

const signInput = (over: Partial<SignCallInput> = {}): SignCallInput => ({
  secret: SECRET,
  callId: CALL_ID,
  timestamp: AT,
  method: METHOD,
  path: PATH,
  body: BODY,
  envelope: ENVELOPE,
  ...over,
})

const signedHeaders = (over: Partial<SignCallInput> = {}) => ({
  'webboxes-org': ENVELOPE.org,
  'webboxes-caller-box': ENVELOPE.callerBox,
  'webboxes-person': ENVELOPE.person,
  'webboxes-rule': ENVELOPE.rule,
  ...signCall(signInput(over)),
})

const verifyInput = (over: Partial<VerifyCallInput> = {}): VerifyCallInput => ({
  secret: SECRET_B64,
  headers: signedHeaders(),
  method: METHOD,
  path: PATH,
  body: BODY,
  now: AT,
  ...over,
})

const verify = (over: Partial<VerifyCallInput> = {}) => verifyCall(verifyInput(over))

const subkey = (key: Buffer) => createHmac('sha256', key).update('webboxes webhook v1').digest()
const webhookSecret = (key: Buffer, targetBoxId: string) => createHmac('sha256', subkey(key)).update(targetBoxId).digest()
const webhookHeaders = (key: Buffer, targetBoxId: string, body: string) => {
  const id = `msg_${randomUUID()}`
  const timestamp = String(Math.floor(Date.now() / 1000))
  const secret = webhookSecret(key, targetBoxId)
  return {
    'webhook-id': id,
    'webhook-timestamp': timestamp,
    'webhook-signature': `v1,${createHmac('sha256', secret).update(`${id}.${timestamp}.${body}`).digest('base64')}`,
  }
}

describe('call signatures (TD-013)', () => {
  it('the shared test vector signs to the exact signature copied into the ACRYL kit proposal', () => {
    expect(SECRET.toString('base64')).toBe(SECRET_B64)
    expect(signCall(signInput())).toEqual({
      'webboxes-signature': EXPECTED_SIGNATURE,
      'webboxes-timestamp': String(AT),
      'webboxes-call-id': CALL_ID,
    })
    expect(verify()).toEqual({ ok: true, envelope: ENVELOPE, callId: CALL_ID })
  })

  it('header names in any letter case verify, and a valid call without the optional envelope fields has them absent', () => {
    const upper = Object.fromEntries(Object.entries(signedHeaders()).map(([name, value]) => [name.toUpperCase(), value]))
    expect(verify({ headers: upper }).ok).toBe(true)
    const minimal = signCall(signInput({ envelope: { org: 'org-1', person: 'user-1' } }))
    expect(verify({ headers: { 'webboxes-org': 'org-1', 'webboxes-person': 'user-1', ...minimal } })).toEqual({
      ok: true,
      envelope: { org: 'org-1', person: 'user-1' },
      callId: CALL_ID,
    })
  })

  it('a wrong secret is refused as bad_signature', () => {
    expect(verify({ secret: Buffer.alloc(32, 7).toString('base64') })).toEqual({ ok: false, reason: 'bad_signature' })
    expect(verify({ secret: 'not-the-key' })).toEqual({ ok: false, reason: 'bad_signature' })
    expect(verify({ secret: '' })).toEqual({ ok: false, reason: 'bad_signature' })
  })

  it('a changed body, path or method is refused as bad_signature', () => {
    for (const change of [{ body: `${BODY} ` }, { path: '/operations/deals.delete' }, { method: 'GET' }]) {
      expect(verify(change)).toEqual({ ok: false, reason: 'bad_signature' })
    }
  })

  it('a changed org, caller box, person or rule header is refused as bad_signature', () => {
    for (const header of ['webboxes-org', 'webboxes-caller-box', 'webboxes-person', 'webboxes-rule']) {
      expect(verify({ headers: { ...signedHeaders(), [header]: 'changed' } })).toEqual({ ok: false, reason: 'bad_signature' })
    }
  })

  it('the timestamp window: 301 s old is too_old, 301 s ahead is too_new, 299 s either way is in time', () => {
    expect(verify({ headers: signedHeaders({ timestamp: AT - 301 }) })).toEqual({ ok: false, reason: 'too_old' })
    expect(verify({ headers: signedHeaders({ timestamp: AT + 301 }) })).toEqual({ ok: false, reason: 'too_new' })
    expect(verify({ headers: signedHeaders({ timestamp: AT - 299 }) }).ok).toBe(true)
    expect(verify({ headers: signedHeaders({ timestamp: AT + 299 }) }).ok).toBe(true)
    expect(verify({ headers: signedHeaders({ timestamp: AT - 30 }), windowSeconds: 10 })).toEqual({ ok: false, reason: 'too_old' })
  })

  it('a replayed call id is refused, and only a call that verified is remembered', () => {
    const seen = new Set<string>()
    expect(verify({ seen })).toEqual({ ok: true, envelope: ENVELOPE, callId: CALL_ID })
    expect(seen.has(CALL_ID)).toBe(true)
    expect(verify({ seen })).toEqual({ ok: false, reason: 'replayed' })

    const empty = new Set<string>()
    verify({ seen: empty, secret: 'wrong-secret' })
    expect(empty.has(CALL_ID)).toBe(false)
    verify({ seen: empty, headers: signedHeaders({ timestamp: AT - 301 }) })
    expect(empty.has(CALL_ID)).toBe(false)
  })

  it('an event signature (Standard Webhooks) never passes as a call signature', () => {
    const serverKey = Buffer.alloc(32, 7)
    const boxId = '22222222-2222-4222-8222-222222222222'
    const event = webhookHeaders(serverKey, boxId, BODY)
    const boxSecret = webhookSecret(serverKey, boxId).toString('base64')
    expect(
      verify({
        secret: boxSecret,
        headers: {
          'webboxes-org': 'org-1',
          'webboxes-signature': event['webhook-signature'],
          'webboxes-timestamp': event['webhook-timestamp'],
          'webboxes-call-id': event['webhook-id'],
        },
        now: Number(event['webhook-timestamp']),
      }),
    ).toEqual({ ok: false, reason: 'bad_signature' })
    expect(verify({ secret: boxSecret, headers: { ...event } })).toEqual({ ok: false, reason: 'missing' })
  })

  it('allowUnsigned accepts calls with all three signature headers absent only; partly present or wrong ones are refused', () => {
    const envelopeOnly = {
      'webboxes-org': ENVELOPE.org,
      'webboxes-caller-box': ENVELOPE.callerBox,
      'webboxes-person': ENVELOPE.person,
      'webboxes-rule': ENVELOPE.rule,
    }
    expect(verify({ headers: envelopeOnly, allowUnsigned: true })).toEqual({ ok: true, envelope: ENVELOPE, callId: undefined })
    expect(verify({ headers: envelopeOnly })).toEqual({ ok: false, reason: 'missing' })

    const full = signedHeaders()
    for (const omit of ['webboxes-signature', 'webboxes-timestamp', 'webboxes-call-id'] as const) {
      const { [omit]: _gone, ...rest } = full
      expect(verify({ headers: rest, allowUnsigned: true }).ok, `without ${omit}`).toBe(false)
    }
    expect(verify({ headers: { 'webboxes-signature': 'v1,bm9wZQ==' }, allowUnsigned: true })).toEqual({ ok: false, reason: 'missing' })
    expect(verify({ headers: { ...full, 'webboxes-signature': 'v1,bm9wZQ==' }, allowUnsigned: true })).toEqual({ ok: false, reason: 'bad_signature' })
    expect(verify({ allowUnsigned: true }).ok).toBe(true)
  })

  it('a newline in a signed value is refused as malformed, and signCall will not sign one', () => {
    expect(() => signCall(signInput({ path: '/operations/x\ny' }))).toThrow(/newline/)
    expect(() => signCall(signInput({ envelope: { ...ENVELOPE, org: 'org-1\nforged' } }))).toThrow(/newline/)
    for (const change of [
      { headers: { ...signedHeaders(), 'webboxes-org': 'org-1\norg-2' } },
      { headers: { ...signedHeaders(), 'webboxes-call-id': `${CALL_ID}\n` } },
      { path: `${PATH}\n` },
      { method: 'POST\nGET' },
    ]) {
      expect(verify(change)).toEqual({ ok: false, reason: 'malformed' })
    }
    expect(verify({ headers: { ...signedHeaders(), 'webboxes-timestamp': 'soon' } })).toEqual({ ok: false, reason: 'malformed' })
    expect(verify({ headers: { ...signedHeaders(), 'webboxes-timestamp': String(AT - 100) } })).toEqual({ ok: false, reason: 'bad_signature' })
  })
})
