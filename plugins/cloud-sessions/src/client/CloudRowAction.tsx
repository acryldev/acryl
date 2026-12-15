/** Chat-row action in the workspace left tree: offered for a cold chat, and as the cloud panel opener once a record exists. */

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

const noSessions: UseSessionsLike = <T,>(_selector: (state: SessionListLike) => T): T =>
  undefined as T

function CloudIcon() {
  return (
    <svg
      width="14"
      height="14"
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.4"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M4.5 12.5h7a3 3 0 0 0 .6-5.94A4 4 0 0 0 4.6 7.1 2.8 2.8 0 0 0 4.5 12.5Z" />
    </svg>
  )
}

export function CloudRowAction({
  sessionId,
  t,
  api,
  store,
  useSessions,
}: CloudRowActionProps): ReactNode {
  const view = useSyncExternalStore(store.subscribe, store.getSnapshot)
  const sessionsHook = useSessions ?? noSessions
  const open = sessionsHook((state) => (state.byId[sessionId]?.retainedBy?.mainView ?? 0) > 0)
  const [dialogOpen, setDialogOpen] = useState(false)
  const record = view?.records[sessionId]
  const inCloud = record !== undefined
  const showButton =
    !open && view !== undefined && !(record === undefined && view.live.includes(sessionId))
  return (
    <>
      {showButton && (
        <button
          type="button"
          className={inCloud ? 'dshCloudRowAction dshCloudRowActionInCloud' : 'dshCloudRowAction'}
          title={inCloud ? t('openCloud') : t('rowAction')}
          aria-label={inCloud ? t('openCloud') : t('rowAction')}
          onClick={(event) => {
            event.stopPropagation()
            setDialogOpen(true)
          }}
        >
          <CloudIcon />
        </button>
      )}
      {dialogOpen && (
        <CloudDialog
          sessionId={sessionId}
          api={api}
          store={store}
          t={t}
          onClose={() => {
            setDialogOpen(false)
          }}
        />
      )}
    </>
  )
}
