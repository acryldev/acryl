/**
 * The right panel's Files, file and Git tool views, loaded together on demand with the workspace's Files and Git route clients so the first page
 * does not download them or the highlight/search helpers they carry. The workspace clients are stateless route wrappers, created once per chunk;
 * modules the first page already carries (the remote Push/Pull section and the ⌘P event name) arrive as props so the chunk stays self-contained.
 */

import { createWorkspaceFilesApi } from '@acryldev/workspace/ui/files'
import { createWorkspaceGitApi } from '@acryldev/workspace/ui/git'
import { FilesView as FilesToolView, type FilesViewProps } from './FilesView.tsx'
import { FileView as FileToolView, type FileViewProps } from './FileView.tsx'
import { GitView as GitToolView, type GitViewProps } from './GitView.tsx'

const files = createWorkspaceFilesApi()
const git = createWorkspaceGitApi()

export type FilesToolProps = Omit<FilesViewProps, 'files'>
export type FileToolProps = Omit<FileViewProps, 'files'>
export type GitToolProps = Omit<GitViewProps, 'git'>

export function FilesView(props: FilesToolProps) {
  return <FilesToolView files={files} {...props} />
}

export function FileView(props: FileToolProps) {
  return <FileToolView files={files} {...props} />
}

export function GitView(props: GitToolProps) {
  return <GitToolView git={git} {...props} />
}
