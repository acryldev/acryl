/** Pure view rules for Settings > Agents and for what the "+" menu lists. */

import type { AgentSettingsEntry, AgentSettingsView } from '../../agents/contract.ts'
import type { CustomAgent } from '../../agents/definition.ts'
import type { AgentInstallView } from '../../agents/install-contract.ts'
import { KNOWN_AGENTS } from '../../agents/known-agents.ts'

export interface AgentGroups {
  /** Found on this machine, plus every custom agent (which the user put there on purpose). */
  readonly installed: readonly AgentSettingsEntry[]
  /** Known agents that are not installed here: the ones to try. */
  readonly available: readonly AgentSettingsEntry[]
}

/** @returns the two lists Settings shows, each in the order the agents are known. */
export function groupAgents(view: AgentSettingsView): AgentGroups {
  return {
    installed: view.agents.filter(entry => entry.installed || entry.kind === 'custom'),
    available: view.agents.filter(entry => !entry.installed && entry.kind === 'known'),
  }
}

export interface DefaultChoice {
  readonly id: string
  readonly label: string
}

/** The default-agent chips: automatic, a blank terminal, then every agent that could be launched. */
export function defaultChoices(view: AgentSettingsView): readonly DefaultChoice[] {
  return [
    { id: 'auto', label: 'Auto (last used)' },
    { id: 'none', label: 'No agent (blank terminal)' },
    ...view.agents.filter(entry => entry.installed && entry.enabled).map(entry => ({ id: entry.id, label: entry.label })),
  ]
}

/** One agent as the "+" menu lists it. */
export interface MenuAgent {
  readonly id: string
  readonly label: string
  /** The badge a custom agent chose (built-in agents draw their own). */
  readonly custom?: { readonly letter: string; readonly color: string }
  readonly isDefault: boolean
}

/**
 * The agents the "+" menu lists: installed and enabled ones, and enabled custom ones. Until the Host has
 * answered (or on a Host without settings) every known agent is listed, as before there were settings.
 */
export function menuAgents(view: AgentSettingsView | null, customAgents: readonly CustomAgent[]): readonly MenuAgent[] {
  if (view === null) {
    return [
      ...KNOWN_AGENTS.map(agent => ({ id: agent.id, label: agent.label, isDefault: false })),
      ...customAgents.map(agent => ({ id: agent.id, label: agent.label, custom: agent.badge, isDefault: false })),
    ]
  }
  return view.agents
    .filter(entry => entry.enabled && (entry.installed || entry.kind === 'custom'))
    .map(entry => ({
      id: entry.id,
      label: entry.label,
      ...(entry.badge === null ? {} : { custom: entry.badge }),
      isDefault: view.defaultAgent === entry.id,
    }))
}

/** What the plain "+" button opens. `last` means "whatever was opened last". */
export type PrimaryAction =
  | { readonly kind: 'last' }
  | { readonly kind: 'terminal' }
  | { readonly kind: 'agent'; readonly id: string; readonly label: string }

/** @returns the default agent's action; a default that is unavailable falls back to the last opened tab. */
export function primaryAction(view: AgentSettingsView | null): PrimaryAction {
  if (view === null || view.defaultAgent === 'auto') return { kind: 'last' }
  if (view.defaultAgent === 'none') return { kind: 'terminal' }
  const entry = view.agents.find(candidate => candidate.id === view.defaultAgent)
  return entry !== undefined && entry.enabled && (entry.installed || entry.kind === 'custom')
    ? { kind: 'agent', id: entry.id, label: entry.label }
    : { kind: 'last' }
}

/** What a row offers for installing, updating and removing (the three states of Settings > Agents, plus "nothing to say"). */
export type InstallState =
  /** Not managed here: a custom agent, or an installed agent with no install recipe. */
  | { readonly kind: 'none' }
  /** Installed, and the catalog can update it. `outdated` means the newest release is newer than the one found. */
  | {
    readonly kind: 'installed'
    readonly version: string | null
    readonly latest: string | null
    readonly outdated: boolean
    readonly canUpdate: boolean
    readonly canRemove: boolean
  }
  /** Not installed, has a recipe, and this host can install it. */
  | { readonly kind: 'install'; readonly sizeBytes: number | null }
  /** Not installed and not installable here: the outside page stays, with the reason when the Host gave one. */
  | { readonly kind: 'link'; readonly reason: string | null }

const NEEDS_SYSTEM_INSTALL = 'Needs a system install.'

const triple = (version: string): readonly number[] => (/\d+\.\d+\.\d+/.exec(version)?.[0] ?? '0.0.0').split('.').map(Number)

/** @returns true when `latest` is a newer release than `installed` (the numeric major.minor.patch decides; a suffix never does). */
export function isNewerVersion(latest: string, installed: string): boolean {
  const a = triple(latest)
  const b = triple(installed)
  for (let index = 0; index < 3; index++) {
    if ((a[index] ?? 0) !== (b[index] ?? 0)) return (a[index] ?? 0) > (b[index] ?? 0)
  }
  return false
}

/** @returns the plain-words version line for Settings > Agents: never says "up to date" when the installed version differs from ACRYL's checked one. */
export function versionRowText(installed: string, latest: string | null): string {
  if (latest === null) return installed
  if (installed === latest) return `${installed} · up to date`
  if (isNewerVersion(installed, latest)) return `${installed}, newer than ACRYL's checked ${latest}`
  if (isNewerVersion(latest, installed)) return `${installed}, older than ACRYL's checked ${latest}`
  return `${installed}, differs from ACRYL's checked ${latest}`
}

/** @returns what one row offers; the install view is null until the Host answers (then the plain outside link stays). */
export function installState(entry: AgentSettingsEntry, installs: AgentInstallView | null): InstallState {
  if (entry.kind === 'custom') return { kind: 'none' }
  const status = installs?.agents.find(candidate => candidate.id === entry.id)
  if (installs === null) return entry.installed ? { kind: 'none' } : { kind: 'link', reason: null }
  if (status === undefined) return entry.installed ? { kind: 'none' } : { kind: 'link', reason: NEEDS_SYSTEM_INSTALL }
  const host = installs.host
  if (entry.installed) {
    return {
      kind: 'installed',
      version: status.version,
      latest: status.latest,
      outdated: status.version !== null && status.latest !== null && isNewerVersion(status.latest, status.version),
      canUpdate: host.canInstall,
      canRemove: host.canInstall && status.managed,
    }
  }
  return host.canInstall ? { kind: 'install', sizeBytes: status.sizeBytes } : { kind: 'link', reason: host.reason }
}

/** "292 MB" for the size line next to Install. */
export function formatSize(bytes: number): string {
  return bytes >= 1e9 ? `${(bytes / 1e9).toFixed(1)} GB` : `${Math.max(1, Math.round(bytes / 1e6))} MB`
}
