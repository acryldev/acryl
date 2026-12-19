/**
 * Settings > Agents, loaded on demand: the workspace settings plugins (shared dictionary/styles and the Agents section) in their own chunk so the first
 * page does not download the section UI or inject its styles until Settings opens.
 */

export { agentsSettingsPlugin, settingsSharedPlugin } from '@acryldev/workspace/ui/settings'
