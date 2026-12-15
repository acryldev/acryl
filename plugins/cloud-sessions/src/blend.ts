/** Resolve whether a session's project folder is an ACRYL Blend and how WebBoxes would create a box from it. */

import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { parseDefinition } from '@acryldev/blends-core'
import type { NewBoxView } from './shared.ts'

const record = (value: unknown): Record<string, unknown> | undefined =>
  typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined

const text = (value: unknown): string | undefined =>
  typeof value === 'string' && value.trim() !== '' ? value.trim() : undefined

const githubRepo = (source: string): string | undefined => {
  const rest = source.startsWith('github:') ? source.slice('github:'.length) : undefined
  if (rest === undefined) return undefined
  const path = rest.replace(/^\/+/, '').replace(/\.git$/, '')
  const url = `https://github.com/${path}`
  return /^https:\/\/github\.com\/[A-Za-z0-9][A-Za-z0-9-]{0,38}\/[A-Za-z0-9_.-]{1,100}$/.test(url)
    ? url
    : undefined
}

const packageFrom = (folder: string): string | undefined => {
  const path = join(folder, 'package.json')
  if (!existsSync(path)) return undefined
  try {
    const parsed = JSON.parse(readFileSync(path, 'utf8')) as { acryl?: { from?: unknown } }
    return text(parsed.acryl?.from)
  } catch {
    return undefined
  }
}

/** The new-box descriptor for a project folder, or undefined when the folder has no readable blend.yaml. */
export function blendDescriptor(folder: string | undefined): NewBoxView | undefined {
  if (folder === undefined) return undefined
  const path = join(folder, 'blend.yaml')
  if (!existsSync(path)) return undefined
  let yaml: string
  try {
    yaml = readFileSync(path, 'utf8')
  } catch {
    return undefined
  }
  const parsed = parseDefinition(yaml)
  if (parsed.diagnostics.length > 0) return undefined
  const document = record(parsed.document)
  const metadata = record(document?.metadata)
  const id = text(metadata?.id)
  if (id === undefined) return undefined
  const name = text(metadata?.name) ?? id
  const from = packageFrom(folder) ?? text(metadata?.from) ?? id
  const source = from.split('#')[0] ?? id
  const repo = githubRepo(source)
  return repo === undefined ? { label: name, blend: source } : { label: name, repo }
}
