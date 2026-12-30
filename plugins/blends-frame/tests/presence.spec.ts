import { describe, expect, it } from 'vitest'
import { runAs } from '@acryldev/node-server/person'
import { FRAME_PRESENCE_PATH, parsePresenceView } from '../src/contract.ts'
import { AWAY_MS, Presence, validAgent, validTab } from '../src/presence.ts'
import { initialsOf, newTabId, PresenceStore } from '../src/client/presence.ts'
import { frameRoutes } from '../src/index.ts'

const ALEX = '11111111-1111-4111-8111-111111111111'
const DANA = '22222222-2222-4222-8222-222222222222'

describe('who has the frame open', () => {
  it('counts a person once, since their first page, and drops a page that stopped asking', () => {
    let now = 1000
    const presence = new Presence(() => now)
    presence.seen({ tab: 'tab-alex-one', id: ALEX, name: 'Alex Doe', level: 4 })
    now = 2000
    presence.seen({ tab: 'tab-dana-one', id: DANA, name: 'Dana', level: 1 })
    presence.seen({ tab: 'tab-alex-two', id: ALEX, name: 'Alex Doe', level: 4 })
    expect(presence.view().people).toEqual([
      { id: ALEX, name: 'Alex Doe', level: 4, since: 1000, agent: null, status: null, tab: null, shared: false },
      { id: DANA, name: 'Dana', level: 1, since: 2000, agent: null, status: null, tab: null, shared: false },
    ])
    now = 2000 + AWAY_MS + 1
    presence.seen({ tab: 'tab-dana-one', id: DANA, name: 'Dana', level: 1 })
    presence.sweep()
    expect(presence.view().people.map(person => person.id)).toEqual([DANA])
  })

  it('wakes a waiting page when someone arrives or leaves, and not for a page asking again', async () => {
    const presence = new Presence()
    presence.seen({ tab: 'tab-alex-one', id: ALEX, name: 'Alex', level: 4 })
    const { seq } = presence.view()
    const waiting = presence.wait(seq, 5000)
    presence.seen({ tab: 'tab-alex-one', id: ALEX, name: 'Alex', level: 4 })
    presence.seen({ tab: 'tab-dana-one', id: DANA, name: 'Dana', level: 1 })
    expect((await waiting).people).toHaveLength(2)
    const second = presence.wait(presence.view().seq, 5000)
    presence.left('tab-dana-one')
    expect((await second).people).toHaveLength(1)
  })

  it('shows a person\'s attached agent as its own row, follows its status, and drops it when its heartbeat stops', () => {
    let now = 1000
    const presence = new Presence(() => now)
    presence.seen({ tab: 'tab-alex-page', id: ALEX, name: 'Alex', level: 4 })
    presence.seen({ tab: 'attach-alex-cc', id: ALEX, name: 'Alex', level: 4, agent: 'Claude Code', status: 'working' })
    expect(presence.view().people.map(row => [row.name, row.agent, row.status])).toEqual([['Alex', null, null], ['Alex', 'Claude Code', 'working']])
    const { seq } = presence.view()
    presence.seen({ tab: 'attach-alex-cc', id: ALEX, name: 'Alex', level: 4, agent: 'Claude Code', status: 'idle' })
    expect(presence.view().seq).toBe(seq + 1)
    expect(presence.view().people[1]?.status).toBe('idle')
    now = 1000 + AWAY_MS + 1
    presence.seen({ tab: 'tab-alex-page', id: ALEX, name: 'Alex', level: 4 })
    expect(presence.view().people.map(row => row.agent)).toEqual([null])
    expect(validAgent('Claude Code')).toBe(true)
    expect(validAgent('pi')).toBe(true)
    expect(validAgent('<script>')).toBe(false)
    expect(validAgent('x'.repeat(41))).toBe(false)
  })

  it('takes only a page id it can trust as one', () => {
    expect(validTab('abcdef12')).toBe(true)
    expect(validTab('short')).toBe(false)
    expect(validTab('has space in it')).toBe(false)
    expect(validTab(undefined)).toBe(false)
    expect(validTab(newTabId())).toBe(true)
    expect(initialsOf('Alex Musi Chen')).toBe('AC')
    expect(initialsOf('dana')).toBe('DA')
    expect(initialsOf(null)).toBe('?')
  })
})

describe('the presence route', () => {
  const connection = { connection: { remoteAddress: '127.0.0.1', localPort: 43120 } }
  const call = (query: string) => new Request(`http://127.0.0.1:43120${FRAME_PRESENCE_PATH}${query}`, {
    method: 'POST',
    headers: { host: '127.0.0.1:43120', origin: 'http://127.0.0.1:43120', 'sec-fetch-site': 'same-origin' },
  })
  const state = () => Promise.reject(new Error('not asked'))

  it('names the gate\'s person, tells each page who it is, and forgets a page that leaves', async () => {
    const app = frameRoutes({ state, presence: new Presence() })
    const ask = async (query: string, person?: { id: string; name: string; level: number }) =>
      parsePresenceView(await (await runAs(person, () => app.fetch(call(query), connection))).json())
    await ask('?tab=tab-alex-one', { id: ALEX, name: 'Alex', level: 4 })
    const dana = await ask('?tab=tab-dana-one', { id: DANA, name: 'Dana', level: 1 })
    expect(dana.me).toMatchObject({ id: DANA, level: 1 })
    expect(dana.people.map(person => person.name)).toEqual(['Alex', 'Dana'])
    const left = await ask('?tab=tab-dana-one&leave=1', { id: DANA, name: 'Dana', level: 1 })
    expect(left.people.map(person => person.name)).toEqual(['Alex'])
    // A laptop's Host has no gate: the one local person, with no name.
    const local = await ask('?tab=tab-local-one')
    expect(local.me).toMatchObject({ id: null, name: null, level: null })
  })

  it('takes an attached agent\'s heartbeat with its person from the gate, and its leave', async () => {
    const app = frameRoutes({ state, presence: new Presence() })
    const alex = { id: ALEX, name: 'Alex', level: 3 }
    const ask = async (query: string) => parsePresenceView(await (await runAs(alex, () => app.fetch(call(query), connection))).json())
    const attached = await ask('?tab=attach-alex-0001&agent=Claude%20Code&status=working')
    expect(attached.people).toMatchObject([{ id: ALEX, name: 'Alex', agent: 'Claude Code', status: 'working' }])
    expect((await ask('?tab=attach-alex-0001&agent=Claude%20Code&status=bogus')).people[0]?.status).toBe('attached')
    expect((await ask('?tab=attach-alex-0001&agent=%3Cb%3E')).people[0]?.agent).toBeNull()
    expect((await ask('?tab=attach-alex-0001&leave=1')).people).toEqual([])
  })

  it('lets the page follow changes through the store', async () => {
    const app = frameRoutes({ state, presence: new Presence() })
    const fetcher = (input: string, init?: RequestInit) => app.fetch(new Request(`http://127.0.0.1:43120${input}`, { ...init, headers: { host: '127.0.0.1:43120', origin: 'http://127.0.0.1:43120', 'sec-fetch-site': 'same-origin' } }), connection)
    const store = new PresenceStore(async (input, init) => runAs({ id: DANA, name: 'Dana', level: 1 }, () => fetcher(input, init)), 'tab-dana-store')
    const controller = new AbortController()
    const seen = new Promise<void>((resolve) => { store.subscribe(() => { if (store.getSnapshot().me?.level === 1) resolve() }) })
    void store.run(controller.signal)
    await seen
    controller.abort()
    expect(store.getSnapshot().people.map(person => person.name)).toEqual(['Dana'])
  })
})
