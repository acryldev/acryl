import { createHash, createHmac, timingSafeEqual } from 'node:crypto';

/**
 * Signing an operation call from the broker to a box (spec 001 TD-013, spec 028 FR-031, FR-017).
 *
 * Pure and dependency-free (only node:crypto, no imports from this app): a box app can copy this file as it is. The broker signs every call it forwards;
 * the box verifies it before trusting the envelope headers (`webboxes-org`, `webboxes-caller-box`, `webboxes-person`, `webboxes-rule`).
 *
 * The secret: `WEBBOXES_WEBHOOK_SECRET`, the same per-box base64 value the box already has for event deliveries. Its base64 text decodes to the 32 raw
 * bytes; signing uses those bytes (Buffer), while verifyCall takes the base64 string from the environment and decodes it itself.
 *
 * The key: HMAC-SHA256(secret, "webboxes-broker-call-v1"). It is derived, so an event signature (Standard Webhooks, `webhook.ts`) can never be a call
 * signature, or the reverse.
 *
 * Headers signCall writes (and verifyCall reads, in any letter case):
 *   webboxes-signature:  v1,<base64 HMAC-SHA256 of the signed string under the derived key>
 *   webboxes-timestamp:  unix seconds, e.g. 1797590400
 *   webboxes-call-id:    one id per call; a second call with the same id inside the window is a replay
 * The envelope comes from the request's own headers: webboxes-org, and when present webboxes-caller-box, webboxes-person and webboxes-rule.
 *
 * The signed string, exactly (lines joined with "\n"):
 *   v1
 *   <webboxes-call-id>
 *   <webboxes-timestamp>
 *   <METHOD, upper case>
 *   <path, the manifest operation path, e.g. /operations/deals.create>
 *   <sha256 of the body, lower-case hex>
 *   <webboxes-org>
 *   <webboxes-caller-box or empty>
 *   <webboxes-person or empty>
 *   <webboxes-rule or empty>
 * No value of the signed string may contain a newline; verifyCall refuses that as malformed and signCall throws.
 *
 * Window: the timestamp must be within windowSeconds (300 by default) of `now` (both unix seconds), or the call is too_old or too_new.
 * Replay: with a `seen` set the same callId is refused as replayed; the set is only told about a call that verified, and the caller should forget ids
 * once they are older than the window. allowUnsigned (for the one-release compatibility flag WEBBOXES_ALLOW_UNSIGNED_CALLS=1): when all three
 * signature headers are absent, the envelope is read from the headers as before. A partly present or wrong signature is never accepted, whatever
 * allowUnsigned says.
 *
 * Timing: verifyCall always computes the HMAC comparison and the timestamp window before deciding, so the reason it returns is only for the box's own
 * log. The HTTP answer a box gives a refused call must be ONE generic 401 with no reason, no hint and no echo of the headers, whatever the reason.
 *
 * Test vector for the ACRYL kit's port (the same vector is asserted in call-signature.test.ts):
 *   secret (base64 in WEBBOXES_WEBHOOK_SECRET): MDEyMzQ1Njc4OWFiY2RlZjAxMjM0NTY3ODlhYmNkZWY=
 *     (the 32 ASCII bytes "0123456789abcdef0123456789abcdef")
 *   callId:    call-7f3a9c21-5d2e-4b6a-9c8f-1a2b3c4d5e6f
 *   timestamp: 1797590400
 *   method:    POST
 *   path:      /operations/deals.create
 *   body:      {"amount":12}
 *   envelope:  org-1 / box-1 / user-1 / rule-1
 *   signed string: "v1\ncall-7f3a9c21-5d2e-4b6a-9c8f-1a2b3c4d5e6f\n1797590400\nPOST\n/operations/deals.create\n70e1d28f6239e1afba2e3a3b9671674417e76f46126b75b9d5fe0436d752a013\norg-1\nbox-1\nuser-1\nrule-1"
 *   webboxes-signature: v1,iE4oHrDVS9+DRwa+yfSP2nd4pQ/Mb1tt6UKSNictzos=
 */

