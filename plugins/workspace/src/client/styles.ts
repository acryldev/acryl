import xtermCss from 'virtual:xterm-css'

const WORKSPACE_STYLES = `
.dshWorkspace { position: relative; display: flex; flex-direction: column; flex: 1; min-height: 0; min-width: 0; height: 100%; background: var(--dsw-alias-bg-base); }
.dshWorkspaceTabstrip { display: flex; align-items: stretch; min-height: 36px; border-bottom: 1px solid var(--dsw-alias-border-l1); background: color-mix(in srgb, var(--dsw-alias-bg-base) 92%, black); -webkit-app-region: no-drag; }
.dshWorkspaceTabs { display: flex; flex: 1; min-width: 0; overflow-x: auto; overscroll-behavior-x: contain; scrollbar-width: none; scroll-behavior: smooth; }
.dshWorkspaceTabs::-webkit-scrollbar { display: none; }
/* Edge fades tell the user more tabs are hidden on that side; they follow the scroll position. */
.dshWorkspaceTabs[data-more-start] { -webkit-mask-image: linear-gradient(to right, transparent, #000 28px); mask-image: linear-gradient(to right, transparent, #000 28px); }
.dshWorkspaceTabs[data-more-end] { -webkit-mask-image: linear-gradient(to left, transparent, #000 28px); mask-image: linear-gradient(to left, transparent, #000 28px); }
.dshWorkspaceTabs[data-more-start][data-more-end] { -webkit-mask-image: linear-gradient(to right, transparent, #000 28px, #000 calc(100% - 28px), transparent); mask-image: linear-gradient(to right, transparent, #000 28px, #000 calc(100% - 28px), transparent); }
.dshWorkspaceTab { position: relative; display: flex; flex: none; align-items: stretch; max-width: 200px; min-width: 110px; border-bottom: 2px solid transparent; background: transparent; }
.dshWorkspaceTab:hover { background: var(--dsw-alias-fill-hover, rgb(127 127 127 / 10%)); }
.dshWorkspaceTab[data-active] { background: var(--dsw-alias-bg-base); border-bottom-color: #4d6bfe; }
.dshWorkspaceTabButton { appearance: none; display: flex; align-items: center; gap: 7px; flex: 1; min-width: 0; margin: 0; padding: 0 2px 0 12px; border: 0; background: transparent; color: var(--dsw-alias-label-secondary); cursor: pointer; font: 12.5px/1.2 ui-sans-serif, system-ui, sans-serif; }
.dshWorkspaceTab[data-active] .dshWorkspaceTabButton { color: var(--dsw-alias-label-primary); font-weight: 500; }
.dshWorkspaceTabGlyph { flex: none; display: inline-flex; align-items: center; opacity: 0.8; }
.dshWorkspaceTabLabel { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.dshWorkspaceTabRename { width: 100%; min-width: 0; padding: 2px 6px; border: 1px solid #4d6bfe; border-radius: 4px; background: var(--dsw-alias-bg-base); color: var(--dsw-alias-label-primary); font: 12.5px/1.3 ui-sans-serif, system-ui, sans-serif; outline: none; }
.dshWorkspaceTabClose { appearance: none; width: 20px; height: 20px; align-self: center; margin: 0 6px 0 2px; border: 0; border-radius: 4px; background: transparent; color: var(--dsw-alias-label-secondary); cursor: pointer; font-size: 14px; line-height: 1; opacity: 0; }
.dshWorkspaceTab:hover .dshWorkspaceTabClose, .dshWorkspaceTab[data-active] .dshWorkspaceTabClose, .dshWorkspaceTabClose:focus-visible { opacity: 1; }
.dshWorkspaceTabClose:hover { background: var(--dsw-alias-fill-hover, rgb(255 255 255 / 12%)); color: var(--dsw-alias-label-primary); }
.dshWorkspaceTabActivity { flex: none; width: 7px; height: 7px; border-radius: 50%; }
.dshWorkspaceTabActivity[data-state="live"] { background: #34d399; animation: dshWorkspacePulse 1.4s ease-in-out infinite; }
.dshWorkspaceTabActivity[data-state="waiting"] { background: #f5b942; animation: dshWorkspacePulse 1s ease-in-out infinite; }
.dshWorkspaceTabActivity[data-state="idle"] { background: #4d6bfe; }
.dshWorkspaceTabActivity[data-state="ended"] { background: var(--dsw-alias-label-secondary); opacity: 0.6; }
@media (prefers-reduced-motion: reduce) { .dshWorkspaceTabActivity[data-state="live"], .dshWorkspaceTabActivity[data-state="waiting"], .dshWorkspaceDot[data-dot="attention"] { animation: none; } }
.dshWorkspaceTabMenu { width: 220px; }
.dshWorkspaceTabMenu .dshWorkspaceMenuItem:disabled { opacity: 0.4; cursor: default; }
.dshWorkspaceWorktreeAgents .dshWorkspaceAgentMark { width: 14px; height: 14px; }
.dshWorkspaceMenuItem[data-muted] { color: var(--dsw-alias-label-secondary); }
.dshWorkspaceMenuGrow { flex: 1; }
.dshWorkspaceMenuCheck { width: 14px; text-align: right; color: #4d6bfe; }
.dshWorkspaceMenuRow { display: flex; align-items: center; }
.dshWorkspaceMenuRemove { appearance: none; flex: none; width: 24px; height: 24px; border: 0; border-radius: 6px; background: transparent; color: var(--dsw-alias-label-secondary); cursor: pointer; }
.dshWorkspaceMenuRemove:hover { background: var(--dsw-alias-fill-hover, rgb(255 255 255 / 12%)); color: #f87171; }
.dshWorkspaceMenuError { margin: 4px 10px; color: #f87171; font: 12px/1.4 ui-sans-serif, system-ui, sans-serif; }
.dshWorkspaceAgentForm { display: flex; flex-direction: column; gap: 8px; width: 300px; font: 12px/1.4 ui-sans-serif, system-ui, sans-serif; color: var(--dsw-alias-label-primary); }
.dshWorkspaceAgentForm label { display: flex; flex-direction: column; gap: 3px; padding: 0 4px; color: var(--dsw-alias-label-secondary); }
.dshWorkspaceAgentForm input, .dshWorkspaceAgentForm textarea { padding: 5px 8px; border: 1px solid var(--dsw-alias-border-l1); border-radius: 6px; background: transparent; color: var(--dsw-alias-label-primary); font: 12px/1.4 ui-monospace, SFMono-Regular, Menlo, monospace; }
.dshWorkspaceAgentBadgeRow { display: flex; align-items: flex-end; gap: 10px; }
.dshWorkspaceAgentLetter { width: 44px; text-align: center; }
.dshWorkspaceAgentColors { display: flex; flex-wrap: wrap; gap: 5px; padding-bottom: 4px; }
.dshWorkspaceAgentColor { width: 16px; height: 16px; padding: 0; border: 2px solid transparent; border-radius: 50%; cursor: pointer; }
.dshWorkspaceAgentColor[aria-checked="true"] { border-color: var(--dsw-alias-label-primary); }
.dshWorkspaceAgentPreview { padding: 4px 6px; border-radius: 6px; background: var(--dsw-alias-fill-hover, rgb(127 127 127 / 10%)); overflow-wrap: anywhere; }
.dshWorkspaceAgentPreview [data-muted] { color: var(--dsw-alias-label-secondary); }
.dshWorkspaceAgentFormActions { display: flex; justify-content: flex-end; gap: 6px; }
.dshWorkspaceAgentFormActions button { padding: 5px 12px; border: 1px solid var(--dsw-alias-border-l1); border-radius: 6px; background: transparent; color: var(--dsw-alias-label-primary); cursor: pointer; font: inherit; }
.dshWorkspaceAgentFormActions button[type="submit"] { background: #4d6bfe; border-color: #4d6bfe; color: #fff; }
.dshWorkspaceAgentFormActions button:disabled { opacity: 0.45; cursor: not-allowed; }
.dshPaletteOverlay { position: fixed; inset: 0; z-index: 60; display: flex; justify-content: center; align-items: flex-start; padding-top: 12vh; background: rgb(0 0 0 / 40%); }
.dshPalette { display: flex; flex-direction: column; width: min(680px, calc(100vw - 32px)); max-height: 70vh; border: 1px solid var(--dsw-alias-border-l1); border-radius: 12px; background: var(--dsw-alias-bg-base); color: var(--dsw-alias-label-primary); box-shadow: 0 18px 60px rgb(0 0 0 / 45%); overflow: hidden; font: 13px/1.4 ui-sans-serif, system-ui, sans-serif; }
.dshPaletteScopes { display: flex; gap: 2px; padding: 6px 8px 0; border-bottom: 1px solid var(--dsw-alias-border-l1); }
.dshPaletteScope { appearance: none; padding: 6px 12px; border: 0; border-bottom: 2px solid transparent; background: transparent; color: var(--dsw-alias-label-secondary); cursor: pointer; font: inherit; }
.dshPaletteScope[aria-selected="true"] { border-bottom-color: #4d6bfe; color: var(--dsw-alias-label-primary); }
.dshPaletteInput { box-sizing: border-box; width: 100%; padding: 14px 16px; border: 0; border-bottom: 1px solid var(--dsw-alias-border-l1); background: transparent; color: inherit; font: inherit; font-size: 15px; outline: none; }
.dshPaletteList { flex: 1; min-height: 60px; overflow-y: auto; padding: 4px 6px 8px; scrollbar-width: thin; scrollbar-color: var(--dsw-alias-border-l1) transparent; }
.dshPaletteGroup { padding: 10px 10px 4px; color: var(--dsw-alias-label-secondary); font-size: 11.5px; }
.dshPaletteItem { display: flex; align-items: baseline; gap: 10px; padding: 8px 10px; border-radius: 8px; cursor: pointer; }
.dshPaletteItem[data-selected] { background: var(--dsw-alias-fill-hover, rgb(127 127 127 / 16%)); }
.dshPaletteTitle { flex: none; max-width: 60%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.dshPaletteSubtitle { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--dsw-alias-label-secondary); font-size: 12px; }
.dshPaletteMark { background: transparent; color: #7c93ff; font-weight: 600; }
.dshPaletteKey { margin-left: auto; padding: 1px 6px; border: 1px solid var(--dsw-alias-border-l1); border-radius: 5px; color: var(--dsw-alias-label-secondary); font: 11px/1.5 ui-monospace, SFMono-Regular, Menlo, monospace; }
.dshPaletteEmpty { padding: 14px 12px; color: var(--dsw-alias-label-secondary); }
.dshPaletteFooter { display: flex; gap: 16px; padding: 8px 14px; border-top: 1px solid var(--dsw-alias-border-l1); color: var(--dsw-alias-label-secondary); font-size: 12px; }
.dshPaletteFooter .dshPaletteKey { margin-left: 0; margin-right: 4px; }
.dshDockCenter { display: flex; flex-direction: column; flex: 1; min-width: 0; min-height: 0; }
.dshDockCenterMain { display: flex; flex-direction: column; flex: 1 1 0; min-width: 0; min-height: 0; }
.dshDockBottom { display: flex; flex: none; min-height: 0; overflow: hidden; background: var(--dsw-alias-bg-base); }
.dshDockRight { display: flex; flex-direction: column; width: 100%; height: 100%; min-width: 0; min-height: 0; container: acryl-dock-right / inline-size; }
/* The right pane collapsed to nothing: the terminals in it must not take focus, or the browser scrolls the whole frame sideways to show the focused terminal. */
@container acryl-dock-right (max-width: 1px) { .dshDockRightBottom, .dshDockSwitcher { visibility: hidden; } }
.dshDockRightTop { display: flex; flex-direction: column; flex: 1 1 0; min-height: 0; position: relative; }
.dshDockRightTop[hidden] { display: none; }
.dshDockRightTop > * { flex: 1 1 auto; min-height: 0; }
.dshDockRightBottom { display: flex; min-height: 0; overflow: hidden; background: var(--dsw-alias-bg-base); }
.dshDockDivider { position: relative; flex: none; height: 5px; border-top: 1px solid var(--dsw-alias-border-l1); cursor: row-resize; touch-action: none; outline: none; }
.dshDockDivider::after { content: ""; position: absolute; left: 0; right: 0; top: -3px; bottom: -2px; }
.dshDockDivider:hover, .dshDockDivider:focus-visible { border-top-color: #4d6bfe; }
.dshDockSwitcher { display: flex; flex: none; justify-content: center; gap: 6px; padding: 6px; border-top: 1px solid var(--dsw-alias-border-l1); background: var(--dsw-alias-bg-base); }
.dshDockSwitcher button { appearance: none; display: inline-grid; place-items: center; width: 34px; height: 26px; border: 1px solid transparent; border-radius: 8px; background: transparent; color: var(--dsw-alias-label-secondary); cursor: pointer; }
.dshDockSwitcher button:hover { color: var(--dsw-alias-label-primary); background: var(--dsw-alias-fill-hover, rgb(255 255 255 / 8%)); }
.dshDockSwitcher button[aria-selected="true"] { color: var(--dsw-alias-label-primary); border-color: var(--dsw-alias-border-l1); }
.dshDockPanel { display: flex; flex-direction: column; flex: 1; width: 100%; min-width: 0; min-height: 0; }
.dshDockTabs { display: flex; flex: none; align-items: center; gap: 4px; padding: 6px 10px; overflow-x: auto; scrollbar-width: none; font: 12.5px/1.2 ui-sans-serif, system-ui, sans-serif; }
.dshDockTabs::-webkit-scrollbar { display: none; }
.dshDockTab { display: flex; flex: none; align-items: center; border: 1px solid transparent; border-radius: 999px; color: var(--dsw-alias-label-secondary); }
.dshDockTab:hover { color: var(--dsw-alias-label-primary); }
.dshDockTab[data-active] { border-color: var(--dsw-alias-border-l1); color: var(--dsw-alias-label-primary); }
.dshDockTabButton { appearance: none; padding: 5px 4px 5px 12px; border: 0; background: transparent; color: inherit; cursor: pointer; font: inherit; white-space: nowrap; }
.dshDockTabClose { appearance: none; width: 20px; height: 20px; margin-right: 6px; border: 0; border-radius: 50%; background: transparent; color: inherit; cursor: pointer; opacity: 0; font: inherit; }
.dshDockTab:hover .dshDockTabClose, .dshDockTab[data-active] .dshDockTabClose, .dshDockTabClose:focus-visible { opacity: 0.8; }
.dshDockTabClose:hover { background: var(--dsw-alias-fill-hover, rgb(255 255 255 / 12%)); }
.dshDockTabRename { width: 110px; margin: 2px 6px; padding: 3px 8px; border: 1px solid #4d6bfe; border-radius: 999px; background: var(--dsw-alias-bg-base); color: var(--dsw-alias-label-primary); font: inherit; outline: none; }
.dshDockAdd { appearance: none; flex: none; display: inline-grid; place-items: center; width: 26px; height: 26px; border: 0; border-radius: 8px; background: transparent; color: var(--dsw-alias-label-secondary); cursor: pointer; font-size: 16px; }
.dshDockAdd:hover { color: var(--dsw-alias-label-primary); background: var(--dsw-alias-fill-hover, rgb(255 255 255 / 8%)); }
.dshDockGrow { flex: 1; }
.dshDockBody { display: flex; flex: 1; flex-direction: column; min-width: 0; min-height: 0; }
.dshDockEmpty { padding: 16px; color: var(--dsw-alias-label-secondary); font: 13px/1.5 ui-sans-serif, system-ui, sans-serif; }
.dshDockEmpty button { margin-left: 6px; padding: 3px 10px; border: 1px solid var(--dsw-alias-border-l1); border-radius: 6px; background: transparent; color: var(--dsw-alias-label-primary); cursor: pointer; font: inherit; }
.dshDockButtons { display: flex; align-items: center; flex: none; }
.dshWorkspaceMenuTag { margin-left: 6px; padding: 0 6px; border-radius: 4px; background: color-mix(in srgb, #4d6bfe 20%, transparent); color: var(--dsw-alias-label-secondary); font-size: 10.5px; }
.dshWorkspaceMenuHint { padding: 6px 10px 8px; color: var(--dsw-alias-label-secondary); font: 11.5px/1.4 ui-sans-serif, system-ui, sans-serif; }
/* One opener only: the canvas tab strip carries the always-present right-panel toggle, so upstream's own
   header opener (a documented data hook of the right sidebar) is hidden inside the canvas. */
.dshWorkspace [data-sidebar-right-expand] { display: none; }
.dshWorkspaceRightToggle { appearance: none; align-self: center; flex: none; width: 28px; height: 28px; margin: 0 8px 0 2px; border: 0; border-radius: 6px; background: transparent; color: var(--dsw-alias-label-secondary); cursor: pointer; display: grid; place-items: center; }
.dshWorkspaceRightToggle:hover { background: var(--dsw-alias-fill-hover, rgb(255 255 255 / 8%)); color: var(--dsw-alias-label-primary); }
.dshWorkspaceToasts { position: absolute; right: 14px; bottom: 34px; z-index: 30; display: flex; flex-direction: column; gap: 8px; width: min(340px, calc(100% - 28px)); }
.dshWorkspaceToast { display: flex; align-items: center; gap: 8px; padding: 9px 10px 9px 12px; border: 1px solid var(--dsw-alias-border-l1); border-radius: 10px; background: var(--dsw-alias-bg-base); color: var(--dsw-alias-label-primary); box-shadow: 0 8px 24px rgb(0 0 0 / 28%); font: 12.5px/1.35 ui-sans-serif, system-ui, sans-serif; }
.dshWorkspaceToastText { flex: 1; min-width: 0; overflow-wrap: anywhere; }
.dshWorkspaceToastOpen { appearance: none; padding: 3px 10px; border: 1px solid var(--dsw-alias-border-l1); border-radius: 999px; background: transparent; color: inherit; cursor: pointer; font: inherit; }
.dshWorkspaceToastOpen:hover { border-color: #4d6bfe; color: #4d6bfe; }
.dshWorkspaceToastClose { appearance: none; border: 0; background: transparent; color: var(--dsw-alias-label-secondary); cursor: pointer; font-size: 15px; line-height: 1; }
.dshWorkspaceStatusLine { display: flex; align-items: center; gap: 14px; flex: none; min-height: 24px; padding: 0 12px; border-top: 1px solid var(--dsw-alias-border-l2); color: var(--dsw-alias-label-secondary); font: 11.5px/1 ui-sans-serif, system-ui, sans-serif; overflow: hidden; white-space: nowrap; }
.dshWorkspaceStatusAction { appearance: none; margin-left: auto; padding: 2px 8px; border: 1px solid var(--dsw-alias-border-l1); border-radius: 999px; background: transparent; color: inherit; cursor: pointer; font: inherit; }
.dshWorkspaceStatusAction:hover { border-color: #4d6bfe; color: #4d6bfe; }
.dshWorkspaceStatusSegment[data-segment="branch"] { color: #a5b4fc; font-weight: 600; }
.dshWorkspaceStatusSegment[data-segment="running"] { color: #34d399; }
.dshWorkspaceRunning { appearance: none; flex: none; display: flex; align-items: center; gap: 6px; align-self: center; margin: 0 4px; padding: 2px 10px; border: 1px solid var(--dsw-alias-border-l1); border-radius: 999px; background: transparent; color: var(--dsw-alias-label-secondary); cursor: pointer; font: 12px/1.6 ui-sans-serif, system-ui, sans-serif; }
.dshWorkspaceRunning:hover { border-color: #4d6bfe; color: var(--dsw-alias-label-primary); }
.dshWorkspaceRunningDot { width: 7px; height: 7px; border-radius: 50%; background: #34d399; animation: dshWorkspacePulse 1.4s ease-in-out infinite; }
@keyframes dshWorkspacePulse { 0%, 100% { opacity: 1; } 50% { opacity: 0.35; } }
@media (prefers-reduced-motion: reduce) { .dshWorkspaceRunningDot { animation: none; } }
.dshWorkspacePlusWrap { position: relative; flex: none; display: flex; align-items: center; padding: 0 6px; }
.dshWorkspacePlus { appearance: none; width: 28px; height: 28px; border: 0; border-radius: 6px; background: transparent; color: var(--dsw-alias-label-primary); cursor: pointer; font: 600 18px/1 ui-sans-serif, system-ui, sans-serif; }
.dshWorkspaceChevron { appearance: none; width: 18px; height: 28px; margin-left: -4px; border: 0; border-radius: 6px; background: transparent; color: var(--dsw-alias-label-secondary); cursor: pointer; display: grid; place-items: center; }
.dshWorkspaceChevron:hover, .dshWorkspaceChevron[aria-expanded="true"] { background: var(--dsw-alias-fill-hover, rgb(255 255 255 / 8%)); color: var(--dsw-alias-label-primary); }
.dshWorkspacePlus:hover, .dshWorkspacePlus[aria-expanded="true"] { background: var(--dsw-alias-fill-hover, rgb(255 255 255 / 8%)); }
.dshWorkspaceMenu { position: absolute; top: calc(100% + 4px); right: 4px; z-index: 40; width: 240px; max-height: min(70vh, 520px); overflow: auto; padding: 6px; border: 1px solid var(--dsw-alias-border-l1); border-radius: 10px; background: var(--dsw-alias-bg-base); box-shadow: 0 16px 40px rgb(0 0 0 / 28%); }
.dshWorkspaceMenuItem { appearance: none; display: flex; align-items: center; gap: 10px; width: 100%; margin: 0; padding: 8px 10px; border: 0; border-radius: 6px; background: transparent; color: var(--dsw-alias-label-primary); cursor: pointer; text-align: left; font: 13px/1.2 ui-sans-serif, system-ui, sans-serif; }
.dshWorkspaceMenuItem:hover { background: var(--dsw-alias-fill-hover, rgb(255 255 255 / 8%)); }
.dshWorkspaceMenuRule { height: 1px; margin: 6px 4px; background: var(--dsw-alias-border-l2); }
.dshWorkspaceStage { flex: 1; min-height: 0; min-width: 0; display: flex; flex-direction: row; background: var(--dsw-alias-bg-base); }
.dshWorkspacePane { flex: 1 1 0; min-width: 0; min-height: 0; display: flex; flex-direction: column; }
.dshWorkspaceStage[data-split] > .dshWorkspacePane[data-pane="split"] { flex: 1 1 0; }
.dshWorkspaceDivider { flex: none; position: relative; width: 1px; background: var(--dsw-alias-border-l1); cursor: col-resize; touch-action: none; }
.dshWorkspaceDivider::before { content: ''; position: absolute; inset: 0 -4px; }
.dshWorkspaceDivider:hover, .dshWorkspaceDivider:focus-visible { background: #4d6bfe; outline: none; }
.dshWorkspaceDivider:hover::after, .dshWorkspaceDivider:focus-visible::after { content: ''; position: absolute; inset: 0 -1px; background: #4d6bfe; }
.dshWorkspaceSplitHead { display: flex; align-items: center; justify-content: space-between; gap: 8px; min-height: 36px; padding: 0 8px 0 12px; border-bottom: 1px solid var(--dsw-alias-border-l1); background: color-mix(in srgb, var(--dsw-alias-bg-base) 92%, black); font: 12px/1 ui-sans-serif, system-ui, sans-serif; color: var(--dsw-alias-label-primary); }
.dshWorkspaceSplitTitle { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.dshWorkspaceSplitClose { appearance: none; width: 22px; height: 22px; border: 0; border-radius: 4px; background: transparent; color: var(--dsw-alias-label-secondary); cursor: pointer; font-size: 14px; }
.dshWorkspaceSplitClose:hover { background: var(--dsw-alias-fill-hover, rgb(255 255 255 / 8%)); color: var(--dsw-alias-label-primary); }
.dshWorkspaceTabSplit { appearance: none; width: 22px; margin: 6px 0; border: 0; border-radius: 4px; background: transparent; color: var(--dsw-alias-label-secondary); cursor: pointer; font-size: 13px; opacity: 0; }
.dshWorkspaceTab:hover .dshWorkspaceTabSplit, .dshWorkspaceTab[data-split] .dshWorkspaceTabSplit, .dshWorkspaceTabSplit:focus-visible { opacity: 1; }
.dshWorkspaceTab[data-split] { box-shadow: inset 0 -2px 0 #a5b4fc; }
.dshWorkspaceChat, .dshWorkspacePty, .dshWorkspaceFile, .dshWorkspaceBrowser, .dshWorkspaceDiff, .dshWorkspaceKanban, .dshWorkspaceDoc { display: flex; flex: 1; flex-direction: column; min-height: 0; min-width: 0; }
/* The conversation is built to fill a flex-column parent (its root is flex: 1; min-height: 0). The frame wraps it in a plain div, so make that wrapper fill the Chat tile with a bounded height; otherwise the message list grows to its content, is clipped, and cannot scroll. */
.dshWorkspaceChat > [data-acryl-slot="conversation"] { display: flex; flex: 1 1 0; flex-direction: column; min-height: 0; min-width: 0; }
/* First-run model setup inside the chat: a card, never a modal. It leaves as soon as a key is stored. */
.dshWorkspaceConnect { display: flex; flex-direction: column; gap: 8px; margin: 12px 16px 0; padding: 12px 14px; border: 1px solid var(--dsw-alias-border-l1); border-radius: 10px; background: color-mix(in srgb, var(--dsw-alias-bg-base) 90%, #4d6bfe 10%); font: 12.5px/1.45 ui-sans-serif, system-ui, sans-serif; color: var(--dsw-alias-label-primary); }
.dshWorkspaceConnectHead { display: flex; align-items: center; gap: 8px; }
.dshWorkspaceConnectTitle { font-weight: 600; font-size: 13px; }
.dshWorkspaceConnectText { margin: 0; color: var(--dsw-alias-label-secondary); }
.dshWorkspaceConnectForm { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
.dshWorkspaceConnectInput { flex: 1 1 220px; min-width: 0; padding: 6px 9px; border: 1px solid var(--dsw-alias-border-l1); border-radius: 7px; background: var(--dsw-alias-bg-base); color: inherit; font: inherit; }
.dshWorkspaceConnectAction { padding: 6px 12px; border: 1px solid #4d6bfe; border-radius: 7px; background: #4d6bfe; color: #fff; font: inherit; cursor: pointer; }
.dshWorkspaceConnectAction:disabled { opacity: .5; cursor: not-allowed; }
.dshWorkspaceConnectLink { padding: 6px 8px; border: 0; border-radius: 7px; background: transparent; color: var(--dsw-alias-label-secondary); font: inherit; cursor: pointer; }
.dshWorkspaceConnectLink:hover { color: var(--dsw-alias-label-primary); background: var(--dsw-alias-fill-hover, rgb(127 127 127 / 10%)); }
.dshWorkspaceConnectError { margin: 0; color: #f87171; }
.dshWorkspaceEmpty { display: grid; place-items: center; flex: 1; color: var(--dsw-alias-label-secondary); font: 13px/1.4 ui-sans-serif, system-ui, sans-serif; }
.dshWorkspacePtyToolbar, .dshWorkspaceBrowserBar { display: flex; gap: 8px; align-items: center; padding: 6px 10px; border-bottom: 1px solid var(--dsw-alias-border-l2); }
.dshWorkspacePtyName { font: 600 12px/1 ui-sans-serif, system-ui, sans-serif; color: var(--dsw-alias-label-primary); }
.dshWorkspacePtyStatus { margin-left: auto; font: 11px/1 ui-sans-serif, system-ui, sans-serif; color: var(--dsw-alias-label-secondary); }
.dshWorkspaceTermSearch { display: flex; align-items: center; gap: 6px; padding: 6px 10px; border-bottom: 1px solid var(--dsw-alias-border-l1); background: var(--dsw-alias-bg-base); font: 12px/1.4 ui-sans-serif, system-ui, sans-serif; }
.dshWorkspaceTermSearch input { flex: 1; min-width: 0; padding: 4px 8px; border: 1px solid var(--dsw-alias-border-l1); border-radius: 6px; background: transparent; color: var(--dsw-alias-label-primary); font: inherit; outline: none; }
.dshWorkspaceTermSearch input:focus { border-color: #4d6bfe; }
.dshWorkspaceTermSearch button { appearance: none; width: 24px; height: 24px; border: 0; border-radius: 6px; background: transparent; color: var(--dsw-alias-label-secondary); cursor: pointer; }
.dshWorkspaceTermSearch button:hover { background: var(--dsw-alias-fill-hover, rgb(255 255 255 / 10%)); color: var(--dsw-alias-label-primary); }
.dshWorkspaceTermSearchCount { min-width: 64px; color: var(--dsw-alias-label-secondary); }
.dshWorkspaceXtermScreen { width: 100%; height: 100%; }
.dshWorkspaceXterm { position: relative; flex: 1; min-width: 0; min-height: 0; padding: 8px 10px; overflow: hidden; background: #0b0d12; }
.dshWorkspacePtyError { position: absolute; inset: 50% auto auto 50%; translate: -50% -50%; max-width: min(520px, 80%); color: #fca5a5; font: 12px/1.5 ui-monospace, SFMono-Regular, Menlo, monospace; }
.dshWorkspaceXterm .xterm { position: relative; width: 100%; height: 100%; }
.dshWorkspaceXterm .xterm .xterm-viewport { scrollbar-width: thin; scrollbar-color: #3a3f4b transparent; }
.dshWorkspaceXterm .xterm .xterm-viewport { background-color: #0b0d12; }
.dshWorkspaceFile input, .dshWorkspaceFile textarea, .dshWorkspaceBrowserBar input { flex: 1; min-width: 0; border: 0; border-radius: 6px; background: transparent; color: var(--dsw-alias-label-primary); font: 12px/1.4 ui-monospace, SFMono-Regular, Menlo, monospace; }
.dshWorkspaceFile { gap: 0; }
.dshWorkspaceFile input { padding: 8px 12px; border-bottom: 1px solid var(--dsw-alias-border-l2); border-radius: 0; }
.dshWorkspaceFile textarea { flex: 1; padding: 12px 14px; resize: none; }
.dshWorkspaceBrowserBar input { border: 1px solid var(--dsw-alias-border-l2); padding: 6px 8px; }
.dshWorkspaceBrowserBar button { appearance: none; padding: 4px 10px; border: 0; border-radius: 6px; background: #4d6bfe; color: white; cursor: pointer; font: 12px/1.2 ui-sans-serif, system-ui, sans-serif; }
.dshWorkspaceBrowserFrame { flex: 1; width: 100%; border: 0; background: white; }
.dshWorkspaceDiff { flex-direction: row !important; gap: 0; }
.dshWorkspaceDiffInputs { display: flex; flex-direction: column; flex: 1; min-width: 0; border-right: 1px solid var(--dsw-alias-border-l2); }
.dshWorkspaceDiffInputs textarea { flex: 1; min-height: 0; padding: 10px 12px; border: 0; border-bottom: 1px solid var(--dsw-alias-border-l2); background: transparent; color: var(--dsw-alias-label-primary); resize: none; font: 12px/1.4 ui-monospace, SFMono-Regular, Menlo, monospace; }
.dshWorkspaceDiffInputs textarea:last-child { border-bottom: 0; }
.dshWorkspaceDiffOutput { flex: 1; min-width: 0; overflow: auto; padding: 4px 0; font: 12px/1.5 ui-monospace, SFMono-Regular, Menlo, monospace; }
.dshWorkspaceDiffLine { display: flex; gap: 8px; padding: 0 10px; white-space: pre-wrap; word-break: break-word; }
.dshWorkspaceDiffLine[data-diff-kind="add"] { background: color-mix(in srgb, #22c55e 14%, transparent); color: #86efac; }
.dshWorkspaceDiffLine[data-diff-kind="remove"] { background: color-mix(in srgb, #ef4444 14%, transparent); color: #fca5a5; }
.dshWorkspaceDiffMarker { flex: none; opacity: 0.7; width: 1ch; }
.dshWorkspaceKanban { flex-direction: row !important; gap: 10px; padding: 12px; overflow-x: auto; }
.dshWorkspaceKanbanColumn { display: flex; flex-direction: column; flex: 1; min-width: 200px; max-width: 320px; border: 1px solid var(--dsw-alias-border-l2); border-radius: 10px; background: color-mix(in srgb, var(--dsw-alias-bg-base) 96%, white); }
.dshWorkspaceKanbanColumnTitle { padding: 10px 12px 6px; font: 600 12px/1.2 ui-sans-serif, system-ui, sans-serif; color: var(--dsw-alias-label-primary); }
.dshWorkspaceKanbanCards { display: flex; flex-direction: column; gap: 6px; flex: 1; min-height: 40px; padding: 0 10px; overflow-y: auto; }
.dshWorkspaceKanbanCard { padding: 8px 10px; border: 1px solid var(--dsw-alias-border-l2); border-radius: 8px; background: var(--dsw-alias-bg-base); color: var(--dsw-alias-label-primary); font: 12px/1.4 ui-sans-serif, system-ui, sans-serif; cursor: grab; }
.dshWorkspaceKanbanColumn[data-over] { border-color: #4d6bfe; }
.dshWorkspaceKanbanCard[draggable="true"]:active { cursor: grabbing; opacity: 0.7; }
.dshWorkspaceKanbanCount { margin-left: 4px; padding: 0 6px; border-radius: 999px; background: var(--dsw-alias-fill-hover, rgb(255 255 255 / 8%)); color: var(--dsw-alias-label-secondary); font-weight: 500; }
.dshWorkspaceKanbanEmpty { padding: 6px 2px; color: var(--dsw-alias-label-secondary); font: 12px/1.4 ui-sans-serif, system-ui, sans-serif; }
.dshWorkspaceKanbanSessionCard { appearance: none; display: flex; flex-direction: column; gap: 2px; width: 100%; text-align: left; cursor: pointer; color: var(--dsw-alias-label-primary); }
.dshWorkspaceKanbanSessionCard:hover { border-color: #4d6bfe; }
.dshWorkspaceKanbanSessionCard[data-running] { border-color: color-mix(in srgb, #4d6bfe 60%, transparent); }
.dshWorkspaceKanbanBranch { font: 600 12px/1.3 ui-monospace, SFMono-Regular, Menlo, monospace; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.dshWorkspaceKanbanMeta { color: var(--dsw-alias-label-secondary); font: 11px/1.3 ui-sans-serif, system-ui, sans-serif; }
.dshWorkspaceKanbanAdd { padding: 8px 10px; }
.dshWorkspaceKanbanAdd input { width: 100%; box-sizing: border-box; padding: 6px 8px; border: 1px dashed var(--dsw-alias-border-l2); border-radius: 6px; background: transparent; color: var(--dsw-alias-label-primary); font: 12px/1.4 ui-sans-serif, system-ui, sans-serif; }
.dshWorkspaceDoc { flex-direction: row !important; gap: 0; }
.dshWorkspaceBrief { display: flex; flex: 1; flex-direction: column; min-height: 0; min-width: 0; }
.dshWorkspaceBriefBar { display: flex; align-items: center; gap: 10px; padding: 8px 14px; border-bottom: 1px solid var(--dsw-alias-border-l2); }
.dshWorkspaceBriefNote { flex: 1; min-width: 0; color: var(--dsw-alias-label-secondary); font: 12px/1.4 ui-sans-serif, system-ui, sans-serif; }
.dshWorkspaceBriefError { color: #fca5a5; font: 12px/1.4 ui-sans-serif, system-ui, sans-serif; }
.dshWorkspaceBriefSave { appearance: none; padding: 5px 14px; border: 0; border-radius: 6px; background: #4d6bfe; color: #fff; cursor: pointer; font: 500 12px/1.3 ui-sans-serif, system-ui, sans-serif; }
.dshWorkspaceBriefSave:disabled { opacity: .5; cursor: default; }
.dshWorkspaceBriefEditor { flex: 1; min-height: 0; padding: 12px 14px; border: 0; background: transparent; color: var(--dsw-alias-label-primary); resize: none; outline: none; font: 13px/1.6 ui-monospace, SFMono-Regular, Menlo, monospace; }
.dshWorkspaceDocEditor { flex: 1; min-width: 0; padding: 12px 14px; border: 0; border-right: 1px solid var(--dsw-alias-border-l2); background: transparent; color: var(--dsw-alias-label-primary); resize: none; font: 12px/1.5 ui-monospace, SFMono-Regular, Menlo, monospace; }
.dshWorkspaceDocPreview { flex: 1; min-width: 0; overflow: auto; padding: 14px 18px; color: var(--dsw-alias-label-primary); font: 13px/1.6 ui-sans-serif, system-ui, sans-serif; }
.dshWorkspaceDocHeading { margin: 0.6em 0 0.3em; font-weight: 700; }
.dshWorkspaceDocList { margin: 0.3em 0; padding-left: 1.4em; }
.dshWorkspaceDocParagraph { margin: 0.3em 0; }
.dshWorkspaceSide { display: flex; flex-direction: column; width: 100%; height: 100%; min-height: 0; overflow-x: hidden; }
/* macOS: the window's traffic-light buttons sit in the top-left; keep the head row clear of them. */
.dshDesktopFrame[data-desktop-platform="darwin"] .dshWorkspaceSideProjectsHead:first-child,
.dshDesktopFrame[data-desktop-platform="darwin"] .dshWorkspaceSideBrandRow:first-child { margin-top: 26px; }
/* The upstream sidebar, mounted only to host Settings' trigger and dialog (never shown as a view): zero size,
   clipped, and deliberately not display:none - the dialog is a plain sibling of its trigger, so hiding
   the host hides the dialog with it. A fixed-position dialog still draws over the page. */
.dshWorkspaceUpstreamHost { position: absolute; width: 0; height: 0; overflow: hidden; }
/* Brand row: the logo and the collapse control, in the tree's own header (the upstream sidebar that had them is hidden). */
.dshWorkspaceSideBrandRow { display: flex; align-items: center; gap: 8px; padding: 8px 8px 4px; }
/* The real ACRYL mark, theme-swapped like every other use of the same source PNGs. */
.dshWorkspaceAcrylMark { display: inline-grid; flex: none; place-items: center; }
.dshWorkspaceAcrylMark > img { grid-area: 1 / 1; width: 100%; height: 100%; object-fit: contain; }
.dshWorkspaceAcrylMarkDark { display: none; }
body[data-ds-dark-theme] .dshWorkspaceAcrylMarkLight { display: none; }
body[data-ds-dark-theme] .dshWorkspaceAcrylMarkDark { display: block; }
.dshWorkspaceSideBrandName { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--dsw-alias-label-primary); font: 600 13px/1.3 ui-sans-serif, system-ui, sans-serif; }
.dshWorkspaceSideCollapse { appearance: none; flex: none; display: flex; align-items: center; justify-content: center; width: 26px; height: 26px; border: 0; border-radius: 6px; background: transparent; color: var(--dsw-alias-label-secondary); cursor: pointer; }
.dshWorkspaceSideCollapse:hover { background: var(--dsw-alias-fill-hover, rgb(255 255 255 / 8%)); color: var(--dsw-alias-label-primary); }
.dshWorkspaceSideRail { align-items: center; padding-top: 10px; }
/* overflow-x: hidden is deliberate, not a default: setting only overflow-y computes overflow-x to auto too
   (CSS overflow is a one-axis-implies-the-other-scrolls rule), so any row even a pixel wider than the
   column - an untruncated path, an icon's own layout width - silently made the whole list horizontally
   scrollable. A diagonal trackpad scroll gesture nudged it sideways and nothing ever scrolled it back,
   leaving every row's text clipped on the left. Rows already truncate long text with ellipsis; nothing needs horizontal scroll. */
.dshWorkspaceSideProjects { flex: 1; min-height: 0; overflow-y: auto; overflow-x: hidden; padding: 4px 8px 12px; }
.dshWorkspaceSideProjectsHead { display: flex; align-items: center; justify-content: space-between; padding: 2px 8px 4px; color: var(--dsw-alias-label-secondary); font: 600 11px/1.4 ui-sans-serif, system-ui, sans-serif; letter-spacing: .06em; text-transform: uppercase; }
.dshWorkspaceSideAdd { appearance: none; width: 24px; height: 24px; border: 0; border-radius: 6px; background: transparent; color: var(--dsw-alias-label-primary); cursor: pointer; font: 500 18px/1 ui-sans-serif, system-ui, sans-serif; }
.dshWorkspaceSideAdd:hover { background: var(--dsw-alias-fill-hover, rgb(255 255 255 / 8%)); }
.dshWorkspaceSideHint { margin: 4px 8px; padding: 6px 8px; border-left: 2px solid #4d6bfe; color: var(--dsw-alias-label-secondary); font: 12px/1.4 ui-sans-serif, system-ui, sans-serif; }
.dshWorkspaceSideNotice { margin: 4px 8px; padding: 6px 8px; border-left: 2px solid #f87171; color: #fca5a5; font: 12px/1.4 ui-sans-serif, system-ui, sans-serif; }
/* The session banner replaces the endless "Reconnecting..." when the browser's session ended: warning colours, the whole width, above the tabs. */
.dshWorkspaceSessionBanner { position: absolute; inset: 0 0 auto 0; z-index: 30; margin: 0; padding: 8px 14px; border-bottom: 1px solid color-mix(in srgb, #f59e0b 45%, transparent); background: color-mix(in srgb, #f59e0b 14%, var(--dsw-alias-bg-base)); color: var(--dsw-alias-label-primary); font: 13px/1.5 ui-sans-serif, system-ui, sans-serif; }
.dshWorkspaceSessionBanner code { padding: 1px 5px; border-radius: 4px; background: color-mix(in srgb, #000 28%, transparent); font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 12px; }
.dshWorkspaceSideEmpty { padding: 12px 6px; color: var(--dsw-alias-label-secondary); font: 12px/1.5 ui-sans-serif, system-ui, sans-serif; }
.dshWorkspaceRepo { margin: 6px 0 10px; }
.dshWorkspaceRepoHead { display: flex; align-items: center; gap: 4px; }
.dshWorkspaceRepoHead .dshWorkspaceRepoName { flex: 1; }
.dshWorkspaceRepoKind { display: flex; align-items: center; flex: none; color: var(--dsw-alias-label-secondary); }
/* Remove a whole workspace, same reveal-on-hover pattern as a session's own close. */
.dshWorkspaceRepoRemove { appearance: none; flex: none; display: flex; align-items: center; justify-content: center; width: 20px; height: 20px; border: 0; border-radius: 6px; background: transparent; color: var(--dsw-alias-label-secondary); cursor: pointer; font-size: 14px; line-height: 1; opacity: 0; }
.dshWorkspaceRepoHead:hover .dshWorkspaceRepoRemove, .dshWorkspaceRepoRemove:focus-visible { opacity: 1; }
.dshWorkspaceRepoRemove:hover { background: var(--dsw-alias-fill-hover, rgb(255 255 255 / 12%)); color: var(--dsw-alias-label-primary); }
.dshWorkspaceChevron { appearance: none; flex: none; display: flex; align-items: center; justify-content: center; width: 20px; height: 20px; border: 0; border-radius: 6px; background: transparent; color: var(--dsw-alias-label-secondary); cursor: pointer; }
.dshWorkspaceChevron:hover { background: var(--dsw-alias-fill-hover, rgb(255 255 255 / 8%)); color: var(--dsw-alias-label-primary); }
.dshWorkspaceNewBranch { display: flex; gap: 6px; margin: 2px 8px 6px; }
.dshWorkspaceNewBranch input { flex: 1; min-width: 0; box-sizing: border-box; padding: 5px 8px; border: 1px solid var(--dsw-alias-border-l2); border-radius: 6px; background: transparent; color: var(--dsw-alias-label-primary); font: 12px/1.4 ui-sans-serif, system-ui, sans-serif; }
.dshWorkspaceNewBranch button { appearance: none; padding: 4px 10px; border: 0; border-radius: 6px; background: #4d6bfe; color: #fff; cursor: pointer; font: 12px/1.3 ui-sans-serif, system-ui, sans-serif; }
.dshWorkspaceNewBranch button:disabled { opacity: .5; cursor: default; }
.dshWorkspaceWorktreeItem { display: flex; flex-direction: column; }
.dshWorkspaceWorktreeRow { position: relative; display: flex; align-items: center; gap: 2px; }
.dshWorkspaceWorktreeRow > .dshWorkspaceWorktree { flex: 1; min-width: 0; }
.dshWorkspaceWorktreeNew { appearance: none; position: absolute; right: 4px; width: 22px; height: 22px; border: 0; border-radius: 6px; background: var(--dsw-alias-bg-base); color: var(--dsw-alias-label-primary); opacity: 0; cursor: pointer; font: 500 16px/1 ui-sans-serif, system-ui, sans-serif; }
.dshWorkspaceWorktreeRow:hover > .dshWorkspaceWorktreeNew, .dshWorkspaceWorktreeNew:focus-visible { opacity: 1; }
/* An expanded worktree's running agent/terminal tabs and AcrylDSH Chats (spec 040 T129). */
.dshWorkspaceSessions { list-style: none; margin: 0; padding: 0 0 0 26px; }
.dshWorkspaceSessionsEmpty { margin: 2px 0 2px 26px; padding: 4px 8px; color: var(--dsw-alias-label-secondary); font: 12px/1.4 ui-sans-serif, system-ui, sans-serif; }
.dshWorkspaceSessionItem { position: relative; display: flex; align-items: center; }
.dshWorkspaceSessionRow { appearance: none; display: flex; align-items: center; gap: 8px; width: 100%; padding: 5px 8px; border: 0; border-radius: 6px; background: transparent; color: var(--dsw-alias-label-primary); cursor: pointer; text-align: left; font: 12px/1.3 ui-sans-serif, system-ui, sans-serif; }
.dshWorkspaceSessionRow:hover { background: var(--dsw-alias-fill-hover, rgb(255 255 255 / 8%)); }
.dshWorkspaceSessionsMore { padding-left: 32px; color: var(--dsw-alias-label-secondary); }
/* In-place rename of a session row (double-click), same idea as the tab strip's own tab rename. */
.dshWorkspaceSessionRenameRow { cursor: text; }
.dshWorkspaceSessionRename { flex: 1; min-width: 0; padding: 1px 4px; border: 1px solid #4d6bfe; border-radius: 4px; background: var(--dsw-alias-bg-base); color: var(--dsw-alias-label-primary); font: inherit; outline: none; }
/* The row matching the tab strip's selected tile. */
.dshWorkspaceSessionRow[aria-pressed="true"] { background: var(--dsw-alias-fill-selected, rgb(77 107 254 / 16%)); color: var(--dsw-alias-label-primary); font-weight: 500; }
.dshWorkspaceSessionAction { position: absolute; top: 50%; right: 26px; display: inline-flex; align-items: center; transform: translateY(-50%); opacity: 0; pointer-events: none; }
.dshWorkspaceSessionItem:hover .dshWorkspaceSessionAction, .dshWorkspaceSessionAction:focus-within { opacity: 1; pointer-events: auto; }
.dshWorkspaceSessionItem:has(.dshWorkspaceSessionAction button) .dshWorkspaceSessionRow { padding-right: 48px; }
.dshWorkspaceSessionLabel { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
/* Hover "x" to close/hide a session, same reveal-on-hover pattern as a tab strip tab. */
.dshWorkspaceSessionClose { position: absolute; right: 4px; appearance: none; flex: none; display: flex; align-items: center; justify-content: center; width: 18px; height: 18px; border: 0; border-radius: 4px; background: var(--dsw-alias-bg-base); color: var(--dsw-alias-label-secondary); cursor: pointer; font-size: 13px; line-height: 1; opacity: 0; }
.dshWorkspaceSessionItem:hover .dshWorkspaceSessionClose, .dshWorkspaceSessionClose:focus-visible { opacity: 1; }
.dshWorkspaceSessionClose:hover { background: var(--dsw-alias-fill-hover, rgb(255 255 255 / 12%)); color: var(--dsw-alias-label-primary); }
.dshWorkspaceWorktreeNew:hover { background: var(--dsw-alias-fill-hover, rgb(255 255 255 / 12%)); }
.dshWorkspaceSideFoot { display: flex; flex-direction: column; gap: 2px; margin-top: 14px; padding: 8px 8px 0; border-top: 1px solid var(--dsw-alias-border-l2); }
.dshWorkspaceStrip { display: flex; flex: none; align-items: center; gap: 4px; padding: 6px 10px; border-top: 1px solid var(--dsw-alias-border-l2); background: var(--dsw-alias-bg-base, transparent); }
.dshWorkspaceStripSpacer { flex: 1; }
.dshWorkspaceStripButton { appearance: none; display: inline-flex; align-items: center; justify-content: center; width: 28px; height: 28px; padding: 0; border: 0; border-radius: 7px; background: transparent; color: var(--dsw-alias-label-secondary); cursor: pointer; font: 600 13px/1 ui-sans-serif, system-ui, sans-serif; }
.dshWorkspaceStripButton:hover { background: var(--dsw-alias-fill-hover, rgb(127 127 127 / 12%)); color: var(--dsw-alias-label-primary); }
.dshWorkspaceStripWorkspace[aria-pressed="true"] { background: var(--dsw-alias-fill-hover, rgb(127 127 127 / 16%)); color: var(--dsw-alias-label-primary); box-shadow: inset 0 0 0 1px var(--dsw-alias-border-l1); }
.dshWorkspaceDialogBackdrop { position: fixed; inset: 0; z-index: 1000; display: flex; align-items: center; justify-content: center; background: rgb(0 0 0 / 35%); }
.dshWorkspaceDialog { display: flex; flex-direction: column; gap: 14px; width: min(760px, calc(100vw - 48px)); padding: 24px 28px; border: 1px solid var(--dsw-alias-border-l1); border-radius: 14px; background: var(--dsw-alias-bg-base, #fff); color: var(--dsw-alias-label-primary); box-shadow: 0 24px 64px rgb(0 0 0 / 28%); font: 13px/1.5 ui-sans-serif, system-ui, sans-serif; }
.dshWorkspaceDialogTitle { margin: 0; font-size: 18px; font-weight: 600; }
.dshWorkspaceDialogText { margin: -6px 0 0; color: var(--dsw-alias-label-secondary); }
.dshWorkspaceDialogKinds { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 12px; }
.dshWorkspaceDialogKind { appearance: none; display: flex; flex-direction: column; gap: 6px; padding: 14px 16px; border: 1px solid var(--dsw-alias-border-l1); border-radius: 10px; background: transparent; color: inherit; text-align: left; cursor: pointer; font: inherit; }
.dshWorkspaceDialogKind:hover { border-color: #4d6bfe; }
.dshWorkspaceDialogKind[aria-checked="true"] { border-color: #4d6bfe; background: color-mix(in srgb, #4d6bfe 10%, transparent); }
.dshWorkspaceDialogKindTitle { font-size: 15px; font-weight: 600; }
.dshWorkspaceDialogKindText { color: var(--dsw-alias-label-primary); }
.dshWorkspaceDialogKindBest { color: var(--dsw-alias-label-secondary); font-size: 12px; }
.dshWorkspaceDialogField { display: flex; flex-direction: column; gap: 4px; color: var(--dsw-alias-label-secondary); font-size: 12px; }
.dshWorkspaceDialogField input { padding: 7px 10px; border: 1px solid var(--dsw-alias-border-l1); border-radius: 8px; background: transparent; color: var(--dsw-alias-label-primary); font: 13px/1.4 ui-sans-serif, system-ui, sans-serif; }
.dshWorkspaceDialogRemote { display: grid; grid-template-columns: 2fr 1fr 2fr; gap: 10px; }
.dshWorkspaceDialogActions { display: flex; justify-content: flex-end; gap: 8px; }
.dshWorkspaceDialogCancel, .dshWorkspaceDialogCreate { appearance: none; padding: 7px 16px; border-radius: 8px; cursor: pointer; font: 500 13px/1.3 ui-sans-serif, system-ui, sans-serif; }
.dshWorkspaceDialogCancel { border: 1px solid var(--dsw-alias-border-l1); background: transparent; color: var(--dsw-alias-label-primary); }
.dshWorkspaceDialogCreate { border: 0; background: #4d6bfe; color: #fff; }
.dshWorkspaceDialogCreate:disabled { opacity: 0.5; cursor: default; }
.dshWorkspaceSideFootButton { appearance: none; text-align: left; padding: 6px 8px; border: 0; border-radius: 6px; background: transparent; color: var(--dsw-alias-label-secondary); cursor: pointer; font: 13px/1.3 ui-sans-serif, system-ui, sans-serif; }
.dshWorkspaceSideFootButton:hover { background: var(--dsw-alias-fill-hover, rgb(255 255 255 / 8%)); color: var(--dsw-alias-label-primary); }
.dshWorkspaceSideFootButton[aria-current="page"] { background: color-mix(in srgb, #4d6bfe 18%, transparent); color: var(--dsw-alias-label-primary); }
.dshWorkspaceRepoName { margin: 0; padding: 4px 8px; color: var(--dsw-alias-label-secondary); font: 600 11px/1.4 ui-sans-serif, system-ui, sans-serif; letter-spacing: .06em; text-transform: uppercase; }
.dshWorkspaceWorktrees { list-style: none; margin: 0; padding: 0; }
.dshWorkspaceWorktree { appearance: none; display: flex; align-items: center; gap: 8px; width: 100%; padding: 6px 8px; border: 0; border-radius: 6px; background: transparent; color: var(--dsw-alias-label-primary); cursor: pointer; text-align: left; font: 13px/1.3 ui-sans-serif, system-ui, sans-serif; }
.dshWorkspaceWorktree:hover { background: var(--dsw-alias-fill-hover, rgb(255 255 255 / 8%)); }
.dshWorkspaceWorktree[aria-pressed="true"] { background: color-mix(in srgb, #4d6bfe 18%, transparent); box-shadow: inset 2px 0 0 #4d6bfe; }
.dshWorkspaceWorktreeLabel { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.dshWorkspaceWorktreeSessions { flex: none; min-width: 16px; padding: 0 5px; border-radius: 999px; background: color-mix(in srgb, var(--dsw-alias-label-primary) 12%, transparent); color: var(--dsw-alias-label-secondary); font: 600 10px/16px ui-sans-serif, system-ui, sans-serif; text-align: center; }
.dshWorkspaceWorktreeStat { flex: none; color: var(--dsw-alias-label-secondary); font: 11px/1 ui-monospace, SFMono-Regular, Menlo, monospace; }
.dshWorkspaceWorktreeStat [data-kind="add"] { color: #4ade80; }
.dshWorkspaceWorktreeStat [data-kind="remove"] { color: #f87171; }
.dshWorkspaceDot { flex: none; width: 8px; height: 8px; border-radius: 50%; background: #6b7280; }
.dshWorkspaceDot[data-dot="running"] { background: #4d6bfe; animation: dshWorkspacePulse 1.6s ease-in-out infinite; }
.dshWorkspaceDot[data-dot="attention"] { background: #f5b942; box-shadow: 0 0 0 3px color-mix(in srgb, #f5b942 30%, transparent); animation: dshWorkspacePulse 1s ease-in-out infinite; }
.dshWorkspaceDot[data-dot="done"] { background: #4ade80; }
.dshWorkspaceDot[data-dot="dirty"] { background: #f5b942; }
.dshWorkspaceDot[data-dot="clean"] { background: color-mix(in srgb, #4ade80 55%, transparent); }
.dshWorkspaceDot[data-dot="error"] { background: #f87171; }
.dshWorkspaceDot[data-dot="loading"] { background: #6b7280; opacity: .5; }
@keyframes dshWorkspacePulse { 50% { opacity: .35; } }
.dshWorkspaceChanges { display: flex; flex-direction: column; height: 100%; min-height: 0; overflow-y: auto; color: var(--dsw-alias-label-primary); font: 13px/1.4 ui-sans-serif, system-ui, sans-serif; }
.dshWorkspaceChangesHead { display: flex; align-items: center; gap: 8px; padding: 10px 12px; border-bottom: 1px solid var(--dsw-alias-border-l2); }
.dshWorkspaceChangesTitle { flex: 1; min-width: 0; display: flex; flex-direction: column; }
.dshWorkspaceChangesTitle strong { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.dshWorkspaceChangesPath { color: var(--dsw-alias-label-secondary); font: 11px/1.3 ui-monospace, SFMono-Regular, Menlo, monospace; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; direction: rtl; text-align: left; }
.dshWorkspaceThreadList { list-style: none; margin: 0; padding: 4px 8px 12px; display: flex; flex-direction: column; gap: 8px; }
.dshWorkspaceThread { display: flex; flex-direction: column; gap: 4px; padding: 8px 10px; border: 1px solid var(--dsw-alias-border-l1); border-radius: 8px; font: 12px/1.4 ui-sans-serif, system-ui, sans-serif; color: var(--dsw-alias-label-primary); }
.dshWorkspaceThread[data-resolved] { opacity: .6; }
.dshWorkspaceThreadWhere { appearance: none; align-self: flex-start; padding: 0; border: 0; background: transparent; color: #4d6bfe; cursor: pointer; font: 600 12px/1.3 ui-monospace, SFMono-Regular, Menlo, monospace; }
.dshWorkspaceThreadWhere:hover { text-decoration: underline; }
.dshWorkspaceThreadSide { margin-left: 6px; color: var(--dsw-alias-label-secondary); font-weight: 400; }
.dshWorkspaceThreadLine { overflow: hidden; text-overflow: ellipsis; white-space: pre; padding: 2px 6px; border-radius: 4px; background: var(--dsw-alias-fill-hover, rgb(255 255 255 / 6%)); font: 11px/1.4 ui-monospace, SFMono-Regular, Menlo, monospace; }
.dshWorkspaceThreadText { margin: 0; white-space: pre-wrap; overflow-wrap: anywhere; }
.dshWorkspaceThreadActions { display: flex; gap: 6px; }
.dshWorkspaceThreadActions button { appearance: none; padding: 2px 8px; border: 1px solid var(--dsw-alias-border-l1); border-radius: 999px; background: transparent; color: var(--dsw-alias-label-secondary); cursor: pointer; font: 11px/1.4 ui-sans-serif, system-ui, sans-serif; }
.dshWorkspaceThreadActions button:hover { border-color: color-mix(in srgb, var(--dsw-alias-label-primary) 30%, transparent); color: var(--dsw-alias-label-primary); }
.dshWorkspaceComments { display: flex; flex-direction: column; min-height: 0; }
/* DSH's right-panel Start page sits in a tab body that is overflow: hidden at the pane's height, so a page taller than the pane (seven entries in a short panel) was cut off with no way to reach its last entries. The page scrolls itself; safe centring keeps a short page centred and a tall one starting at its top. */
body [data-sidebar-right-guide] { flex: 1 1 auto; min-height: 0; overflow-y: auto; justify-content: safe center; }
.dshWorkspaceCommentsActions { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 6px; }
.dshWorkspaceCommentsActions button, .dshWorkspaceSendMenu > button { appearance: none; padding: 2px 8px; border: 1px solid var(--dsw-alias-border-l1); border-radius: 999px; background: transparent; color: var(--dsw-alias-label-secondary); cursor: pointer; font: 11px/1.4 ui-sans-serif, system-ui, sans-serif; }
.dshWorkspaceCommentsActions button:hover, .dshWorkspaceSendMenu > button:hover { border-color: color-mix(in srgb, var(--dsw-alias-label-primary) 30%, transparent); color: var(--dsw-alias-label-primary); }
.dshWorkspaceSendMenu { position: relative; display: inline-flex; }
.dshWorkspaceSendMenuList { position: absolute; z-index: 20; top: calc(100% + 4px); left: 0; display: flex; flex-direction: column; min-width: 220px; max-width: 300px; max-height: 280px; overflow: auto; padding: 4px; border: 1px solid var(--dsw-alias-border-l1); border-radius: 8px; background: var(--dsw-alias-bg-l2, #1e2128); box-shadow: 0 10px 28px rgb(0 0 0 / 35%); }
.dshWorkspaceSendMenuList button { appearance: none; display: flex; flex-direction: column; align-items: flex-start; gap: 1px; padding: 5px 8px; border: 0; border-radius: 6px; background: transparent; color: var(--dsw-alias-label-primary); cursor: pointer; text-align: left; font: 12px/1.35 ui-sans-serif, system-ui, sans-serif; }
.dshWorkspaceSendMenuList button:hover, .dshWorkspaceSendMenuList button:focus-visible { background: color-mix(in srgb, var(--dsw-alias-label-primary) 8%, transparent); outline: none; }
.dshWorkspaceSendMenuTitle { max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.dshWorkspaceSendMenuWhere { color: var(--dsw-alias-label-secondary); font-size: 11px; }
.dshWorkspaceSendMenuEmpty { margin: 4px 6px; color: var(--dsw-alias-label-secondary); font: 12px/1.4 ui-sans-serif, system-ui, sans-serif; }
.dshWorkspaceCheckList { list-style: none; margin: 0; padding: 4px 8px 12px; display: flex; flex-direction: column; gap: 4px; }
.dshWorkspaceCheck { display: flex; align-items: center; gap: 8px; padding: 6px 8px; border: 1px solid var(--dsw-alias-border-l1); border-radius: 8px; font: 12px/1.4 ui-sans-serif, system-ui, sans-serif; color: var(--dsw-alias-label-primary); }
.dshWorkspaceCheck[data-primary] { border-color: color-mix(in srgb, #4d6bfe 45%, transparent); }
.dshWorkspaceCheckText { flex: 1; min-width: 0; display: flex; flex-direction: column; }
.dshWorkspaceCheckName { font-weight: 600; }
.dshWorkspaceCheckCommand { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--dsw-alias-label-secondary); font: 11px/1.4 ui-monospace, SFMono-Regular, Menlo, monospace; }
.dshWorkspaceCheckRun { appearance: none; flex: none; padding: 3px 12px; border: 1px solid color-mix(in srgb, var(--dsw-alias-label-primary) 30%, transparent); border-radius: 999px; background: transparent; color: var(--dsw-alias-label-primary); cursor: pointer; font: 600 11px/1.4 ui-sans-serif, system-ui, sans-serif; }
.dshWorkspaceCheckRun:hover { border-color: #4d6bfe; color: #4d6bfe; }
.dshWorkspaceFiles { display: flex; flex-direction: column; height: 100%; min-height: 0; color: var(--dsw-alias-label-primary); font: 13px/1.4 ui-sans-serif, system-ui, sans-serif; }
.dshWorkspaceFilesTools { display: flex; align-items: center; gap: 2px; margin-left: auto; }
.dshWorkspaceFilesTool { appearance: none; display: grid; place-items: center; width: 26px; height: 26px; padding: 0; border: 0; border-radius: 6px; background: transparent; color: var(--dsw-alias-label-secondary); cursor: pointer; }
.dshWorkspaceFilesTool:hover:not(:disabled) { background: var(--dsw-alias-fill-hover, rgb(127 127 127 / 12%)); color: var(--dsw-alias-label-primary); }
.dshWorkspaceFilesTool:disabled { opacity: .35; cursor: default; }
.dshWorkspaceFileTreeScroll { position: relative; flex: 1; min-height: 0; overflow: auto; padding-bottom: 12px; }
.dshWorkspaceFileTree { position: relative; min-width: 100%; outline: none; }
.dshWorkspaceFileRow { position: absolute; left: 0; right: 0; height: 24px; display: flex; align-items: center; gap: 4px; padding-right: 6px; box-sizing: border-box; color: var(--dsw-alias-label-primary); cursor: pointer; font: 12.5px/24px ui-sans-serif, system-ui, sans-serif; white-space: nowrap; user-select: none; }
.dshWorkspaceFileRow:hover { background: var(--dsw-alias-fill-hover, rgb(127 127 127 / 10%)); }
.dshWorkspaceFileTree:focus-visible .dshWorkspaceFileRow[data-active] { box-shadow: inset 0 0 0 1px #4d6bfe; }
.dshWorkspaceFileRow[data-active] { background: color-mix(in srgb, #4d6bfe 12%, transparent); }
.dshWorkspaceFileRow[data-ignored] .dshWorkspaceFileName, .dshWorkspaceFileRow[data-ignored] .dshWorkspaceFileIcon { opacity: .5; }
.dshWorkspaceFileGuide { position: absolute; top: 0; bottom: 0; width: 0; border-left: 1px solid color-mix(in srgb, var(--dsw-alias-label-secondary) 22%, transparent); }
.dshWorkspaceFileTwisty { flex: none; display: grid; place-items: center; width: 14px; color: var(--dsw-alias-label-secondary); }
.dshWorkspaceFileChevron { transition: transform .12s ease; }
.dshWorkspaceFileChevron[data-open] { transform: rotate(90deg); }
.dshWorkspaceFileIcon { flex: none; display: grid; place-items: center; width: 16px; color: var(--dsw-alias-label-secondary); }
.dshWorkspaceFileName { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; }
.dshWorkspaceFileHint { flex: none; color: var(--dsw-alias-label-secondary); font-size: 10.5px; }
.dshWorkspaceFileHint[data-error] { color: #f87171; }
.dshWorkspaceFileMore { appearance: none; flex: none; display: grid; place-items: center; width: 20px; height: 20px; padding: 0; border: 0; border-radius: 4px; background: transparent; color: var(--dsw-alias-label-secondary); cursor: pointer; visibility: hidden; }
.dshWorkspaceFileRow:hover .dshWorkspaceFileMore, .dshWorkspaceFileRow[data-active] .dshWorkspaceFileMore { visibility: visible; }
.dshWorkspaceFileMore:hover { background: var(--dsw-alias-fill-hover, rgb(127 127 127 / 16%)); color: var(--dsw-alias-label-primary); }
.dshWorkspaceFileMenu { width: 200px; z-index: 40; padding: 4px; }
.dshWorkspaceFileMenu .dshWorkspaceMenuItem { padding: 5px 10px; font-size: 12.5px; }
.dshWorkspaceFileMenu .dshWorkspaceMenuRule { margin: 4px; }
.dshWorkspaceFilesFilter { margin: 4px 8px 6px; padding: 5px 8px; border: 1px solid var(--dsw-alias-border-l1); border-radius: 6px; background: transparent; color: var(--dsw-alias-label-primary); font: 12px/1.4 ui-sans-serif, system-ui, sans-serif; }
.dshWorkspaceFilesFilter:focus { outline: 2px solid #4d6bfe; outline-offset: -1px; }
.dshWorkspaceFilesEdit { display: flex; align-items: center; flex-wrap: wrap; gap: 4px; margin: 0 8px 6px; font: 12px/1.4 ui-sans-serif, system-ui, sans-serif; color: var(--dsw-alias-label-primary); }
.dshWorkspaceFilesEdit input { flex: 1; min-width: 0; padding: 5px 8px; border: 1px solid var(--dsw-alias-border-l1); border-radius: 6px; background: transparent; color: inherit; font: inherit; }
.dshWorkspaceFilesEdit button { padding: 4px 8px; border: 1px solid var(--dsw-alias-border-l1); border-radius: 6px; background: transparent; color: inherit; font: inherit; cursor: pointer; }
.dshWorkspaceFilesEditText { flex-basis: 100%; overflow-wrap: anywhere; }
.dshWorkspaceFilesSearch { display: flex; align-items: center; gap: 4px; }
.dshWorkspaceFilesSearch .dshWorkspaceFilesFilter { flex: 1; min-width: 0; }
.dshWorkspaceFilesSearchMode { display: flex; margin-right: 8px; border: 1px solid var(--dsw-alias-border-l1); border-radius: 6px; overflow: hidden; }
.dshWorkspaceFilesSearchMode button { border: 0; background: transparent; color: var(--dsw-alias-label-primary); padding: 4px 8px; font: 12px/1.4 ui-sans-serif, system-ui, sans-serif; cursor: pointer; }
.dshWorkspaceFilesSearchMode button[aria-pressed="true"] { background: #4d6bfe; color: #fff; }
.dshWorkspaceFilesResults { overflow: auto; min-height: 0; flex: 1; }
.dshWorkspaceSearchHits { list-style: none; margin: 0; padding: 0; }
.dshWorkspaceSearchHit { display: flex; flex-direction: column; align-items: flex-start; gap: 1px; width: 100%; padding: 4px 10px; border: 0; background: transparent; color: var(--dsw-alias-label-primary); text-align: left; cursor: pointer; font: 12px/1.4 ui-sans-serif, system-ui, sans-serif; }
.dshWorkspaceSearchHit:hover { background: var(--dsw-alias-bg-hover, rgba(127,127,127,.12)); }
.dshWorkspaceSearchFile { font-weight: 600; overflow-wrap: anywhere; }
.dshWorkspaceSearchText { opacity: .7; font-family: ui-monospace, monospace; overflow-wrap: anywhere; }
.dshWorkspaceDocFile { flex: 1; min-height: 0; min-width: 0; display: flex; flex-direction: column; }
.dshWorkspaceDocFileBody { flex: 1; min-height: 0; overflow: auto; padding: 16px 24px; }
.dshWorkspaceDocCode { padding: 1px 5px; border-radius: 4px; background: var(--dsw-alias-fill-hover, rgb(255 255 255 / 8%)); font: 0.92em ui-monospace, SFMono-Regular, Menlo, monospace; }
.dshWorkspaceDocPre { overflow: auto; margin: 8px 0; padding: 10px 12px; border-radius: 8px; background: #0b0d12; color: #d7e0ea; font: 12px/1.5 ui-monospace, SFMono-Regular, Menlo, monospace; }
.dshWorkspaceDocQuote { margin: 8px 0; padding: 2px 12px; border-left: 3px solid var(--dsw-alias-border-l2); color: var(--dsw-alias-label-secondary); }
.dshWorkspaceDocRule { border: 0; border-top: 1px solid var(--dsw-alias-border-l1); margin: 14px 0; }
.dshWorkspaceDocTable { border-collapse: collapse; margin: 8px 0; font: 12.5px/1.4 ui-sans-serif, system-ui, sans-serif; }
.dshWorkspaceDocTable th, .dshWorkspaceDocTable td { padding: 5px 10px; border: 1px solid var(--dsw-alias-border-l1); text-align: left; vertical-align: top; }
.dshWorkspaceDocTable th { background: var(--dsw-alias-fill-hover, rgb(255 255 255 / 6%)); }
.dshWorkspaceEditor { flex: 1; min-height: 0; min-width: 0; display: flex; flex-direction: column; }
.dshWorkspaceEditorBar { position: relative; display: flex; align-items: center; gap: 10px; min-height: 34px; padding: 0 10px; border-bottom: 1px solid var(--dsw-alias-border-l1); font: 12px/1.3 ui-sans-serif, system-ui, sans-serif; color: var(--dsw-alias-label-primary); }
.dshWorkspaceCrumbs { flex: 1; min-width: 0; }
.dshWorkspaceCrumbsMeasure { position: absolute; top: 0; left: 0; display: flex; visibility: hidden; pointer-events: none; white-space: nowrap; }
.dshWorkspaceCrumbsPath { display: flex; align-items: center; min-width: 0; overflow: hidden; white-space: nowrap; }
/* Parts keep their width, so a path that does not fit overflows and its leading folders fold into "..."; only the file's own name, once alone, shortens. */
.dshWorkspaceCrumbsPart { display: inline-flex; align-items: center; flex: none; }
.dshWorkspaceCrumbsPath[data-tight] .dshWorkspaceCrumbsPart:last-child { flex: 0 1 auto; min-width: 0; }
.dshWorkspaceCrumbsSeparator { padding: 0 2px; color: var(--dsw-alias-label-secondary); }
.dshWorkspaceCrumb { appearance: none; display: inline-block; min-width: 0; overflow: hidden; text-overflow: ellipsis; padding: 2px 5px; border: 0; border-radius: 5px; background: transparent; color: var(--dsw-alias-label-secondary); cursor: pointer; font: inherit; }
.dshWorkspaceCrumb[data-file] { color: var(--dsw-alias-label-primary); font-weight: 500; }
.dshWorkspaceCrumb:hover, .dshWorkspaceCrumb[aria-expanded="true"] { background: var(--dsw-alias-fill-hover, rgb(127 127 127 / 14%)); color: var(--dsw-alias-label-primary); }
.dshWorkspaceCrumbsList { position: absolute; top: calc(100% + 4px); left: 6px; z-index: 30; display: flex; flex-direction: column; box-sizing: border-box; width: min(340px, calc(100% - 12px)); max-height: min(420px, 60vh); overflow: hidden auto; padding: 0 4px 4px; border: 1px solid var(--dsw-alias-border-l1); border-radius: 10px; background: var(--dsw-alias-bg-base); box-shadow: 0 16px 40px rgb(0 0 0 / 28%); outline: none; }
.dshWorkspaceCrumbsListHead { position: sticky; top: 0; z-index: 1; flex: none; margin: 0 -4px; padding: 8px 12px 6px; background: var(--dsw-alias-bg-base); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--dsw-alias-label-secondary); font-size: 11px; }
.dshWorkspaceCrumbsNote { padding: 6px 8px; color: var(--dsw-alias-label-secondary); }
.dshWorkspaceCrumbsItem { appearance: none; display: flex; align-items: center; gap: 7px; flex: none; padding: 5px 8px; border: 0; border-radius: 6px; background: transparent; color: var(--dsw-alias-label-primary); cursor: pointer; font: 12px/1.3 ui-sans-serif, system-ui, sans-serif; text-align: left; white-space: nowrap; min-width: 0; }
.dshWorkspaceCrumbsName { overflow: hidden; text-overflow: ellipsis; }
.dshWorkspaceCrumbsItem[data-active] { background: var(--dsw-alias-fill-hover, rgb(127 127 127 / 14%)); }
.dshWorkspaceCrumbsItem[aria-selected="true"] { color: #8fa5ff; }
.dshWorkspaceCrumbsItem[data-kind="dir"] .dshWorkspaceCrumbsIcon, .dshWorkspaceCrumbsItem[data-kind="up"] .dshWorkspaceCrumbsIcon { color: #e0b155; }
.dshWorkspaceCrumbsIcon { flex: none; color: var(--dsw-alias-label-secondary); }
.cm-acrylCommentGutter .cm-gutterElement { display: flex; align-items: center; justify-content: center; width: 18px; padding: 0 2px; }
.cm-acrylCommentPlus { display: inline-grid; place-items: center; width: 16px; height: 16px; border-radius: 4px; background: #4d6bfe; color: #fff; cursor: pointer; font: 600 13px/1 ui-sans-serif, system-ui, sans-serif; }
.cm-acrylCommentPlus:hover { background: #6d86ff; }
.cm-acrylCommentLine { background: rgb(77 107 254 / 14%); }
.cm-acrylCommentForm, .cm-acrylCommentNote { position: sticky; left: var(--acryl-comment-left, 0); box-sizing: border-box; width: var(--acryl-comment-width, auto); max-width: 720px; margin: 6px 12px 8px; padding: 8px; border: 1px solid var(--dsw-alias-border-l1, #3a3f4b); border-radius: 8px; background: #1e2128; color: #d7dae0; font: 12.5px/1.45 ui-sans-serif, system-ui, sans-serif; white-space: normal; }
.cm-acrylCommentInput { box-sizing: border-box; display: block; width: 100%; min-height: 56px; padding: 6px 8px; border: 1px solid #3a3f4b; border-radius: 6px; background: #16181d; color: inherit; font: inherit; resize: vertical; }
.cm-acrylCommentInput:focus { outline: none; border-color: #4d6bfe; }
.cm-acrylCommentFoot { display: flex; flex-wrap: wrap; align-items: center; justify-content: flex-end; gap: 8px; margin-top: 8px; }
.cm-acrylCommentHint { margin-right: auto; color: #8b919c; font-size: 11.5px; white-space: nowrap; }
.cm-acrylCommentButton { appearance: none; padding: 4px 12px; border: 1px solid #3a3f4b; border-radius: 6px; background: transparent; color: inherit; cursor: pointer; font: inherit; }
.cm-acrylCommentButton:hover:not(:disabled) { border-color: #4d6bfe; }
.cm-acrylCommentButton[data-primary] { border-color: #4d6bfe; background: #4d6bfe; color: #fff; }
.cm-acrylCommentButton:disabled { opacity: 0.5; cursor: default; }
.cm-acrylCommentProblem { color: #f87171; font-size: 12px; }
.cm-acrylCommentNote { display: flex; align-items: flex-start; gap: 8px; border-left: 3px solid #4d6bfe; }
.cm-acrylCommentNote > svg { flex: none; margin-top: 2px; color: #8fa5ff; }
.cm-acrylCommentBody { flex: 1; min-width: 0; }
.cm-acrylCommentText { white-space: pre-wrap; overflow-wrap: anywhere; }
.cm-acrylCommentActions { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; margin-top: 6px; }
.cm-acrylCommentAction { appearance: none; padding: 2px 9px; border: 1px solid #3a3f4b; border-radius: 999px; background: transparent; color: #c3c8d2; cursor: pointer; font: 11.5px/1.5 ui-sans-serif, system-ui, sans-serif; }
.cm-acrylCommentAction:hover { border-color: #4d6bfe; color: #fff; }
.cm-acrylCommentDismiss { appearance: none; flex: none; width: 20px; height: 20px; padding: 0; border: 0; border-radius: 4px; background: transparent; color: #8b919c; cursor: pointer; font: 14px/1 ui-sans-serif, system-ui, sans-serif; }
.cm-acrylCommentDismiss:hover { background: rgb(255 255 255 / 8%); color: #d7dae0; }
.dshWorkspaceEditorStatus { color: var(--dsw-alias-label-secondary); }
.dshWorkspaceEditorStatus[data-kind="error"], .dshWorkspaceEditorStatus[data-kind="conflict"] { color: #f87171; }
.dshWorkspaceEditorStatus[data-kind="saved"] { color: #4ade80; }
.dshWorkspaceEditorButton { appearance: none; padding: 3px 14px; border: 1px solid color-mix(in srgb, var(--dsw-alias-label-primary) 30%, transparent); border-radius: 999px; background: transparent; color: var(--dsw-alias-label-primary); cursor: pointer; font: 600 11px/1.4 ui-sans-serif, system-ui, sans-serif; }
.dshWorkspaceEditorButton:hover:not(:disabled) { border-color: #4d6bfe; color: #4d6bfe; }
.dshWorkspaceEditorButton:disabled { opacity: .5; cursor: default; }
.dshWorkspaceEditorBanner { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; padding: 6px 10px; background: color-mix(in srgb, #f5b942 16%, transparent); border-bottom: 1px solid var(--dsw-alias-border-l1); font: 12px/1.4 ui-sans-serif, system-ui, sans-serif; color: var(--dsw-alias-label-primary); }
.dshWorkspaceEditorBanner button { appearance: none; padding: 2px 10px; border: 1px solid var(--dsw-alias-border-l1); border-radius: 999px; background: transparent; color: var(--dsw-alias-label-primary); cursor: pointer; font: 11px/1.4 ui-sans-serif, system-ui, sans-serif; }
.dshWorkspaceCodeEditor { flex: 1; min-height: 0; min-width: 0; overflow: hidden; }
.dshWorkspaceCodeEditor .cm-editor { height: 100%; }
.dshWorkspaceChangeItem { display: flex; align-items: center; }
.dshWorkspaceChangeItem > .dshWorkspaceChange { flex: 1; min-width: 0; }
.dshWorkspaceChangeStage { appearance: none; flex: none; width: 22px; height: 22px; margin: 0 4px 0 8px; border: 1px solid var(--dsw-alias-border-l1); border-radius: 6px; background: transparent; color: var(--dsw-alias-label-secondary); cursor: pointer; font: 600 14px/1 ui-sans-serif, system-ui, sans-serif; }
.dshWorkspaceChangeStage:hover:not(:disabled) { border-color: #4d6bfe; color: #4d6bfe; }
.dshWorkspaceChangeStage:disabled, .dshWorkspaceChangesAll:disabled { opacity: .5; cursor: default; }
.dshWorkspaceChangesAll { appearance: none; margin-right: 4px; padding: 2px 10px; border: 1px solid var(--dsw-alias-border-l1); border-radius: 999px; background: transparent; color: var(--dsw-alias-label-secondary); cursor: pointer; font: 11px/1.5 ui-sans-serif, system-ui, sans-serif; }
.dshWorkspaceChangesAll:hover:not(:disabled) { border-color: #4d6bfe; color: #4d6bfe; }
.dshWorkspaceCommit { display: flex; flex-direction: column; gap: 6px; margin: 8px; padding: 8px; border: 1px solid var(--dsw-alias-border-l1); border-radius: 8px; }
.dshWorkspaceCommit textarea { resize: vertical; padding: 6px 8px; border: 1px solid var(--dsw-alias-border-l1); border-radius: 6px; background: transparent; color: var(--dsw-alias-label-primary); font: 12px/1.4 ui-sans-serif, system-ui, sans-serif; }
.dshWorkspaceCommit textarea:focus { outline: 2px solid #4d6bfe; outline-offset: -1px; }
.dshWorkspaceCommitButton { appearance: none; padding: 5px 12px; border: 1px solid #4d6bfe; border-radius: 999px; background: #4d6bfe; color: #fff; cursor: pointer; font: 600 12px/1.4 ui-sans-serif, system-ui, sans-serif; }
.dshWorkspaceCommitButton:disabled { opacity: .45; cursor: default; }
.dshWorkspaceCommitOk { margin: 0; color: #4ade80; font: 12px/1.4 ui-sans-serif, system-ui, sans-serif; overflow-wrap: anywhere; }
.dshWorkspaceChangesTotals { font-size: 11px; font-weight: 600; }
.dshWorkspaceChangesTotals [data-kind="add"] { color: #34d399; }
.dshWorkspaceChangesTotals [data-kind="remove"] { color: #f87171; }
.dshWorkspaceWorktreeAgents { display: inline-flex; align-items: center; gap: 3px; flex: none; margin-left: auto; padding-left: 6px; }
.dshWorkspaceWorktreeAgents .dshWorkspaceAgentIcon { width: 14px; height: 14px; border-radius: 4px; font-size: 8.5px; }
.dshWorkspaceWorktreeMore { color: var(--dsw-alias-label-secondary); font-size: 10px; }
.dshWorkspaceChangesMeta { color: var(--dsw-alias-label-secondary); font-size: 11px; }
.dshWorkspaceChangesRefresh { appearance: none; width: 24px; height: 24px; border: 0; border-radius: 6px; background: transparent; color: var(--dsw-alias-label-secondary); cursor: pointer; font-size: 14px; }
.dshWorkspaceChangesRefresh:hover { background: var(--dsw-alias-fill-hover, rgb(255 255 255 / 8%)); color: var(--dsw-alias-label-primary); }
.dshWorkspaceChangesEmpty, .dshWorkspaceChangesError { margin: 0; padding: 12px; color: var(--dsw-alias-label-secondary); font-size: 12px; }
.dshWorkspaceChangesError { color: #fca5a5; }
.dshWorkspaceChangeList { list-style: none; margin: 0; padding: 4px 6px 12px; }
.dshWorkspaceChange { appearance: none; display: flex; align-items: center; gap: 8px; width: 100%; padding: 5px 6px; border: 0; border-radius: 6px; background: transparent; color: inherit; cursor: pointer; text-align: left; font: inherit; }
.dshWorkspaceChange:hover { background: var(--dsw-alias-fill-hover, rgb(255 255 255 / 8%)); }
.dshWorkspaceChangeCode { flex: none; width: 14px; font: 700 11px/1 ui-monospace, SFMono-Regular, Menlo, monospace; text-align: center; }
.dshWorkspaceChangeCode[data-code="M"] { color: #f5b942; }
.dshWorkspaceChangeCode[data-code="A"], .dshWorkspaceChangeCode[data-code="?"] { color: #4ade80; }
.dshWorkspaceChangeCode[data-code="D"], .dshWorkspaceChangeCode[data-code="U"] { color: #f87171; }
.dshWorkspaceChangeCode[data-code="R"] { color: #60a5fa; }
.dshWorkspaceChangePath { flex: 1; min-width: 0; display: flex; gap: 6px; align-items: baseline; overflow: hidden; }
.dshWorkspaceChangeName { flex: none; max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.dshWorkspaceChangeDir { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--dsw-alias-label-secondary); font-size: 11px; direction: rtl; text-align: left; }
.dshWorkspaceChangeStaged { flex: none; padding: 0 4px; border-radius: 4px; background: color-mix(in srgb, #4d6bfe 25%, transparent); color: #a5b4fc; font: 700 9px/14px ui-sans-serif, system-ui, sans-serif; }
.dshWorkspaceChangeStat { flex: none; color: var(--dsw-alias-label-secondary); font: 11px/1 ui-monospace, SFMono-Regular, Menlo, monospace; }
.dshWorkspaceChangeStat [data-kind="add"] { color: #4ade80; }
.dshWorkspaceChangeStat [data-kind="remove"] { color: #f87171; }
.dshWorkspaceGroup { display: flex; align-items: center; gap: 6px; flex: none; max-width: 200px; padding: 0 12px; border-right: 1px solid var(--dsw-alias-border-l2); color: #a5b4fc; font: 600 12px/1 ui-sans-serif, system-ui, sans-serif; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.dshWorkspaceGitDiff { display: flex; flex: 1; flex-direction: column; min-height: 0; min-width: 0; }
.dshWorkspaceGitDiffBar { display: flex; align-items: center; gap: 10px; padding: 6px 12px; border-bottom: 1px solid var(--dsw-alias-border-l2); font: 12px/1.4 ui-sans-serif, system-ui, sans-serif; }
.dshWorkspaceGitDiffFile { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--dsw-alias-label-primary); font-family: ui-monospace, SFMono-Regular, Menlo, monospace; }
.dshWorkspaceGitDiffCounts { flex: none; font: 12px/1 ui-monospace, SFMono-Regular, Menlo, monospace; }
.dshWorkspaceGitDiffCounts [data-kind="add"] { color: #4ade80; }
.dshWorkspaceGitDiffCounts [data-kind="remove"] { color: #f87171; }
.dshWorkspaceGitDiffRefresh { appearance: none; width: 24px; height: 24px; border: 0; border-radius: 6px; background: transparent; color: var(--dsw-alias-label-secondary); cursor: pointer; font-size: 14px; }
.dshWorkspaceGitDiffRefresh:hover { background: var(--dsw-alias-fill-hover, rgb(255 255 255 / 8%)); color: var(--dsw-alias-label-primary); }
.dshWorkspaceGitDiffBody { flex: 1; min-height: 0; overflow: auto; padding: 4px 0; font: 12px/1.55 ui-monospace, SFMono-Regular, Menlo, monospace; }
.dshWorkspaceGitDiffNote { margin: 0; padding: 10px 14px; color: var(--dsw-alias-label-secondary); font: 12px/1.5 ui-sans-serif, system-ui, sans-serif; }
.dshWorkspaceGitDiffNote[data-tone="error"] { color: #fca5a5; }
.dshWorkspaceGitDiffLine { display: flex; min-width: max-content; white-space: pre; }
.dshWorkspaceGitDiffLine[data-kind="add"] { background: color-mix(in srgb, #22c55e 14%, transparent); }
.dshWorkspaceGitDiffLine[data-kind="remove"] { background: color-mix(in srgb, #ef4444 14%, transparent); }
.dshWorkspaceGitDiffLine[data-kind="hunk"] { background: color-mix(in srgb, #4d6bfe 12%, transparent); color: #a5b4fc; }
.dshWorkspaceGitDiffLayout { display: inline-flex; flex: none; gap: 4px; }
.dshWorkspaceGitDiffLayout button { appearance: none; padding: 2px 10px; border: 1px solid transparent; border-radius: 999px; background: transparent; color: var(--dsw-alias-label-secondary); cursor: pointer; font: 11px/1.5 ui-sans-serif, system-ui, sans-serif; }
.dshWorkspaceGitDiffLayout button:hover { border-color: color-mix(in srgb, var(--dsw-alias-label-primary) 22%, transparent); }
.dshWorkspaceGitDiffLayout button[aria-pressed="true"] { border-color: color-mix(in srgb, var(--dsw-alias-label-primary) 34%, transparent); background: color-mix(in srgb, var(--dsw-alias-label-primary) 10%, transparent); color: var(--dsw-alias-label-primary); }
.dshWorkspaceGitDiffLine[data-selected], .dshWorkspaceGitDiffCell[data-selected] { outline: 1px solid #4d6bfe; outline-offset: -1px; background-image: linear-gradient(color-mix(in srgb, #4d6bfe 16%, transparent), color-mix(in srgb, #4d6bfe 16%, transparent)); }
.dshWorkspaceGitDiffPair { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); min-width: 0; }
.dshWorkspaceGitDiffCell { display: flex; min-width: 0; white-space: pre; overflow: hidden; border-right: 1px solid var(--dsw-alias-border-l1); }
.dshWorkspaceGitDiffCell:last-child { border-right: 0; }
.dshWorkspaceGitDiffCell[data-kind="add"] { background: color-mix(in srgb, #22c55e 14%, transparent); }
.dshWorkspaceGitDiffCell[data-kind="remove"] { background: color-mix(in srgb, #ef4444 14%, transparent); }
.dshWorkspaceGitDiffCell[data-kind="empty"] { background: color-mix(in srgb, var(--dsw-alias-label-primary) 4%, transparent); }
.dshWorkspaceGitDiffCell[data-kind="add"] .dshWorkspaceGitDiffText, .dshWorkspaceGitDiffCell[data-kind="add"] .dshWorkspaceGitDiffMarker { color: #86efac; }
.dshWorkspaceGitDiffCell[data-kind="remove"] .dshWorkspaceGitDiffText, .dshWorkspaceGitDiffCell[data-kind="remove"] .dshWorkspaceGitDiffMarker { color: #fca5a5; }
.dshWorkspaceGitDiffNo { flex: none; width: 4.5ch; padding-right: 1ch; text-align: right; color: var(--dsw-alias-label-secondary); opacity: .7; user-select: none; }
.dshWorkspaceGitDiffMarker { flex: none; width: 2ch; text-align: center; user-select: none; }
.dshWorkspaceGitDiffLine[data-kind="add"] .dshWorkspaceGitDiffMarker, .dshWorkspaceGitDiffLine[data-kind="add"] .dshWorkspaceGitDiffText { color: #86efac; }
.dshWorkspaceGitDiffLine[data-kind="remove"] .dshWorkspaceGitDiffMarker, .dshWorkspaceGitDiffLine[data-kind="remove"] .dshWorkspaceGitDiffText { color: #fca5a5; }
.dshWorkspaceGitDiffText { flex: 1; padding-right: 16px; }
.dshWorkspaceGitDiffAdd { flex: none; width: 20px; height: 18px; margin: 0; padding: 0; border: 0; background: transparent; color: transparent; font: 700 13px/18px ui-sans-serif, system-ui, sans-serif; text-align: center; cursor: pointer; }
.dshWorkspaceGitDiffLine:hover .dshWorkspaceGitDiffAdd { color: #a5b4fc; }
.dshWorkspaceGitDiffAdd:hover, .dshWorkspaceGitDiffAdd:focus-visible { background: #4d6bfe; color: #fff !important; border-radius: 4px; }
.dshWorkspaceGitDiffComposer { margin: 4px 12px 8px 36px; padding: 8px; border: 1px solid var(--dsw-alias-border-l2); border-radius: 8px; background: color-mix(in srgb, var(--dsw-alias-label-primary) 5%, transparent); font-family: ui-sans-serif, system-ui, sans-serif; white-space: normal; min-width: 0; max-width: 640px; }
.dshWorkspaceGitDiffComposer textarea { display: block; width: 100%; box-sizing: border-box; min-height: 56px; resize: vertical; padding: 6px 8px; border: 1px solid var(--dsw-alias-border-l2); border-radius: 6px; background: transparent; color: var(--dsw-alias-label-primary); font: 13px/1.4 ui-sans-serif, system-ui, sans-serif; }
.dshWorkspaceGitDiffComposerActions { display: flex; align-items: center; justify-content: flex-end; gap: 8px; margin-top: 6px; }
.dshWorkspaceGitDiffComposerActions button { appearance: none; padding: 4px 10px; border: 1px solid var(--dsw-alias-border-l2); border-radius: 6px; background: transparent; color: var(--dsw-alias-label-primary); cursor: pointer; font: 12px/1.3 ui-sans-serif, system-ui, sans-serif; }
.dshWorkspaceGitDiffComposerActions button[type="submit"] { border-color: #4d6bfe; background: #4d6bfe; color: #fff; }
.dshWorkspaceGitDiffComposerActions button:disabled { opacity: .5; cursor: default; }
.dshWorkspaceGitDiffComposerError { flex: 1; color: #fca5a5; font-size: 12px; }
.dshWorkspaceGitDiffSent { margin: 2px 12px 6px 36px; padding: 4px 8px; border-left: 2px solid #4ade80; color: var(--dsw-alias-label-secondary); font: 12px/1.4 ui-sans-serif, system-ui, sans-serif; white-space: normal; }
`

/** Install styles owned by one Workspace Client Fiber. */
export function installWorkspaceStyles(): () => void {
  const style = document.createElement('style')
  style.dataset.plugin = '@acryldev/workspace'
  style.textContent = xtermCss + WORKSPACE_STYLES
  document.head.appendChild(style)
  return () => { style.remove() }
}
