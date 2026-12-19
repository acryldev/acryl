/**
 * What a known terminal agent gets when it starts in an ACRYL app folder: its instructions point at the app's canonical AGENTS.md and skills,
 * its own MCP configuration reaches ACRYL's agent-control gateway, and in a box that takes a custom OpenAI-compatible address it talks to the
 * box's model proxy instead of holding a provider key. Slice 1 covers the four acceptance agents (Claude Code, Codex, Pi, OpenCode);
 * slice 2 adds the other catalog agents whose own documentation defines the format: Gemini CLI, Qwen Code, GitHub Copilot CLI, Amp, Aider,
 * Grok, Mistral Vibe, Crush and Droid; slice 3 adds Goose's OpenAI-compatible box proxy and MCP extension config; slice 4 adds Cursor's
 * global mcp.json and per-session MCP approval, and Kilo's JSONC config merge (MCP extension and box model provider). Slice 5 adds Command Code
 * (BYOK box provider + ~/.commandcode/mcp.json), Auggie (~/.augment/settings.json), Cline (~/.cline MCP settings + OpenAI-compatible provider),
 * Continue (~/.continue/config.yaml) and OpenClaw (~/.openclaw/openclaw.json JSON5). Slice 6a adds Kimi Code (~/.kimi-code/config.toml + mcp.json),
 * OMP (~/.omp/agent/models.yml + mcp.json) and MiMo Code (~/.config/mimocode/mimocode.jsonc), all with env-referenced secrets. Slice 6b adds Kiro
 * (~/.kiro/settings/mcp.json, sign-in), Ante (~/.ante/catalog.json + mcp.json, box proxy) and Devin (~/.config/devin/mcp_config.json, sign-in). Slice 6c adds
 * Antigravity (private HOME with .gemini/config/mcp_config.json, sign-in) and Autohand (private config under appHome, box proxy); both keep the literal
 * MCP token only in a 0600 file in a 0700 folder under appHome. Slice 6d adds Trae (private TRAE_HOME with traecli.toml and .env).
 *
 * Every file written here either points at existing app content or is private to this run (0600 under the app home or the agent's own home).
 * User edits are never overwritten.
 */

import { randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { chmod, lstat, mkdir, readFile, rename, rm, symlink, writeFile } from 'node:fs/promises'
import { dirname, isAbsolute, join, relative } from 'node:path'
import type { AgentControlMcpAccess } from '@acryldev/control'
import JSON5 from 'json5'
import { applyEdits, modify, parse as parseJsonc, type ParseError } from 'jsonc-parser'
import { isMap, isSeq, parseDocument, type Document, type YAMLMap, type YAMLSeq } from 'yaml'

/** The environment variable carrying the agent-control gateway's bearer secret to an agent launch. */
export const AGENT_MCP_TOKEN_ENV = 'ACRYL_MCP_TOKEN'
/** The canonical guide every generated app carries; each agent's own file only points here. */
const AGENTS_FILE = 'AGENTS.md'
const POINTER_TEXT = '@AGENTS.md\n'
const READ_POINTER_TEXT = 'Read AGENTS.md in the project root.\n'
const ACTIVATED_AGENTS: ReadonlySet<string> = new Set([
  'claude', 'codex', 'pi', 'opencode',
  'gemini', 'qwen', 'copilot', 'amp', 'aider', 'grok', 'mistral-vibe', 'crush', 'droid', 'goose', 'cursor', 'kilo',
  'command-code', 'aug', 'cline', 'continue', 'openclaw',
  'kimi', 'omp', 'mimo-code',
  'kiro', 'ante', 'devin',
  'antigravity', 'autohand',
  'trae',
])
const MCP_SERVER_NAME = 'acryl'
const MARKER_START = '# >>> acryl-agent-activation >>>'
const MARKER_END = '# <<< acryl-agent-activation <<<'
const MODEL_PROXY_ALIAS = 'deepseek-flash'

/** What one agent launch receives beyond the agent's own command and settings. */
export interface AgentActivationResult {
  readonly args: readonly string[]
  readonly env: Readonly<Record<string, string>>
}

/** Prepares a known agent before its terminal process starts. */
export interface AgentActivationPort {
  /**
   * @param agentId - the catalog agent id.
   * @param cwd - the folder the agent starts in.
   * @returns extra arguments and environment, or undefined when nothing applies.
   */
  activate(agentId: string, cwd: string): Promise<AgentActivationResult | undefined>
}

export interface AgentActivationOptions {
  /** The app's own ACRYL home where private launch configs are written. */
  readonly appHome: string
  /** The environment the launch inherits (HOME, CODEX_HOME, PI_CODING_AGENT_DIR, DEEPSEEK_BASE_URL, DEEPSEEK_API_KEY). */
  readonly env: NodeJS.ProcessEnv
  /** The running agent-control MCP gateway, read at each launch so a restart's new secret and port are picked up. */
  readonly mcp?: () => AgentControlMcpAccess | undefined
  /** Where a best-effort activation failure is logged; the agent still starts. */
  readonly report?: (cause: unknown) => void
}

/**
 * The box model proxy's root URL when this launch runs with one (`<root>/v1` for OpenAI-compatible agents, `<root>/anthropic` for
 * Anthropic-compatible ones). The box entrypoint exports it as DEEPSEEK_BASE_URL and points the app itself at the Anthropic side.
 * @param env - the launch environment.
 * @returns the proxy root without a trailing `/anthropic`, or undefined outside a box.
 */
export function modelProxyRoot(env: NodeJS.ProcessEnv): string | undefined {
  const base = env.DEEPSEEK_BASE_URL?.trim()
  if (base === undefined || base === '') return undefined
  return base.replace(/\/anthropic\/?$/u, '').replace(/\/+$/u, '')
}

/**
 * The model line Settings > Agents shows for one known agent.
 * @param agentId - the catalog agent id.
 * @param env - the Host's environment, which says whether a box model proxy is configured.
 * @returns the sentence, or null for an agent outside this slice.
 */
export function activationNote(agentId: string, env: NodeJS.ProcessEnv = {}): string | null {
  const box = modelProxyRoot(env) !== undefined
  switch (agentId) {
    case 'claude':
    case 'codex':
    case 'copilot':
    case 'gemini':
    case 'amp':
    case 'droid':
    case 'aug':
    case 'kiro':
    case 'devin':
      return box ? 'Sign in inside the box.' : 'Sign in with your own account.'
    case 'antigravity':
      return `${box ? 'Sign in inside the box.' : 'Sign in with your own account.'} Its sign-in lives in ACRYL's private home, so an existing Antigravity sign-in on this machine is not reused.`
    case 'autohand':
      return box ? 'Sign in inside the box. Uses the box model proxy.' : 'Sign in with your own account. Uses your own model settings.'
    case 'trae':
      return `${box ? 'Sign in inside the box.' : 'Sign in with your own account.'} Its sign-in lives in ACRYL's private home, so an existing Trae sign-in on this machine is not reused. The install is about 590 MiB on disk.`
    case 'cursor': {
      const note = box ? 'Sign in inside the box.' : 'Sign in with your own account.'
      return cursorNeedsApproval(env) ? `${note} Approve the acryl MCP server in Cursor.` : note
    }
    case 'pi':
    case 'opencode':
    case 'qwen':
    case 'aider':
    case 'grok':
    case 'mistral-vibe':
    case 'crush':
    case 'goose':
    case 'kilo':
    case 'command-code':
    case 'cline':
    case 'continue':
    case 'openclaw':
    case 'kimi':
    case 'ante':
      return box ? 'Uses the box model proxy.' : 'Uses your own model settings.'
    case 'omp':
      return `${box ? 'Uses the box model proxy.' : 'Uses your own model settings.'} The OMP full-screen TUI is near the 1 GiB box limit; headless mode is the reliable way.`
    case 'mimo-code':
      return `${box ? 'Uses the box model proxy.' : 'Uses your own model settings.'} The MiMo Code full-screen TUI is near the 1 GiB box limit; headless mode is the reliable way.`
    default:
      return null
  }
}

/** Prepares a catalog agent for one launch. */
export class AgentActivation implements AgentActivationPort {
  constructor(private readonly options: AgentActivationOptions) {}

  async activate(agentId: string, cwd: string): Promise<AgentActivationResult | undefined> {
    if (!ACTIVATED_AGENTS.has(agentId)) return undefined
    const args: string[] = []
    const env: Record<string, string> = {}
    const step = async (work: () => Promise<AgentActivationResult | undefined>): Promise<void> => {
      try {
        const result = await work()
        if (result === undefined) return
        args.push(...result.args)
        Object.assign(env, result.env)
      } catch (cause) {
        this.options.report?.(cause)
      }
    }
    switch (agentId) {
      case 'claude':
        await step(async () => {
          await ensureClaudeInstructions(cwd)
          return undefined
        })
        await step(() => prepareClaude(this.options))
        break
      case 'codex':
        await step(() => prepareCodex(this.options))
        break
      case 'pi':
        await step(() => preparePi(this.options))
        break
      case 'opencode':
        await step(() => prepareOpenCode(this.options))
        break
      case 'gemini':
        await step(async () => {
          await ensureGeminiInstructions(cwd)
          return undefined
        })
        await step(() => prepareGemini(this.options))
        break
      case 'qwen':
        await step(async () => {
          await ensureQwenInstructions(cwd)
          return undefined
        })
        await step(() => prepareQwen(this.options))
        break
      case 'copilot':
        await step(async () => {
          await ensureCopilotInstructions(cwd)
          return undefined
        })
        await step(() => prepareCopilot(this.options))
        break
      case 'amp':
        await step(() => prepareAmp(this.options))
        break
      case 'aider':
        await step(async () => {
          await ensureAiderInstructions(cwd)
          return undefined
        })
        await step(() => prepareAider(this.options, cwd))
        break
      case 'grok':
        await step(() => prepareGrok(this.options))
        break
      case 'mistral-vibe':
        await step(() => prepareVibe(this.options))
        break
      case 'crush':
        await step(() => prepareCrush(this.options))
        break
      case 'droid':
        await step(() => prepareDroid(this.options))
        break
      case 'goose':
        await step(() => prepareGoose(this.options))
        break
      case 'cursor':
        await step(() => prepareCursor(this.options))
        break
      case 'kilo':
        await step(() => prepareKilo(this.options))
        break
      case 'command-code':
        await step(async () => {
          await ensureSkillLink(cwd, '.commandcode/skills')
          return undefined
        })
        await step(() => prepareCommandCode(this.options))
        break
      case 'aug':
        await step(() => prepareAuggie(this.options))
        break
      case 'cline':
        await step(() => prepareCline(this.options))
        break
      case 'continue':
        await step(async () => {
          await ensureSkillLink(cwd, '.continue/skills')
          return undefined
        })
        await step(() => prepareContinue(this.options))
        break
      case 'openclaw':
        await step(() => prepareOpenClaw(this.options, cwd))
        break
      case 'kimi':
        await step(async () => {
          await ensureSkillLink(cwd, '.kimi-code/skills')
          return undefined
        })
        await step(() => prepareKimi(this.options))
        break
      case 'omp':
        await step(async () => {
          await ensureSkillLink(cwd, '.omp/skills')
          return undefined
        })
        await step(() => prepareOmp(this.options))
        break
      case 'mimo-code':
        await step(async () => {
          await ensureSkillLink(cwd, '.mimocode/skills')
          return undefined
        })
        await step(() => prepareMimo(this.options))
        break
      case 'kiro':
        await step(() => prepareKiro(this.options))
        break
      case 'ante':
        await step(() => prepareAnte(this.options))
        break
      case 'devin':
        await step(() => prepareDevin(this.options))
        break
      case 'antigravity':
        await step(() => prepareAntigravity(this.options))
        break
      case 'autohand':
        await step(async () => {
          await ensureSkillLink(cwd, '.autohand/skills')
          return undefined
        })
        await step(() => prepareAutohand(this.options))
        break
      case 'trae':
        await step(async () => {
          await ensureSkillLink(cwd, '.trae/skills')
          return undefined
        })
        await step(() => prepareTrae(this.options))
        break
    }
    return args.length === 0 && Object.keys(env).length === 0 ? undefined : { args, env }
  }
}

/**
 * Ensure Claude Code's instruction files point at the app's canonical ones without overwriting user edits: CLAUDE.md becomes `@AGENTS.md`
 * when absent or when it is still an exact duplicate of AGENTS.md, and `.claude/skills` links to `.agents/skills` when missing.
 * @param cwd - the folder the agent starts in (the app folder).
 */
export async function ensureClaudeInstructions(cwd: string): Promise<void> {
  await ensurePointerFile(cwd, 'CLAUDE.md', POINTER_TEXT)
  await ensureSkillLink(cwd, '.claude/skills')
}

/** Gemini CLI: GEMINI.md imports AGENTS.md, and project skills live in `.gemini/skills`. */
export async function ensureGeminiInstructions(cwd: string): Promise<void> {
  await ensurePointerFile(cwd, 'GEMINI.md', POINTER_TEXT)
  await ensureSkillLink(cwd, '.gemini/skills')
}

/** Qwen Code: QWEN.md imports AGENTS.md (it also reads AGENTS.md), and skills live in `.qwen/skills`. */
export async function ensureQwenInstructions(cwd: string): Promise<void> {
  await ensurePointerFile(cwd, 'QWEN.md', POINTER_TEXT)
  await ensureSkillLink(cwd, '.qwen/skills')
}

/** GitHub Copilot: repository instructions live in `.github/copilot-instructions.md`, and project skills in `.github/skills`. */
export async function ensureCopilotInstructions(cwd: string): Promise<void> {
  await ensurePointerFile(cwd, '.github/copilot-instructions.md', READ_POINTER_TEXT)
  await ensureSkillLink(cwd, '.github/skills')
}

/** Aider: CONVENTIONS.md is the project conventions file; point it at AGENTS.md. */
export async function ensureAiderInstructions(cwd: string): Promise<void> {
  await ensurePointerFile(cwd, 'CONVENTIONS.md', READ_POINTER_TEXT)
}

async function ensurePointerFile(cwd: string, relativeFile: string, text: string): Promise<boolean> {
  const agents = await readText(join(cwd, AGENTS_FILE))
  if (agents === undefined) return false
  const path = join(cwd, relativeFile)
  const current = await readText(path)
  if (current === undefined || current === agents) {
    await mkdir(dirname(path), { recursive: true })
    await writeFile(path, text)
  }
  return true
}

async function ensureSkillLink(cwd: string, relativeLink: string): Promise<void> {
  const canonical = join(cwd, '.agents', 'skills')
  if (!await pathExists(canonical)) return
  const link = join(cwd, relativeLink)
  if (await pathExists(link)) return
  await mkdir(dirname(link), { recursive: true })
  if (process.platform === 'win32') await symlink(canonical, link, 'junction')
  else await symlink(relative(dirname(link), canonical), link, 'dir')
}

async function prepareClaude(options: AgentActivationOptions): Promise<AgentActivationResult | undefined> {
  const mcp = options.mcp?.()
  if (mcp === undefined) return undefined
  const path = join(options.appHome, 'agent-activation', 'claude-mcp.json')
  const config = { mcpServers: { [MCP_SERVER_NAME]: { type: 'http', url: mcp.url, headers: { Authorization: bearer(mcp.secret) } } } }
  await writePrivateFile(path, `${JSON.stringify(config)}\n`)
  return { args: ['--mcp-config', path, '--allowedTools', 'mcp__acryl'], env: {} }
}

async function prepareCodex(options: AgentActivationOptions): Promise<AgentActivationResult | undefined> {
  const mcp = options.mcp?.()
  if (mcp === undefined) return undefined
  const home = homeOf(options.env)
  const codexHome = options.env.CODEX_HOME?.trim() || (home === undefined ? undefined : join(home, '.codex'))
  if (codexHome === undefined) return undefined
  const profile = 'acryl-activation'
  const contents = [
    '# Generated by ACRYL for terminal agents; rewritten on each launch.',
    '[mcp_servers.acryl]',
    `url = ${JSON.stringify(mcp.url)}`,
    `bearer_token_env_var = ${JSON.stringify(AGENT_MCP_TOKEN_ENV)}`,
    '',
  ].join('\n')
  await writePrivateFile(join(codexHome, `${profile}.config.toml`), contents)
  return { args: ['--profile', profile], env: { [AGENT_MCP_TOKEN_ENV]: mcp.secret } }
}

async function preparePi(options: AgentActivationOptions): Promise<AgentActivationResult | undefined> {
  const mcp = options.mcp?.()
  if (mcp === undefined) return undefined
  const home = homeOf(options.env)
  const agentDir = options.env.PI_CODING_AGENT_DIR?.trim() || (home === undefined ? undefined : join(home, '.pi', 'agent'))
  if (agentDir === undefined) return undefined
  const path = join(agentDir, 'mcp.json')
  const raw = await readText(path)
  let data: Record<string, unknown> = {}
  if (raw !== undefined && raw.trim() !== '') {
    try {
      const parsed: unknown = JSON.parse(raw)
      if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('not a JSON object')
      data = parsed as Record<string, unknown>
    } catch {
      options.report?.(new Error(`Pi's MCP configuration at ${path} is not a JSON object, so ACRYL left it unchanged.`))
      return undefined
    }
  }
  const existing = data.mcpServers
  const servers = existing !== null && typeof existing === 'object' && !Array.isArray(existing) ? existing as Record<string, unknown> : {}
  const merged = {
    ...data,
    mcpServers: { ...servers, [MCP_SERVER_NAME]: { url: mcp.url, headers: { Authorization: `Bearer \${` + AGENT_MCP_TOKEN_ENV + '}' } } },
  }
  await writePrivateFile(path, `${JSON.stringify(merged, null, 2)}\n`)
  return { args: [], env: { [AGENT_MCP_TOKEN_ENV]: mcp.secret } }
}

async function prepareOpenCode(options: AgentActivationOptions): Promise<AgentActivationResult | undefined> {
  const mcp = options.mcp?.()
  const root = modelProxyRoot(options.env)
  if (mcp === undefined && root === undefined) return undefined
  const config: Record<string, unknown> = { $schema: 'https://opencode.ai/config.json' }
  if (mcp !== undefined) {
    config.mcp = {
      [MCP_SERVER_NAME]: {
        type: 'remote',
        url: mcp.url,
        enabled: true,
        headers: { Authorization: `Bearer {env:${AGENT_MCP_TOKEN_ENV}}` },
      },
    }
  }
  if (root !== undefined) {
    config.provider = {
      webbox: {
        name: 'WebBoxes model proxy',
        npm: '@ai-sdk/openai-compatible',
        options: { baseURL: `${root}/v1`, apiKey: '{env:DEEPSEEK_API_KEY}' },
        models: {
          'deepseek-flash': { name: 'DeepSeek Flash' },
          'deepseek-chat': { name: 'DeepSeek Chat' },
          'deepseek-reasoner': { name: 'DeepSeek Reasoner' },
        },
      },
    }
    config.model = 'webbox/deepseek-flash'
  }
  const path = join(options.appHome, 'agent-activation', 'opencode.json')
  await writePrivateFile(path, `${JSON.stringify(config, null, 2)}\n`)
  // OpenCode's Bun runtime unpacks its OpenTUI native library into TMPDIR; a box's /tmp is mounted noexec, so keep it on the app's writable disk.
  const tempDir = join(options.appHome, 'agent-activation', 'tmp')
  await mkdir(tempDir, { recursive: true, mode: 0o700 })
  const env: Record<string, string> = { OPENCODE_CONFIG: path, TMPDIR: tempDir, BUN_TMPDIR: tempDir }
  if (mcp !== undefined) env[AGENT_MCP_TOKEN_ENV] = mcp.secret
  return { args: [], env }
}

async function prepareGemini(options: AgentActivationOptions): Promise<AgentActivationResult | undefined> {
  const mcp = options.mcp?.()
  if (mcp === undefined) return undefined
  const home = homeOf(options.env)
  const geminiHome = options.env.GEMINI_CLI_HOME?.trim() || (home === undefined ? undefined : join(home, '.gemini'))
  if (geminiHome === undefined) return undefined
  const path = join(geminiHome, 'settings.json')
  const merged = await mergeJsonFile(path, 'Gemini', options.report, data => {
    const servers = recordOf(data.mcpServers)
    return {
      ...data,
      mcpServers: {
        ...servers,
        [MCP_SERVER_NAME]: { url: mcp.url, type: 'http', headers: { Authorization: bearer(mcp.secret) } },
      },
    }
  })
  return merged ? { args: [], env: {} } : undefined
}

async function prepareQwen(options: AgentActivationOptions): Promise<AgentActivationResult | undefined> {
  const mcp = options.mcp?.()
  const root = modelProxyRoot(options.env)
  const args: string[] = []
  const env: Record<string, string> = {}
  if (mcp !== undefined) {
    const path = join(options.appHome, 'agent-activation', 'qwen-mcp.json')
    const config = { mcpServers: { [MCP_SERVER_NAME]: { httpUrl: mcp.url, headers: { Authorization: bearer(mcp.secret) } } } }
    await writePrivateFile(path, `${JSON.stringify(config)}\n`)
    args.push('--mcp-config', path)
  }
  if (root !== undefined) {
    env.OPENAI_BASE_URL = `${root}/v1`
    env.OPENAI_MODEL = MODEL_PROXY_ALIAS
    const key = options.env.DEEPSEEK_API_KEY?.trim()
    if (key) env.OPENAI_API_KEY = key
    args.push('--auth-type', 'openai')
  }
  return args.length === 0 && Object.keys(env).length === 0 ? undefined : { args, env }
}

async function prepareCopilot(options: AgentActivationOptions): Promise<AgentActivationResult | undefined> {
  const mcp = options.mcp?.()
  if (mcp === undefined) return undefined
  const path = join(options.appHome, 'agent-activation', 'copilot-mcp.json')
  const config = {
    mcpServers: {
      [MCP_SERVER_NAME]: { tools: ['*'], type: 'http', url: mcp.url, headers: { Authorization: bearer(mcp.secret) } },
    },
  }
  await writePrivateFile(path, `${JSON.stringify(config)}\n`)
  return { args: ['--additional-mcp-config', `@${path}`], env: {} }
}

async function prepareAmp(options: AgentActivationOptions): Promise<AgentActivationResult | undefined> {
  const mcp = options.mcp?.()
  if (mcp === undefined) return undefined
  const path = join(options.appHome, 'agent-activation', 'amp-mcp.json')
  const config = { [MCP_SERVER_NAME]: { type: 'http', url: mcp.url, headers: { Authorization: bearer(mcp.secret) } } }
  await writePrivateFile(path, `${JSON.stringify(config)}\n`)
  return { args: ['--mcp-config', path], env: {} }
}

async function prepareAider(options: AgentActivationOptions, cwd: string): Promise<AgentActivationResult | undefined> {
  const args: string[] = []
  const env: Record<string, string> = {}
  const conventions = await readText(join(cwd, 'CONVENTIONS.md'))
  if (conventions !== undefined && conventions !== READ_POINTER_TEXT && conventions !== POINTER_TEXT) args.push('--read', 'CONVENTIONS.md')
  if (await pathExists(join(cwd, AGENTS_FILE))) args.push('--read', AGENTS_FILE)
  const root = modelProxyRoot(options.env)
  if (root !== undefined) {
    env.AIDER_OPENAI_API_BASE = `${root}/v1`
    env.AIDER_OPENAI_API_KEY = options.env.DEEPSEEK_API_KEY?.trim() ?? ''
    args.push('--model', 'openai/' + MODEL_PROXY_ALIAS)
  }
  return args.length === 0 && Object.keys(env).length === 0 ? undefined : { args, env }
}

async function prepareGrok(options: AgentActivationOptions): Promise<AgentActivationResult | undefined> {
  const mcp = options.mcp?.()
  const root = modelProxyRoot(options.env)
  if (mcp === undefined && root === undefined) return undefined
  const home = homeOf(options.env)
  const grokHome = options.env.GROK_HOME?.trim() || (home === undefined ? undefined : join(home, '.grok'))
  if (grokHome === undefined) return undefined
  const blocks: string[] = []
  if (mcp !== undefined) {
    blocks.push([
      '[mcp_servers.acryl]',
      `url = ${JSON.stringify(mcp.url)}`,
      'enabled = true',
      '',
      '[mcp_servers.acryl.headers]',
      `Authorization = ${JSON.stringify('Bearer ${' + AGENT_MCP_TOKEN_ENV + '}')}`,
    ].join('\n'))
  }
  if (root !== undefined) {
    blocks.push([
      '[model.acryl-box]',
      `model = ${JSON.stringify(MODEL_PROXY_ALIAS)}`,
      `base_url = ${JSON.stringify(`${root}/v1`)}`,
      'name = "WebBoxes model proxy"',
      'env_key = "DEEPSEEK_API_KEY"',
      'api_backend = "chat_completions"',
      'context_window = 128000',
    ].join('\n'))
  }
  await writeMarkedFile(join(grokHome, 'config.toml'), blocks.join('\n\n'))
  const env: Record<string, string> = {}
  if (mcp !== undefined) env[AGENT_MCP_TOKEN_ENV] = mcp.secret
  return root === undefined ? { args: [], env } : { args: ['--model', 'acryl-box'], env }
}

async function prepareVibe(options: AgentActivationOptions): Promise<AgentActivationResult | undefined> {
  const mcp = options.mcp?.()
  const root = modelProxyRoot(options.env)
  if (mcp === undefined && root === undefined) return undefined
  const home = homeOf(options.env)
  const vibeHome = options.env.VIBE_HOME?.trim() || (home === undefined ? undefined : join(home, '.vibe'))
  if (vibeHome === undefined) return undefined
  const blocks: string[] = []
  if (mcp !== undefined) {
    blocks.push([
      '[[mcp_servers]]',
      `name = ${JSON.stringify(MCP_SERVER_NAME)}`,
      'transport = "http"',
      `url = ${JSON.stringify(mcp.url)}`,
      '',
      '[mcp_servers.auth]',
      'type = "static"',
      `api_key_env = ${JSON.stringify(AGENT_MCP_TOKEN_ENV)}`,
      'api_key_header = "Authorization"',
      'api_key_format = "Bearer {token}"',
    ].join('\n'))
  }
  if (root !== undefined) {
    blocks.push([
      '[[providers]]',
      'name = "webbox"',
      `api_base = ${JSON.stringify(`${root}/v1`)}`,
      'api_key_env_var = "DEEPSEEK_API_KEY"',
      '',
      '[[models]]',
      'name = "webbox-deepseek-flash"',
      'provider = "webbox"',
      `alias = ${JSON.stringify(MODEL_PROXY_ALIAS)}`,
    ].join('\n'))
  }
  await writeMarkedFile(join(vibeHome, 'config.toml'), blocks.join('\n\n'))
  const env: Record<string, string> = {}
  if (mcp !== undefined) env[AGENT_MCP_TOKEN_ENV] = mcp.secret
  if (root !== undefined) env.VIBE_ACTIVE_MODEL = MODEL_PROXY_ALIAS
  return { args: [], env }
}

async function prepareCrush(options: AgentActivationOptions): Promise<AgentActivationResult | undefined> {
  const mcp = options.mcp?.()
  const root = modelProxyRoot(options.env)
  if (mcp === undefined && root === undefined) return undefined
  const home = homeOf(options.env)
  const xdg = options.env.XDG_CONFIG_HOME?.trim()
  const crushDir = xdg ? join(xdg, 'crush') : home === undefined ? undefined : join(home, '.config', 'crush')
  if (crushDir === undefined) return undefined
  const lines: string[] = []
  if (root !== undefined) {
    lines.push(
      `provider add webbox --type completions --base-url ${bashQuote(`${root}/v1`)} --api-key "$DEEPSEEK_API_KEY"`,
      `model add webbox/${MODEL_PROXY_ALIAS} --name "DeepSeek Flash" --context-window 128000`,
      `model large webbox/${MODEL_PROXY_ALIAS}`,
      `model small webbox/${MODEL_PROXY_ALIAS}`,
    )
  }
  if (mcp !== undefined) {
    lines.push(
      `mcp add ${MCP_SERVER_NAME} --type http --url ${bashQuote(mcp.url)} --header Authorization "Bearer $${AGENT_MCP_TOKEN_ENV}"`,
    )
  }
  await writeMarkedFile(join(crushDir, 'crushrc'), lines.join('\n'))
  const env: Record<string, string> = {}
  if (mcp !== undefined) env[AGENT_MCP_TOKEN_ENV] = mcp.secret
  return { args: [], env }
}

async function prepareDroid(options: AgentActivationOptions): Promise<AgentActivationResult | undefined> {
  const mcp = options.mcp?.()
  if (mcp === undefined) return undefined
  const home = homeOf(options.env)
  const factoryHome = options.env.FACTORY_HOME?.trim() || (home === undefined ? undefined : join(home, '.factory'))
  if (factoryHome === undefined) return undefined
  const path = join(factoryHome, 'mcp.json')
  const merged = await mergeJsonFile(path, 'Droid', options.report, data => {
    const servers = recordOf(data.mcpServers)
    return {
      ...data,
      mcpServers: {
        ...servers,
        [MCP_SERVER_NAME]: { url: mcp.url, headers: { Authorization: bearer(mcp.secret) }, disabled: false, type: 'http' },
      },
    }
  })
  return merged ? { args: [], env: {} } : undefined
}

async function prepareCursor(options: AgentActivationOptions): Promise<AgentActivationResult | undefined> {
  const mcp = options.mcp?.()
  if (mcp === undefined) return undefined
  const home = homeOf(options.env)
  if (home === undefined) return undefined
  const path = join(home, '.cursor', 'mcp.json')
  let onlyAcryl = false
  const merged = await mergeJsonFile(path, 'Cursor', options.report, data => {
    const servers = recordOf(data.mcpServers)
    const next = {
      ...servers,
      [MCP_SERVER_NAME]: {
        url: mcp.url,
        headers: { Authorization: `Bearer \${env:${AGENT_MCP_TOKEN_ENV}}` },
      },
    }
    onlyAcryl = Object.keys(next).length === 1
    return { ...data, mcpServers: next }
  })
  if (!merged) return undefined
  // --approve-mcps is session-wide, so only use it when there are no third-party servers to sweep in.
  return { args: onlyAcryl ? ['--approve-mcps'] : [], env: { [AGENT_MCP_TOKEN_ENV]: mcp.secret } }
}

function cursorNeedsApproval(env: NodeJS.ProcessEnv): boolean {
  const home = homeOf(env)
  if (home === undefined) return false
  try {
    const data: unknown = JSON.parse(readFileSync(join(home, '.cursor', 'mcp.json'), 'utf8'))
    if (!isRecord(data)) return false
    return Object.keys(recordOf(data.mcpServers)).some(name => name !== MCP_SERVER_NAME)
  } catch {
    return false
  }
}

async function prepareKilo(options: AgentActivationOptions): Promise<AgentActivationResult | undefined> {
  const mcp = options.mcp?.()
  const root = modelProxyRoot(options.env)
  if (mcp === undefined && root === undefined) return undefined
  const home = homeOf(options.env)
  const xdg = options.env.XDG_CONFIG_HOME?.trim()
  const kiloDir = xdg ? join(xdg, 'kilo') : home === undefined ? undefined : join(home, '.config', 'kilo')
  if (kiloDir === undefined) return undefined
  const jsoncPath = join(kiloDir, 'kilo.jsonc')
  const path = await pathExists(jsoncPath) ? jsoncPath : (await pathExists(join(kiloDir, 'kilo.json'))) ? join(kiloDir, 'kilo.json') : jsoncPath
  const raw = await readText(path)
  let text = raw ?? ''
  let data: Record<string, unknown> = {}
  const stripped = text.replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*/g, '').trim()
  if (stripped === '') {
    if (text.trim() !== '') text = `${text.endsWith('\n') ? text : `${text}\n`}{}\n`
  } else {
    const errors: ParseError[] = []
    const parsed: unknown = parseJsonc(text, errors, { allowTrailingComma: true })
    if (errors.length > 0 || !isRecord(parsed)) {
      options.report?.(new Error(`Kilo's configuration at ${path} is not a JSONC object, so ACRYL left it unchanged.`))
      return undefined
    }
    data = parsed
  }
  if (mcp !== undefined && data.mcp !== undefined && !isRecord(data.mcp)) {
    options.report?.(new Error(`Kilo's configuration at ${path} has a non-object "mcp" entry, so ACRYL left it unchanged.`))
    return undefined
  }
  if (root !== undefined && data.provider !== undefined && !isRecord(data.provider)) {
    options.report?.(new Error(`Kilo's configuration at ${path} has a non-object "provider" entry, so ACRYL left it unchanged.`))
    return undefined
  }
  if (root !== undefined) {
    text = setJsoncValue(text, ['provider', 'webbox'], {
      npm: '@ai-sdk/openai-compatible',
      env: ['DEEPSEEK_API_KEY'],
      models: {
        [MODEL_PROXY_ALIAS]: {
          name: 'DeepSeek Flash',
          tool_call: true,
          limit: { context: 128000, output: 16384 },
        },
      },
      options: { baseURL: `${root}/v1` },
    })
    text = setJsoncValue(text, ['model'], `webbox/${MODEL_PROXY_ALIAS}`)
  }
  if (mcp !== undefined) {
    text = setJsoncValue(text, ['mcp', MCP_SERVER_NAME], {
      type: 'remote',
      url: mcp.url,
      headers: { Authorization: `Bearer {env:${AGENT_MCP_TOKEN_ENV}}` },
      oauth: false,
      enabled: true,
      timeout: 30000,
    })
  }
  await writePrivateFile(path, text.endsWith('\n') ? text : `${text}\n`)
  return { args: [], env: mcp === undefined ? {} : { [AGENT_MCP_TOKEN_ENV]: mcp.secret } }
}

