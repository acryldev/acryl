/**
 * The read-only panel over the frame that shows an attached agent's shared session (spec 039 step 6), opened by "View" on the agent's chip in the bar.
 */

import { useEffect, useMemo, useSyncExternalStore } from 'react'
import type { PresentPerson } from '../contract.ts'
import { eventLabel, SessionReader } from './session-view.ts'

/** Whether this page's person may open an agent row's session: it is shared, and they are its person or have Prompt or more. */
export function mayView(row: PresentPerson, me: PresentPerson | null): boolean {
  if (!row.shared || row.id === null || row.tab === null || me === null) return false
  return me.id === row.id || (me.level ?? 0) >= 2
}

export function SessionPanel({ row, onClose }: { readonly row: PresentPerson; readonly onClose: () => void }) {
  const reader = useMemo(() => new SessionReader(row.id ?? '', row.tab ?? ''), [row.id, row.tab])
  useEffect(() => {
    const controller = new AbortController()
    void reader.run(controller.signal)
    return () => { controller.abort() }
  }, [reader])
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => { window.removeEventListener('keydown', onKey) }
  }, [onClose])
  const state = useSyncExternalStore(useMemo(() => (listener: () => void) => reader.subscribe(listener), [reader]), () => reader.getSnapshot())
  const who = row.name ?? 'Someone'
  return (
    <aside className="acrylBlendsSession" role="dialog" aria-label={`${who} · ${row.agent ?? ''} session`}>
      <header>
        <strong>{who} · {row.agent}</strong>
        <button type="button" className="acrylBlendsIconButton" aria-label="Close" title="Close (Esc)" onClick={onClose}>×</button>
      </header>
      <p className="acrylBlendsSessionNote">Read-only. {who} chose to show this session to people with Prompt access. Nothing is saved: it ends when the agent leaves or stops sharing.</p>
      <div className="acrylBlendsSessionBody" aria-live="polite">
        {state.kind === 'loading' && <p className="acrylBlendsSessionNote">Loading…</p>}
        {state.kind === 'refused' && <p className="acrylBlendsSessionNote">This session is shown to people with Prompt access. Ask the box's owner to raise your level.</p>}
        {state.kind === 'gone' && <p className="acrylBlendsSessionNote">{who} stopped sharing this session, or their agent left.</p>}
        {state.kind === 'failed' && <p className="acrylBlendsSessionNote">The session could not be read: {state.message}</p>}
        {state.kind === 'open' && state.events.length === 0 && <p className="acrylBlendsSessionNote">Nothing yet: the next turn shows here.</p>}
        {state.kind === 'open' && state.events.map(event => (
          <section key={event.n} className="acrylBlendsSessionEvent" data-kind={event.kind} data-ok={event.ok === false ? 'false' : undefined}>
            <small>{eventLabel(event)}</small>
            {event.kind === 'tool' || event.kind === 'result' ? <pre>{event.text}</pre> : <p>{event.text}</p>}
          </section>
        ))}
      </div>
    </aside>
  )
}
