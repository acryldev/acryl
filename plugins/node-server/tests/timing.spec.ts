/** Spec 001 T101: ACRYL_TIMING=1 prints "host listening" and "first page served"; nothing prints without it. */
import { Context } from '@deepseek-ai/cordis'
import { Acryl, apply as routerApply, name as routerName } from '@acryldev/router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import * as nodeServer from '../src/index.ts'

const contexts: Context[] = []

afterEach(async () => {
  vi.restoreAllMocks()
  delete process.env.ACRYL_TIMING
  while (contexts.length > 0) await contexts.pop()?.fiber.dispose()
})

/** A router and the adapter, listening, with one page. */
async function boot(): Promise<Context> {
  const ctx = new Context()
  contexts.push(ctx)
  await ctx.plugin({ name: routerName, apply: routerApply })
  const fiber = ctx.plugin(nodeServer, {})
  await fiber
  ctx.router.route('/', new Acryl().get('/page', (c) => c.text('page')))
  return ctx
}

const timingLines = (log: { mock: { calls: unknown[][] } }): string[] =>
  log.mock.calls
    .map((call) => String(call[0]))
    .filter((line) => line.startsWith('acryl timing:'))

describe('the startup timings', () => {
  it('ACRYL_TIMING=1 prints "host listening" and "first page served"', async () => {
    process.env.ACRYL_TIMING = '1'
    const log = vi.spyOn(console, 'log').mockImplementation(() => {})
    const ctx = await boot()
    await (await fetch(`${ctx.nodeServer.url}/page`)).text()
    const lines = timingLines(log)
    expect(lines.some((line) => /^acryl timing: host listening \d+$/u.test(line))).toBe(true)
    expect(lines.some((line) => /^acryl timing: first page served \d+$/u.test(line))).toBe(true)
  })

  it('prints nothing without it', async () => {
    const log = vi.spyOn(console, 'log').mockImplementation(() => {})
    const ctx = await boot()
    await (await fetch(`${ctx.nodeServer.url}/page`)).text()
    expect(timingLines(log)).toEqual([])
  })
})