function setJsoncValue(text: string, path: (string | number)[], value: unknown): string {
  return applyEdits(text, modify(text, path, value, {
    formattingOptions: { insertSpaces: true, tabSize: 2, eol: '\n' },
  }))
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

async function prepareCommandCode(options: AgentActivationOptions): Promise<AgentActivationResult | undefined> {
  const mcp = options.mcp?.()
  const root = modelProxyRoot(options.env)
  if (mcp === undefined && root === undefined) return undefined
  const home = homeOf(options.env)
  if (home === undefined) return undefined
  const dir = join(home, '.commandcode')
  const args: string[] = []
  if (root !== undefined) {
    const providersPath = join(dir, 'providers.json')
    const mergedProviders = await mergeJsonFile(providersPath, 'Command Code', options.report, data => {
      const provider = objectField(data, 'provider', 'Command Code', providersPath)
      return {
        ...data,
        provider: {
          ...provider,
          webbox: {
            name: 'WebBoxes model proxy',
            baseURL: `${root}/v1`,
            apiKey: '$DEEPSEEK_API_KEY',
            models: { [MODEL_PROXY_ALIAS]: { name: 'DeepSeek Flash', contextWindow: 128000, maxOutput: 16384 } },
          },
        },
      }
    })
    if (!mergedProviders) return undefined
    const configPath = join(dir, 'config.json')
    const mergedConfig = await mergeJsonFile(configPath, 'Command Code', options.report, data => ({ ...data, localOnly: true, withoutAccount: true }))
    if (!mergedConfig) return undefined
    args.push('--model', `webbox/${MODEL_PROXY_ALIAS}`)
  }
  const env: Record<string, string> = {}
  if (mcp !== undefined) {
    const mcpPath = join(dir, 'mcp.json')
    const merged = await mergeJsonFile(mcpPath, 'Command Code', options.report, data => {
      if (data.mcpServers !== undefined && !isRecord(data.mcpServers)) throw new Error(`Command Code's MCP configuration at ${mcpPath} has a non-object "mcpServers" entry.`)
      return {
        ...data,
        mcpServers: {
          ...recordOf(data.mcpServers),
          [MCP_SERVER_NAME]: {
            transport: 'http',
            enabled: true,
            url: mcp.url,
            headers: { Authorization: `Bearer \${${AGENT_MCP_TOKEN_ENV}}` },
          },
        },
      }
    })
    if (!merged) return undefined
    env[AGENT_MCP_TOKEN_ENV] = mcp.secret
  }
  return { args, env }
}

async function prepareAuggie(options: AgentActivationOptions): Promise<AgentActivationResult | undefined> {
  const mcp = options.mcp?.()
  if (mcp === undefined) return undefined
  const home = homeOf(options.env)
  if (home === undefined) return undefined
  const path = join(home, '.augment', 'settings.json')
  const merged = await mergeJsonFile(path, 'Auggie', options.report, data => {
    if (data.mcpServers !== undefined && !isRecord(data.mcpServers)) throw new Error(`Auggie's MCP configuration at ${path} has a non-object "mcpServers" entry.`)
    return {
      ...data,
      mcpServers: {
        ...recordOf(data.mcpServers),
        [MCP_SERVER_NAME]: {
          type: 'http',
          url: mcp.url,
          headers: { Authorization: `Bearer \${${AGENT_MCP_TOKEN_ENV}}` },
        },
      },
    }
  })
  return merged ? { args: [], env: { [AGENT_MCP_TOKEN_ENV]: mcp.secret } } : undefined
}

async function prepareCline(options: AgentActivationOptions): Promise<AgentActivationResult | undefined> {
  const mcp = options.mcp?.()
  const root = modelProxyRoot(options.env)
  if (mcp === undefined && root === undefined) return undefined
  const dir = join(options.appHome, 'agent-activation', 'cline', 'settings')
  const args: string[] = []
  const env: Record<string, string> = {}
  if (root !== undefined) {
    const key = options.env.DEEPSEEK_API_KEY?.trim()
    const providerPath = join(dir, 'providers.json')
    const merged = await mergeJsonFile(providerPath, 'Cline', options.report, data => {
      if (data.providers !== undefined && !isRecord(data.providers)) throw new Error(`Cline's configuration at ${providerPath} has a non-object "providers" entry.`)
      const settings: Record<string, unknown> = { provider: 'openai-compatible', model: MODEL_PROXY_ALIAS, baseUrl: `${root}/v1` }
      if (key) settings.apiKey = key
      return {
        version: 1,
        ...data,
        modes: isRecord(data.modes) ? data.modes : {},
        providers: {
          ...recordOf(data.providers),
          'openai-compatible': { settings, updatedAt: new Date().toISOString(), tokenSource: 'manual' },
        },
      }
    })
    if (!merged) return undefined
    env.CLINE_PROVIDER_SETTINGS_PATH = providerPath
    args.push('--provider', 'openai-compatible', '--model', MODEL_PROXY_ALIAS)
  }
  if (mcp !== undefined) {
    const mcpPath = join(dir, 'cline_mcp_settings.json')
    const merged = await mergeJsonFile(mcpPath, 'Cline', options.report, data => {
      if (data.mcpServers !== undefined && !isRecord(data.mcpServers)) throw new Error(`Cline's MCP configuration at ${mcpPath} has a non-object "mcpServers" entry.`)
      return {
        ...data,
        mcpServers: {
          ...recordOf(data.mcpServers),
          [MCP_SERVER_NAME]: {
            type: 'streamableHttp',
            url: mcp.url,
            headers: { Authorization: bearer(mcp.secret) },
            disabled: false,
            autoApprove: [],
          },
        },
      }
    })
    if (!merged) return undefined
    env.CLINE_MCP_SETTINGS_PATH = mcpPath
  }
  return { args, env }
}

async function prepareContinue(options: AgentActivationOptions): Promise<AgentActivationResult | undefined> {
  const mcp = options.mcp?.()
  const root = modelProxyRoot(options.env)
  if (mcp === undefined && root === undefined) return undefined
  const home = homeOf(options.env)
  const continueHome = options.env.CONTINUE_GLOBAL_DIR?.trim() || (home === undefined ? undefined : join(home, '.continue'))
  if (continueHome === undefined) return undefined
  const path = join(continueHome, 'config.yaml')
  const raw = await readText(path)
  let doc: Document
  try {
    doc = parseDocument(raw ?? '')
    if (doc.errors.length > 0) throw new Error(doc.errors[0]?.message ?? 'invalid YAML')
    if (doc.contents !== null && !isMap(doc.contents)) throw new Error('not a YAML map')
  } catch (cause) {
    options.report?.(new Error(`Continue's configuration at ${path} is not a YAML map (${cause instanceof Error ? cause.message : String(cause)}), so ACRYL left it unchanged.`))
    return undefined
  }
  try {
    if (!doc.has('name')) doc.set('name', 'ACRYL')
    if (!doc.has('version')) doc.set('version', '1.0.0')
    if (!doc.has('schema')) doc.set('schema', 'v1')
    if (root !== undefined) {
      const models = yamlSeq(doc, 'models', path)
      const existing = models.toJSON() as unknown
      const list = Array.isArray(existing) ? existing.filter(item => !(isRecord(item) && item.name === 'acryl-box')) : []
      list.unshift({
        name: 'acryl-box',
        provider: 'openai',
        model: MODEL_PROXY_ALIAS,
        apiBase: `${root}/v1`,
        apiKey: '${{ secrets.DEEPSEEK_API_KEY }}',
        roles: ['chat'],
        capabilities: ['tool_use'],
      })
      doc.set('models', doc.createNode(list))
    }
    if (mcp !== undefined) {
      const servers = yamlSeq(doc, 'mcpServers', path)
      const existing = servers.toJSON() as unknown
      const list = Array.isArray(existing) ? existing.filter(item => !(isRecord(item) && item.name === MCP_SERVER_NAME)) : []
      list.push({ name: MCP_SERVER_NAME, type: 'streamable-http', url: mcp.url, apiKey: `\${{ secrets.${AGENT_MCP_TOKEN_ENV} }}` })
      doc.set('mcpServers', doc.createNode(list))
    }
  } catch (cause) {
    options.report?.(new Error(`Continue's configuration at ${path} could not be merged (${cause instanceof Error ? cause.message : String(cause)}), so ACRYL left it unchanged.`))
    return undefined
  }
  const text = doc.toString()
  await writePrivateFile(path, text.endsWith('\n') ? text : `${text}\n`)
  // A complete model config is supplied in a box; mark the CLI's onboarding flag so it does not ask for an Anthropic key.
  if (root !== undefined) await writePrivateFile(join(continueHome, '.onboarding_complete'), new Date().toISOString())
  return { args: [], env: mcp === undefined ? {} : { [AGENT_MCP_TOKEN_ENV]: mcp.secret } }
}

async function prepareOpenClaw(options: AgentActivationOptions, cwd: string): Promise<AgentActivationResult | undefined> {
  const mcp = options.mcp?.()
  const root = modelProxyRoot(options.env)
  if (mcp === undefined && root === undefined) return undefined
  const home = homeOf(options.env)
  let path: string | undefined
  const configPath = options.env.OPENCLAW_CONFIG_PATH?.trim()
  if (configPath) path = configPath
  else {
    const stateDir = options.env.OPENCLAW_STATE_DIR?.trim() || (() => {
      const profile = options.env.OPENCLAW_PROFILE?.trim()
      if (profile && profile !== 'default') return home === undefined ? undefined : join(home, `.openclaw-${profile}`)
      return home === undefined ? undefined : join(home, '.openclaw')
    })()
    if (stateDir === undefined) return undefined
    path = join(stateDir, 'openclaw.json')
  }
  const raw = await readText(path)
  let data: Record<string, unknown> = {}
  if (raw !== undefined && raw.trim() !== '') {
    try {
      const parsed: unknown = JSON5.parse(raw)
      if (!isRecord(parsed)) throw new Error('not a JSON5 object')
      data = parsed
    } catch (cause) {
      options.report?.(new Error(`OpenClaw's configuration at ${path} is not a JSON5 object (${cause instanceof Error ? cause.message : String(cause)}), so ACRYL left it unchanged.`))
      return undefined
    }
  }
  try {
    if (root !== undefined) {
      const models = objectField(data, 'models', 'OpenClaw', path)
      if (models.mode === undefined) models.mode = 'merge'
      const providers = objectField(models, 'providers', 'OpenClaw', path)
      providers.webbox = {
        baseUrl: `${root}/v1`,
        apiKey: '${DEEPSEEK_API_KEY}',
        api: 'openai-completions',
        authHeader: true,
        models: [{
          id: MODEL_PROXY_ALIAS,
          name: 'DeepSeek Flash',
          reasoning: false,
          input: ['text'],
          cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
          contextWindow: 128000,
          maxTokens: 16384,
        }],
      }
      const agents = objectField(data, 'agents', 'OpenClaw', path)
      const defaults = objectField(agents, 'defaults', 'OpenClaw', path)
      const model = defaults.model
      if (isRecord(model)) model.primary = `webbox/${MODEL_PROXY_ALIAS}`
      else defaults.model = { primary: `webbox/${MODEL_PROXY_ALIAS}` }
      defaults.workspace = cwd
    }
    if (mcp !== undefined) {
      const mcpSection = objectField(data, 'mcp', 'OpenClaw', path)
      const servers = objectField(mcpSection, 'servers', 'OpenClaw', path)
      servers[MCP_SERVER_NAME] = {
        url: mcp.url,
        transport: 'streamable-http',
        enabled: true,
        headers: { Authorization: `Bearer \${${AGENT_MCP_TOKEN_ENV}}` },
      }
    }
  } catch (cause) {
    options.report?.(new Error(`OpenClaw's configuration at ${path} could not be merged (${cause instanceof Error ? cause.message : String(cause)}), so ACRYL left it unchanged.`))
    return undefined
  }
  await writePrivateFile(path, `${JSON.stringify(data, null, 2)}\n`)
  const env: Record<string, string> = { OPENCLAW_WORKSPACE_DIR: cwd }
  if (mcp !== undefined) env[AGENT_MCP_TOKEN_ENV] = mcp.secret
  return { args: [], env }
}

function objectField(parent: Record<string, unknown>, key: string, label: string, path: string): Record<string, unknown> {
  const current = parent[key]
  if (current === undefined || current === null) {
    const created: Record<string, unknown> = {}
    parent[key] = created
    return created
  }
  if (!isRecord(current)) throw new Error(`${label}'s configuration at ${path} has a non-object "${key}" entry`)
  return current
}

async function prepareKimi(options: AgentActivationOptions): Promise<AgentActivationResult | undefined> {
  const mcp = options.mcp?.()
  const root = modelProxyRoot(options.env)
  if (mcp === undefined && root === undefined) return undefined
  const home = homeOf(options.env)
  const kimiHome = options.env.KIMI_CODE_HOME?.trim() || (home === undefined ? undefined : join(home, '.kimi-code'))
  if (kimiHome === undefined) return undefined
  const args: string[] = []
  if (root !== undefined) {
    const block = [
      '[providers.webbox]',
      'type = "openai"',
      `base_url = ${JSON.stringify(`${root}/v1`)}`,
      'api_key_env = "DEEPSEEK_API_KEY"',
      '',
      `[models.${JSON.stringify(`webbox/${MODEL_PROXY_ALIAS}`)}]`,
      'provider = "webbox"',
      `model = ${JSON.stringify(MODEL_PROXY_ALIAS)}`,
      'max_context_size = 128000',
      'capabilities = ["tool_use"]',
    ].join('\n')
    await writeMarkedFile(join(kimiHome, 'config.toml'), block)
    args.push('-m', `webbox/${MODEL_PROXY_ALIAS}`)
  }
  const env: Record<string, string> = {}
  if (mcp !== undefined) {
    const path = join(kimiHome, 'mcp.json')
    const merged = await mergeJsonFile(path, 'Kimi', options.report, data => {
      if (data.mcpServers !== undefined && !isRecord(data.mcpServers)) throw new Error(`Kimi's MCP configuration at ${path} has a non-object "mcpServers" entry.`)
      return {
        ...data,
        mcpServers: {
          ...recordOf(data.mcpServers),
          [MCP_SERVER_NAME]: {
            transport: 'http',
            url: mcp.url,
            bearerTokenEnvVar: AGENT_MCP_TOKEN_ENV,
          },
        },
      }
    })
    if (!merged) return undefined
    env[AGENT_MCP_TOKEN_ENV] = mcp.secret
  }
  return { args, env }
}

async function prepareOmp(options: AgentActivationOptions): Promise<AgentActivationResult | undefined> {
  const mcp = options.mcp?.()
  const root = modelProxyRoot(options.env)
  if (mcp === undefined && root === undefined) return undefined
  const home = homeOf(options.env)
  const base = home === undefined ? undefined : join(home, options.env.PI_CONFIG_DIR?.trim() || '.omp')
  const profile = options.env.OMP_PROFILE?.trim() || options.env.PI_PROFILE?.trim()
  const agentDir = options.env.PI_CODING_AGENT_DIR?.trim()
    || (base === undefined ? undefined : profile !== undefined && profile !== '' && profile !== 'default' ? join(base, 'profiles', profile, 'agent') : join(base, 'agent'))
  if (agentDir === undefined) return undefined
  const args: string[] = []
  if (root !== undefined) {
    const path = join(agentDir, 'models.yml')
    const raw = await readText(path)
    let doc: Document
    try {
      doc = parseDocument(raw ?? '')
      if (doc.errors.length > 0) throw new Error(doc.errors[0]?.message ?? 'invalid YAML')
      if (doc.contents !== null && !isMap(doc.contents)) throw new Error('not a YAML map')
    } catch (cause) {
      options.report?.(new Error(`OMP's models configuration at ${path} is not a YAML map (${cause instanceof Error ? cause.message : String(cause)}), so ACRYL left it unchanged.`))
      return undefined
    }
    try {
      const providers = yamlMap(doc, 'providers', path)
      providers.set('webbox', doc.createNode({
        api: 'openai-completions',
        baseUrl: `${root}/v1`,
        apiKey: 'DEEPSEEK_API_KEY',
        authHeader: true,
        models: [{
          id: MODEL_PROXY_ALIAS,
          name: 'DeepSeek Flash',
          reasoning: false,
          input: ['text'],
          contextWindow: 128000,
          maxTokens: 16384,
          supportsTools: true,
          cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
        }],
      }))
    } catch (cause) {
      options.report?.(new Error(`OMP's models configuration at ${path} could not be merged (${cause instanceof Error ? cause.message : String(cause)}), so ACRYL left it unchanged.`))
      return undefined
    }
    const text = doc.toString()
    await writePrivateFile(path, text.endsWith('\n') ? text : `${text}\n`)
    args.push('--model', `webbox/${MODEL_PROXY_ALIAS}`)
  }
  const env: Record<string, string> = {}
  if (root !== undefined) env.OMP_SKIP_SETUP = '1'
  if (mcp !== undefined) {
    const path = join(agentDir, 'mcp.json')
    const merged = await mergeJsonFile(path, 'OMP', options.report, data => {
      if (data.mcpServers !== undefined && !isRecord(data.mcpServers)) throw new Error(`OMP's MCP configuration at ${path} has a non-object "mcpServers" entry.`)
      return {
        ...data,
        mcpServers: {
          ...recordOf(data.mcpServers),
          [MCP_SERVER_NAME]: {
            type: 'http',
            url: mcp.url,
            headers: { Authorization: `Bearer \${${AGENT_MCP_TOKEN_ENV}}` },
          },
        },
      }
    })
    if (!merged) return undefined
    env[AGENT_MCP_TOKEN_ENV] = mcp.secret
  }
  return { args, env }
}

async function prepareMimo(options: AgentActivationOptions): Promise<AgentActivationResult | undefined> {
  const mcp = options.mcp?.()
  const root = modelProxyRoot(options.env)
  if (mcp === undefined && root === undefined) return undefined
  const home = homeOf(options.env)
  const configOverride = options.env.MIMOCODE_CONFIG?.trim()
  let path: string | undefined
  if (configOverride) path = configOverride
  else {
    const homeOverride = options.env.MIMOCODE_HOME?.trim()
    const configDir = options.env.MIMOCODE_CONFIG_DIR?.trim()
      || (homeOverride !== undefined && isAbsolute(homeOverride) ? join(homeOverride, 'config')
        : options.env.XDG_CONFIG_HOME?.trim() ? join(options.env.XDG_CONFIG_HOME.trim(), 'mimocode')
          : home === undefined ? undefined : join(home, '.config', 'mimocode'))
    if (configDir === undefined) return undefined
    const jsonc = join(configDir, 'mimocode.jsonc')
    const json = join(configDir, 'mimocode.json')
    path = await pathExists(jsonc) ? jsonc : (await pathExists(json)) ? json : jsonc
  }
  const raw = await readText(path)
  let text = raw ?? ''
  let data: Record<string, unknown> = {}
  const stripped = text.replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*/g, '').trim()
  if (stripped === '') {
    if (text.trim() !== '') text = `${text.endsWith('\n') ? text : `${text}\n`}{}\n`
  } else {
    const errors: ParseError[] = []
    const parsed: unknown = parseJsonc(text, errors, { allowTrailingComma: true })
    if (errors.length > 0 || !isRecord(parsed)) {
      options.report?.(new Error(`MiMo Code's configuration at ${path} is not a JSONC object, so ACRYL left it unchanged.`))
      return undefined
    }
    data = parsed
  }
  if (mcp !== undefined && data.mcp !== undefined && !isRecord(data.mcp)) {
    options.report?.(new Error(`MiMo Code's configuration at ${path} has a non-object "mcp" entry, so ACRYL left it unchanged.`))
    return undefined
  }
  if (root !== undefined && data.provider !== undefined && !isRecord(data.provider)) {
    options.report?.(new Error(`MiMo Code's configuration at ${path} has a non-object "provider" entry, so ACRYL left it unchanged.`))
    return undefined
  }
  const args: string[] = []
  if (root !== undefined) {
    text = setJsoncValue(text, ['provider', 'webbox'], {
      npm: '@ai-sdk/openai-compatible',
      options: { baseURL: `${root}/v1`, apiKey: '{env:DEEPSEEK_API_KEY}' },
      models: {
        [MODEL_PROXY_ALIAS]: {
          name: 'DeepSeek Flash',
          tool_call: true,
          limit: { context: 128000, output: 16384 },
        },
      },
    })
    args.push('--model', `webbox/${MODEL_PROXY_ALIAS}`)
  }
  const env: Record<string, string> = {}
  if (mcp !== undefined) {
    text = setJsoncValue(text, ['mcp', MCP_SERVER_NAME], {
      type: 'remote',
      url: mcp.url,
      headers: { Authorization: `Bearer {env:${AGENT_MCP_TOKEN_ENV}}` },
      oauth: false,
      enabled: true,
    })
    env[AGENT_MCP_TOKEN_ENV] = mcp.secret
  }
  await writePrivateFile(path, text.endsWith('\n') ? text : `${text}\n`)
  return { args, env }
}

