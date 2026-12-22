import { existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readlinkSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import JSON5 from 'json5'
import { parse as parseJsonc } from 'jsonc-parser'
import { parse } from 'yaml'
import {
  AGENT_MCP_TOKEN_ENV, AgentActivation, activationNote, ensureAiderInstructions, ensureClaudeInstructions, ensureCopilotInstructions,
  ensureGeminiInstructions, ensureQwenInstructions, modelProxyRoot, type AgentActivationOptions,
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
    expect(activationNote('gemini', BOX_ENV)).toBe('Sign in inside the box.')
    expect(activationNote('copilot', BOX_ENV)).toBe('Sign in inside the box.')
    expect(activationNote('amp', BOX_ENV)).toBe('Sign in inside the box.')
    expect(activationNote('droid', BOX_ENV)).toBe('Sign in inside the box.')
    expect(activationNote('aug', BOX_ENV)).toBe('Sign in inside the box.')
    expect(activationNote('aug', {})).toBe('Sign in with your own account.')
    expect(activationNote('qwen', BOX_ENV)).toBe('Uses the box model proxy.')
    expect(activationNote('aider', BOX_ENV)).toBe('Uses the box model proxy.')
    expect(activationNote('grok', BOX_ENV)).toBe('Uses the box model proxy.')
    expect(activationNote('mistral-vibe', BOX_ENV)).toBe('Uses the box model proxy.')
    expect(activationNote('crush', BOX_ENV)).toBe('Uses the box model proxy.')
    expect(activationNote('goose', BOX_ENV)).toBe('Uses the box model proxy.')
    expect(activationNote('cursor', BOX_ENV)).toBe('Sign in inside the box.')
    expect(activationNote('cursor', {})).toBe('Sign in with your own account.')
    expect(activationNote('kilo', BOX_ENV)).toBe('Uses the box model proxy.')
    expect(activationNote('kilo', {})).toBe('Uses your own model settings.')
    expect(activationNote('command-code', BOX_ENV)).toBe('Uses the box model proxy.')
    expect(activationNote('cline', BOX_ENV)).toBe('Uses the box model proxy.')
    expect(activationNote('continue', BOX_ENV)).toBe('Uses the box model proxy.')
    expect(activationNote('openclaw', BOX_ENV)).toBe('Uses the box model proxy.')
    expect(activationNote('kimi', BOX_ENV)).toBe('Uses the box model proxy.')
    expect(activationNote('omp', BOX_ENV)).toBe('Uses the box model proxy. The OMP full-screen TUI is near the 1 GiB box limit; headless mode is the reliable way.')
    expect(activationNote('mimo-code', BOX_ENV)).toBe('Uses the box model proxy. The MiMo Code full-screen TUI is near the 1 GiB box limit; headless mode is the reliable way.')
    expect(activationNote('kiro', BOX_ENV)).toBe('Sign in inside the box.')
    expect(activationNote('ante', BOX_ENV)).toBe('Uses the box model proxy.')
    expect(activationNote('devin', BOX_ENV)).toBe('Sign in inside the box.')
    expect(activationNote('antigravity', BOX_ENV)).toBe("Sign in inside the box. Its sign-in lives in ACRYL's private home, so an existing Antigravity sign-in on this machine is not reused.")
    expect(activationNote('autohand', BOX_ENV)).toBe('Sign in inside the box. Uses the box model proxy.')
    expect(activationNote('trae', BOX_ENV)).toBe("Sign in inside the box. Its sign-in lives in ACRYL's private home, so an existing Trae sign-in on this machine is not reused. The install is about 590 MiB on disk.")
    expect(activationNote('rovo', BOX_ENV)).toBeNull()
    expect(activationNote('command-code', {})).toBe('Uses your own model settings.')
    expect(activationNote('cline', {})).toBe('Uses your own model settings.')
    expect(activationNote('continue', {})).toBe('Uses your own model settings.')
    expect(activationNote('openclaw', {})).toBe('Uses your own model settings.')
    expect(activationNote('kimi', {})).toBe('Uses your own model settings.')
    expect(activationNote('omp', {})).toBe('Uses your own model settings. The OMP full-screen TUI is near the 1 GiB box limit; headless mode is the reliable way.')
    expect(activationNote('mimo-code', {})).toBe('Uses your own model settings. The MiMo Code full-screen TUI is near the 1 GiB box limit; headless mode is the reliable way.')
    expect(activationNote('kiro', {})).toBe('Sign in with your own account.')
    expect(activationNote('ante', {})).toBe('Uses your own model settings.')
    expect(activationNote('devin', {})).toBe('Sign in with your own account.')
    expect(activationNote('antigravity', {})).toBe("Sign in with your own account. Its sign-in lives in ACRYL's private home, so an existing Antigravity sign-in on this machine is not reused.")
    expect(activationNote('autohand', {})).toBe('Sign in with your own account. Uses your own model settings.')
    expect(activationNote('trae', {})).toBe("Sign in with your own account. Its sign-in lives in ACRYL's private home, so an existing Trae sign-in on this machine is not reused. The install is about 590 MiB on disk.")
    expect(activationNote('gemini', {})).toBe('Sign in with your own account.')
    expect(activationNote('qwen', {})).toBe('Uses your own model settings.')
    expect(activationNote('goose', {})).toBe('Uses your own model settings.')
    expect(activationNote('hermes', BOX_ENV)).toBeNull()
  })

  it('shows the note on Settings > Agents rows from the Host view', async () => {
    const store = { text: null as string | null, read: async () => store.text, write: async (text: string) => { store.text = text } }
    const catalog = new AgentCatalog({ read: async () => null, write: async () => {} }, async () => false)
    const settings = new AgentSettings(store, catalog, async () => false, BOX_ENV)
    const view = await settings.view()
    expect(view.agents.find(entry => entry.id === 'claude')?.activationNote).toBe('Sign in inside the box.')
    expect(view.agents.find(entry => entry.id === 'opencode')?.activationNote).toBe('Uses the box model proxy.')
    expect(view.agents.find(entry => entry.id === 'goose')?.activationNote).toBe('Uses the box model proxy.')
    expect(view.agents.find(entry => entry.id === 'cursor')?.activationNote).toBe('Sign in inside the box.')
    expect(view.agents.find(entry => entry.id === 'kilo')?.activationNote).toBe('Uses the box model proxy.')
    expect(view.agents.find(entry => entry.id === 'aug')?.activationNote).toBe('Sign in inside the box.')
    expect(view.agents.find(entry => entry.id === 'command-code')?.activationNote).toBe('Uses the box model proxy.')
    expect(view.agents.find(entry => entry.id === 'cline')?.activationNote).toBe('Uses the box model proxy.')
    expect(view.agents.find(entry => entry.id === 'continue')?.activationNote).toBe('Uses the box model proxy.')
    expect(view.agents.find(entry => entry.id === 'openclaw')?.activationNote).toBe('Uses the box model proxy.')
    expect(view.agents.find(entry => entry.id === 'kimi')?.activationNote).toBe('Uses the box model proxy.')
    expect(view.agents.find(entry => entry.id === 'omp')?.activationNote).toContain('The OMP full-screen TUI is near the 1 GiB box limit; headless mode is the reliable way.')
    expect(view.agents.find(entry => entry.id === 'mimo-code')?.activationNote).toContain('The MiMo Code full-screen TUI is near the 1 GiB box limit; headless mode is the reliable way.')
    expect(view.agents.find(entry => entry.id === 'kiro')?.activationNote).toBe('Sign in inside the box.')
    expect(view.agents.find(entry => entry.id === 'ante')?.activationNote).toBe('Uses the box model proxy.')
    expect(view.agents.find(entry => entry.id === 'devin')?.activationNote).toBe('Sign in inside the box.')
    expect(view.agents.find(entry => entry.id === 'antigravity')?.activationNote).toBe("Sign in inside the box. Its sign-in lives in ACRYL's private home, so an existing Antigravity sign-in on this machine is not reused.")
    expect(view.agents.find(entry => entry.id === 'autohand')?.activationNote).toBe('Sign in inside the box. Uses the box model proxy.')
    expect(view.agents.find(entry => entry.id === 'trae')?.activationNote).toBe("Sign in inside the box. Its sign-in lives in ACRYL's private home, so an existing Trae sign-in on this machine is not reused. The install is about 590 MiB on disk.")
    expect(view.agents.find(entry => entry.id === 'rovo')?.activationNote).toBeNull()
    expect(view.agents.find(entry => entry.id === 'hermes')?.activationNote).toBeNull()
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
    expect(await noMcp.activate('hermes', appFolder())).toBeUndefined()
    expect(existsSync(join(root, 'app-home', 'agent-activation', 'claude-mcp.json'))).toBe(false)
  })
})

describe('slice 2 instructions for agents with their own file convention', () => {
  it('writes GEMINI.md and links .gemini/skills, and QWEN.md and links .qwen/skills', async () => {
    const app = appFolder()
    await ensureGeminiInstructions(app)
    await ensureQwenInstructions(app)
    expect(readFileSync(join(app, 'GEMINI.md'), 'utf8')).toBe('@AGENTS.md\n')
    expect(readFileSync(join(app, 'QWEN.md'), 'utf8')).toBe('@AGENTS.md\n')
    expect(lstatSync(join(app, '.gemini', 'skills')).isSymbolicLink()).toBe(true)
    expect(lstatSync(join(app, '.qwen', 'skills')).isSymbolicLink()).toBe(true)
    if (process.platform !== 'win32') {
      expect(readlinkSync(join(app, '.gemini', 'skills'))).toBe(join('..', '.agents', 'skills'))
      expect(readlinkSync(join(app, '.qwen', 'skills'))).toBe(join('..', '.agents', 'skills'))
    }
    expect(readFileSync(join(app, '.qwen', 'skills', 'acryl-app', 'SKILL.md'), 'utf8')).toBe('# Skill\n')
  })

  it('writes a Copilot pointer and links .github/skills, and an Aider CONVENTIONS.md pointer', async () => {
    const app = appFolder()
    await ensureCopilotInstructions(app)
    await ensureAiderInstructions(app)
    expect(readFileSync(join(app, '.github', 'copilot-instructions.md'), 'utf8')).toBe('Read AGENTS.md in the project root.\n')
    expect(readFileSync(join(app, 'CONVENTIONS.md'), 'utf8')).toBe('Read AGENTS.md in the project root.\n')
    expect(lstatSync(join(app, '.github', 'skills')).isSymbolicLink()).toBe(true)
  })

  it('never overwrites a user-edited GEMINI.md, copilot instructions or CONVENTIONS.md', async () => {
    const app = appFolder()
    mkdirSync(join(app, '.github'), { recursive: true })
    writeFileSync(join(app, 'GEMINI.md'), '# Mine\n')
    writeFileSync(join(app, '.github', 'copilot-instructions.md'), '# Copilot mine\n')
    writeFileSync(join(app, 'CONVENTIONS.md'), '# Conventions mine\n')
    await ensureGeminiInstructions(app)
    await ensureCopilotInstructions(app)
    await ensureAiderInstructions(app)
    expect(readFileSync(join(app, 'GEMINI.md'), 'utf8')).toBe('# Mine\n')
    expect(readFileSync(join(app, '.github', 'copilot-instructions.md'), 'utf8')).toBe('# Copilot mine\n')
    expect(readFileSync(join(app, 'CONVENTIONS.md'), 'utf8')).toBe('# Conventions mine\n')
  })
})

