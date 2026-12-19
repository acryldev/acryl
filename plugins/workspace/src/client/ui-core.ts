/**
 * The workspace's reusable client layers without the terminal renderer: the PTY, files and git route clients, the agents a PTY can run and the agents
 * state. A root owner that wants none of xterm's weight on its first page imports these from here; the terminal layer stays in
 * `@acryldev/workspace/ui/terminal` and Settings > Agents in `@acryldev/workspace/ui/settings`. Nothing here registers a slot or a service.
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
export type { WorkspaceSessionActionOwnerProps, WorkspaceSessionActionRenderSlot } from './projects/session-action.ts'
