/** A terminal or PTY agent tab's screen: the live session moved into the panel while the tab is shown, moved out (not ended) when it is not. */

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react'
import type { TerminalSession, TerminalSessionSnapshot } from '@acryldev/workspace/ui/terminal'
import type { FrameTerminals } from './tools.ts'

export interface TerminalViewProps {
  readonly terminals: FrameTerminals
  readonly terminalId: string
}

const STARTING: TerminalSessionSnapshot = { status: 'connecting', exitCode: null, error: null }

export function TerminalView({ terminals, terminalId }: TerminalViewProps) {
  const host = useRef<HTMLDivElement>(null)
  const [session, setSession] = useState<TerminalSession>()
  const [loadProblem, setLoadProblem] = useState<string>()
  useEffect(() => {
    let live = true
    setSession(undefined)
    setLoadProblem(undefined)
    terminals.ensure(terminalId).then(
      (next) => { if (live) setSession(next) },
      (cause: unknown) => {
        if (live) setLoadProblem(cause instanceof Error ? cause.message : 'The terminal could not be loaded.')
      },
    )
    return () => { live = false }
  }, [terminals, terminalId])
  const subscribe = useCallback((listener: () => void) => session?.subscribe(listener) ?? (() => {}), [session])
  const snapshot = useSyncExternalStore(subscribe, () => session?.getSnapshot() ?? STARTING)
  useEffect(() => {
    const element = host.current
    if (element === null || session === undefined) return undefined
    session.attach(element)
    session.focus()
    return () => { session.detach() }
  }, [session])

  const error = loadProblem ?? snapshot.error
  return (
    <div className="acrylBlendsTerm">
      <div className="acrylBlendsTermScreen" ref={host} />
      {session === undefined && loadProblem === undefined && <p className="acrylBlendsTermNote">Starting…</p>}
      {error !== null && error !== undefined && <p className="acrylBlendsTermNote" data-error>{error}</p>}
    </div>
  )
}
