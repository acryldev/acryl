/**
 * The top bar's gear. DSH's Settings (`dsh-client-ui-settings-general`) is a modal that renders inside its own `sidebar.settings` slot, opened by
 * whatever fills that slot's `settings.launcher`; the frame renders the slot in its top bar and fills the launcher with this gear, so the gear opens
 * DSH's real Settings and nothing else. The Desktop's Settings... menu item reaches the same launcher through a window event.
 *
 * The settings rows are lazy (group A): before the shell mounts, the frame draws a fallback gear in the same place. A click or the window event
 * asks the host to enable those rows through the Cordis Loader, waits for this bridge to receive `openSettings`, and opens the dialog.
 */

import type { PropsRuntime } from '@acryldev/ui/frame'
import { useEffect, useRef } from 'react'
import { ensureSettingsRows } from './lazy-rows.ts'

/** The window event the Desktop's Settings... menu item sends (`plugins/desktop-shell/frame.ts`, `openFrameSettings`); keep the string in step. */
export const OPEN_SETTINGS_EVENT = 'acryl:open-settings'

export const GearIcon = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <circle cx="12" cy="12" r="3" />
    <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z" />
  </svg>
)

/** The frame-owned state of the Settings shell: whether its launcher slot has mounted and whether the dialog is open. */
export interface SettingsLauncherState {
  readonly mounted: boolean
  readonly settingsOpen: boolean
}

/** Bridges the frame's top-bar gear and the DSH `settings.launcher` component, and owns the first-use load of group A. */
export class SettingsLauncherBridge {
  private snapshot: SettingsLauncherState = { mounted: false, settingsOpen: false }
  private readonly listeners = new Set<() => void>()
  private openSettings: (() => void) | undefined
  private pendingOpen = false
  private loading: Promise<void> | undefined

  getSnapshot = (): SettingsLauncherState => this.snapshot

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener)
    return () => { this.listeners.delete(listener) }
  }

  private update(next: SettingsLauncherState): void {
    if (next.mounted === this.snapshot.mounted && next.settingsOpen === this.snapshot.settingsOpen) return
    this.snapshot = next
    for (const listener of this.listeners) listener()
  }

  /** Bind the launcher props once the DSH settings shell mounts; opens the dialog if a first-use click is waiting. */
  attach(openSettings: () => void): () => void {
    this.openSettings = openSettings
    this.update({ mounted: true, settingsOpen: this.snapshot.settingsOpen })
    if (this.pendingOpen) {
      this.pendingOpen = false
      openSettings()
    }
    return () => {
      if (this.openSettings !== openSettings) return
      this.openSettings = undefined
      this.update({ mounted: false, settingsOpen: false })
    }
  }

  /** Mirror the DSH shell's `settingsOpen` prop. */
  setOpen(settingsOpen: boolean): void {
    this.update({ mounted: this.snapshot.mounted, settingsOpen })
  }

  /** Open Settings now, or first use the Loader to enable group A and open it as soon as the shell binds. */
  requestOpen(): void {
    if (this.openSettings !== undefined) {
      this.openSettings()
      return
    }
    this.pendingOpen = true
    this.loading ??= ensureSettingsRows()
      .catch((error: unknown) => {
        this.pendingOpen = false
        console.error('@acryldev/blends-frame: Settings rows could not be loaded', error)
      })
      .finally(() => { this.loading = undefined })
  }
}

export interface SettingsLauncherProps extends PropsRuntime<'settings.launcher'> {
  /** Called once Settings is open, so the launcher's owner can load Settings-only sections (Settings > Agents). */
  readonly onOpen?: () => void
  readonly bridge: SettingsLauncherBridge
}

export function SettingsLauncher({ settingsOpen, openSettings, settingsShortcut, onOpen, bridge }: SettingsLauncherProps) {
  const openRef = useRef(openSettings)
  openRef.current = openSettings
  useEffect(() => bridge.attach(() => { openRef.current() }), [bridge])
  useEffect(() => { bridge.setOpen(settingsOpen) }, [bridge, settingsOpen])
  useEffect(() => {
    if (settingsOpen === true) onOpen?.()
  }, [settingsOpen, onOpen])
  return (
    <button
      type="button"
      className="acrylBlendsIconButton"
      aria-label="Settings"
      title="Settings"
      aria-haspopup="dialog"
      aria-expanded={settingsOpen}
      aria-keyshortcuts={settingsShortcut?.aria}
      onClick={() => { openSettings() }}
    >
      <GearIcon />
    </button>
  )
}

/** The slot component the frame registers: {@link SettingsLauncher} plus notifying `onOpen` when Settings opens. */
export function createSettingsLauncher(onOpen: () => void, bridge: SettingsLauncherBridge) {
  return function BlendsSettingsLauncher(props: PropsRuntime<'settings.launcher'>) {
    return <SettingsLauncher {...props} onOpen={onOpen} bridge={bridge} />
  }
}
