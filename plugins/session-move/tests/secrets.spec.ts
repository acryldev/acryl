import { createHash } from 'node:crypto'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, test } from 'vitest'
import { parseDshLog } from '../src/dsh-log.ts'
import { writeDurableSession } from '../src/durable-session.ts'
import { planMove, type MovePlan } from '../src/plan.ts'
import { KEY_REMOVAL_PROMPT, keyRemovalText, stripKeys } from '../src/secrets.ts'
// @ts-expect-error a plain .mjs copy of the box's own check, without types
import { checkSession, schemaOf, snapshot } from './box-session-move.mjs'

type Ok = Extract<MovePlan, { ok: true }>
const cleanup: string[] = []
afterEach(() => {
  for (const folder of cleanup.splice(0)) rmSync(folder, { recursive: true, force: true })
})

const SECRETS: Array<[string, string]> = [
  ['a provider API key', `sk-${'a1B2c3D4e5'.repeat(3)}`],
  ['a WebBoxes box token', `wbm_${'Zz09-_'.repeat(8)}`],
  ['a private key', '-----BEGIN RSA PRIVATE KEY-----'],
  ['an AWS access key', 'AKIAABCDEFGHIJKLMNOP'],
  ['a GitHub token', `ghp_${'a'.repeat(36)}`],
  ['a Slack token', 'xoxb-1234567890-abcdef'],
]

const plan = (over: Partial<{ input: string; arg: string; result: string; text: string }> = {}): Ok => {
  const lines = [
    { type: 'session', version: 4, id: 's', createdAt: 1, cwd: '/w', isSeeded: false, delegationDepth: 0 },
    { type: 'turn/start', data: { turn: 1 } }, { type: 'step/start', data: { turn: 1, step: 1 } },
    { type: 'user/message', data: { content: [{ type: 'text', text: over.input ?? 'hi' }], source: { kind: 'user' }, role: 'user', id: 'm' }, surfaceOp: 'append' },
    { type: 'assistant/message', data: { turn: 1, step: 1, message: { role: 'assistant', content: [{ type: 'tool-call', id: 'c1', name: 'bash', arguments: JSON.stringify({ command: over.arg ?? 'ls' }) }], id: 'a' } }, surfaceOp: 'append' },
    { type: 'tool/call', data: { turn: 1, step: 1, callId: 'c1', name: 'bash', arguments: '{}' } },
    { type: 'tool/result', data: { turn: 1, step: 1, message: { role: 'tool', toolCallId: 'c1', content: [{ type: 'text', text: over.result ?? 'ok' }], isError: false, source: { kind: 'tool', callId: 'c1' }, id: 'r' } }, surfaceOp: 'append' },
    { type: 'step/end', data: { turn: 1, step: 1 } },
    { type: 'step/start', data: { turn: 1, step: 2 } },
    { type: 'assistant/message', data: { turn: 1, step: 2, message: { role: 'assistant', content: [{ type: 'text', text: over.text ?? 'done' }], id: 'b' } }, surfaceOp: 'append' },
    { type: 'step/end', data: { turn: 1, step: 2 } },
    { type: 'turn/end', data: { turn: 1, reason: { kind: 'completed' } } },
  ]
  const result = planMove(parseDshLog(lines.map((line) => JSON.stringify(line)).join('\n')))
  if (!result.ok) throw new Error(JSON.stringify(result.refusals))
  return result
}

