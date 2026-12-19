import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { initProfile, resolveProfileDir } from '@deepseek-ai/dsh-app-boot'
import { DEFAULT_PROFILE_BUNDLES } from '@deepseek-ai/dsh-official-bundles'
import { createAssistantMessage, createToolResultMessage } from '@deepseek-ai/dsh-llm'
import { SessionId } from '@deepseek-ai/dsh-session'
import { bootAcrylHarnessProfile } from '../src/index.ts'
import { createAcrylSessionBridge } from '../src/session-bridge.ts'

const temporaryHomes: string[] = []
const initialDshHome = process.env.DSH_HOME
const initialDeepSeekKey = process.env.DEEPSEEK_API_KEY

async function bootRuntime(profile: string) {
  // Every test here assumes the profile has no model: its turns end without one. The default route resolves DEEPSEEK_API_KEY from the
  // launching environment, so a key exported by the shell would turn these turns into real model calls.
  delete process.env.DEEPSEEK_API_KEY
  process.env.DSH_HOME = await mkdtemp(join(tmpdir(), 'acryl-session-bridge-'))
  temporaryHomes.push(process.env.DSH_HOME)
  const profileDirectory = resolveProfileDir(profile)
  initProfile(profileDirectory, DEFAULT_PROFILE_BUNDLES)
  await writeFile(join(profileDirectory, 'cordis.patch.yml'), '- id: hmr\n  disabled: true\n')
  return bootAcrylHarnessProfile({ profile })
}

afterEach(async () => {
  // Assigning undefined would store the string "undefined" and the next boot would create a ./undefined profile directory.
  if (initialDshHome === undefined) delete process.env.DSH_HOME
  else process.env.DSH_HOME = initialDshHome
  if (initialDeepSeekKey === undefined) delete process.env.DEEPSEEK_API_KEY
  else process.env.DEEPSEEK_API_KEY = initialDeepSeekKey
  await Promise.all(temporaryHomes.splice(0).map(home => rm(home, { force: true, recursive: true, maxRetries: 10, retryDelay: 50 })))
})

