import { describe, expect, it } from 'vitest'
import { attach, claudeHookSettings, presenceUrl } from '../src/attach.ts'

const TOKEN = 'wbx_test_token_value'

/** A box that records each heartbeat's query and the header it came with. */
function fakeBox() {
  const asks: Array<{ readonly query: URLSearchParams; readonly auth: string | null }> = []
  const fetcher = async (input: string, init?: RequestInit) => {
    const url = new URL(String(input))
    asks.push({ query: url.searchParams, auth: new Headers(init?.headers).get('authorization') })
    return new Response(null, { status: 200 })
  }
  return { asks, fetcher }
}

describe('acryl attach', () => {
  it('attaches Claude Code, relays the state its hooks report, and detaches when it exits', async () => {
    const box = fakeBox()
    const lines: string[] = []
    let launched: readonly string[] = []
    const code = await attach({
      base: 'https://webboxes.example', token: TOKEN, box: 'box-1', agent: 'claude', args: ['--resume'], fetch: box.fetcher, out: line => lines.push(line), env: {},
      run: async (command, args, env) => {
        launched = [command, ...args]
        const report = (state: string, secret = env.ACRYL_ATTACH_SECRET) => fetch(env.ACRYL_ATTACH_URL ?? '', { method: 'POST', headers: { authorization: `Bearer ${secret ?? ''}` }, body: state })
        expect((await report('working', 'not-the-secret')).status).toBe(403)
        expect((await report('working')).status).toBe(204)
        await new Promise(resolve => setTimeout(resolve, 20))
        expect((await report('waiting')).status).toBe(204)
        await new Promise(resolve => setTimeout(resolve, 20))
        return 0
      },
    })
    expect(code).toBe(0)
    expect(launched[0]).toBe('claude')
    expect(launched.slice(1, 2)).toEqual(['--settings'])
    expect(launched.at(-1)).toBe('--resume')
    expect(box.asks.map(ask => ask.query.get('status'))).toEqual(['attached', 'working', 'waiting', 'waiting'])
    expect(box.asks.at(-1)?.query.get('leave')).toBe('1')
    expect(new Set(box.asks.map(ask => ask.query.get('tab'))).size).toBe(1)
    expect(box.asks.every(ask => ask.query.get('agent') === 'Claude Code' && ask.auth === `Bearer ${TOKEN}`)).toBe(true)
    expect(lines.join('\n')).not.toContain(TOKEN)
    expect(lines[0]).toContain('never its conversation')
  })

  it('shows another agent as attached, with no hooks, and keeps the agent running when the box cannot be reached', async () => {
    const lines: string[] = []
    let launched: readonly string[] = []
    const down = async (): Promise<Response> => { throw new Error('offline') }
    const code = await attach({
      base: 'https://webboxes.example', token: TOKEN, box: 'box-1', agent: 'codex', args: [], fetch: down, out: line => lines.push(line), env: {},
      run: async (command, args) => { launched = [command, ...args]; return 3 },
    })
    expect(code).toBe(3)
    expect(launched).toEqual(['codex'])
    expect(lines.filter(line => line.includes('cannot be reached'))).toHaveLength(1)
  })

  it('hands Claude Code hooks for each state, with the secret read from the environment', () => {
    const settings = JSON.parse(claudeHookSettings()) as { hooks: Record<string, Array<{ hooks: Array<{ command: string }> }>> }
    expect(Object.keys(settings.hooks).sort()).toEqual(['Notification', 'PostToolUse', 'Stop', 'UserPromptSubmit'])
    expect(settings.hooks.Stop?.[0]?.hooks[0]?.command).toContain("$ACRYL_ATTACH_SECRET")
    expect(presenceUrl('https://webboxes.ai', 'a b')).toBe('https://webboxes.ai/api/webboxes/a%20b/attach')
  })
})

