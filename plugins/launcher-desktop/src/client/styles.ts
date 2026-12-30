/** Styles for the ACRYL screen (the Control Center design, spec 050 `design/control-center.html`), installed for the plugin's lifetime. Colors come from the app's theme tokens. */

const STYLE_ID = 'acryl-launcher-desktop-styles'

const CSS = `
.acrylHome {
  --h-bg: var(--dsw-alias-bg-base, #fff); --h-surface: var(--dsw-alias-bg-l1, var(--h-bg)); --h-fill: var(--dsw-alias-fill-l1, rgba(127,127,127,.09)); --h-fill2: var(--dsw-alias-fill-l2, rgba(127,127,127,.16));
  --h-border: var(--dsw-alias-border-l1, rgba(127,127,127,.28)); --h-line: rgba(127,127,127,.35); --h-text: var(--dsw-alias-label-primary, #18181b); --h-dim: var(--dsw-alias-label-secondary, #62626b);
  --h-accent: #4d6bfe; --h-accent-dim: rgba(77,107,254,.16); --h-ok: #22a06b; --h-ok-dim: rgba(34,160,107,.16); --h-warn: #d99a1e; --h-warn-dim: rgba(217,154,30,.16); --h-cloud: #38a0d8; --h-danger: #f87171;
  position: fixed; inset: 0; z-index: 2147482000; display: grid; grid-template-columns: 220px minmax(0, 1fr); background: var(--h-bg); color: var(--h-text);
  font: 14px/22px -apple-system, system-ui, "Segoe UI", "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", "Helvetica Neue", Helvetica, Arial, sans-serif; }
.acrylHome[hidden] { display: none; }
.acrylHome * { box-sizing: border-box; }
.acrylHomeNav { display: flex; flex-direction: column; gap: 2px; padding: 40px 10px 14px; border-right: 1px solid var(--h-border); overflow-y: auto; -webkit-app-region: drag; }
.acrylHomeNav > * { -webkit-app-region: no-drag; }
.acrylHomeBrand { padding: 0 10px 14px; font-weight: 600; font-size: 18px; line-height: 24px; -webkit-app-region: drag; }
.acrylHomeNavItem { display: flex; justify-content: space-between; align-items: center; height: 32px; padding: 0 10px; border: 0; border-radius: 8px; background: none; color: var(--h-dim); font: inherit; text-align: left; cursor: pointer; }
.acrylHomeNavItem:hover { background: var(--h-fill); color: var(--h-text); }
.acrylHomeNavItem[aria-current="page"] { background: var(--h-accent-dim); color: var(--h-accent); font-weight: 600; }
.acrylHomeNavItem:focus-visible, .acrylHomeBtn:focus-visible, .acrylHomeApp:focus-visible, .acrylHomeChip:focus-visible { outline: 2px solid var(--h-accent); outline-offset: 1px; }
.acrylHomeCount { color: var(--h-dim); font-size: 12px; }
.acrylHomeSep { height: 1px; margin: 8px 6px; background: var(--h-border); }
.acrylHomeMain { display: block; min-width: 0; padding: 40px 32px 32px; overflow-y: auto; }
.acrylHomeMain > * { max-width: 1320px; margin-inline: 0; }
.acrylHomeMain > * + * { margin-top: 20px; }
.acrylHomeTop { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
.acrylHomeSearch, .acrylHomeInput { height: 36px; padding: 0 12px; border: 1px solid var(--h-border); border-radius: 10px; background: var(--h-fill); color: inherit; font: inherit; }
.acrylHomeSearch { flex: 1 1 240px; min-width: 0; }
.acrylHomeSection { display: flex; flex-direction: column; gap: 10px; }
.acrylHomeForm > .acrylHomeSearch { flex: none; max-width: 420px; }
.acrylHomeSearch:focus, .acrylHomeInput:focus { outline: 0; border-color: var(--h-accent); }
.acrylHomeInput[data-mono] { font: 13px ui-monospace, "SF Mono", Menlo, Consolas, monospace; }
.acrylHomeBtn { display: inline-flex; align-items: center; justify-content: center; height: 28px; padding: 0 12px; border: 1px solid var(--h-line); border-radius: 99px; background: transparent; color: inherit; font: 600 12px/1 inherit; white-space: nowrap; cursor: pointer; }
.acrylHomeBtn:hover:not(:disabled) { border-color: var(--h-accent); color: var(--h-accent); }
.acrylHomeBtn:disabled { opacity: .45; cursor: default; }
.acrylHomeBtn[data-primary] { border-color: var(--h-accent); background: var(--h-accent); color: #fff; }
.acrylHomeBtn[data-primary]:hover:not(:disabled) { color: #fff; opacity: .9; }
.acrylHomeBtn[data-small] { height: 24px; padding: 0 10px; }
.acrylHomeChips { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; }
.acrylHomeChip { height: 24px; padding: 0 11px; border: 1px solid var(--h-line); border-radius: 99px; background: none; color: var(--h-dim); font: 600 12px/1 inherit; cursor: pointer; }
.acrylHomeChip:hover:not(:disabled) { color: var(--h-text); border-color: var(--h-accent); }
.acrylHomeChip[aria-pressed="true"] { border-color: var(--h-accent); background: var(--h-accent-dim); color: var(--h-accent); }
.acrylHomeChip:disabled { opacity: .5; cursor: default; }
.acrylHomeTiles { display: grid; gap: 10px; grid-template-columns: repeat(auto-fit, minmax(160px, 1fr)); }
.acrylHomeTile { padding: 14px 16px; border: 1px solid var(--h-border); border-radius: 12px; background: var(--h-surface); }
.acrylHomeTile b { display: block; font-size: 22px; line-height: 28px; font-weight: 600; }
.acrylHomeTile span { color: var(--h-dim); font-size: 12px; }
.acrylHomeTile[data-tone="ok"] b { color: var(--h-ok); }
.acrylHomeTile[data-tone="warn"] b { color: var(--h-warn); }
.acrylHomeTile[data-tone="cloud"] b { color: var(--h-cloud); }
.acrylHomeGroup { color: var(--h-dim); font-size: 11px; font-weight: 600; letter-spacing: .08em; text-transform: uppercase; }
.acrylHomeApps, .acrylHomeCards { display: grid; gap: 12px; grid-template-columns: repeat(auto-fill, minmax(300px, 1fr)); }
.acrylHomeApp { display: flex; flex-direction: column; gap: 10px; min-width: 0; padding: 14px 16px; border: 1px solid var(--h-border); border-radius: 12px; background: var(--h-surface); color: inherit; font: inherit; text-align: left; }
button.acrylHomeApp { cursor: pointer; }
.acrylHomeApp:hover, .acrylHomeApp[aria-pressed="true"] { border-color: var(--h-line); }
.acrylHomeApp[aria-pressed="true"] { box-shadow: 0 0 0 1px var(--h-accent); border-color: var(--h-accent); }
.acrylHomeHead { display: flex; gap: 12px; align-items: center; min-width: 0; }
.acrylHomeHeadLink { padding: 0; border: 0; background: none; color: inherit; font: inherit; text-align: left; cursor: pointer; }
.acrylHomeHeadLink:hover .acrylHomeName { text-decoration: underline; }
.acrylHomeHeadLink:focus-visible { outline: 2px solid var(--h-accent); outline-offset: 2px; border-radius: 6px; }
.acrylHomeIcon { display: grid; flex: none; place-items: center; width: 32px; height: 32px; border-radius: 8px; color: #fff; font-weight: 600; font-size: 14px; }
.acrylHomeName { font-weight: 600; overflow-wrap: anywhere; }
.acrylHomeMeta { color: var(--h-dim); font: 12px/18px ui-monospace, "SF Mono", Menlo, Consolas, monospace; overflow-wrap: anywhere; }
.acrylHomeDesc { margin: 0; color: var(--h-dim); font-size: 13px; line-height: 20px; display: -webkit-box; -webkit-line-clamp: 3; -webkit-box-orient: vertical; overflow: hidden; }
.acrylHomeRow { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; min-height: 20px; }
.acrylHomeCardFoot { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-top: auto; }
.acrylHomeCardFoot[data-wrap] { flex-wrap: wrap; justify-content: flex-start; }
.acrylHomePill { max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.acrylHomeStore { display: grid; grid-template-columns: minmax(150px, 210px) minmax(0, 1fr); gap: 20px; align-items: start; }
.acrylHomeStoreCats { display: flex; flex-direction: column; gap: 2px; position: sticky; top: 0; max-height: calc(100vh - 140px); overflow-y: auto; }
.acrylHomeStoreCats .acrylHomeNavItem { height: auto; min-height: 30px; padding: 5px 10px; gap: 8px; }
.acrylHomeStoreCats .acrylHomeNavItem[aria-pressed="true"] { background: var(--h-fill); color: var(--h-text); }
/* A domain or subcategory with no plugin yet stays listed and clickable, a little dimmer (spec 053). */
.acrylHomeStoreCats .acrylHomeNavItem[data-empty], .acrylHomeChip[data-empty] { opacity: .55; }
.acrylHomeStoreCats .acrylHomeNavItem[data-empty][aria-pressed="true"], .acrylHomeChip[data-empty][aria-pressed="true"] { opacity: 1; }
.acrylHomeStoreMain { display: flex; flex-direction: column; gap: 14px; min-width: 0; }
@media (max-width: 760px) { .acrylHomeStore { grid-template-columns: minmax(0, 1fr); } .acrylHomeStoreCats { position: static; max-height: 220px; } }
.acrylHomeState { display: inline-flex; gap: 6px; align-items: center; font-size: 12px; color: var(--h-dim); }
.acrylHomeState[data-state="running"], .acrylHomeState[data-state="starting"] { color: var(--h-ok); }
.acrylHomeState[data-state="missing"] { color: var(--h-warn); }
.acrylHomeState i { width: 7px; height: 7px; border-radius: 50%; background: #71717a; }
.acrylHomeState[data-state="running"] i, .acrylHomeState[data-state="starting"] i { background: var(--h-ok); }
.acrylHomeState[data-state="missing"] i { background: var(--h-warn); }
.acrylHomePill { display: inline-flex; align-items: center; height: 20px; padding: 0 8px; border-radius: 99px; background: var(--h-accent-dim); color: var(--h-accent); font-size: 11px; font-weight: 600; }
.acrylHomePill[data-kind="agent"] { background: var(--h-warn-dim); color: var(--h-warn); }
.acrylHomePill[data-kind="off"] { background: var(--h-fill); color: var(--h-dim); }
.acrylHomePill[data-kind="live"] { background: var(--h-ok-dim); color: var(--h-ok); }
.acrylHomeSrOnly { position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px; overflow: hidden; clip: rect(0, 0, 0, 0); white-space: nowrap; border: 0; }
.acrylHomeShareWarn { display: flex; gap: 10px; align-items: flex-start; padding: 11px 12px; border: 1px solid var(--h-warn); border-radius: 10px; background: var(--h-warn-dim); color: var(--h-text); font-size: 13px; line-height: 20px; }
.acrylHomeShareWarn > span:first-child { flex: none; display: grid; place-items: center; width: 18px; height: 18px; margin-top: 1px; border-radius: 50%; background: var(--h-warn); color: #111; font: 700 12px/1 inherit; }
.acrylHomeShareWarn b { display: block; font-weight: 600; }
.acrylHomeShareWarn div > span { display: block; margin-top: 2px; }
.acrylHomeShareList { margin: 0; padding-left: 18px; display: flex; flex-direction: column; gap: 4px; font-size: 13px; line-height: 20px; max-width: 72ch; }
.acrylHomeShareRoutes { margin: 0; }
.acrylHomeShareRoutes summary { cursor: pointer; color: var(--h-dim); font-size: 12px; font-weight: 600; }
.acrylHomeShareRoutes[open] summary { margin-bottom: 8px; }
.acrylHomeRoutes { display: flex; flex-direction: column; border: 1px solid var(--h-border); border-radius: 10px; overflow: hidden; background: var(--h-bg); }
.acrylHomeRoute { display: grid; grid-template-columns: 64px minmax(0, 1fr) auto; gap: 10px; align-items: center; padding: 8px 12px; border-top: 1px solid var(--h-border); }
.acrylHomeRoute:first-child { border-top: 0; }
.acrylHomeMethod { display: inline-flex; justify-content: center; align-items: center; height: 20px; padding: 0 6px; border-radius: 5px; background: var(--h-fill); color: var(--h-dim); font: 600 10px/1 ui-monospace, "SF Mono", Menlo, Consolas, monospace; letter-spacing: .03em; }
.acrylHomeRoutePath { font: 12.5px/20px ui-monospace, "SF Mono", Menlo, Consolas, monospace; overflow-wrap: anywhere; }
.acrylHomeShareAddr { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; padding: 10px 12px; border: 1px solid var(--h-border); border-radius: 10px; background: var(--h-bg); }
.acrylHomeShareAddr code { flex: 1 1 220px; min-width: 0; font: 600 13px/20px ui-monospace, "SF Mono", Menlo, Consolas, monospace; overflow-wrap: anywhere; }
.acrylHomeShareAddr .acrylHomeActs { gap: 6px; }
.acrylHomeCode { font: 600 26px/34px ui-monospace, "SF Mono", Menlo, Consolas, monospace; letter-spacing: .14em; padding: 10px 14px; border: 1px solid var(--h-border); border-radius: 10px; background: var(--h-bg); align-self: flex-start; }
.acrylHomeWait { display: inline-flex; align-items: center; gap: 8px; color: var(--h-dim); font-size: 13px; }
.acrylHomeWait i { width: 7px; height: 7px; border-radius: 50%; background: var(--h-accent); }
.acrylHomeShareMsg { display: flex; gap: 10px; align-items: flex-start; padding: 11px 12px; border: 1px solid var(--h-border); border-radius: 10px; background: var(--h-bg); color: var(--h-text); font-size: 13px; line-height: 20px; }
.acrylHomeShareMsg b { display: block; font-weight: 600; }
.acrylHomePanel { display: flex; flex-direction: column; gap: 14px; padding: 18px; border: 1px solid var(--h-border); border-radius: 12px; background: var(--h-surface); }
.acrylHomePanel.acrylHomeForm { max-width: 680px; }
.acrylHomePanelTop { display: flex; flex-wrap: wrap; gap: 10px; align-items: center; justify-content: space-between; }
.acrylHomePanelTop h3 { margin: 0; font-size: 16px; line-height: 24px; font-weight: 600; }
.acrylHomeActs { display: flex; flex-wrap: wrap; gap: 8px; }
.acrylHomeKv { display: grid; grid-template-columns: 100px minmax(0, 1fr); gap: 6px 14px; margin: 0; font-size: 13px; }
.acrylHomeKv dt { color: var(--h-dim); }
.acrylHomeKv dd { margin: 0; font: 12.5px/20px ui-monospace, "SF Mono", Menlo, Consolas, monospace; overflow-wrap: anywhere; }
.acrylHomeList { display: flex; flex-direction: column; border: 1px solid var(--h-border); border-radius: 12px; overflow: hidden; }
.acrylHomeItem { display: grid; grid-template-columns: 32px minmax(0, 1fr) auto; gap: 12px; align-items: center; padding: 12px 16px; border-top: 1px solid var(--h-border); background: var(--h-surface); }
.acrylHomeItem:first-child { border-top: 0; }
.acrylHomeItem small { display: block; color: var(--h-dim); font-size: 12px; overflow-wrap: anywhere; }
.acrylHomeNote { margin: 0; color: var(--h-dim); font-size: 13px; line-height: 20px; max-width: 72ch; }
.acrylHomeShareStep { margin: 10px 0 0; padding-top: 12px; border-top: 1px solid var(--h-line); font-size: 13.5px; line-height: 20px; font-weight: 600; }
.acrylHomeShareStep:first-of-type { margin-top: 0; padding-top: 0; border-top: 0; }
.acrylHomeNote[data-error] { color: var(--h-danger); }
.acrylHomeForm { display: flex; flex-direction: column; gap: 14px; }
.acrylHomeField { display: flex; flex-direction: column; gap: 6px; font-size: 13px; }
.acrylHomeField > span { color: var(--h-dim); font-weight: 600; }
.acrylHomeChoices { display: grid; gap: 8px; grid-template-columns: repeat(auto-fit, minmax(170px, 1fr)); }
.acrylHomeChoice { display: flex; gap: 10px; align-items: flex-start; padding: 10px 12px; border: 1px solid var(--h-border); border-radius: 10px; background: var(--h-fill); cursor: pointer; font-size: 13px; }
.acrylHomeChoice:has(input:checked) { border-color: var(--h-accent); background: var(--h-accent-dim); }
.acrylHomeChoice[data-disabled] { opacity: .5; cursor: default; }
.acrylHomeChoice small { display: block; color: var(--h-dim); font-size: 12px; line-height: 18px; }
.acrylHomeChoice input { margin-top: 3px; accent-color: var(--h-accent); }
.acrylHomeLog { margin: 8px 0 0; max-height: 220px; overflow: auto; padding: 8px 10px; border: 1px solid var(--h-border); background: var(--h-bg, transparent); color: var(--h-dim); font: 12px/18px ui-monospace, "SF Mono", Menlo, Consolas, monospace; white-space: pre-wrap; overflow-wrap: anywhere; }
.acrylHomeJob { max-width: 680px; padding: 12px 16px; border: 1px solid var(--h-border); border-radius: 12px; background: var(--h-surface); font-size: 13px; line-height: 20px; white-space: pre-wrap; overflow-wrap: anywhere; }
.acrylHomeBack { position: fixed; top: 6px; right: 76px; z-index: 2147482000; padding: 3px 10px; border: 1px solid var(--h-line, rgba(127,127,127,.35)); border-radius: 99px; background: var(--dsw-alias-bg-base, #fff); color: var(--dsw-alias-label-primary, #18181b); font: 600 12px -apple-system, system-ui, "Segoe UI", sans-serif; cursor: pointer; }
.acrylHomeBack:hover { border-color: #4d6bfe; color: #4d6bfe; }
/* The acryl.dev skin (spec 050 D12): the website's tokens (src/styles.css of acryldev.github.io, copied 2026-11-13, not read live) on the same markup. */
.acrylHome[data-skin="site"] { --h-bg: #171717; --h-text: #f7f7f5; --h-surface: #202020; --h-fill: #292929; --h-fill2: #333333; --h-dim: #b0b0ab; --h-border: rgba(255,255,255,.16); --h-line: rgba(255,255,255,.28);
  --h-accent: #f7f7f5; --h-accent-dim: rgba(247,247,245,.1); --h-invert: #171717; --h-grid: rgba(255,255,255,.05); --h-sans: 'Space Grotesk Variable', 'Space Grotesk', ui-sans-serif, system-ui, sans-serif; --h-mono: 'JetBrains Mono', ui-monospace, monospace;
  font-family: var(--h-sans); }
.acrylHome[data-skin="site"][data-tone="light"] { --h-bg: #ffffff; --h-text: #171717; --h-surface: #ffffff; --h-fill: #f4f4f2; --h-fill2: #e9e9e6; --h-dim: #70706c; --h-border: #ddddda; --h-line: #bdbdb8; --h-accent: #171717; --h-accent-dim: rgba(23,23,23,.08); --h-invert: #ffffff; --h-grid: rgba(23,23,23,.06); }
.acrylHome[data-skin="site"] :is(.acrylHomeBtn, .acrylHomeChip, .acrylHomeNavItem, .acrylHomeGroup, .acrylHomePill, .acrylHomeCount, .acrylHomeMeta, .acrylHomeField > span, .acrylHomeTile span, .acrylHomeInput[data-mono]) { font-family: var(--h-mono); }
.acrylHome[data-skin="site"] :is(.acrylHomeBtn, .acrylHomeChip, .acrylHomeNavItem, .acrylHomeGroup, .acrylHomePill, .acrylHomeField > span) { text-transform: uppercase; letter-spacing: .11em; }
.acrylHome[data-skin="site"] :is(.acrylHomeNav, .acrylHomeMain, .acrylHomeApp, .acrylHomeTile, .acrylHomePanel, .acrylHomeList, .acrylHomeJob, .acrylHomeChoice, .acrylHomeIcon, .acrylHomeInput, .acrylHomeSearch, .acrylHomeBtn, .acrylHomeChip, .acrylHomeNavItem, .acrylHomePill) { border-radius: 0; }
.acrylHome[data-skin="site"] .acrylHomeMain { background-image: linear-gradient(to right, var(--h-grid) 1px, transparent 1px), linear-gradient(to bottom, var(--h-grid) 1px, transparent 1px); background-size: 64px 64px; background-position: -1px -1px; }
.acrylHome[data-skin="site"] .acrylHomeBrand { font-size: 12px; font-weight: 650; letter-spacing: .31em; text-transform: uppercase; }
.acrylHome[data-skin="site"] .acrylHomeNavItem { height: 34px; font-size: 10px; letter-spacing: .1em; border-left: 2px solid transparent; }
.acrylHome[data-skin="site"] .acrylHomeStoreCats .acrylHomeNavItem[aria-pressed="true"] { border-left-color: var(--h-text); background: var(--h-fill); color: var(--h-text); font-weight: 500; }
.acrylHome[data-skin="site"] .acrylHomeNavItem[aria-current="page"] { border-left-color: var(--h-text); background: var(--h-fill); color: var(--h-text); font-weight: 500; }
.acrylHome[data-skin="site"] .acrylHomeBtn { height: 34px; padding: 0 14px; border: 1px solid var(--h-border); background: transparent; color: var(--h-text); font-size: 9px; font-weight: 500; transition: background .16s ease, color .16s ease, border-color .16s ease; }
.acrylHome[data-skin="site"] .acrylHomeBtn:hover:not(:disabled) { border-color: var(--h-text); background: transparent; color: var(--h-text); }
.acrylHome[data-skin="site"] .acrylHomeBtn[data-small] { height: 28px; padding: 0 10px; font-size: 9px; }
.acrylHome[data-skin="site"] .acrylHomeBtn[data-primary] { border-color: var(--h-text); background: var(--h-text); color: var(--h-invert); }
.acrylHome[data-skin="site"] .acrylHomeBtn[data-primary]:hover:not(:disabled) { background: var(--h-bg); color: var(--h-text); opacity: 1; }
.acrylHome[data-skin="site"] .acrylHomeChip { height: 26px; padding: 0 12px; font-size: 9px; }
.acrylHome[data-skin="site"] .acrylHomeChip[aria-pressed="true"] { border-color: var(--h-text); background: var(--h-text); color: var(--h-invert); }
.acrylHome[data-skin="site"] .acrylHomeChip:hover:not(:disabled) { border-color: var(--h-text); }
.acrylHome[data-skin="site"] :is(.acrylHomeSearch, .acrylHomeInput) { background: var(--h-bg); font-family: var(--h-sans); }
.acrylHome[data-skin="site"] .acrylHomeInput[data-mono] { font-family: var(--h-mono); font-size: 12px; }
.acrylHome[data-skin="site"] :is(.acrylHomeSearch, .acrylHomeInput):focus { border-color: var(--h-text); }
.acrylHome[data-skin="site"] :is(.acrylHomeApp, .acrylHomeTile, .acrylHomePanel, .acrylHomeJob, .acrylHomeItem) { background: var(--h-surface); }
.acrylHome[data-skin="site"] .acrylHomeApp[aria-pressed="true"] { box-shadow: none; border-color: var(--h-text); }
.acrylHome[data-skin="site"] .acrylHomeApp:hover { border-color: var(--h-line); }
.acrylHome[data-skin="site"] .acrylHomeTile b { font-size: 26px; font-weight: 500; }
.acrylHome[data-skin="site"] .acrylHomeTile span { font-size: 10px; letter-spacing: .1em; text-transform: uppercase; }
.acrylHome[data-skin="site"] .acrylHomeGroup { font-size: 10px; font-weight: 500; letter-spacing: .16em; }
.acrylHome[data-skin="site"] .acrylHomePill { height: 20px; border: 1px solid var(--h-border); background: transparent; color: var(--h-dim); font-size: 9px; }
.acrylHome[data-skin="site"] .acrylHomePill[data-kind="agent"] { border-color: var(--h-warn); color: var(--h-warn); }
.acrylHome[data-skin="site"] .acrylHomeChoice:has(input:checked) { border-color: var(--h-text); background: var(--h-fill); }
.acrylHome[data-skin="site"] .acrylHomeChoice input { accent-color: var(--h-text); }
.acrylHome[data-skin="site"] .acrylHomePanelTop h3 { font-weight: 500; letter-spacing: -.01em; }
.acrylHome[data-skin="site"] .acrylHomeIcon { font-family: var(--h-mono); font-weight: 500; }
/* The sidebar collapsed to a rail: a letter for each place, never gone. */
.acrylHomeGlyph { display: none; flex: none; width: 24px; height: 24px; place-items: center; border-radius: 7px; background: var(--h-fill2); font-size: 12px; font-weight: 600; }
.acrylHomeBrand { display: flex; align-items: center; justify-content: space-between; gap: 6px; }
.acrylHomeRailToggle { padding: 0 6px; border: 0; border-radius: 6px; background: none; color: var(--h-dim); font: 600 14px/22px inherit; cursor: pointer; }
.acrylHomeRailToggle:hover { background: var(--h-fill); color: var(--h-text); }
.acrylHome[data-nav="rail"] { grid-template-columns: 60px minmax(0, 1fr); }
.acrylHome[data-nav="rail"] .acrylHomeNav { padding-inline: 8px; }
.acrylHome[data-nav="rail"] .acrylHomeBrand { flex-direction: column; padding: 0 0 12px; }
.acrylHome[data-nav="rail"] .acrylHomeBrand .acrylHomeLabel, .acrylHome[data-nav="rail"] .acrylHomeNavItem .acrylHomeLabel, .acrylHome[data-nav="rail"] .acrylHomeNavItem .acrylHomeCount { display: none; }
.acrylHome[data-nav="rail"] .acrylHomeGlyph { display: grid; }
.acrylHome[data-nav="rail"] .acrylHomeNavItem { justify-content: center; padding: 0; }
.acrylHome[data-nav="rail"] .acrylHomeSep { margin-inline: 4px; }
/* A desktop window beside the chat panel keeps the whole sidebar (its default 1100px leaves this pane about 690px); a narrower pane keeps it on the left as the
   rail; only a phone-width pane stacks it on top. */
@media (max-width: 760px) { .acrylHomeMain { padding: 20px 16px; } }
@media (min-width: 481px) and (max-width: 600px) { .acrylHome { grid-template-columns: 60px minmax(0, 1fr); } .acrylHomeNav { padding-inline: 8px; } .acrylHomeBrand { flex-direction: column; padding: 0 0 12px; } .acrylHomeBrand .acrylHomeLabel, .acrylHomeNavItem .acrylHomeLabel, .acrylHomeNavItem .acrylHomeCount, .acrylHomeRailToggle { display: none; } .acrylHomeGlyph { display: grid; } .acrylHomeNavItem { justify-content: center; padding: 0; } .acrylHomeSep { margin-inline: 4px; } .acrylHomeMain { padding: 20px 16px; } }
@media (max-width: 480px) { .acrylHome { grid-template-columns: 1fr; grid-template-rows: auto 1fr; } .acrylHomeNav { flex-direction: row; flex-wrap: wrap; padding-top: 14px; border-right: 0; border-bottom: 1px solid var(--h-border); } .acrylHomeBrand, .acrylHomeSep { display: none; } .acrylHomeMain { padding: 20px 16px; } .acrylHomeRoute { grid-template-columns: 56px minmax(0, 1fr); } .acrylHomeRoute .acrylHomePill { grid-column: 2; justify-self: start; } }
.acrylUpdates { display: grid; gap: 10px; padding: 4px 0 24px; color: var(--dsw-alias-label-primary); font: 13px/1.5 ui-sans-serif, system-ui, sans-serif; }
.acrylUpdates h3 { margin: 0; font: 600 15px/1.3 ui-sans-serif, system-ui, sans-serif; }
.acrylUpdates p { margin: 0; color: var(--dsw-alias-label-secondary, inherit); }
.acrylUpdates pre { margin: 0; max-height: 160px; overflow: auto; padding: 8px; border-radius: 6px; background: var(--dsw-alias-bg-l2, rgba(127,127,127,.12)); font: 12px/1.45 ui-monospace, monospace; white-space: pre-wrap; }
.acrylUpdatesActions { display: flex; align-items: center; gap: 12px; flex-wrap: wrap; }
.acrylUpdatesButton { padding: 6px 14px; border: 1px solid var(--dsw-alias-border-l1); border-radius: 8px; background: transparent; color: inherit; cursor: pointer; font: inherit; }
.acrylUpdatesButton[data-primary] { border-color: #4d6bfe; background: #4d6bfe; color: #fff; }
.acrylUpdatesButton:hover:not(:disabled):not([data-primary]) { border-color: #4d6bfe; color: #4d6bfe; }
.acrylUpdatesButton:disabled { opacity: 0.55; cursor: default; }
`

/** @returns disposer, for one owning `ctx.effect`. */
export function installLauncherStyles(): () => void {
  const style = document.createElement('style')
  style.id = STYLE_ID
  style.textContent = CSS
  document.head.appendChild(style)
  return () => { style.remove() }
}
