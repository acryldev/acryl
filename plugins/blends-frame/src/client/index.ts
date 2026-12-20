/**
 * Cordis Client plugin: the Blends frame owns the page's `root` slot and draws the workbench around the app (docs/design/blends-frame-mockup.html).
 * It composes no IDE workbench: the ACRYL IDE keeps its own root owner (`@acryldev/workspace` through `@acryldev/app-shell`), and a Blueprint mounts one
 * of the two, never both, since `root` is a single slot.
 */

// Pulls `ctx.slots` and the `root` SlotMap key augmentation into this module.
import '@deepseek-ai/dsh-client-ui-renderer/client'
import type {} from '@acryldev/ui/frame'
import { Context, type Context as ClientContext } from '@deepseek-ai/cordis'
// The conversation slot maps (the composer overlay the chip sits in, loaded by this import's augmentations) and the scoped input events the send
// hook writes through.
import type { SessionInput } from '@deepseek-ai/dsh-client-ui-conversation/client'
import { DesktopLayoutState, DesktopThemePresenter, provideDesktopLayout, stripLaunchToken } from '@acryldev/app-shell/client'
import { createVersionsApi } from '@acryldev/versions/client'
import { ChatSavesStore, createChatSavesApi } from './chat-saves.ts'
import { TurnSaveFooter } from './TurnSaveFooter.tsx'
import { BlendsFrame } from './BlendsFrame.tsx'
import { AppCanvasState } from './canvas/app-canvas.ts'
import { ChatsStore, createRealChatsApi, type MainViewNavigation, type WorkspaceRegistration } from './chats.ts'
import { AppReloadStore } from './app-reload.ts'
import { PresenceStore } from './presence.ts'
import { SpeakerNote, type SpeakerNoteProps } from './SpeakerNote.tsx'
import { AskedBy } from './AskedBy.tsx'
import { FrameStateStore, shouldReadOnTick } from './frame-state.ts'
import { FILES_SEARCH_EVENT } from './files-search-event.ts'
import { AgentsState, createWorkspaceAgentsApi } from '@acryldev/workspace/ui/core'
import { ShortcutsRow } from './ShortcutsRow.tsx'
import { createBranchesApi } from './branches.ts'
import { BranchChatsStore, createBranchChatsApi } from './branch-chats.ts'
import { createFeedbackApi, feedbackTask } from './feedback.ts'
import { installFrameView } from './frame-view.ts'
import { attachDraft, draftInChat } from './chat-draft.ts'
import type { ChatsPort, FeedbackPort } from './LeftPanel.tsx'
import { appPluginRow, createAppPluginsApi, framePluginRow, type NavigatorPlugin } from './plugins-navigator.ts'
import { PluginsSection } from './PluginsSection.tsx'
import { createRegistryApi } from './registry-api.ts'
import { AppSection } from './AppSection.tsx'
import { AppIconSection } from './AppIconRow.tsx'
import { installRecoveryOnce } from './recover.ts'
import { createShareAppApi, ShareAppSection } from './ShareAppSection.tsx'
import { desktopApp } from './desktop-app.ts'
import { NameYourApp } from './NameYourApp.tsx'
import { SelectionChip, type SelectionChipInjected } from './SelectionChip.tsx'
import { SelectionStore, armSelection, carriesSelection, disarmSelection, handOffSelection } from './selection.ts'
import { SettingsExpand } from './SettingsExpand.tsx'
import { createSettingsLauncher, OPEN_SETTINGS_EVENT, SettingsLauncherBridge } from './SettingsLauncher.tsx'
import {
  ensureAttachmentRow,
  ensureChatExtrasRows,
  ensureGoalRow,
  ensureToolRow,
  ensureViewerRows,
} from './lazy-rows.ts'
import { installFrameStyles } from './styles.ts'
import { inspectCordisContext } from '../graph-inspect.ts'
import { createGraphApi } from './graph-api.ts'
import type { GraphViewInjected } from './GraphView.tsx'
import { FILES_TAB, fileTab, FrameTabs, tabOfTerminal, terminalTab } from './tabs.ts'
import { SwitchRequests } from './switch-request.ts'
import { createFrameTools } from './tools.ts'
import { createSharedVersionsApi } from './versions.ts'
import { createGitSyncApi, type GitSyncPort } from './git-sync.ts'
import { createSnapshotApi } from './snapshot.ts'
import { installFrameControl } from './frame-control.ts'
import { FrameViewState, type ViewStorage } from './view-state.ts'
import { ThemeSwitch } from './theme-switch.ts'

// `sidebarRight` on the context: DSH's right sidebar controller, drawn in the right panel's Panel tab.
import type {} from '@deepseek-ai/dsh-client-ui-sidebar-right/client'
import { watchSidebarOpens } from './sidebar-opens.ts'
import type { SidebarPort } from './RightPanel.tsx'

declare module '@deepseek-ai/cordis' {
  interface Context {
    /** The centre canvas: `ctx.appCanvas.address()`, `.navigate(path)`, `.reload()`, `.pageWindow()`. */
    appCanvas: AppCanvasState
  }
}

