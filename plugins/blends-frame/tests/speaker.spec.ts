import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { runAs } from '@acryldev/node-server/person'
import { createBranchChatsStore } from '../src/branch-chats.ts'
import { FRAME_SPEAKER_ARM_PATH, FRAME_SPEAKER_PATH, SPEAKER_ARM_TTL_MS } from '../src/contract.ts'
import { RACE_MS, startedTurn, TurnSpeakers } from '../src/speaker.ts'
import { frameRoutes } from '../src/index.ts'

describe('who asked each turn in a shared box', () => {
  it('gives the note to the turn that starts next, also when the turn starts first, and only within the race window', () => {
    let now = 1000
    const speakers = new TurnSpeakers(() => now)
    speakers.note('chat-1', { id: 'd', name: 'Dana' })
    now = 1200
    speakers.started('chat-1', 1)
    // The prompt beat the note to the Host: the turn waits for it.
    now = 5000
    speakers.started('chat-1', 2)
    now = 5300
    speakers.note('chat-1', { id: 'a', name: 'Alex' })
    // A turn nobody asked for (a task, a timer): no note within the window.
    now = 20_000
    speakers.started('chat-1', 3)
    now = 20_000 + RACE_MS + 1
    speakers.note('chat-1', { id: 'a', name: 'Alex' })
    expect(speakers.of('chat-1')).toEqual({ 1: 'Dana', 2: 'Alex' })
    expect(speakers.of('chat-2')).toEqual({})
  })

  it('reads a turn number only from a turn/start event', () => {
    expect(startedTurn({ type: 'turn/start', data: { turn: 4 } })).toBe(4)
    expect(startedTurn({ type: 'turn/end', data: { turn: 4 } })).toBeUndefined()
    expect(startedTurn({ type: 'turn/start', data: null })).toBeUndefined()
  })

  it('gives the step the turn\'s speaker, waiting for a late note only while the chat is armed', async () => {
    const speakers = new TurnSpeakers()
    speakers.note('chat-1', { id: 'd', name: 'Dana' })
    speakers.started('chat-1', 1)
    expect(await speakers.speakerFor('chat-1', 1, 30)).toEqual({ id: 'd', name: 'Dana' })

    // Not armed: a turn with no note does not wait for one.
    speakers.started('chat-1', 2)
    const started = Date.now()
    expect(await speakers.speakerFor('chat-1', 2, 200)).toBeUndefined()
    expect(Date.now() - started).toBeLessThan(100)

    // Armed: the note can arrive after turn/start and still reach the step.
    speakers.arm('chat-1')
    speakers.started('chat-1', 3)
    const late = speakers.speakerFor('chat-1', 3, 500)
    await new Promise(resolve => setTimeout(resolve, 15))
    speakers.note('chat-1', { id: 'a', name: 'Alex' })
    expect(await late).toEqual({ id: 'a', name: 'Alex' })

    // Leaving or timing out ends the wait with no speaker.
    speakers.started('chat-1', 4)
    const leaving = speakers.speakerFor('chat-1', 4, 500)
    await new Promise(resolve => setTimeout(resolve, 15))
    speakers.disarm('chat-1')
    expect(await leaving).toBeUndefined()
    expect(speakers.armedSize).toBe(0)
  })

  it('keeps arms per page and lets a forgotten arm expire', async () => {
    let now = 1000
    const speakers = new TurnSpeakers(() => now)
    speakers.arm('chat-1', 'page-a')
    speakers.arm('chat-1', 'page-b')
    speakers.disarm('chat-1', 'page-a')
    expect(speakers.armedSize).toBe(1)
    speakers.disarm('chat-1', 'page-b')
    expect(speakers.armedSize).toBe(0)

    // A page that re-arms before the expiry stays armed; one that stops is gone after 60 s.
    speakers.arm('chat-1', 'page-a')
    now += 40_000
    speakers.arm('chat-1', 'page-a')
    now += 40_000
    expect(speakers.armedSize).toBe(1)
    now += SPEAKER_ARM_TTL_MS - 39_999
    expect(speakers.armedSize).toBe(0)

    // The expired arm does not hold a step waiting for a note.
    speakers.started('chat-1', 1)
    const started = Date.now()
    expect(await speakers.speakerFor('chat-1', 1, 200)).toBeUndefined()
    expect(Date.now() - started).toBeLessThan(100)
  })

  it('reads the wait deadline from the injected clock', async () => {
    let now = 1_000
    const speakers = new TurnSpeakers(() => now)
    speakers.arm('chat-1', 'page-a')
    speakers.started('chat-1', 1)
    const pending = speakers.speakerFor('chat-1', 1, 500)
    await new Promise(resolve => setTimeout(resolve, 15))
    now += 501
    const started = Date.now()
    expect(await pending).toBeUndefined()
    expect(Date.now() - started).toBeLessThan(100)
  })

  it('keeps speaker names in the frame state file across a Host restart', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'speaker-names-'))
    try {
      const file = join(dir, 'frame', 'branch-chats.json')
      const reported: unknown[] = []
      const store = createBranchChatsStore(file)
      const speakers = new TurnSpeakers(Date.now, {
        load: session => store.speakerNames(session),
        save: (session, turn, name) => store.saveSpeaker(session, turn, name),
      }, cause => { reported.push(cause) })
      speakers.note('chat-1', { id: 'd', name: 'Dana' })
      speakers.started('chat-1', 1)
      speakers.note('chat-1', { id: 'a', name: 'Alex' })
      speakers.started('chat-1', 2)
      await speakers.settled()
      expect(reported).toEqual([])
      expect(await store.speakerNames('chat-1')).toEqual({ '1': 'Dana', '2': 'Alex' })

      // A new Host reads the names back before answering the speaker route; new turns join them.
      const restarted = new TurnSpeakers(Date.now, {
        load: session => createBranchChatsStore(file).speakerNames(session),
        save: (session, turn, name) => createBranchChatsStore(file).saveSpeaker(session, turn, name),
      })
      expect(restarted.of('chat-1')).toEqual({})
      await restarted.hydrate('chat-1')
      expect(restarted.of('chat-1')).toEqual({ 1: 'Dana', 2: 'Alex' })
      restarted.note('chat-1', { id: 's', name: 'Sam' })
      restarted.started('chat-1', 3)
      await restarted.settled()
      expect(await createBranchChatsStore(file).speakerNames('chat-1')).toEqual({ '1': 'Dana', '2': 'Alex', '3': 'Sam' })
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  })

  it('reports a speaker store that cannot be read and still answers the route', async () => {
    const reported: unknown[] = []
    const speakers = new TurnSpeakers(Date.now, {
      load: async () => { throw new Error('damaged') },
      save: async () => {},
    }, cause => { reported.push(cause) })
    const app = frameRoutes({ state: () => Promise.reject(new Error('not asked')), speakers })
    const headers = { host: '127.0.0.1:43120', origin: 'http://127.0.0.1:43120', 'sec-fetch-site': 'same-origin' }
    const answer = await app.fetch(new Request('http://127.0.0.1:43120/api/acryl-blends-frame/speaker?session=chat-1', { headers }), { connection: { remoteAddress: '127.0.0.1', localPort: 43120 } })
    expect(answer.status).toBe(200)
    expect(await answer.json()).toEqual({ turns: {} })
    expect(reported).toHaveLength(1)

    const persisted = new TurnSpeakers(Date.now, { load: async () => ({ '1': 'Dana' }), save: async () => {} })
    const app2 = frameRoutes({ state: () => Promise.reject(new Error('not asked')), speakers: persisted })
    const answer2 = await app2.fetch(new Request('http://127.0.0.1:43120/api/acryl-blends-frame/speaker?session=chat-1', { headers }), { connection: { remoteAddress: '127.0.0.1', localPort: 43120 } })
    expect(await answer2.json()).toEqual({ turns: { 1: 'Dana' } })
  })

  it('notes the gate\'s person, nobody on a laptop, and answers the names by turn', async () => {
    const speakers = new TurnSpeakers()
    const app = frameRoutes({ state: () => Promise.reject(new Error('not asked')), speakers })
    const headers = { host: '127.0.0.1:43120', origin: 'http://127.0.0.1:43120', 'sec-fetch-site': 'same-origin', 'content-type': 'application/json' }
    const connection = { connection: { remoteAddress: '127.0.0.1', localPort: 43120 } }
    const post = (body: unknown) => app.fetch(new Request(`http://127.0.0.1:43120${FRAME_SPEAKER_PATH}`, { method: 'POST', headers, body: JSON.stringify(body) }), connection)
    // No person (a laptop): accepted, nothing noted.
    expect((await post({ session: 'chat-1' })).status).toBe(202)
    expect((await runAs({ id: undefined, name: 'Dana', level: 2 }, () => post({ session: 'chat-1' }))).status).toBe(202)
    speakers.started('chat-1', 2)
    expect((await post({ nope: true })).status).toBe(400)
    // The page arms while its named person is here, so a late note hand-off can be waited for; its tab keeps it apart from other pages.
    expect((await app.fetch(new Request(`http://127.0.0.1:43120${FRAME_SPEAKER_ARM_PATH}`, { method: 'POST', headers, body: JSON.stringify({ session: 'chat-1', tab: 'page-a' }) }), connection)).status).toBe(202)
    expect(speakers.armedSize).toBe(1)
    expect((await app.fetch(new Request(`http://127.0.0.1:43120${FRAME_SPEAKER_ARM_PATH}`, { method: 'POST', headers, body: JSON.stringify({ session: 'chat-1', tab: 'bad tab' }) }), connection)).status).toBe(400)
    expect((await app.fetch(new Request(`http://127.0.0.1:43120${FRAME_SPEAKER_ARM_PATH}?session=chat-1&tab=page-a`, { method: 'DELETE', headers }), connection)).status).toBe(202)
    expect(speakers.armedSize).toBe(0)
    expect((await app.fetch(new Request(`http://127.0.0.1:43120${FRAME_SPEAKER_ARM_PATH}`, { method: 'POST', headers, body: JSON.stringify({ nope: true }) }), connection)).status).toBe(400)
    const answer = await app.fetch(new Request(`http://127.0.0.1:43120${FRAME_SPEAKER_PATH}?session=chat-1`, { headers }), connection)
    expect(await answer.json()).toEqual({ turns: { 2: 'Dana' } })
  })
})
