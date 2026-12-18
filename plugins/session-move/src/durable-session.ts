/**
 * A move plan as a durable session file, and a durable session file as turns again.
 *
 * Writing goes through `@acryldev/durable`'s own API and nothing else: the recorded conversation is replayed into a fresh session by a scripted
 * model (each model message of the plan, in order) and by tools that answer with the recorded results (found by call id). The engine then writes
 * the entries, tasks and submissions itself, so the file is exactly what the engine writes for a run, with its own ids, and no code here knows its
 * tables. A tool's declared description and parameters are the ones the plan carries or, absent, generic ones; the box's own tools replace them
 * when the session next runs there.
 *
 * Timestamps in the file are the time of the move, not of the original conversation, and usage is zero: the local log keeps both.
 */

import { mkdirSync, rmSync } from 'node:fs'
import { dirname } from 'node:path'
import {
  createRegistry, defineExtension, defineTool, Harness, type ModelRef, type ToolRegistration,
} from '@acryldev/durable'
import { BACKGROUND_CONTEXT } from '@acryldev/durable/context'
import { createModels, fauxAssistantMessage, fauxProvider, fauxText, fauxThinking, fauxToolCall } from '@acryldev/durable/models'
import { openNodeSqliteStorage } from '@acryldev/durable/storage/sqlite/node'
import type { Block, MovePlan, PlannedResult, PlannedStep, PlannedTurn } from './plan.ts'

export interface WriteOptions {
  /** Where the session file goes. It must not exist: a move never overwrites a session. */
  readonly file: string
  /** The model the session continues with (the box's). The replay itself runs on a scripted model that is never stored as the session's model. */
  readonly model: ModelRef
}

export class MoveWriteError extends Error {
  override readonly name = 'MoveWriteError'
}

type OkPlan = Extract<MovePlan, { ok: true }>

const REPLAY_MODEL: ModelRef = { provider: 'faux', modelId: 'faux-1' }

function parseArguments(block: Extract<Block, { kind: 'toolCall' }>): Record<string, unknown> {
  let parsed: unknown
  try {
    parsed = JSON.parse(block.arguments)
  } catch {
    throw new MoveWriteError(`the arguments of the tool call ${block.id} (${block.name}) are not JSON`)
  }
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) throw new MoveWriteError(`the arguments of the tool call ${block.id} (${block.name}) are not an object`)
  return parsed as Record<string, unknown>
}

function toolsOf(plan: OkPlan): ToolRegistration[] {
  const recorded = new Map<string, Map<string, PlannedResult>>()
  for (const turn of plan.turns) {
    for (const step of turn.steps) {
      for (const block of step.blocks) if (block.kind === 'toolCall' && !recorded.has(block.name)) recorded.set(block.name, new Map())
      for (const result of step.results) {
        const call = turn.steps.flatMap((s) => s.blocks).find((b): b is Extract<Block, { kind: 'toolCall' }> => b.kind === 'toolCall' && b.id === result.callId)
        if (call !== undefined) recorded.get(call.name)?.set(result.callId, result)
      }
    }
  }
  return [...recorded].map(([name, results]) =>
    defineTool<object>({
      name,
      description: `${name} (recorded in the session that moved here)`,
      parameters: { type: 'object', additionalProperties: true },
      async execute(_args: unknown, api: { readonly callId: string }) {
        const result = results.get(api.callId)
        if (result === undefined) throw new MoveWriteError(`no recorded result for the tool call ${api.callId}`)
        return { output: [{ type: 'text', text: result.text }], isError: result.isError }
      },
    }),
  )
}