declare module '@deepseek-ai/dsh-client-ui-slots' {
  interface LocaleNamespaceMap {
    'acryl.blendsFrame': 'plugins' | 'app' | 'share'
  }
}

const LOCALE_NAMESPACE = 'acryl.blendsFrame'
/** The Loader row that composes the app's own plugins (`frame/app-plugins.mjs`): loading it again applies a switch in `blend.yaml`. */

export const name = 'acryl-blends-frame-client'

/** How often a visible frame reads its state again (branches, the newest version, unsaved files). */
const FRAME_STATE_INTERVAL_MS = 5000
// `theme` is read by the theme presenter; Cordis rejects reading a service a plugin did not declare.
export const inject = ['slots', 'theme']

/** The frame's own first run: a step that stays pending and renders nothing, so DSH's blocking steps never mount inside the frame. */
function NoOnboarding(): null {
  return null
}

function pageStorage(): ViewStorage | undefined {
  try {
    return window.localStorage
  } catch {
    return undefined
  }
}

export function apply(ctx: ClientContext): void {
  // A blank page after an agent's edit (a known slot-assembly race while rows reload) reloads itself: ./recover.ts. Once per page and never
  // disposed, since the race itself unloads this plugin.
  installRecoveryOnce(window as unknown as Parameters<typeof installRecoveryOnce>[0])
  const layout = new DesktopLayoutState()
  const canvas = new AppCanvasState()
  const selection = new SelectionStore()
  const frameState = new FrameStateStore()
  // The app's code loaded again (a version restored, a file written by anyone): the canvas reloads on it, and the versions and unsaved count are read again.
  // Who has the frame open (WebBoxes spec 039, ./presence.ts).
  const presence = new PresenceStore()
  const appReload = new AppReloadStore(() => { canvas.reload(); void frameState.refresh() })
  const view = new FrameViewState(pageStorage())
  const themeSwitch = new ThemeSwitch(ctx.theme)
  // `uiWorkspace` (DSH's navigation) and `workspaces` (its workspace registry) are DSH services this package does not import the types of; the
  // small interfaces in `./chats.ts` describe the calls it makes, so a frame without them composed still works.
  const branchChats = new BranchChatsStore(createBranchChatsApi())
  const tabs = new FrameTabs(pageStorage())
  const switchRequests = new SwitchRequests()
  const checkedOut = (): string | undefined => {
    const current = frameState.getSnapshot()
    return current.status === 'ready' ? current.state.branches.find(branch => branch.current)?.name : undefined
  }
  const chats = new ChatsStore({
    navigation: () => (ctx.get as (name: string) => MainViewNavigation | undefined)('uiWorkspace'),
    workspaceFor: () => (ctx.get as (name: string) => WorkspaceRegistration | undefined)('workspaces'),
    realChats: createRealChatsApi(),
    branchChats,
    tabs,
    branch: checkedOut,
    appRoot: () => { const current = frameState.getSnapshot(); return current.status === 'ready' ? current.state.appRoot : undefined },
    // A chat tab of the strip that is showing on the checked-out branch asks for its own chat to be the one on screen.
    preferred: () => {
      const strip = tabs.getSnapshot()
      const active = strip.tabs.find(tab => tab.id === strip.active)
      return active?.kind === 'chat' && active.session !== undefined && active.branch === checkedOut() ? active.session : undefined
    },
  })
  const settingsLauncher = new SettingsLauncherBridge()
  const requestViewers = (): void => {
    void ensureViewerRows().catch((error: unknown) => {
      console.error('@acryldev/blends-frame: viewer rows could not be loaded', error)
    })
  }
  const requestChatExtras = (): void => {
    void ensureChatExtrasRows().catch((error: unknown) => {
      console.error('@acryldev/blends-frame: chat display rows could not be loaded', error)
    })
  }
  const requestToolRow = (): void => {
    void ensureToolRow().catch((error: unknown) => {
      console.error('@acryldev/blends-frame: tool row could not be loaded', error)
    })
  }
  const requestGoalRow = (): void => {
    void ensureGoalRow().catch((error: unknown) => {
      console.error('@acryldev/blends-frame: goal row could not be loaded', error)
    })
  }
  const requestAttachmentRow = (): void => {
    void ensureAttachmentRow().catch((error: unknown) => {
      console.error('@acryldev/blends-frame: attachment row could not be loaded', error)
    })
  }
  // User-facing chat actions are the first use of the viewer surfaces; the frame's own reconcile calls `chats` directly and must not load them.
  const uiChats: ChatsPort = {
    getSnapshot: () => chats.getSnapshot(),
    subscribe: listener => chats.subscribe(listener),
    open: (id) => { requestViewers(); chats.open(id) },
    create: async () => { requestViewers(); return chats.create() },
    startChat: async () => { requestViewers(); return chats.startChat() },
    openPrimary: (exclude) => { requestViewers(); chats.openPrimary(exclude) },
    show: (id) => { requestViewers(); chats.show(id) },
    closeChat: (id, tabbed, prefer) => { chats.closeChat(id, tabbed, prefer) },
  }
  const versionsApi = createVersionsApi()
  const sharedVersionsApi = createSharedVersionsApi()
  const branchesApi = createBranchesApi()
  const gitSyncApi = createGitSyncApi()
  const snapshot = createSnapshotApi()
  // A push moves the upstream (the left panel's shared marks), a pull the head and the app's files: the frame reads its state again, and the app page reloads when a pull brought versions in.
  const gitSync: GitSyncPort = {
    remote: fetchFirst => gitSyncApi.remote(fetchFirst),
    planPush: () => gitSyncApi.planPush(),
    push: async (confirmed) => {
      const result = await gitSyncApi.push(confirmed)
      await frameState.refresh()
      return result
    },
    pull: async () => {
      const headOf = (): string | undefined => { const view = frameState.getSnapshot(); return view.status === 'ready' ? view.state.head : undefined }
      const before = headOf()
      const result = await gitSyncApi.pull()
      await frameState.refresh()
      if (headOf() !== before) canvas.reload()
      return result
    },
  }
  // A watcher of a shared box follows terminals on their read-only stream (WebBoxes spec 039).
  const tools = createFrameTools(() => presence.getSnapshot().me?.level === 1)
  // The line under an answer that changed the app: what the Host's auto-save made of the turn. A new save changes the versions and the unsaved count, so the frame reads its state again.
  const chatSaves = new ChatSavesStore(createChatSavesApi(), () => { void frameState.refresh() })
  // Feedback from users: the notes, and handing one to the chat as a task the builder reads and sends.
  const feedbackApi = createFeedbackApi()
  const feedback: FeedbackPort = {
    api: feedbackApi,
    async hand(note) {
      const current = chats.getSnapshot().find(row => row.current)
      if (current === undefined) return false
      tabs.activate(tabs.chatTabId(current.id))
      view.showRight()
      // The screenshot becomes a real attachment of the message (DSH's own draft intake), so the agent sees it with the text.
      if (note.screenshot !== undefined) {
        try {
          const response = await fetch(feedbackApi.shotUrl(note.id), { credentials: 'same-origin', cache: 'no-store' })
          if (response.ok) {
            const blob = await response.blob()
            const extension = note.screenshot.mediaType === 'image/png' ? 'png' : 'webp'
            attachDraft(ctx, current.id, new File([blob], `feedback-${note.id}.${extension}`, { type: note.screenshot.mediaType }))
          }
        } catch {
          // A screenshot that cannot be read does not stop the note: the page and selector still reach the chat.
        }
      }
      return draftInChat(ctx, current.id, feedbackTask(note))
    },
  }

  ctx.effect(() => provideDesktopLayout(ctx, layout), '@acryldev/blends-frame: layout service')
  // DSH's views read the open keyed panel through the standard `usePanelInfo` hook, which the root supplies.
  ctx.effect(() => ctx.slots.provideRoot({ hooks: { panelInfo: layout.panelInfo } }), '@acryldev/blends-frame: panel info')
  ctx.effect(() => {
    const dispose = ctx.reflect.provide('appCanvas', canvas)
    return () => { void dispose() }
  }, '@acryldev/blends-frame: the canvas service')
  // The app's own client plugins read the frame's mode from the canvas page: Build keeps their build-time controls out of the canvas, Preview shows
  // what production shows, and a mode change reaches them without a reload.
  ctx.effect(() => installFrameView(canvas, view), '@acryldev/blends-frame: the app page view')
  // The frame's own panels, mode and Settings for the agent (the door's frame verb), reached from the canvas page as window.parent.
  ctx.effect(() => installFrameControl(view), '@acryldev/blends-frame: frame control')
  ctx.effect(() => {
    const listener = (): void => { settingsLauncher.requestOpen() }
    window.addEventListener(OPEN_SETTINGS_EVENT, listener)
    return () => { window.removeEventListener(OPEN_SETTINGS_EVENT, listener) }
  }, '@acryldev/blends-frame: open Settings on the desktop event')
  ctx.effect(() => {
    type Files = { readonly length?: number } | null | undefined
    const count = (files: Files): number => files?.length ?? 0
    const onAttachmentInput = (event: Event): void => {
      const detail = event as Event & {
        readonly dataTransfer?: { readonly files?: Files }
        readonly clipboardData?: { readonly files?: Files }
        readonly target?: { readonly type?: unknown; readonly files?: Files } | null
      }
      if (count(detail.dataTransfer?.files) > 0
        || count(detail.clipboardData?.files) > 0
        || (detail.target?.type === 'file' && count(detail.target.files) > 0)) requestAttachmentRow()
    }
    window.addEventListener('drop', onAttachmentInput, true)
    window.addEventListener('paste', onAttachmentInput, true)
    window.addEventListener('change', onAttachmentInput, true)
    return () => {
      window.removeEventListener('drop', onAttachmentInput, true)
      window.removeEventListener('paste', onAttachmentInput, true)
      window.removeEventListener('change', onAttachmentInput, true)
    }
  }, '@acryldev/blends-frame: load attachment row on first attachment input')
  // DSH's right sidebar (`dsh-client-ui-sidebar-right`) is drawn inside the right panel's Panel tab: each page opened in it brings the tab forward, and
  // closing the tab collapses the sidebar, which DSH's controller owns. Until the sidebar is mounted there is nothing to collapse.
  let sidebarRight: Pick<ClientContext['sidebarRight'], 'isExpanded' | 'toggleExpanded'> | undefined
  const sidebarOpens = new Set<() => void>()
  ctx.inject(['sidebarRight'], (child) => {
    child.effect(() => {
      sidebarRight = child.sidebarRight
      const stop = watchSidebarOpens(child.sidebarRight, () => {
        requestViewers()
        for (const listener of sidebarOpens) listener()
      })
      return () => {
        stop()
        sidebarRight = undefined
      }
    }, '@acryldev/blends-frame: the right sidebar')
  })
  const sidebar: SidebarPort = {
    close: () => { if (sidebarRight?.isExpanded() === true) sidebarRight.toggleExpanded() },
    expand: () => {
      requestViewers()
      if (sidebarRight?.isExpanded() === false) sidebarRight.toggleExpanded()
    },
    onOpened: (listener) => {
      sidebarOpens.add(listener)
      return () => { sidebarOpens.delete(listener) }
    },
  }

  // The launch token was exchanged for the cookie before this client ran; left in the address bar a reconnect could spend it again.
  ctx.effect(() => {
    const stripped = stripLaunchToken(window.location.href)
    if (stripped !== undefined) window.history.replaceState(window.history.state, '', stripped)
    return () => {}
  }, '@acryldev/blends-frame: strip the launch token')

  ctx.effect(() => installFrameStyles(), '@acryldev/blends-frame: styles')
  // The box's terminals are everyone's (WebBoxes spec 039): a shell someone else opened shows up in this page's strip too, without being shown over what
  // this person looks at. Agents in a terminal (Claude Code, Codex, Pi) run on their starter's own login and stay theirs (spec 039 FR-006a).
  ctx.effect(() => {
    const adopted = new Set<string>()
    let stopped = false
    let timer: ReturnType<typeof setTimeout> | undefined
    const follow = async (): Promise<void> => {
      try {
        // A tab belongs to the checked-out branch; until the frame knows it, an added tab would belong to none and never show.
        const view = frameState.getSnapshot()
        if (view.status !== 'ready') throw new Error('the branch is not known yet')
        const branch = view.state.branches.find(candidate => candidate.current)?.name
        for (const terminal of await tools.pty.list()) {
          if (terminal.commandId !== 'shell' || terminal.status !== 'running' || adopted.has(terminal.id)) continue
          adopted.add(terminal.id)
          if (tabOfTerminal(tabs.getSnapshot(), terminal.id) === undefined) tabs.add(branch === undefined ? terminalTab(terminal.id) : { ...terminalTab(terminal.id), branch })
        }
      } catch {
        // An older Host without the list, or a restart: try again on the next round.
      }
      if (!stopped) timer = setTimeout(() => { void follow() }, 4000)
    }
    void follow()
    return () => {
      stopped = true
      if (timer !== undefined) clearTimeout(timer)
    }
  }, "@acryldev/blends-frame: show the box's terminals")
  // A terminal whose process ended, or that the Host no longer knows (it restarted), leaves the strip; its title names what it runs.
  ctx.effect(() => {
    const closeTabOf = (terminalId: string) => {
      const tab = tabOfTerminal(tabs.getSnapshot(), terminalId)
      if (tab !== undefined) tabs.close(tab.id)
      tools.terminals.release(terminalId)
    }
    const offLost = tools.terminals.onLost(closeTabOf)
    const offExit = tools.terminals.onExit(closeTabOf)
    const offTitle = tools.terminals.onTitle((terminalId, title) => { tabs.setTitle(terminalId, title) })
    return () => {
      offLost()
      offExit()
      offTitle()
      tools.terminals.disposeAll()
    }
  }, '@acryldev/blends-frame: terminal sessions')
  // ⌘P (Ctrl P) anywhere in the frame: Files, with its search taking the keys.
  ctx.effect(() => {
    const quickOpen = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() !== 'p' || !(event.metaKey || event.ctrlKey) || event.shiftKey || event.altKey) return
      event.preventDefault()
      tabs.open(FILES_TAB)
      view.showRight()
      window.setTimeout(() => { window.dispatchEvent(new Event(FILES_SEARCH_EVENT)) }, 0)
    }
    window.addEventListener('keydown', quickOpen, true)
    return () => { window.removeEventListener('keydown', quickOpen, true) }
  }, '@acryldev/blends-frame: quick open')
  // Settings' header: a button that makes the window fill the browser window (DSH's list slot, between "Open configuration file" and the close button).
  ctx.slots.inject('settings.action', () => ctx.slots.register({ name: 'settings.action', id: 'blends-expand', order: 20 }, SettingsExpand))
  ctx.effect(() => {
    const presenter = new DesktopThemePresenter()
    presenter.apply(ctx.theme.getTheme())
    const off = ctx.on('theme/change', snapshot => {
      presenter.apply(snapshot)
      themeSwitch.refresh()
    })
    return () => {
      off()
      presenter.dispose()
    }
  }, '@acryldev/blends-frame: theme presenter')

  ctx.effect(() => {
    // First successful answer wins: until then every tick retries whether or not the page is visible (the canvas waits on that answer), and
    // afterwards only a visible page pays for the read.
    const read = () => { if (shouldReadOnTick(document.visibilityState, frameState.getSnapshot().status)) void frameState.refresh() }
    void frameState.refresh()
    const timer = window.setInterval(read, FRAME_STATE_INTERVAL_MS)
    document.addEventListener('visibilitychange', read)
    // Back from another window (an editor, a terminal) the count is read at once, not at the next tick.
    window.addEventListener('focus', read)
    return () => {
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', read)
      window.removeEventListener('focus', read)
    }
  }, '@acryldev/blends-frame: read the frame state')

  ctx.effect(() => {
    const controller = new AbortController()
    void appReload.run(controller.signal)
    return () => { controller.abort() }
  }, "@acryldev/blends-frame: follow the app's code")

  ctx.effect(() => {
    const controller = new AbortController()
    void presence.run(controller.signal)
    const leave = (): void => { presence.leave() }
    window.addEventListener('pagehide', leave)
    return () => {
      controller.abort()
      window.removeEventListener('pagehide', leave)
      presence.leave()
    }
  }, '@acryldev/blends-frame: be here (presence)')

  // A chat belongs to the branch it was made on (`./branch-chats.ts`), and the chat on screen always belongs to the checked-out branch: the store makes it
  // so whenever the branch, the sessions, the chats with a turn, the map or the strip's chat tab changes (`ChatsStore.reconcile`).
  ctx.effect(() => {
    void branchChats.load()
    const reconcile = () => { chats.reconcile() }
    const offState = frameState.subscribe(reconcile)
    const offMap = branchChats.subscribe(reconcile)
    const offTabs = tabs.subscribe(reconcile)
    // The strip follows the chat on screen: when it changes (a branch switch, a row opened) and a chat tab is the one showing, the tab of that chat is.
    let shown: string | undefined
    const follow = () => {
      const current = chats.getSnapshot().find(row => row.current)?.id
      if (current === shown) return
      shown = current
      if (current === undefined) return
      const strip = tabs.getSnapshot()
      if (strip.tabs.find(tab => tab.id === strip.active)?.kind === 'chat') tabs.activate(tabs.chatTabId(current))
    }
    const offChats = chats.subscribe(follow)
    // A chat that is not open has no tab: the strip drops the tabs of chats closed elsewhere (another page, or before chats could be closed).
    const prune = () => { if (branchChats.isOpenKnown()) tabs.closeChatsNotIn(branchChats.getOpen()) }
    const offPrune = branchChats.subscribe(prune)
    prune()
    reconcile()
    return () => {
      offState()
      offMap()
      offTabs()
      offChats()
      offPrune()
    }
  }, '@acryldev/blends-frame: the chat on screen is the checked-out branch\'s')

  // Settings → Agents: the workspace's own section, on the workspace Host's agent routes. The section and its styles live in a lazy chunk loaded
  // when Settings first opens, so the first page pays neither the section UI nor its stylesheet.
  const agents = new AgentsState(createWorkspaceAgentsApi())
  ctx.effect(() => { void agents.refresh(); return () => {} }, '@acryldev/blends-frame: load the agents')
  let agentsSettings: Promise<void> | undefined
  const openAgentsSettings = (): void => {
    agentsSettings ??= import('./AgentsSettings.ts').then(({ agentsSettingsPlugin, settingsSharedPlugin }) => {
      ctx.plugin(settingsSharedPlugin())
      ctx.plugin(agentsSettingsPlugin(agents))
    }).catch((cause: unknown) => {
      agentsSettings = undefined
      console.error('@acryldev/blends-frame: Settings > Agents could not be loaded', cause)
    })
  }
  ctx.slots.inject('settings.launcher', () => ctx.slots.register({ name: 'settings.launcher' }, createSettingsLauncher(openAgentsSettings, settingsLauncher)))

  // Settings → Plugins: the app's plugins, each with its switch, and the frame's own; the Host starts the app's plugins again after a switch.
  const appPlugins = createAppPluginsApi()
  const registry = createRegistryApi()
  // View source: the plugin's main file opens as a tab of the right panel's Files tool, which is shown if it was hidden.
  const sourceAction = (main: string | undefined): (() => void) | undefined => main === undefined ? undefined : () => {
    view.showRight()
    tabs.open(fileTab(main))
  }
  const loadPlugins = async (): Promise<readonly NavigatorPlugin[]> => {
    const listed = await appPlugins.read()
    return [
      ...listed.plugins.map(plugin => {
        const viewSource = sourceAction(plugin.main)
        return appPluginRow(
          plugin,
          async (on) => {
            await appPlugins.switch(plugin.kind, plugin.name, on)
            canvas.reload()
          },
          plugin.kind === 'made' ? { plan: (target, owner) => appPlugins.planShare(plugin.name, target, owner), publish: (confirmed, owner) => appPlugins.share(plugin.name, confirmed, owner) } : undefined,
          undefined,
          {
            ...(plugin.kind === 'made' ? { save: () => appPlugins.save(plugin.name) } : {}),
            ...(viewSource === undefined ? {} : { viewSource }),
          },
        )
      }),
      ...listed.frame.map(plugin => {
        const viewSource = sourceAction(plugin.main)
        return framePluginRow(plugin, viewSource === undefined ? undefined : { viewSource })
      }),
    ]
  }
  // Settings → Plugins → Graph: the Host's plugins (the app's and the frame's) from the Host's routes, the browser's own from this context. Opening a plugin's
  // code is a tab of the Files tool, shown if it was hidden; the path is from the app's folder.
  const graph: GraphViewInjected = {
    api: createGraphApi(),
    client: {
      inspect: () => inspectCordisContext(ctx, 'client'),
      subscribe: (listener) => {
        const phase = ['pending', 'loading', 'active', 'failed', 'disposed', 'unloading'] as const
        const named = (fiber: { readonly name: string }): string => fiber.name
        const offPlugin = ctx[Context.root].on('internal/plugin', (fiber) => { listener({ uid: fiber.uid ?? 0, name: named(fiber), kind: fiber.uid === null ? 'removed' : 'created' }) })
        const offStatus = ctx[Context.root].on('internal/status', (fiber, before) => {
          listener({ uid: fiber.uid ?? 0, name: named(fiber), kind: 'status', from: phase[before] ?? 'pending', to: phase[fiber.state] ?? 'pending' })
        })
        return () => { offPlugin(); offStatus() }
      },
    },
    openSource: (path) => {
      view.showRight()
      tabs.open(fileTab(path))
    },
  }
  // A desktop product's window: its App page in Settings, and the first start's question (`./desktop-app.ts`); a browser tab has neither.
  const desktop = desktopApp()
  if (desktop !== undefined) {
    ctx.slots.inject('shell.overlay', () => ctx.slots.register({
      name: 'shell.overlay',
      id: 'acryl-blends-name-app',
      inject: () => ({ app: desktop }),
    }, NameYourApp))
  }
  ctx.plugin({
    name: 'acryl-blends-frame-plugins-settings',
    inject: ['slots', 'locale'],
    apply(child: ClientContext): void {
      child.effect(() => child.locale.register(LOCALE_NAMESPACE, { en: { plugins: 'Plugins', app: 'App', share: 'Share' }, zh: { plugins: '插件', app: '应用', share: '分享' } }), '@acryldev/blends-frame: dictionary')
      const t = child.locale.bind(LOCALE_NAMESPACE)
      if (desktop !== undefined) {
        child.slots.inject('settings.section', () => child.slots.register({
          name: 'settings.section',
          id: 'acryl-blends-app',
          // After General, before Models (10).
          order: 5,
          label: () => t('app'),
          locale: LOCALE_NAMESPACE,
          inject: () => ({ app: desktop }),
        }, AppSection))
      } else {
        // An app people make runs without the product's desktop bridge: its App page is the one thing that needs no bridge, its icon.
        child.slots.inject('settings.section', () => child.slots.register({
          name: 'settings.section',
          id: 'acryl-blends-app',
          order: 5,
          label: () => t('app'),
          locale: LOCALE_NAMESPACE,
          inject: () => ({}),
        }, AppIconSection))
      }
      // Every app, in a window or a browser tab: send the whole app to the person's own GitHub.
      const shareApp = createShareAppApi()
      child.slots.inject('settings.section', () => child.slots.register({
        name: 'settings.section',
        id: 'acryl-blends-share',
        // After App (5), before Models (10).
        order: 6,
        label: () => t('share'),
        locale: LOCALE_NAMESPACE,
        inject: () => ({ share: shareApp, registry }),
      }, ShareAppSection))
      child.slots.inject('settings.section', () => child.slots.register({
        name: 'settings.section',
        id: 'acryl-blends-plugins',
        // After Models and Agents, before Support (90).
        order: 45,
        label: () => t('plugins'),
        locale: LOCALE_NAMESPACE,
        inject: () => ({ loadPlugins, graph, registry }),
      }, PluginsSection))
    },
  })

  // Settings > General: a short list of the shortcuts.
  ctx.plugin({
    name: 'acryl-blends-frame-shortcuts-row',
    inject: ['slots', 'shortcuts'],
    apply(child: ClientContext): void {
      child.slots.inject('settings.general.item', () => child.slots.register({
        name: 'settings.general.item',
        id: 'acryl-blends-shortcuts',
        // After Developer tools (15), before the version (100).
        order: 50,
        inject: () => ({ shortcuts: child.shortcuts }),
      }, ShortcutsRow))
    },
  })

  // DSH's chat draws a slot before each completed turn's action row (`conversation.chat.turnTail`, declared by `@deepseek-ai/dsh-client-ui-chat`): the frame
  // puts its line there. It names the slot without that package's types, which the frame does not depend on.
  const turnTail = ctx.slots as unknown as {
    inject(name: string, register: () => unknown): void
    register(entry: object, component: unknown): unknown
  }
  turnTail.inject('conversation.chat.turnTail', () => turnTail.register({
    name: 'conversation.chat.turnTail',
    id: 'acryl-blends-saves',
    inject: (sessionId: string) => ({ sessionId, chatSaves }),
  }, TurnSaveFooter))
  turnTail.inject('conversation.chat.turnTail', () => turnTail.register({
    name: 'conversation.chat.turnTail',
    id: 'acryl-blends-asked-by',
    order: -10,
    inject: (sessionId: string) => ({ sessionId }),
  }, AskedBy))

  ctx.inject(['sessions'], (child) => {
    child.effect(() => chats.watch(child.sessions), '@acryldev/blends-frame: chats follow the sessions')
    child.effect(() => {
      const list = child.sessions.list
      type ProjectionValues = {
        readonly userQuestions?: { readonly active?: readonly unknown[] } | null
        readonly goal?: unknown
      }
      type Summary = {
        readonly running?: boolean
        readonly blank?: boolean
        readonly retainedBy?: { readonly mainView?: number }
        readonly projectionValues?: ProjectionValues
      }
      const read = () => {
        const state = list.getSnapshot()
        const summaries = state.byId as Readonly<Record<string, Summary | undefined>>
        const running = new Set(state.ids.filter(id => summaries[id]?.running === true))
        const current = state.ids.find(id => (summaries[id]?.retainedBy?.mainView ?? 0) > 0)
        const questionSessions = new Set(state.ids.filter(id =>
          (summaries[id]?.projectionValues?.userQuestions?.active?.length ?? 0) > 0))
        const goalSessions = new Set(state.ids.filter(id => summaries[id]?.projectionValues?.goal != null))
        return {
          populated: state.ids.length > 0,
          running,
          current,
          blank: current === undefined ? undefined : summaries[current]?.blank,
          questionSessions,
          goalSessions,
        }
      }
      const nonblankCurrent = (snapshot: ReturnType<typeof read>): boolean =>
        snapshot.current !== undefined && (snapshot.blank === false || snapshot.running.has(snapshot.current))
      const requestForState = (snapshot: ReturnType<typeof read>): void => {
        if (nonblankCurrent(snapshot)) requestViewers()
        if (nonblankCurrent(snapshot) || snapshot.running.size > 0) requestChatExtras()
        if (snapshot.questionSessions.size > 0) requestToolRow()
        if (snapshot.goalSessions.size > 0) requestGoalRow()
      }
      const start = read()
      requestForState(start)
      let initialized = start.populated
      let previousRunning = start.running
      let previousCurrent = start.current
      let previousBlank = start.blank
      let previousQuestionSessions = start.questionSessions
      let previousGoalSessions = start.goalSessions
      const stop = list.subscribe(() => {
        const next = read()
        if (!initialized) {
          initialized = true
          previousRunning = next.running
          previousCurrent = next.current
          previousBlank = next.blank
          previousQuestionSessions = next.questionSessions
          previousGoalSessions = next.goalSessions
          requestForState(next)
          return
        }
        const startedTurn = [...next.running].some(id => !previousRunning.has(id))
        const openedNonblank = next.current !== previousCurrent && next.current !== undefined && next.blank === false
        const becameNonblank = next.current === previousCurrent && previousBlank === true && next.blank === false
        const questionsAppeared = [...next.questionSessions].some(id => !previousQuestionSessions.has(id))
        const goalsAppeared = [...next.goalSessions].some(id => !previousGoalSessions.has(id))
        previousRunning = next.running
        previousCurrent = next.current
        previousBlank = next.blank
        previousQuestionSessions = next.questionSessions
        previousGoalSessions = next.goalSessions
        if (startedTurn || openedNonblank || becameNonblank) {
          requestViewers()
          requestChatExtras()
        }
        if (questionsAppeared) requestToolRow()
        if (goalsAppeared) requestGoalRow()
      })
      return () => { stop() }
    }, '@acryldev/blends-frame: load viewers and chat display rows from session state')
  })

  // Who asked each turn in a shared box: the send gesture tells the Host (./SpeakerNote.tsx), the line under the answer says it (./AskedBy.tsx).
  ctx.plugin({
    name: 'acryl-blends-frame-speaker',
    inject: ['slots', 'sessions'],
    apply(child: ClientContext): void {
      child.slots.inject('conversation.input.overlay', () => child.slots.register({
        name: 'conversation.input.overlay',
        id: 'speaker',
        order: 20,
        inject: (sessionId): SpeakerNoteProps => {
          const actx = child.sessions.scope(sessionId)
          return {
            sessionId,
            named: () => presence.getSnapshot().me?.name != null,
            subscribe: listener => presence.subscribe(listener),
            tab: presence.tab,
            draft: () => (actx === undefined ? undefined : actx.get('conversation')?.input.for(actx)?.state.getSnapshot().draft),
          }
        },
      }, SpeakerNote))
    },
  })

  // The element picked in the canvas is what the chat is about (docs/design/blends-frame-mockup.html, scenario 2): its chip sits at the left of
  // the composer's input row, and the send gesture hands its page and selector to the frame's Host, which gives them to the agent as context for
  // that message; the person's message itself keeps exactly their words.
  ctx.plugin({
    name: 'acryl-blends-frame-element-selection',
    inject: ['slots', 'sessions'],
    apply(child: ClientContext): void {
      child.slots.inject('conversation.input.overlay', () => child.slots.register({
        name: 'conversation.input.overlay',
        id: 'element-selection',
        order: 10,
        inject: (sessionId): SelectionChipInjected => {
          const actx = child.sessions.scope(sessionId)
          const composer = (): SessionInput | undefined => {
            if (actx === undefined) return undefined
            return actx.get('conversation')?.input.for(actx)
          }
          return {
            selection: {
              get: () => selection.getSnapshot().selection,
              subscribe: listener => selection.subscribe(listener),
            },
            clear: () => { selection.clear() },
            arm: () => { void armSelection((request, init) => fetch(request, init), sessionId) },
            disarm: () => { void disarmSelection((request, init) => fetch(request, init), sessionId) },
            focus: () => { composer()?.focus() },
            send: () => {
              const element = selection.getSnapshot().selection
              const input = composer()
              if (element === undefined || input === undefined) return false
              if (!carriesSelection(input.state.getSnapshot().draft)) return false
              // The pick belongs to this message, so the chip leaves either way. The post goes out in the same gesture, before the composer
              // sends, and nothing waits on it: the Host attaches the pick to that message's step (../selection-context.ts), and a hand-off that
              // fails costs the context, never the person's message.
              selection.clear()
              void handOffSelection((request, init) => fetch(request, init), sessionId, element)
              return true
            },
          }
        },
      }, SelectionChip))
    },
  })

  // The mockup's first run is the frame itself (docs/design/blends-frame-mockup.html, scenario 1): DSH's preview notice and credential prompt are
  // blocking modals over the app, so the frame keeps one pending step that renders nothing while the chat is blank. Setting up a model lives in
  // Settings > Models, where the frame's Settings has it; nothing blocks the app's first screen.
  ctx.slots.inject('settings.onboarding', () => ctx.slots.register({
    name: 'settings.onboarding',
    id: 'acryl-blends-first-run',
    order: -1000,
  }, NoOnboarding))

  ctx.effect(() => ctx.slots.register({
    name: 'root',
    children: {
      'main': { kind: 'keyed', scope: 'root' },
      'sidebar': { kind: 'single', scope: 'root' },
      'rightbar': { kind: 'single', scope: 'root' },
      'shell.overlay': { kind: 'list', scope: 'root' },
      'shell.leading': { kind: 'single', scope: 'root' },
      // DSH's Settings modal and its launcher (`dsh-client-ui-settings-general`), drawn in the top bar.
      'sidebar.settings': { kind: 'single', scope: 'root' },
      // The same chat-row action seat the IDE's workspace tree declares, so a plugin's row action shows on the frame's chats too.
      'workspace.session.action': { kind: 'list', scope: 'root' },
    },
    inject: () => ({
      layout,
      sidebar,
      canvas,
      selection,
      frameState,
      appReload,
      presence,
      view,
      themeSwitch,
      chats: uiChats,
      versions: {
        log: (path: string) => versionsApi.log(path),
        // Every version is a captured snapshot: a plugin folder without a row gets one, and the lock is written, before the commit. A capture
        // that fails does not stop the save (the version is then the files as they are), but it says why in the console.
        save: async (path: string, message: string) => {
          await snapshot.capture().catch((cause: unknown) => { console.warn(`@acryldev/blends-frame: the version was saved without a capture: ${cause instanceof Error ? cause.message : String(cause)}`) })
          return versionsApi.save(path, message)
        },
        // The files go back, the frame shows the new head, then the app page reloads on them (restore, state, canvas - in that order).
        restore: async (path: string, hash: string, message: string) => {
          const restored = await versionsApi.restore(path, hash, message)
          await frameState.refresh()
          canvas.reload()
          return restored
        },
        shared: (hashes: readonly string[]) => sharedVersionsApi.shared(hashes),
      },
      gitSync,
      tabs,
      tools,
      agents,
      feedback,
      branchChats,
      switchRequests,
      settingsLauncher,
      ...(desktop === undefined ? {} : { desktop }),
      branches: {
        api: branchesApi,
        changed: () => frameState.refresh(),
        // The folder moves, the frame shows the new current branch, then the app page reloads on that branch's files.
        switchTo: async (name: string) => {
          await branchesApi.switchTo(name)
          await frameState.refresh()
          canvas.reload()
        },
      },
    }),
  }, BlendsFrame), '@acryldev/blends-frame: root slot')
}