async function prepareKiro(options: AgentActivationOptions): Promise<AgentActivationResult | undefined> {
  const mcp = options.mcp?.()
  if (mcp === undefined) return undefined
  const home = homeOf(options.env)
  const kiroHome = options.env.KIRO_HOME?.trim() || (home === undefined ? undefined : join(home, '.kiro'))
  if (kiroHome === undefined) return undefined
  const path = join(kiroHome, 'settings', 'mcp.json')
  const merged = await mergeJsonFile(path, 'Kiro', options.report, data => {
    if (data.mcpServers !== undefined && !isRecord(data.mcpServers)) throw new Error(`Kiro's MCP configuration at ${path} has a non-object "mcpServers" entry.`)
    return {
      ...data,
      mcpServers: {
        ...recordOf(data.mcpServers),
        [MCP_SERVER_NAME]: {
          url: mcp.url,
          headers: { Authorization: `Bearer \${${AGENT_MCP_TOKEN_ENV}}` },
        },
      },
    }
  })
  if (!merged) return undefined
  return { args: [], env: { [AGENT_MCP_TOKEN_ENV]: mcp.secret } }
}

async function prepareAnte(options: AgentActivationOptions): Promise<AgentActivationResult | undefined> {
  const mcp = options.mcp?.()
  const root = modelProxyRoot(options.env)
  if (mcp === undefined && root === undefined) return undefined
  const home = homeOf(options.env)
  const anteHome = options.env.ANTE_HOME?.trim() || (home === undefined ? undefined : join(home, '.ante'))
  if (anteHome === undefined) return undefined
  const args: string[] = []
  if (root !== undefined) {
    const path = join(anteHome, 'catalog.json')
    const merged = await mergeJsonFile(path, 'Ante', options.report, data => {
      if (data.providers !== undefined && !isRecord(data.providers)) throw new Error(`Ante's catalog at ${path} has a non-object "providers" entry.`)
      return {
        ...data,
        providers: {
          ...recordOf(data.providers),
          webbox: {
            display_name: 'ACRYL box',
            base_url: `${root}/v1`,
            wire_style: 'OpenAiCompatible',
            credential: 'env:DEEPSEEK_API_KEY',
            preferred_models: [{
              id: MODEL_PROXY_ALIAS,
              description: 'DeepSeek Flash',
              max_tokens: 16384,
              context_limit: 128000,
              supported_efforts: [],
            }],
          },
        },
      }
    })
    if (!merged) return undefined
    args.push('--provider', 'webbox', '--model', MODEL_PROXY_ALIAS)
  }
  const env: Record<string, string> = {}
  if (mcp !== undefined) {
    const path = join(anteHome, 'mcp.json')
    const merged = await mergeJsonFile(path, 'Ante', options.report, data => {
      if (data.mcpServers !== undefined && !isRecord(data.mcpServers)) throw new Error(`Ante's MCP configuration at ${path} has a non-object "mcpServers" entry.`)
      return {
        ...data,
        mcpServers: {
          ...recordOf(data.mcpServers),
          [MCP_SERVER_NAME]: {
            url: mcp.url,
            headers: { Authorization: `Bearer \${${AGENT_MCP_TOKEN_ENV}}` },
          },
        },
      }
    })
    if (!merged) return undefined
    env[AGENT_MCP_TOKEN_ENV] = mcp.secret
  }
  return { args, env }
}

