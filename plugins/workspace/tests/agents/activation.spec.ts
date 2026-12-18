import { existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readlinkSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import {
  AGENT_MCP_TOKEN_ENV, AgentActivation, activationNote, ensureClaudeInstructions, modelProxyRoot, type AgentActivationOptions,
} from '../../src/agents/activation.ts'
import { AgentCatalog } from '../../src/agents/catalog.ts'
import { AgentSettings } from '../../src/agents/settings.ts'

const MCP = { url: 'http://127.0.0.1:43210/api/acryl-agent-control/mcp', secret: 'run-secret' }
const BOX_ENV = { DEEPSEEK_BASE_URL: 'https://webboxes.ai/api/boxes/model/anthropic', DEEPSEEK_API_KEY: 'wbm_box_token' }
const roots: string[] = []

function temp(): string {
  const root = mkdtempSync(join(tmpdir(), 'acryl-agent-activation-'))
  roots.push(root)
  return root
}

function appFolder(): string {
  const root = temp()
  const app = join(root, 'app')
  mkdirSync(join(app, '.agents', 'skills', 'acryl-app'), { recursive: true })
  writeFileSync(join(app, 'AGENTS.md'), '# App guide\n')
  writeFileSync(join(app, '.agents', 'skills', 'acryl-app', 'SKILL.md'), '# Skill\n')
  return app
}

function activation(root: string, over: Partial<AgentActivationOptions> = {}) {
  return new AgentActivation({
    appHome: join(root, 'app-home'),
    env: { HOME: join(root, 'home'), ...BOX_ENV },
    mcp: () => MCP,
    ...over,
  })
}

afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true })
})

describe('the box model proxy note', () => {
  it('reads the root from the box base and says how each agent gets its model', () => {
    expect(modelProxyRoot({ DEEPSEEK_BASE_URL: 'https://webboxes.ai/api/boxes/model/anthropic' })).toBe('https://webboxes.ai/api/boxes/model')
    expect(modelProxyRoot({ DEEPSEEK_BASE_URL: 'https://example.test/model/' })).toBe('https://example.test/model')
    expect(modelProxyRoot({})).toBeUndefined()
    expect(activationNote('claude', BOX_ENV)).toBe('Sign in inside the box.')
    expect(activationNote('codex', BOX_ENV)).toBe('Sign in inside the box.')
    expect(activationNote('opencode', BOX_ENV)).toBe('Uses the box model proxy.')
    expect(activationNote('pi', BOX_ENV)).toBe('Uses the box model proxy.')
    expect(activationNote('claude', {})).toBe('Sign in with your own account.')
    expect(activationNote('goose', BOX_ENV)).toBeNull()
  })

  it('shows the note on Settings > Agents rows from the Host view', async () => {
    const store = { text: null as string | null, read: async () => store.text, write: async (text: string) => { store.text = text } }
    const catalog = new AgentCatalog({ read: async () => null, write: async () => {} }, async () => false)
    const settings = new AgentSettings(store, catalog, async () => false, BOX_ENV)
    const view = await settings.view()
    expect(view.agents.find(entry => entry.id === 'claude')?.activationNote).toBe('Sign in inside the box.')
    expect(view.agents.find(entry => entry.id === 'opencode')?.activationNote).toBe('Uses the box model proxy.')
    expect(view.agents.find(entry => entry.id === 'goose')?.activationNote).toBeNull()
  })
})

