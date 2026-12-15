/** The cloud dialog: explains a live chat, and shows a cold chat's read-only preflight before a box is chosen. */

import { useEffect, useState, type ReactNode } from 'react'
import type { InspectResponse } from '../shared.ts'
import type { CloudActions } from './api.ts'
import type { CloudLocaleKey } from './locales.ts'

export interface CloudDialogProps {
  readonly sessionId: string
  readonly api: CloudActions
  readonly t: (key: CloudLocaleKey) => string
  readonly onClose: () => void
}

type DialogState =
  | { readonly status: 'checking' }
  | { readonly status: 'done'; readonly answer: InspectResponse }
  | { readonly status: 'error'; readonly message: string }

export function CloudDialog({ sessionId, api, t, onClose }: CloudDialogProps): ReactNode {
  const [state, setState] = useState<DialogState>({ status: 'checking' })

  useEffect(() => {
    let cancelled = false
    api.inspect(sessionId).then(
      (answer) => { if (!cancelled) setState({ status: 'done', answer }) },
      (cause: unknown) => {
        if (!cancelled) setState({ status: 'error', message: cause instanceof Error ? cause.message : String(cause) })
      },
    )
    return () => { cancelled = true }
  }, [api, sessionId])

  const body = ((): ReactNode => {
    if (state.status === 'checking') return <p className="dshCloudDialogText" role="status">{t('checking')}</p>
    if (state.status === 'error') return <p className="dshCloudDialogText" role="alert">{state.message}</p>
    const { answer } = state
    if (answer.live) return <p className="dshCloudDialogText" role="alert">{t('liveMessage')}</p>
    if ('error' in answer) return <p className="dshCloudDialogText" role="alert">{answer.error}</p>
    if (!answer.inspection.ok) {
      return (
        <>
          <p className="dshCloudDialogText" role="alert">{t('cannotMove')}</p>
          <ul className="dshCloudDialogList">
            {answer.inspection.refusals.map((refusal, index) => <li key={`${refusal.type}-${String(refusal.seq ?? index)}`}>{refusal.reason}</li>)}
          </ul>
        </>
      )
    }
    return <p className="dshCloudDialogText" role="status">{t('ready')}</p>
  })()

  return (
    <div className="dshCloudBackdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }}>
      <div className="dshCloudDialog" role="dialog" aria-modal="true" aria-label={t('dialogTitle')}>
        <h2 className="dshCloudDialogTitle">{t('dialogTitle')}</h2>
        {body}
        <div className="dshCloudDialogActions">
          <button type="button" className="dshCloudButton" autoFocus onClick={onClose}>{t('close')}</button>
        </div>
      </div>
    </div>
  )
}
