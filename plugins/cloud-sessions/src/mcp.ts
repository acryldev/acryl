/** Minimal WebBoxes MCP client over Streamable HTTP: initialize, notifications/initialized, tools/call. The token stays in the Authorization header. */

import { redactToken } from '@acryldev/session-move'
import type { BoxStatusView, BoxView, OrganizationView, WhoAmIView } from './shared.ts'

type FetchLike = (input: string, init?: RequestInit) => Promise<Response>

/** A WebBoxes sentence meant for the person; its message is shown verbatim. */
export class WebBoxesMcpError extends Error {
  override readonly name = 'WebBoxesMcpError'
}

const mcpUrl = (base: string): string => `${base.replace(/\/+$/, '')}/mcp`

const parseBody = (text: string): unknown => {
  const trimmed = text.trim()
  if (trimmed === '') return {}
  if (trimmed.startsWith('{')) return JSON.parse(trimmed) as unknown
  for (const line of trimmed.split(/\r?\n/)) {
    if (!line.startsWith('data:')) continue
    const payload = line.slice(5).trim()
    if (payload !== '' && payload !== '[DONE]') {
      try {
        return JSON.parse(payload) as unknown
      } catch {
        // Try the next data line.
      }
    }
  }
  throw new Error('The server answered with something that is not JSON.')
}

const sentenceOf = (body: unknown, fallback: string): string => {
  if (typeof body === 'object' && body !== null) {
    const record = body as { message?: unknown; error?: unknown }
    if (typeof record.message === 'string' && record.message !== '') return record.message
    if (typeof record.error === 'string' && record.error !== '') return record.error
  }
  return fallback
}

/** The tools this plugin calls, returning their parsed result. */
export class WebBoxesMcp {
  private readonly token: string
  private sessionId: string | undefined
  private nextId = 0
  private initialized: Promise<void> | undefined

  constructor(
    private readonly base: string,
    token: string,
    private readonly fetchImpl: FetchLike = (input, init) => fetch(input, init),
  ) {
    this.token = token
  }

  private async post(payload: Record<string, unknown>): Promise<unknown> {
    let response: Response
    try {
      response = await this.fetchImpl(mcpUrl(this.base), {
        method: 'POST',
        headers: {
          authorization: `Bearer ${this.token}`,
          'content-type': 'application/json',
          accept: 'application/json, text/event-stream',
          ...(this.sessionId === undefined ? {} : { 'mcp-session-id': this.sessionId }),
        },
        body: JSON.stringify(payload),
      })
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      throw new WebBoxesMcpError(redactToken(`No answer from the server: ${message}`, this.token))
    }
    const session = response.headers.get('mcp-session-id')
    if (session !== null && session !== '') this.sessionId = session
    const text = await response.text().catch(() => '')
    if (!response.ok) {
      let parsed: unknown
      try {
        parsed = text.trim() === '' ? undefined : (JSON.parse(text) as unknown)
      } catch {
        parsed = undefined
      }
      const fallback =
        response.status === 401
          ? 'A valid WebBoxes access token is needed.'
          : `The server answered ${String(response.status)}.`
      throw new WebBoxesMcpError(redactToken(sentenceOf(parsed, fallback), this.token))
    }
    try {
      return parseBody(text)
    } catch (error) {
      throw new WebBoxesMcpError(
        redactToken(error instanceof Error ? error.message : String(error), this.token),
      )
    }
  }

  private async initialize(): Promise<void> {
    this.initialized ??= (async () => {
      const answer = await this.post({
        jsonrpc: '2.0',
        id: ++this.nextId,
        method: 'initialize',
        params: {
          protocolVersion: '2025-03-26',
          capabilities: {},
          clientInfo: { name: 'acryl', version: '0.1.0' },
        },
      })
      if (typeof answer === 'object' && answer !== null && 'error' in answer) {
        const message = sentenceOf(
          (answer as { error?: unknown }).error,
          'The WebBoxes server could not be initialized.',
        )
        throw new WebBoxesMcpError(redactToken(message, this.token))
      }
      await this.post({ jsonrpc: '2.0', method: 'notifications/initialized' })
    })()
    try {
      await this.initialized
    } catch (error) {
      this.initialized = undefined
      throw error
    }
  }

