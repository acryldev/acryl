/** Header action of the open chat: Continue in the cloud, or the in-cloud pill once a cloud record exists. */

import { useState, useSyncExternalStore, type ReactNode } from 'react'
import type { CloudActions, CloudStore } from './api.ts'
import { CloudDialog } from './CloudDialog.tsx'
import type { CloudLocaleKey } from './locales.ts'
import { noSessions, type UseSessionsLike } from './sessions.ts'

export type UseHeaderSessionsLike = UseSessionsLike

export interface CloudHeaderActionProps {
  readonly sessionId: string
  readonly t: (key: CloudLocaleKey) => string
  readonly api: CloudActions
  readonly store: CloudStore
  readonly useSessions?: UseHeaderSessionsLike | undefined
}

export function CloudHeaderAction({
  sessionId,
  t,
  api,
  store,
  useSessions,
}: CloudHeaderActionProps): ReactNode {
  const view = useSyncExternalStore(store.subscribe, store.getSnapshot)
  const sessionsHook = useSessions ?? noSessions
  const row = sessionsHook((state) => state.byId[sessionId])
  const [open, setOpen] = useState(false)
  const inCloud = view?.records[sessionId] !== undefined
  if (
    !inCloud &&
    row !== undefined &&
    ((row.subagent !== undefined && row.subagent !== null) || row.blank === true)
  )
    return null
  return (
    <>
      {inCloud ? (
        <button
          type="button"
          className="dshCloudHeaderPill"
          title={t('openCloud')}
          onClick={() => {
            setOpen(true)
          }}
        >
          {t('inCloud')}
        </button>
      ) : (
        <button
          type="button"
          className="dshCloudButton"
          title={t('headerTitle')}
          onClick={() => {
            setOpen(true)
          }}
        >
          {t('headerAction')}
        </button>
      )}
      {open && (
        <CloudDialog
          sessionId={sessionId}
          api={api}
          store={store}
          t={t}
          useSessions={useSessions}
          onClose={() => {
            setOpen(false)
          }}
        />
      )}
    </>
  )
}