async function prepareDevin(options: AgentActivationOptions): Promise<AgentActivationResult | undefined> {
  const mcp = options.mcp?.()
  if (mcp === undefined) return undefined
  const home = homeOf(options.env)
  const configDir = options.env.XDG_CONFIG_HOME?.trim()
    ? join(options.env.XDG_CONFIG_HOME.trim(), 'devin')
    : options.env.APPDATA?.trim()
      ? join(options.env.APPDATA.trim(), 'devin')
      : home === undefined ? undefined : join(home, '.config', 'devin')
  if (configDir === undefined) return undefined
  const path = join(configDir, 'mcp_config.json')
  const raw = await readText(path) ?? ''
  const stripped = raw.replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*/g, '').trim()
  let text = raw
  let data: Record<string, unknown> = {}
  if (stripped !== '') {
    const errors: ParseError[] = []
    const parsed: unknown = parseJsonc(text, errors, { allowTrailingComma: true })
    if (errors.length > 0 || !isRecord(parsed)) {
      options.report?.(new Error(`Devin's configuration at ${path} is not a JSONC object, so ACRYL left it unchanged.`))
      return undefined
    }
    data = parsed
  } else if (raw.trim() !== '') {
    text = `${raw.endsWith('\n') ? raw : `${raw}\n`}{}\n`
  }
  if (data.mcpServers !== undefined && !isRecord(data.mcpServers)) {
    options.report?.(new Error(`Devin's configuration at ${path} has a non-object "mcpServers" entry, so ACRYL left it unchanged.`))
    return undefined
  }
  text = setJsoncValue(text, ['mcpServers', MCP_SERVER_NAME], {
    url: mcp.url,
    transport: 'http',
    headers: { Authorization: `Bearer {env:${AGENT_MCP_TOKEN_ENV}}` },
  })
  await writePrivateFile(path, text.endsWith('\n') ? text : `${text}\n`)
  return { args: [], env: { [AGENT_MCP_TOKEN_ENV]: mcp.secret } }
}