  async callTool<T>(name: string, args: Record<string, unknown> = {}): Promise<T> {
    await this.initialize()
    const answer = await this.post({
      jsonrpc: '2.0',
      id: ++this.nextId,
      method: 'tools/call',
      params: { name, arguments: args },
    })
    if (typeof answer !== 'object' || answer === null)
      throw new WebBoxesMcpError('The WebBoxes server answered nothing.')
    if ('error' in answer) {
      const message = sentenceOf(
        (answer as { error?: unknown }).error,
        `The WebBoxes call ${name} failed.`,
      )
      throw new WebBoxesMcpError(redactToken(message, this.token))
    }
    const result = (answer as { result?: unknown }).result
    if (typeof result !== 'object' || result === null)
      throw new WebBoxesMcpError(`The WebBoxes call ${name} returned no result.`)
    const record = result as { content?: unknown; structuredContent?: unknown; isError?: unknown }
    if (record.isError === true) {
      const text = Array.isArray(record.content)
        ? record.content
            .flatMap((part) =>
              typeof part === 'object' &&
              part !== null &&
              typeof (part as { text?: unknown }).text === 'string'
                ? [(part as { text: string }).text]
                : [],
            )
            .join('')
        : ''
      throw new WebBoxesMcpError(
        redactToken(text === '' ? `The WebBoxes call ${name} was refused.` : text, this.token),
      )
    }
    if (typeof record.structuredContent === 'object' && record.structuredContent !== null)
      return record.structuredContent as T
    const text = Array.isArray(record.content)
      ? record.content
          .flatMap((part) =>
            typeof part === 'object' &&
            part !== null &&
            typeof (part as { text?: unknown }).text === 'string'
              ? [(part as { text: string }).text]
              : [],
          )
          .join('')
      : ''
    if (text === '') throw new WebBoxesMcpError(`The WebBoxes call ${name} returned no content.`)
    try {
      return JSON.parse(text) as T
    } catch {
      throw new WebBoxesMcpError(redactToken(text, this.token))
    }
  }

  async whoami(): Promise<WhoAmIView> {
    const value = await this.callTool<{ name?: unknown; level?: unknown; reach?: unknown }>(
      'whoami',
    )
    return {
      name: typeof value.name === 'string' ? value.name : '',
      level: typeof value.level === 'string' ? value.level : 'read',
      reach: typeof value.reach === 'string' ? value.reach : '',
    }
  }

  async boxes(): Promise<BoxView[]> {
    const value = await this.callTool<{ boxes?: unknown }>('boxes_list', {})
    const rows = Array.isArray(value.boxes) ? value.boxes : []
    return rows.flatMap((row) => {
      if (typeof row !== 'object' || row === null) return []
      const item = row as Record<string, unknown>
      if (typeof item.id !== 'string' || typeof item.name !== 'string') return []
      return [
        {
          id: item.id,
          name: item.name,
          title: typeof item.title === 'string' ? item.title : null,
          state: typeof item.state === 'string' ? item.state : 'unknown',
          url:
            typeof item.url === 'string'
              ? item.url
              : `${this.base.replace(/\/+$/, '')}/dashboard/webboxes/${encodeURIComponent(item.name)}`,
          ...(typeof item.organization_id === 'string'
            ? { organizationId: item.organization_id }
            : {}),
        },
      ]
    })
  }

  async organizations(): Promise<OrganizationView[]> {
    const value = await this.callTool<{ organizations?: unknown }>('organizations_list', {})
    const rows = Array.isArray(value.organizations) ? value.organizations : []
    return rows.flatMap((row) => {
      if (typeof row !== 'object' || row === null) return []
      const item = row as Record<string, unknown>
      if (typeof item.id !== 'string') return []
      return [
        {
          id: item.id,
          name: typeof item.name === 'string' ? item.name : null,
          slug: typeof item.slug === 'string' ? item.slug : null,
          role: typeof item.role === 'string' ? item.role : '',
        },
      ]
    })
  }

  async createBox(input: {
    organizationId: string
    name: string
    blend?: string
    repo?: string
  }): Promise<BoxView> {
    if (input.blend !== undefined && input.repo !== undefined)
      throw new WebBoxesMcpError('A new box takes a Blend or a repository, not both.')
    const value = await this.callTool<Record<string, unknown>>('box_create', {
      organization_id: input.organizationId,
      name: input.name,
      ...(input.blend === undefined ? {} : { blend: input.blend }),
      ...(input.repo === undefined ? {} : { repo: input.repo }),
    })
    if (typeof value.id !== 'string' || typeof value.name !== 'string')
      throw new WebBoxesMcpError('The WebBoxes server did not return the new box.')
    return {
      id: value.id,
      name: value.name,
      title: typeof value.title === 'string' ? value.title : null,
      state: typeof value.state === 'string' ? value.state : 'creating',
      url:
        typeof value.url === 'string'
          ? value.url
          : `${this.base.replace(/\/+$/, '')}/dashboard/webboxes/${encodeURIComponent(value.name)}`,
      ...(typeof value.organization_id === 'string'
        ? { organizationId: value.organization_id }
        : {}),
    }
  }

  async boxStatus(boxId: string): Promise<BoxStatusView> {
    const value = await this.callTool<Record<string, unknown>>('box_get', { box_id: boxId })
    const name = typeof value.name === 'string' ? value.name : boxId
    return {
      id: typeof value.id === 'string' ? value.id : boxId,
      name,
      title: typeof value.title === 'string' ? value.title : null,
      state: typeof value.state === 'string' ? value.state : 'unknown',
      url:
        typeof value.url === 'string'
          ? value.url
          : `${this.base.replace(/\/+$/, '')}/dashboard/webboxes/${encodeURIComponent(name)}`,
      phase: typeof value.phase === 'string' ? value.phase : 'running',
      ready: typeof value.ready === 'boolean' ? value.ready : null,
      ...(typeof value.next === 'string' ? { next: value.next } : {}),
      ...(typeof value.last_error === 'string' ? { lastError: value.last_error } : {}),
      ...(typeof value.engine === 'string' ? { engine: value.engine } : {}),
    }
  }
}
