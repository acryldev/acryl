/** Loopback routes and JSON shapes for installing, updating and removing known agents (the catalog's {@link InstallRecipe}s). */

/** GET the install view; POST `{ id }` installs the agent or updates it to the newest release. */
export const WORKSPACE_AGENT_INSTALL_PATH = '/api/acryl-workspace/agents/install'
/** POST `{ id }` removes what an install put in the agents folder. */
export const WORKSPACE_AGENT_UNINSTALL_PATH = '/api/acryl-workspace/agents/install/remove'

/** Why an install request was refused, as the `code` of the error answer. */
export type InstallErrorCode = 'unknown_agent' | 'install_not_possible' | 'install_busy' | 'install_failed'

/** Whether this host can install without administrator rights; the reason is a sentence for the person. */
export type InstallHost =
  | { readonly canInstall: true }
  | { readonly canInstall: false; readonly reason: string }

/** One agent that has an install recipe. */
export interface AgentInstallStatus {
  readonly id: string
  readonly recipe: 'npm' | 'pip' | 'binary'
  /** What `<command> --version` reports, or null when the agent is not found or says nothing readable. */
  readonly version: string | null
  /** The newest release the registry knows, or null when the registry could not be reached. */
  readonly latest: string | null
  /** The newest release's unpacked size in bytes, when the registry says (npm). */
  readonly sizeBytes: number | null
  /** The program sits in the agents folder this host installs into, so Remove frees it. */
  readonly managed: boolean
}

export interface AgentInstallView {
  readonly host: InstallHost
  readonly agents: readonly AgentInstallStatus[]
}

function isObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function parseStatus(value: unknown): AgentInstallStatus {
  if (!isObject(value) || typeof value.id !== 'string' || typeof value.managed !== 'boolean'
    || (value.recipe !== 'npm' && value.recipe !== 'pip' && value.recipe !== 'binary')) throw new Error('invalid agent install status')
  return { id: value.id, recipe: value.recipe, version: typeof value.version === 'string' ? value.version : null, latest: typeof value.latest === 'string' ? value.latest : null, sizeBytes: typeof value.sizeBytes === 'number' ? value.sizeBytes : null, managed: value.managed }
}

/** @param value - unknown JSON from the install routes. */
export function parseAgentInstallView(value: unknown): AgentInstallView {
  if (!isObject(value) || !isObject(value.host) || typeof value.host.canInstall !== 'boolean' || !Array.isArray(value.agents)) throw new Error('invalid agent install response')
  const host: InstallHost = value.host.canInstall ? { canInstall: true } : { canInstall: false, reason: typeof value.host.reason === 'string' ? value.host.reason : 'this host cannot install agents' }
  return { host, agents: value.agents.map(parseStatus) }
}