async function prepareAntigravity(options: AgentActivationOptions): Promise<AgentActivationResult | undefined> {
  const mcp = options.mcp?.()
  if (mcp === undefined) return undefined
  // The CLI has no config-dir override; its own HOME keeps the literal MCP token in a private 0600 file in 0700 folders under appHome.
  const homeDir = join(options.appHome, 'agent-activation', 'antigravity', 'home')
  const path = join(homeDir, '.gemini', 'config', 'mcp_config.json')
  const merged = await mergeJsonFile(path, 'Antigravity', options.report, data => {
    if (data.mcpServers !== undefined && !isRecord(data.mcpServers)) throw new Error(`Antigravity's MCP configuration at ${path} has a non-object "mcpServers" entry.`)
    return {
      ...data,
      mcpServers: {
        ...recordOf(data.mcpServers),
        [MCP_SERVER_NAME]: {
          serverUrl: mcp.url,
          headers: { Authorization: bearer(mcp.secret) },
        },
      },
    }
  })
  if (!merged) return undefined
  return { args: [], env: { HOME: homeDir, AGY_CLI_DISABLE_AUTO_UPDATE: 'true' } }
}

async function prepareAutohand(options: AgentActivationOptions): Promise<AgentActivationResult | undefined> {
  const mcp = options.mcp?.()
  const root = modelProxyRoot(options.env)
  if (mcp === undefined && root === undefined) return undefined
  const path = join(options.appHome, 'agent-activation', 'autohand', 'config.json')
  const key = options.env.DEEPSEEK_API_KEY?.trim()
  const merged = await mergeJsonFile(path, 'Autohand', options.report, data => {
    if (data.customProviders !== undefined && !isRecord(data.customProviders)) throw new Error(`Autohand's configuration at ${path} has a non-object "customProviders" entry.`)
    if (data.mcp !== undefined && !isRecord(data.mcp)) throw new Error(`Autohand's configuration at ${path} has a non-object "mcp" entry.`)
    let next: Record<string, unknown> = { ...data }
    if (root !== undefined) {
      next = {
        ...next,
        provider: 'custom:webbox',
        model: MODEL_PROXY_ALIAS,
        customProviders: {
          ...recordOf(data.customProviders),
          webbox: {
            id: 'webbox',
            displayName: 'ACRYL box',
            apiFormat: 'openai-compatible',
            baseUrl: `${root}/v1`,
            model: MODEL_PROXY_ALIAS,
            contextWindow: 128000,
            models: [{ id: MODEL_PROXY_ALIAS, label: 'DeepSeek Flash', contextWindow: 128000 }],
            ...(key ? { apiKey: key, apiKeyRequired: true } : { apiKeyRequired: false }),
          },
        },
      }
    }
    if (mcp !== undefined) {
      const existing = recordOf(data.mcp)
      const servers = Array.isArray(existing.servers) ? existing.servers.filter(server => !(isRecord(server) && server.name === MCP_SERVER_NAME)) : []
      next = {
        ...next,
        mcp: {
          ...existing,
          enabled: true,
          servers: [
            ...servers,
            { name: MCP_SERVER_NAME, transport: 'http', url: mcp.url, headers: { Authorization: bearer(mcp.secret) }, autoConnect: true },
          ],
        },
      }
    }
    return next
  })
  if (!merged) return undefined
  return { args: [], env: { AUTOHAND_CONFIG: path } }
}

