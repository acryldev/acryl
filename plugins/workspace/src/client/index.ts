// `ctx.slots`'s `Context` augmentation lives in `dsh-client-ui-renderer` (split out of
// `dsh-client-ui-slots`'s pure core). Importing a real type from it (rather than an empty
// `import type {}`, which some compilations drop entirely) reliably pulls its ambient
// `declare module` augmentation into this program even though nothing here holds a value of it.
import '@deepseek-ai/dsh-client-ui-renderer/client'
import '@deepseek-ai/dsh-client-ui-session/client'
import type { Context as ClientContext } from '@deepseek-ai/cordis'
// Pulls the shell's slot declarations (`desktop.main`, `desktop.sidebar`, `rightbar`, ...) and the `ctx.layout`
// augmentation into every program that imports this package's types. Plain side-effect import, not
// `import type {}`, for the same reason as the two imports above: this package has no runtime exports, so an
// empty `import type {}` is erased under `verbatimModuleSyntax` and the augmentation never reaches consumers.
import '@acryldev/app-shell/client'
import { applyAdvancedShell, resolveShellEnvironment } from '@acryldev/app-shell/client'
import { dockShellHooks } from './dock/dock-hooks.tsx'
import { createAgentBridge } from './sessions/agent-bridge.ts'
import { ChatSelection } from './chat/chat-selection.ts'
import type { MainViewNavigation } from './sessions/main-session.ts'
import { ModelConnectControl, type ModelCredentialsPort, type ModelLlmPort, type ModelSessionPort } from './models/model-connect.ts'
import { openSettingsSection, setSettingsPanelOpener, startOpenSettingsListener } from './settings/open-settings.ts'
import { createWorkspaceFilesApi } from './files/files-api.ts'
import { filesTabPlugin } from './files/files-tab.ts'
import { changesTabPlugin } from './changes/changes-tab.ts'
import { checksTabPlugin } from './checks/checks-tab.ts'
import { parseSavedThreads, REVIEW_STORAGE_KEY, ReviewStore, startReviewPersistence } from './review/review-store.ts'
import { reviewTabPlugin } from './review/review-tab.ts'
import { COMMENTS_STORAGE_KEY, CommentStore, parseSavedComments, startCommentPersistence } from './comments/comment-store.ts'
import { commentsTabPlugin } from './comments/comments-tab.ts'
import { listTerminalTargets } from './comments/terminal-targets.ts'
import { browserClipboard } from './comments/use-comments.ts'
import { WorkspaceState } from './canvas/state.ts'
import { GLOBAL_GROUP, WorkspaceGroups } from './canvas/groups.ts'
import { frameSessionBannerFrom, probeAdmittedSession } from './connection/session-banner.ts'
import { browserStorage, parseSavedWorkspace, STORAGE_KEY } from './canvas/persistence.ts'
import { startWorkspacePersistence } from './canvas/persist.ts'
import { createWebFolderPicker } from './projects/web-folder-picker.ts'
import { createProjectRegistryApi, followProjectRegistry } from './projects/registry-api.ts'
import { followShownWorkspace } from './projects/shown-workspace.ts'
import { createBriefApi } from './shared-context/brief-api.ts'
import { briefTabType } from './shared-context/BriefTab.tsx'
import { adoptLegacyProjects, ProjectRegistryState } from './projects/registry-state.ts'
import { createProjectsControl, desktopDirectorySeams } from './projects/projects-control.ts'
import { createWorkspaceGitApi } from './git/git-api.ts'
import { ProjectsSidebar } from './projects/ProjectsSidebar.tsx'
import { createUpstreamPanels, type PanelSlotRegistry } from './projects/upstream-panels.ts'
import { DEFAULT_WORKSPACE_CAPABILITIES, loadWorkspaceCapabilities } from './capabilities/capabilities-api.ts'
import { createWorkspaceAgentsApi } from './agents/agents-api.ts'
import { agentsSettingsPlugin } from './agents/agents-settings-plugin.ts'
import { settingsSharedPlugin } from './settings/section-plugin.ts'
import { PaletteConfigState } from './palette/palette-config.ts'
import { paletteSettingsPlugin } from './palette/palette-settings-plugin.ts'
import { createAgentStatusApi } from './status/agent-status-api.ts'
import { AgentStatusState } from './status/agent-status-state.ts'
import { createTerminalStack } from './dock/terminal-stack.ts'
import { WorkspaceTabRegistry } from './tabs/registry/tab-registry.ts'
import { provideWorkspaceTabs } from './tabs/registry/provide.ts'
import { TabTypesState } from './tabs/tab-types-state.ts'
import { tabsSettingsPlugin } from './tabs/tabs-settings-plugin.ts'
import { AgentsState } from './agents/agents-state.ts'
import { createBrowserNoticePort } from './notifications/system-notice.ts'
import { ToastState } from './notifications/toast-state.ts'
import { startShellPolling } from './worktrees/shell-polling.ts'
import { WorkspaceShellState } from './worktrees/shell-state.ts'
import { installWorkspaceStyles } from './styles.ts'
import { WorkspaceCanvas } from './canvas/WorkspaceCanvas.tsx'

