import { assertInstallRecipe, type InstallRecipe } from './install-recipe.ts'

/**
 * The coding agents ACRYL knows by name: what to run, which flags mean "do not ask me", and where to install
 * them. This is the single source for the "+" menu, the launcher and Settings > Agents; the closed list of
 * ids is also the Host's allowlist of what a terminal tab may start.
 *
 * The launch commands, permission flags and install pages follow the public documentation of each agent
 * (the shape of the list is inspired by Orca's agent catalog, MIT licensed).
 */

/** The permission mode a launch uses. `yolo` adds the agent's own "skip approvals" flags; `manual` adds none. */
export type PermissionMode = 'yolo' | 'manual'

export interface KnownAgent {
  readonly id: string
  readonly label: string
  /** The executable looked up on PATH. */
  readonly command: string
  /** Added to a launch in `yolo` mode, one argument per entry. */
  readonly yoloArgs: readonly string[]
  /** Environment added to a launch in `yolo` mode. */
  readonly yoloEnv?: Readonly<Record<string, string>>
  /** Where the agent's install instructions live. */
  readonly homepageUrl: string
  /**
   * How Settings > Agents installs and updates it without root (only agents whose own docs give an npm or pip install; the others keep
   * {@link homepageUrl}).
   */
  readonly install?: InstallRecipe
  /** How this agent reports what it is doing, when it can (hooks): its own launch settings carry the reporting. */
  readonly statusHooks?: 'claude'
  /** A short note when the agent's service or package is deprecated; shown on Settings > Agents. */
  readonly deprecated?: string
  /** The letter and colour of its tab icon when no drawn mark exists. */
  readonly badge: { readonly letter: string; readonly color: string }
}

const agent = (
  id: string, label: string, command: string, homepageUrl: string, color: string,
  yoloArgs: readonly string[] = [], yoloEnv?: Readonly<Record<string, string>>, install?: InstallRecipe,
): KnownAgent => ({
  id, label, command, homepageUrl, yoloArgs, ...(yoloEnv === undefined ? {} : { yoloEnv }),
  ...(install === undefined ? {} : { install }),
  badge: { letter: [...label][0]?.toUpperCase() ?? '?', color },
})

