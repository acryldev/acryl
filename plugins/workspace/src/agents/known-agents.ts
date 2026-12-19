import { assertInstallRecipe, type BinaryArchiveSet, type InstallRecipe } from './install-recipe.ts'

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
  /** Subcommand arguments that belong to the agent's own command line, before permission flags (for example `rovodev` after `acli`). */
  readonly baseArgs?: readonly string[]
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
  /** A short note about setup ACRYL does not perform (for example an account requirement); shown on Settings > Agents. */
  readonly note?: string
  /** Environment variable naming the CLI's own folder for a `--version` check, when that command would otherwise write into the person's home. */
  readonly versionEnv?: string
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

/** The shipped policy that keeps Trae's background updater from replacing the checksum-verified binary. */
const TRAE_POLICY = '{"channel":"public","release_channel":"stable","auto_update":false}\n'
const TRAE_MAC_ARCHIVE: BinaryArchiveSet = {
  format: 'tar.gz',
  members: ['traex', 'traex-code-mode-host', 'dependencies/rg', 'bdms/libMetaSecML.dylib'],
  executables: ['traex', 'traex-code-mode-host', 'dependencies/rg'],
  entry: 'traex',
  files: { 'trae-installation.json': TRAE_POLICY },
}
const TRAE_LINUX_ARCHIVE: BinaryArchiveSet = {
  format: 'tar.gz',
  members: ['traex', 'traex-code-mode-host', 'dependencies/rg', 'dependencies/bwrap', 'bdms/ld-musl.so.1', 'bdms/libmetasecml.so', 'bdms/traex-bdms-host'],
  executables: ['traex', 'traex-code-mode-host', 'dependencies/rg', 'dependencies/bwrap', 'bdms/ld-musl.so.1', 'bdms/traex-bdms-host'],
  entry: 'traex',
  files: { 'trae-installation.json': TRAE_POLICY },
}

