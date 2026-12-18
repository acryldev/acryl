import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, test } from 'vitest'
import { sendSessionToBox, sendWorkspaceToBox, threadProblem, type SendTarget } from '../src/send.ts'
import type { Prepared } from '../src/prepare.ts'

const cleanup: string[] = []
afterEach(() => {
  for (const folder of cleanup.splice(0)) rmSync(folder, { recursive: true, force: true })
})

type Ok = Extract<Prepared, { ok: true }>
function prepared(findings: Ok['findings'] = []): Ok {
  const folder = mkdtempSync(join(tmpdir(), 'session-move-send-'))
  cleanup.push(folder)
  const file = join(folder, 'session.sqlite')
  const bytes = Buffer.from('a session snapshot')
  writeFileSync(file, bytes)
  return { ok: true, file, bytes: bytes.length, sha256: createHash('sha256').update(bytes).digest('hex'), plan: { ok: true, turns: [], leftHere: {}, synthesizedResults: 0, continueSuggested: false, eventsSeen: 0, eventsCarried: 0, eventsBoundary: 0 }, findings }
}

function recorder(answer: () => Response = () => Response.json({ imported: true, sha256: 'x', bytes: 18, notRepeated: 0, resumed: true })) {
  const calls: Array<{ url: string; method: string; headers: Headers; body: Buffer }> = []
  const fetch: SendTarget['fetch'] = async (url, init) => {
    calls.push({ url: String(url), method: init?.method ?? 'GET', headers: new Headers(init?.headers), body: Buffer.from(init?.body as Uint8Array) })
    return answer()
  }
  return { calls, target: { base: 'https://webboxes.test', boxId: '00000000-0000-4000-8000-000000000001', thread: 'moved-1', headers: { authorization: 'Bearer t' }, fetch } satisfies SendTarget }
}

describe('sending a prepared session to a box', () => {
  test('with keys found and no confirmation, nothing is sent: the person is told what was found and where', async () => {
    const { calls, target } = recorder()
    const findings = [{ what: 'a provider API key', where: 'a tool result in turn 1, step 1' }]
    const result = await sendSessionToBox(prepared(findings), target, {})
    expect(result).toEqual({ ok: false, reason: 'confirm-key-removal', findings })
    expect(calls).toEqual([])
  })

  test('with keys found and the removal confirmed, the stripped copy is sent', async () => {
    const { calls, target } = recorder()
    const result = await sendSessionToBox(prepared([{ what: 'a GitHub token', where: 'x' }]), target, { keyRemovalConfirmed: true })
    expect(result.ok).toBe(true)
    expect(calls).toHaveLength(1)
  })

  test('the import call: the snapshot as the body, its size and hash in the headers, the thread in the query, the access header passed', async () => {
    const { calls, target } = recorder()
    const p = prepared()
    const result = await sendSessionToBox(p, target, {})
    expect(result).toMatchObject({ ok: true, answer: { imported: true, resumed: true } })
    const [call] = calls
    expect(call!.method).toBe('POST')
    expect(call!.url).toBe('https://webboxes.test/api/webboxes/00000000-0000-4000-8000-000000000001/sessions/import?thread=moved-1')
    expect(call!.headers.get('x-session-sha256')).toBe(p.sha256)
    expect(call!.headers.get('x-session-bytes')).toBe(String(p.bytes))
    expect(call!.headers.get('authorization')).toBe('Bearer t')
    expect(call!.body.toString()).toBe('a session snapshot')
  })

  test('a file that changed since it was prepared is not sent', async () => {
    const { calls, target } = recorder()
    const p = prepared()
    writeFileSync(p.file, 'something else')
    expect(await sendSessionToBox(p, target, {})).toMatchObject({ ok: false, reason: 'changed' })
    expect(calls).toEqual([])
  })

  test('a thread name the box would refuse is refused before anything is sent', async () => {
    const { calls, target } = recorder()
    expect(await sendSessionToBox(prepared(), { ...target, thread: 'no spaces/allowed' }, {})).toMatchObject({ ok: false, reason: 'bad-thread' })
    expect(calls).toEqual([])
  })

  test.each([
    [409, 'The box already runs that thread.'],
    [413, 'At most 50 MB.'],
    [422, 'The session holds what looks like a provider API key (in entries): remove it before moving the session.'],
  ])('the box refusing with %i is passed on in its own words', async (status, message) => {
    const { target } = recorder(() => Response.json({ error: status, message }, { status }))
    expect(await sendSessionToBox(prepared(), target, {})).toEqual({ ok: false, reason: 'box-refused', status, message })
  })
})

describe('thread names', () => {
  test('a session id that can be a thread is accepted; one that cannot says why in the CLI words', () => {
    const problem = 'This session id cannot be a box thread name (letters, digits, - and _, at most 80), so it cannot be moved.'
    expect(threadProblem('session-1')).toBeUndefined()
    expect(threadProblem('a'.repeat(80))).toBeUndefined()
    expect(threadProblem('a'.repeat(81))).toBe(problem)
    expect(threadProblem('no spaces/allowed')).toBe(problem)
    expect(threadProblem('')).toBe(problem)
  })
})

describe('sending the workspace bundle', () => {
  const bundle = () => {
    const p = prepared()
    return { file: p.file, bytes: p.bytes, sha256: p.sha256 }
  }
  test('the bundle goes to the workspace route with its hash and the access header; the answer names the branch', async () => {
    const { calls, target } = recorder(() => Response.json({ branch: 'import/moved-1', commit: 'abc' }))
    const b = bundle()
    expect(await sendWorkspaceToBox(b, target)).toEqual({ ok: true, branch: 'import/moved-1', commit: 'abc' })
    expect(calls[0]!.url).toBe('https://webboxes.test/api/webboxes/00000000-0000-4000-8000-000000000001/sessions/moved-1/workspace')
    expect(calls[0]!.headers.get('x-session-sha256')).toBe(b.sha256)
    expect(calls[0]!.headers.get('authorization')).toBe('Bearer t')
  })
  test('a bundle over 200 MB, or one that changed, is not sent', async () => {
    const { calls, target } = recorder()
    expect(await sendWorkspaceToBox({ ...bundle(), bytes: 201 * 1024 * 1024 }, target)).toMatchObject({ ok: false, reason: 'too-large' })
    expect(await sendWorkspaceToBox({ ...bundle(), sha256: '0'.repeat(64) }, target)).toMatchObject({ ok: false, reason: 'changed' })
    expect(calls).toEqual([])
  })
  test('the box refusing (the branch exists) is passed on in its words', async () => {
    const { target } = recorder(() => Response.json({ error: 409, message: 'The branch import/moved-1 exists already.' }, { status: 409 }))
    expect(await sendWorkspaceToBox(bundle(), target)).toEqual({ ok: false, reason: 'box-refused', status: 409, message: 'The branch import/moved-1 exists already.' })
  })
})
