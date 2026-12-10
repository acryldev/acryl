import { Context } from '@deepseek-ai/cordis'
import SystemPrompt from '@deepseek-ai/dsh-system-prompt'
import ApprovalService from '@deepseek-ai/dsh-user-approval'
import ToolRuntime, { defineTool, type PreToolDecision } from '@deepseek-ai/dsh-tools'
import { describe, expect, test } from 'vitest'
import { dshToolsPort } from '../src/dsh-tools-port.ts'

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
    const names = dshToolsPort(ctx.tools).list().map((tool) => tool.name)
    expect(names).toEqual(expect.arrayContaining(['echo', 'write_it']))
    expect(dshToolsPort(ctx.tools).list().find((tool) => tool.name === 'echo')).toMatchObject({ description: 'echo the text back', parameters: { type: 'object' } })
  })

  test('call() runs the tool through the registry and returns its text', async () => {
    const { ctx } = await registry()
    const port = dshToolsPort(ctx.tools)
    await expect(port.call('echo', { text: 'hi' }, { signal: new AbortController().signal })).resolves.toBe('hi')
  })

  test('only the names in readOnly are repeatable after a kill', async () => {
    const { ctx } = await registry()
    const list = dshToolsPort(ctx.tools, { replaySafe: ['echo'] }).list()
    expect(list.find((tool) => tool.name === 'echo')?.replay).toBe('safe')
    expect(list.find((tool) => tool.name === 'write_it')?.replay).toBeUndefined()
  })

  test('an unknown tool is an error the model can read', async () => {
    const { ctx } = await registry()
    await expect(dshToolsPort(ctx.tools).call('nope', {}, {})).rejects.toThrow(/nope/)
  })

  test('a call the policy would ask about is refused, with the reason, and the tool body does not run (no approval service)', async () => {
    const { ctx, ran } = await registry()
    ctx.on('tools/pre-execute', async (exec, next): Promise<PreToolDecision> => (exec.name === 'write_it' ? { kind: 'ask', reason: 'writes a file' } : next()))
    await expect(dshToolsPort(ctx.tools).call('write_it', { text: 'x' }, {})).rejects.toThrow(/writes a file/)
    expect(ran()).toBe(0)
  })

  test('a call the policy would ask about is refused when an approval service exists but the call has no agent to route it through', async () => {
    const { ctx, ran } = await registry(true)
    ctx.on('approval/request', () => Promise.resolve('allowed-once' as const))
    ctx.on('tools/pre-execute', async (exec, next): Promise<PreToolDecision> => (exec.name === 'write_it' ? { kind: 'ask', reason: 'writes a file' } : next()))
    await expect(dshToolsPort(ctx.tools).call('write_it', { text: 'x' }, {})).rejects.toThrow(/no agent to route it through/)
    expect(ran()).toBe(0)
    await expect(dshToolsPort(ctx.tools).call('echo', { text: 'ok' }, {})).resolves.toBe('ok')
  })

  test('a signal that is already aborted does not run the tool', async () => {
    const { ctx } = await registry()
    const controller = new AbortController()
    controller.abort()
    await expect(dshToolsPort(ctx.tools).call('echo', { text: 'hi' }, { signal: controller.signal })).rejects.toThrow()
  })
})
