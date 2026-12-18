/** The cloud session dock: watch entries, message box and Bring it back for a session leased to a box. */

import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react'
import type { CloudRecordView, WorkspaceResultView } from '../shared.ts'
import type { CloudActions, CloudStore } from './api.ts'
import { errorMessage, fill, type Translate } from './format.ts'
import type { CloudLocaleKey } from './locales.ts'
import { noSessions, type UseSessionsLike } from './sessions.ts'

export interface CloudDockProps {
  readonly sessionId: string
  readonly t: Translate
  readonly api: CloudActions
  readonly store: CloudStore
  readonly initialRecord?: CloudRecordView | undefined
  readonly onClose?: (() => void) | undefined
  readonly useSessions?: UseSessionsLike | undefined
}

interface DockNote {
  readonly text: string
  readonly hint?: string
  /** A saved copy whose path stays hidden behind the small "Show the box's copy" link. */
  readonly file?: string
  readonly canRetry?: boolean
  readonly uncertain?: boolean
  readonly error?: boolean
}

interface Completion {
  readonly text: string
  readonly file?: string
}

/** A small link that reveals the saved copy's path; the main message stays short. */
function SavedCopy({ file, t }: { readonly file: string; readonly t: Translate }): ReactNode {
  const [shown, setShown] = useState(false)
  return (
    <span className="dshCloudSavedCopy">
      <button
        type="button"
        className="dshCloudSavedCopyLink"
        aria-expanded={shown}
        onClick={() => {
          setShown((value) => !value)
        }}
      >
        {t(shown ? 'hideSavedCopy' : 'showSavedCopy')}
      </button>
      {shown && <code className="dshCloudSavedCopyPath">{fill(t('savedCopy'), { file })}</code>}
    </span>
  )
}

const workspaceNote = (
  workspace: WorkspaceResultView | undefined,
  t: Translate,
): string | undefined => {
  if (workspace === undefined) return undefined
  if (workspace.kind === 'none') return t('workspaceNone')
  if (workspace.kind === 'sent') {
    return fill(t('workspaceSent'), {
      project: workspace.project,
      commit: workspace.commit.slice(0, 12),
      branch: workspace.branch,
    })
  }
  return workspace.message
}

