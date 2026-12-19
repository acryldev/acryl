import type { Context } from '@deepseek-ai/cordis'

/** Ask the mounted auth provider for an entry URL of the running server (as dsh web prints it). */
export function entryUrl(ctx: Context, baseUrl: string): string {
  const webServer = ctx.get('webServer' as never)
  const entries: Array<{ label: string; url: string; open: boolean }> = []
  ;(ctx as unknown as { emit(...args: unknown[]): void }).emit(webServer, 'webserver/entry-url', baseUrl, entries)
  const entry = entries.find(candidate => candidate.open) ?? entries[0]
  if (entry === undefined) throw new Error('no webserver/entry-url entry was contributed')
  return entry.url
}
