/**
 * T102 live move: the pnpm patch on @deepseek-ai/dsh-api-session-controller adds SessionController.close. This boots the real web profile
 * (the installed, patched package through the Loader) and proves a live Agent can be closed, releasing the session writer lock and writing
 * an aborted turn/end for a running turn.
 */
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { LlmAdapter, type GenerateOptions, type LlmModelInfo, type StreamChunk } from '@deepseek-ai/dsh-llm'
import { afterEach, describe, expect, it } from 'vitest'
import { bootAcrylWebProfile } from '../src/index.ts'

const homes: string[] = []
const savedHome = process.env.DSH_HOME
const savedKey = process.env.DEEPSEEK_API_KEY

afterEach(async () => {
  if (savedHome === undefined) delete process.env.DSH_HOME
  else process.env.DSH_HOME = savedHome
  if (savedKey === undefined) delete process.env.DEEPSEEK_API_KEY
  else process.env.DEEPSEEK_API_KEY = savedKey
  await Promise.all(homes.splice(0).map(home => rm(home, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 })))
})

interface Handle {
  read(): Promise<{ events: ReadonlyArray<{ type: string; data: Record<string, unknown> }> }>
  close(): Promise<void>
}
interface ControllerLike {
  create(request: { cwd: string }): Promise<{ sessionId: string }>
  resolveAgent(sessionId: string): Promise<{ agent?: unknown; error?: unknown }>
  close(sessionId: string): Promise<void>
  selectModel(request: { sessionId: string; provider: string; model: string }): Promise<unknown>
  prompt(request: unknown, signal: AbortSignal): Promise<unknown>
  fork(request: { sessionId: string }): Promise<{ sessionId: string }>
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

class CompletingAdapter extends LlmAdapter {
  override listModels(provider: string): Promise<readonly LlmModelInfo[]> {
    return Promise.resolve([{ provider, id: 'mock-1', name: 'mock-1' }])
  }

  override async *stream(): AsyncIterable<StreamChunk> {
    yield { type: 'block-start', index: 0, blockType: 'text' }
    yield { type: 'text-delta', index: 0, text: 'done' }
    yield { type: 'block-end', index: 0, block: { type: 'text', text: 'done' } }
    yield { type: 'usage', usage: { inputTokens: 10, outputTokens: 4 } }
    yield { type: 'finish', reason: { kind: 'stop' } }
  }
}

async function boot(): Promise<{ host: Awaited<ReturnType<typeof bootAcrylWebProfile>>; controller: ControllerLike; persistence: PersistenceLike; ctx: any }> {
  const home = await mkdtemp(join(tmpdir(), 'acryl-session-close-'))
  homes.push(home)
  process.env.DSH_HOME = home
  delete process.env.DEEPSEEK_API_KEY
  const host = await bootAcrylWebProfile({ cmdlineArgs: ['--no-open', '--port', '0'] })
  const ctx = host.ctx
  return {
    host,
    ctx,
    controller: ctx.get('sessionController') as unknown as ControllerLike,
    persistence: ctx.get('sessionPersistence') as unknown as PersistenceLike,
  }
}

describe('SessionController.close (pnpm patch on the pinned DSH package)', () => {
  it('closes a live Agent, releases the writer lock, and resolves it again', async () => {
    const { host, ctx, controller, persistence } = await boot()
    try {
      expect(typeof controller.close).toBe('function')
      const cwd = await mkdtemp(join(tmpdir(), 'acryl-session-close-cwd-'))
      homes.push(cwd)
      const { sessionId } = await controller.create({ cwd })
      expect((ctx.get('agents') as AgentsLike).get(sessionId)).toBeDefined()
      await expect(persistence.open(sessionId, 'write')).rejects.toMatchObject({ name: 'SessionAlreadyOwnedError' })

      await controller.close(sessionId)
      expect((ctx.get('agents') as AgentsLike).get(sessionId)).toBeUndefined()
      const writer = await persistence.open(sessionId, 'write')
      await writer.close()
      await controller.close(sessionId)

      const reopened = await controller.resolveAgent(sessionId)
      expect(reopened.agent).toBeDefined()
      await controller.close(sessionId)
    } finally {
      await host.dispose()
    }
  }, 60_000)

  it('aborts a running turn with an aborted turn/end and releases its writer lock', async () => {
    const { host, ctx, controller, persistence } = await boot()
    try {
      const cwd = await mkdtemp(join(tmpdir(), 'acryl-session-close-cwd-'))
      homes.push(cwd)
      const adapter = new HangingAdapter()
      ;(ctx.get('llm') as LlmLike).registerAdapter(['mock-close'], adapter)
      const { sessionId } = await controller.create({ cwd })
      await controller.selectModel({ sessionId, provider: 'mock-close', model: 'mock-1' })
      await controller.prompt(
        {
          requestId: 'req-close-1',
          sessionId,
          mode: 'queue',
          content: [{ type: 'text', text: 'a long task' }],
        },
        new AbortController().signal,
      )
      await adapter.whenStarted

      await controller.close(sessionId)
      expect(adapter.aborted).toBe(true)
      expect((ctx.get('agents') as AgentsLike).get(sessionId)).toBeUndefined()

      const reader = await persistence.open(sessionId, 'read')
      const { events } = await reader.read()
      await reader.close()
      expect(events.at(-1)).toMatchObject({ type: 'turn/end', data: { reason: { kind: 'aborted' } } })
      const writer = await persistence.open(sessionId, 'write')
      await writer.close()
    } finally {
      await host.dispose()
    }
  }, 60_000)

  it('keeps the forked child Agent closeable too', async () => {
    const { host, ctx, controller, persistence } = await boot()
    try {
      const cwd = await mkdtemp(join(tmpdir(), 'acryl-session-close-cwd-'))
      homes.push(cwd)
      ;(ctx.get('llm') as LlmLike).registerAdapter(['mock-complete'], new CompletingAdapter())
      const { sessionId } = await controller.create({ cwd })
      await controller.selectModel({ sessionId, provider: 'mock-complete', model: 'mock-1' })
      await controller.prompt(
        {
          requestId: 'req-fork-source-1',
          sessionId,
          mode: 'queue',
          content: [{ type: 'text', text: 'a completed turn' }],
        },
        new AbortController().signal,
      )
      const agents = ctx.get('agents') as AgentsLike
      await agents.get(sessionId)?.whenIdle()

      const child = await controller.fork({ sessionId })
      expect(agents.get(child.sessionId)).toBeDefined()
      await expect(persistence.open(child.sessionId, 'write')).rejects.toMatchObject({
        name: 'SessionAlreadyOwnedError',
      })
      await controller.close(child.sessionId)
      expect(agents.get(child.sessionId)).toBeUndefined()
      const writer = await persistence.open(child.sessionId, 'write')
      await writer.close()
      await controller.close(sessionId)
    } finally {
      await host.dispose()
    }
  }, 60_000)
})
