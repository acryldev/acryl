/** The workspace's Files route client, for a root owner that opens Files as a lazy tool view. */

export { createWorkspaceFilesApi, type WorkspaceFilesApi } from './files/files-api.ts'
export type { FileEntry, FilesTreeView, FileContentView } from '../files/contract.ts'