describe('slice 2 agent activation', () => {
  it('activates Gemini CLI with GEMINI.md, .gemini/skills and the private settings MCP entry', async () => {
    const root = temp()
    const app = appFolder()
    const home = join(root, 'home')
    mkdirSync(join(home, '.gemini'), { recursive: true })
    writeFileSync(join(home, '.gemini', 'settings.json'), JSON.stringify({ theme: 'dark', mcpServers: { other: { command: 'x' } } }))
    const result = await activation(root).activate('gemini', app)
    expect(result).toBeUndefined()
    expect(readFileSync(join(app, 'GEMINI.md'), 'utf8')).toBe('@AGENTS.md\n')
    expect(lstatSync(join(app, '.gemini', 'skills')).isSymbolicLink()).toBe(true)
    const path = join(home, '.gemini', 'settings.json')
    const config = JSON.parse(readFileSync(path, 'utf8')) as { theme: string; mcpServers: Record<string, unknown> }
    expect(config.theme).toBe('dark')
    expect(config.mcpServers.other).toEqual({ command: 'x' })
    expect(config.mcpServers.acryl).toEqual({ url: MCP.url, type: 'http', headers: { Authorization: `Bearer ${MCP.secret}` } })
    if (process.platform !== 'win32') expect(statSync(path).mode & 0o777).toBe(0o600)
  })

  it('leaves a malformed Gemini settings.json untouched and reports it', async () => {
    const root = temp()
    const home = join(root, 'home')
    mkdirSync(join(home, '.gemini'), { recursive: true })
    writeFileSync(join(home, '.gemini', 'settings.json'), '{not json')
    const reported: unknown[] = []
    const result = await activation(root, { report: cause => { reported.push(cause) } }).activate('gemini', appFolder())
    expect(result).toBeUndefined()
    expect(readFileSync(join(home, '.gemini', 'settings.json'), 'utf8')).toBe('{not json')
    expect(reported).toHaveLength(1)
  })

  it('activates Qwen Code with QWEN.md, --mcp-config and the OpenAI-compatible box proxy', async () => {
    const root = temp()
    const app = appFolder()
    const result = await activation(root).activate('qwen', app)
    const path = join(root, 'app-home', 'agent-activation', 'qwen-mcp.json')
    expect(result).toEqual({
      args: ['--mcp-config', path, '--auth-type', 'openai'],
      env: { OPENAI_BASE_URL: 'https://webboxes.ai/api/boxes/model/v1', OPENAI_MODEL: 'deepseek-flash', OPENAI_API_KEY: 'wbm_box_token' },
    })
    expect(JSON.parse(readFileSync(path, 'utf8'))).toEqual({
      mcpServers: { acryl: { httpUrl: MCP.url, headers: { Authorization: `Bearer ${MCP.secret}` } } },
    })
    expect(readFileSync(join(app, 'QWEN.md'), 'utf8')).toBe('@AGENTS.md\n')
    if (process.platform !== 'win32') expect(statSync(path).mode & 0o777).toBe(0o600)
  })

  it('gives Copilot a private --additional-mcp-config and its pointer, without touching its own config', async () => {
    const root = temp()
    const app = appFolder()
    const result = await activation(root).activate('copilot', app)
    const path = join(root, 'app-home', 'agent-activation', 'copilot-mcp.json')
    expect(result).toEqual({ args: ['--additional-mcp-config', `@${path}`], env: {} })
    expect(JSON.parse(readFileSync(path, 'utf8'))).toEqual({
      mcpServers: { acryl: { tools: ['*'], type: 'http', url: MCP.url, headers: { Authorization: `Bearer ${MCP.secret}` } } },
    })
    expect(readFileSync(join(app, '.github', 'copilot-instructions.md'), 'utf8')).toBe('Read AGENTS.md in the project root.\n')
    if (process.platform !== 'win32') expect(statSync(path).mode & 0o777).toBe(0o600)
  })

  it('gives Amp a private --mcp-config with the server map it expects', async () => {
    const root = temp()
    const result = await activation(root).activate('amp', appFolder())
    const path = join(root, 'app-home', 'agent-activation', 'amp-mcp.json')
    expect(result).toEqual({ args: ['--mcp-config', path], env: {} })
    expect(JSON.parse(readFileSync(path, 'utf8'))).toEqual({
      acryl: { type: 'http', url: MCP.url, headers: { Authorization: `Bearer ${MCP.secret}` } },
    })
    if (process.platform !== 'win32') expect(statSync(path).mode & 0o777).toBe(0o600)
  })

  it('activates Aider with CONVENTIONS.md, --read AGENTS.md and the OpenAI-compatible box proxy', async () => {
    const root = temp()
    const app = appFolder()
    const result = await activation(root).activate('aider', app)
    expect(result).toEqual({
      args: ['--read', 'AGENTS.md', '--model', 'openai/deepseek-flash'],
      env: { AIDER_OPENAI_API_BASE: 'https://webboxes.ai/api/boxes/model/v1', AIDER_OPENAI_API_KEY: 'wbm_box_token' },
    })
    expect(readFileSync(join(app, 'CONVENTIONS.md'), 'utf8')).toBe('Read AGENTS.md in the project root.\n')
  })

  it('reads a user-edited CONVENTIONS.md too, and outside a box Aider only gets --read', async () => {
    const root = temp()
    const app = appFolder()
    writeFileSync(join(app, 'CONVENTIONS.md'), '# Our conventions\n')
    expect(await activation(root).activate('aider', app)).toEqual({
      args: ['--read', 'CONVENTIONS.md', '--read', 'AGENTS.md', '--model', 'openai/deepseek-flash'],
      env: { AIDER_OPENAI_API_BASE: 'https://webboxes.ai/api/boxes/model/v1', AIDER_OPENAI_API_KEY: 'wbm_box_token' },
    })
    expect(await activation(root, { env: { HOME: join(root, 'home') } }).activate('aider', appFolder())).toEqual({
      args: ['--read', 'AGENTS.md'],
      env: {},
    })
  })

  it('merges Grok config with env-referenced MCP headers and a box model, keeping user settings', async () => {
    const root = temp()
    const home = join(root, 'home')
    mkdirSync(join(home, '.grok'), { recursive: true })
    writeFileSync(join(home, '.grok', 'config.toml'), '# my grok config\n[models]\ndefault = "grok-4.6"\n')
    const result = await activation(root).activate('grok', appFolder())
    expect(result).toEqual({ args: ['--model', 'acryl-box'], env: { [AGENT_MCP_TOKEN_ENV]: MCP.secret } })
    const path = join(home, '.grok', 'config.toml')
    const text = readFileSync(path, 'utf8')
    expect(text).toContain('# my grok config\n[models]\ndefault = "grok-4.6"\n')
    expect(text).toContain('[mcp_servers.acryl]')
    expect(text).toContain(`url = ${JSON.stringify(MCP.url)}`)
    expect(text).toContain('[mcp_servers.acryl.headers]')
    expect(text).toContain(`Authorization = "Bearer \${${AGENT_MCP_TOKEN_ENV}}"`)
    expect(text).toContain('[model.acryl-box]')
    expect(text).toContain('base_url = "https://webboxes.ai/api/boxes/model/v1"')
    expect(text).toContain('env_key = "DEEPSEEK_API_KEY"')
    expect(text).not.toContain(MCP.secret)
    expect(text.match(/>>> acryl-agent-activation >>>/g)).toHaveLength(1)
    await activation(root).activate('grok', appFolder())
    expect(readFileSync(path, 'utf8').match(/>>> acryl-agent-activation >>>/g)).toHaveLength(1)
    if (process.platform !== 'win32') expect(statSync(path).mode & 0o777).toBe(0o600)
  })

  it('merges Mistral Vibe config with env-referenced MCP auth and provider/model, and sets VIBE_ACTIVE_MODEL', async () => {
    const root = temp()
    const home = join(root, 'home')
    mkdirSync(join(home, '.vibe'), { recursive: true })
    writeFileSync(join(home, '.vibe', 'config.toml'), 'theme = "auto"\n')
    const result = await activation(root).activate('mistral-vibe', appFolder())
    expect(result).toEqual({ args: [], env: { [AGENT_MCP_TOKEN_ENV]: MCP.secret, VIBE_ACTIVE_MODEL: 'deepseek-flash' } })
    const text = readFileSync(join(home, '.vibe', 'config.toml'), 'utf8')
    expect(text).toContain('theme = "auto"\n')
    expect(text).toContain('[[mcp_servers]]')
    expect(text).toContain(`url = ${JSON.stringify(MCP.url)}`)
    expect(text).toContain(`api_key_env = ${JSON.stringify(AGENT_MCP_TOKEN_ENV)}`)
    expect(text).toContain('[[providers]]')
    expect(text).toContain('api_base = "https://webboxes.ai/api/boxes/model/v1"')
    expect(text).toContain('api_key_env_var = "DEEPSEEK_API_KEY"')
    expect(text).toContain('[[models]]')
    expect(text).toContain('alias = "deepseek-flash"')
    expect(text).not.toContain(MCP.secret)
  })

  it('merges a Crush crushrc with env-expanded MCP and provider settings, and sets its large and small models', async () => {
    const root = temp()
    const home = join(root, 'home')
    const xdg = join(root, 'xdg')
    mkdirSync(join(home, '.config', 'crush'), { recursive: true })
    writeFileSync(join(home, '.config', 'crush', 'crushrc'), 'option debug false\n')
    const result = await activation(root, { env: { HOME: home, ...BOX_ENV } }).activate('crush', appFolder())
    expect(result).toEqual({ args: [], env: { [AGENT_MCP_TOKEN_ENV]: MCP.secret } })
    const path = join(home, '.config', 'crush', 'crushrc')
    const text = readFileSync(path, 'utf8')
    expect(text).toContain('option debug false\n')
    expect(text).toContain('provider add webbox --type completions --base-url \'https://webboxes.ai/api/boxes/model/v1\' --api-key "$DEEPSEEK_API_KEY"')
    expect(text).toContain('model add webbox/deepseek-flash --name "DeepSeek Flash" --context-window 128000')
    expect(text).toContain('model large webbox/deepseek-flash')
    expect(text).toContain('model small webbox/deepseek-flash')
    expect(text).toContain(`mcp add acryl --type http --url '${MCP.url}' --header Authorization "Bearer $ACRYL_MCP_TOKEN"`)
    expect(text).not.toContain(MCP.secret)
    mkdirSync(join(xdg, 'crush'), { recursive: true })
    writeFileSync(join(xdg, 'crush', 'crushrc'), 'option debug true\n')
    await activation(root, { env: { HOME: home, XDG_CONFIG_HOME: xdg, ...BOX_ENV } }).activate('crush', appFolder())
    expect(readFileSync(join(xdg, 'crush', 'crushrc'), 'utf8')).toContain('option debug true\n')
    expect(readFileSync(join(xdg, 'crush', 'crushrc'), 'utf8')).toContain('mcp add acryl')
  })

  it('merges ACRYL into Droid\'s mcp.json, keeps other servers, and leaves malformed JSON alone', async () => {
    const root = temp()
    const home = join(root, 'home')
    mkdirSync(join(home, '.factory'), { recursive: true })
    const path = join(home, '.factory', 'mcp.json')
    writeFileSync(path, JSON.stringify({ mcpServers: { other: { url: 'http://127.0.0.1:1/mcp' } }, extra: true }))
    expect(await activation(root).activate('droid', appFolder())).toBeUndefined()
    const config = JSON.parse(readFileSync(path, 'utf8')) as { mcpServers: Record<string, unknown>; extra: boolean }
    expect(config.extra).toBe(true)
    expect(config.mcpServers.other).toEqual({ url: 'http://127.0.0.1:1/mcp' })
    expect(config.mcpServers.acryl).toEqual({
      url: MCP.url, headers: { Authorization: `Bearer ${MCP.secret}` }, disabled: false, type: 'http',
    })
    if (process.platform !== 'win32') expect(statSync(path).mode & 0o777).toBe(0o600)

    writeFileSync(path, '{not json')
    const reported: unknown[] = []
    expect(await activation(root, { report: cause => { reported.push(cause) } }).activate('droid', appFolder())).toBeUndefined()
    expect(readFileSync(path, 'utf8')).toBe('{not json')
    expect(reported).toHaveLength(1)
  })
})

