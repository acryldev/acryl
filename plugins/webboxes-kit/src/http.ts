import { type CallOptions, KitError } from './types.ts'

export const DEFAULT_TIMEOUT_MS = 30_000

/** One HTTP exchange that honors the caller's signal and timeout, and answers its whole body as text. Every failure is a KitError. */
export async function exchange(
  fetchImpl: typeof fetch,
  url: string,
  init: RequestInit,
  options: CallOptions | undefined,
  what: string,
): Promise<{ status: number; type: string; text: string }> {
  const timeout = AbortSignal.timeout(options?.timeoutMs ?? DEFAULT_TIMEOUT_MS)
  const signal = options?.signal ? AbortSignal.any([options.signal, timeout]) : timeout

  try {
    const response = await fetchImpl(url, { ...init, signal, redirect: 'manual' })
    return { status: response.status, type: response.headers.get('content-type') ?? '', text: await response.text() }
  } catch (error) {
    if (options?.signal?.aborted) throw new KitError('aborted', `The call to ${what} was cancelled.`)
    if (timeout.aborted) throw new KitError('timeout', `${what} did not answer in time.`)
    throw new KitError('unavailable', `${what} could not be reached.`, error instanceof Error ? error.message : undefined)
  }
}

/** The JSON of an answer that is plain JSON or an SSE stream of JSON messages (the last message that carries a result or an error). */
export function jsonOf(type: string, text: string): unknown {
  try {
    if (!type.includes('text/event-stream')) return JSON.parse(text)

    const messages = text
      .split(/\r?\n\r?\n/)
      .flatMap((block) => block.split(/\r?\n/).filter((line) => line.startsWith('data:')).map((line) => line.slice(5).trim()).join('\n') || [])
      .map((data) => JSON.parse(data) as Record<string, unknown>)
    return messages.findLast((m) => 'result' in m || 'error' in m) ?? messages.at(-1)
  } catch {
    return undefined
  }
}

/** Waits `ms`; rejects at once when `signal` aborts (or already has). */
export function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(signal.reason)
    const timer = setTimeout(resolve, ms)
    signal?.addEventListener('abort', () => (clearTimeout(timer), reject(signal.reason)), { once: true })
  })
}
