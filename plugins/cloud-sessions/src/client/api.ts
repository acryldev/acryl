/** Same-origin browser client for the cloud-sessions Host routes. */

import { CLOUD_EVENTS_PATH, CLOUD_INSPECT_PATH, CLOUD_STATE_PATH, type CloudView, type InspectResponse } from '../shared.ts'

type FetchLike = (input: string, init?: RequestInit) => Promise<Response>

export interface CloudActions {
  state(): Promise<CloudView>
  inspect(sessionId: string): Promise<InspectResponse>
}

export interface CloudStore {
  getSnapshot(): CloudView | undefined
  subscribe(listener: () => void): () => void
}

export class CloudApi implements CloudActions {
  constructor(private readonly fetchImpl: FetchLike = (input, init) => fetch(input, init)) {}

  async state(): Promise<CloudView> {
    const response = await this.fetchImpl(CLOUD_STATE_PATH, { method: 'GET', credentials: 'same-origin' })
    if (!response.ok) throw new Error(`The cloud state could not be read (HTTP ${String(response.status)}).`)
    return await response.json() as CloudView
  }

  async inspect(sessionId: string): Promise<InspectResponse> {
    const response = await this.fetchImpl(`${CLOUD_INSPECT_PATH}?sessionId=${encodeURIComponent(sessionId)}`, { method: 'POST', credentials: 'same-origin' })
    if (!response.ok) throw new Error(`The session check failed (HTTP ${String(response.status)}).`)
    return await response.json() as InspectResponse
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
    return () => { this.listeners.delete(listener) }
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
