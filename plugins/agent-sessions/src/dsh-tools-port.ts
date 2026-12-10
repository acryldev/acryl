/**
 * The app's DSH tool registry (`ctx.tools`: `schemas()` and `execute()`) offered to a durable session as the `list()` and `call()` it reads.
 *
 * A call runs with no agent. DSH then answers every policy decision that would ask a person ("this tool needs approval") with a refusal naming the
 * tool ("requires approval, but the call has no agent to route it through"), and its sandbox policy uses the deployment default mode. A durable chat
 * therefore never runs a tool that DSH's own chat would have paused for, and it needs no approval prompt of its own in this step.
 */

import type { ToolDefinition, ToolExecutionResult } from '@deepseek-ai/dsh-tools'

/** What the port reads of DSH's registry. Structural, so a test can hand it a registry without mounting DSH. */
export interface DshTools {
  schemas(): ReadonlyArray<{ readonly name: string; readonly description: string; readonly parameters: Record<string, unknown> }>
  execute(exec: { readonly callId: ToolDefinition['name'] & string; readonly name: string; readonly arguments: unknown; readonly signal: AbortSignal }): Promise<ToolExecutionResult>
}

/** The port durable's tool bridge reads (`@acryldev/durable/plugin` `ToolsPort`). */
export interface DurableToolsPort {
  list(): ReadonlyArray<{ readonly name: string; readonly description: string; readonly parameters: Readonly<Record<string, unknown>>; readonly replay?: 'safe' | 'unsafe' }>
  call(name: string, input: unknown, options?: { readonly signal?: AbortSignal; readonly requestId?: string }): Promise<unknown>
}

export interface DshToolsPortOptions {
  /** Tools that may run again after a kill (reading tools). Every other tool is not run again: the model is told it was interrupted. */
  readonly replaySafe?: readonly string[]
}

const textOf = (content: ToolExecutionResult['content']): string =>
  content.map((block) => (block.type === 'text' ? block.text : `[${block.type}]`)).join('\n')

let counter = 0

export function dshToolsPort(tools: DshTools, options: DshToolsPortOptions = {}): DurableToolsPort {
  const replaySafe = new Set(options.replaySafe ?? [])
  return {
    list: () => tools.schemas().map((schema) => ({
      name: schema.name,
      description: schema.description,
      parameters: schema.parameters,
      ...(replaySafe.has(schema.name) ? { replay: 'safe' as const } : {}),
    })),
    async call(name, input, callOptions = {}) {
      counter += 1
      const result = await tools.execute({
        // The brand is a string at runtime; the id only has to be unique in this process.
        callId: `durable-${process.pid}-${counter}` as DshTools['execute'] extends (exec: infer E) => unknown ? (E extends { callId: infer C } ? C : never) : never,
        name,
        arguments: input,
        signal: callOptions.signal ?? new AbortController().signal,
      })
      const text = textOf(result.content)
      if (result.isError) throw new Error(text)
      return text
    },
  }
}
