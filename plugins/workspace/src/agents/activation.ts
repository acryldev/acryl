/**
 * What a known terminal agent gets when it starts in an ACRYL app folder: its instructions point at the app's canonical AGENTS.md and skills,
 * its own MCP configuration reaches ACRYL's agent-control gateway, and in a box that takes a custom OpenAI-compatible address it talks to the
 * box's model proxy instead of holding a provider key. Slice 1 covers the four acceptance agents (Claude Code, Codex, Pi, OpenCode).
 *
 * Every file written here either points at existing app content or is private to this run (0600 under the app home or the agent's own home).
 * User edits are never overwritten.
 */

import { randomUUID } from 'node:crypto'
import { chmod, lstat, mkdir, readFile, rename, rm, symlink, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import type { AgentControlMcpAccess } from '@acryldev/control'

/** The environment variable carrying the agent-control gateway's bearer secret to an agent launch. */
export const AGENT_MCP_TOKEN_ENV = 'ACRYL_MCP_TOKEN'
/** The canonical guide every generated app carries; each agent's own file only points here. */
const AGENTS_FILE = 'AGENTS.md'
const POINTER_TEXT = '@AGENTS.md\n'
const ACTIVATED_AGENTS: ReadonlySet<string> = new Set(['claude', 'codex', 'pi', 'opencode'])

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
      return box ? 'Sign in inside the box.' : 'Sign in with your own account.'
    case 'pi':
    case 'opencode':
      return box ? 'Uses the box model proxy.' : 'Uses your own model settings.'
    default:
      return null
  }
}

/** Prepares the four acceptance agents for one launch. */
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
    if (agentId === 'claude') {
      await step(async () => {
        await ensureClaudeInstructions(cwd)
        return undefined
      })
      await step(() => prepareClaude(this.options))
    } else if (agentId === 'codex') {
      await step(() => prepareCodex(this.options))
    } else if (agentId === 'pi') {
      await step(() => preparePi(this.options))
    } else if (agentId === 'opencode') {
      await step(() => prepareOpenCode(this.options))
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
  const agents = await readText(join(cwd, AGENTS_FILE))
  if (agents === undefined) return
  const pointer = join(cwd, 'CLAUDE.md')
  const current = await readText(pointer)
  if (current === undefined || current === agents) await writeFile(pointer, POINTER_TEXT)
  const canonical = join(cwd, '.agents', 'skills')
  if (!await pathExists(canonical)) return
  const link = join(cwd, '.claude', 'skills')
  if (await pathExists(link)) return
  await mkdir(dirname(link), { recursive: true })
  if (process.platform === 'win32') await symlink(canonical, link, 'junction')
  else await symlink(join('..', '.agents', 'skills'), link, 'dir')
}

async function prepareClaude(options: AgentActivationOptions): Promise<AgentActivationResult | undefined> {
  const mcp = options.mcp?.()
  if (mcp === undefined) return undefined
  const path = join(options.appHome, 'agent-activation', 'claude-mcp.json')
  const config = { mcpServers: { acryl: { type: 'http', url: mcp.url, headers: { Authorization: `Bearer ${mcp.secret}` } } } }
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
    mcpServers: { ...servers, acryl: { url: mcp.url, headers: { Authorization: `Bearer \${` + AGENT_MCP_TOKEN_ENV + '}' } } },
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
      acryl: {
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
