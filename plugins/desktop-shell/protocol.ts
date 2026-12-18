/**
 * The acryl:// protocol on the shell's side: which schemes the app's manifest declares (`acrylblends.protocols` in package.json), and finding a
 * protocol URL among the arguments the OS launched the app with. What a valid link is and which Blends exist belongs to
 * @acryldev/launcher-desktop; the shell only carries the raw URL from the OS to its link route.
 */
import { request as httpRequest } from 'node:http'

/** The launcher Host route that takes a link (`LAUNCHER_LINK_PATH` in @acryldev/launcher-desktop's contract; keep the two in step). */
export const LAUNCHER_LINK_PATH = '/api/acryl-launcher/link'
/** Where the ACRYL frame mounts the app's routes (`FRAME_MOUNT_PREFIX` in every template): in a framed app the launcher routes live under it. */
export const APP_MOUNT_PREFIX = '/app'

/** A URL scheme name (RFC 3986): a letter, then letters, digits, +, - or . */
const SCHEME = /^[a-z][a-z0-9+.-]{0,31}$/u

/** At most this many links wait for the Host address; a burst past it keeps the newest. */
export const PENDING_LINKS_MAX = 4
/** Longer raw arguments are never carried to the Host (which accepts at most 512 characters). */
export const LINK_MAX_LENGTH = 512

/** The URL schemes an app's package.json declares under `acrylblends.protocols`: lower-case, valid and unique; anything else in the list is ignored. */
export function protocolsOf(manifest: unknown): readonly string[] {
  const raw = (manifest as { acrylblends?: { protocols?: unknown } } | null | undefined)
    ?.acrylblends?.protocols
  if (!Array.isArray(raw)) return []
  const valid: string[] = []
  for (const item of raw) {
    if (typeof item !== 'string') continue
    const scheme = item.toLowerCase()
    if (!SCHEME.test(scheme) || valid.includes(scheme)) continue
    valid.push(scheme)
  }
  return valid
}

/** The first argument that starts with `<scheme>://` for one of the declared schemes, within the length bound; else undefined. */
export function findProtocolUrl(
  args: readonly string[],
  schemes: readonly string[],
): string | undefined {
  if (schemes.length === 0) return undefined
  for (const arg of args) {
    if (typeof arg !== 'string' || arg.length === 0 || arg.length > LINK_MAX_LENGTH) continue
    const lower = arg.toLowerCase()
    for (const scheme of schemes) if (lower.startsWith(`${scheme}://`)) return arg
  }
  return undefined
}

export interface LinkAnswer {
  readonly status: number
}

function postPath(
  origin: string,
  path: string,
  body: Buffer,
  timeoutMs: number,
): Promise<LinkAnswer> {
  return new Promise((resolve, reject) => {
    let target: URL
    try {
      target = new URL(path, origin)
    } catch {
      reject(new Error(`not an address: ${origin}`))
      return
    }
    if (
      target.protocol !== 'http:' ||
      !['127.0.0.1', 'localhost', '[::1]'].includes(target.hostname)
    ) {
      reject(new Error(`refusing to send a link to ${origin}: not a loopback address`))
      return
    }
    const req = httpRequest(
      target,
      {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'content-length': String(body.length),
          // The Host's own-page guard expects the app's own origin, as the page's browser sends it.
          origin: target.origin,
        },
        timeout: timeoutMs,
      },
      (res) => {
        res.resume()
        res.on('end', () => {
          resolve({ status: res.statusCode ?? 0 })
        })
      },
    )
    req.on('timeout', () => {
      req.destroy(new Error(`the launcher did not answer within ${String(timeoutMs)} ms`))
    })
    req.on('error', reject)
    req.end(body)
  })
}

/**
 * Hand one raw link URL to the launcher Host at `origin`: a same-origin JSON POST (the Host's own-page guard). A framed app mounts its routes
 * under {@link APP_MOUNT_PREFIX}; an app whose routes answer at the root gets the bare path when the framed one is 404. Resolves with the HTTP
 * status (200 accepted, 429 rate limited by the Host); rejects on a network error or timeout. Only a loopback http address is ever called.
 */
export async function postLink(origin: string, url: string, timeoutMs = 3000): Promise<LinkAnswer> {
  const body = Buffer.from(JSON.stringify({ url }), 'utf8')
  const framed = await postPath(origin, `${APP_MOUNT_PREFIX}${LAUNCHER_LINK_PATH}`, body, timeoutMs)
  if (framed.status !== 404) return framed
  return postPath(origin, LAUNCHER_LINK_PATH, body, timeoutMs)
}