// Every test here boots a real runtime (one boots two); under load the 5 s default is a coin flip, as the other real-engine specs already know.
describe('createAcrylSessionBridge', { timeout: 60_000 }, () => {
  it('creates one native durable session and projects its initial state', async () => {
    const runtime = await bootRuntime('acryl-test')
    const bridge = createAcrylSessionBridge(runtime.ctx, {
      profile: 'acryl-test',
      generationId: 'generation-test',
      attachment: 'owner',
      cwd: process.cwd(),
    })

    const sessionId = await bridge.open()
    const snapshot = await bridge.snapshot(sessionId)

    expect(snapshot).toMatchObject({
      profile: 'acryl-test',
      generationId: 'generation-test',
      attachment: 'owner',
      sessionId,
      agentStatus: 'idle',
      transcript: [],
      tools: [],
    })

    await bridge.dispose()
    await runtime.dispose()
  })

  it('forwards cancellation into the native active turn', async () => {
    const runtime = await bootRuntime('acryl-test')
    const bridge = createAcrylSessionBridge(runtime.ctx, {
      profile: 'acryl-test',
      generationId: 'generation-test',
      attachment: 'owner',
      cwd: process.cwd(),
    })
    try {
      const sessionId = await bridge.open()
      const stop = runtime.ctx.on('session/event', (session, event) => {
        if (session.id === sessionId && event.type === 'user/message') bridge.cancel(sessionId)
      })
      await bridge.submitPrompt({ sessionId, text: 'Cancel this turn' })
      stop()

      expect(runtime.ctx.agents.get(SessionId(sessionId))?.session.snapshotEvents()).toContainEqual(expect.objectContaining({
        type: 'turn/end',
        data: expect.objectContaining({ reason: expect.objectContaining({ kind: 'aborted' }) }),
      }))
    } finally {
      await bridge.dispose()
      await runtime.dispose()
    }
  })

  it('notifies a subscription when the agent goes idle after a turn, which logs no event of its own', async () => {
    const runtime = await bootRuntime('acryl-test')
    const bridge = createAcrylSessionBridge(runtime.ctx, {
      profile: 'acryl-test',
      generationId: 'generation-test',
      attachment: 'owner',
      cwd: process.cwd(),
    })
    try {
      const sessionId = await bridge.open()
      const statuses: string[] = []
      await bridge.subscribe(sessionId, (snapshot) => { statuses.push(snapshot.agentStatus) })
      // The test profile has no model to finish a turn, so the turn is cancelled: it still ends, and the agent still goes idle.
      const stop = runtime.ctx.on('session/event', (session, event) => {
        if (session.id === sessionId && event.type === 'user/message') bridge.cancel(sessionId)
      })
      await bridge.submitPrompt({ sessionId, text: 'A turn' })
      stop()
      const agent = runtime.ctx.agents.get(SessionId(sessionId))
      if (agent === undefined) throw new Error('test agent was not registered')
      await agent.whenIdle()
      await new Promise(resolve => setTimeout(resolve, 0))
      expect(statuses).toContain('running')
      expect(statuses.at(-1)).toBe('idle')
    } finally {
      await bridge.dispose()
      await runtime.dispose()
    }
  })

  it('notifies a subscription then stops after disposal', async () => {
    const runtime = await bootRuntime('acryl-test')
    const bridge = createAcrylSessionBridge(runtime.ctx, {
      profile: 'acryl-test',
      generationId: 'generation-test',
      attachment: 'owner',
      cwd: process.cwd(),
    })
    try {
      const sessionId = await bridge.open()
      const updates: string[][] = []
      const subscription = await bridge.subscribe(sessionId, snapshot => {
        updates.push(snapshot.transcript.map(item => item.text))
      })
      await bridge.submitPrompt({ sessionId, text: 'Observed prompt' })
      expect(updates.at(-1)).toEqual(['Observed prompt'])

      await subscription.dispose()
      const session = runtime.ctx.agents.get(SessionId(sessionId))?.session
      if (session === undefined) throw new Error('test agent was not registered')
      session.append('todo/write', { todos: [] })
      await new Promise(resolve => setTimeout(resolve, 0))
      expect(updates.at(-1)).toEqual(['Observed prompt'])
    } finally {
      await bridge.dispose()
      await runtime.dispose()
    }
  })

  it('resumes a persisted session and replays its durable transcript', async () => {
    const runtime = await bootRuntime('acryl-test')
    const bridge = createAcrylSessionBridge(runtime.ctx, {
      profile: 'acryl-test',
      generationId: 'generation-one',
      attachment: 'owner',
      cwd: process.cwd(),
    })
    const sessionId = await bridge.open()
    await bridge.submitPrompt({ sessionId, text: 'Keep this prompt' })
    await bridge.dispose()
    await runtime.dispose()

    const resumedRuntime = await bootAcrylHarnessProfile({ profile: 'acryl-test' })
    const resumedBridge = createAcrylSessionBridge(resumedRuntime.ctx, {
      profile: 'acryl-test',
      generationId: 'generation-two',
      attachment: 'owner',
      cwd: process.cwd(),
    })
    try {
      await resumedBridge.open(sessionId)
      await expect(resumedBridge.snapshot(sessionId)).resolves.toMatchObject({
        transcript: [{ author: 'user', text: 'Keep this prompt' }],
      })
    } finally {
      await resumedBridge.dispose()
      await resumedRuntime.dispose()
    }
  })

  it('replays durable assistant and tool records into the projection', async () => {
    const runtime = await bootRuntime('acryl-test')
    const bridge = createAcrylSessionBridge(runtime.ctx, {
      profile: 'acryl-test',
      generationId: 'generation-test',
      attachment: 'owner',
      cwd: process.cwd(),
    })
    try {
      const sessionId = await bridge.open()
      const session = runtime.ctx.agents.get(SessionId(sessionId))?.session
      if (session === undefined) throw new Error('test agent was not registered')
      session.append('turn/start', { turn: 1 })
      session.append('step/start', { turn: 1, step: 1 })
      session.append('assistant/message', {
        turn: 1,
        step: 1,
        // Session format v2: a durable Assistant settlement carries its compact stream.
        stream: [
          { type: 'chunk', time: 1, chunk: { type: 'usage', usage: { inputTokens: 1, outputTokens: 1 } } },
          { type: 'chunk', time: 2, chunk: { type: 'finish', reason: { kind: 'stop' } } },
        ],
        message: createAssistantMessage({
          content: [{ type: 'text', text: 'Native response' }],
          source: { provider: 'test', model: 'test' },
        }),
      } as never, { surfaceOp: 'append' })
      session.append('tool/call', { turn: 1, step: 1, callId: 'call-1', name: 'inspect', arguments: '{}' })
      session.append('tool/result', {
        turn: 1,
        step: 1,
        message: createToolResultMessage({
          callId: 'call-1',
          content: [{ type: 'text', text: 'done' }],
          isError: false,
        }),
      }, { surfaceOp: 'append' })
      session.append('step/end', { turn: 1, step: 1 })
      session.append('turn/end', { turn: 1, reason: { kind: 'stop' } })

      await expect(bridge.snapshot(sessionId)).resolves.toMatchObject({
        transcript: [{ author: 'assistant', text: 'Native response' }],
        tools: [{ callId: 'call-1', name: 'inspect', status: 'succeeded' }],
      })
    } finally {
      await bridge.dispose()
      await runtime.dispose()
    }
  })

  it('streams incremental durable events to an event subscription', async () => {
    const runtime = await bootRuntime('acryl-test')
    const bridge = createAcrylSessionBridge(runtime.ctx, {
      profile: 'acryl-test',
      generationId: 'generation-test',
      attachment: 'owner',
      cwd: process.cwd(),
    })
    try {
      const sessionId = await bridge.open()
      const seen: string[] = []
      const subscription = await bridge.subscribeEvents(sessionId, event => {
        seen.push(event.type)
      })

      const session = runtime.ctx.agents.get(SessionId(sessionId))?.session
      if (session === undefined) throw new Error('test agent was not registered')
      session.append('assistant/chunk', { turn: 1, step: 1, chunk: { type: 'text', text: 'hello' } })
      await new Promise(resolve => setTimeout(resolve, 0))

      expect(seen).toContain('assistant/chunk')

      await subscription.dispose()
      session.append('tool/call', { turn: 1, step: 1, callId: 'call-1', name: 'inspect', arguments: '{}' })
      await new Promise(resolve => setTimeout(resolve, 0))
      expect(seen).not.toContain('tool/call')
    } finally {
      await bridge.dispose()
      await runtime.dispose()
    }
  })

  it('exposes the full durable event log for store seeding and replay', async () => {
    const runtime = await bootRuntime('acryl-test')
    const bridge = createAcrylSessionBridge(runtime.ctx, {
      profile: 'acryl-test',
      generationId: 'generation-test',
      attachment: 'owner',
      cwd: process.cwd(),
    })
    try {
      const sessionId = await bridge.open()
      await bridge.submitPrompt({ sessionId, text: 'seed me' })

      const events = bridge.events(sessionId)
      expect(events.some(event => event.type === 'user/message')).toBe(true)
      expect(events).toEqual(runtime.ctx.agents.get(SessionId(sessionId))?.session.snapshotEvents())
    } finally {
      await bridge.dispose()
      await runtime.dispose()
    }
  })

  it('does not accumulate native agents for repeated opens', async () => {
    const runtime = await bootRuntime('acryl-test')
    const bridge = createAcrylSessionBridge(runtime.ctx, {
      profile: 'acryl-test',
      generationId: 'generation-test',
      attachment: 'owner',
      cwd: process.cwd(),
    })
    try {
      await bridge.open()
      await expect(bridge.open()).rejects.toThrow('already has an active session')
    } finally {
      await bridge.dispose()
      await runtime.dispose()
    }
  })

  it('persists a submitted prompt in the native durable session', async () => {
    const runtime = await bootRuntime('acryl-test')
    const bridge = createAcrylSessionBridge(runtime.ctx, {
      profile: 'acryl-test',
      generationId: 'generation-test',
      attachment: 'owner',
      cwd: process.cwd(),
    })
    try {
      const sessionId = await bridge.open()

      await bridge.submitPrompt({ sessionId, text: 'Persist this prompt' })
      await new Promise(resolve => setTimeout(resolve, 25))

      await expect(bridge.snapshot(sessionId)).resolves.toMatchObject({
        transcript: [{ author: 'user', text: 'Persist this prompt' }],
      })
    } finally {
      await bridge.dispose()
      await runtime.dispose()
    }
  })
})
