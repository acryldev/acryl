import { describe, expect, it } from 'vitest'
import { runAs } from '@acryldev/node-server/person'
import { FRAME_PRESENCE_PATH, FRAME_PRESENCE_SESSION_PATH, parsePresenceView, type SessionEvent } from '../src/contract.ts'
import { AWAY_MS, Presence } from '../src/presence.ts'
import { parseSessionEvents, SESSION_HOLD_EVENTS, SessionShare } from '../src/session-share.ts'
import { frameRoutes } from '../src/index.ts'

const ALEX = '11111111-1111-4111-8111-111111111111'
const DANA = '22222222-2222-4222-8222-222222222222'
const TAB = 'attach-alex-0001'
const ev = (n: number, text = `turn ${n}`): SessionEvent => ({ n, at: 1000 + n, kind: 'assistant', text })

describe('a shared session in memory', () => {
  it('appends only rising events, keeps the newest, and drops them at visibility 1', () => {
    const share = new SessionShare()
    const beat = (visibility: 1 | 2, events: SessionEvent[]) => share.beat({ tab: TAB, owner: ALEX, name: 'Alex', agent: 'Claude Code', status: 'working', visibility, events })
    expect(beat(2, [ev(1), ev(2)])).toBe(2)
    expect(beat(2, [ev(2), ev(3)])).toBe(3)
    expect(share.read({ tab: TAB, owner: ALEX, after: 1, viewer: ALEX, level: 0 })).toMatchObject({ last: 3, events: [{ n: 2 }, { n: 3 }] })
    beat(2, Array.from({ length: SESSION_HOLD_EVENTS + 10 }, (_, i) => ev(i + 4)))
    const all = share.read({ tab: TAB, owner: ALEX, after: 0, viewer: ALEX, level: 4 })
    expect(all !== 'refused' && all?.events[0]?.n).toBe(14) // 213 sent, the newest 200 kept
    expect(beat(1, [])).toBe(0)
    expect(share.read({ tab: TAB, owner: ALEX, after: 0, viewer: ALEX, level: 4 })).toBeUndefined()
  })

  it('shows it to its person and Prompt or more, refuses Watch, and gives one page at a time', () => {
    const share = new SessionShare()
    share.beat({ tab: TAB, owner: ALEX, name: 'Alex', agent: 'Claude Code', status: 'idle', visibility: 2, events: Array.from({ length: 150 }, (_, i) => ev(i + 1)) })
    expect(share.read({ tab: TAB, owner: ALEX, after: 0, viewer: DANA, level: 1 })).toBe('refused')
    const page = share.read({ tab: TAB, owner: ALEX, after: 0, viewer: DANA, level: 2 })
    expect(page !== 'refused' && page?.events.length).toBe(100)
    expect(share.read({ tab: TAB, owner: DANA, after: 0, viewer: DANA, level: 4 })).toBeUndefined()
  })

  it('refuses a malformed call whole', () => {
    expect(parseSessionEvents({ events: [ev(1)] }, 50)).toEqual([ev(1)])
    expect(parseSessionEvents({}, 50)).toEqual([])
    expect(typeof parseSessionEvents({ events: [{ ...ev(1), kind: 'thinking' }] }, 50)).toBe('string')
    expect(typeof parseSessionEvents({ events: [ev(0)] }, 50)).toBe('string')
    expect(typeof parseSessionEvents({ events: [ev(1, 'x'.repeat(4001))] }, 50)).toBe('string')
    expect(typeof parseSessionEvents({ events: Array.from({ length: 51 }, (_, i) => ev(i + 1)) }, 50)).toBe('string')
  })

  it('goes with the presence row when the agent stops beating', () => {
    let now = 1000
    const presence = new Presence(() => now)
    presence.seen({ tab: TAB, id: ALEX, name: 'Alex', level: 4, agent: 'Claude Code', status: 'working' })
    presence.sessions.beat({ tab: TAB, owner: ALEX, name: 'Alex', agent: 'Claude Code', status: 'working', visibility: 2, events: [ev(1)] })
    now += AWAY_MS + 1
    presence.sweep()
    expect(presence.sessions.read({ tab: TAB, owner: ALEX, after: 0, viewer: ALEX, level: 4 })).toBeUndefined()
  })
})

