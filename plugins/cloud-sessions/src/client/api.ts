/** Same-origin browser client for the cloud-sessions Host routes. */

import {
  CLOUD_BOXES_PATH,
  CLOUD_EVENTS_PATH,
  CLOUD_INSPECT_PATH,
  CLOUD_STATE_PATH,
  CLOUD_TOKEN_PATH,
  cloudBoxPath,
  cloudSessionPath,
  type BoxesResult,
  type BoxStatusResult,
  type BringBackResult,
  type CloudView,
  type CreateBoxResult,
  type InspectResponse,
  type MessageResult,
  type PrepareResult,
  type RetryMergeResult,
  type SaveTokenResult,
  type SendResult,
} from '../shared.ts'

type FetchLike = (input: string, init?: RequestInit) => Promise<Response>

export interface CloudActions {
  state(): Promise<CloudView>
  inspect(sessionId: string): Promise<InspectResponse>
  saveToken(token: string): Promise<SaveTokenResult>
  boxes(sessionId: string): Promise<BoxesResult>
  createBox(sessionId: string, name: string, organizationId: string): Promise<CreateBoxResult>
  boxStatus(boxId: string): Promise<BoxStatusResult>
  prepare(sessionId: string, boxId: string): Promise<PrepareResult>
  send(sessionId: string, boxId: string, keyRemovalConfirmed: boolean): Promise<SendResult>
  cancel(sessionId: string): Promise<{ ok: boolean }>
  message(sessionId: string, text: string, messageId?: string): Promise<MessageResult>
  bringBack(sessionId: string): Promise<BringBackResult>
  retryMerge(sessionId: string): Promise<RetryMergeResult>
}

export interface CloudStore {
  getSnapshot(): CloudView | undefined
  subscribe(listener: () => void): () => void
  refresh?(): Promise<void>
}

export class CloudApi implements CloudActions {
  constructor(private readonly fetchImpl: FetchLike = (input, init) => fetch(input, init)) {}

  private async get<T>(path: string, failure: string): Promise<T> {
    const response = await this.fetchImpl(path, { method: 'GET', credentials: 'same-origin' })
    if (!response.ok) throw new Error(`${failure} (HTTP ${String(response.status)}).`)
    return (await response.json()) as T
  }

  private async post<T>(path: string, body: unknown, failure: string): Promise<T> {
    const response = await this.fetchImpl(path, {
      method: 'POST',
      credentials: 'same-origin',
      ...(body === undefined
        ? {}
        : { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }),
    })
    if (!response.ok) throw new Error(`${failure} (HTTP ${String(response.status)}).`)
    return (await response.json()) as T
  }

  async state(): Promise<CloudView> {
    const response = await this.fetchImpl(CLOUD_STATE_PATH, {
      method: 'GET',
      credentials: 'same-origin',
    })
    if (!response.ok)
      throw new Error(`The cloud state could not be read (HTTP ${String(response.status)}).`)
    return (await response.json()) as CloudView
  }

  async inspect(sessionId: string): Promise<InspectResponse> {
    const response = await this.fetchImpl(
      `${CLOUD_INSPECT_PATH}?sessionId=${encodeURIComponent(sessionId)}`,
      { method: 'POST', credentials: 'same-origin' },
    )
    if (!response.ok) throw new Error(`The session check failed (HTTP ${String(response.status)}).`)
    return (await response.json()) as InspectResponse
  }

  saveToken(token: string): Promise<SaveTokenResult> {
    return this.post(CLOUD_TOKEN_PATH, { token }, 'The token could not be saved')
  }

  boxes(sessionId: string): Promise<BoxesResult> {
    return this.get(
      `${CLOUD_BOXES_PATH}?sessionId=${encodeURIComponent(sessionId)}`,
      'The boxes could not be loaded',
    )
  }

  createBox(sessionId: string, name: string, organizationId: string): Promise<CreateBoxResult> {
    return this.post(
      CLOUD_BOXES_PATH,
      { sessionId, name, organizationId },
      'The box could not be created',
    )
  }

  boxStatus(boxId: string): Promise<BoxStatusResult> {
    return this.get(cloudBoxPath(boxId), 'The box could not be checked')
  }

  prepare(sessionId: string, boxId: string): Promise<PrepareResult> {
    return this.post(
      cloudSessionPath(sessionId, 'prepare'),
      { boxId },
      'The session could not be prepared',
    )
  }

  send(sessionId: string, boxId: string, keyRemovalConfirmed: boolean): Promise<SendResult> {
    return this.post(
      cloudSessionPath(sessionId, 'send'),
      { boxId, keyRemovalConfirmed },
      'The session could not be sent',
    )
  }

  cancel(sessionId: string): Promise<{ ok: boolean }> {
    return this.post(cloudSessionPath(sessionId, 'cancel'), {}, 'The move could not be cancelled')
  }

  message(sessionId: string, text: string, messageId?: string): Promise<MessageResult> {
    return this.post(
      cloudSessionPath(sessionId, 'message'),
      { text, ...(messageId === undefined ? {} : { messageId }) },
      'The message could not be sent',
    )
  }

  bringBack(sessionId: string): Promise<BringBackResult> {
    return this.post(
      cloudSessionPath(sessionId, 'bring-back'),
      {},
      'The session could not be brought back',
    )
  }

  retryMerge(sessionId: string): Promise<RetryMergeResult> {
    return this.post(cloudSessionPath(sessionId, 'retry-merge'), {}, 'The turns could not be added')
  }
}

/** The page's cloud state: one `EventSource` view plus one initial fetch, so the row and header actions react to live changes. */
export class CloudState implements CloudStore {
  private view: CloudView | undefined
  private source: EventSource | undefined
  private readonly listeners = new Set<() => void>()

  constructor(private readonly api: CloudActions) {}

  getSnapshot = (): CloudView | undefined => this.view

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }

  start(): void {
    if (typeof EventSource === 'function') {
      const source = new EventSource(CLOUD_EVENTS_PATH)
      source.onmessage = (message: MessageEvent<string>) => {
        try {
          this.set(JSON.parse(message.data) as CloudView)
        } catch {
          // A malformed frame is ignored; the next view replaces it.
        }
      }
      this.source = source
    }
    void this.refresh().catch(() => {})
  }

  async refresh(): Promise<void> {
    this.set(await this.api.state())
  }

  dispose(): void {
    this.source?.close()
    this.source = undefined
    this.listeners.clear()
  }

  private set(next: CloudView): void {
    if (JSON.stringify(next) === JSON.stringify(this.view)) return
    this.view = next
    for (const listener of [...this.listeners]) listener()
  }
}
