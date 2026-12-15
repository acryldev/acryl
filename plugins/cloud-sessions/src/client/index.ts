/**
 * Cordis Client plugin: the Continue in the cloud button in the open chat's header, the action on a cold chat's row in the workspace tree,
 * and the dialog they open. It names no DSH package: the slots are registered through a small structural adapter, and the cloud state comes
 * from the plugin's own Host routes over the same-origin event stream.
 */

import type { Context as ClientContext } from '@deepseek-ai/cordis'
import type {} from '@acryldev/ui/frame'
import { CLOUD_EVENTS_PATH } from '../shared.ts'
import { CloudApi, CloudState } from './api.ts'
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
export const inject = ['slots', 'locale']

export function apply(ctx: ClientContext): void {
  const api = new CloudApi()
  const store = new CloudState(api)
  ctx.effect(() => {
    store.start()
    return () => { store.dispose() }
  }, '@acryldev/cloud-sessions: state stream')
  ctx.effect(() => ctx.locale.register(CLOUD_SESSIONS_LOCALE_NAMESPACE, { en, zh }), '@acryldev/cloud-sessions: dictionaries')
  ctx.effect(() => installCloudStyles(), '@acryldev/cloud-sessions: styles')
  registerSlot(ctx, 'conversation.session.header.actions', {
    id: 'cloud-sessions',
    order: 80,
    locale: CLOUD_SESSIONS_LOCALE_NAMESPACE,
    inject: () => ({ api, store }),
  }, CloudHeaderAction)
  registerSlot(ctx, 'workspace.session.action', {
    id: 'cloud-sessions',
    order: 10,
    locale: CLOUD_SESSIONS_LOCALE_NAMESPACE,
    inject: () => ({ api, store }),
  }, CloudRowAction)
}

export { CLOUD_EVENTS_PATH }
export { CloudApi, CloudState } from './api.ts'
export type { CloudActions, CloudStore } from './api.ts'
export { CloudDialog } from './CloudDialog.tsx'
export { CloudHeaderAction } from './CloudHeaderAction.tsx'
export { CloudRowAction } from './CloudRowAction.tsx'
export { en, zh } from './locales.ts'
