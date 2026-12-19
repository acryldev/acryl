/**
 * T113: `AcrylSessionBridge.close(sessionId)` calls the pinned DSH `AgentHandle.dispose()` directly (no `agent.whenIdle()` wait), so a
 * running turn is aborted with cause `disposed`, the aborted `turn/end` is written, and the session writer lock is released. This uses
 * `dsh-base` (the terminal profile) and DSH's core `AgentHandle`, not the `SessionController.close` pnpm patch.
 */
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { initProfile, resolveProfileDir } from '@deepseek-ai/dsh-app-boot'
import { DEFAULT_PROFILE_BUNDLES } from '@deepseek-ai/dsh-official-bundles'
import { LlmAdapter, type GenerateOptions, type LlmModelInfo, type StreamChunk } from '@deepseek-ai/dsh-llm'
import { SessionId } from '@deepseek-ai/dsh-session'
import { afterEach, describe, expect, it } from 'vitest'
import { bootAcrylHarnessProfile } from '../src/index.ts'
import { createAcrylSessionBridge } from '../src/session-bridge.ts'

const temporaryHomes: string[] = []
const initialDshHome = process.env.DSH_HOME
const initialDeepSeekKey = process.env.DEEPSEEK_API_KEY

async function bootRuntime(profile: string) {
  delete process.env.DEEPSEEK_API_KEY
  process.env.DSH_HOME = await mkdtemp(join(tmpdir(), 'acryl-session-bridge-close-'))
  temporaryHomes.push(process.env.DSH_HOME)
  const profileDirectory = resolveProfileDir(profile)
  initProfile(profileDirectory, DEFAULT_PROFILE_BUNDLES)
  await writeFile(join(profileDirectory, 'cordis.patch.yml'), '- id: hmr\n  disabled: true\n')
  return bootAcrylHarnessProfile({ profile })
}

afterEach(async () => {
  if (initialDshHome === undefined) delete process.env.DSH_HOME
  else process.env.DSH_HOME = initialDshHome
  if (initialDeepSeekKey === undefined) delete process.env.DEEPSEEK_API_KEY
  else process.env.DEEPSEEK_API_KEY = initialDeepSeekKey
  await Promise.all(temporaryHomes.splice(0).map(home => rm(home, { force: true, recursive: true, maxRetries: 10, retryDelay: 50 })))
})

interface Handle {
  read(): Promise<{ events: ReadonlyArray<{ type: string; data: Record<string, unknown> }> }>
  close(): Promise<void>
}
interface PersistenceLike {
  open(id: string, access: 'read' | 'write'): Promise<Handle>
}
interface AgentsLike {
  get(id: string): { whenIdle(): Promise<void> } | undefined
}
interface LlmLike {
  registerAdapter(providers: string[], adapter: LlmAdapter): () => void
}

class HangingAdapter extends LlmAdapter {
  private readonly started = Promise.withResolvers<void>()
  readonly whenStarted = this.started.promise
  aborted = false

  override listModels(provider: string): Promise<readonly LlmModelInfo[]> {
    return Promise.resolve([{ provider, id: 'mock-1', name: 'mock-1' }])
  }

  override async *stream(options: GenerateOptions): AsyncIterable<StreamChunk> {
    this.started.resolve()
    yield { type: 'block-start', index: 0, blockType: 'text' }
    yield { type: 'text-delta', index: 0, text: 'partial' }
    await new Promise<void>((_resolve, reject) => {
      if (options.signal?.aborted) {
        this.aborted = true
        reject(new Error('aborted'))
        return
      }
      options.signal?.addEventListener('abort', () => {
        this.aborted = true
        reject(new Error('aborted'))
      }, { once: true })
    })
  }
}

describe('createAcrylSessionBridge.close', { timeout: 60_000 }, () => {
  it('aborts a running turn with cause disposed, writes the aborted turn/end, releases the writer lock, and reopens', async () => {
    const runtime = await bootRuntime('acryl-test')
    try {
      const adapter = new HangingAdapter()
      ;(runtime.ctx.get('llm') as LlmLike).registerAdapter(['mock-close'], adapter)
      const bridge = createAcrylSessionBridge(runtime.ctx, {
        profile: 'acryl-test',
        generationId: 'bridge-close',
        attachment: 'owner',
        cwd: process.cwd(),
      })
      const persistence = runtime.ctx.get('sessionPersistence') as unknown as PersistenceLike
      const agents = runtime.ctx.get('agents') as unknown as AgentsLike
      try {
        const sessionId = await bridge.open()
        await bridge.selectModel({ sessionId, provider: 'mock-close', model: 'mock-1' })
        await bridge.submitPrompt({ sessionId, text: 'a long task' })
        await adapter.whenStarted
        await expect(persistence.open(sessionId, 'write')).rejects.toMatchObject({ name: 'SessionAlreadyOwnedError' })

        await bridge.close(sessionId)
        expect(adapter.aborted).toBe(true)
        expect(agents.get(sessionId)).toBeUndefined()

        const reader = await persistence.open(sessionId, 'read')
        const { events } = await reader.read()
        await reader.close()
        expect(events.at(-1)).toMatchObject({
          type: 'turn/end',
          data: { reason: { kind: 'aborted', reason: { kind: 'disposed' } } },
        })
        const writer = await persistence.open(sessionId, 'write')
        await writer.close()

        // Closing an already closed session is a no-op; opening it again on the same bridge resumes it.
        await bridge.close(sessionId)
        expect(await bridge.open(sessionId)).toBe(sessionId)
        expect(agents.get(SessionId(sessionId))).toBeDefined()
        await bridge.close(sessionId)
      } finally {
        await bridge.dispose()
      }
    } finally {
      await runtime.dispose()
    }
  })
})
