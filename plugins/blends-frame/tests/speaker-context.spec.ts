import { describe, expect, it, vi } from 'vitest'
import { installSpeakerContext, speakerModelText, speakerSource } from '../src/speaker-context.ts'
import { TurnSpeakers } from '../src/speaker.ts'
import type { PreStepDecision, PreStepPayload } from '../src/pre-step.ts'

const currentMessage = { id: 'message-2', role: 'user', source: { kind: 'user' }, content: [{ type: 'text', text: 'Who is asking?' }] }
const contextMessage = { id: 'context-1', role: 'user', source: { kind: 'runtime-context' }, content: [{ type: 'text', text: 'context' }] }

function setup() {
  let listener: ((payload: PreStepPayload, next: () => Promise<PreStepDecision>) => Promise<PreStepDecision>) | undefined
  const ctx = { on: (_name: string, sunk: typeof listener) => { listener = sunk; return () => { listener = undefined } } }
  const speakers = new TurnSpeakers()
  const reported: unknown[] = []
  installSpeakerContext(ctx, speakers, cause => { reported.push(cause) })
  const payload: PreStepPayload = {
    agent: { session: { id: 'chat-1', seq: 0, eventAt: () => undefined } },
    turn: 1,
    step: 1,
  }
  const run = (messages: readonly unknown[] = [currentMessage]) => {
    if (listener === undefined) throw new Error('listener was not installed')
    return listener(payload, async () => ({ kind: 'enter', messages }))
  }
  return { run, speakers, reported }
}

describe('what the agent reads about the speaker', () => {
  it('is one line naming the person, with a notice row named after them', () => {
    expect(speakerModelText('Dana')).toBe('This message was asked by Dana.')
    expect(speakerModelText('  Dana\n  Developer  ')).toBe('This message was asked by Dana Developer.')
    expect(speakerModelText('')).toBe('This message was asked by someone.')
    expect(speakerSource('Dana')).toEqual({ kind: 'acryl-speaker', form: 'notice', summary: 'Asked by Dana' })
  })

  it('queues the speaker on the step that reads the person\'s message', async () => {
    const { run, speakers, reported } = setup()
    speakers.note('chat-1', { id: 'd', name: 'Dana' })
    speakers.started('chat-1', 1)
    const decision = await run()
    if (reported.length > 0) throw reported[0]
    expect(decision.kind).toBe('enter')
    const messages = decision.kind === 'enter' ? decision.messages : []
    expect(messages).toHaveLength(2)
    expect(messages[1]).toMatchObject({
      role: 'user',
      content: [{ type: 'text', text: speakerModelText('Dana') }],
      source: speakerSource('Dana'),
    })
  })

  it('waits for a late note on an armed chat and queues its speaker', async () => {
    const { run, speakers, reported } = setup()
    speakers.arm('chat-1')
    speakers.started('chat-1', 1)
    const pending = run()
    await new Promise(resolve => setTimeout(resolve, 15))
    speakers.note('chat-1', { id: 'a', name: 'Alex' })
    const decision = await pending
    if (reported.length > 0) throw reported[0]
    expect(decision.kind === 'enter' ? decision.messages : []).toHaveLength(2)
  })

  it('leaves a step without a message from the person alone', async () => {
    const { run, speakers, reported } = setup()
    speakers.note('chat-1', { id: 'd', name: 'Dana' })
    speakers.started('chat-1', 1)
    const decision = await run([contextMessage])
    expect(decision.kind === 'enter' ? decision.messages : []).toEqual([contextMessage])
    expect(reported).toEqual([])
  })

  it('leaves a rejected step and a turn nobody noted alone', async () => {
    const { run, speakers, reported } = setup()
    speakers.started('chat-1', 1)
    const untouched = await run()
    expect(untouched.kind === 'enter' ? untouched.messages : []).toEqual([currentMessage])
    expect(reported).toEqual([])
  })

  it('leaves a rejected decision untouched', async () => {
    const { speakers, reported } = setup()
    let listener: ((payload: PreStepPayload, next: () => Promise<PreStepDecision>) => Promise<PreStepDecision>) | undefined
    const ctx = { on: (_name: string, sunk: typeof listener) => { listener = sunk; return () => {} } }
    installSpeakerContext(ctx, speakers, cause => { reported.push(cause) })
    speakers.note('chat-1', { id: 'd', name: 'Dana' })
    speakers.started('chat-1', 1)
    if (listener === undefined) throw new Error('listener was not installed')
    const decision = await listener({ agent: { session: { id: 'chat-1', seq: 0, eventAt: () => undefined } }, turn: 1, step: 1 }, async () => ({ kind: 'reject' }))
    expect(decision).toEqual({ kind: 'reject' })
    expect(reported).toEqual([])
  })

  it('reports a failed hand-off and keeps the message', async () => {
    const { run, speakers, reported } = setup()
    vi.spyOn(speakers, 'speakerFor').mockRejectedValue(new Error('boom'))
    const decision = await run()
    expect(reported).toHaveLength(1)
    expect(decision.kind === 'enter' ? decision.messages : []).toEqual([currentMessage])
  })
})
