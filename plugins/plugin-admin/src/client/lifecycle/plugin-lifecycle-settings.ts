/** Lifecycle and Architecture settings sections. */

import type { Context as ClientContext } from '@deepseek-ai/cordis'
import type {} from '@acryldev/ui/frame'
import { PluginArchitectureSettingsTab } from '../architecture/PluginArchitectureSettingsTab.tsx'
import { PluginLifecycleSettingsTab } from './PluginLifecycleSettingsTab.tsx'
import { createPluginArchitectureApi } from '../architecture/plugin-architecture-api.ts'
import { createPluginLifecycleApi } from './plugin-lifecycle-api.ts'
import { en, zh, type PluginLifecycleLocaleKey } from './plugin-lifecycle-locales.ts'
import { installPluginLifecycleStyles } from './plugin-lifecycle-styles.ts'

export const PLUGIN_LIFECYCLE_LOCALE_NAMESPACE = 'acryl.pluginAdmin'

declare module '@deepseek-ai/dsh-client-ui-slots' {
  interface LocaleNamespaceMap {
    'acryl.pluginAdmin': PluginLifecycleLocaleKey
  }
}

/** Register the Architecture and Lifecycle pages as settings sections. */
export function applyPluginLifecycleSettings(ctx: ClientContext): void {
  const architectureApi = createPluginArchitectureApi(ctx)
  const lifecycleApi = createPluginLifecycleApi(ctx.loader)
  const t = ctx.locale.bind(PLUGIN_LIFECYCLE_LOCALE_NAMESPACE)
  ctx.effect(
    () => ctx.locale.register(PLUGIN_LIFECYCLE_LOCALE_NAMESPACE, { zh, en }),
    '@acryldev/plugin-admin: plugin lifecycle dictionaries',
  )
  ctx.effect(
    () => installPluginLifecycleStyles(),
    '@acryldev/plugin-admin: plugin lifecycle styles',
  )
  ctx.slots.inject('settings.section', () => ctx.slots.register({
    name: 'settings.section',
    id: 'architecture',
    order: 40,
    label: () => t('architectureTab'),
    locale: PLUGIN_LIFECYCLE_LOCALE_NAMESPACE,
    inject: () => ({ api: architectureApi }),
  }, PluginArchitectureSettingsTab))
  ctx.slots.inject('settings.section', () => ctx.slots.register({
    name: 'settings.section',
    id: 'lifecycle',
    order: 41,
    label: () => t('tab'),
    locale: PLUGIN_LIFECYCLE_LOCALE_NAMESPACE,
    inject: () => ({ api: lifecycleApi }),
  }, PluginLifecycleSettingsTab))
}