describe('keys never travel: found, named and removed from the copy that is sent', () => {
  test('a plan with nothing key-shaped comes back as it is, with nothing reported', () => {
    const original = plan()
    const stripped = stripKeys(original)
    expect(stripped.findings).toEqual([])
    expect(stripped.plan.turns).toEqual(original.turns)
  })

  test.each(SECRETS)('%s: found in each place a session holds text, named with where, and replaced', (what, secret) => {
    const original = plan({ input: `my ${secret} here`, arg: `curl -H "x: ${secret}"`, result: `env: ${secret}`, text: `I saw ${secret}` })
    const stripped = stripKeys(original)
    expect(stripped.findings.map((finding) => finding.where)).toEqual([
      'the message from the person in turn 1',
      'the arguments of a tool call in turn 1, step 1',
      'a tool result in turn 1, step 1',
      'a model message in turn 1, step 2',
    ])
    for (const finding of stripped.findings) expect(finding.what).toBe(what)
    expect(JSON.stringify(stripped.plan)).not.toContain(secret)
    expect(JSON.stringify(stripped.plan)).toContain(`[removed: ${what}]`)
    // The plan that was given is not changed: the local session keeps what it had.
    expect(JSON.stringify(original)).toContain(secret)
  })

  test('a private key is removed whole, not only its first line', () => {
    const pem = '-----BEGIN OPENSSH PRIVATE KEY-----\nb3BlbnNzaC1rZXktdjEAAAAABG5vbmU\nQQQQ\n-----END OPENSSH PRIVATE KEY-----'
    const stripped = stripKeys(plan({ result: `cat id\n${pem}\nafter`, arg: JSON.stringify(pem).slice(1, -1) }))
    expect(JSON.stringify(stripped.plan)).not.toContain('b3BlbnNzaC1rZXktdjEAAAAABG5vbmU')
    expect(JSON.stringify(stripped.plan)).not.toContain('QQQQ')
    expect(stripped.plan.turns[0]!.steps[0]!.results[0]!.text).toBe('cat id\n[removed: a private key]\nafter')
  })

  test('the key question names each finding by what and where in the exact CLI wording', () => {
    expect(keyRemovalText([{ what: 'a provider API key', where: 'the message from the person in turn 1' }])).toBe(
      'Found 1 thing that looks like keys. They are removed from the copy that is sent (your local session keeps them):\n' +
        '  - a provider API key in the message from the person in turn 1',
    )
    expect(keyRemovalText([
      { what: 'a provider API key', where: 'a tool result in turn 1, step 1' },
      { what: 'a GitHub token', where: 'a model message in turn 2, step 1' },
    ])).toBe(
      'Found 2 things that look like keys. They are removed from the copy that is sent (your local session keeps them):\n' +
        '  - a provider API key in a tool result in turn 1, step 1\n' +
        '  - a GitHub token in a model message in turn 2, step 1',
    )
    expect(keyRemovalText([])).toBe('Found 0 things that look like keys. They are removed from the copy that is sent (your local session keeps them):')
    expect(KEY_REMOVAL_PROMPT).toBe('Send the copy without them? [y/N] ')
  })

  test('the stripped copy passes the box\'s own check; the unstripped one does not', async () => {
    const MODEL = { provider: 'deepseek', modelId: 'deepseek-flash' }
    const folder = mkdtempSync(join(tmpdir(), 'session-move-keys-'))
    cleanup.push(folder)
    const dirty = plan({ result: `token ${SECRETS[0]![1]}` })
    const checkOf = async (p: Ok, name: string): Promise<void> => {
      await writeDurableSession(p, { file: join(folder, `${name}.sqlite`), model: MODEL })
      snapshot(join(folder, `${name}.sqlite`), join(folder, `${name}.sent`))
      const bytes = readFileSync(join(folder, `${name}.sent`))
      const sha256 = createHash('sha256').update(bytes).digest('hex')
      await writeDurableSession(plan(), { file: join(folder, `${name}.ref.sqlite`), model: MODEL })
      checkSession(join(folder, `${name}.sent`), bytes, { bytes: bytes.length, sha256 }, schemaOf(join(folder, `${name}.ref.sqlite`)))
    }
    await expect(checkOf(dirty, 'dirty')).rejects.toThrow(/provider API key/)
    await expect(checkOf(stripKeys(dirty).plan, 'clean')).resolves.toBeUndefined()
  })
})
