/** Styles for the cloud buttons and dialog, installed for the plugin's lifetime. */

const STYLE_ID = 'acryl-cloud-sessions-styles'

const CSS = `
.dshCloudButton { appearance: none; padding: 3px 9px; border: 1px solid var(--dsw-alias-border-l1, rgb(127 127 127 / 30%)); border-radius: 7px; background: transparent; color: var(--dsw-alias-label-primary, inherit); cursor: pointer; font: 500 12px/1.3 ui-sans-serif, system-ui, sans-serif; white-space: nowrap; }
.dshCloudButton:hover { border-color: #4d6bfe; color: #4d6bfe; }
.dshCloudHeaderPill { display: inline-flex; align-items: center; padding: 2px 8px; border-radius: 999px; background: color-mix(in srgb, #38a0d8 18%, transparent); color: var(--dsw-alias-label-primary, inherit); font: 500 11px/1.4 ui-sans-serif, system-ui, sans-serif; }
.dshCloudRowAction { appearance: none; flex: none; max-width: 132px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; padding: 2px 6px; border: 0; border-radius: 5px; background: transparent; color: var(--dsw-alias-label-secondary, inherit); cursor: pointer; font: 500 10px/1.3 ui-sans-serif, system-ui, sans-serif; }
.dshCloudRowAction:hover, .dshCloudRowAction:focus-visible { background: var(--dsw-alias-fill-hover, rgb(255 255 255 / 12%)); color: var(--dsw-alias-label-primary, inherit); }
.dshCloudBackdrop { position: fixed; inset: 0; z-index: 1200; display: flex; align-items: center; justify-content: center; background: rgb(0 0 0 / 35%); }
.dshCloudDialog { width: min(520px, calc(100vw - 32px)); max-height: min(70vh, 640px); overflow: auto; display: flex; flex-direction: column; gap: 14px; padding: 22px 24px; border: 1px solid var(--dsw-alias-border-l1, rgb(127 127 127 / 30%)); border-radius: 12px; background: var(--dsw-alias-bg-base, #fff); color: var(--dsw-alias-label-primary, #111); box-shadow: 0 20px 56px rgb(0 0 0 / 30%); font: 13px/1.5 ui-sans-serif, system-ui, sans-serif; }
.dshCloudDialogTitle { margin: 0; font: 600 16px/1.3 ui-sans-serif, system-ui, sans-serif; }
.dshCloudDialogText { margin: 0; }
.dshCloudDialogList { margin: 4px 0 0; padding-left: 18px; }
.dshCloudDialogActions { display: flex; justify-content: flex-end; gap: 8px; }
`

/** @returns disposer, for one owning `ctx.effect`. */
export function installCloudStyles(): () => void {
  const style = document.createElement('style')
  style.id = STYLE_ID
  style.textContent = CSS
  document.head.appendChild(style)
  return () => { style.remove() }
}