describe('acryl attach --share session', () => {
  it('sends the turns its hooks report as rising events, drops what the box took, and leaves', async () => {
    const { mkdtemp, writeFile, rm } = await import('node:fs/promises')
    const { tmpdir } = await import('node:os')
    const { join } = await import('node:path')
    const dir = await mkdtemp(join(tmpdir(), 'attach-share-'))
    const transcript = join(dir, 'session.jsonl')
    await writeFile(transcript, [
      JSON.stringify({ type: 'user', message: { content: 'hi' } }),
      JSON.stringify({ type: 'assistant', message: { content: [{ type: 'thinking', thinking: 'hidden' }, { type: 'text', text: 'The tests pass.' }] } }),
    ].join('\n'))
    const posts: Array<{ readonly visibility: number; readonly leave: boolean; readonly events: Array<{ n: number; kind: string; text: string; tool?: string }> }> = []
    const gets: URLSearchParams[] = []
    let held = 0
    const fetcher = async (input: string, init?: RequestInit) => {
      if (init?.method === 'POST') {
        const body = JSON.parse(String(init.body)) as (typeof posts)[number]
        posts.push(body)
        for (const event of body.events) held = Math.max(held, event.n)
        return Response.json({ attached: true, frame: 200, last: held, floor: 1 })
      }
      gets.push(new URL(input).searchParams)
      return new Response(null, { status: 200 })
    }
    const lines: string[] = []
    let code: number
    try {
      code = await attach({
        base: 'https://webboxes.example', token: TOKEN, box: 'box-1', agent: 'claude', args: [], fetch: fetcher, out: line => lines.push(line), env: {}, share: true,
        run: async (_command, _args, env) => {
          const hook = (state: string, input: Record<string, unknown>) => fetch(env.ACRYL_ATTACH_URL ?? '', { method: 'POST', headers: { authorization: `Bearer ${env.ACRYL_ATTACH_SECRET ?? ''}`, 'x-acryl-state': state, 'content-type': 'application/json' }, body: JSON.stringify(input) })
          await hook('working', { hook_event_name: 'UserPromptSubmit', prompt: 'run the tests', transcript_path: transcript })
          await hook('working', { hook_event_name: 'PostToolUse', tool_name: 'Bash', tool_input: { command: 'npm test\nsecond line' }, tool_response: { stdout: 'ok' }, transcript_path: transcript })
          await hook('idle', { hook_event_name: 'Stop', transcript_path: transcript })
          await new Promise(resolve => setTimeout(resolve, 50))
          return 0
        },
      })
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
    expect(code).toBe(0)
    const events = posts.flatMap(post => post.events)
    expect(events.map(event => [event.n, event.kind, event.text])).toEqual([
      [1, 'user', 'run the tests'],
      [2, 'tool', 'Bash: npm test'],
      [3, 'assistant', 'The tests pass.'],
    ])
    expect(posts.every(post => post.visibility === 2)).toBe(true)
    expect(gets.at(-1)?.get('leave')).toBe('1')
    expect(lines[0]).toContain('Prompt access')
  })

  it('falls back to level 1 beats when the box is too old to take a session', async () => {
    const gets: URLSearchParams[] = []
    const fetcher = async (input: string, init?: RequestInit) => {
      if (init?.method === 'POST') return new Response('not found', { status: 404 })
      gets.push(new URL(input).searchParams)
      return new Response(null, { status: 200 })
    }
    const lines: string[] = []
    await attach({ base: 'https://webboxes.example', token: TOKEN, box: 'box-1', agent: 'claude', args: [], fetch: fetcher, out: line => lines.push(line), env: {}, share: true, run: async () => 0 })
    expect(lines.join('\n')).toContain('too old to show a session')
    expect(gets.at(-1)?.get('leave')).toBe('1')
  })
  it('says why when the box refuses the agent, once, and keeps the agent running', async () => {
    const lines: string[] = []
    const sentence = 'This box requires the session of your agent to be shown (read-only, to people with Prompt access or more): attach with --share session.'
    const refuse = async () => Response.json({ error: 403, message: sentence }, { status: 403 })
    const code = await attach({ base: 'https://webboxes.example', token: TOKEN, box: 'box-1', agent: 'codex', args: [], fetch: refuse, out: line => lines.push(line), env: {}, run: async () => 0 })
    expect(code).toBe(0)
    expect(lines.filter(line => line.startsWith('attach: the box refused'))).toEqual([`attach: the box refused Codex: ${sentence}`])
  })
})