describe('Goose activation', () => {
  type GooseConfig = {
    active_provider?: string
    providers?: Record<string, Record<string, unknown>>
    extensions?: Record<string, Record<string, unknown>>
    GOOSE_TEMPERATURE?: number
    GOOSE_TELEMETRY_ENABLED?: boolean
    OPENAI_HOST?: string
    OPENAI_BASE_PATH?: string
  }
  const gooseEnv = (root: string, home: string, extra: Record<string, string> = {}) => ({
    HOME: home,
    ...(process.platform === 'win32' ? { APPDATA: join(root, 'appdata') } : {}),
    ...extra,
  })
  const gooseDir = (root: string, home: string) => process.platform === 'win32'
    ? join(root, 'appdata', 'Block', 'goose', 'config')
    : join(home, '.config', 'goose')

  it('creates Goose config for the box proxy and ACRYL MCP extension, with secrets only in env', async () => {
    const root = temp()
    const home = join(root, 'home')
    const result = await activation(root, { env: gooseEnv(root, home, BOX_ENV) }).activate('goose', appFolder())
    expect(result).toEqual({
      args: [],
      env: {
        GOOSE_PROVIDER: 'openai',
        GOOSE_MODEL: 'deepseek-flash',
        OPENAI_HOST: 'https://webboxes.ai/api/boxes/model',
        OPENAI_BASE_PATH: 'v1/chat/completions',
        OPENAI_API_KEY: 'wbm_box_token',
        [AGENT_MCP_TOKEN_ENV]: MCP.secret,
      },
    })
    const path = join(gooseDir(root, home), 'config.yaml')
    const text = readFileSync(path, 'utf8')
    const config = parse(text) as GooseConfig
    expect(config.active_provider).toBe('openai')
    expect(config.providers?.openai).toEqual({ enabled: true, model: 'deepseek-flash', configured: true })
    expect(config.OPENAI_HOST).toBe('https://webboxes.ai/api/boxes/model')
    expect(config.OPENAI_BASE_PATH).toBe('v1/chat/completions')
    expect(config.GOOSE_TELEMETRY_ENABLED).toBe(false)
    expect(config.extensions?.acryl).toEqual({
      type: 'streamable_http',
      name: 'acryl',
      enabled: true,
      uri: MCP.url,
      headers: { Authorization: `Bearer \${${AGENT_MCP_TOKEN_ENV}}` },
      env_keys: [AGENT_MCP_TOKEN_ENV],
      timeout: 300,
    })
    expect(text).not.toContain(MCP.secret)
    expect(text).not.toContain('wbm_box_token')
    if (process.platform !== 'win32') expect(statSync(path).mode & 0o777).toBe(0o600)
  })

  it('merges into a person\'s own Goose config, keeping their settings, providers, extensions and comments', async () => {
    const root = temp()
    const home = join(root, 'home')
    const dir = gooseDir(root, home)
    mkdirSync(dir, { recursive: true })
    writeFileSync(join(dir, 'config.yaml'), [
      '# my goose configuration',
      'GOOSE_TEMPERATURE: 0.7',
      'GOOSE_TELEMETRY_ENABLED: true',
      'providers:',
      '  anthropic:',
      '    enabled: true',
      '    model: claude-sonnet-4-5',
      '    configured: true',
      'extensions:',
      '  developer:',
      '    type: builtin',
      '    name: developer',
      '    enabled: true',
      '',
    ].join('\n'))
    await activation(root, { env: gooseEnv(root, home, BOX_ENV) }).activate('goose', appFolder())
    const path = join(dir, 'config.yaml')
    const text = readFileSync(path, 'utf8')
    expect(text).toContain('# my goose configuration')
    const config = parse(text) as GooseConfig
    expect(config.GOOSE_TEMPERATURE).toBe(0.7)
    expect(config.GOOSE_TELEMETRY_ENABLED).toBe(true)
    expect(config.providers?.anthropic).toEqual({ enabled: true, model: 'claude-sonnet-4-5', configured: true })
    expect(config.providers?.openai).toEqual({ enabled: true, model: 'deepseek-flash', configured: true })
    expect(config.extensions?.developer).toEqual({ type: 'builtin', name: 'developer', enabled: true })
    expect(config.extensions?.acryl).toBeDefined()
    expect(config.active_provider).toBe('openai')
  })

  it('outside a box only adds the MCP extension, leaving the person\'s provider and model alone', async () => {
    const root = temp()
    const home = join(root, 'home')
    const dir = gooseDir(root, home)
    mkdirSync(dir, { recursive: true })
    writeFileSync(join(dir, 'config.yaml'), 'active_provider: anthropic\nproviders:\n  anthropic:\n    enabled: true\n    model: claude-sonnet-4-5\n    configured: true\n')
    const result = await activation(root, { env: gooseEnv(root, home) }).activate('goose', appFolder())
    expect(result).toEqual({ args: [], env: { [AGENT_MCP_TOKEN_ENV]: MCP.secret } })
    const config = parse(readFileSync(join(dir, 'config.yaml'), 'utf8')) as GooseConfig
    expect(config.active_provider).toBe('anthropic')
    expect(config.providers?.anthropic?.model).toBe('claude-sonnet-4-5')
    expect(config.providers?.openai).toBeUndefined()
    expect(config.OPENAI_HOST).toBeUndefined()
    expect(config.extensions?.acryl).toBeDefined()
  })

  it('writes only the provider proxy when no MCP gateway is up, and keeps existing extensions', async () => {
    const root = temp()
    const home = join(root, 'home')
    const dir = gooseDir(root, home)
    mkdirSync(dir, { recursive: true })
    writeFileSync(join(dir, 'config.yaml'), 'extensions:\n  developer:\n    type: builtin\n    enabled: true\n')
    const result = await activation(root, { mcp: () => undefined, env: gooseEnv(root, home, BOX_ENV) }).activate('goose', appFolder())
    expect(result?.env).toMatchObject({ GOOSE_PROVIDER: 'openai', OPENAI_HOST: 'https://webboxes.ai/api/boxes/model' })
    expect(result?.env[AGENT_MCP_TOKEN_ENV]).toBeUndefined()
    const config = parse(readFileSync(join(dir, 'config.yaml'), 'utf8')) as GooseConfig
    expect(config.extensions?.developer).toBeDefined()
    expect(config.extensions?.acryl).toBeUndefined()
    expect(config.providers?.openai?.model).toBe('deepseek-flash')
  })

  it('leaves a malformed Goose config untouched and reports it', async () => {
    const root = temp()
    const home = join(root, 'home')
    const dir = gooseDir(root, home)
    mkdirSync(dir, { recursive: true })
    const path = join(dir, 'config.yaml')
    writeFileSync(path, 'foo: [\n')
    const reported: unknown[] = []
    const result = await activation(root, { report: cause => { reported.push(cause) }, env: gooseEnv(root, home, BOX_ENV) }).activate('goose', appFolder())
    expect(result).toBeUndefined()
    expect(readFileSync(path, 'utf8')).toBe('foo: [\n')
    expect(reported).toHaveLength(1)
  })

  it('uses GOOSE_PATH_ROOT for the config directory when set', async () => {
    const root = temp()
    const gooseRoot = join(root, 'goose-root')
    const result = await activation(root, { env: { HOME: join(root, 'home'), GOOSE_PATH_ROOT: gooseRoot, ...BOX_ENV } }).activate('goose', appFolder())
    expect(result).toBeDefined()
    expect(existsSync(join(gooseRoot, 'config', 'config.yaml'))).toBe(true)
  })
})

describe('Cursor activation', () => {
  it('merges the ACRYL server into ~/.cursor/mcp.json and approves MCP servers for this session only when it is the only server', async () => {
    const root = temp()
    const result = await activation(root).activate('cursor', appFolder())
    expect(result).toEqual({ args: ['--approve-mcps'], env: { [AGENT_MCP_TOKEN_ENV]: MCP.secret } })
    const path = join(root, 'home', '.cursor', 'mcp.json')
    const text = readFileSync(path, 'utf8')
    expect(JSON.parse(text)).toEqual({
      mcpServers: {
        acryl: { url: MCP.url, headers: { Authorization: `Bearer \${env:${AGENT_MCP_TOKEN_ENV}}` } },
      },
    })
    expect(text).not.toContain(MCP.secret)
    expect(activationNote('cursor', { HOME: join(root, 'home'), ...BOX_ENV })).toBe('Sign in inside the box.')
    if (process.platform !== 'win32') expect(statSync(path).mode & 0o777).toBe(0o600)
  })

  it('keeps a person\'s other Cursor servers and settings, without blanket MCP approval, and notes approval in Settings', async () => {
    const root = temp()
    const dir = join(root, 'home', '.cursor')
    mkdirSync(dir, { recursive: true })
    writeFileSync(join(dir, 'mcp.json'), JSON.stringify({
      mcpServers: { github: { url: 'https://example.test/mcp', headers: { Authorization: 'Bearer mine' } } },
      other: true,
    }))
    const result = await activation(root).activate('cursor', appFolder())
    expect(result).toEqual({ args: [], env: { [AGENT_MCP_TOKEN_ENV]: MCP.secret } })
    const data = JSON.parse(readFileSync(join(dir, 'mcp.json'), 'utf8'))
    expect(data.other).toBe(true)
    expect(data.mcpServers.github).toEqual({ url: 'https://example.test/mcp', headers: { Authorization: 'Bearer mine' } })
    expect(data.mcpServers.acryl.url).toBe(MCP.url)
    expect(activationNote('cursor', { HOME: join(root, 'home'), ...BOX_ENV })).toBe('Sign in inside the box. Approve the acryl MCP server in Cursor.')
    expect(activationNote('cursor', { HOME: join(root, 'home') })).toBe('Sign in with your own account. Approve the acryl MCP server in Cursor.')
  })

  it('leaves a malformed Cursor config untouched and reports it, without approving MCP servers', async () => {
    const root = temp()
    const dir = join(root, 'home', '.cursor')
    mkdirSync(dir, { recursive: true })
    const path = join(dir, 'mcp.json')
    writeFileSync(path, '{not json')
    const reported: unknown[] = []
    const result = await activation(root, { report: cause => { reported.push(cause) } }).activate('cursor', appFolder())
    expect(result).toBeUndefined()
    expect(readFileSync(path, 'utf8')).toBe('{not json')
    expect(reported).toHaveLength(1)
  })
})

