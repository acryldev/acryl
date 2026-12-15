/** Header action of the open chat: Continue in the cloud, or the in-cloud pill once a cloud record exists. */

import { useState, useSyncExternalStore, type ReactNode } from 'react'
import type { CloudActions, CloudStore } from './api.ts'
import { CloudDialog } from './CloudDialog.tsx'
import type { CloudLocaleKey } from './locales.ts'

export interface CloudHeaderActionProps {
  readonly sessionId: string
  readonly t: (key: CloudLocaleKey) => string
  readonly api: CloudActions
  readonly store: CloudStore
}

export function CloudHeaderAction({ sessionId, t, api, store }: CloudHeaderActionProps): ReactNode {
  const view = useSyncExternalStore(store.subscribe, store.getSnapshot)
  const [open, setOpen] = useState(false)
  const inCloud = view?.records[sessionId] !== undefined
  return (
    <>
      {inCloud
        ? <span className="dshCloudHeaderPill">{t('inCloud')}</span>
        : (
          <button
            type="button"
            className="dshCloudButton"
            title="Move this chat to a WebBoxes box and keep working there"
            onClick={() => { setOpen(true) }}
          >
            {t('headerAction')}
          </button>
        )}
      {open && <CloudDialog sessionId={sessionId} api={api} t={t} onClose={() => { setOpen(false) }} />}
    </>
  )
}