export async function writeDurableSession(plan: OkPlan, options: WriteOptions): Promise<void> {
  // Everything that can be refused is refused before a file exists.
  for (const turn of plan.turns) for (const step of turn.steps) for (const block of step.blocks) if (block.kind === 'toolCall') parseArguments(block)
  mkdirSync(dirname(options.file), { recursive: true })
  const faux = fauxProvider()
  const models = createModels()
  models.setProvider(faux.provider)
  const registry = createRegistry()
  registry.install(defineExtension({ name: 'replay', tools: toolsOf(plan) }))
  let harness: Awaited<ReturnType<typeof Harness.open>> | undefined
  try {
    harness = await Harness.open(await openNodeSqliteStorage(options.file), { models, registry }, BACKGROUND_CONTEXT)
    const root = await harness.root(BACKGROUND_CONTEXT, { agent: { model: REPLAY_MODEL } })
    for (const [index, turn] of plan.turns.entries()) {
      const responses: Array<ReturnType<typeof fauxAssistantMessage> | (() => ReturnType<typeof fauxAssistantMessage>)> = turn.steps.map((step) =>
        fauxAssistantMessage(
          step.blocks.map((block) => {
            if (block.kind === 'text') return fauxText(block.text)
            if (block.kind === 'reasoning') return fauxThinking(block.text)
            return fauxToolCall(block.name, parseArguments(block) as never, { id: block.id })
          }),
          { stopReason: step.blocks.some((block) => block.kind === 'toolCall') ? 'toolUse' : 'stop' },
        ))
      // A turn that stopped with the model still to answer ends the replay the way a stop does: the run is aborted when the engine asks the model
      // for the next step. The engine writes no entry for that, so the file ends at the last tool result, and nothing resumes by itself.
      // The abort is not awaited here: the run waits for this very call.
      if (turn.endsOpen) responses.push(() => { void root.abort(BACKGROUND_CONTEXT); return fauxAssistantMessage([], { stopReason: 'aborted' }) })
      faux.setResponses(responses)
      const submission = await root.submit({ type: 'input', requestId: `move-${index + 1}`, content: turn.input }, BACKGROUND_CONTEXT)
      await submission.wait(BACKGROUND_CONTEXT)
    }
    await root.configure({ model: options.model, extensions: null, tools: null }, BACKGROUND_CONTEXT)
    await harness.close(BACKGROUND_CONTEXT)
    harness = undefined
  } catch (error) {
    if (harness !== undefined) await harness.close(BACKGROUND_CONTEXT).catch(() => {})
    rmSync(options.file, { force: true })
    rmSync(`${options.file}-wal`, { force: true })
    rmSync(`${options.file}-shm`, { force: true })
    throw error
  }
}

interface Message {
  readonly role: string
  readonly content: unknown
  readonly toolCallId?: string
  readonly isError?: boolean
}

const textOf = (content: unknown): string =>
  typeof content === 'string' ? content : Array.isArray(content) ? content.map((part: { type?: string; text?: string }) => (part.type === 'text' ? (part.text ?? '') : '')).join('') : ''

/** The turns of a durable session file, read through the engine's own API (read only, so a session that a process is writing can be read). */
export async function readDurableTurns(file: string): Promise<PlannedTurn[]> {
  const harness = await Harness.open(await openNodeSqliteStorage(file), { models: createModels(), registry: createRegistry(), readOnly: true }, BACKGROUND_CONTEXT)
  try {
    const root = await harness.root(BACKGROUND_CONTEXT)
    const view = await root.context(BACKGROUND_CONTEXT)
    const turns: Array<{ input: string; steps: Array<{ blocks: Block[]; results: PlannedResult[] }> }> = []
    for (const message of view.messages as unknown as Message[]) {
      if (message.role === 'user') turns.push({ input: textOf(message.content), steps: [] })
      else if (message.role === 'assistant') {
        const blocks: Block[] = []
        for (const part of message.content as Array<Record<string, unknown>>) {
          if (part.type === 'text') blocks.push({ kind: 'text', text: String(part.text) })
          else if (part.type === 'thinking') blocks.push({ kind: 'reasoning', text: String(part.thinking) })
          else if (part.type === 'toolCall') blocks.push({ kind: 'toolCall', id: String(part.id), name: String(part.name), arguments: JSON.stringify(part.arguments) })
        }
        turns.at(-1)?.steps.push({ blocks, results: [] })
      } else if (message.role === 'toolResult') {
        turns.at(-1)?.steps.at(-1)?.results.push({ callId: String(message.toolCallId), text: textOf(message.content), isError: message.isError === true })
      }
    }
    return turns.map((turn): PlannedTurn => {
      const last = turn.steps.at(-1)
      // A file does not say a turn was stopped: one that ends with the model still to answer is open, any other is completed.
      const endsOpen = last === undefined || last.blocks.some((block) => block.kind === 'toolCall')
      return { input: turn.input, steps: turn.steps as PlannedStep[], endedBy: 'completed', endsOpen }
    })
  } finally {
    await harness.close(BACKGROUND_CONTEXT)
  }
}