describe('Kilo activation', () => {
  type KiloConfig = {
    model?: string
    provider?: Record<string, Record<string, unknown>>
    mcp?: Record<string, Record<string, unknown>>
    theme?: string
  }

  it('writes kilo.jsonc with the box provider, model and ACRYL MCP entry, with no secret in the file', async () => {
    const root = temp()
    const result = await activation(root).activate('kilo', appFolder())
    expect(result).toEqual({ args: [], env: { [AGENT_MCP_TOKEN_ENV]: MCP.secret } })
    const path = join(root, 'home', '.config', 'kilo', 'kilo.jsonc')
    const text = readFileSync(path, 'utf8')
    const config = parseJsonc(text, [], { allowTrailingComma: true }) as KiloConfig
    expect(config.model).toBe('webbox/deepseek-flash')
    expect(config.provider?.webbox).toEqual({
      npm: '@ai-sdk/openai-compatible',
      env: ['DEEPSEEK_API_KEY'],
      models: {
        'deepseek-flash': {
          name: 'DeepSeek Flash',
          tool_call: true,
          limit: { context: 128000, output: 16384 },
        },
      },
      options: { baseURL: 'https://webboxes.ai/api/boxes/model/v1' },
    })
    expect(config.mcp?.acryl).toEqual({
      type: 'remote',
      url: MCP.url,
      headers: { Authorization: `Bearer {env:${AGENT_MCP_TOKEN_ENV}}` },
      oauth: false,
      enabled: true,
      timeout: 30000,
    })
    expect(text).not.toContain(MCP.secret)
    if (process.platform !== 'win32') expect(statSync(path).mode & 0o777).toBe(0o600)
  })

  it('merges JSONC in place, preserving comments, trailing commas, other settings, providers and MCP servers', async () => {
    const root = temp()
    const dir = join(root, 'home', '.config', 'kilo')
    mkdirSync(dir, { recursive: true })
    const path = join(dir, 'kilo.jsonc')
    writeFileSync(path, [
      '{',
      '  // keep my theme comment',
      '  /* and this block comment */',
      '  "theme": "dark",',
      '  "provider": {',
      '    "anthropic": { "options": { "apiKey": "{env:ANTHROPIC_API_KEY}" }, },',
      '  },',
      '  "mcp": {',
      '    "other": { "type": "local", "command": ["my-mcp"], "enabled": true, },',
      '  },',
      '}',
      '',
    ].join('\n'))
    await activation(root).activate('kilo', appFolder())
    const text = readFileSync(path, 'utf8')
    expect(text).toContain('// keep my theme comment')
    expect(text).toContain('/* and this block comment */')
    expect(text).toContain('"enabled": true,')
    const config = parseJsonc(text, [], { allowTrailingComma: true }) as KiloConfig
    expect(config.theme).toBe('dark')
    expect(config.provider?.anthropic).toEqual({ options: { apiKey: '{env:ANTHROPIC_API_KEY}' } })
    expect(config.provider?.webbox?.options).toEqual({ baseURL: 'https://webboxes.ai/api/boxes/model/v1' })
    expect(config.mcp?.other).toEqual({ type: 'local', command: ['my-mcp'], enabled: true })
    expect(config.mcp?.acryl?.url).toBe(MCP.url)
    expect(config.model).toBe('webbox/deepseek-flash')
    expect(text).not.toContain(MCP.secret)
  })

  it('outside a box only adds the MCP server, keeping the person\'s model and provider', async () => {
    const root = temp()
    const dir = join(root, 'home', '.config', 'kilo')
    mkdirSync(dir, { recursive: true })
    writeFileSync(join(dir, 'kilo.jsonc'), '{\n  // mine\n  "model": "anthropic/claude",\n  "provider": { "anthropic": { "models": { "claude": { "name": "Claude" } } } },\n}\n')
    const result = await activation(root, { env: { HOME: join(root, 'home') } }).activate('kilo', appFolder())
    expect(result).toEqual({ args: [], env: { [AGENT_MCP_TOKEN_ENV]: MCP.secret } })
    const text = readFileSync(join(dir, 'kilo.jsonc'), 'utf8')
    expect(text).toContain('// mine')
    const config = parseJsonc(text, [], { allowTrailingComma: true }) as KiloConfig
    expect(config.model).toBe('anthropic/claude')
    expect(config.provider?.anthropic).toEqual({ models: { claude: { name: 'Claude' } } })
    expect(config.provider?.webbox).toBeUndefined()
    expect(config.mcp?.acryl?.type).toBe('remote')
  })

  it('merges into an existing kilo.json when there is no kilo.jsonc', async () => {
    const root = temp()
    const dir = join(root, 'home', '.config', 'kilo')
    mkdirSync(dir, { recursive: true })
    writeFileSync(join(dir, 'kilo.json'), '{ "model": "mine/model", "mcp": { "other": { "type": "local", "command": ["x"] } } }\n')
    await activation(root).activate('kilo', appFolder())
    expect(existsSync(join(dir, 'kilo.jsonc'))).toBe(false)
    const config = parseJsonc(readFileSync(join(dir, 'kilo.json'), 'utf8')) as KiloConfig
    expect(config.model).toBe('webbox/deepseek-flash')
    expect(config.mcp?.other).toEqual({ type: 'local', command: ['x'] })
    expect(config.mcp?.acryl?.url).toBe(MCP.url)
  })

  it('handles a comment-only kilo.jsonc without losing the comment', async () => {
    const root = temp()
    const dir = join(root, 'home', '.config', 'kilo')
    mkdirSync(dir, { recursive: true })
    const path = join(dir, 'kilo.jsonc')
    writeFileSync(path, '// my kilo config\n')
    await activation(root).activate('kilo', appFolder())
    const text = readFileSync(path, 'utf8')
    expect(text).toContain('// my kilo config')
    const config = parseJsonc(text, [], { allowTrailingComma: true }) as KiloConfig
    expect(config.mcp?.acryl?.url).toBe(MCP.url)
  })

  it('leaves a malformed or non-object Kilo config untouched and reports it', async () => {
    const root = temp()
    const dir = join(root, 'home', '.config', 'kilo')
    mkdirSync(dir, { recursive: true })
    const path = join(dir, 'kilo.jsonc')
    writeFileSync(path, '{ "theme": "dark", ')
    const reported: unknown[] = []
    const result = await activation(root, { report: cause => { reported.push(cause) } }).activate('kilo', appFolder())
    expect(result).toBeUndefined()
    expect(readFileSync(path, 'utf8')).toBe('{ "theme": "dark", ')
    expect(reported).toHaveLength(1)
    writeFileSync(path, '[]')
    const bad = await activation(root, { report: cause => { reported.push(cause) } }).activate('kilo', appFolder())
    expect(bad).toBeUndefined()
    expect(readFileSync(path, 'utf8')).toBe('[]')
    expect(reported).toHaveLength(2)
  })

  it('uses XDG_CONFIG_HOME for Kilo when set', async () => {
    const root = temp()
    const xdg = join(root, 'xdg')
    const result = await activation(root, { env: { HOME: join(root, 'home'), XDG_CONFIG_HOME: xdg, ...BOX_ENV } }).activate('kilo', appFolder())
    expect(result).toBeDefined()
    expect(existsSync(join(xdg, 'kilo', 'kilo.jsonc'))).toBe(true)
  })
})

describe('Command Code activation', () => {
  it('configures the box BYOK provider, no-account local mode, MCP server and skills link', async () => {
    const root = temp()
    const app = appFolder()
    const result = await activation(root).activate('command-code', app)
    expect(result).toEqual({ args: ['--model', 'webbox/deepseek-flash'], env: { [AGENT_MCP_TOKEN_ENV]: MCP.secret } })
    const dir = join(root, 'home', '.commandcode')
    const providersText = readFileSync(join(dir, 'providers.json'), 'utf8')
    expect(JSON.parse(providersText)).toEqual({
      provider: {
        webbox: {
          name: 'WebBoxes model proxy',
          baseURL: 'https://webboxes.ai/api/boxes/model/v1',
          apiKey: '$DEEPSEEK_API_KEY',
          models: { 'deepseek-flash': { name: 'DeepSeek Flash', contextWindow: 128000, maxOutput: 16384 } },
        },
      },
    })
    expect(JSON.parse(readFileSync(join(dir, 'config.json'), 'utf8'))).toEqual({ localOnly: true, withoutAccount: true })
    const mcpText = readFileSync(join(dir, 'mcp.json'), 'utf8')
    expect(JSON.parse(mcpText)).toEqual({
      mcpServers: {
        acryl: {
          transport: 'http',
          enabled: true,
          url: MCP.url,
          headers: { Authorization: `Bearer \${${AGENT_MCP_TOKEN_ENV}}` },
        },
      },
    })
    expect(providersText).not.toContain(MCP.secret)
    expect(mcpText).not.toContain(MCP.secret)
    expect(mcpText).not.toContain('wbm_box_token')
    if (process.platform !== 'win32') {
      for (const name of ['providers.json', 'config.json', 'mcp.json']) expect(statSync(join(dir, name)).mode & 0o777).toBe(0o600)
      expect(readlinkSync(join(app, '.commandcode', 'skills'))).toBe(join('..', '.agents', 'skills'))
    }
  })

  it('keeps existing Command Code providers, settings and MCP servers, and outside a box leaves model config alone', async () => {
    const root = temp()
    const dir = join(root, 'home', '.commandcode')
    mkdirSync(dir, { recursive: true })
    writeFileSync(join(dir, 'providers.json'), JSON.stringify({ provider: { mine: { baseURL: 'http://x/v1', apiKey: '$MINE', models: { m: {} } } }, other: true }))
    writeFileSync(join(dir, 'config.json'), JSON.stringify({ theme: 'light' }))
    writeFileSync(join(dir, 'mcp.json'), JSON.stringify({ mcpServers: { other: { transport: 'http', url: 'https://example.test/mcp' } } }))
    await activation(root).activate('command-code', appFolder())
    const providers = JSON.parse(readFileSync(join(dir, 'providers.json'), 'utf8'))
    expect(providers.other).toBe(true)
    expect(providers.provider.mine).toEqual({ baseURL: 'http://x/v1', apiKey: '$MINE', models: { m: {} } })
    expect(providers.provider.webbox.name).toBe('WebBoxes model proxy')
    expect(JSON.parse(readFileSync(join(dir, 'config.json'), 'utf8'))).toEqual({ theme: 'light', localOnly: true, withoutAccount: true })
    const mcp = JSON.parse(readFileSync(join(dir, 'mcp.json'), 'utf8'))
    expect(mcp.mcpServers.other).toEqual({ transport: 'http', url: 'https://example.test/mcp' })
    expect(mcp.mcpServers.acryl.url).toBe(MCP.url)

    const outside = temp()
    const home = join(outside, 'home')
    const result = await activation(outside, { env: { HOME: home } }).activate('command-code', appFolder())
    expect(result).toEqual({ args: [], env: { [AGENT_MCP_TOKEN_ENV]: MCP.secret } })
    expect(existsSync(join(home, '.commandcode', 'providers.json'))).toBe(false)
    expect(existsSync(join(home, '.commandcode', 'config.json'))).toBe(false)
    expect(existsSync(join(home, '.commandcode', 'mcp.json'))).toBe(true)
  })

  it('leaves malformed Command Code config untouched and reports it', async () => {
    const root = temp()
    const dir = join(root, 'home', '.commandcode')
    mkdirSync(dir, { recursive: true })
    writeFileSync(join(dir, 'providers.json'), '{not json')
    const reported: unknown[] = []
    const result = await activation(root, { report: cause => { reported.push(cause) } }).activate('command-code', appFolder())
    expect(result).toBeUndefined()
    expect(readFileSync(join(dir, 'providers.json'), 'utf8')).toBe('{not json')
    expect(reported).toHaveLength(1)
  })
})

