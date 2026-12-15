/** What the screen shows, worked out from the Host's list: pure functions, no DOM (Clean Code: the view only draws these). */
import type { AppView, BlendView, Surface } from '../contract.ts'

export type SurfaceFilter = 'all' | Surface

export interface Tiles {
  readonly apps: number
  readonly running: number
  /** Apps whose Blend has a newer release in the registry (`AppView.update`). */
  readonly updates: number
  /** Apps the Host knows are on WebBoxes.ai: deploy opens WebBoxes.ai's New WebBox form in the browser and does not report back, so this is 0 until the Host tracks deployments. */
  readonly cloud: number
}

export const tilesOf = (apps: readonly AppView[]): Tiles => ({
  apps: apps.length,
  running: apps.filter(app => app.state === 'running' || app.state === 'starting').length,
  updates: apps.filter(app => app.update !== undefined).length,
  cloud: 0,
})

/** The apps a search and a surface filter leave: the search matches the name, the Blend and the folder, in any case. */
export function visibleApps(apps: readonly AppView[], search: string, surface: SurfaceFilter): readonly AppView[] {
  const needle = search.trim().toLowerCase()
  return apps.filter(app => (surface === 'all' || app.surface === surface)
    && (needle === '' || `${app.name} ${app.blend} ${app.path}`.toLowerCase().includes(needle)))
}

export const SURFACE_LABEL: Readonly<Record<Surface, string>> = { web: 'Web', desktop: 'Desktop', tui: 'CLI (TUI)' }

/** Why a surface cannot be chosen yet, or undefined when it can. */
export const surfaceNote = (surface: Surface): string | undefined => surface === 'tui' ? 'coming' : undefined

const COLORS = ['#3652D9', '#0f766e', '#be123c', '#0369A1', '#a16207', '#7c2d12', '#334155'] as const

/** A steady color for an app's icon, from its id, so it does not change between visits. */
export function iconColor(id: string): string {
  let hash = 0
  for (const char of id) hash = (hash * 31 + char.codePointAt(0)!) >>> 0
  return COLORS[hash % COLORS.length]!
}

export const initial = (name: string): string => (name.trim()[0] ?? '?').toUpperCase()

/** The line a person types to start the app in a terminal: shown on the card's panel as "Runs". */
export const runsLine = (app: AppView): string => `cd ${app.path} && npm run ${app.surface === 'desktop' ? 'desktop' : 'dev'}`

/** A name for an app made from a registry id: its last part (`acrylblends.notes-desktop` gives `notes-desktop`), the same rule as the terminal's. */
/**
 * The folder (and id) a name makes: any name a person types ("ACRYL ADE (EB)") becomes lower case letters, digits and dashes, starting with a
 * letter ("acryl-ade-eb"), the form `acryl new` and npm accept. Empty when the name has no letter or digit to keep.
 */
export const folderName = (text: string): string =>
  text.normalize('NFKD').replace(/[\u0300-\u036f]/gu, '').toLowerCase().replace(/[^a-z0-9]+/gu, '-').replace(/^[^a-z]+/u, '').replace(/-+$/u, '')

export const blendAppName = (id: string): string => id.split('.').at(-1)?.replace(/[^a-z0-9-]/gu, '-').replace(/^[^a-z]+/u, '') || 'my-app'

export interface StoreSubcategory { readonly name: string, readonly count: number }
export interface StoreCategory { readonly name: string, readonly count: number, readonly subs: readonly StoreSubcategory[] }

/** The store's categories that hold at least one of `blends`, in the store's own order, each with its subcategories (by name) and counts. */
export function storeCategories(blends: readonly BlendView[]): readonly StoreCategory[] {
  const byName = new Map<string, { order: number, count: number, subs: Map<string, number> }>()
  for (const blend of blends) {
    if (blend.place === undefined) continue
    const category = byName.get(blend.place.category) ?? { order: blend.place.order, count: 0, subs: new Map<string, number>() }
    category.count += 1
    if (blend.place.subcategory !== '') category.subs.set(blend.place.subcategory, (category.subs.get(blend.place.subcategory) ?? 0) + 1)
    byName.set(blend.place.category, category)
  }
  return [...byName].sort(([a, x], [b, y]) => x.order - y.order || a.localeCompare(b)).map(([name, category]) => ({
    name,
    count: category.count,
    subs: [...category.subs].sort(([a], [b]) => a.localeCompare(b)).map(([sub, count]) => ({ name: sub, count })),
  }))
}
