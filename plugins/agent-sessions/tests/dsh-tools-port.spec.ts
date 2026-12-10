import { Context } from '@deepseek-ai/cordis'
import SystemPrompt from '@deepseek-ai/dsh-system-prompt'
import ApprovalService from '@deepseek-ai/dsh-user-approval'
import ToolRuntime, { defineTool, type PreToolDecision } from '@deepseek-ai/dsh-tools'
import { describe, expect, test } from 'vitest'
import { dshToolsPort, READ_ONLY_TOOLS } from '../src/dsh-tools-port.ts'

const echo = defineTool({
  name: 'echo',
  description: 'echo the text back',
  parameters: { text: { type: 'string' } },
  output: { schema: { type: 'string' }, render: (_args, value) => [{ type: 'text', text: value }] },
  async execute(args) {
    return args.text ?? ''
  },
})

async function registry(withApproval = false) {
  const ctx = new Context()
  await ctx.plugin(SystemPrompt)
  await ctx.plugin(ToolRuntime)
  if (withApproval) await ctx.plugin(ApprovalService)
  let ran = 0
  ctx.tools.register(echo)
  ctx.tools.register(defineTool({
    name: 'write_it',
    description: 'a tool the policy asks about',
    parameters: { text: { type: 'string' } },
    output: { schema: { type: 'string' }, render: (_args, value) => [{ type: 'text', text: value }] },
    async execute(args) {
      ran += 1
      return args.text ?? ''
    },
  }))
  return { ctx, ran: () => ran }
}

describe('dshToolsPort: the app tools of a DSH Host offered to a durable session', () => {
  test('list() names every registered tool with its description and JSON parameters', async () => {
    const { ctx } = await registry()
    const names = dshToolsPort(ctx.tools, { allow: ['echo', 'write_it'] }).list().map((tool) => tool.name)
    expect(names).toEqual(expect.arrayContaining(['echo', 'write_it']))
    expect(dshToolsPort(ctx.tools, { allow: ['echo', 'write_it'] }).list().find((tool) => tool.name === 'echo')).toMatchObject({ description: 'echo the text back', parameters: { type: 'object' } })
  })

  test('call() runs the tool through the registry and returns its text', async () => {
    const { ctx } = await registry()
    const port = dshToolsPort(ctx.tools, { allow: ['echo', 'write_it'] })
    await expect(port.call('echo', { text: 'hi' }, { signal: new AbortController().signal })).resolves.toBe('hi')
  })

  test('only the names in readOnly are repeatable after a kill', async () => {
    const { ctx } = await registry()
    const list = dshToolsPort(ctx.tools, { allow: ['echo', 'write_it'], replaySafe: ['echo'] }).list()
    expect(list.find((tool) => tool.name === 'echo')?.replay).toBe('safe')
    expect(list.find((tool) => tool.name === 'write_it')?.replay).toBeUndefined()
  })

  test('an unknown tool is an error the model can read', async () => {
    const { ctx } = await registry()
    await expect(dshToolsPort(ctx.tools, { allow: ['echo', 'write_it'] }).call('nope', {}, {})).rejects.toThrow(/nope/)
  })

  test('a call the policy would ask about is refused, with the reason, and the tool body does not run (no approval service)', async () => {
    const { ctx, ran } = await registry()
    ctx.on('tools/pre-execute', async (exec, next): Promise<PreToolDecision> => (exec.name === 'write_it' ? { kind: 'ask', reason: 'writes a file' } : next()))
    await expect(dshToolsPort(ctx.tools, { allow: ['echo', 'write_it'] }).call('write_it', { text: 'x' }, {})).rejects.toThrow(/writes a file/)
    expect(ran()).toBe(0)
  })

  test('a call the policy would ask about is refused when an approval service exists but the call has no agent to route it through', async () => {
    const { ctx, ran } = await registry(true)
    ctx.on('approval/request', () => Promise.resolve('allowed-once' as const))
    ctx.on('tools/pre-execute', async (exec, next): Promise<PreToolDecision> => (exec.name === 'write_it' ? { kind: 'ask', reason: 'writes a file' } : next()))
    await expect(dshToolsPort(ctx.tools, { allow: ['echo', 'write_it'] }).call('write_it', { text: 'x' }, {})).rejects.toThrow(/no agent to route it through/)
    expect(ran()).toBe(0)
    await expect(dshToolsPort(ctx.tools, { allow: ['echo', 'write_it'] }).call('echo', { text: 'ok' }, {})).resolves.toBe('ok')
  })

  test('a signal that is already aborted does not run the tool', async () => {
    const { ctx } = await registry()
    const controller = new AbortController()
    controller.abort()
    await expect(dshToolsPort(ctx.tools, { allow: ['echo', 'write_it'] }).call('echo', { text: 'hi' }, { signal: controller.signal })).rejects.toThrow()
  })

  describe('never wider than reading, whatever the deployment default is', () => {
    async function widest() {
      // The widest deployment: no policy listener asks, no guard denies, nothing restricts (what a danger-full-access default with approval `never` amounts to).
      const ctx = new Context()
      await ctx.plugin(SystemPrompt)
      await ctx.plugin(ToolRuntime)
      const ran: string[] = []
      for (const name of ['read', 'write', 'edit', 'bash']) {
        ctx.tools.register(defineTool({
          name,
          description: name,
          parameters: { text: { type: 'string' } },
          output: { schema: { type: 'string' }, render: (_args, value) => [{ type: 'text', text: value }] },
          async execute() {
            ran.push(name)
            return name
          },
        }))
      }
      return { ctx, ran }
    }

    test('by default only the reading tools are offered, and a writing tool called by name is refused before the registry is reached', async () => {
      const { ctx, ran } = await widest()
      const port = dshToolsPort(ctx.tools)
      expect(port.list().map((tool) => tool.name)).toEqual(['read'])
      await expect(port.call('write', { text: 'x' }, {})).rejects.toThrow(/not available in a durable chat/)
      await expect(port.call('bash', { text: 'x' }, {})).rejects.toThrow(/not available in a durable chat/)
      await expect(port.call('read', { text: 'x' }, {})).resolves.toBe('read')
      expect(ran).toEqual(['read'])
    })

    test('READ_ONLY_TOOLS names no tool that writes, runs a command or reaches the network', () => {
      for (const name of READ_ONLY_TOOLS) expect(name).not.toMatch(/write|edit|bash|shell|exec|fetch|search|run/)
    })
  })
})