describe('Auggie activation', () => {
  it('merges the ACRYL server into ~/.augment/settings.json with an env header', async () => {
    const root = temp()
    const dir = join(root, 'home', '.augment')
    mkdirSync(dir, { recursive: true })
    writeFileSync(join(dir, 'settings.json'), JSON.stringify({ theme: 'dark', mcpServers: { other: { type: 'http', url: 'https://example.test/mcp' } } }))
    const result = await activation(root).activate('aug', appFolder())
    expect(result).toEqual({ args: [], env: { [AGENT_MCP_TOKEN_ENV]: MCP.secret } })
    const path = join(dir, 'settings.json')
    const text = readFileSync(path, 'utf8')
    const settings = JSON.parse(text)
    expect(settings.theme).toBe('dark')
    expect(settings.mcpServers.other).toEqual({ type: 'http', url: 'https://example.test/mcp' })
    expect(settings.mcpServers.acryl).toEqual({
      type: 'http',
      url: MCP.url,
      headers: { Authorization: `Bearer \${${AGENT_MCP_TOKEN_ENV}}` },
    })
    expect(text).not.toContain(MCP.secret)
    if (process.platform !== 'win32') expect(statSync(path).mode & 0o777).toBe(0o600)
  })

  it('leaves malformed Auggie settings untouched and reports it', async () => {
    const root = temp()
    const dir = join(root, 'home', '.augment')
    mkdirSync(dir, { recursive: true })
    const path = join(dir, 'settings.json')
    writeFileSync(path, '{bad')
    const reported: unknown[] = []
    const result = await activation(root, { report: cause => { reported.push(cause) } }).activate('aug', appFolder())
    expect(result).toBeUndefined()
    expect(readFileSync(path, 'utf8')).toBe('{bad')
    expect(reported).toHaveLength(1)
  })
})

describe('Cline activation', () => {
  it('writes the OpenAI-compatible box provider and MCP settings in private per-run files, with the CLI env overrides', async () => {
    const root = temp()
    const result = await activation(root).activate('cline', appFolder())
    const dir = join(root, 'app-home', 'agent-activation', 'cline', 'settings')
    const providerPath = join(dir, 'providers.json')
    const mcpPath = join(dir, 'cline_mcp_settings.json')
    expect(result).toEqual({
      args: ['--provider', 'openai-compatible', '--model', 'deepseek-flash'],
      env: { CLINE_PROVIDER_SETTINGS_PATH: providerPath, CLINE_MCP_SETTINGS_PATH: mcpPath },
    })
    const providerText = readFileSync(providerPath, 'utf8')
    const providers = JSON.parse(providerText)
    expect(providers.version).toBe(1)
    expect(providers.modes).toEqual({})
    expect(providers.providers['openai-compatible'].settings).toEqual({
      provider: 'openai-compatible',
      model: 'deepseek-flash',
      baseUrl: 'https://webboxes.ai/api/boxes/model/v1',
      apiKey: 'wbm_box_token',
    })
    expect(providers.providers['openai-compatible'].tokenSource).toBe('manual')
    expect(typeof providers.providers['openai-compatible'].updatedAt).toBe('string')
    const mcp = JSON.parse(readFileSync(mcpPath, 'utf8'))
    expect(mcp.mcpServers.acryl).toEqual({
      type: 'streamableHttp',
      url: MCP.url,
      headers: { Authorization: `Bearer ${MCP.secret}` },
      disabled: false,
      autoApprove: [],
    })
    if (process.platform !== 'win32') {
      expect(statSync(providerPath).mode & 0o777).toBe(0o600)
      expect(statSync(mcpPath).mode & 0o777).toBe(0o600)
    }
  })

  it('leaves the person\'s own Cline settings alone, and outside a box writes only the private MCP settings', async () => {
    const root = temp()
    const userDir = join(root, 'home', '.cline', 'data', 'settings')
    mkdirSync(userDir, { recursive: true })
    writeFileSync(join(userDir, 'providers.json'), '{"providers":{"anthropic":{"settings":{"apiKey":"x"}}}}')
    writeFileSync(join(userDir, 'cline_mcp_settings.json'), '{"mcpServers":{"other":{"url":"https://example.test/mcp"}}}')
    await activation(root).activate('cline', appFolder())
    expect(readFileSync(join(userDir, 'providers.json'), 'utf8')).toBe('{"providers":{"anthropic":{"settings":{"apiKey":"x"}}}}')
    expect(readFileSync(join(userDir, 'cline_mcp_settings.json'), 'utf8')).toBe('{"mcpServers":{"other":{"url":"https://example.test/mcp"}}}')

    const outside = temp()
    const result = await activation(outside, { env: { HOME: join(outside, 'home') } }).activate('cline', appFolder())
    expect(result).toEqual({
      args: [],
      env: { CLINE_MCP_SETTINGS_PATH: join(outside, 'app-home', 'agent-activation', 'cline', 'settings', 'cline_mcp_settings.json') },
    })
    expect(existsSync(join(outside, 'home', '.cline', 'data', 'settings', 'providers.json'))).toBe(false)
    expect(existsSync(join(outside, 'app-home', 'agent-activation', 'cline', 'settings', 'providers.json'))).toBe(false)
    expect(existsSync(join(outside, 'app-home', 'agent-activation', 'cline', 'settings', 'cline_mcp_settings.json'))).toBe(true)
  })

  it('reports malformed private configs and keeps the previous file', async () => {
    const root = temp()
    const dir = join(root, 'app-home', 'agent-activation', 'cline', 'settings')
    mkdirSync(dir, { recursive: true })
    const custom = join(dir, 'cline_mcp_settings.json')
    writeFileSync(custom, '{bad')
    const reported: unknown[] = []
    const result = await activation(root, { report: cause => { reported.push(cause) } }).activate('cline', appFolder())
    expect(result).toBeUndefined()
    expect(readFileSync(custom, 'utf8')).toBe('{bad')
    expect(reported).toHaveLength(1)
  })
})

describe('Continue activation', () => {
  it('writes config.yaml with the box model, env-secret MCP server and a skills link', async () => {
    const root = temp()
    const app = appFolder()
    const result = await activation(root).activate('continue', app)
    expect(result).toEqual({ args: [], env: { [AGENT_MCP_TOKEN_ENV]: MCP.secret } })
    const path = join(root, 'home', '.continue', 'config.yaml')
    const text = readFileSync(path, 'utf8')
    const config = parse(text) as Record<string, any>
    expect(config.name).toBe('ACRYL')
    expect(config.version).toBe('1.0.0')
    expect(config.schema).toBe('v1')
    expect(config.models[0]).toEqual({
      name: 'acryl-box',
      provider: 'openai',
      model: 'deepseek-flash',
      apiBase: 'https://webboxes.ai/api/boxes/model/v1',
      apiKey: '${{ secrets.DEEPSEEK_API_KEY }}',
      roles: ['chat'],
      capabilities: ['tool_use'],
    })
    expect(config.mcpServers).toEqual([{ name: 'acryl', type: 'streamable-http', url: MCP.url, apiKey: '${{ secrets.ACRYL_MCP_TOKEN }}' }])
    expect(text).not.toContain(MCP.secret)
    expect(text).not.toContain('wbm_box_token')
    expect(existsSync(join(root, 'home', '.continue', '.onboarding_complete'))).toBe(true)
    if (process.platform !== 'win32') {
      expect(statSync(path).mode & 0o777).toBe(0o600)
      expect(statSync(join(root, 'home', '.continue', '.onboarding_complete')).mode & 0o777).toBe(0o600)
      expect(readlinkSync(join(app, '.continue', 'skills'))).toBe(join('..', '.agents', 'skills'))
    }
  })

  it('merges into a person\'s config.yaml, keeping its settings, model, MCP servers and comments', async () => {
    const root = temp()
    const dir = join(root, 'home', '.continue')
    mkdirSync(dir, { recursive: true })
    writeFileSync(join(dir, 'config.yaml'), [
      '# my continue config',
      'name: My Assistant',
      'version: 1.0.0',
      'schema: v1',
      'models:',
      '  - name: mine',
      '    provider: anthropic',
      '    model: claude',
      'mcpServers:',
      '  - name: other',
      '    command: node',
      '    args: [x]',
      'rules:',
      '  - my rule',
      '',
    ].join('\n'))
    await activation(root).activate('continue', appFolder())
    const text = readFileSync(join(dir, 'config.yaml'), 'utf8')
    expect(text).toContain('# my continue config')
    const config = parse(text) as Record<string, any>
    expect(config.name).toBe('My Assistant')
    expect(config.rules).toEqual(['my rule'])
    expect(config.models.map((m: any) => m.name)).toEqual(['acryl-box', 'mine'])
    expect(config.mcpServers.map((s: any) => s.name)).toEqual(['other', 'acryl'])
  })

  it('outside a box only adds the MCP server, and malformed YAML is left untouched', async () => {
    const root = temp()
    const dir = join(root, 'home', '.continue')
    mkdirSync(dir, { recursive: true })
    writeFileSync(join(dir, 'config.yaml'), 'name: Mine\nversion: 1.0.0\nschema: v1\nmodels:\n  - name: mine\n    provider: openai\n    model: x\n')
    const result = await activation(root, { env: { HOME: join(root, 'home') } }).activate('continue', appFolder())
    expect(result).toEqual({ args: [], env: { [AGENT_MCP_TOKEN_ENV]: MCP.secret } })
    const config = parse(readFileSync(join(dir, 'config.yaml'), 'utf8')) as Record<string, any>
    expect(config.models).toEqual([{ name: 'mine', provider: 'openai', model: 'x' }])
    expect(config.mcpServers).toEqual([{ name: 'acryl', type: 'streamable-http', url: MCP.url, apiKey: '${{ secrets.ACRYL_MCP_TOKEN }}' }])
    expect(existsSync(join(root, 'home', '.continue', '.onboarding_complete'))).toBe(false)

    writeFileSync(join(dir, 'config.yaml'), 'name: [broken\n')
    const reported: unknown[] = []
    const bad = await activation(root, { report: cause => { reported.push(cause) } }).activate('continue', appFolder())
    expect(bad).toBeUndefined()
    expect(readFileSync(join(dir, 'config.yaml'), 'utf8')).toBe('name: [broken\n')
    expect(reported).toHaveLength(1)
  })
})

