/**
 * The workspace's reusable client layers without the terminal renderer: the PTY, files and git route clients, the agents a PTY can run, the agents
 * state and the Settings > Agents plugins. A root owner that wants none of xterm's weight on its first page imports these from here; the terminal
 * layer stays in `@acryldev/workspace/ui/terminal`. Nothing here registers a slot or a service.
 */

export { createWorkspacePtyApi, type WorkspacePtyApi, type TerminalSize } from './terminal/pty-api.ts'
export type { WorkspacePtyListEntry } from '../pty/contract.ts'
export { createWorkspaceFilesApi, type WorkspaceFilesApi } from './files/files-api.ts'
export { createWorkspaceGitApi, type WorkspaceGitApi } from './git/git-api.ts'
export { KNOWN_AGENTS, knownAgent, type KnownAgentId } from '../agents/known-agents.ts'
export type { FileEntry, FilesTreeView, FileContentView } from '../files/contract.ts'
export type { GitChange, GitStatusView } from '../git/contract.ts'
export { AgentsState } from './agents/agents-state.ts'
export { createWorkspaceAgentsApi } from './agents/agents-api.ts'
export { agentsSettingsPlugin } from './agents/agents-settings-plugin.ts'
export { settingsSharedPlugin } from './settings/section-plugin.ts'
export type { WorkspaceSessionActionOwnerProps, WorkspaceSessionActionRenderSlot } from './projects/session-action.ts'
