/** Tiny interpolation helper for the plugin's localized sentences. */

import type { CloudLocaleKey } from './locales.ts'

export type Translate = (key: CloudLocaleKey) => string

export const fill = (template: string, values: Readonly<Record<string, string | number>>): string =>
  template.replace(/\{([a-zA-Z0-9_]+)\}/g, (whole, key: string) =>
    key in values ? String(values[key]) : whole,
  )

export const errorMessage = (cause: unknown): string =>
  cause instanceof Error ? cause.message : String(cause)
