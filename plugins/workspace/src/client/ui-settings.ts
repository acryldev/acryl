/**
 * The workspace's Settings > Agents layer: the shared settings dictionary/styles plugin and the Agents section plugin that reads an `AgentsState`.
 * A root owner loads this only when Settings opens, keeping the Agents rows and settings styles out of its first page.
 */

export { agentsSettingsPlugin } from './agents/agents-settings-plugin.ts'
export { settingsSharedPlugin } from './settings/section-plugin.ts'