describe('OpenClaw activation', () => {
  it('writes JSON5 config with the box provider, workspace, and env-secret MCP server', async () => {
    const root = temp()
    const app = appFolder()
    const result = await activation(root).activate('openclaw', app)
    expect(result).toEqual({ args: [], env: { OPENCLAW_WORKSPACE_DIR: app, [AGENT_MCP_TOKEN_ENV]: MCP.secret } })
    const path = join(root, 'home', '.openclaw', 'openclaw.json')
    const text = readFileSync(path, 'utf8')
    const config = JSON5.parse(text)
    expect(config.models.mode).toBe('merge')
    expect(config.models.providers.webbox).toEqual({
      baseUrl: 'https://webboxes.ai/api/boxes/model/v1',
      apiKey: '${DEEPSEEK_API_KEY}',
      api: 'openai-completions',
      authHeader: true,
      models: [{
        id: 'deepseek-flash',
        name: 'DeepSeek Flash',
        reasoning: false,
        input: ['text'],
        cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
        contextWindow: 128000,
        maxTokens: 16384,
      }],
    })
    expect(config.agents.defaults.model).toEqual({ primary: 'webbox/deepseek-flash' })
    expect(config.agents.defaults.workspace).toBe(app)
    expect(config.mcp.servers.acryl).toEqual({
      url: MCP.url,
      transport: 'streamable-http',
      enabled: true,
      headers: { Authorization: `Bearer \${${AGENT_MCP_TOKEN_ENV}}` },
    })
    expect(text).not.toContain(MCP.secret)
    expect(text).not.toContain('wbm_box_token')
    if (process.platform !== 'win32') expect(statSync(path).mode & 0o777).toBe(0o600)
  })

  it('merges JSON5 config, keeping comments, other settings, providers, model fallbacks and MCP servers', async () => {
    const root = temp()
    const dir = join(root, 'home', '.openclaw')
    mkdirSync(dir, { recursive: true })
    writeFileSync(join(dir, 'openclaw.json'), [
      '{',
      '  // keep me',
      '  theme: "dark",',
      '  mcp: { servers: { other: { command: "x", enabled: true, }, }, },',
      '  models: { providers: { mine: { baseUrl: "http://x/v1", apiKey: "${MINE}", api: "openai-completions", models: [{ id: "m", name: "M" }], }, }, },',
      '  agents: { defaults: { model: { primary: "mine/m", fallbacks: ["other/x"] }, workspace: "/old/workspace" } },',
      '}',
      '',
    ].join('\n'))
    const app = appFolder()
    await activation(root).activate('openclaw', app)
    const text = readFileSync(join(dir, 'openclaw.json'), 'utf8')
    const config = JSON5.parse(text)
    expect(config.theme).toBe('dark')
    expect(config.mcp.servers.other).toEqual({ command: 'x', enabled: true })
    expect(config.models.providers.mine.baseUrl).toBe('http://x/v1')
    expect(config.agents.defaults.model).toEqual({ primary: 'webbox/deepseek-flash', fallbacks: ['other/x'] })
    expect(config.agents.defaults.workspace).toBe(app)
    expect(config.mcp.servers.acryl.url).toBe(MCP.url)
  })

  it('outside a box only adds MCP and points the workspace env at the app', async () => {
    const root = temp()
    const dir = join(root, 'home', '.openclaw')
    mkdirSync(dir, { recursive: true })
    writeFileSync(join(dir, 'openclaw.json'), '{ agents: { defaults: { workspace: "/mine", model: { primary: "mine/model" } } } }\n')
    const app = appFolder()
    const result = await activation(root, { env: { HOME: join(root, 'home') } }).activate('openclaw', app)
    expect(result).toEqual({ args: [], env: { OPENCLAW_WORKSPACE_DIR: app, [AGENT_MCP_TOKEN_ENV]: MCP.secret } })
    const config = JSON5.parse(readFileSync(join(dir, 'openclaw.json'), 'utf8'))
    expect(config.agents.defaults.workspace).toBe('/mine')
    expect(config.agents.defaults.model).toEqual({ primary: 'mine/model' })
    expect(config.models).toBeUndefined()
    expect(config.mcp.servers.acryl.url).toBe(MCP.url)
  })

  it('honors OPENCLAW_CONFIG_PATH and leaves malformed JSON5 untouched', async () => {
    const root = temp()
    const custom = join(root, 'custom-openclaw.json')
    await activation(root, { env: { HOME: join(root, 'home'), ...BOX_ENV, OPENCLAW_CONFIG_PATH: custom } }).activate('openclaw', appFolder())
    expect(JSON5.parse(readFileSync(custom, 'utf8')).mcp.servers.acryl.url).toBe(MCP.url)
    writeFileSync(custom, '{ broken: ')
    const reported: unknown[] = []
    const bad = await activation(root, { env: { HOME: join(root, 'home'), ...BOX_ENV, OPENCLAW_CONFIG_PATH: custom }, report: cause => { reported.push(cause) } }).activate('openclaw', appFolder())
    expect(bad).toBeUndefined()
    expect(readFileSync(custom, 'utf8')).toBe('{ broken: ')
    expect(reported).toHaveLength(1)
  })
})

describe('Kimi activation', () => {
  it('writes config.toml provider, env-bearer MCP server and skills link in a box', async () => {
    const root = temp()
    const app = appFolder()
    const result = await activation(root).activate('kimi', app)
    expect(result).toEqual({ args: ['-m', 'webbox/deepseek-flash'], env: { [AGENT_MCP_TOKEN_ENV]: MCP.secret } })
    const dir = join(root, 'home', '.kimi-code')
    const text = readFileSync(join(dir, 'config.toml'), 'utf8')
    expect(text).toContain('[providers.webbox]')
    expect(text).toContain('type = "openai"')
    expect(text).toContain('base_url = "https://webboxes.ai/api/boxes/model/v1"')
    expect(text).toContain('api_key_env = "DEEPSEEK_API_KEY"')
    expect(text).toContain('[models."webbox/deepseek-flash"]')
    expect(text).toContain('provider = "webbox"')
    expect(text).toContain('model = "deepseek-flash"')
    expect(text).toContain('max_context_size = 128000')
    expect(text).toContain('capabilities = ["tool_use"]')
    const mcpText = readFileSync(join(dir, 'mcp.json'), 'utf8')
    expect(JSON.parse(mcpText)).toEqual({
      mcpServers: {
        acryl: { transport: 'http', url: MCP.url, bearerTokenEnvVar: AGENT_MCP_TOKEN_ENV },
      },
    })
    expect(text).not.toContain(MCP.secret)
    expect(mcpText).not.toContain(MCP.secret)
    if (process.platform !== 'win32') {
      expect(statSync(join(dir, 'config.toml')).mode & 0o777).toBe(0o600)
      expect(statSync(join(dir, 'mcp.json')).mode & 0o777).toBe(0o600)
      expect(statSync(dir).mode & 0o777).toBe(0o700)
      expect(readlinkSync(join(app, '.kimi-code', 'skills'))).toBe(join('..', '.agents', 'skills'))
    }
  })

  it('merges Kimi config and MCP servers, and outside a box adds only MCP', async () => {
    const root = temp()
    const dir = join(root, 'home', '.kimi-code')
    mkdirSync(dir, { recursive: true })
    writeFileSync(join(dir, 'config.toml'), '# my kimi config\ndefault_model = "kimi/k2"\n')
    writeFileSync(join(dir, 'mcp.json'), JSON.stringify({ mcpServers: { other: { url: 'https://example.test/mcp' } }, keep: true }))
    await activation(root).activate('kimi', appFolder())
    const text = readFileSync(join(dir, 'config.toml'), 'utf8')
    expect(text).toContain('# my kimi config')
    expect(text).toContain('default_model = "kimi/k2"')
    expect(text).toContain('[providers.webbox]')
    const mcp = JSON.parse(readFileSync(join(dir, 'mcp.json'), 'utf8'))
    expect(mcp.keep).toBe(true)
    expect(mcp.mcpServers.other).toEqual({ url: 'https://example.test/mcp' })
    expect(mcp.mcpServers.acryl.bearerTokenEnvVar).toBe(AGENT_MCP_TOKEN_ENV)

    const outside = temp()
    const home = join(outside, 'home')
    const result = await activation(outside, { env: { HOME: home } }).activate('kimi', appFolder())
    expect(result).toEqual({ args: [], env: { [AGENT_MCP_TOKEN_ENV]: MCP.secret } })
    expect(existsSync(join(home, '.kimi-code', 'config.toml'))).toBe(false)
    expect(existsSync(join(home, '.kimi-code', 'mcp.json'))).toBe(true)
  })

  it('reports malformed Kimi mcp.json without changing it', async () => {
    const root = temp()
    const dir = join(root, 'home', '.kimi-code')
    mkdirSync(dir, { recursive: true })
    const path = join(dir, 'mcp.json')
    writeFileSync(path, '{bad')
    const reported: unknown[] = []
    const result = await activation(root, { report: cause => { reported.push(cause) } }).activate('kimi', appFolder())
    expect(result).toBeUndefined()
    expect(readFileSync(path, 'utf8')).toBe('{bad')
    expect(reported).toHaveLength(1)
  })
})

describe('OMP activation', () => {
  it('writes models.yml, env-header MCP config and skills link in a box', async () => {
    const root = temp()
    const app = appFolder()
    const result = await activation(root).activate('omp', app)
    expect(result).toEqual({ args: ['--model', 'webbox/deepseek-flash'], env: { OMP_SKIP_SETUP: '1', [AGENT_MCP_TOKEN_ENV]: MCP.secret } })
    const dir = join(root, 'home', '.omp', 'agent')
    const modelsText = readFileSync(join(dir, 'models.yml'), 'utf8')
    const models = parse(modelsText) as Record<string, any>
    expect(models.providers.webbox).toEqual({
      api: 'openai-completions',
      baseUrl: 'https://webboxes.ai/api/boxes/model/v1',
      apiKey: 'DEEPSEEK_API_KEY',
      authHeader: true,
      models: [{
        id: 'deepseek-flash',
        name: 'DeepSeek Flash',
        reasoning: false,
        input: ['text'],
        contextWindow: 128000,
        maxTokens: 16384,
        supportsTools: true,
        cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
      }],
    })
    const mcpText = readFileSync(join(dir, 'mcp.json'), 'utf8')
    expect(JSON.parse(mcpText)).toEqual({
      mcpServers: {
        acryl: { type: 'http', url: MCP.url, headers: { Authorization: `Bearer \${${AGENT_MCP_TOKEN_ENV}}` } },
      },
    })
    expect(modelsText).not.toContain('wbm_box_token')
    expect(mcpText).not.toContain(MCP.secret)
    if (process.platform !== 'win32') {
      expect(statSync(join(dir, 'models.yml')).mode & 0o777).toBe(0o600)
      expect(statSync(join(dir, 'mcp.json')).mode & 0o777).toBe(0o600)
      expect(statSync(dir).mode & 0o777).toBe(0o700)
      expect(readlinkSync(join(app, '.omp', 'skills'))).toBe(join('..', '.agents', 'skills'))
    }
  })

  it('merges existing OMP models.yml and mcp.json, and outside a box adds only MCP', async () => {
    const root = temp()
    const dir = join(root, 'home', '.omp', 'agent')
    mkdirSync(dir, { recursive: true })
    writeFileSync(join(dir, 'models.yml'), '# my models\nproviders:\n  mine:\n    baseUrl: "http://x/v1"\n    apiKey: "MINE_KEY"\n    api: openai-completions\n    models:\n      - id: m\n        name: M\n')
    writeFileSync(join(dir, 'mcp.json'), JSON.stringify({ mcpServers: { other: { command: 'x' } }, keep: true }))
    await activation(root).activate('omp', appFolder())
    const text = readFileSync(join(dir, 'models.yml'), 'utf8')
    expect(text).toContain('# my models')
    const models = parse(text) as Record<string, any>
    expect(models.providers.mine.baseUrl).toBe('http://x/v1')
    expect(models.providers.webbox.apiKey).toBe('DEEPSEEK_API_KEY')
    const mcp = JSON.parse(readFileSync(join(dir, 'mcp.json'), 'utf8'))
    expect(mcp.keep).toBe(true)
    expect(mcp.mcpServers.other).toEqual({ command: 'x' })
    expect(mcp.mcpServers.acryl.url).toBe(MCP.url)

    const outside = temp()
    const home = join(outside, 'home')
    const result = await activation(outside, { env: { HOME: home } }).activate('omp', appFolder())
    expect(result).toEqual({ args: [], env: { [AGENT_MCP_TOKEN_ENV]: MCP.secret } })
    expect(result?.env.OMP_SKIP_SETUP).toBeUndefined()
    expect(existsSync(join(home, '.omp', 'agent', 'models.yml'))).toBe(false)
    expect(existsSync(join(home, '.omp', 'agent', 'mcp.json'))).toBe(true)
  })

  it('honors PI_CODING_AGENT_DIR and reports malformed models.yml', async () => {
    const root = temp()
    const agentDir = join(root, 'omp-agent')
    await activation(root, { env: { HOME: join(root, 'home'), ...BOX_ENV, PI_CODING_AGENT_DIR: agentDir } }).activate('omp', appFolder())
    expect(existsSync(join(agentDir, 'models.yml'))).toBe(true)
    expect(existsSync(join(agentDir, 'mcp.json'))).toBe(true)
    writeFileSync(join(agentDir, 'models.yml'), 'providers: [broken\n')
    const reported: unknown[] = []
    const bad = await activation(root, { env: { HOME: join(root, 'home'), ...BOX_ENV, PI_CODING_AGENT_DIR: agentDir }, report: cause => { reported.push(cause) } }).activate('omp', appFolder())
    expect(bad).toBeUndefined()
    expect(readFileSync(join(agentDir, 'models.yml'), 'utf8')).toBe('providers: [broken\n')
    expect(reported).toHaveLength(1)
  })
})

