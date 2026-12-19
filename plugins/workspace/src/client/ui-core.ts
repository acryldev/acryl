/**
 * The workspace's first-page core: the PTY route client, the agents a PTY can run and the agents state. A root owner imports these directly; the
 * terminal layer lives in `@acryldev/workspace/ui/terminal`, Settings > Agents in `@acryldev/workspace/ui/settings`, and the Files and Git clients in
 * `@acryldev/workspace/ui/files` and `@acryldev/workspace/ui/git`. Nothing here registers a slot or a service.
 */

export { createWorkspacePtyApi, type WorkspacePtyApi, type TerminalSize } from './terminal/pty-api.ts'
export type { WorkspacePtyListEntry } from '../pty/contract.ts'
export { KNOWN_AGENTS, knownAgent, type KnownAgentId } from '../agents/known-agents.ts'
export { AgentsState } from './agents/agents-state.ts'
export { createWorkspaceAgentsApi } from './agents/agents-api.ts'
export type { WorkspaceSessionActionOwnerProps, WorkspaceSessionActionRenderSlot } from './projects/session-action.ts'
