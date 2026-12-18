/**
 * The `acryl://blend/<registry id>` link (T111). A link from a web page is untrusted input: only the exact shape is read here, strictly, and
 * the id it names still has to be in the registry catalog (`LauncherService.blends()`) before anything is shown for confirmation.
 */
import { BLEND_ID } from './contract.ts'

/** Longer raw links are refused before parsing. */
export const BLEND_LINK_MAX_LENGTH = 512

/** `acryl://blend/<id>`: no userinfo, port, query, fragment, extra path segment or percent-encoding. */
const BLEND_LINK = /^acryl:\/\/blend\/([a-z0-9][a-z0-9._-]{0,127})$/u

/** Said for anything that is not exactly `acryl://blend/<id>`; the raw link text is never echoed back. */
export const LINK_NOT_A_BLEND = 'That link is not an acryl://blend/<registry id> link, so nothing was opened or installed.'

/** Said when the link names an id that is not in the registry catalog. */
export const REGISTRY_UNREADABLE_PROBLEM = 'The Blend registry could not be read, so the link could not be checked. Nothing was installed.'

export function unknownBlendProblem(id: string): string {
  return `That link names a Blend that is not in the registry: ${id}. Nothing was installed.`
}

export type BlendLink = { readonly ok: true; readonly id: string } | { readonly ok: false; readonly problem: string }

/** Parse one raw link strictly; a refusal is a normal value, never an exception. */
export function parseBlendLink(raw: unknown): BlendLink {
  if (typeof raw !== 'string' || raw.length === 0 || raw.length > BLEND_LINK_MAX_LENGTH) return { ok: false, problem: LINK_NOT_A_BLEND }
  const match = BLEND_LINK.exec(raw)
  if (match === null) return { ok: false, problem: LINK_NOT_A_BLEND }
  const id = match[1] ?? ''
  if (!BLEND_ID.test(id)) return { ok: false, problem: LINK_NOT_A_BLEND }
  let url: URL
  try {
    url = new URL(raw)
  } catch {
    return { ok: false, problem: LINK_NOT_A_BLEND }
  }
  if (
    url.protocol !== 'acryl:' ||
    url.hostname !== 'blend' ||
    url.pathname !== `/${id}` ||
    url.search !== '' ||
    url.hash !== '' ||
    url.username !== '' ||
    url.password !== '' ||
    url.port !== ''
  )
    return { ok: false, problem: LINK_NOT_A_BLEND }
  return { ok: true, id }
}