describe('MiMo Code activation', () => {
  it('writes mimocode.jsonc with box provider and env-expanded MCP entry, plus skills link', async () => {
    const root = temp()
    const app = appFolder()
    const result = await activation(root).activate('mimo-code', app)
    expect(result).toEqual({ args: ['--model', 'webbox/deepseek-flash'], env: { [AGENT_MCP_TOKEN_ENV]: MCP.secret } })
    const dir = join(root, 'home', '.config', 'mimocode')
    const text = readFileSync(join(dir, 'mimocode.jsonc'), 'utf8')
    const config = parseJsonc(text, [], { allowTrailingComma: true }) as Record<string, any>
    expect(config.provider.webbox).toEqual({
      npm: '@ai-sdk/openai-compatible',
      options: { baseURL: 'https://webboxes.ai/api/boxes/model/v1', apiKey: '{env:DEEPSEEK_API_KEY}' },
      models: {
        'deepseek-flash': {
          name: 'DeepSeek Flash',
          tool_call: true,
          limit: { context: 128000, output: 16384 },
        },
      },
    })
    expect(config.mcp.acryl).toEqual({
      type: 'remote',
      url: MCP.url,
      headers: { Authorization: `Bearer {env:${AGENT_MCP_TOKEN_ENV}}` },
      oauth: false,
      enabled: true,
    })
    expect(text).not.toContain(MCP.secret)
    expect(text).not.toContain('wbm_box_token')
    if (process.platform !== 'win32') {
      expect(statSync(join(dir, 'mimocode.jsonc')).mode & 0o777).toBe(0o600)
      expect(statSync(dir).mode & 0o777).toBe(0o700)
      expect(readlinkSync(join(app, '.mimocode', 'skills'))).toBe(join('..', '.agents', 'skills'))
    }
  })

  it('merges JSONC preserving comments, trailing commas, providers and MCP servers; outside a box adds only MCP', async () => {
    const root = temp()
    const dir = join(root, 'home', '.config', 'mimocode')
    mkdirSync(dir, { recursive: true })
    writeFileSync(join(dir, 'mimocode.jsonc'), [
      '{',
      '  // keep my theme',
      '  "theme": "dark",',
      '  "provider": { "mine": { "options": { "baseURL": "http://x/v1" }, }, },',
      '  "mcp": { "other": { "type": "remote", "url": "https://example.test/mcp", }, },',
      '}',
      '',
    ].join('\n'))
    await activation(root).activate('mimo-code', appFolder())
    const text = readFileSync(join(dir, 'mimocode.jsonc'), 'utf8')
    expect(text).toContain('// keep my theme')
    expect(text).toContain('"baseURL": "http://x/v1"')
    const config = parseJsonc(text, [], { allowTrailingComma: true }) as Record<string, any>
    expect(config.theme).toBe('dark')
    expect(config.provider.mine).toEqual({ options: { baseURL: 'http://x/v1' } })
    expect(config.provider.webbox.options.apiKey).toBe('{env:DEEPSEEK_API_KEY}')
    expect(config.mcp.other.url).toBe('https://example.test/mcp')
    expect(config.mcp.acryl.headers.Authorization).toBe(`Bearer {env:${AGENT_MCP_TOKEN_ENV}}`)

    const outside = temp()
    const home = join(outside, 'home')
    const result = await activation(outside, { env: { HOME: home } }).activate('mimo-code', appFolder())
    expect(result).toEqual({ args: [], env: { [AGENT_MCP_TOKEN_ENV]: MCP.secret } })
    const configOutside = parseJsonc(readFileSync(join(home, '.config', 'mimocode', 'mimocode.jsonc'), 'utf8'), [], { allowTrailingComma: true }) as Record<string, any>
    expect(configOutside.provider).toBeUndefined()
    expect(configOutside.mcp.acryl.url).toBe(MCP.url)
  })

  it('uses XDG_CONFIG_HOME / MIMOCODE_HOME and reports malformed JSONC', async () => {
    const root = temp()
    const xdg = join(root, 'xdg')
    await activation(root, { env: { HOME: join(root, 'home'), ...BOX_ENV, XDG_CONFIG_HOME: xdg } }).activate('mimo-code', appFolder())
    expect(existsSync(join(xdg, 'mimocode', 'mimocode.jsonc'))).toBe(true)
    const homeOverride = join(root, 'mimo-home')
    await activation(root, { env: { HOME: join(root, 'home'), ...BOX_ENV, MIMOCODE_HOME: homeOverride } }).activate('mimo-code', appFolder())
    expect(existsSync(join(homeOverride, 'config', 'mimocode.jsonc'))).toBe(true)
    const path = join(xdg, 'mimocode', 'mimocode.jsonc')
    writeFileSync(path, '{ "theme": "dark", ')
    const reported: unknown[] = []
    const bad = await activation(root, { env: { HOME: join(root, 'home'), ...BOX_ENV, XDG_CONFIG_HOME: xdg }, report: cause => { reported.push(cause) } }).activate('mimo-code', appFolder())
    expect(bad).toBeUndefined()
    expect(readFileSync(path, 'utf8')).toBe('{ "theme": "dark", ')
    expect(reported).toHaveLength(1)
  })
})

describe('Kiro activation', () => {
  it('merges env-header MCP config into ~/.kiro/settings/mcp.json with private modes', async () => {
    const root = temp()
    const result = await activation(root).activate('kiro', appFolder())
    expect(result).toEqual({ args: [], env: { [AGENT_MCP_TOKEN_ENV]: MCP.secret } })
    const dir = join(root, 'home', '.kiro', 'settings')
    const path = join(dir, 'mcp.json')
    const text = readFileSync(path, 'utf8')
    expect(JSON.parse(text)).toEqual({
      mcpServers: {
        acryl: { url: MCP.url, headers: { Authorization: `Bearer \${${AGENT_MCP_TOKEN_ENV}}` } },
      },
    })
    expect(text).not.toContain(MCP.secret)
    expect(existsSync(join(root, 'home', '.kiro', 'settings', 'cli.json'))).toBe(false)
    if (process.platform !== 'win32') {
      expect(statSync(path).mode & 0o777).toBe(0o600)
      expect(statSync(dir).mode & 0o777).toBe(0o700)
      expect(statSync(join(root, 'home', '.kiro')).mode & 0o777).toBe(0o700)
    }
  })

  it('preserves other Kiro servers, supports KIRO_HOME, and reports malformed files', async () => {
    const root = temp()
    const dir = join(root, 'home', '.kiro', 'settings')
    mkdirSync(dir, { recursive: true })
    writeFileSync(join(dir, 'mcp.json'), JSON.stringify({ mcpServers: { other: { url: 'https://example.test/mcp' } }, keep: true }))
    await activation(root).activate('kiro', appFolder())
    const data = JSON.parse(readFileSync(join(dir, 'mcp.json'), 'utf8'))
    expect(data.keep).toBe(true)
    expect(data.mcpServers.other).toEqual({ url: 'https://example.test/mcp' })
    expect(data.mcpServers.acryl.headers.Authorization).toBe(`Bearer \${${AGENT_MCP_TOKEN_ENV}}`)

    const override = temp()
    const kiroHome = join(override, 'kiro-home')
    await activation(override, { env: { HOME: join(override, 'home'), ...BOX_ENV, KIRO_HOME: kiroHome } }).activate('kiro', appFolder())
    expect(existsSync(join(kiroHome, 'settings', 'mcp.json'))).toBe(true)

    writeFileSync(join(dir, 'mcp.json'), '{bad')
    const reported: unknown[] = []
    const bad = await activation(root, { report: cause => { reported.push(cause) } }).activate('kiro', appFolder())
    expect(bad).toBeUndefined()
    expect(readFileSync(join(dir, 'mcp.json'), 'utf8')).toBe('{bad')
    expect(reported).toHaveLength(1)
  })
})

describe('Ante activation', () => {
  it('writes the box provider in catalog.json and env-header MCP config in mcp.json', async () => {
    const root = temp()
    const result = await activation(root).activate('ante', appFolder())
    expect(result).toEqual({ args: ['--provider', 'webbox', '--model', 'deepseek-flash'], env: { [AGENT_MCP_TOKEN_ENV]: MCP.secret } })
    const dir = join(root, 'home', '.ante')
    const catalogText = readFileSync(join(dir, 'catalog.json'), 'utf8')
    expect(JSON.parse(catalogText)).toEqual({
      providers: {
        webbox: {
          display_name: 'ACRYL box',
          base_url: 'https://webboxes.ai/api/boxes/model/v1',
          wire_style: 'OpenAiCompatible',
          credential: 'env:DEEPSEEK_API_KEY',
          preferred_models: [{
            id: 'deepseek-flash',
            description: 'DeepSeek Flash',
            max_tokens: 16384,
            context_limit: 128000,
            supported_efforts: [],
          }],
        },
      },
    })
    const mcpText = readFileSync(join(dir, 'mcp.json'), 'utf8')
    expect(JSON.parse(mcpText)).toEqual({
      mcpServers: {
        acryl: { url: MCP.url, headers: { Authorization: `Bearer \${${AGENT_MCP_TOKEN_ENV}}` } },
      },
    })
    expect(catalogText).not.toContain('wbm_box_token')
    expect(mcpText).not.toContain(MCP.secret)
    expect(catalogText).not.toContain('Bearer ')
    if (process.platform !== 'win32') {
      expect(statSync(join(dir, 'catalog.json')).mode & 0o777).toBe(0o600)
      expect(statSync(join(dir, 'mcp.json')).mode & 0o777).toBe(0o600)
      expect(statSync(dir).mode & 0o777).toBe(0o700)
    }
  })

  it('preserves existing Ante catalog and MCP entries, supports ANTE_HOME, and adds only MCP outside a box', async () => {
    const root = temp()
    const dir = join(root, 'home', '.ante')
    mkdirSync(dir, { recursive: true })
    writeFileSync(join(dir, 'catalog.json'), JSON.stringify({ oauth_profiles: { corp: { client_id: 'x' } }, providers: { mine: { base_url: 'http://x/v1', wire_style: 'OpenAiCompatible', credential: null } } }))
    writeFileSync(join(dir, 'mcp.json'), JSON.stringify({ mcpServers: { other: { url: 'https://example.test/mcp' } } }))
    await activation(root).activate('ante', appFolder())
    const catalog = JSON.parse(readFileSync(join(dir, 'catalog.json'), 'utf8'))
    expect(catalog.oauth_profiles).toEqual({ corp: { client_id: 'x' } })
    expect(catalog.providers.mine.base_url).toBe('http://x/v1')
    expect(catalog.providers.webbox.wire_style).toBe('OpenAiCompatible')
    const mcp = JSON.parse(readFileSync(join(dir, 'mcp.json'), 'utf8'))
    expect(mcp.mcpServers.other).toEqual({ url: 'https://example.test/mcp' })
    expect(mcp.mcpServers.acryl.url).toBe(MCP.url)

    const override = temp()
    const anteHome = join(override, 'ante-home')
    await activation(override, { env: { HOME: join(override, 'home'), ...BOX_ENV, ANTE_HOME: anteHome } }).activate('ante', appFolder())
    expect(existsSync(join(anteHome, 'catalog.json'))).toBe(true)
    expect(existsSync(join(anteHome, 'mcp.json'))).toBe(true)

    const outside = temp()
    const home = join(outside, 'home')
    const result = await activation(outside, { env: { HOME: home } }).activate('ante', appFolder())
    expect(result).toEqual({ args: [], env: { [AGENT_MCP_TOKEN_ENV]: MCP.secret } })
    expect(existsSync(join(home, '.ante', 'catalog.json'))).toBe(false)
    expect(existsSync(join(home, '.ante', 'mcp.json'))).toBe(true)
  })

  it('reports malformed Ante files without changing them', async () => {
    const root = temp()
    const dir = join(root, 'home', '.ante')
    mkdirSync(dir, { recursive: true })
    writeFileSync(join(dir, 'catalog.json'), '{bad')
    const reported: unknown[] = []
    const result = await activation(root, { report: cause => { reported.push(cause) } }).activate('ante', appFolder())
    expect(result).toBeUndefined()
    expect(readFileSync(join(dir, 'catalog.json'), 'utf8')).toBe('{bad')
    expect(reported).toHaveLength(1)
  })
})