export const CALL_SIGNATURE_HEADER = 'webboxes-signature';
export const CALL_TIMESTAMP_HEADER = 'webboxes-timestamp';
export const CALL_ID_HEADER = 'webboxes-call-id';
export const CALL_SIGNATURE_VERSION = 'v1';
export const CALL_KEY_CONTEXT = 'webboxes-broker-call-v1';
export const CALL_WINDOW_SECONDS = 300;

/** The envelope the broker sends about a call; absent values are signed as empty strings. */
export type CallEnvelope = {
  org: string;
  callerBox?: string;
  person?: string;
  rule?: string;
};

export type SignCallInput = {
  /** The 32 raw secret bytes (the decoded WEBBOXES_WEBHOOK_SECRET). */
  secret: Buffer;
  callId: string;
  /** Unix seconds. */
  timestamp: number;
  method: string;
  path: string;
  body: string;
  envelope: CallEnvelope;
};

export type CallSignatureHeaders = {
  'webboxes-signature': string;
  'webboxes-timestamp': string;
  'webboxes-call-id': string;
};

export type VerifyFailure =
  | 'missing'
  | 'bad_signature'
  | 'too_old'
  | 'too_new'
  | 'replayed'
  | 'malformed';

export type VerifyCallInput = {
  /** WEBBOXES_WEBHOOK_SECRET as it is in the box's environment: base64, decoded inside. */
  secret: string;
  /** Request headers, any letter case (for example node's req.headers or Object.fromEntries(request.headers)). */
  headers: Record<string, string | string[] | undefined>;
  method: string;
  path: string;
  body: string;
  /** Unix seconds. */
  now: number;
  /** Remembers call ids already accepted, for the replay check; forget an id once older than the window. */
  seen?: { has(id: string): boolean; add(id: string): void };
  /** WEBBOXES_ALLOW_UNSIGNED_CALLS=1 for one release: all three signature headers absent is accepted (envelope read from headers). */
  allowUnsigned?: boolean;
  /** Default 300 seconds. */
  windowSeconds?: number;
};

export type VerifyCallResult =
  | { ok: true; envelope: CallEnvelope; callId: string | undefined }
  | { ok: false; reason: VerifyFailure };

const derivedKey = (secret: Buffer) =>
  createHmac('sha256', secret).update(CALL_KEY_CONTEXT).digest();

const bodyHash = (body: string) =>
  createHash('sha256').update(body, 'utf8').digest('hex');

/** The exact string HMAC is computed over; values must already be free of newlines when signing. */
function signedString(input: {
  callId: string;
  timestamp: string;
  method: string;
  path: string;
  bodyHash: string;
  envelope: CallEnvelope;
}) {
  return [
    CALL_SIGNATURE_VERSION,
    input.callId,
    input.timestamp,
    input.method.toUpperCase(),
    input.path,
    input.bodyHash,
    input.envelope.org ?? '',
    input.envelope.callerBox ?? '',
    input.envelope.person ?? '',
    input.envelope.rule ?? '',
  ].join('\n');
}

/** Signs one broker call; throws if a signed value holds a newline or is missing. */
export function signCall(input: SignCallInput): CallSignatureHeaders {
  const timestamp = String(input.timestamp);
  const values = [
    input.callId,
    timestamp,
    input.method,
    input.path,
    input.envelope.org,
    input.envelope.callerBox,
    input.envelope.person,
    input.envelope.rule,
  ];

  if (!input.callId) throw new Error('A call id is required.');
  if (!Number.isSafeInteger(input.timestamp) || input.timestamp < 0)
    throw new Error('The timestamp is unix seconds.');
  if (!values.every((value) => !value?.includes('\n')))
    throw new Error('A signed value may not contain a newline.');

  const signature = createHmac('sha256', derivedKey(input.secret))
    .update(
      signedString({
        callId: input.callId,
        timestamp,
        method: input.method,
        path: input.path,
        bodyHash: bodyHash(input.body),
        envelope: input.envelope,
      }),
      'utf8',
    )
    .digest('base64');

  return {
    [CALL_SIGNATURE_HEADER]: `${CALL_SIGNATURE_VERSION},${signature}`,
    [CALL_TIMESTAMP_HEADER]: timestamp,
    [CALL_ID_HEADER]: input.callId,
  };
}

