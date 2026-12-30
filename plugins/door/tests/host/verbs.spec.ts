/**
 * One verb list (spec 049 slice 13): the same verbs in the CLI, over MCP and in the built-in chat. The gate is the first test: it lists
 * the verbs from each face of a running app and compares them.
 */

import { afterEach, describe, expect, it } from 'vitest'
import { parseInvocation } from '../../src/cli/acryl.ts'
import { readDoorFile } from '../../src/host/door-file.ts'
import { chatToolName, isDoorToolName, VERBS, type Verb } from '../../src/host/verbs.ts'
import * as door from '../../src/index.ts'
import { operator, removeFolders, runCommand, startApp, until, type Running } from '../harness.ts'

const apps: Running[] = []
afterEach(async () => {
  while (apps.length > 0) await apps.pop()?.close()
  removeFolders()
})

/** The `tools` registry as acrylblends' `agent` plugin provides it: what the built-in chat's agent reads. */
function toolsRegistry() {
  const table = new Map<string, { description: string; run(input: unknown): unknown }>()
  return {
    register(name: string, tool: { description: string; run(input: unknown): unknown }) {
      if (table.has(name)) throw new Error(`tool "${name}" is already registered`)
      table.set(name, tool)
      return () => void table.delete(name)
    },
    list: () => [...table.entries()].map(([name, tool]) => ({ name, description: tool.description })),
    async call(name: string, input: unknown) {
      const tool = table.get(name)
      if (tool === undefined) throw new Error(`unknown tool "${name}"`)
      return await tool.run(input)
    },
  }
}

async function app(options: Parameters<typeof startApp>[0] = {}): Promise<Running & { tools: ReturnType<typeof toolsRegistry> }> {
  const tools = toolsRegistry()
  tools.register('add', { description: 'adds two numbers', run: () => 0 })
  const running = await startApp({ ...options, services: { tools, ...options.services } })
  apps.push(running)
  return { ...running, tools }
}

/** One MCP request to the running app, with the secret from its folder. */
/** `secret: null` sends no authorization header. */
async function mcp(running: Running, body: unknown, secret: string | null | undefined = readDoorFile(running.root)?.secret): Promise<Response> {
  return fetch(`${running.origin}/api/acryl-door/mcp`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...(secret === null || secret === undefined ? {} : { authorization: `Bearer ${secret}` }) },
    body: JSON.stringify(body),
  })
}

async function mcpCall(running: Running, name: string, args: unknown = {}): Promise<{ content: Array<{ text: string }>; isError: boolean }> {
  const response = await mcp(running, { jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name, arguments: args } })
  return ((await response.json()) as { result: { content: Array<{ text: string }>; isError: boolean } }).result
}

/** The CLI form of each verb, as an agent types it after `acryl`. */
const CLI_FORMS: Readonly<Record<Verb, readonly string[]>> = {
  'brief': ['brief'],
  'look': ['look'],
  'act': ['act', 'click', '--ref', '1.1'],
  'frame': ['frame', 'close', 'left'],
  'plugin-list': ['plugin', 'list'],
  'plugin-add': ['plugin', 'add', 'plugins/pomodoro'],
  'plugin-pull': ['plugin', 'pull', 'github:someone/pomodoro@0.1.0'],
  'plugin-publish': ['plugin', 'publish', 'pomodoro', '--owner', 'inboxxobni'],
  'plugin-remove': ['plugin', 'remove', 'pomodoro'],
  'plugin-reload': ['plugin', 'reload'],
  'tool-list': ['tool', 'list'],
  'tool-call': ['tool', 'call', '--tool', 'add'],
  'window-list': ['window', 'list'],
  'window-open': ['window', 'open', '--path', '/settings'],
  'window-focus': ['window', 'focus', '--id', '2'],
  'window-close': ['window', 'close', '--id', '2'],
  'window-resize': ['window', 'resize', '--id', '2', '--width', '900', '--height', '640'],
  'menu-list': ['menu', 'list'],
  'menu-click': ['menu', 'click', '--path', 'File>New Note'],
}

