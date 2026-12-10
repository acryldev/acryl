/**
 * The app's DSH tool registry (`ctx.tools`: `schemas()` and `execute()`) offered to a durable session as the `list()` and `call()` it reads.
 *
 * A call runs with no agent. DSH then answers every policy decision that would ask a person ("this tool needs approval") with a refusal naming the
 * tool ("requires approval, but the call has no agent to route it through"). That alone is not a limit: a deployment whose default is the widest
 * (no policy asks) would let an agentless call write. So the port itself offers and runs only the tools named in `allow`, by default the reading
 * tools, until a durable chat carries the person's permission mode and an approval prompt (specs/001 T102 design).
 */

/** The DSH tools that only read the workspace. No writing, no command, no network. */
export const READ_ONLY_TOOLS: readonly string[] = ['read', 'read_image', 'glob', 'grep']

/** What the port reads of a tool outcome: failure or success, and its content blocks (DSH's `ToolExecutionResult`, without importing DSH). */
export interface ToolOutcome {
  readonly isError: boolean
  readonly content: ReadonlyArray<{ readonly type: string; readonly text?: string }>
}

/** What the port reads of DSH's registry. Structural, so a test can hand it a registry without mounting DSH. */
export interface DshTools {
  schemas(): ReadonlyArray<{ readonly name: string; readonly description: string; readonly parameters: Record<string, unknown> }>
  execute(exec: { readonly callId: string; readonly name: string; readonly arguments: unknown; readonly signal: AbortSignal }): Promise<ToolOutcome>
}

/** The port durable's tool bridge reads (`@acryldev/durable/plugin` `ToolsPort`). */
export interface DurableToolsPort {
  list(): ReadonlyArray<{ readonly name: string; readonly description: string; readonly parameters: Readonly<Record<string, unknown>>; readonly replay?: 'safe' | 'unsafe' }>
  call(name: string, input: unknown, options?: { readonly signal?: AbortSignal; readonly requestId?: string }): Promise<unknown>
}

export interface DshToolsPortOptions {
  /** The tools a durable chat may use. Default {@link READ_ONLY_TOOLS}. Naming a writing tool here is an explicit decision of the app, not a default. */
  readonly allow?: readonly string[]
  /** Tools that may run again after a kill (reading tools). Every other tool is not run again: the model is told it was interrupted. */
  readonly replaySafe?: readonly string[]
}

const textOf = (content: ToolOutcome['content']): string =>
  content.map((block) => (block.type === 'text' ? (block.text ?? '') : `[${block.type}]`)).join('\n')

let counter = 0

export function dshToolsPort(tools: DshTools, options: DshToolsPortOptions = {}): DurableToolsPort {
  const replaySafe = new Set(options.replaySafe ?? [])
  const allowed = new Set(options.allow ?? READ_ONLY_TOOLS)
  return {
    list: () => tools.schemas().filter((schema) => allowed.has(schema.name)).map((schema) => ({
      name: schema.name,
      description: schema.description,
      parameters: schema.parameters,
      ...(replaySafe.has(schema.name) ? { replay: 'safe' as const } : {}),
    })),
    async call(name, input, callOptions = {}) {
      if (!allowed.has(name)) throw new Error(`the tool "${name}" is not available in a durable chat`)
      counter += 1
      const result = await tools.execute({
        // DSH brands this id; it is a string at runtime and only has to be unique in this process.
        callId: `durable-${process.pid}-${counter}`,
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
