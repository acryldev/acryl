/**
 * Cordis Client plugin: the Continue in the cloud button in the open chat's header, the action on a cold chat's row in the workspace tree,
 * and the dialog they open. It names no DSH package: the slots are registered through a small structural adapter, and the cloud state comes
 * from the plugin's own Host routes over the same-origin event stream.
 */

import type { Context as ClientContext } from '@deepseek-ai/cordis'
import type { ChatSessionId } from '@acryldev/ui/frame'
import { CLOUD_EVENTS_PATH } from '../shared.ts'
import { CloudApi, CloudState } from './api.ts'
import { CloudDock } from './CloudDock.tsx'
import { fill } from './format.ts'
import { CloudHeaderAction } from './CloudHeaderAction.tsx'
import { CloudRowAction } from './CloudRowAction.tsx'
import { en, zh, type CloudLocaleKey } from './locales.ts'
import { registerSlot } from './slots.ts'
import { installCloudStyles } from './styles.ts'

export const CLOUD_SESSIONS_LOCALE_NAMESPACE = 'acryl.cloudSessions'

declare module '@deepseek-ai/dsh-client-ui-slots' {
  interface LocaleNamespaceMap {
    'acryl.cloudSessions': CloudLocaleKey
  }
}

export const name = 'acryl-cloud-sessions-client'
export const inject = ['slots', 'locale', 'acrylChat']

export function apply(ctx: ClientContext): void {
  const api = new CloudApi()
  const store = new CloudState(api)
  ctx.effect(() => {
    store.start()
    return () => {
      store.dispose()
    }
  }, '@acryldev/cloud-sessions: state stream')
  ctx.effect(
    () => ctx.locale.register(CLOUD_SESSIONS_LOCALE_NAMESPACE, { en, zh }),
    '@acryldev/cloud-sessions: dictionaries',
  )
  const t = ctx.locale.bind(CLOUD_SESSIONS_LOCALE_NAMESPACE)
  ctx.effect(() => {
    const blocked = new Map<string, string>()
    const sync = (): void => {
      const view = store.getSnapshot()
      const wanted = new Map<string, string>()
      for (const [id, record] of Object.entries(view?.records ?? {})) {
        if (record.lease === 'box') wanted.set(id, fill(t('blockReason'), { box: record.box.name }))
      }
      for (const id of [...blocked.keys()]) {
        if (!wanted.has(id)) {
          ctx.acrylChat.block(id as ChatSessionId, undefined)
          blocked.delete(id)
        }
      }
      for (const [id, reason] of wanted) {
        if (blocked.get(id) !== reason && ctx.acrylChat.block(id as ChatSessionId, reason))
          blocked.set(id, reason)
      }
    }
    const stop = store.subscribe(sync)
    sync()
    return () => {
      stop()
      for (const id of blocked.keys()) ctx.acrylChat.block(id as ChatSessionId, undefined)
      blocked.clear()
    }
  }, '@acryldev/cloud-sessions: composer blocks')
  ctx.effect(() => installCloudStyles(), '@acryldev/cloud-sessions: styles')
  registerSlot(
    ctx,
    'conversation.session.header.actions',
    {
      id: 'cloud-sessions',
      order: 80,
      locale: CLOUD_SESSIONS_LOCALE_NAMESPACE,
      inject: () => ({ api, store }),
    },
    CloudHeaderAction,
  )
  registerSlot(
    ctx,
    'workspace.session.action',
    {
      id: 'cloud-sessions',
      order: 10,
      locale: CLOUD_SESSIONS_LOCALE_NAMESPACE,
      inject: () => ({ api, store }),
    },
    CloudRowAction,
  )
  registerSlot(
    ctx,
    'conversation.input.dock',
    {
      id: 'cloud-sessions',
      order: 10,
      locale: CLOUD_SESSIONS_LOCALE_NAMESPACE,
      inject: () => ({ api, store }),
    },
    CloudDock,
  )
}

export { CLOUD_EVENTS_PATH }
export { CloudApi, CloudState } from './api.ts'
export type { CloudActions, CloudStore } from './api.ts'
export { CloudDialog } from './CloudDialog.tsx'
export { CloudDock } from './CloudDock.tsx'
export { CloudHeaderAction } from './CloudHeaderAction.tsx'
export { CloudRowAction } from './CloudRowAction.tsx'
export { en, zh } from './locales.ts'