describe('the session routes', () => {
  const connection = { connection: { remoteAddress: '127.0.0.1', localPort: 43120 } }
  const headers = { host: '127.0.0.1:43120', origin: 'http://127.0.0.1:43120', 'sec-fetch-site': 'same-origin' }
  const state = () => Promise.reject(new Error('not asked'))
  const alex = { id: ALEX, name: 'Alex', level: 3 }

  it('takes the beat with its events, shows the agent as here, and reads back by level', async () => {
    const app = frameRoutes({ state, presence: new Presence() })
    const post = (query: string, body: unknown, person = alex) => runAs(person, () => app.fetch(new Request(`http://127.0.0.1:43120${FRAME_PRESENCE_SESSION_PATH}${query}`, { method: 'POST', headers: { ...headers, 'content-type': 'application/json' }, body: JSON.stringify(body) }), connection))
    const get = (query: string, person: { id: string; name: string; level: number }) => runAs(person, () => app.fetch(new Request(`http://127.0.0.1:43120${FRAME_PRESENCE_SESSION_PATH}${query}`, { headers }), connection))
    const beat = await post(`?tab=${TAB}&agent=Claude%20Code&status=working&visibility=2`, { events: [ev(1), ev(2)] })
    expect(beat.status).toBe(200)
    expect(await beat.json()).toEqual({ last: 2 })
    const people = parsePresenceView(await (await runAs(alex, () => app.fetch(new Request(`http://127.0.0.1:43120${FRAME_PRESENCE_PATH}`, { method: 'POST', headers }), connection))).json()).people
    expect(people).toMatchObject([{ id: ALEX, agent: 'Claude Code', status: 'working' }])
    expect((await get(`?owner=${ALEX}&tab=${TAB}&after=1`, { id: DANA, name: 'Dana', level: 1 })).status).toBe(403)
    const read = await get(`?owner=${ALEX}&tab=${TAB}&after=1`, { id: DANA, name: 'Dana', level: 2 })
    expect(read.headers.get('cache-control')).toBe('no-store')
    expect(await read.json()).toMatchObject({ agent: 'Claude Code', owner: ALEX, name: 'Alex', visibility: 2, last: 2, events: [{ n: 2 }] })
    expect((await post(`?tab=${TAB}&agent=Claude%20Code&status=idle&visibility=2`, { events: [{ ...ev(3), kind: 'thinking' }] })).status).toBe(400)
    expect((await post(`?tab=${TAB}&agent=Claude%20Code&status=idle&visibility=3`, {})).status).toBe(400)
    expect(await (await post(`?tab=${TAB}&agent=Claude%20Code&status=idle&visibility=1`, {})).json()).toEqual({ last: 0 })
    expect((await get(`?owner=${ALEX}&tab=${TAB}&after=0`, { id: DANA, name: 'Dana', level: 4 })).status).toBe(404)
    await post(`?tab=${TAB}&agent=Claude%20Code&status=idle&visibility=2&leave=1`, {})
    expect((await get(`?owner=${ALEX}&tab=${TAB}&after=0`, alex)).status).toBe(404)
  })

  it('refuses a body over 128 KiB', async () => {
    const app = frameRoutes({ state, presence: new Presence() })
    const big = { events: Array.from({ length: 40 }, (_, i) => ev(i + 1, 'x'.repeat(4000))) }
    const answer = await runAs(alex, () => app.fetch(new Request(`http://127.0.0.1:43120${FRAME_PRESENCE_SESSION_PATH}?tab=${TAB}&agent=Claude&status=working&visibility=2`, { method: 'POST', headers: { ...headers, 'content-type': 'application/json' }, body: JSON.stringify(big) }), connection))
    expect(answer.status).toBe(413)
  })
})
