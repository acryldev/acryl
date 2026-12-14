import { describe, expect, it } from 'vitest'
import { FRAME_PRESENCE_SESSION_PATH, type PresentPerson, type SessionEvent } from '../src/contract.ts'
import { Presence } from '../src/presence.ts'
import { eventLabel, SessionReader, type SessionPanelState } from '../src/client/session-view.ts'
import { mayView } from '../src/client/SessionPanel.tsx'

const ALEX = '11111111-1111-4111-8111-111111111111'
const DANA = '22222222-2222-4222-8222-222222222222'
const TAB = 'attach-alex-0001'
const ev = (n: number, kind: SessionEvent['kind'] = 'assistant'): SessionEvent => ({ n, at: n, kind, text: `turn ${n}` })

describe('the bar learns which agents share their session', () => {
  it('marks a sharing agent row with its tab, and wakes viewers when sharing starts and stops', () => {
    const presence = new Presence()
    presence.seen({ tab: 'page-alex-0001', id: ALEX, name: 'Alex', level: 4 })
    presence.seen({ tab: TAB, id: ALEX, name: 'Alex', level: 4, agent: 'Claude Code', status: 'working' })
    expect(presence.view().people.map(row => [row.agent, row.tab, row.shared])).toEqual([[null, null, false], ['Claude Code', TAB, false]])
    const before = presence.view().seq
    const share = (visibility: 1 | 2, events: SessionEvent[]) => presence.share({ tab: TAB, owner: ALEX, name: 'Alex', agent: 'Claude Code', status: 'working', visibility, events })
    share(2, [ev(1)])
    expect(presence.view().seq).toBe(before + 1)
    expect(presence.view().people[1]).toMatchObject({ tab: TAB, shared: true })
    share(2, [ev(2)])
    expect(presence.view().seq).toBe(before + 1) // more events: the list is the same
    share(1, [])
    expect(presence.view().seq).toBe(before + 2)
    expect(presence.view().people[1]?.shared).toBe(false)
  })

  it('offers View to the agent\'s person and to Prompt or more, never to Watch or for a session not shared', () => {
    const row: PresentPerson = { id: ALEX, name: 'Alex', level: 4, since: 1, agent: 'Claude Code', status: 'idle', tab: TAB, shared: true }
    const person = (id: string, level: number): PresentPerson => ({ id, name: null, level, since: 1, agent: null, status: null, tab: null, shared: false })
    expect(mayView(row, person(DANA, 2))).toBe(true)
    expect(mayView(row, person(DANA, 1))).toBe(false)
    expect(mayView(row, person(ALEX, 1))).toBe(true)
    expect(mayView({ ...row, shared: false }, person(DANA, 4))).toBe(false)
    expect(mayView(row, null)).toBe(false)
  })
})

describe('the session panel reads', () => {
  const answer = (status: number, body: unknown = {}) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })
  async function readWith(answers: Response[]): Promise<{ states: SessionPanelState[]; urls: string[] }> {
    const urls: string[] = []
    const states: SessionPanelState[] = []
    const controller = new AbortController()
    const reader = new SessionReader(ALEX, TAB, async (url) => {
      urls.push(url)
      const next = answers.shift()
      if (next === undefined) {
        controller.abort()
        throw new Error('aborted')
      }
      return next
    }, async () => {})
    reader.subscribe(() => { states.push(reader.getSnapshot()) })
    await reader.run(controller.signal)
    return { states, urls }
  }
  const view = (last: number, events: SessionEvent[]) => ({ agent: 'Claude Code', status: 'working', owner: ALEX, name: 'Alex', visibility: 2, last, events })

  it('reads from the start, then only what is new, and the rest of a page at once', async () => {
    const { states, urls } = await readWith([answer(200, view(3, [ev(1, 'user'), ev(2, 'tool')])), answer(200, view(3, [ev(3)])), answer(200, view(3, []))])
    expect(urls[0]).toBe(`${FRAME_PRESENCE_SESSION_PATH}?owner=${ALEX}&tab=${TAB}&after=0`)
    expect(urls[1]).toContain('&after=2')
    expect(urls[2]).toContain('&after=3')
    expect(states.at(-1)).toMatchObject({ kind: 'open', events: [{ n: 1 }, { n: 2 }, { n: 3 }] })
  })

  it('reads again from the start when the agent started over', async () => {
    const { states, urls } = await readWith([answer(200, view(5, [ev(4), ev(5)])), answer(200, view(1, [])), answer(200, view(1, [ev(1)]))])
    expect(urls[2]).toContain('&after=0')
    expect(states.at(-1)).toMatchObject({ kind: 'open', events: [{ n: 1 }] })
  })

  it('stops on 403 and 404 with what they mean, and says when the box answers wrong', async () => {
    expect((await readWith([answer(403)])).states).toEqual([{ kind: 'refused' }])
    expect((await readWith([answer(404)])).states).toEqual([{ kind: 'gone' }])
    expect((await readWith([answer(500)])).states[0]).toEqual({ kind: 'failed', message: 'The box answered 500.' })
  })

  it('labels each event as the reader sees it', () => {
    expect([ev(1, 'user'), ev(2, 'tool'), { ...ev(3, 'result'), tool: 'Bash' }, ev(4)].map(eventLabel)).toEqual(['Asked', 'Ran', 'Output · Bash', 'Agent'])
  })
})

describe('the left panel foot', () => {
  it('says local for a loopback address and names the host otherwise', async () => {
    const { whereRunning } = await import('../src/client/where-running.ts')
    const at = (hostname: string, port = '', protocol = 'http:') => whereRunning({ hostname, host: port === '' ? hostname : `${hostname}:${port}`, port, protocol })
    expect(at('127.0.0.1', '3080')).toBe('Running locally · port 3080')
    expect(at('localhost', '', 'https:')).toBe('Running locally · port 443')
    expect(at('[::1]', '43120')).toBe('Running locally · port 43120')
    expect(at('session-proof-2.webboxes.ai', '', 'https:')).toBe('Running at session-proof-2.webboxes.ai')
  })
})