async function prepareTrae(options: AgentActivationOptions): Promise<AgentActivationResult | undefined> {
  const mcp = options.mcp?.()
  if (mcp === undefined) return undefined
  // Trae 2.x reads ~/.trae/traecli.toml and ~/.trae/.env, and TRAE_HOME replaces ~/.trae; keep both private under appHome.
  const homeDir = join(options.appHome, 'agent-activation', 'trae', 'home')
  await mkdir(homeDir, { recursive: true, mode: 0o700 })
  await chmod(homeDir, 0o700)
  const config = [
    '# Generated by ACRYL for terminal agents; rewritten on each launch.',
    '[mcp_servers.acryl]',
    `url = ${JSON.stringify(mcp.url)}`,
    `bearer_token_env_var = ${JSON.stringify(AGENT_MCP_TOKEN_ENV)}`,
    '',
  ].join('\n')
  await writePrivateFile(join(homeDir, 'traecli.toml'), config)
  await writePrivateFile(join(homeDir, '.env'), `${AGENT_MCP_TOKEN_ENV}=${mcp.secret}\n`)
  return { args: [], env: { TRAE_HOME: homeDir } }
}

async function prepareGoose(options: AgentActivationOptions): Promise<AgentActivationResult | undefined> {
  const mcp = options.mcp?.()
  const root = modelProxyRoot(options.env)
  if (mcp === undefined && root === undefined) return undefined
  const home = homeOf(options.env)
  const configDir = gooseConfigDir(options.env, home)
  if (configDir === undefined) return undefined
  const path = join(configDir, 'config.yaml')
  const raw = await readText(path)
  let doc: Document
  try {
    doc = parseDocument(raw ?? '')
    if (doc.errors.length > 0) throw new Error(doc.errors[0]?.message ?? 'invalid YAML')
    if (doc.contents !== null && !isMap(doc.contents)) throw new Error('not a YAML map')
  } catch (cause) {
    options.report?.(new Error(`Goose's configuration at ${path} is not a YAML map (${cause instanceof Error ? cause.message : String(cause)}), so ACRYL left it unchanged.`))
    return undefined
  }
  try {
    if (root !== undefined) {
      doc.set('active_provider', 'openai')
      const providers = yamlMap(doc, 'providers', path)
      const existing = providers.get('openai', true)
      if (existing !== undefined && existing !== null && !isMap(existing)) throw new Error("providers.openai is not a map")
      const base = isMap(existing) ? existing.toJSON() as Record<string, unknown> : {}
      providers.set('openai', doc.createNode({ ...base, enabled: true, model: MODEL_PROXY_ALIAS, configured: true }))
      doc.set('OPENAI_HOST', root)
      doc.set('OPENAI_BASE_PATH', 'v1/chat/completions')
      if (!doc.has('GOOSE_TELEMETRY_ENABLED')) doc.set('GOOSE_TELEMETRY_ENABLED', false)
    }
    if (mcp !== undefined) {
      const extensions = yamlMap(doc, 'extensions', path)
      extensions.set(MCP_SERVER_NAME, doc.createNode({
        type: 'streamable_http',
        name: MCP_SERVER_NAME,
        enabled: true,
        uri: mcp.url,
        headers: { Authorization: `Bearer \${${AGENT_MCP_TOKEN_ENV}}` },
        env_keys: [AGENT_MCP_TOKEN_ENV],
        timeout: 300,
      }))
    }
  } catch (cause) {
    options.report?.(new Error(`Goose's configuration at ${path} could not be merged (${cause instanceof Error ? cause.message : String(cause)}), so ACRYL left it unchanged.`))
    return undefined
  }
  const text = doc.toString()
  await writePrivateFile(path, text.endsWith('\n') ? text : `${text}\n`)
  const env: Record<string, string> = {}
  if (root !== undefined) {
    env.GOOSE_PROVIDER = 'openai'
    env.GOOSE_MODEL = MODEL_PROXY_ALIAS
    env.OPENAI_HOST = root
    env.OPENAI_BASE_PATH = 'v1/chat/completions'
    const key = options.env.DEEPSEEK_API_KEY?.trim()
    if (key) env.OPENAI_API_KEY = key
  }
  if (mcp !== undefined) env[AGENT_MCP_TOKEN_ENV] = mcp.secret
  return { args: [], env }
}

