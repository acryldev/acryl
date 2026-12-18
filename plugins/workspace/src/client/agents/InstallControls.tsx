/** What one Settings > Agents row offers for installing: Install, or the version with Update and Remove, or the outside link with its reason. */

import { useState } from 'react'
import type { AgentSettingsEntry } from '../../agents/contract.ts'
import { formatSize, type InstallState } from './agents-section-model.ts'
import { ExternalLinkIcon } from './controls.tsx'

export interface InstallControlsProps {
  readonly entry: AgentSettingsEntry
  readonly state: InstallState
  /** Install or update. @throws an Error whose message is the Host's plain reason. */
  onInstall(id: string): Promise<void>
  /** @throws an Error whose message is the Host's plain reason. */
  onUninstall(id: string): Promise<void>
}

type Working = 'install' | 'update' | 'remove'

const WORKING_TEXT: Readonly<Record<Working, string>> = { install: 'Installing...', update: 'Updating...', remove: 'Removing...' }

export function InstallControls({ entry, state, onInstall, onUninstall }: InstallControlsProps) {
  const [working, setWorking] = useState<Working | null>(null)
  const [error, setError] = useState<string | null>(null)
  const run = (kind: Working, work: Promise<void>): void => {
    setWorking(kind)
    setError(null)
    work.catch((cause: unknown) => { setError(cause instanceof Error ? cause.message : 'the change failed') }).finally(() => { setWorking(null) })
  }
  const link = entry.homepageUrl === null
    ? <span className="dshAgentsIconLink" aria-hidden="true" />
    : <a className="dshAgentsIconLink" href={entry.homepageUrl} target="_blank" rel="noopener noreferrer" aria-label={`Install ${entry.label}`} title="Open the install page"><ExternalLinkIcon /></a>

  return (
    <>
      {state.kind === 'installed' && (
        <>
          {state.version !== null && (
            <span className="dshAgentsVersion" data-outdated={state.outdated || undefined} title={state.latest === null ? 'The newest release could not be checked' : `Newest release: ${state.latest}`}>
              {state.version}{state.latest !== null && (state.outdated ? ` · ${state.latest} is out` : ' · up to date')}
            </span>
          )}
          {state.canUpdate && (
            <button type="button" className="dshAgentsButton" data-primary={state.outdated || undefined} disabled={working !== null} aria-label={`Update ${entry.label}`} onClick={() => { run('update', onInstall(entry.id)) }}>
              {working === 'update' ? WORKING_TEXT.update : 'Update'}
            </button>
          )}
          {state.canRemove && (
            <button type="button" className="dshAgentsButton" data-danger disabled={working !== null} aria-label={`Remove ${entry.label}`} onClick={() => { run('remove', onUninstall(entry.id)) }}>
              {working === 'remove' ? WORKING_TEXT.remove : 'Remove'}
            </button>
          )}
        </>
      )}
      {state.kind === 'install' && (
        <>
          {state.sizeBytes !== null && <span className="dshAgentsHint" title="Unpacked size on this machine">{formatSize(state.sizeBytes)}</span>}
          <button type="button" className="dshAgentsButton" data-primary disabled={working !== null} aria-label={`Install ${entry.label}`} onClick={() => { run('install', onInstall(entry.id)) }}>
            {working === 'install' ? WORKING_TEXT.install : 'Install'}
          </button>
        </>
      )}
      {state.kind === 'link' && (
        <>
          {state.reason !== null && <span className="dshAgentsHint">{state.reason}</span>}
          {link}
        </>
      )}
      {error !== null && <div className="dshAgentsError dshAgentsInstallError" role="alert">{error}</div>}
    </>
  )
}