describe('Devin activation', () => {
  it('writes env-expanded MCP config into ~/.config/devin/mcp_config.json with private modes', async () => {
    const root = temp()
    const result = await activation(root).activate('devin', appFolder())
    expect(result).toEqual({ args: [], env: { [AGENT_MCP_TOKEN_ENV]: MCP.secret } })
    const dir = join(root, 'home', '.config', 'devin')
    const path = join(dir, 'mcp_config.json')
    const text = readFileSync(path, 'utf8')
    expect(parseJsonc(text, [], { allowTrailingComma: true })).toEqual({
      mcpServers: {
        acryl: { url: MCP.url, transport: 'http', headers: { Authorization: `Bearer {env:${AGENT_MCP_TOKEN_ENV}}` } },
      },
    })
    expect(text).not.toContain(MCP.secret)
    if (process.platform !== 'win32') {
      expect(statSync(path).mode & 0o777).toBe(0o600)
      expect(statSync(dir).mode & 0o777).toBe(0o700)
    }
  })

  it('merges JSONC preserving comments, trailing commas and other servers; honors XDG_CONFIG_HOME; leaves malformed files', async () => {
    const root = temp()
    const dir = join(root, 'home', '.config', 'devin')
    mkdirSync(dir, { recursive: true })
    writeFileSync(join(dir, 'mcp_config.json'), [
      '{',
      '  // keep my server',
      '  "mcpServers": {',
      '    "other": { "url": "https://example.test/mcp", "transport": "http", },',
      '  },',
      '}',
      '',
    ].join('\n'))
    await activation(root).activate('devin', appFolder())
    const text = readFileSync(join(dir, 'mcp_config.json'), 'utf8')
    expect(text).toContain('// keep my server')
    const data = parseJsonc(text, [], { allowTrailingComma: true }) as Record<string, any>
    expect(data.mcpServers.other.url).toBe('https://example.test/mcp')
    expect(data.mcpServers.acryl.headers.Authorization).toBe(`Bearer {env:${AGENT_MCP_TOKEN_ENV}}`)

    const override = temp()
    const xdg = join(override, 'xdg')
    await activation(override, { env: { HOME: join(override, 'home'), ...BOX_ENV, XDG_CONFIG_HOME: xdg } }).activate('devin', appFolder())
    expect(existsSync(join(xdg, 'devin', 'mcp_config.json'))).toBe(true)

    writeFileSync(join(dir, 'mcp_config.json'), '{ "mcpServers": ')
    const reported: unknown[] = []
    const bad = await activation(root, { report: cause => { reported.push(cause) } }).activate('devin', appFolder())
    expect(bad).toBeUndefined()
    expect(readFileSync(join(dir, 'mcp_config.json'), 'utf8')).toBe('{ "mcpServers": ')
    expect(reported).toHaveLength(1)
  })
})

describe('Antigravity activation', () => {
  it('keeps the literal MCP token in a private HOME under appHome', async () => {
    const root = temp()
    const result = await activation(root).activate('antigravity', appFolder())
    const homeDir = join(root, 'app-home', 'agent-activation', 'antigravity', 'home')
    expect(result).toEqual({ args: [], env: { HOME: homeDir, AGY_CLI_DISABLE_AUTO_UPDATE: 'true' } })
    const dir = join(homeDir, '.gemini', 'config')
    const path = join(dir, 'mcp_config.json')
    const text = readFileSync(path, 'utf8')
    expect(JSON.parse(text)).toEqual({
      mcpServers: {
        acryl: { serverUrl: MCP.url, headers: { Authorization: `Bearer ${MCP.secret}` } },
      },
    })
    expect(existsSync(join(root, 'home', '.gemini'))).toBe(false)
    if (process.platform !== 'win32') {
      expect(statSync(path).mode & 0o777).toBe(0o600)
      expect(statSync(dir).mode & 0o777).toBe(0o700)
      expect(statSync(homeDir).mode & 0o777).toBe(0o700)
      expect(statSync(join(homeDir, '.gemini')).mode & 0o777).toBe(0o700)
    }
  })

  it('preserves other private servers and reports malformed private config', async () => {
    const root = temp()
    const dir = join(root, 'app-home', 'agent-activation', 'antigravity', 'home', '.gemini', 'config')
    mkdirSync(dir, { recursive: true })
    writeFileSync(join(dir, 'mcp_config.json'), JSON.stringify({ mcpServers: { other: { serverUrl: 'https://example.test/mcp' } } }))
    await activation(root).activate('antigravity', appFolder())
    const data = JSON.parse(readFileSync(join(dir, 'mcp_config.json'), 'utf8'))
    expect(data.mcpServers.other).toEqual({ serverUrl: 'https://example.test/mcp' })
    expect(data.mcpServers.acryl.serverUrl).toBe(MCP.url)

    writeFileSync(join(dir, 'mcp_config.json'), '{bad')
    const reported: unknown[] = []
    const bad = await activation(root, { report: cause => { reported.push(cause) } }).activate('antigravity', appFolder())
    expect(bad).toBeUndefined()
    expect(readFileSync(join(dir, 'mcp_config.json'), 'utf8')).toBe('{bad')
    expect(reported).toHaveLength(1)
  })
})

describe('Autohand activation', () => {
  it('writes the box provider and literal MCP token only into its private config under appHome', async () => {
    const root = temp()
    const app = appFolder()
    const result = await activation(root).activate('autohand', app)
    const path = join(root, 'app-home', 'agent-activation', 'autohand', 'config.json')
    expect(result).toEqual({ args: [], env: { AUTOHAND_CONFIG: path } })
    const text = readFileSync(path, 'utf8')
    const data = JSON.parse(text)
    expect(data.provider).toBe('custom:webbox')
    expect(data.model).toBe('deepseek-flash')
    expect(data.customProviders.webbox).toEqual({
      id: 'webbox',
      displayName: 'ACRYL box',
      apiFormat: 'openai-compatible',
      baseUrl: 'https://webboxes.ai/api/boxes/model/v1',
      apiKey: 'wbm_box_token',
      apiKeyRequired: true,
      model: 'deepseek-flash',
      contextWindow: 128000,
      models: [{ id: 'deepseek-flash', label: 'DeepSeek Flash', contextWindow: 128000 }],
    })
    expect(data.mcp).toEqual({
      enabled: true,
      servers: [{
        name: 'acryl',
        transport: 'http',
        url: MCP.url,
        headers: { Authorization: `Bearer ${MCP.secret}` },
        autoConnect: true,
      }],
    })
    expect(existsSync(join(root, 'home', '.autohand'))).toBe(false)
    if (process.platform !== 'win32') {
      expect(statSync(path).mode & 0o777).toBe(0o600)
      expect(statSync(join(root, 'app-home', 'agent-activation', 'autohand')).mode & 0o777).toBe(0o700)
      expect(readlinkSync(join(app, '.autohand', 'skills'))).toBe(join('..', '.agents', 'skills'))
    }
  })

  it('preserves private servers/providers, supports MCP-only outside a box, and reports malformed config', async () => {
    const root = temp()
    const dir = join(root, 'app-home', 'agent-activation', 'autohand')
    mkdirSync(dir, { recursive: true })
    writeFileSync(join(dir, 'config.json'), JSON.stringify({ customProviders: { mine: { id: 'mine' } }, mcp: { enabled: true, servers: [{ name: 'other', transport: 'http', url: 'https://example.test/mcp' }] } }))
    await activation(root).activate('autohand', appFolder())
    const data = JSON.parse(readFileSync(join(dir, 'config.json'), 'utf8'))
    expect(data.customProviders.mine).toEqual({ id: 'mine' })
    expect(data.mcp.servers.find((server: any) => server.name === 'other').url).toBe('https://example.test/mcp')
    expect(data.mcp.servers.find((server: any) => server.name === 'acryl').headers.Authorization).toBe(`Bearer ${MCP.secret}`)

    const outside = temp()
    const result = await activation(outside, { env: { HOME: join(outside, 'home') } }).activate('autohand', appFolder())
    const outsidePath = join(outside, 'app-home', 'agent-activation', 'autohand', 'config.json')
    expect(result).toEqual({ args: [], env: { AUTOHAND_CONFIG: outsidePath } })
    const outsideData = JSON.parse(readFileSync(outsidePath, 'utf8'))
    expect(outsideData.provider).toBeUndefined()
    expect(outsideData.customProviders).toBeUndefined()
    expect(outsideData.mcp.servers[0].headers.Authorization).toBe(`Bearer ${MCP.secret}`)

    writeFileSync(join(dir, 'config.json'), '{bad')
    const reported: unknown[] = []
    const bad = await activation(root, { report: cause => { reported.push(cause) } }).activate('autohand', appFolder())
    expect(bad).toBeUndefined()
    expect(readFileSync(join(dir, 'config.json'), 'utf8')).toBe('{bad')
    expect(reported).toHaveLength(1)
  })
})


describe('Trae activation', () => {
  it('keeps traecli.toml and .env private under appHome, with the token only in .env, and links .trae/skills', async () => {
    const root = temp()
    const app = appFolder()
    const result = await activation(root).activate('trae', app)
    const homeDir = join(root, 'app-home', 'agent-activation', 'trae', 'home')
    expect(result).toEqual({ args: [], env: { TRAE_HOME: homeDir } })
    const toml = readFileSync(join(homeDir, 'traecli.toml'), 'utf8')
    expect(toml).toContain('[mcp_servers.acryl]')
    expect(toml).toContain(`url = ${JSON.stringify(MCP.url)}`)
    expect(toml).toContain('bearer_token_env_var = "ACRYL_MCP_TOKEN"')
    expect(toml).not.toContain(MCP.secret)
    const envText = readFileSync(join(homeDir, '.env'), 'utf8')
    expect(envText).toBe(`${AGENT_MCP_TOKEN_ENV}=${MCP.secret}\n`)
    expect(existsSync(join(root, 'home', '.trae'))).toBe(false)
    if (process.platform !== 'win32') {
      expect(statSync(homeDir).mode & 0o777).toBe(0o700)
      expect(statSync(join(homeDir, 'traecli.toml')).mode & 0o777).toBe(0o600)
      expect(statSync(join(homeDir, '.env')).mode & 0o777).toBe(0o600)
      expect(readlinkSync(join(app, '.trae', 'skills'))).toBe(join('..', '.agents', 'skills'))
    }
  })

  it('returns undefined without MCP and writes nothing', async () => {
    const root = temp()
    const result = await activation(root, { mcp: () => undefined }).activate('trae', appFolder())
    expect(result).toBeUndefined()
    expect(existsSync(join(root, 'app-home', 'agent-activation', 'trae'))).toBe(false)
    expect(existsSync(join(root, 'home', '.trae'))).toBe(false)
  })
})
