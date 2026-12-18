/** The cloud dialog: token, box picker, new box creation, preflight, key question and the cloud session panel. */

import { useEffect, useState, useSyncExternalStore, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import type {
  BoxView,
  CloudRecordView,
  FindingView,
  InspectResponse,
  NewBoxView,
  OrganizationView,
  WhoAmIView,
} from '../shared.ts'
import type { CloudActions, CloudStore } from './api.ts'
import { CloudDock } from './CloudDock.tsx'
import { errorMessage, fill, type Translate } from './format.ts'
import type { UseSessionsLike } from './sessions.ts'

export interface CloudDialogProps {
  readonly sessionId: string
  readonly api: CloudActions
  readonly store?: CloudStore | undefined
  readonly t: Translate
  readonly useSessions?: UseSessionsLike | undefined
  readonly onClose: () => void
}

type Phase =
  | { readonly kind: 'checking' }
  | { readonly kind: 'live' }
  | { readonly kind: 'refused'; readonly reasons: readonly string[] }
  | { readonly kind: 'error'; readonly message: string }
  | { readonly kind: 'preflight-ok' }
  | { readonly kind: 'token'; readonly problem?: string | undefined }
  | { readonly kind: 'load-boxes' }
  | { readonly kind: 'boxes-error'; readonly message: string }
  | {
      readonly kind: 'boxes'
      readonly whoami: WhoAmIView
      readonly boxes: readonly BoxView[]
      readonly organizations: readonly OrganizationView[]
      readonly newBox?: NewBoxView | undefined
    }
  | { readonly kind: 'preparing'; readonly boxId: string }
  | { readonly kind: 'key'; readonly boxId: string; readonly findings: readonly FindingView[] }
  | { readonly kind: 'sending'; readonly boxId: string }
  | { readonly kind: 'cancelled' }
  | { readonly kind: 'cloud'; readonly record?: CloudRecordView | undefined }

const BOX_NAME = /^[a-z0-9][a-z0-9-]{0,38}[a-z0-9]$/

const defaultBoxName = (blend: string, sessionId: string): string => {
  const base =
    blend
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 24) || 'box'
  const suffix =
    sessionId
      .replace(/[^A-Za-z0-9]/g, '')
      .slice(-6)
      .toLowerCase() || 'session'
  const name = `${base}-${suffix}`.slice(0, 40).replace(/-+$/g, '')
  return BOX_NAME.test(name) ? name : `box-${suffix}`.slice(0, 40)
}

function Backdrop({
  children,
  onClose,
}: {
  readonly children: ReactNode
  readonly onClose: () => void
}): ReactNode {
  return createPortal(
    <div
      className="dshCloudBackdrop"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      {children}
    </div>,
    document.body,
  )
}

function CloseButton({
  t,
  onClose,
}: {
  readonly t: Translate
  readonly onClose: () => void
}): ReactNode {
  return (
    <div className="dshCloudDialogActions">
      <button type="button" className="dshCloudButton" autoFocus onClick={onClose}>
        {t('close')}
      </button>
    </div>
  )
}

interface BoxPickerProps {
  readonly sessionId: string
  readonly api: CloudActions
  readonly t: Translate
  readonly whoami: WhoAmIView
  readonly boxes: readonly BoxView[]
  readonly organizations: readonly OrganizationView[]
  readonly newBox?: NewBoxView | undefined
  readonly onClose: () => void
  readonly onPrepare: (boxId: string) => void
}

