/** Contract shared by the Host routes and the browser half: paths, view shapes, and the exact live-chat sentence. */

export const CLOUD_API_PREFIX = '/api/acryl-cloud-sessions'
export const CLOUD_STATE_PATH = `${CLOUD_API_PREFIX}/state`
export const CLOUD_EVENTS_PATH = `${CLOUD_API_PREFIX}/events`
export const CLOUD_INSPECT_PATH = `${CLOUD_API_PREFIX}/inspect`
export const CLOUD_TOKEN_PATH = `${CLOUD_API_PREFIX}/token`
export const CLOUD_BOXES_PATH = `${CLOUD_API_PREFIX}/boxes`
export const CLOUD_SESSIONS_PATH = `${CLOUD_API_PREFIX}/sessions`

/** URL of one session action under the plugin's prefix. */
export const cloudSessionPath = (
  sessionId: string,
  action: 'inspect' | 'prepare' | 'send' | 'cancel' | 'message' | 'bring-back' | 'retry-merge',
): string => `${CLOUD_SESSIONS_PATH}/${encodeURIComponent(sessionId)}/${action}`

/** URL of one box record under `/boxes`. */
export const cloudBoxPath = (boxId: string): string =>
  `${CLOUD_BOXES_PATH}/${encodeURIComponent(boxId)}`

/** Shown for a chat that is open (or live) in ACRYL when the Host cannot close it (no `sessionController.close`): the move waits for a restart without opening it. */
export const LIVE_CHAT_MESSAGE =
  'This chat is open here, so it cannot move yet: a running chat holds its session. Close ACRYL and reopen it without opening this chat, then use Continue in the cloud on its row in the chat list. Nothing was changed.'

export interface TokenStatus {
  readonly configured: boolean
  readonly source: 'env' | 'file' | null
}

export interface WhoAmIView {
  readonly name: string
  readonly level: string
  readonly reach: string
}

export interface BoxView {
  readonly id: string
  readonly name: string
  readonly title: string | null
  readonly state: string
  readonly url: string
  readonly organizationId?: string
}

export interface OrganizationView {
  readonly id: string
  readonly name: string | null
  readonly slug: string | null
  readonly role: string
}

/** The Host-resolved way to create a box from the session's Blend project. */
export interface NewBoxView {
  readonly label: string
  readonly blend?: string
  readonly repo?: string
}

export interface BoxStatusView {
  readonly id: string
  readonly name: string
  readonly title: string | null
  readonly state: string
  readonly url: string
  readonly phase: string
  readonly ready: boolean | null
  readonly next?: string
  readonly lastError?: string
  readonly engine?: string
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

export interface CloudEntry {
  readonly event: string
  readonly id?: string
  readonly summary: string
  readonly at: number
}

export type WorkspaceResultView =
  | { readonly kind: 'none' }
  | { readonly kind: 'skipped'; readonly project: string; readonly message: string }
  | { readonly kind: 'failed'; readonly project: string; readonly message: string }
  | {
      readonly kind: 'sent'
      readonly project: string
      readonly branch: string
      readonly commit: string
    }

export interface ReleaseView {
  readonly file: string
  readonly message: string
  readonly newTurns?: number
  readonly appended?: number
}

export type CloudRecordStatus =
  | 'following'
  | 'watch-refused'
  | 'watch-stopped'
  | 'released-unmerged'
  | 'damaged'

export interface CloudRecordView {
  readonly version: 1
  readonly sessionId: string
  readonly thread: string
  /** The chat's title read from its session log when it moved; absent when the log had none. */
  readonly title?: string
  readonly box: { readonly id: string; readonly name: string; readonly url: string }
  readonly base: string
  readonly since: string
  readonly lease: 'box' | 'local'
  readonly status: CloudRecordStatus
  readonly lastEventId?: string
  readonly entries: readonly CloudEntry[]
  readonly continueText?: string
  readonly continueSent?: boolean
  readonly pendingMessageId?: string
  readonly pendingMessageText?: string
  readonly messageStatus?: string
  readonly workspace?: WorkspaceResultView
  readonly release?: ReleaseView
  readonly watchError?: string
  readonly watchers?: number
  readonly updatedAt: number
}

export interface CloudView {
  /** The WebBoxes server origin, when `WEBBOXES_URL` is valid. */
  readonly base: string
  readonly baseError?: string
  readonly token: TokenStatus
  /** Session ids live in this Host right now (opened or resumed); a live session holds its writer lock. */
  readonly live: string[]
  /** Sessions currently leased to a box, by session id. */
  readonly records: Record<string, CloudRecordView>
}

export type SaveTokenResult =
  | { readonly ok: true; readonly whoami: WhoAmIView }
  | { readonly ok: false; readonly error: string }

export type BoxesResult =
  | {
      readonly ok: true
      readonly whoami: WhoAmIView
      readonly boxes: BoxView[]
      readonly organizations: OrganizationView[]
      readonly newBox?: NewBoxView
    }
  | { readonly ok: false; readonly error: string; readonly tokenProblem?: boolean }

export type CreateBoxResult =
  | { readonly ok: true; readonly box: BoxView }
  | { readonly ok: false; readonly error: string }

export type BoxStatusResult =
  | { readonly ok: true; readonly box: BoxStatusView }
  | { readonly ok: false; readonly error: string }

export type PrepareResult =
  | { readonly ok: true; readonly findings: FindingView[]; readonly continueText?: string }
  | { readonly ok: false; readonly error: string }

export type SendResult =
  | { readonly ok: true; readonly record: CloudRecordView }
  | {
      readonly ok: false
      readonly error?: string
      readonly code?: 'newer-copy'
      readonly needsKeys?: true
      readonly findings?: FindingView[]
    }

export type MessageResult =
  | {
      readonly ok: true
      readonly status: string
      readonly reason?: string
      readonly messageId: string
    }
  | {
      readonly ok: false
      readonly uncertain: boolean
      readonly status?: number
      readonly message: string
      readonly messageId: string
    }

export type BringBackResult =
  | {
      readonly ok: true
      readonly file: string
      readonly newTurns: number
      readonly appended: number
    }
  | {
      readonly ok: false
      readonly reason: 'box-refused'
      readonly status: number
      readonly message: string
      readonly code?: string
    }
  | { readonly ok: false; readonly reason: 'newer-copy' }
  | { readonly ok: false; readonly reason: 'bad-thread' | 'error'; readonly message: string }
  | {
      readonly ok: false
      readonly reason: 'damaged' | 'not-merged'
      readonly message: string
      readonly file: string
    }

export type RetryMergeResult =
  | { readonly ok: true; readonly newTurns: number; readonly appended: number }
  | { readonly ok: false; readonly message: string }