describe('one verb list', () => {
  it('offers the same verbs in the CLI, over MCP and in the built-in chat', async () => {
    const running = await app()

    // The CLI: what the folder's own command lists, and a command line for every one of them.
    const listed = await runCommand(running.root, ['verbs', '--json'], { cwd: running.root })
    expect(listed, listed.err).toMatchObject({ code: 0 })
    const cli = JSON.parse(listed.out) as string[]
    expect(Object.keys(CLI_FORMS).map(verb => parseInvocation(CLI_FORMS[verb as Verb]).verb)).toEqual(Object.keys(CLI_FORMS))

    // MCP: initialize, then the tool list.
    const init = await mcp(running, { jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'test', version: '1' } } })
    expect(await init.json()).toMatchObject({ result: { protocolVersion: '2025-06-18', serverInfo: { name: 'acryl-door' } } })
    const list = await mcp(running, { jsonrpc: '2.0', id: 2, method: 'tools/list' })
    const mcpTools = ((await list.json()) as { result: { tools: Array<{ name: string; inputSchema: { type: string } }> } }).result.tools
    expect(mcpTools.every(tool => tool.inputSchema.type === 'object')).toBe(true)

    // The built-in chat: the door's tools in the registry its agent reads, by verb.
    const chat = running.tools.list().filter(tool => isDoorToolName(tool.name)).map(tool => VERBS.find(verb => chatToolName(verb) === tool.name))

    expect(cli).toEqual([...VERBS])
    expect(mcpTools.map(tool => tool.name)).toEqual([...VERBS])
    expect(chat).toEqual([...VERBS])
    expect(Object.keys(CLI_FORMS)).toEqual([...VERBS])
    // The verbs the spec names are all there.
    expect(VERBS).toEqual(expect.arrayContaining(['brief', 'look', 'act', 'plugin-add', 'plugin-remove', 'plugin-reload']))
    // The app's own tool is still there, beside them.
    expect(running.tools.list().map(tool => tool.name)).toContain('add')
  })

  it('answers a verb with the same text on every face', async () => {
    const running = await app()
    const cli = await operator(running.root, ['brief'])
    expect(cli.code).toBe(0)
    const overMcp = await mcpCall(running, 'brief')
    expect(overMcp.isError).toBe(false)
    const inChat = await running.tools.call(chatToolName('brief'), {})
    expect(overMcp.content[0]?.text).toBe(cli.out.trimEnd())
    expect(inChat).toBe(cli.out.trimEnd())
    expect(inChat).toContain(`App demo in ${running.root}.`)
  })

  it('fails a verb with the same code on every face', async () => {
    // No extensions service: the plugin verbs are unavailable.
    const running = await app()
    const cli = await operator(running.root, ['plugin', 'list'])
    expect(cli.code).toBe(1)
    expect(cli.err).toMatch(/^unavailable: /u)
    const overMcp = await mcpCall(running, 'plugin-list')
    expect(overMcp.isError).toBe(true)
    expect(overMcp.content[0]?.text).toBe(cli.err.trimEnd())
    await expect(running.tools.call(chatToolName('plugin-list'), {})).rejects.toThrow(cli.err.trimEnd())
    // An invalid argument too.
    const invalid = await mcpCall(running, 'act', {})
    expect(invalid).toMatchObject({ isError: true, content: [{ text: expect.stringMatching(/^invalid: /u) as string }] })
  })

  it('takes its tools out of the registry when the door stops, and puts them back when it starts again', async () => {
    const running = await app()
    const doorTools = (): number => running.tools.list().filter(tool => isDoorToolName(tool.name)).length
    expect(doorTools()).toBe(VERBS.length)
    let fiber = running.doorFiber
    for (let cycle = 0; cycle < 3; cycle += 1) {
      await fiber.dispose()
      expect(running.tools.list().map(tool => tool.name)).toEqual(['add'])
      fiber = running.ctx.plugin(door, {})
      await until(() => doorTools() === VERBS.length, 'the door tools back in the registry')
    }
    expect(running.tools.list()).toHaveLength(VERBS.length + 1)
  })

  it('will not offer its own verbs as app tools', () => {
    expect(() => door.Config({ tools: { expose: ['door_brief'] } })).toThrow()
    expect(door.Config({ tools: { expose: ['add'] } })).toMatchObject({ tools: { expose: ['add'] } })
  })
})

describe('verbs only when something provides them', () => {
  it('a CORE app lists 11 tools (no frame, window or menu verbs); a full app keeps all 19', async () => {
    const core = await app({ core: true })
    const coreList = await mcp(core, { jsonrpc: '2.0', id: 2, method: 'tools/list' })
    const coreNames = ((await coreList.json()) as { result: { tools: Array<{ name: string }> } }).result.tools.map(tool => tool.name)
    const coreVerbs = VERBS.filter(verb => verb !== 'frame' && !verb.startsWith('window-') && !verb.startsWith('menu-'))
    expect(coreVerbs).toHaveLength(11)
    expect(coreNames).toEqual(coreVerbs)
    const cli = JSON.parse((await runCommand(core.root, ['verbs', '--json'], { cwd: core.root })).out) as string[]
    expect(cli).toEqual(coreVerbs)
    const chat = core.tools.list().filter(tool => isDoorToolName(tool.name)).map(tool => VERBS.find(verb => chatToolName(verb) === tool.name))
    expect(chat).toEqual(coreVerbs)

    const full = await app()
    const fullList = await mcp(full, { jsonrpc: '2.0', id: 2, method: 'tools/list' })
    const fullNames = ((await fullList.json()) as { result: { tools: Array<{ name: string }> } }).result.tools.map(tool => tool.name)
    expect(fullNames).toEqual([...VERBS])
  })
})

