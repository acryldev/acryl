/**
 * Cordis Client plugin: the in-page half of Agent Control (spec 041).
 *
 * It runs the driver on this window's document, answers the Host's calls over the page channel, and shows the
 * "agent is driving" indicator with its kill switch in the shell's overlay. Nothing here is specific to Web or
 * Desktop: an Electron window and a browser tab run this same code.
 */

import type {} from '@acryldev/ui/frame'
import type {} from '@acryldev/workspace/client'
import type { Context as ClientContext } from '@deepseek-ai/cordis'
import { PageChannel, UiDriver, UserInputClock } from '@acryldev/blends/door/page'
import { createAuditApi } from './audit-api.ts'
import { AuditSection } from './AuditSection.tsx'
import { AgentDrivingIndicator } from './Indicator.tsx'
import { en, zh, type AgentControlLocaleKey } from './locales.ts'
import { installIndicatorStyles } from './styles.ts'
import { createWorkersApi } from './worker-tab/workers-api.ts'
import { workerTabComponent } from './worker-tab/WorkerTab.tsx'

export const AGENT_CONTROL_LOCALE_NAMESPACE = 'acryl.agentControl'

/** Where the Host serves this plugin's routes; the page channel is `<base>/channel`. */
const CHANNEL_BASE = '/api/acryl-agent-control'

declare module '@deepseek-ai/dsh-client-ui-slots' {
  interface LocaleNamespaceMap {
    'acryl.agentControl': AgentControlLocaleKey
  }
}

export const name = 'acryl-agent-control-client'
/** `slots` for the indicator and the audit section, `locale` for its dictionary. */
export const inject = ['slots', 'locale']

export function apply(ctx: ClientContext): void {
  const clock = new UserInputClock()
  const driver = new UiDriver({ document: () => document, msSinceUserInput: clock.msSince })
  const windowId = typeof crypto.randomUUID === 'function' ? crypto.randomUUID() : `w-${String(Date.now())}-${String(Math.random()).slice(2, 8)}`
  const focused = (): boolean => document.visibilityState === 'visible' && document.hasFocus()

  ctx.effect(() => installIndicatorStyles(), '@acryldev/agent-control: styles')
  ctx.effect(() => ctx.locale.register(AGENT_CONTROL_LOCALE_NAMESPACE, { zh, en }), '@acryldev/agent-control: dictionaries')
  const t = ctx.locale.bind(AGENT_CONTROL_LOCALE_NAMESPACE)
  const auditApi = createAuditApi()
  ctx.slots.inject('settings.section', () => ctx.slots.register({
    name: 'settings.section',
    id: 'agent-control',
    order: 91,
    label: () => t('nav'),
    locale: AGENT_CONTROL_LOCALE_NAMESPACE,
    inject: () => ({ api: auditApi }),
  }, AuditSection))

  ctx.effect(() => {
    const detachInput = clock.attach(document)
    // The Host serves this channel as an event stream only; trying a WebSocket first logs a 404.
    const channel = new PageChannel(driver, { windowId, focused, base: CHANNEL_BASE, transport: 'stream' })
    const reportFocus = (): void => { channel.reportFocus(focused()) }
    window.addEventListener('focus', reportFocus)
    window.addEventListener('blur', reportFocus)
    document.addEventListener('visibilitychange', reportFocus)
    channel.connect()
    return () => {
      window.removeEventListener('focus', reportFocus)
      window.removeEventListener('blur', reportFocus)
      document.removeEventListener('visibilitychange', reportFocus)
      channel.dispose()
      detachInput()
      // Pending calls settle as `unloaded` and every ref goes stale.
      driver.dispose()
    }
  }, '@acryldev/agent-control: page channel and driver')

  // A tab type for a Claude Code worker the Host runs. Optional: with no workspace there is nowhere to put the tab, and this plugin goes on without it.
  const workersApi = createWorkersApi()
  ctx.inject(['workspaceTabs'], (child) => {
    child.effect(() => child.workspaceTabs.register({
      kind: 'acryl.claude-worker',
      label: 'Claude worker',
      description: 'A Claude Code agent the app runs for you in a folder, beside your terminals and chats.',
      glyph: 'C',
      component: workerTabComponent(workersApi),
    }), '@acryldev/agent-control: Claude worker tab type')
  })

  ctx.slots.inject('shell.overlay', () => ctx.slots.register({
    name: 'shell.overlay',
    id: 'acryl-agent-control-indicator',
    order: 1000,
    inject: () => ({ driver }),
  }, AgentDrivingIndicator))
}

export { PageChannel, UiDriver } from '@acryldev/blends/door/page'
export { AgentDrivingIndicator } from './Indicator.tsx'