/** In the order the lists show them. Ids of agents that shipped earlier keep their spelling. */
export const KNOWN_AGENTS = [
  { ...agent('claude', 'Claude', 'claude', 'https://code.claude.com/docs', '#d97757', ['--dangerously-skip-permissions'], undefined, { kind: 'npm', name: '@anthropic-ai/claude-code' }), statusHooks: 'claude' as const },
  agent('codex', 'Codex', 'codex', 'https://github.com/openai/codex', '#10a37f', ['--dangerously-bypass-approvals-and-sandbox'], undefined, { kind: 'npm', name: '@openai/codex' }),
  agent('grok', 'Grok', 'grok', 'https://x.ai/cli', '#94a3b8', ['--permission-mode', 'bypassPermissions'], undefined, { kind: 'npm', name: '@xai-official/grok' }),
  agent('copilot', 'GitHub Copilot', 'copilot', 'https://docs.github.com/en/copilot/how-tos/set-up/install-copilot-cli', '#a78bfa', ['--yolo'], undefined, { kind: 'npm', name: '@github/copilot' }),
  agent('opencode', 'OpenCode', 'opencode', 'https://opencode.ai/docs/cli/', '#94a3b8', [], undefined, { kind: 'npm', name: 'opencode-ai' }),
  agent('ante', 'Ante', 'ante', 'https://github.com/AntigmaLabs/ante-preview', '#fb923c', ['--yolo']),
  agent('pi', 'Pi', 'pi', 'https://pi.dev', '#a78bfa', [], undefined, { kind: 'npm', name: '@earendil-works/pi-coding-agent' }),
  agent('omp', 'OMP', 'omp', 'https://omp.sh', '#a78bfa', [], undefined, { kind: 'npm', name: '@oh-my-pi/pi-coding-agent', version: '19.8.4', runtimes: [{ name: 'bun', version: '1.5.0' }] }),
  agent('gemini', 'Gemini', 'gemini', 'https://github.com/google-gemini/gemini-cli', '#4285f4', ['--yolo'], undefined, { kind: 'npm', name: '@google/gemini-cli' }),
  agent('antigravity', 'Antigravity', 'agy', 'https://antigravity.google/docs/cli-overview', '#4285f4', ['--dangerously-skip-permissions']),
  agent('aider', 'Aider', 'aider', 'https://aider.chat/docs/', '#34d399', ['--yes-always'], undefined, { kind: 'pip', name: 'aider-chat', entry: 'aider' }),
  agent('goose', 'Goose', 'goose', 'https://block.github.io/goose/docs/quickstart/', '#f59e0b', [], { GOOSE_MODE: 'auto' }, {
    kind: 'binary',
    version: '1.64.0',
    files: {
      'darwin-arm64': {
        url: 'https://github.com/aaif-goose/goose/releases/download/v1.64.0/goose-aarch64-apple-darwin.tar.gz',
        sha256: 'ac65eeffd92a30e0efe35bcf49455ca62335d3e3b4c0e599ed985c4ee1889568',
        archive: { format: 'tar.gz', member: 'goose' },
      },
      'darwin-x64': {
        url: 'https://github.com/aaif-goose/goose/releases/download/v1.64.0/goose-x86_64-apple-darwin.tar.gz',
        sha256: '431ab2fd814a02ea1d238618689edf884691c5e781766d627e5695f0f7bb8312',
        archive: { format: 'tar.gz', member: 'goose' },
      },
      'linux-arm64': {
        url: 'https://github.com/aaif-goose/goose/releases/download/v1.64.0/goose-aarch64-unknown-linux-gnu.tar.gz',
        sha256: 'a07eded07570c758fa02942dadbdb86a2496c9361fad800a51eeae352fe657e3',
        archive: { format: 'tar.gz', member: 'goose' },
      },
      'linux-x64': {
        url: 'https://github.com/aaif-goose/goose/releases/download/v1.64.0/goose-x86_64-unknown-linux-gnu.tar.gz',
        sha256: 'a0a1f491f9adf74ed78ba81c0b75465aac3d7ff41dade4ff38c818336ad36b00',
        archive: { format: 'tar.gz', member: 'goose' },
      },
    },
  }),
  agent('amp', 'Amp', 'amp', 'https://ampcode.com/manual#install', '#ef4444', ['--dangerously-allow-all'], undefined, { kind: 'npm', name: '@ampcode/cli' }),
  agent('kilo', 'Kilocode', 'kilo', 'https://kilo.ai/docs/cli', '#f59e0b', [], undefined, { kind: 'npm', name: '@kilocode/cli' }),
  agent('crush', 'Charm', 'crush', 'https://github.com/charmbracelet/crush', '#a78bfa', ['--yolo'], undefined, { kind: 'npm', name: '@charmland/crush' }),
  agent('command-code', 'Command Code', 'command-code', 'https://commandcode.ai/docs/quickstart', '#94a3b8', ['--yolo'], undefined, { kind: 'npm', name: 'command-code' }),
  agent('cursor', 'Cursor', 'cursor-agent', 'https://cursor.com/cli', '#94a3b8', ['--yolo']),
  agent('droid', 'Droid', 'droid', 'https://docs.factory.ai/cli/getting-started/quickstart', '#94a3b8', ['--auto', 'high'], undefined, { kind: 'npm', name: '@factory/cli' }),
  agent('kimi', 'Kimi', 'kimi', 'https://www.kimi.com/code/docs/en/kimi-code-cli/getting-started.html', '#38bdf8', ['--yolo'], undefined, { kind: 'npm', name: '@moonshot-ai/kimi-code', version: '2.10.1' }),
  agent('mistral-vibe', 'Mistral Vibe', 'vibe', 'https://github.com/mistralai/mistral-vibe', '#fb923c', ['--agent', 'auto-approve'], undefined, { kind: 'pip', name: 'mistral-vibe', entry: 'vibe' }),
  agent('qwen', 'Qwen Code', 'qwen', 'https://github.com/QwenLM/qwen-code', '#a78bfa', ['--approval-mode', 'yolo'], undefined, { kind: 'npm', name: '@qwen-code/qwen-code' }),
  agent('hermes', 'Hermes', 'hermes', 'https://hermes-agent.nousresearch.com/docs/', '#94a3b8', ['--yolo']),
  agent('mimo-code', 'MiMo Code', 'mimo', 'https://mimo.xiaomi.com/coder', '#94a3b8', [], undefined, { kind: 'npm', name: '@mimo-ai/cli', version: '0.1.18' }),
  agent('trae', 'Trae', 'traecli', 'https://docs.trae.cn/cli_get-started-with-trae-cli', '#34d399', ['--yolo']),
  agent('kiro', 'Kiro', 'kiro-cli', 'https://kiro.dev/docs/cli/', '#a78bfa', ['--trust-all-tools']),
  agent('aug', 'Auggie', 'auggie', 'https://docs.augmentcode.com/cli/overview', '#94a3b8', [], undefined, { kind: 'npm', name: '@augmentcode/auggie' }),
  agent('autohand', 'Autohand Code', 'autohand', 'https://github.com/autohandai/code-cli', '#94a3b8', ['--unrestricted']),
  agent('cline', 'Cline', 'cline', 'https://docs.cline.bot/cline-cli/overview', '#94a3b8', ['--auto-approve', 'true'], undefined, { kind: 'npm', name: 'cline' }),
  { ...agent('codebuff', 'Codebuff', 'codebuff', 'https://www.codebuff.com/docs/help/quick-start', '#94a3b8'), deprecated: 'Service shut down on 2026-12-01.' },
  agent('continue', 'Continue', 'cn', 'https://docs.continue.dev/guides/cli', '#94a3b8', ['--allow', '*'], undefined, { kind: 'npm', name: '@continuedev/cli' }),
  agent('rovo', 'Rovo Dev', 'rovo', 'https://support.atlassian.com/rovo/docs/install-and-run-rovo-dev-cli-on-your-device/', '#4285f4', ['--yolo']),
  agent('devin', 'Devin', 'devin', 'https://devin.ai/cli', '#34d399', ['--permission-mode', 'bypass', '--respect-workspace-trust', 'false']),
  agent('openclaw', 'OpenClaw', 'openclaw', 'https://github.com/openclaw/openclaw', '#ef4444', [], undefined, { kind: 'npm', name: 'openclaw' }),
] as const satisfies readonly KnownAgent[]

for (const agent of KNOWN_AGENTS) if ('install' in agent && agent.install !== undefined) assertInstallRecipe(agent.install)

export type KnownAgentId = (typeof KNOWN_AGENTS)[number]['id']

export const KNOWN_AGENT_IDS: readonly KnownAgentId[] = KNOWN_AGENTS.map(entry => entry.id)

const BY_ID = new Map<string, KnownAgent>(KNOWN_AGENTS.map(entry => [entry.id, entry]))

/** @returns the known agent with this id, or undefined (a custom agent, the terminal, or nothing). */
export function knownAgent(id: string): KnownAgent | undefined {
  return BY_ID.get(id)
}
