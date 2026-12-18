/** Styles for the cloud buttons and dialog, installed for the plugin's lifetime. */

const STYLE_ID = 'acryl-cloud-sessions-styles'

const CSS = `
.dshCloudButton { appearance: none; padding: 3px 9px; border: 1px solid var(--dsw-alias-border-l1, rgb(127 127 127 / 30%)); border-radius: 7px; background: transparent; color: var(--dsw-alias-label-primary, inherit); cursor: pointer; font: 500 12px/1.3 ui-sans-serif, system-ui, sans-serif; white-space: nowrap; }
.dshCloudButton:hover { border-color: #4d6bfe; color: #4d6bfe; }
.dshCloudHeaderPill { appearance: none; border: 0; cursor: pointer; display: inline-flex; align-items: center; padding: 2px 8px; border-radius: 999px; background: color-mix(in srgb, #38a0d8 18%, transparent); color: var(--dsw-alias-label-primary, inherit); font: 500 11px/1.4 ui-sans-serif, system-ui, sans-serif; }
.dshCloudRowAction { appearance: none; flex: none; display: inline-grid; place-items: center; width: 18px; height: 18px; padding: 0; border: 0; border-radius: 4px; background: transparent; color: var(--dsw-alias-label-secondary, inherit); cursor: pointer; }
.dshCloudRowAction:hover, .dshCloudRowAction:focus-visible { background: var(--dsw-alias-fill-hover, rgb(255 255 255 / 12%)); color: var(--dsw-alias-label-primary, inherit); }
.dshCloudRowActionInCloud { color: #38a0d8; }
.dshCloudBackdrop { position: fixed; inset: 0; z-index: 1200; display: flex; align-items: center; justify-content: center; background: rgb(0 0 0 / 35%); }
.dshCloudDialog { width: min(520px, calc(100vw - 32px)); max-height: min(70vh, 640px); overflow: auto; display: flex; flex-direction: column; gap: 14px; padding: 22px 24px; border: 1px solid var(--dsw-alias-border-l1, rgb(127 127 127 / 30%)); border-radius: 12px; background: var(--dsw-alias-bg-base, #fff); color: var(--dsw-alias-label-primary, #111); box-shadow: 0 20px 56px rgb(0 0 0 / 30%); font: 13px/1.5 ui-sans-serif, system-ui, sans-serif; }
.dshCloudDialogWide { width: min(620px, calc(100vw - 32px)); }
.dshCloudDialogTitle { margin: 0; font: 600 16px/1.3 ui-sans-serif, system-ui, sans-serif; }
.dshCloudDialogText { margin: 0; }
.dshCloudDialogList { margin: 4px 0 0; padding-left: 18px; }
.dshCloudDialogActions { display: flex; justify-content: flex-end; gap: 8px; }
.dshCloudDialogNotice { display: flex; flex-direction: column; gap: 4px; padding: 8px 10px; border-radius: 8px; background: color-mix(in srgb, #f59e0b 12%, transparent); color: var(--dsw-alias-label-primary, inherit); }
.dshCloudDialogNotice p { margin: 0; }
.dshCloudDialogNoticeText { color: var(--dsw-alias-label-secondary, inherit); font-size: 12px; }
.dshCloudButtonPrimary { border-color: #4d6bfe; background: #4d6bfe; color: #fff; }
.dshCloudButtonPrimary:hover { border-color: #6a83ff; background: #6a83ff; color: #fff; }
.dshCloudButton:disabled { opacity: 0.5; cursor: default; }
.dshCloudField { display: flex; flex-direction: column; gap: 4px; font-size: 12px; color: var(--dsw-alias-label-secondary, inherit); }
.dshCloudField input, .dshCloudField select { padding: 6px 8px; border: 1px solid var(--dsw-alias-border-l1, rgb(127 127 127 / 30%)); border-radius: 6px; background: var(--dsw-alias-bg-base, #fff); color: var(--dsw-alias-label-primary, inherit); font: inherit; }
.dshCloudBoxList { display: flex; flex-direction: column; gap: 6px; margin: 0; padding: 0; border: 0; min-width: 0; }
.dshCloudBoxList legend { padding: 0; margin-bottom: 4px; }
.dshCloudBoxRow { display: flex; align-items: flex-start; gap: 8px; padding: 8px 10px; border: 1px solid var(--dsw-alias-border-l1, rgb(127 127 127 / 30%)); border-radius: 8px; cursor: pointer; }
.dshCloudBoxRow:hover { border-color: #4d6bfe; }
.dshCloudBoxText { display: flex; flex-wrap: wrap; align-items: baseline; gap: 6px 8px; min-width: 0; }
.dshCloudBoxName { font-weight: 600; }
.dshCloudBoxTitle, .dshCloudBoxState { color: var(--dsw-alias-label-secondary, inherit); font-size: 12px; }
.dshCloudBoxState { padding: 0 6px; border-radius: 999px; background: color-mix(in srgb, #38a0d8 14%, transparent); }
.dshCloudNewBox { display: flex; flex-direction: column; gap: 6px; }
.dshCloudNewBoxFields { display: flex; flex-direction: column; gap: 8px; padding: 4px 0 4px 24px; }
.dshCloudDock { display: flex; flex-direction: column; gap: 10px; }
.dshCloudDockHead { display: flex; align-items: center; gap: 10px; }
.dshCloudDockTitle { flex: 1; min-width: 0; font: 600 14px/1.3 ui-sans-serif, system-ui, sans-serif; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.dshCloudDockLink { color: #4d6bfe; text-decoration: none; font-size: 12px; white-space: nowrap; }
.dshCloudDockLink:hover { text-decoration: underline; }
.dshCloudDockClose { appearance: none; flex: none; width: 22px; height: 22px; border: 0; border-radius: 5px; background: transparent; color: var(--dsw-alias-label-secondary, inherit); cursor: pointer; font-size: 15px; line-height: 1; }
.dshCloudDockClose:hover { background: var(--dsw-alias-fill-hover, rgb(255 255 255 / 12%)); color: var(--dsw-alias-label-primary, inherit); }
.dshCloudDockStatus { margin: 0; color: var(--dsw-alias-label-secondary, inherit); font-size: 12px; }
.dshCloudDockEntries { max-height: 180px; overflow: auto; padding: 8px 10px; border: 1px solid var(--dsw-alias-border-l1, rgb(127 127 127 / 30%)); border-radius: 8px; background: color-mix(in srgb, var(--dsw-alias-bg-base, #fff) 85%, black); }
.dshCloudDockEmpty { margin: 0; color: var(--dsw-alias-label-secondary, inherit); font-size: 12px; }
.dshCloudDockEntryList { display: flex; flex-direction: column; gap: 4px; margin: 0; padding: 0; list-style: none; }
.dshCloudDockEntry { display: flex; gap: 6px; min-width: 0; font-size: 12px; line-height: 1.4; }
.dshCloudDockEntryName { flex: none; color: #4d6bfe; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; }
.dshCloudDockEntryText { min-width: 0; overflow-wrap: anywhere; }
.dshCloudDockWorkspace, .dshCloudDockContinue { margin: 0; color: var(--dsw-alias-label-secondary, inherit); font-size: 12px; }
.dshCloudDockMessage { display: flex; flex-direction: column; gap: 4px; }
.dshCloudDockLabel { color: var(--dsw-alias-label-secondary, inherit); font-size: 12px; }
.dshCloudDockMessageRow { display: flex; align-items: flex-start; gap: 8px; }
.dshCloudDockInput { flex: 1; min-width: 0; min-height: 44px; padding: 6px 8px; border: 1px solid var(--dsw-alias-border-l1, rgb(127 127 127 / 30%)); border-radius: 7px; background: var(--dsw-alias-bg-base, #fff); color: var(--dsw-alias-label-primary, inherit); font: 12px/1.4 ui-sans-serif, system-ui, sans-serif; resize: vertical; }
.dshCloudDockMessageNote, .dshCloudDockNote { display: flex; flex-direction: column; align-items: flex-start; gap: 4px; margin: 0; font-size: 12px; }
.dshCloudDockMessageNote p, .dshCloudDockNote p { margin: 0; }
.dshCloudDockError { color: #f87171; }
.dshCloudSavedCopy { display: flex; flex-direction: column; align-items: flex-start; gap: 4px; font-size: 12px; }
.dshCloudSavedCopyLink { appearance: none; padding: 0; border: 0; background: transparent; color: #4d6bfe; font: inherit; cursor: pointer; }
.dshCloudSavedCopyLink:hover, .dshCloudSavedCopyLink:focus-visible { text-decoration: underline; }
.dshCloudSavedCopyPath { font: 11px/1.4 ui-monospace, SFMono-Regular, Menlo, monospace; color: var(--dsw-alias-label-secondary, inherit); overflow-wrap: anywhere; }
.dshCloudDockActions { display: flex; justify-content: flex-end; gap: 8px; }
`

/** @returns disposer, for one owning `ctx.effect`. */
export function installCloudStyles(): () => void {
  const style = document.createElement('style')
  style.id = STYLE_ID
  style.textContent = CSS
  document.head.appendChild(style)
  return () => {
    style.remove()
  }
}