/** In the order the lists show them. Ids of agents that shipped earlier keep their spelling. */
export const KNOWN_AGENTS = [
  { ...agent('claude', 'Claude', 'claude', 'https://code.claude.com/docs', '#d97757', ['--dangerously-skip-permissions'], undefined, { kind: 'npm', name: '@anthropic-ai/claude-code' }), statusHooks: 'claude' as const },
  agent('codex', 'Codex', 'codex', 'https://github.com/openai/codex', '#10a37f', ['--dangerously-bypass-approvals-and-sandbox'], undefined, { kind: 'npm', name: '@openai/codex' }),
  agent('grok', 'Grok', 'grok', 'https://x.ai/cli', '#94a3b8', ['--permission-mode', 'bypassPermissions'], undefined, { kind: 'npm', name: '@xai-official/grok' }),
  agent('copilot', 'GitHub Copilot', 'copilot', 'https://docs.github.com/en/copilot/how-tos/set-up/install-copilot-cli', '#a78bfa', ['--yolo'], undefined, { kind: 'npm', name: '@github/copilot' }),
  agent('opencode', 'OpenCode', 'opencode', 'https://opencode.ai/docs/cli/', '#94a3b8', [], undefined, { kind: 'npm', name: 'opencode-ai' }),
  agent('ante', 'Ante', 'ante', 'https://github.com/AntigmaLabs/ante-preview', '#fb923c', ['--yolo'], undefined, {
    kind: 'binary',
    version: '0.4.11',
    files: {
      'darwin-arm64': { url: 'https://download.ante.run/releases/v0.4.11/ante-v0.4.11-darwin-arm64.tar.gz', sha256: '4afc8f8d891c6e0042e331a027df87bce6cff1546e5a67280333e2e255f3774f', archive: { format: 'tar.gz', member: 'ante' } },
      'darwin-x64': { url: 'https://download.ante.run/releases/v0.4.11/ante-v0.4.11-darwin-x86_64.tar.gz', sha256: '3b178fe3d0ec498d0fea18ce11d4ce9c749894774cb198f4a4fc7a74514b1a1f', archive: { format: 'tar.gz', member: 'ante' } },
      'linux-arm64': { url: 'https://download.ante.run/releases/v0.4.11/ante-v0.4.11-linux-arm64-musl.tar.gz', sha256: '30e12e2cbd97a351c6a6c16adeff1324caa333f399cde55f5a1fc055992c8f19', archive: { format: 'tar.gz', member: 'ante' } },
      'linux-x64': { url: 'https://download.ante.run/releases/v0.4.11/ante-v0.4.11-linux-x86_64-musl.tar.gz', sha256: '3f0a06f730dd0d7a16b613addf0305efa5c642eea0c0d2d32c5dfe8a7ee1033e', archive: { format: 'tar.gz', member: 'ante' } },
    },
  }),
  agent('pi', 'Pi', 'pi', 'https://pi.dev', '#a78bfa', [], undefined, { kind: 'npm', name: '@earendil-works/pi-coding-agent' }),
  agent('omp', 'OMP', 'omp', 'https://omp.sh', '#a78bfa', [], undefined, { kind: 'npm', name: '@oh-my-pi/pi-coding-agent', version: '19.8.4', runtimes: [{ name: 'bun', version: '1.5.0' }] }),
  agent('gemini', 'Gemini', 'gemini', 'https://github.com/google-gemini/gemini-cli', '#4285f4', ['--yolo'], undefined, { kind: 'npm', name: '@google/gemini-cli' }),
  agent('antigravity', 'Antigravity', 'agy', 'https://antigravity.google/docs/cli-overview', '#4285f4', ['--dangerously-skip-permissions'], undefined, {
    kind: 'binary',
    version: '1.6.1',
    files: {
      'darwin-arm64': { url: 'https://storage.googleapis.com/antigravity-public/antigravity-cli/1.6.1-5833254750781440/darwin-arm/cli_mac_arm64.tar.gz', sha512: 'd520f3b82986213f36b05220ce6fd4b249b4d41a5ac6b18de3db81631d79bbb6cf996550ebe74e7c46c638e11e9e01a3af05a9d95c375df4be956aac4c961e78', archive: { format: 'tar.gz', member: 'antigravity' } },
      'darwin-x64': { url: 'https://storage.googleapis.com/antigravity-public/antigravity-cli/1.6.1-5833254750781440/darwin-x64/cli_mac_x64.tar.gz', sha512: '9c1679e9c8bee175a1bfea011b31df1621e3078a9f60e5d4b83a065f64af80f08617b9d40d98d50574a8d09345b6c1cb2ccf62a5f292ca009386ca8d7cb7215e', archive: { format: 'tar.gz', member: 'antigravity' } },
      'linux-arm64': { url: 'https://storage.googleapis.com/antigravity-public/antigravity-cli/1.6.1-5833254750781440/linux-arm/cli_linux_arm64.tar.gz', sha512: '285b61051acd1d6ff45caf837e7ec8c967fd19ebaae3f9f497f1e1518d90c7eed0cff59a5d210d59f52488655868e405f4fef4cd3d9c9908cd7288edf75cd474', archive: { format: 'tar.gz', member: 'antigravity' } },
      'linux-x64': { url: 'https://storage.googleapis.com/antigravity-public/antigravity-cli/1.6.1-5833254750781440/linux-x64/cli_linux_x64.tar.gz', sha512: '30b9f46b8d3574f6b264ea4599d98ef026e32b46e0bcb1605221d8e2796968adf7ab5e5fafefde73719bca5fc3cc481fdc2716061d0463c76961533e3ebcf2c0', archive: { format: 'tar.gz', member: 'antigravity' } },
    },
  }),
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
  {
    ...agent('trae', 'Trae', 'traecli', 'https://docs.trae.cn/cli_get-started-with-trae-cli', '#34d399', ['--yolo'], undefined, {
      kind: 'binary',
      version: '0.225.0',
      files: {
        'darwin-arm64': { url: 'https://lf-cdn.trae.com.cn/obj/trae-com-cn/trae-cli/v2/releases/0.225.0/traex-macos-aarch64.tar.gz', sha256: '227c265a2cb6d2ac137615a1e4cb3de92f253c479037ddeae0aa8ba6d9e53758', archive: TRAE_MAC_ARCHIVE },
        'darwin-x64': { url: 'https://lf-cdn.trae.com.cn/obj/trae-com-cn/trae-cli/v2/releases/0.225.0/traex-macos-x86_64.tar.gz', sha256: 'd8c8db6e55e79883dc0aab7469611875a94d51ff90db2dc5fd26bcad8a07d270', archive: TRAE_MAC_ARCHIVE },
        'linux-arm64': { url: 'https://lf-cdn.trae.com.cn/obj/trae-com-cn/trae-cli/v2/releases/0.225.0/traex-linux-aarch64.tar.gz', sha256: '3a987d34c2c77ab2116600744231d97f325df7d52229cdbe471fce7c1498c6ce', archive: TRAE_LINUX_ARCHIVE },
        'linux-x64': { url: 'https://lf-cdn.trae.com.cn/obj/trae-com-cn/trae-cli/v2/releases/0.225.0/traex-linux-x86_64.tar.gz', sha256: '8741eededb8f17406eeb54c1f8573012d1561c1da00c04f0348ea1156594adcd', archive: TRAE_LINUX_ARCHIVE },
      },
    }),
    versionEnv: 'TRAE_HOME',
  },
  agent('kiro', 'Kiro', 'kiro-cli', 'https://kiro.dev/docs/cli/', '#a78bfa', ['--trust-all-tools'], undefined, {
    kind: 'binary',
    version: '3.13.0',
    files: {
      'darwin-arm64': { url: 'https://prod.download.cli.kiro.dev/stable/3.13.0/kirocli-universal-darwin.tar.gz', sha256: 'af7b4acb708d0511c5edf1343ef2a844af853731dae01add20422fadceab13b8', archive: { format: 'tar.gz', member: 'kirocli/bin/kiro-cli' } },
      'darwin-x64': { url: 'https://prod.download.cli.kiro.dev/stable/3.13.0/kirocli-universal-darwin.tar.gz', sha256: 'af7b4acb708d0511c5edf1343ef2a844af853731dae01add20422fadceab13b8', archive: { format: 'tar.gz', member: 'kirocli/bin/kiro-cli' } },
      'linux-arm64': { url: 'https://prod.download.cli.kiro.dev/stable/3.13.0/kirocli-aarch64-linux.tar.gz', sha256: '8884b2a6ce99021deb5572ffcb9308e20684977f50fa78dd81fb191cbdf5c738', archive: { format: 'tar.gz', member: 'kirocli/bin/kiro-cli' } },
      'linux-x64': { url: 'https://prod.download.cli.kiro.dev/stable/3.13.0/kirocli-x86_64-linux.tar.gz', sha256: 'd7a4507e621ed295be888c23b51107d1d2f1ec8e5e1b221a59fad7c3e987ac15', archive: { format: 'tar.gz', member: 'kirocli/bin/kiro-cli' } },
    },
  }),
  agent('aug', 'Auggie', 'auggie', 'https://docs.augmentcode.com/cli/overview', '#94a3b8', [], undefined, { kind: 'npm', name: '@augmentcode/auggie' }),
  agent('autohand', 'Autohand Code', 'autohand', 'https://github.com/autohandai/code-cli', '#94a3b8', ['--unrestricted'], undefined, {
    kind: 'binary',
    version: '0.9.15',
    files: {
      'darwin-arm64': { url: 'https://github.com/autohandai/code-cli/releases/download/v0.9.15/autohand-macos-arm64.tar.gz', sha256: '4332b6812230bfbd685e6e746928848388a0605eb1bbf6ad99b7fa9013ec25e5', archive: { format: 'tar.gz', member: 'autohand' } },
      'darwin-x64': { url: 'https://github.com/autohandai/code-cli/releases/download/v0.9.15/autohand-macos-x64.tar.gz', sha256: 'cb761100f30cfbb3c8b2fea5c221beb51c4db915932869ff1defade1982493a5', archive: { format: 'tar.gz', member: 'autohand' } },
      'linux-arm64': { url: 'https://github.com/autohandai/code-cli/releases/download/v0.9.15/autohand-linux-arm64.tar.gz', sha256: '23d2153d7ce12a042eef7b3edd0fe5642f165842d6ebf91c1c02db06747aaffe', archive: { format: 'tar.gz', member: 'autohand' } },
      'linux-x64': { url: 'https://github.com/autohandai/code-cli/releases/download/v0.9.15/autohand-linux-x64.tar.gz', sha256: 'f65e584db8caf5ef1701d9e95779a6c424f6a5218bf5d822e208723d060cfc6b', archive: { format: 'tar.gz', member: 'autohand' } },
    },
  }),
  agent('cline', 'Cline', 'cline', 'https://docs.cline.bot/cline-cli/overview', '#94a3b8', ['--auto-approve', 'true'], undefined, { kind: 'npm', name: 'cline' }),
  { ...agent('codebuff', 'Codebuff', 'codebuff', 'https://www.codebuff.com/docs/help/quick-start', '#94a3b8'), deprecated: 'Service shut down on 2026-12-01.' },
  agent('continue', 'Continue', 'cn', 'https://docs.continue.dev/guides/cli', '#94a3b8', ['--allow', '*'], undefined, { kind: 'npm', name: '@continuedev/cli' }),
  {
    ...agent('rovo', 'Rovo Dev', 'acli', 'https://support.atlassian.com/rovo/docs/install-and-run-rovo-dev-cli-on-your-device/', '#4285f4', ['--yolo']),
    baseArgs: ['rovodev'],
    note: 'needs an Atlassian account; ACRYL does not set it up',
  },
  agent('devin', 'Devin', 'devin', 'https://devin.ai/cli', '#34d399', ['--permission-mode', 'bypass', '--respect-workspace-trust', 'false'], undefined, {
    kind: 'binary',
    version: '3000.17.20',
    files: {
      'darwin-arm64': { url: 'https://static.devin.ai/cli/3000.17.20/devin-3000.17.20-aarch64-apple-darwin.tar.gz', sha256: '3d3d5e31f123eaa31f856cd4eeefa4ebf924642ccc58ad199ba2dc39d8337bce', archive: { format: 'tar.gz', member: 'bin/devin' } },
      'darwin-x64': { url: 'https://static.devin.ai/cli/3000.17.20/devin-3000.17.20-x86_64-apple-darwin.tar.gz', sha256: '763534d55761bf8b6587f38acb21fca0dcbd4029c950d2af428d7229b05fb811', archive: { format: 'tar.gz', member: 'bin/devin' } },
      'linux-arm64': { url: 'https://static.devin.ai/cli/3000.17.20/devin-3000.17.20-aarch64-unknown-linux.tar.gz', sha256: '5d029c66ba12c87b300fb3b5b1635959a1afde421f2e7925d2857cf770a63125', archive: { format: 'tar.gz', member: 'bin/devin' } },
      'linux-x64': { url: 'https://static.devin.ai/cli/3000.17.20/devin-3000.17.20-x86_64-unknown-linux.tar.gz', sha256: 'a78743a1469192f4d747a6bda4b20781b86d1c7820a4f85012eccb0e11edec18', archive: { format: 'tar.gz', member: 'bin/devin' } },
    },
  }),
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
