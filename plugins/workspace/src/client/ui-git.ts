/** The workspace's Git route client, for a root owner that opens Git as a lazy tool view. */

export { createWorkspaceGitApi, type WorkspaceGitApi } from './git/git-api.ts'
export type { GitChange, GitStatusView } from '../git/contract.ts'