describe('Claude instruction pointers', () => {
  it('writes the pointer and links the skills folder when they are missing', async () => {
    const app = appFolder()
    await ensureClaudeInstructions(app)
    expect(readFileSync(join(app, 'CLAUDE.md'), 'utf8')).toBe('@AGENTS.md\n')
    expect(lstatSync(join(app, '.claude', 'skills')).isSymbolicLink()).toBe(true)
    if (process.platform !== 'win32') expect(readlinkSync(join(app, '.claude', 'skills'))).toBe(join('..', '.agents', 'skills'))
    expect(readFileSync(join(app, '.claude', 'skills', 'acryl-app', 'SKILL.md'), 'utf8')).toBe('# Skill\n')
  })

  it('never overwrites a user-edited CLAUDE.md, but replaces the old generated duplicate with the pointer', async () => {
    const edited = appFolder()
    writeFileSync(join(edited, 'CLAUDE.md'), '# My own Claude instructions\n')
    await ensureClaudeInstructions(edited)
    expect(readFileSync(join(edited, 'CLAUDE.md'), 'utf8')).toBe('# My own Claude instructions\n')
    const duplicate = appFolder()
    writeFileSync(join(duplicate, 'CLAUDE.md'), '# App guide\n')
    await ensureClaudeInstructions(duplicate)
    expect(readFileSync(join(duplicate, 'CLAUDE.md'), 'utf8')).toBe('@AGENTS.md\n')
  })

  it('leaves an existing .claude/skills folder alone', async () => {
    const app = appFolder()
    mkdirSync(join(app, '.claude', 'skills', 'mine'), { recursive: true })
    writeFileSync(join(app, '.claude', 'skills', 'mine', 'SKILL.md'), '# Mine\n')
    await ensureClaudeInstructions(app)
    expect(lstatSync(join(app, '.claude', 'skills')).isSymbolicLink()).toBe(false)
    expect(readFileSync(join(app, '.claude', 'skills', 'mine', 'SKILL.md'), 'utf8')).toBe('# Mine\n')
  })
})