function BoxPicker({
  sessionId,
  api,
  t,
  whoami,
  boxes,
  organizations,
  newBox,
  onClose,
  onPrepare,
}: BoxPickerProps): ReactNode {
  const [selected, setSelected] = useState<string>(
    boxes[0]?.id ?? (newBox !== undefined ? 'new' : ''),
  )
  const [newName, setNewName] = useState<string>(
    newBox === undefined ? '' : defaultBoxName(newBox.label, sessionId),
  )
  const [orgId, setOrgId] = useState<string>(() => {
    const owner = organizations.find((organization) => organization.role === 'owner')
    return (owner ?? organizations[0])?.id ?? ''
  })
  const [formError, setFormError] = useState<string | null>(null)
  const [creating, setCreating] = useState<{
    readonly boxId: string
    readonly name: string
  } | null>(null)
  const [pollError, setPollError] = useState<string | null>(null)
  const full = whoami.level === 'full'
  const readOnly = whoami.level === 'read'
  const canUseNew = newBox !== undefined && full

  useEffect(() => {
    if (creating === null) return
    let cancelled = false
    let timer: ReturnType<typeof setTimeout> | undefined
    const poll = async (): Promise<void> => {
      if (cancelled) return
      try {
        const answer = await api.boxStatus(creating.boxId)
        if (cancelled) return
        if (!answer.ok) {
          setPollError(answer.error)
          return
        }
        if (answer.box.ready === true) {
          setCreating(null)
          onPrepare(creating.boxId)
          return
        }
        if (answer.box.phase === 'error') {
          setPollError(
            [answer.box.lastError, answer.box.next]
              .filter((value) => value !== undefined && value !== '')
              .join(' ') || t('unavailable'),
          )
          return
        }
        timer = setTimeout(() => {
          void poll()
        }, 2000)
      } catch (error) {
        if (!cancelled) setPollError(errorMessage(error))
      }
    }
    void poll()
    return () => {
      cancelled = true
      if (timer !== undefined) clearTimeout(timer)
    }
  }, [creating, api, onPrepare, t])

  const submit = async (): Promise<void> => {
    setFormError(null)
    setPollError(null)
    if (selected === '') return
    if (selected !== 'new') {
      onPrepare(selected)
      return
    }
    if (!canUseNew || newBox === undefined) return
    const name = newName.trim()
    if (!BOX_NAME.test(name)) {
      setFormError(t('boxNameRule'))
      return
    }
    if (orgId === '') {
      setFormError(t('unavailable'))
      return
    }
    try {
      const result = await api.createBox(sessionId, name, orgId)
      if (!result.ok) {
        setFormError(result.error)
        return
      }
      setCreating({ boxId: result.box.id, name: result.box.name })
    } catch (error) {
      setFormError(errorMessage(error))
    }
  }

  return (
    <>
      <h2 className="dshCloudDialogTitle">{t('dialogTitle')}</h2>
      <p className="dshCloudDialogText">{t('boxIntro')}</p>
      <p className="dshCloudDialogText dshCloudDockStatus" role="status">
        {fill(t('tokenConnected'), { name: whoami.name, level: whoami.level })}
      </p>
      {readOnly && (
        <div className="dshCloudDialogNotice" role="alert">
          <p>{t('tokenReadOnly')}</p>
          <p>{t('tokenReadOnlyHint')}</p>
        </div>
      )}
      <fieldset className="dshCloudBoxList" disabled={creating !== null}>
        <legend className="dshCloudDockLabel">{t('chooseBox')}</legend>
        {boxes.length === 0 && <p className="dshCloudDialogText">{t('boxesEmpty')}</p>}
        {boxes.map((box) => (
          <label key={box.id} className="dshCloudBoxRow">
            <input
              type="radio"
              name={`cloud-box-${sessionId}`}
              value={box.id}
              checked={selected === box.id}
              onChange={() => {
                setSelected(box.id)
              }}
            />
            <span className="dshCloudBoxText">
              <span className="dshCloudBoxName">{box.name}</span>
              {box.title !== null && box.title !== '' && (
                <span className="dshCloudBoxTitle">{box.title}</span>
              )}
              <span className="dshCloudBoxState">{box.state}</span>
              <a
                className="dshCloudDockLink"
                href={box.url}
                target="_blank"
                rel="noreferrer"
                onClick={(event) => {
                  event.stopPropagation()
                }}
              >
                {box.url}
              </a>
            </span>
          </label>
        ))}
        {newBox !== undefined && (
          <div className="dshCloudNewBox">
            <label className="dshCloudBoxRow">
              <input
                type="radio"
                name={`cloud-box-${sessionId}`}
                value="new"
                checked={selected === 'new'}
                disabled={!full}
                onChange={() => {
                  setSelected('new')
                }}
              />
              <span className="dshCloudBoxText">
                <span className="dshCloudBoxName">
                  {fill(t('newBoxRow'), { blend: newBox.label })}
                </span>
              </span>
            </label>
            {!full && <p className="dshCloudDialogNoticeText">{t('fullTokenHint')}</p>}
            {full && selected === 'new' && (
              <div className="dshCloudNewBoxFields">
                <label className="dshCloudField">
                  <span>{t('boxNameLabel')}</span>
                  <input
                    type="text"
                    value={newName}
                    spellCheck={false}
                    onChange={(event) => {
                      setNewName(event.target.value)
                    }}
                  />
                </label>
                <label className="dshCloudField">
                  <span>{t('organizationLabel')}</span>
                  <select
                    value={orgId}
                    onChange={(event) => {
                      setOrgId(event.target.value)
                    }}
                  >
                    {organizations.map((organization) => (
                      <option key={organization.id} value={organization.id}>
                        {organization.name ?? organization.slug ?? organization.id}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
            )}
          </div>
        )}
        {newBox === undefined && <p className="dshCloudDialogText">{t('notBlend')}</p>}
      </fieldset>
      {creating !== null && (
        <p className="dshCloudDialogText dshCloudDockStatus" role="status">
          {fill(t('creatingBox'), { name: creating.name })}
        </p>
      )}
      {formError !== null && (
        <p className="dshCloudDialogText dshCloudDockError" role="alert">
          {formError}
        </p>
      )}
      {pollError !== null && (
        <p className="dshCloudDialogText dshCloudDockError" role="alert">
          {pollError}
        </p>
      )}
      <div className="dshCloudDialogActions">
        <button
          type="button"
          className="dshCloudButton"
          disabled={creating !== null}
          onClick={onClose}
        >
          {t('cancel')}
        </button>
        <button
          type="button"
          className="dshCloudButton dshCloudButtonPrimary"
          disabled={
            creating !== null || readOnly || selected === '' || (selected === 'new' && !canUseNew)
          }
          onClick={() => {
            void submit()
          }}
        >
          {t('continueAction')}
        </button>
      </div>
    </>
  )
}

export function CloudDialog({ sessionId, api, store, t, onClose, useSessions }: CloudDialogProps): ReactNode {
  const view =
    store === undefined ? undefined : useSyncExternalStore(store.subscribe, store.getSnapshot)
  const [phase, setPhase] = useState<Phase>(() =>
    store?.getSnapshot()?.records[sessionId] !== undefined
      ? { kind: 'cloud' }
      : { kind: 'checking' },
  )
  const [tokenInput, setTokenInput] = useState('')
  const [tokenBusy, setTokenBusy] = useState(false)
  const [tokenError, setTokenError] = useState<string | null>(null)

  useEffect(() => {
    if (phase.kind !== 'checking') return
    let cancelled = false
    api.inspect(sessionId).then(
      (answer: InspectResponse) => {
        if (cancelled) return
        if (answer.live) {
          setPhase({ kind: 'live' })
          return
        }
        if ('error' in answer) {
          setPhase({ kind: 'error', message: answer.error })
          return
        }
        if (!answer.inspection.ok) {
          setPhase({
            kind: 'refused',
            reasons: answer.inspection.refusals.map((refusal) => refusal.reason),
          })
          return
        }
        setPhase({ kind: 'preflight-ok' })
      },
      (cause: unknown) => {
        if (!cancelled) setPhase({ kind: 'error', message: errorMessage(cause) })
      },
    )
    return () => {
      cancelled = true
    }
  }, [api, sessionId, phase.kind])

  useEffect(() => {
    if (phase.kind !== 'preflight-ok' || view === undefined) return
    if (!view.token.configured) {
      setPhase({ kind: 'token' })
      return
    }
    setPhase({ kind: 'load-boxes' })
  }, [phase.kind, view])

  useEffect(() => {
    if (phase.kind !== 'load-boxes') return
    let cancelled = false
    api.boxes(sessionId).then(
      (answer) => {
        if (cancelled) return
        if (!answer.ok) {
          if (answer.tokenProblem === true) setPhase({ kind: 'token', problem: answer.error })
          else setPhase({ kind: 'boxes-error', message: answer.error })
          return
        }
        setPhase({
          kind: 'boxes',
          whoami: answer.whoami,
          boxes: answer.boxes,
          organizations: answer.organizations,
          ...(answer.newBox === undefined ? {} : { newBox: answer.newBox }),
        })
      },
      (cause: unknown) => {
        if (!cancelled) setPhase({ kind: 'boxes-error', message: errorMessage(cause) })
      },
    )
    return () => {
      cancelled = true
    }
  }, [phase.kind, api, sessionId])

  const doSend = async (boxId: string, confirmed: boolean): Promise<void> => {
    setPhase({ kind: 'sending', boxId })
    try {
      const result = await api.send(sessionId, boxId, confirmed)
      if (result.ok) {
        setPhase({ kind: 'cloud', record: result.record })
        void store?.refresh?.()
        return
      }
      if (result.needsKeys === true && result.findings !== undefined) {
        setPhase({ kind: 'key', boxId, findings: result.findings })
        return
      }
      if (result.code === 'newer-copy') {
        setPhase({ kind: 'error', message: t('newerCopy') })
        return
      }
      setPhase({ kind: 'error', message: result.error ?? t('unavailable') })
    } catch (error) {
      setPhase({ kind: 'error', message: errorMessage(error) })
    }
  }

  const prepare = async (boxId: string): Promise<void> => {
    setPhase({ kind: 'preparing', boxId })
    try {
      const result = await api.prepare(sessionId, boxId)
      if (!result.ok) {
        setPhase({ kind: 'error', message: result.error })
        return
      }
      if (result.findings.length > 0) {
        setPhase({ kind: 'key', boxId, findings: result.findings })
        return
      }
      await doSend(boxId, false)
    } catch (error) {
      setPhase({ kind: 'error', message: errorMessage(error) })
    }
  }

  const saveToken = async (): Promise<void> => {
    setTokenBusy(true)
    setTokenError(null)
    try {
      const result = await api.saveToken(tokenInput.trim())
      if (!result.ok) {
        setTokenError(result.error)
        return
      }
      setTokenInput('')
      setPhase({ kind: 'load-boxes' })
    } catch (error) {
      setTokenError(errorMessage(error))
    } finally {
      setTokenBusy(false)
    }
  }

  const cancelKeyQuestion = async (): Promise<void> => {
    try {
      const result = await api.cancel(sessionId)
      if (result.ok) setPhase({ kind: 'cancelled' })
      else setPhase({ kind: 'error', message: t('unavailable') })
    } catch (error) {
      setPhase({ kind: 'error', message: errorMessage(error) })
    }
  }

  if (phase.kind === 'cloud') {
    return (
      <Backdrop onClose={onClose}>
        <div
          className="dshCloudDialog dshCloudDialogWide"
          role="dialog"
          aria-modal="true"
          aria-label={t('inCloud')}
        >
          <CloudDock
            sessionId={sessionId}
            t={t}
            api={api}
            store={store ?? { getSnapshot: () => undefined, subscribe: () => () => {} }}
            initialRecord={phase.record}
            useSessions={useSessions}
            onClose={onClose}
          />
        </div>
      </Backdrop>
    )
  }

  if (phase.kind === 'boxes') {
    return (
      <Backdrop onClose={onClose}>
        <div
          className="dshCloudDialog"
          role="dialog"
          aria-modal="true"
          aria-label={t('dialogTitle')}
        >
          <BoxPicker
            sessionId={sessionId}
            api={api}
            t={t}
            whoami={phase.whoami}
            boxes={phase.boxes}
            organizations={phase.organizations}
            newBox={phase.newBox}
            onClose={onClose}
            onPrepare={(boxId) => {
              void prepare(boxId)
            }}
          />
        </div>
      </Backdrop>
    )
  }

  if (phase.kind === 'token') {
    const base = view?.base ?? 'https://webboxes.ai'
    const envToken = view?.token.configured === true && view.token.source === 'env'
    return (
      <Backdrop onClose={onClose}>
        <div
          className="dshCloudDialog"
          role="dialog"
          aria-modal="true"
          aria-label={t('tokenTitle')}
        >
          <h2 className="dshCloudDialogTitle">{t('tokenTitle')}</h2>
          <p className="dshCloudDialogText">{t('tokenBody')}</p>
          <p>
            <a
              className="dshCloudDockLink"
              href={`${base.replace(/\/+$/, '')}/settings/tokens`}
              target="_blank"
              rel="noreferrer"
            >
              {t('tokenLink')}
            </a>
          </p>
          {envToken && <p className="dshCloudDialogText">{t('tokenEnv')}</p>}
          {!envToken && (
            <>
              <label className="dshCloudField">
                <span>{t('tokenLabel')}</span>
                <input
                  type="password"
                  autoComplete="off"
                  value={tokenInput}
                  onChange={(event) => {
                    setTokenInput(event.target.value)
                  }}
                />
              </label>
              <p className="dshCloudDialogText dshCloudDialogNoticeText">{t('tokenHelper')}</p>
            </>
          )}
          {phase.problem !== undefined && (
            <p className="dshCloudDialogText dshCloudDockError" role="alert">
              {phase.problem}
            </p>
          )}
          {tokenError !== null && (
            <p className="dshCloudDialogText dshCloudDockError" role="alert">
              {tokenError}
            </p>
          )}
          <div className="dshCloudDialogActions">
            <button type="button" className="dshCloudButton" onClick={onClose}>
              {t('cancel')}
            </button>
            {!envToken && (
              <button
                type="button"
                className="dshCloudButton dshCloudButtonPrimary"
                disabled={tokenBusy || tokenInput.trim() === ''}
                onClick={() => {
                  void saveToken()
                }}
              >
                {t('tokenSave')}
              </button>
            )}
          </div>
        </div>
      </Backdrop>
    )
  }

  if (phase.kind === 'key') {
    const count = phase.findings.length
    return (
      <Backdrop onClose={onClose}>
        <div
          className="dshCloudDialog"
          role="dialog"
          aria-modal="true"
          aria-label={t('dialogTitle')}
        >
          <h2 className="dshCloudDialogTitle">{t('dialogTitle')}</h2>
          <p className="dshCloudDialogText" role="alert">
            {fill(t('keyHeadline'), {
              count,
              thing: count === 1 ? 'thing' : 'things',
              look: count === 1 ? 'looks' : 'look',
            })}
          </p>
          <ul className="dshCloudDialogList">
            {phase.findings.map((finding, index) => (
              <li key={`${finding.what}-${finding.where}-${String(index)}`}>
                {finding.what} in {finding.where}
              </li>
            ))}
          </ul>
          <div className="dshCloudDialogActions">
            <button
              type="button"
              className="dshCloudButton"
              onClick={() => {
                void cancelKeyQuestion()
              }}
            >
              {t('cancel')}
            </button>
            <button
              type="button"
              className="dshCloudButton dshCloudButtonPrimary"
              onClick={() => {
                void doSend(phase.boxId, true)
              }}
            >
              {t('keySend')}
            </button>
          </div>
        </div>
      </Backdrop>
    )
  }

  const closeOnly = (
    <Backdrop onClose={onClose}>
      <div className="dshCloudDialog" role="dialog" aria-modal="true" aria-label={t('dialogTitle')}>
        <h2 className="dshCloudDialogTitle">{t('dialogTitle')}</h2>
        {phase.kind === 'checking' && (
          <p className="dshCloudDialogText" role="status">
            {t('checking')}
          </p>
        )}
        {phase.kind === 'live' && (
          <p className="dshCloudDialogText" role="alert">
            {t('liveMessage')}
          </p>
        )}
        {phase.kind === 'refused' && (
          <>
            <p className="dshCloudDialogText" role="alert">
              {t('cannotMove')}
            </p>
            <ul className="dshCloudDialogList">
              {phase.reasons.map((reason, index) => (
                <li key={`${reason}-${String(index)}`}>{reason}</li>
              ))}
            </ul>
          </>
        )}
        {phase.kind === 'error' && (
          <p className="dshCloudDialogText" role="alert">
            {phase.message}
          </p>
        )}
        {phase.kind === 'preflight-ok' && (
          <p className="dshCloudDialogText" role="status">
            {t('checking')}
          </p>
        )}
        {phase.kind === 'load-boxes' && (
          <p className="dshCloudDialogText" role="status">
            {t('checking')}
          </p>
        )}
        {phase.kind === 'boxes-error' && (
          <p className="dshCloudDialogText" role="alert">
            {phase.message}
          </p>
        )}
        {phase.kind === 'preparing' && (
          <p className="dshCloudDialogText" role="status">
            {t('preparing')}
          </p>
        )}
        {phase.kind === 'sending' && (
          <p className="dshCloudDialogText" role="status">
            {t('sendingSession')}
          </p>
        )}
        {phase.kind === 'cancelled' && (
          <p className="dshCloudDialogText" role="status">
            {t('nothingSent')}
          </p>
        )}
        <CloseButton t={t} onClose={onClose} />
      </div>
    </Backdrop>
  )
  return closeOnly
}
