/** The door's browser runtime delivered as one prebuilt, content-addressed, precompressed module instead of source modules compiled per request. */

import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { brotliCompressSync, constants, gzipSync } from 'node:zlib'

/** The same brotli/gzip levels the web server uses for built client files; a page load never pays for compression twice. */
const BROTLI_QUALITY = 4
const GZIP_LEVEL = 6

export interface DoorPageBundle {
  /** SHA-256 prefix of the bundle bytes: the script tag's `?rev=` and the ETag. */
  readonly rev: string
  readonly identity: Uint8Array<ArrayBuffer>
  readonly brotli: Uint8Array<ArrayBuffer>
  readonly gzip: Uint8Array<ArrayBuffer>
}

/** Read one built page runtime file and its compressed forms once, for the life of this door activation. */
export function loadDoorPageBundle(path: string): DoorPageBundle {
  let source: Buffer
  try {
    source = readFileSync(path)
  } catch (cause) {
    throw new Error(
      `@acryldev/door: the page runtime bundle ${path} is missing; build the door (\`pnpm --filter @acryldev/door run build\`) or update its copy in the app (\`acrylblends upgrade door\`)`,
      { cause },
    )
  }
  const rev = createHash('sha256').update(source).digest('hex').slice(0, 12)
  return {
    rev,
    identity: new Uint8Array(source),
    brotli: new Uint8Array(brotliCompressSync(source, { params: { [constants.BROTLI_PARAM_QUALITY]: BROTLI_QUALITY } })),
    gzip: new Uint8Array(gzipSync(source, { level: GZIP_LEVEL })),
  }
}

/** The response encoding to use for an `Accept-Encoding` request header, preferring brotli when both are equally accepted. */
export function preferredEncoding(header: string | undefined): 'br' | 'gzip' | undefined {
  if (header === undefined || header.trim() === '') return undefined
  const qualities = new Map<string, number>()
  for (const part of header.split(',')) {
    const [rawName, ...params] = part.split(';')
    const name = rawName?.trim().toLowerCase() ?? ''
    if (name === '') continue
    let quality = 1
    for (const param of params) {
      const [rawKey, rawValue] = param.split('=')
      if (rawKey?.trim().toLowerCase() !== 'q') continue
      const parsed = Number(rawValue?.trim())
      if (!Number.isNaN(parsed)) quality = parsed
    }
    qualities.set(name, Math.min(1, Math.max(0, quality)))
  }
  const wildcard = qualities.get('*')
  const br = qualities.has('br') ? qualities.get('br') ?? 0 : wildcard ?? 0
  const gzipQuality = Math.max(
    qualities.has('gzip') ? qualities.get('gzip') ?? 0 : wildcard ?? 0,
    qualities.has('x-gzip') ? qualities.get('x-gzip') ?? 0 : wildcard ?? 0,
  )
  if (br > 0 && br >= gzipQuality) return 'br'
  if (gzipQuality > 0) return 'gzip'
  if (br > 0) return 'br'
  return undefined
}

/** Weak comparison of an If-None-Match header with an ETag (W/ prefixes ignored, comma lists and * allowed). */
export function etagMatches(ifNoneMatch: string | undefined, etag: string): boolean {
  if (ifNoneMatch === undefined) return false
  const opaque = (tag: string): string => tag.trim().replace(/^W\//iu, '')
  const wanted = opaque(etag)
  return ifNoneMatch.split(',').some((part) => {
    const candidate = part.trim()
    return candidate === '*' || opaque(candidate) === wanted
  })
}