/**
 * Slot priority for the Workspace canvas. Lower renders. The older `acryl-development-canvas`
 * market plugin registers `desktop.main` at 0, and a single slot throws on a second registration at
 * the same priority, which failed this whole plugin. -1 shadows it deliberately: the Workspace is
 * its successor, and disabling either plugin leaves the other working.
 */
export const WORKSPACE_MAIN_PRIORITY = -1

export const name = 'acryl-workspace-client'
// `theme` is read by the shell's theme presenter; Cordis rejects reading a service a plugin did not declare.
export const inject = ['slots', 'theme']

/**
 * The ACRYL shell and workspace, identical on Web and Desktop. In the advanced shell this plugin owns the
 * frame (`shell/`) and contributes the tile canvas to `desktop.main` and the Chats | Projects left pane to
 * `desktop.sidebar`, ahead of the defaults (priority 100; lower wins for a `single` slot). Desktop's
 * compatibility mode keeps the stock frame, so only the right-panel tabs are registered there. One shell
 * state feeds every pane and is refreshed by one owned polling effect.
 */
export function apply(ctx: ClientContext): void {
  const environment = resolveShellEnvironment(window.location.hash)
  const advanced = environment.mode === 'advanced'
  const gitApi = createWorkspaceGitApi()
  const filesApi = createWorkspaceFilesApi()
  // Restore what a previous run saved, then keep saving. Bad or missing data simply means a fresh start.
  const storage = browserStorage()
  const saved = parseSavedWorkspace(storage?.getItem(STORAGE_KEY) ?? null)
  const shell = new WorkspaceShellState(gitApi, saved?.forgottenRoots, saved?.dismissedChats)
  // What the Host composition offers (the DSH chat may be off). Everything that depends on it is registered once it is known; until then the
  // page shows the stock frame for the instant it takes, and an unreachable Host means "everything", as before.
  let capabilities = DEFAULT_WORKSPACE_CAPABILITIES
  const capabilitiesLoaded = loadWorkspaceCapabilities().then((loaded) => { capabilities = loaded; return loaded })
  // The session banner: if the browser's session ends, the retry loop cannot recover it, so the page names the way back in instead of spinning.
  const frameSession = frameSessionBannerFrom(ctx, signal => probeAdmittedSession(signal))
  ctx.effect(() => () => frameSession.dispose(), '@acryldev/workspace: the frame session banner')
  // A new browser tab opens at the app's own page when the Host serves one, else empty.
  const browserHome = (): string | undefined => {
    if (capabilities.appPage === undefined) return undefined
    try {
      return new URL(capabilities.appPage, window.location.origin).href
    } catch {
      return undefined
    }
  }
  const groups = new WorkspaceGroups(() => new WorkspaceState({ chat: capabilities.chat, browserHome }), saved?.groups)
  if (saved !== undefined) shell.setMode(saved.mode)
  // The terminals and the dock are shared by the frame (which places the dock) and the canvas (its terminal tabs).
  const terminalStack = advanced ? createTerminalStack(ctx, storage, shell) : undefined
  const frame = advanced ? applyAdvancedShell(ctx, environment, dockShellHooks(terminalStack?.host)) : undefined
  ctx.effect(() => startWorkspacePersistence({ groups, shell, storage }), '@acryldev/workspace: save tabs and view')
  // First run under a Host that serves an app: open the app's own page in the canvas and select the app's folder, so the app and its chats share one tab
  // set. A Host without an app (ACRYL Web, Desktop) advertises no page and keeps the empty canvas; a saved workspace means a previous run already chose
  // its tabs, and nothing is added to them.
  if (advanced && saved === undefined) {
    ctx.effect(() => {
      let cancelled = false
      let stop: (() => void) | undefined
      let interacted = false
      const markInteraction = () => {
        interacted = true
      }
      void capabilitiesLoaded.then((loaded) => {
        if (cancelled || loaded.appPage === undefined) return
        let url: string
        try {
          url = new URL(loaded.appPage, window.location.origin).href
        } catch {
          return
        }
        if (loaded.appRoot !== undefined) shell.select(loaded.appRoot)
        const state = groups.stateFor(loaded.appRoot ?? GLOBAL_GROUP)
        if (state.getSnapshot().tiles.some((tile) => tile.kind === 'browser' && tile.url === url)) return
        const tile = state.addTile('browser', { url, ...(loaded.appName === undefined ? {} : { title: loaded.appName }) })
        if (tile === undefined) return
        // The chat binds its session a moment later and focuses its tab. On first run the app's page keeps the focus, so the person starts at the app; the
        // chat stays open in the same tab set, one click away. Only the bootstrap's focus, before the person has touched the page, is taken back: a chat
        // the person opens or selects keeps the focus.
        window.addEventListener('pointerdown', markInteraction, { capture: true, once: true })
        window.addEventListener('keydown', markInteraction, { capture: true, once: true })
        let lastActive = state.getSnapshot().activeId
        stop = state.subscribe(() => {
          const snapshot = state.getSnapshot()
          const active = snapshot.activeId
          const stole =
            !interacted &&
            lastActive === tile.id &&
            snapshot.tiles.some((entry) => entry.id === active && entry.kind === 'chat')
          lastActive = active
          if (stole) {
            state.selectTile(tile.id)
            lastActive = tile.id
          }
        })
      })
      return () => {
        cancelled = true
        stop?.()
        window.removeEventListener('pointerdown', markInteraction, { capture: true })
        window.removeEventListener('keydown', markInteraction, { capture: true })
      }
    }, '@acryldev/workspace: the app page on first run')
  }
  const review = new ReviewStore(parseSavedThreads(storage?.getItem(REVIEW_STORAGE_KEY) ?? null))
  ctx.effect(() => startReviewPersistence(review, storage), '@acryldev/workspace: save review comments')
  const comments = new CommentStore(parseSavedComments(storage?.getItem(COMMENTS_STORAGE_KEY) ?? null))
  ctx.effect(() => startCommentPersistence(comments, storage), '@acryldev/workspace: save line comments')
  // The desktop shell's Settings... menu item (Cmd/Ctrl+,) sends a window event; it opens the same Settings as the left panel's button.
  ctx.effect(() => startOpenSettingsListener(window), '@acryldev/workspace: Settings from the desktop menu')
  // The frame's page has no DSH sidebar trigger: Settings opens through the layout service's keyed panel instead (the same panel).
  ctx.inject(['layout'], (inner) => {
    const layout = inner.get('layout') as unknown as { selectPanel?: (id: string) => void } | undefined
    if (layout?.selectPanel === undefined) return () => {}
    setSettingsPanelOpener(() => {
      try {
        layout.selectPanel?.('settings')
      } catch {
        // The settings panel row is not registered in this host yet; the caller's notice covers it.
      }
    })
    return () => { setSettingsPanelOpener(undefined) }
  })
  const agent = createAgentBridge(() => ctx.get('sessions'))
  // DSH's session navigation (`dsh-client-ui-workspace`), looked up when a chat is opened: ACRYL does not import that package (the
  // frame facade stays as it is), so the service is read by name through the narrow port `main-session.ts` declares.
  const getNavigation = (): MainViewNavigation | undefined => (ctx.get as (name: string) => MainViewNavigation | undefined)('uiWorkspace')
  // The one owner of which chat is shown and which tab and worktree show it; follows DSH's sessions service as it comes and goes.
  const chats = new ChatSelection({ groups, shell, getSessions: () => ctx.get('sessions'), getNavigation, showTabs: () => { upstreamPanels.close() } })
  ctx.inject(['sessions'], child => { child.effect(() => chats.watch(child.sessions), '@acryldev/workspace: tabs follow the shown chat') })
  // First-run model setup. The faces are DSH's own Remote namespaces; they are read inside a child fiber that declares them,
  // because a Cordis context refuses an undeclared service property. A composition without them simply never shows the card.
  // The key is written through the Host's credentials Remote, so DeepSeek Harness stores it under its home (the same store
  // Settings > Models uses).
  let remoteFaces: { credentials?: ModelCredentialsPort; llm?: ModelLlmPort; session?: ModelSessionPort } | undefined
  const connectModel = new ModelConnectControl({
    getCredentials: () => remoteFaces?.credentials,
    getLlm: () => remoteFaces?.llm,
    getSession: () => remoteFaces?.session,
    storage,
    openSettings: () => { openSettingsSection('models') },
  })
  // The readiness check waits for the Host's Remote faces: reading them at apply time (very early in the page) found them absent
  // and left the card hidden for good. A composition without them simply never shows the card.
  ctx.inject(['remote', 'remote.credentials', 'remote.llm', 'remote.session'], child => {
    remoteFaces = (child as unknown as {
      remote: { credentials: ModelCredentialsPort; llm: ModelLlmPort; session: ModelSessionPort }
    }).remote
    child.effect(() => connectModel.start(), '@acryldev/workspace: model connection')
    child.effect(() => () => { remoteFaces = undefined }, '@acryldev/workspace: model connection cleanup')
  })
  const rightPanel = {
    toggle(): void {
      try {
        ctx.get('sidebarRight')?.toggleExpanded()
      } catch {
        // No current chat session means there is no right panel to toggle.
      }
    },
    isOpen(): boolean {
      if (frame !== undefined) return frame.rightPanel.isShown()
      try {
        return ctx.get('sidebarRight')?.isExpanded() === true
      } catch {
        return false
      }
    },
    subscribe(listener: () => void): () => void {
      return frame?.rightPanel.subscribe(listener) ?? (() => {})
    },
  }
  const projectRegistry = new ProjectRegistryState(createProjectRegistryApi())
  ctx.effect(() => { void projectRegistry.load(); return () => {} }, '@acryldev/workspace: read the project list')
  // Changes made elsewhere (an agent's workspace tool, another window) arrive through the Host's event stream.
  ctx.effect(() => followProjectRegistry(view => { projectRegistry.receive(view) }), '@acryldev/workspace: follow the project list')
  // Projects that were chat workspaces before ACRYL owned the list are taken over once, when the chat's workspace list is known.
  ctx.inject(['workspaces'], child => { child.effect(() => adoptLegacyProjects(projectRegistry, child.workspaces.list), '@acryldev/workspace: take over earlier projects') })
  const projects = createProjectsControl({
    registry: projectRegistry,
    platform: environment.platform,
    shell,
    gitApi,
    getWorkspaces: () => ctx.get('workspaces'),
    getSessions: () => ctx.get('sessions'),
    navigator: chats,
    directory: () => desktopDirectorySeams(),
    chatAvailable: () => capabilities.chat,
    webPickDirectory: createWebFolderPicker(),
  })
  // Whoever changes the shown workspace (the strip, a new workspace, an agent's tool, another window), its tab sets and its worktree follow.
  ctx.effect(() => followShownWorkspace({
    registry: projectRegistry,
    groups,
    shell,
    showWorktree: (path) => { chats.showWorktree(path, () => { void projects.showChat(path) }) },
  }), '@acryldev/workspace: the shown workspace')
  // DSH's own pages (Plugins, Automation tasks, ...) listed in the left pane: looked up when read, so a profile without them just shows none.
  // The `sidebar.panellist` slot name is declared by DSH's sidebar package, which ACRYL does not import (the frame facade stays as it is), so the registry crosses
  // into the narrow `PanelSlotRegistry` port here, at the one place that knows; the port, its tests and the live check hold the contract.
  const upstreamPanels = createUpstreamPanels({ slots: () => ctx.slots as unknown as PanelSlotRegistry, layout: () => ctx.get('layout') })
  ctx.effect(() => startShellPolling(shell), '@acryldev/workspace: git state polling')
  ctx.effect(() => installWorkspaceStyles(), '@acryldev/workspace: styles')
  ctx.plugin(changesTabPlugin(shell, gitApi))
  ctx.plugin(reviewTabPlugin(shell, review))
  ctx.plugin(checksTabPlugin(shell, gitApi))
  ctx.plugin(filesTabPlugin(shell, filesApi, gitApi, advanced))

  if (advanced && terminalStack !== undefined) {
    const { ptyClient, terminals, dock } = terminalStack
    // Line comments are kept until the user copies them or sends them into one of these terminals.
    ctx.plugin(commentsTabPlugin(shell, comments, {
      list: worktree => listTerminalTargets({ groups, dock, terminals, shell }, worktree),
      pasteTarget: terminalId => terminals.get(terminalId),
      reveal: (target) => {
        if (target.place === 'tab' && target.tabId !== undefined) {
          shell.select(target.worktree)
          chats.selectTab(target.worktree, target.tabId)
        }
        requestAnimationFrame(() => { terminals.get(target.terminalId)?.focus() })
      },
    }, browserClipboard()))
    // What terminal agents report through their hooks: the attention queue reads it.
    const agentStatus = new AgentStatusState(createAgentStatusApi())
    ctx.effect(() => agentStatus.start(), '@acryldev/workspace: agent status polling')
    // Shared by the "+" menu, the tab icons and the Projects list.
    const agents = new AgentsState(createWorkspaceAgentsApi())
    ctx.effect(() => { void agents.refresh(); return () => {} }, '@acryldev/workspace: load agents')
    // Shared by the + menu, the palette and Settings, so a change in one shows up in the others at once.
    const tabTypes = new TabTypesState(storage)
    // Plugins add tab types through this service; it lives as long as this plugin, and so do the types they registered.
    const tabRegistry = new WorkspaceTabRegistry()
    ctx.effect(() => provideWorkspaceTabs(ctx, tabRegistry), '@acryldev/workspace: workspaceTabs service')
    // The workspace brief (spec 043 T011): a tab type of the workspace's own, through the same registry plugins use.
    ctx.effect(() => tabRegistry.register(briefTabType({ api: createBriefApi(), current: () => projectRegistry.current(), workspaces: () => projectRegistry.workspaces() })), '@acryldev/workspace: workspace brief tab')
    const paletteConfig = new PaletteConfigState(storage)
    ctx.plugin(settingsSharedPlugin())
    ctx.plugin(agentsSettingsPlugin(agents))
    ctx.plugin(tabsSettingsPlugin(tabTypes, tabRegistry))
    ctx.plugin(paletteSettingsPlugin(paletteConfig))
    ctx.slots.inject('desktop.main', () => {
      const toasts = new ToastState()
      const notices = createBrowserNoticePort()
      let removeSlot: (() => void) | undefined
      let cancelled = false
      // Registered once the Host has said what it offers, so the first canvas already knows whether there is a chat.
      void capabilitiesLoaded.then(() => {
        if (cancelled) return
        try {
          removeSlot = ctx.slots.register({
            name: 'desktop.main',
            priority: WORKSPACE_MAIN_PRIORITY,
            inject: () => ({ ptyApi: ptyClient, terminals, dock, agentStatus, agents, tabTypes, tabRegistry, paletteConfig, toasts, notices, shell, groups, gitApi, filesApi, agent, chats, review, comments, rightPanel, projects, connectModel, frameSession }),
          }, WorkspaceCanvas)
        } catch (cause) {
          // A registration conflict must not take the left pane and the Changes tab down with it.
          ctx.logger.warn(`@acryldev/workspace: could not register the canvas: ${cause instanceof Error ? cause.message : String(cause)}`)
        }
      })

      return () => { cancelled = true; removeSlot?.() }
    })

    ctx.slots.inject('desktop.sidebar', () => {
      let removeSlot: (() => void) | undefined
      let cancelled = false
      void capabilitiesLoaded.then(() => {
        if (cancelled) return
        try {
          removeSlot = ctx.slots.register({
            name: 'desktop.sidebar',
            priority: 0,
            children: { 'workspace.session.action': { kind: 'list', scope: 'root' } },
            inject: () => ({ shell, projects, chats, groups, agents, status: agentStatus, panels: upstreamPanels }),
          }, ProjectsSidebar)
        } catch (cause) {
          ctx.logger.warn(`@acryldev/workspace: could not register the left pane: ${cause instanceof Error ? cause.message : String(cause)}`)
        }
      })
      return () => { cancelled = true; removeSlot?.() }
    })
  }
}

export { WorkspaceCanvas } from './canvas/WorkspaceCanvas.tsx'
export { ProjectsSidebar } from './projects/ProjectsSidebar.tsx'
export { WorkspaceShellState } from './worktrees/shell-state.ts'
export { WorkspacePtyClient } from './sessions/session-client.ts'
export { WorkspaceState, normalizeBrowserUrl } from './canvas/state.ts'
// The tab-type contract other plugins build against (and the `workspaceTabs` Context augmentation that comes with it).
export { provideWorkspaceTabs } from './tabs/registry/provide.ts'
export type { WorkspaceTabProps, WorkspaceTabType } from './tabs/registry/tab-registry.ts'
