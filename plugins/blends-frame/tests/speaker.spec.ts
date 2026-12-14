import { describe, expect, it } from 'vitest'
import { runAs } from '@acryldev/node-server/person'
import { FRAME_SPEAKER_PATH } from '../src/contract.ts'
import { MAX_AGE_MS } from '../src/selection-context.ts'
import { SpeakerInbox, speakerSource, speakerText } from '../src/speaker.ts'
import { frameRoutes } from '../src/index.ts'

describe('who wrote a message in a shared box', () => {
  it('gives a note to the message logged after it, once, and drops a late or stale one', () => {
    const inbox = new SpeakerInbox()
    inbox.add('chat-1', { id: 'a', name: 'Alex' }, 1000)
    expect(inbox.take('chat-1', 1500, 1600)).toEqual({ id: 'a', name: 'Alex' })
    expect(inbox.take('chat-1', 1500, 1600)).toBeUndefined()
    inbox.add('chat-1', { id: 'a', name: 'Alex' }, 2000)
    expect(inbox.take('chat-1', 1500, 2100)).toBeUndefined()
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
})
