/** A file tab: the file as text, with line numbers and syntax colours. Read when the tab is shown. */

import { useEffect, useState } from 'react'
import type { FileContentView, WorkspaceFilesApi } from '@acryldev/workspace/ui/files'
import { highlightLine, languageOf } from './highlight.ts'

type FileLoad =
  | { readonly status: 'loading' }
  | { readonly status: 'ready'; readonly file: FileContentView }
  | { readonly status: 'error'; readonly message: string }

/** How often an open file is read again while its page is shown. */
const FILE_REREAD_MS = 4000

export interface FileViewProps {
  readonly files: WorkspaceFilesApi
  readonly root: string
  readonly path: string
}

export function FileView({ files, root, path }: FileViewProps) {
  const [load, setLoad] = useState<FileLoad>({ status: 'loading' })

  useEffect(() => {
    let live = true
    let shown: number | undefined
    setLoad({ status: 'loading' })
    files.read(root, path).then(
      (file) => { if (live) { shown = file.mtimeMs; setLoad({ status: 'ready', file }) } },
      (cause: unknown) => { if (live) setLoad({ status: 'error', message: cause instanceof Error ? cause.message : 'The file could not be read.' }) },
    )
    // The file changes under the tab (the agent, a terminal, another person in a shared box): read again while the page is shown, and redraw only
    // when it changed on disk, so the view never goes blank or jumps for nothing.
    const again = (): void => {
      if (document.visibilityState !== 'visible') return
      files.read(root, path).then(
        (file) => { if (live && file.mtimeMs !== shown) { shown = file.mtimeMs; setLoad({ status: 'ready', file }) } },
        () => {},
      )
    }
    const timer = window.setInterval(again, FILE_REREAD_MS)
    return () => {
      live = false
      window.clearInterval(timer)
    }
  }, [files, root, path])

  if (load.status === 'loading') return <div className="acrylBlendsFile" />
  if (load.status === 'error') return <div className="acrylBlendsFile"><p className="acrylBlendsNote" data-error>{load.message}</p></div>
  if (load.file.binary) return <div className="acrylBlendsFile"><p className="acrylBlendsNote">{path} is not a text file.</p></div>
  const language = languageOf(path)
  const lines = load.file.content.replace(/\n$/, '').split('\n')
  const width = `${String(String(lines.length).length + 1)}ch`
  return (
    <div className="acrylBlendsFile">
      <pre>
        {lines.map((line, index) => (
          <div key={index} className="acrylBlendsLine">
            <span className="acrylBlendsLn" style={{ width }}>{index + 1}</span>
            {highlightLine(line, language).map((token, at) => (token.kind === 'plain' ? token.text : <span key={at} className={`acrylBlendsTok-${token.kind}`}>{token.text}</span>))}
          </div>
        ))}
      </pre>
    </div>
  )
}
