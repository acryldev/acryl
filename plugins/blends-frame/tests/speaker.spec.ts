import { describe, expect, it } from 'vitest'
import { runAs } from '@acryldev/node-server/person'
import { FRAME_SPEAKER_ARM_PATH, FRAME_SPEAKER_PATH } from '../src/contract.ts'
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

  it('counts the named pages armed on one chat', async () => {
    const speakers = new TurnSpeakers()
    speakers.arm('chat-1')
    speakers.arm('chat-1')
    speakers.disarm('chat-1')
    expect(speakers.armedSize).toBe(1)
    speakers.disarm('chat-1')
    expect(speakers.armedSize).toBe(0)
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
    // The page arms while its named person is here, so a late note hand-off can be waited for.
    expect((await app.fetch(new Request(`http://127.0.0.1:43120${FRAME_SPEAKER_ARM_PATH}`, { method: 'POST', headers, body: JSON.stringify({ session: 'chat-1' }) }), connection)).status).toBe(202)
    expect(speakers.armedSize).toBe(1)
    expect((await app.fetch(new Request(`http://127.0.0.1:43120${FRAME_SPEAKER_ARM_PATH}?session=chat-1`, { method: 'DELETE', headers }), connection)).status).toBe(202)
    expect(speakers.armedSize).toBe(0)
    expect((await app.fetch(new Request(`http://127.0.0.1:43120${FRAME_SPEAKER_ARM_PATH}`, { method: 'POST', headers, body: JSON.stringify({ nope: true }) }), connection)).status).toBe(400)
    const answer = await app.fetch(new Request(`http://127.0.0.1:43120${FRAME_SPEAKER_PATH}?session=chat-1`, { headers }), connection)
    expect(await answer.json()).toEqual({ turns: { 2: 'Dana' } })
  })
})
