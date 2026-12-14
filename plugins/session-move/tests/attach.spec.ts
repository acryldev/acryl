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