describe('the MCP route', () => {
  it('needs this run\'s secret, answers a notification with 202, and names an unknown tool', async () => {
    const running = await app()
    expect((await mcp(running, { jsonrpc: '2.0', id: 1, method: 'tools/list' }, 'wrong')).status).toBe(403)
    expect((await mcp(running, { jsonrpc: '2.0', id: 1, method: 'tools/list' }, null)).status).toBe(403)
    expect((await mcp(running, { jsonrpc: '2.0', method: 'notifications/initialized' })).status).toBe(202)
    const unknown = await mcp(running, { jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'shell', arguments: {} } })
    expect(await unknown.json()).toMatchObject({ id: 3, error: { code: -32602, message: expect.stringContaining('brief, look, act') as string } })
    const batch = await mcp(running, [{ jsonrpc: '2.0', id: 4, method: 'ping' }, { jsonrpc: '2.0', id: 5, method: 'nope' }])
    expect(await batch.json()).toMatchObject([{ id: 4, result: {} }, { id: 5, error: { code: -32601 } }])
  })
})

describe('plugin pull on the command line', () => {
  it('takes one source, or a list with --from, never both', () => {
    expect(parseInvocation(['plugin', 'pull', 'github:a/b@0.1.0']).args).toEqual({ source: 'github:a/b@0.1.0' })
    expect(parseInvocation(['plugin', 'pull', '--from', 'group.txt']).args).toEqual({ from: 'group.txt' })
    expect(parseInvocation(['plugin', 'pull', '--from', 'https://gist.githubusercontent.com/a/b/raw/group.txt'])).toMatchObject({ verb: 'plugin-pull', args: { from: 'https://gist.githubusercontent.com/a/b/raw/group.txt' } })
    expect(() => parseInvocation(['plugin', 'pull', 'github:a/b', '--from', 'group.txt'])).toThrow(/not both/)
    expect(() => parseInvocation(['plugin', 'pull'])).toThrow(/needs a source.*--from <list>/)
    expect(() => parseInvocation(['plugin', 'pull', '--from'])).toThrow(/--from needs a value/)
  })
})

/** DSH 0.3's registry as the ACRYL chat's agent reads it (`ctx.tools`): one definition object, refused without an output render, listed by `getAll()`. */
function dshToolsRegistry() {
  const table = new Map<string, { description: string; output: { render(args: unknown, value: unknown): unknown }; execute(args: unknown, exec: { signal?: AbortSignal }): Promise<unknown> }>()
  return {
    register(definition: { name: string; description: string; output?: { render?: unknown }; execute(args: unknown, exec: { signal?: AbortSignal }): Promise<unknown> }) {
      if (typeof definition !== 'object' || typeof definition.output?.render !== 'function') throw new TypeError(`tool "${String((definition as { name?: string }).name)}" must declare output { schema, render, presentationMeta? }`)
      if (table.has(definition.name)) throw new Error(`tool "${definition.name}" is already registered`)
      table.set(definition.name, definition as never)
      return () => void table.delete(definition.name)
    },
    getAll: () => [...table.entries()].map(([name, tool]) => ({ name, description: tool.description })),
    async execute(name: string, args: unknown) {
      const tool = table.get(name)
      if (tool === undefined) throw new Error(`unknown tool "${name}"`)
      return tool.output.render(args, await tool.execute(args, { signal: new AbortController().signal }))
    },
  }
}

describe("the ACRYL chat's registry (DSH's)", () => {
  it('holds every verb as a door tool that answers what the terminal command answers (spec 051 T022)', async () => {
    const tools = dshToolsRegistry()
    const running = await startApp({ services: { tools } })
    apps.push(running)
    await until(() => tools.getAll().filter(tool => isDoorToolName(tool.name)).length === VERBS.length, "the door tools in DSH's registry")
    const cli = await operator(running.root, ['brief'])
    expect(cli.code).toBe(0)
    expect(await tools.execute(chatToolName('brief'), {})).toEqual([{ type: 'text', text: cli.out.trimEnd() }])
    // The door's own tool list reads the same registry instead of failing.
    const listed = await operator(running.root, ['tool', 'list'])
    expect(listed.code, listed.err).toBe(0)
  })
})

describe('the frame verb', () => {
  it('reads the frame forms from the terminal', () => {
    expect(parseInvocation(['frame']).args).toEqual({ action: 'state' })
    expect(parseInvocation(['frame', 'close', 'left']).args).toEqual({ action: 'close', panel: 'left' })
    expect(parseInvocation(['frame', 'toggle', 'right']).args).toEqual({ action: 'toggle', panel: 'right' })
    expect(parseInvocation(['frame', 'settings', 'Share']).args).toEqual({ action: 'settings', section: 'Share' })
    expect(parseInvocation(['frame', 'preview']).args).toEqual({ action: 'preview' })
    expect(() => parseInvocation(['frame', 'close'])).toThrow('needs left')
    expect(() => parseInvocation(['frame', 'shrink'])).toThrow('frame needs')
  })
})
