/** Chat-row action in the workspace left tree: offered only for a chat that is neither shown (open) nor live in the Host. */

import { useState, useSyncExternalStore, type ReactNode } from 'react'
import type { CloudActions, CloudStore } from './api.ts'
import { CloudDialog } from './CloudDialog.tsx'
import type { CloudLocaleKey } from './locales.ts'

interface SessionRowLike {
  readonly retainedBy?: { readonly mainView?: number } | undefined
}

interface SessionListLike {
  readonly byId: Readonly<Record<string, SessionRowLike | undefined>>
}

export type UseSessionsLike = <T>(selector: (state: SessionListLike) => T) => T

export interface CloudRowActionProps {
  readonly sessionId: string
  readonly t: (key: CloudLocaleKey) => string
  readonly api: CloudActions
  readonly store: CloudStore
  readonly useSessions?: UseSessionsLike | undefined
}

const noSessions: UseSessionsLike = <T,>(_selector: (state: SessionListLike) => T): T => undefined as T

function CloudIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M4.5 12.5h7a3 3 0 0 0 .6-5.94A4 4 0 0 0 4.6 7.1 2.8 2.8 0 0 0 4.5 12.5Z" />
    </svg>
  )
}

export function CloudRowAction({ sessionId, t, api, store, useSessions }: CloudRowActionProps): ReactNode {
  const view = useSyncExternalStore(store.subscribe, store.getSnapshot)
  const sessionsHook = useSessions ?? noSessions
  const open = sessionsHook(state => (state.byId[sessionId]?.retainedBy?.mainView ?? 0) > 0)
  const [dialogOpen, setDialogOpen] = useState(false)
  if (open || view === undefined || view.live.includes(sessionId) || view.records[sessionId] !== undefined) return null
  return (
    <>
      <button
        type="button"
        className="dshCloudRowAction"
        title={t('rowAction')}
        aria-label={t('rowAction')}
        onClick={(event) => { event.stopPropagation(); setDialogOpen(true) }}
      >
        <CloudIcon />
      </button>
      {dialogOpen && <CloudDialog sessionId={sessionId} api={api} t={t} onClose={() => { setDialogOpen(false) }} />}
    </>
  )
}
