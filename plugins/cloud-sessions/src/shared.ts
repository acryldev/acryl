/** Contract shared by the Host routes and the browser half: paths, view shapes, and the exact live-chat sentence. */

export const CLOUD_API_PREFIX = '/api/acryl-cloud-sessions'
export const CLOUD_STATE_PATH = `${CLOUD_API_PREFIX}/state`
export const CLOUD_EVENTS_PATH = `${CLOUD_API_PREFIX}/events`
export const CLOUD_INSPECT_PATH = `${CLOUD_API_PREFIX}/inspect`

/** Shown for a chat that is open (or live) in ACRYL: it holds its session, so the move waits for a restart without opening it. */
export const LIVE_CHAT_MESSAGE = 'This chat is open here, so it cannot move yet: a running chat holds its session. Close ACRYL and reopen it without opening this chat, then use Continue in the cloud on its row in the left list. Nothing was changed.'

export interface TokenStatus {
  readonly configured: boolean
  readonly source: 'env' | 'file' | null
}

export interface CloudView {
  /** The WebBoxes server origin, when `WEBBOXES_URL` is valid. */
  readonly base: string
  readonly baseError?: string
  readonly token: TokenStatus
  /** Session ids live in this Host right now (opened or resumed); a live session holds its writer lock. */
  readonly live: string[]
  /** Sessions currently leased to a box (empty in the first slice). */
  readonly records: Record<string, unknown>
}

export interface FindingView {
  readonly what: string
  readonly where: string
}

export interface RefusalView {
  readonly seq?: number
  readonly type: string
  readonly reason: string
}

export type InspectionView =
  | { readonly ok: true; readonly findings: FindingView[]; readonly continueText?: string }
  | { readonly ok: false; readonly refusals: RefusalView[] }

/** Answer of `POST /inspect?sessionId=...`. Never carries conversation text. */
export type InspectResponse =
  | { readonly live: true }
  | { readonly live: false; readonly error: string }
  | { readonly live: false; readonly inspection: InspectionView }
