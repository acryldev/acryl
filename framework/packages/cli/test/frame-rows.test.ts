/**
 * The generated `frame/app-plugins.mjs`: the app's own rows run under a router view that adds the frame's canvas prefix, so a plugin's
 * `ctx.router.route('/board')` answers `/app/board` in the canvas and `/board` on the app's own server (docs/plans/ide-host-inversion.md, the
 * app-route prefix fix).
 */

import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Acryl } from '@acryldev/blends'
import * as router from '@acryldev/blends/cordis/router'
import { Context, type Fiber } from '@deepseek-ai/cordis'
import { describe, expect, it } from 'vitest'
import { appFrameRows, appPluginsRow } from '../src/frame-rows'

const row = appPluginsRow('/app')

/** The mapping exactly as the generated row runs it (the row is app code; the test evaluates its own function text). */
function rowRoutePath(): (prefix: string, path: string) => string {
  const match = /function prefixedAppRoute\(prefix, path\) \{[\s\S]*?\n\}/u.exec(row)
  if (match === null) throw new Error('the generated row has no prefixedAppRoute')
  return new Function(`return (${match[0]})`)() as (prefix: string, path: string) => string
}

/** The router view exactly as the generated row builds it. */
function rowRouter(): (router: object, prefix: string) => { request(input: unknown): unknown } {
  const source =
    /function prefixedAppRoute[\s\S]*?\n\}\n[\s\S]*?function appRouter\(router, prefix\) \{[\s\S]*?\n\}/u.exec(
      row,
    )
  if (source === null) throw new Error('the generated row has no appRouter')
  return new Function(`${source[0]}\nreturn appRouter`)() as never
}

describe('the generated app-plugins row', () => {
  it("a plugin's own request finds its route under the prefix, so its install check passes in the frame", () => {
    const asked: unknown[] = []
    const view = rowRouter()({ request: (input: unknown) => asked.push(input) }, '/app')
    view.request('/pomodoro')
    view.request('/app/pomodoro')
    const whole = new Request('http://x/pomodoro')
    view.request(whole)
    expect(asked).toEqual(['/app/pomodoro', '/app/pomodoro', whole])
  })

  it('runs the app rows under a router whose mounts land under the frame prefix', () => {
    expect(row).toContain("import { composeInto } from '../src/app.ts'")
    expect(row).toContain(
      'const fibers = await composeInto(appScope, ctx.appInstance, { host: true })',
    )
  })

  it('maps a plugin route under the prefix, keeping a route already under it as it is', () => {
    const prefixedAppRoute = rowRoutePath()
    expect(prefixedAppRoute('/app', '/board')).toBe('/app/board')
    expect(prefixedAppRoute('/app', 'board')).toBe('/app/board')
    expect(prefixedAppRoute('/app', '/')).toBe('/app')
    expect(prefixedAppRoute('/app', '/app')).toBe('/app')
    expect(prefixedAppRoute('/app', '/app/client')).toBe('/app/client')
    // A nested app path keeps its own segments: only the frame's prefix is added.
    expect(prefixedAppRoute('/app', '/board/item')).toBe('/app/board/item')
    // No prefix (a host without the canvas): the app's paths stay as they are.
    expect(prefixedAppRoute('', '/board')).toBe('/board')
    expect(prefixedAppRoute('/', '/board')).toBe('/board')
  })

  it("a plugin's route is the plugin's own: it answers under the prefix, and stops answering when that plugin alone is removed", async () => {
    // The row as generated, with the app's composeInto handed in: it mounts one plugin of the app, as the extensions row mounts a pulled one. The
    // router is the one the generated host loads (acrylblends/cordis/router).
    const apply = new Function(
      'composeInto',
      `${row.replace(/^import .*$/mu, '').replaceAll('export ', '')}\nreturn apply`,
    )((scope: Context) => {
      const fiber = scope.plugin({
        name: 'timer',
        inject: ['router'],
        apply: (plugin: Context) => {
          plugin.router.route(
            '/',
            new Acryl().get('/timer', (c) => c.json({ from: 'timer' })),
          )
        },
      })
      mounted.push(fiber)
      return Promise.resolve([fiber])
    }) as (ctx: Context, config: object) => Promise<void>
    const mounted: Fiber[] = []
    const host = new Context()
    await host.plugin(router).await()
    host.provide('appInstance', {})
    await host
      .plugin({ name: 'app-plugins', inject: ['router'], apply: (ctx: Context) => apply(ctx, {}) })
      .await()
    const [timer] = mounted
    if (timer === undefined) throw new Error('the row mounted no plugin')
    await timer.await()
    expect(await (await host.router.request('/app/timer')).json()).toEqual({ from: 'timer' })
    await timer.dispose()
    expect((await host.router.request('/app/timer')).status).toBe(404)
  })
})

describe("the app-plugins row isolates only the services of the app's own plugins", () => {
  it("leaves the host's router out: the blank template's router row is the host's, even with plugins/router in the app", () => {
    const app = mkdtempSync(join(tmpdir(), 'frame-rows-'))
    try {
      const template = join(import.meta.dirname, '..', 'templates', 'blank')
      writeFileSync(join(app, 'blend.yaml'), readFileSync(join(template, 'blend.yaml'), 'utf8'))
      const plugin = (folder: string, text: string) => {
        mkdirSync(join(app, 'plugins', folder), { recursive: true })
        writeFileSync(join(app, 'plugins', folder, 'index.ts'), text)
      }
      plugin('router', "ctx.provide('router')")
      plugin('home', "super(ctx, 'home')")
      const { rows } = appFrameRows(app, {
        appTs: 'export async function composeInto() {}',
        hasFrame: true,
      })
      expect(rows.find((row) => row.id === 'app-plugins')?.isolate).toEqual({ home: true })
    } finally {
      rmSync(app, { recursive: true, force: true })
    }
  })

  it('leaves shareLive out: the host door reads it for Control Center (the Share live button)', () => {
    const app = mkdtempSync(join(tmpdir(), 'frame-rows-'))
    try {
      const template = join(import.meta.dirname, '..', 'templates', 'todo')
      writeFileSync(join(app, 'blend.yaml'), readFileSync(join(template, 'blend.yaml'), 'utf8'))
      mkdirSync(join(app, 'plugins', 'share-live'), { recursive: true })
      writeFileSync(
        join(app, 'plugins', 'share-live', 'index.ts'),
        "ctx.provide('shareLive', controller)",
      )
      const { rows } = appFrameRows(app, {
        appTs: 'export async function composeInto() {}',
        hasFrame: true,
      })
      expect(rows.find((row) => row.id === 'app-plugins')?.isolate).toBeUndefined()
    } finally {
      rmSync(app, { recursive: true, force: true })
    }
  })
})
