import { describe, expect, it } from 'vitest'
import { runAs } from '@acryldev/node-server/person'
import { FRAME_SPEAKER_PATH } from '../src/contract.ts'
import { MAX_AGE_MS } from '../src/selection-context.ts'
import { installSpeakerContext, RACE_MS, SpeakerInbox, speakerSource, speakerText } from '../src/speaker.ts'
import { frameRoutes } from '../src/index.ts'

describe('who wrote a message in a shared box', () => {
  it('gives a note to the message logged after it, once, and drops a late or stale one', () => {
    const inbox = new SpeakerInbox()
    inbox.add('chat-1', { id: 'a', name: 'Alex' }, 1000)
    expect(inbox.take('chat-1', 1500, 1600)).toEqual({ id: 'a', name: 'Alex' })
    expect(inbox.take('chat-1', 1500, 1600)).toBeUndefined()
    // A note that raced its message and arrived just after it still names it; one long after does not.
    inbox.add('chat-1', { id: 'a', name: 'Alex' }, 2000)
    expect(inbox.take('chat-1', 1500, 2100)).toEqual({ id: 'a', name: 'Alex' })
    inbox.add('chat-1', { id: 'a', name: 'Alex' }, 1500 + RACE_MS + 1)
    expect(inbox.take('chat-1', 1500, 1500 + RACE_MS + 2)).toBeUndefined()
    inbox.add('chat-1', { id: 'a', name: 'Alex' }, 3000)
    expect(inbox.take('chat-1', 3500, 3000 + MAX_AGE_MS + 1)).toBeUndefined()
    expect(speakerSource({ id: 'a', name: 'Dana' })).toMatchObject({ kind: 'acryl-speaker', form: 'notice', summary: 'From Dana' })
    expect(speakerText({ id: 'a', name: 'Dana' })).toContain('written by Dana')
  })

  it('notes the gate\'s person for the chat, and nobody on a laptop', async () => {
    const speakers = new SpeakerInbox()
    const app = frameRoutes({ state: () => Promise.reject(new Error('not asked')), speakers })
    const post = (body: unknown) => app.fetch(new Request(`http://127.0.0.1:43120${FRAME_SPEAKER_PATH}`, {
      method: 'POST',
      headers: { host: '127.0.0.1:43120', origin: 'http://127.0.0.1:43120', 'sec-fetch-site': 'same-origin', 'content-type': 'application/json' },
      body: JSON.stringify(body),
    }), { connection: { remoteAddress: '127.0.0.1', localPort: 43120 } })
    expect((await post({ session: 'chat-1' })).status).toBe(202)
    expect(speakers.take('chat-1', Date.now() + 10)).toBeUndefined()
    expect((await runAs({ id: undefined, name: 'Dana', level: 2 }, () => post({ session: 'chat-1' }))).status).toBe(202)
    expect(speakers.take('chat-1', Date.now() + 10)).toMatchObject({ name: 'Dana' })
    expect((await post({ nope: true })).status).toBe(400)
  })

  it('waits for a note still on its way, only as long as it should', async () => {
    const inbox = new SpeakerInbox()
    const messageAt = Date.now()
    setTimeout(() => { inbox.note('chat-2', { id: 'd', name: 'Dana' }) }, 100)
    expect(await inbox.takeSoon('chat-2', messageAt, 1000)).toMatchObject({ name: 'Dana' })
    const started = Date.now()
    expect(await inbox.takeSoon('chat-3', messageAt, 200)).toBeUndefined()
    expect(Date.now() - started).toBeLessThan(600)
    expect(inbox.used).toBe(true)
  })

  it('names the person under the step that carries their message, and only that step', async () => {
    type Listener = (payload: unknown, next: () => Promise<{ kind: 'enter'; messages: readonly unknown[] }>) => Promise<{ kind: string; messages?: readonly unknown[] }>
    let listener: Listener | undefined
    const ctx = { on: (_name: string, l: Listener) => { listener = l; return () => {} } }
    const inbox = new SpeakerInbox()
    installSpeakerContext(ctx, inbox, (cause) => { throw cause })
    const payload = { agent: { session: { id: 'chat-9', seq: 0, eventAt: () => undefined } }, turn: 1, step: 1 }
    const fromPerson = { role: 'user', source: { kind: 'user' }, content: [{ type: 'text', text: 'hi' }] }
    inbox.note('chat-9', { id: 'd', name: 'Dana' })
    const first = await listener!(payload, async () => ({ kind: 'enter', messages: [fromPerson] }))
    expect(first.messages).toHaveLength(2)
    expect(first.messages?.[1]).toMatchObject({ source: { kind: 'acryl-speaker', summary: 'From Dana' } })
    // A later step of the same turn (tool results, no new message from a person) gets nothing, and does not wait.
    inbox.note('chat-9', { id: 'd', name: 'Dana' })
    const started = Date.now()
    const later = await listener!({ ...payload, step: 2 }, async () => ({ kind: 'enter', messages: [] }))
    expect(later.messages).toHaveLength(0)
    expect(Date.now() - started).toBeLessThan(100)
  })
})
