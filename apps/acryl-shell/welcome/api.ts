/** What the ACRYL Welcome window knows about the sign-in routes: the shapes the preload hands it, checked on arrival. */
// (type-only: `dsh-desktop-welcome-api` is DeepSeek's src/welcome-api.ts, mapped by scripts/typecheck-welcome.mjs; esbuild erases it)
import type { WelcomeApi } from 'dsh-desktop-welcome-api'

export type Result<T> = { readonly ok: true; readonly value: T } | { readonly ok: false; readonly error: string }

export interface Method { readonly id: string; readonly label: string }
export interface FlowProvider { readonly key: string; readonly label: string; readonly methods: readonly Method[]; readonly configured: boolean }
export interface Notice { readonly message: string; readonly url?: string; readonly code?: string }
export interface Prompt {
  readonly id: string
  readonly kind: 'text' | 'secret' | 'select'
  readonly message: string
  readonly placeholder?: string
  readonly options?: readonly { readonly id: string; readonly label: string; readonly description?: string }[]
}
export type Phase = 'running' | 'authorized' | 'cancelled' | 'failed'
export interface Attempt {
  readonly id: string
  readonly key: string
  readonly method?: string
  readonly phase: Phase
  readonly notices: readonly Notice[]
  readonly prompt?: Prompt
  readonly error?: string
}

/** The preload's one ACRYL function, on top of DeepSeek's own Welcome API. */
export type AcrylWelcomeApi = WelcomeApi & {
  acrylCall(method: 'providers' | 'attempt' | 'begin' | 'answer' | 'cancel' | 'copyLink', payload?: unknown): Promise<Result<unknown>>
}

const record = (value: unknown): Record<string, unknown> | undefined =>
  typeof value === 'object' && value !== null && !Array.isArray(value) ? value as Record<string, unknown> : undefined

function method(value: unknown): Method | undefined {
  const item = record(value)
  return typeof item?.id === 'string' && typeof item.label === 'string' ? { id: item.id, label: item.label } : undefined
}

export function parseProviders(value: unknown): readonly FlowProvider[] {
  const list = record(value)?.providers
  if (!Array.isArray(list)) throw new Error('sign-in: invalid provider list')
  return list.flatMap((entry: unknown): FlowProvider[] => {
    const item = record(entry)
    if (typeof item?.key !== 'string' || typeof item.label !== 'string' || !Array.isArray(item.methods)) return []
    const methods = item.methods.map(method).filter((candidate): candidate is Method => candidate !== undefined)
    return methods.length === 0 ? [] : [{ key: item.key, label: item.label, methods, configured: item.configured === true }]
  })
}

/** The attempt out of a route response (`{ attempt: ... | null }`), or null. */
export function parseAttempt(value: unknown): Attempt | null {
  const attempt = record(record(value)?.attempt)
  if (attempt === undefined) return null
  if (typeof attempt.id !== 'string' || typeof attempt.key !== 'string' || !['running', 'authorized', 'cancelled', 'failed'].includes(String(attempt.phase))) {
    throw new Error('sign-in: invalid attempt')
  }
  const notices = Array.isArray(attempt.notices) ? attempt.notices.flatMap((entry: unknown): Notice[] => {
    const item = record(entry)
    if (typeof item?.message !== 'string') return []
    return [{ message: item.message, ...typeof item.url === 'string' ? { url: item.url } : {}, ...typeof item.code === 'string' ? { code: item.code } : {} }]
  }) : []
  const prompt = record(attempt.prompt)
  const shown: Prompt | undefined = typeof prompt?.id === 'string' && typeof prompt.message === 'string' && ['text', 'secret', 'select'].includes(String(prompt.kind))
    ? {
        id: prompt.id,
        kind: prompt.kind as Prompt['kind'],
        message: prompt.message,
        ...typeof prompt.placeholder === 'string' ? { placeholder: prompt.placeholder } : {},
        ...Array.isArray(prompt.options) ? { options: prompt.options.flatMap((option: unknown) => {
          const item = record(option)
          return typeof item?.id === 'string' && typeof item.label === 'string'
            ? [{ id: item.id, label: item.label, ...typeof item.description === 'string' ? { description: item.description } : {} }]
            : []
        }) } : {},
      }
    : undefined
  return {
    id: attempt.id,
    key: attempt.key,
    ...typeof attempt.method === 'string' ? { method: attempt.method } : {},
    phase: attempt.phase as Phase,
    notices,
    ...shown === undefined ? {} : { prompt: shown },
    ...typeof attempt.error === 'string' ? { error: attempt.error } : {},
  }
}

/** The providers ACRYL puts first, with the names people know them by. Everything else the Host offers sits under "More providers". */
export const FEATURED: readonly { readonly suffix: string; readonly title: string; readonly subtitle: string }[] = [
  { suffix: 'anthropic', title: 'Claude', subtitle: 'Anthropic' },
  { suffix: 'openai-codex', title: 'ChatGPT', subtitle: 'OpenAI Codex' },
]

/** The flow providers that DeepSeek's own page (account or API key) already covers, so they are not offered twice. */
export const COVERED_BY_DEEPSEEK = new Set(['llm-pi-ai/deepseek'])

export const suffixOf = (key: string): string => key.slice(key.indexOf('/') + 1)