/** Lower-cased header names; duplicate names (an array) are joined with a comma, which never verifies as a signature or a timestamp. */
function lowerHeaders(
  headers: Record<string, string | string[] | undefined>,
): Record<string, string | undefined> {
  const out: Record<string, string | undefined> = {};

  for (const [name, value] of Object.entries(headers)) {
    const lowered = name.toLowerCase();

    if (typeof value === 'string') out[lowered] = value;
    else if (Array.isArray(value)) out[lowered] = value.join(', ');
  }

  return out;
}

const envelopeOf = (
  org: string,
  callerBox: string,
  person: string,
  rule: string,
): CallEnvelope => ({
  org,
  ...(callerBox ? { callerBox } : {}),
  ...(person ? { person } : {}),
  ...(rule ? { rule } : {}),
});

/** Verifies one call. The reason is for the box's own log only: answer any refusal with one generic 401. */
export function verifyCall(input: VerifyCallInput): VerifyCallResult {
  const headers = lowerHeaders(input.headers);
  const signatureHeader = headers[CALL_SIGNATURE_HEADER];
  const timestampHeader = headers[CALL_TIMESTAMP_HEADER];
  const callIdHeader = headers[CALL_ID_HEADER];
  const org = headers['webboxes-org'] ?? '';
  const callerBox = headers['webboxes-caller-box'] ?? '';
  const person = headers['webboxes-person'] ?? '';
  const rule = headers['webboxes-rule'] ?? '';
  const callId = callIdHeader ?? '';
  const timestamp = timestampHeader ?? '';
  const windowSeconds = input.windowSeconds ?? CALL_WINDOW_SECONDS;
  const allAbsent =
    signatureHeader === undefined &&
    timestampHeader === undefined &&
    callIdHeader === undefined;

  // Both checks are computed before deciding, whatever the outcome.
  const secretBytes =
    typeof input.secret === 'string' && input.secret.length > 0
      ? Buffer.from(input.secret, 'base64')
      : Buffer.alloc(0);
  const expected = createHmac('sha256', derivedKey(secretBytes))
    .update(
      signedString({
        callId,
        timestamp,
        method: input.method,
        path: input.path,
        bodyHash: bodyHash(input.body),
        envelope: { org, callerBox, person, rule },
      }),
      'utf8',
    )
    .digest('base64');
  const presented = Buffer.from(signatureHeader ?? '', 'utf8');
  const wanted = Buffer.from(`${CALL_SIGNATURE_VERSION},${expected}`, 'utf8');
  const hmacMatches =
    secretBytes.length > 0 &&
    signatureHeader !== undefined &&
    presented.length === wanted.length &&
    timingSafeEqual(presented, wanted);
  const numericTimestamp =
    /^\d+$/.test(timestamp) && Number.isSafeInteger(Number(timestamp));
  const seconds = numericTimestamp ? Number(timestamp) : 0;
  const delta = input.now - seconds;
  const tooOld = numericTimestamp && delta > windowSeconds;
  const tooNew = numericTimestamp && -delta > windowSeconds;
  const replayed = callId !== '' && input.seen?.has(callId) === true;

  const malformed =
    [
      callId,
      timestamp,
      input.method,
      input.path,
      org,
      callerBox,
      person,
      rule,
    ].some((value) => value.includes('\n')) ||
    (callIdHeader !== undefined && callId === '') ||
    (timestampHeader !== undefined && !numericTimestamp);

  if (malformed) return { ok: false, reason: 'malformed' };

  if (allAbsent) {
    if (!input.allowUnsigned) return { ok: false, reason: 'missing' };

    return {
      ok: true,
      envelope: envelopeOf(org, callerBox, person, rule),
      callId: undefined,
    };
  }

  if (
    signatureHeader === undefined ||
    timestampHeader === undefined ||
    callIdHeader === undefined
  )
    return { ok: false, reason: 'missing' };

  if (!hmacMatches) return { ok: false, reason: 'bad_signature' };
  if (tooOld) return { ok: false, reason: 'too_old' };
  if (tooNew) return { ok: false, reason: 'too_new' };
  if (replayed) return { ok: false, reason: 'replayed' };

  input.seen?.add(callId);

  return {
    ok: true,
    envelope: envelopeOf(org, callerBox, person, rule),
    callId,
  };
}