describe('starting the four acceptance agents in an app folder', () => {
  it('gives Claude Code a private MCP config path, the allowed tool, and the CLAUDE.md pointer', async () => {
    const root = temp()
    const app = appFolder()
    const result = await activation(root).activate('claude', app)
    const configPath = join(root, 'app-home', 'agent-activation', 'claude-mcp.json')
    expect(result).toEqual({ args: ['--mcp-config', configPath, '--allowedTools', 'mcp__acryl'], env: {} })
    expect(JSON.parse(readFileSync(configPath, 'utf8'))).toEqual({
      mcpServers: { acryl: { type: 'http', url: MCP.url, headers: { Authorization: `Bearer ${MCP.secret}` } } },
    })
    if (process.platform !== 'win32') expect(statSync(configPath).mode & 0o777).toBe(0o600)
    expect(readFileSync(join(app, 'CLAUDE.md'), 'utf8')).toBe('@AGENTS.md\n')
  })

  it('gives Codex a private profile with the bearer token env variable, and never writes the secret into it', async () => {
    const root = temp()
    const codexHome = join(root, 'codex-home')
    const result = await activation(root, { env: { HOME: join(root, 'home'), CODEX_HOME: codexHome, ...BOX_ENV } }).activate('codex', appFolder())
    expect(result).toEqual({ args: ['--profile', 'acryl-activation'], env: { [AGENT_MCP_TOKEN_ENV]: MCP.secret } })
    const path = join(codexHome, 'acryl-activation.config.toml')
    const text = readFileSync(path, 'utf8')
    expect(text).toContain(`url = ${JSON.stringify(MCP.url)}`)
    expect(text).toContain(`bearer_token_env_var = "${AGENT_MCP_TOKEN_ENV}"`)
    expect(text).not.toContain(MCP.secret)
    if (process.platform !== 'win32') expect(statSync(path).mode & 0o777).toBe(0o600)
  })

  it('merges ACRYL into Pi\'s mcp.json, keeps the other servers, and expands the token from the launch env', async () => {
    const root = temp()
    const agentDir = join(root, 'pi-agent')
    mkdirSync(agentDir, { recursive: true })
    writeFileSync(join(agentDir, 'mcp.json'), JSON.stringify({ mcpServers: { other: { command: 'other-mcp' } } }))
    const result = await activation(root, { env: { HOME: join(root, 'home'), PI_CODING_AGENT_DIR: agentDir, ...BOX_ENV } }).activate('pi', appFolder())
    expect(result).toEqual({ args: [], env: { [AGENT_MCP_TOKEN_ENV]: MCP.secret } })
    const config = JSON.parse(readFileSync(join(agentDir, 'mcp.json'), 'utf8')) as { mcpServers: Record<string, unknown> }
    expect(config.mcpServers.other).toEqual({ command: 'other-mcp' })
    expect(config.mcpServers.acryl).toEqual({ url: MCP.url, headers: { Authorization: `Bearer \${` + AGENT_MCP_TOKEN_ENV + '}' } })
    expect(JSON.stringify(config)).not.toContain(MCP.secret)
    if (process.platform !== 'win32') expect(statSync(join(agentDir, 'mcp.json')).mode & 0o777).toBe(0o600)
  })

  it('leaves a malformed Pi mcp.json untouched and reports it', async () => {
    const root = temp()
    const agentDir = join(root, 'pi-agent')
    mkdirSync(agentDir, { recursive: true })
    writeFileSync(join(agentDir, 'mcp.json'), '{not json')
    const reported: unknown[] = []
    const result = await activation(root, { env: { HOME: join(root, 'home'), PI_CODING_AGENT_DIR: agentDir }, report: cause => { reported.push(cause) } }).activate('pi', appFolder())
    expect(result).toBeUndefined()
    expect(readFileSync(join(agentDir, 'mcp.json'), 'utf8')).toBe('{not json')
    expect(reported).toHaveLength(1)
  })

  it('writes one private OpenCode config with MCP and the box model proxy, passed through OPENCODE_CONFIG', async () => {
    const root = temp()
    const result = await activation(root).activate('opencode', appFolder())
    const configPath = join(root, 'app-home', 'agent-activation', 'opencode.json')
    const tempDir = join(root, 'app-home', 'agent-activation', 'tmp')
    expect(result).toEqual({ args: [], env: { OPENCODE_CONFIG: configPath, TMPDIR: tempDir, BUN_TMPDIR: tempDir, [AGENT_MCP_TOKEN_ENV]: MCP.secret } })
    expect(existsSync(tempDir)).toBe(true)
    const text = readFileSync(configPath, 'utf8')
    const config = JSON.parse(text) as {
      mcp: unknown
      provider: { webbox: unknown }
      model: string
    }
    expect(config.mcp).toEqual({
      acryl: { type: 'remote', url: MCP.url, enabled: true, headers: { Authorization: `Bearer {env:${AGENT_MCP_TOKEN_ENV}}` } },
    })
    expect(config.provider.webbox).toMatchObject({
      npm: '@ai-sdk/openai-compatible',
      options: { baseURL: 'https://webboxes.ai/api/boxes/model/v1', apiKey: '{env:DEEPSEEK_API_KEY}' },
    })
    expect(config.model).toBe('webbox/deepseek-flash')
    expect(text).not.toContain(MCP.secret)
    if (process.platform !== 'win32') expect(statSync(configPath).mode & 0o777).toBe(0o600)
  })

  it('still writes the box model settings for OpenCode when no MCP gateway is up, and does nothing for other agents', async () => {
    const root = temp()
    const noMcp = activation(root, { mcp: () => undefined })
    const result = await noMcp.activate('opencode', appFolder())
    const tempDir = join(root, 'app-home', 'agent-activation', 'tmp')
    expect(result).toEqual({ args: [], env: { OPENCODE_CONFIG: join(root, 'app-home', 'agent-activation', 'opencode.json'), TMPDIR: tempDir, BUN_TMPDIR: tempDir } })
    const config = JSON.parse(readFileSync(join(root, 'app-home', 'agent-activation', 'opencode.json'), 'utf8')) as Record<string, unknown>
    expect(config.mcp).toBeUndefined()
    expect(config.model).toBe('webbox/deepseek-flash')
    expect(await noMcp.activate('claude', appFolder())).toBeUndefined()
    expect(await noMcp.activate('goose', appFolder())).toBeUndefined()
    expect(existsSync(join(root, 'app-home', 'agent-activation', 'claude-mcp.json'))).toBe(false)
  })
})