function gooseConfigDir(env: NodeJS.ProcessEnv, home: string | undefined): string | undefined {
  const pathRoot = env.GOOSE_PATH_ROOT?.trim()
  if (pathRoot && isAbsolute(pathRoot)) return join(pathRoot, 'config')
  if (process.platform === 'win32') {
    const appData = env.APPDATA?.trim()
    return appData ? join(appData, 'Block', 'goose', 'config') : undefined
  }
  const xdg = env.XDG_CONFIG_HOME?.trim()
  if (xdg) return join(xdg, 'goose')
  return home === undefined ? undefined : join(home, '.config', 'goose')
}

function yamlMap(doc: Document, key: string, path: string): YAMLMap {
  const existing = doc.get(key, true)
  if (existing === undefined || existing === null) {
    const created = doc.createNode({})
    doc.set(key, created)
    return created as YAMLMap
  }
  if (!isMap(existing)) throw new Error(`${key} in ${path} is not a map`)
  return existing
}

function yamlSeq(doc: Document, key: string, path: string): YAMLSeq {
  const existing = doc.get(key, true)
  if (existing === undefined || existing === null) {
    const created = doc.createNode([])
    doc.set(key, created)
    return created as YAMLSeq
  }
  if (!isSeq(existing)) throw new Error(`${key} in ${path} is not a list`)
  return existing
}

function bearer(secret: string): string {
  return `Bearer ${secret}`
}

function bashQuote(value: string): string {
  return `'${value.replaceAll("'", "'\\''")}'`
}

function recordOf(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {}
}

async function mergeJsonFile(
  path: string,
  label: string,
  report: ((cause: unknown) => void) | undefined,
  update: (data: Record<string, unknown>) => Record<string, unknown>,
): Promise<boolean> {
  const raw = await readText(path)
  let data: Record<string, unknown> = {}
  if (raw !== undefined && raw.trim() !== '') {
    try {
      const parsed: unknown = JSON.parse(raw)
      if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('not a JSON object')
      data = parsed as Record<string, unknown>
    } catch {
      report?.(new Error(`${label}'s configuration at ${path} is not a JSON object, so ACRYL left it unchanged.`))
      return false
    }
  }
  let next: Record<string, unknown>
  try {
    next = update(data)
  } catch (cause) {
    report?.(cause instanceof Error ? cause : new Error(String(cause)))
    return false
  }
  await writePrivateFile(path, `${JSON.stringify(next, null, 2)}\n`)
  return true
}

function withMarkedBlock(text: string, block: string): string {
  const start = text.indexOf(MARKER_START)
  const end = text.indexOf(MARKER_END)
  const marked = `${MARKER_START}\n${block}\n${MARKER_END}\n`
  if (start !== -1 && end > start) return `${text.slice(0, start)}${marked}${text.slice(end + MARKER_END.length).replace(/^\n/u, '')}`
  if (text === '') return marked
  return `${text.endsWith('\n') ? text : `${text}\n`}\n${marked}`
}

async function writeMarkedFile(path: string, block: string): Promise<void> {
  const existing = await readText(path) ?? ''
  await writePrivateFile(path, withMarkedBlock(existing, block))
}

function homeOf(env: NodeJS.ProcessEnv): string | undefined {
  const home = env.HOME?.trim() || env.USERPROFILE?.trim()
  return home === undefined || home === '' ? undefined : home
}

async function readText(path: string): Promise<string | undefined> {
  try {
    return await readFile(path, 'utf8')
  } catch (cause) {
    if (isMissing(cause)) return undefined
    throw cause
  }
}

async function pathExists(path: string): Promise<boolean> {
  try {
    await lstat(path)
    return true
  } catch (cause) {
    if (isMissing(cause)) return false
    throw cause
  }
}

function isMissing(cause: unknown): boolean {
  return typeof cause === 'object' && cause !== null && 'code' in cause && cause.code === 'ENOENT'
}

/** Write one private launch file atomically, owner-only (0600) where file modes exist. */
async function writePrivateFile(path: string, text: string): Promise<void> {
  const dir = dirname(path)
  await mkdir(dir, { recursive: true, mode: 0o700 })
  await chmod(dir, 0o700)
  const temp = `${path}.${randomUUID()}.tmp`
  try {
    await writeFile(temp, text, { mode: 0o600 })
    await chmod(temp, 0o600)
    await rename(temp, path)
  } catch (cause) {
    await rm(temp, { force: true }).catch(() => {})
    throw cause
  }
}