export function CloudDock({
  sessionId,
  t,
  api,
  store,
  initialRecord,
  onClose,
  useSessions,
}: CloudDockProps): ReactNode {
  const view = useSyncExternalStore(store.subscribe, store.getSnapshot)
  const record = view?.records[sessionId] ?? initialRecord
  const [draft, setDraft] = useState(initialRecord?.continueText ?? '')
  const touchedDraft = useRef(false)
  const [sendingMessage, setSendingMessage] = useState(false)
  const [bringingBack, setBringingBack] = useState(false)
  const [retrying, setRetrying] = useState(false)
  const [messageNote, setMessageNote] = useState<DockNote | null>(null)
  const [retryMessageId, setRetryMessageId] = useState<string | undefined>(undefined)
  const [dockNote, setDockNote] = useState<DockNote | null>(null)
  const [completion, setCompletion] = useState<Completion | null>(null)

  useEffect(() => {
    if (record?.continueText !== undefined && !touchedDraft.current) setDraft(record.continueText)
  }, [record?.continueText])

  const sessionsHook = useSessions ?? noSessions
  const storedTitle = sessionsHook((state) => state.byId[sessionId]?.title)
  const recordTitle = record?.title
  // The chat's own title, from the sessions list or the record read from its log; the session id only when neither has one.
  const chatName =
    typeof storedTitle === 'string' && storedTitle.trim() !== ''
      ? storedTitle.trim()
      : typeof recordTitle === 'string' && recordTitle.trim() !== ''
        ? recordTitle.trim()
        : (record?.thread ?? sessionId)

  if (completion !== null) {
    return (
      <div className="dshCloudDock">
        <div className="dshCloudDockNote">
          <p>{completion.text}</p>
          {completion.file !== undefined && <SavedCopy file={completion.file} t={t} />}
        </div>
        {onClose !== undefined && (
          <div className="dshCloudDockActions">
            <button type="button" className="dshCloudButton" onClick={onClose}>
              {t('close')}
            </button>
          </div>
        )}
      </div>
    )
  }
  if (record === undefined) return null

  const sendMessage = async (messageId?: string): Promise<void> => {
    if (draft.trim() === '') {
      setMessageNote({ text: t('emptyMessage'), error: true })
      return
    }
    setSendingMessage(true)
    try {
      const result = await api.message(sessionId, draft, messageId)
      if (result.ok) {
        setRetryMessageId(undefined)
        if (result.status === 'unanswered') {
          setMessageNote({
            text: fill(t('messageUnanswered'), {
              reason: result.reason === undefined ? '' : `: ${result.reason}`,
            }),
            error: true,
          })
        } else if (result.status === 'done') {
          setMessageNote({ text: t('messageDone') })
          setDraft('')
          touchedDraft.current = false
        } else {
          setMessageNote({ text: fill(t('messageQueued'), { status: result.status }) })
          setDraft('')
          touchedDraft.current = false
        }
      } else {
        const text =
          result.status !== undefined
            ? fill(t('messageRefused'), { status: result.status, message: result.message })
            : fill(t('messageNoAnswer'), { message: result.message })
        if (result.uncertain) setRetryMessageId(result.messageId)
        setMessageNote({
          text,
          ...(result.uncertain ? { hint: t('messageUncertainHint'), uncertain: true } : {}),
          error: true,
        })
      }
    } catch (error) {
      setMessageNote({
        text: fill(t('messageNoAnswer'), { message: errorMessage(error) }),
        error: true,
      })
    } finally {
      setSendingMessage(false)
    }
  }

  const bringBack = async (): Promise<void> => {
    setBringingBack(true)
    setDockNote(null)
    try {
      const result = await api.bringBack(sessionId)
      if (result.ok) {
        setCompletion({
          text: fill(t('tookBack'), {
            chat: chatName,
            turns: result.newTurns,
            turnWord: result.newTurns === 1 ? 'turn' : 'turns',
            appended: result.appended,
          }),
          file: result.file,
        })
        void store.refresh?.()
      } else if (result.reason === 'newer-copy') {
        setDockNote({ text: t('newerCopy'), error: true })
      } else if (result.reason === 'box-refused') {
        setDockNote({
          text: fill(t('messageRefused'), { status: result.status, message: result.message }),
          ...(result.code === 'turn_running' ? { hint: t('turnRunningHint') } : {}),
          error: true,
        })
      } else if (result.reason === 'not-merged') {
        setDockNote({
          text: result.message,
          file: result.file,
          canRetry: true,
          error: true,
        })
      } else {
        setDockNote({ text: result.message, error: true })
      }
    } catch (error) {
      setDockNote({
        text: fill(t('messageNoAnswer'), { message: errorMessage(error) }),
        error: true,
      })
    } finally {
      setBringingBack(false)
    }
  }

  const retryMerge = async (): Promise<void> => {
    setRetrying(true)
    try {
      const result = await api.retryMerge(sessionId)
      if (result.ok) {
        setDockNote(null)
        setCompletion({
          text: fill(t('tookBack'), {
            chat: chatName,
            turns: result.newTurns,
            turnWord: result.newTurns === 1 ? 'turn' : 'turns',
            appended: result.appended,
          }),
          ...(record.release === undefined ? {} : { file: record.release.file }),
        })
        void store.refresh?.()
      } else {
        setDockNote({
          text: result.message,
          ...(record.release === undefined ? {} : { file: record.release.file }),
          canRetry: true,
          error: true,
        })
      }
    } catch (error) {
      setDockNote({
        text: fill(t('messageNoAnswer'), { message: errorMessage(error) }),
        error: true,
      })
    } finally {
      setRetrying(false)
    }
  }

  const storedReleaseNote: DockNote | null =
    record.release === undefined
      ? null
      : {
          text: record.release.message,
          ...(record.status === 'released-unmerged'
            ? { file: record.release.file, canRetry: true }
            : {}),
          error: true,
        }
  const shownDockNote = dockNote ?? storedReleaseNote
  const note = workspaceNote(record.workspace, t)
  const lease = record.lease
  const watchLine =
    record.status === 'watch-refused'
      ? (record.watchError ?? t('watchStopped'))
      : record.status === 'following'
        ? t('followingRun')
        : t('watchStopped')

  return (
    <div className="dshCloudDock">
      <div className="dshCloudDockHead">
        <strong className="dshCloudDockTitle">
          {fill(t('runningInCloud'), { box: record.box.name })}
        </strong>
        <a className="dshCloudDockLink" href={record.box.url} target="_blank" rel="noreferrer">
          {t('openOnWebBoxes')}
        </a>
        {onClose !== undefined && (
          <button
            type="button"
            className="dshCloudDockClose"
            aria-label={t('close')}
            title={t('close')}
            onClick={onClose}
          >
            ×
          </button>
        )}
      </div>
      <p className="dshCloudDockStatus">{watchLine}</p>
      <section className="dshCloudDockEntries" aria-label={t('entryLabel')}>
        {record.entries.length === 0 ? (
          <p className="dshCloudDockEmpty">{t('waitingEvents')}</p>
        ) : (
          <ul className="dshCloudDockEntryList">
            {record.entries.map((entry, index) => (
              <li key={`${entry.id ?? 'entry'}-${String(index)}`} className="dshCloudDockEntry">
                <span className="dshCloudDockEntryName">
                  {entry.event}
                  {entry.id === undefined ? '' : ` #${entry.id}`}
                </span>
                <span className="dshCloudDockEntryText">{entry.summary}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
      {note !== undefined && <p className="dshCloudDockWorkspace">{note}</p>}
      {record.continueText !== undefined && record.continueSent !== true && (
        <p className="dshCloudDockContinue">{t('continueMidWork')}</p>
      )}
      {lease === 'box' && (
        <div className="dshCloudDockMessage">
          <label className="dshCloudDockLabel" htmlFor={`cloud-message-${sessionId}`}>
            {t('messageLabel')}
          </label>
          <div className="dshCloudDockMessageRow">
            <textarea
              id={`cloud-message-${sessionId}`}
              className="dshCloudDockInput"
              rows={2}
              placeholder={t('messageLabel')}
              value={draft}
              onChange={(event) => {
                touchedDraft.current = true
                setDraft(event.target.value)
              }}
              disabled={sendingMessage || bringingBack}
            />
            <button
              type="button"
              className="dshCloudButton"
              disabled={sendingMessage || bringingBack}
              onClick={() => {
                void sendMessage()
              }}
            >
              {t('sendMessage')}
            </button>
          </div>
          {messageNote !== null && (
            <div
              className={
                messageNote.error === true
                  ? 'dshCloudDockMessageNote dshCloudDockError'
                  : 'dshCloudDockMessageNote'
              }
              role={messageNote.error === true ? 'alert' : 'status'}
            >
              <p>{messageNote.text}</p>
              {messageNote.hint !== undefined && <p>{messageNote.hint}</p>}
              {messageNote.uncertain === true && (
                <button
                  type="button"
                  className="dshCloudButton"
                  disabled={sendingMessage}
                  onClick={() => {
                    void sendMessage(retryMessageId)
                  }}
                >
                  {t('sendAgain')}
                </button>
              )}
            </div>
          )}
        </div>
      )}
      {shownDockNote !== null && (
        <div
          className={
            shownDockNote.error === true ? 'dshCloudDockNote dshCloudDockError' : 'dshCloudDockNote'
          }
          role={shownDockNote.error === true ? 'alert' : 'status'}
        >
          <p>{shownDockNote.text}</p>
          {shownDockNote.hint !== undefined && <p>{shownDockNote.hint}</p>}
          {shownDockNote.file !== undefined && <SavedCopy file={shownDockNote.file} t={t} />}
          {shownDockNote.canRetry === true && (
            <button
              type="button"
              className="dshCloudButton"
              disabled={retrying || bringingBack}
              onClick={() => {
                void retryMerge()
              }}
            >
              {t('retryMerge')}
            </button>
          )}
        </div>
      )}
      <div className="dshCloudDockActions">
        {lease === 'box' && (
          <button
            type="button"
            className="dshCloudButton"
            disabled={bringingBack || retrying}
            onClick={() => {
              void bringBack()
            }}
          >
            {bringingBack ? t('bringingBack') : t('bringBack')}
          </button>
        )}
        {onClose !== undefined && (
          <button type="button" className="dshCloudButton" onClick={onClose}>
            {t('close')}
          </button>
        )}
      </div>
    </div>
  )
}

/** The localized dictionary key only needs to exist; this type keeps accidental missing keys visible. */
export type CloudDockLocaleKey = CloudLocaleKey
