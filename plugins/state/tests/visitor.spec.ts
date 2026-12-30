/** On the shared visitor listener only app-owned state keys exist; framework keys stay 404, and the normal listener keeps both. */
import { Context } from '@deepseek-ai/cordis'
import { apply as routerApply, name as routerName } from '@acryldev/router'
import * as nodeServer from '@acryldev/node-server'
import { afterEach, describe, expect, it } from 'vitest'
import WebSocket from 'ws'
import { apply, name } from '../src/index.ts'

const contexts: Context[] = []
afterEach(async () => {
  while (contexts.length > 0) await contexts.pop()?.fiber.dispose()
})

describe('state on the shared visitor listener', () => {
  it('serves only app-owned cells and keeps framework cells hidden', async () => {
    const ctx = new Context()
    contexts.push(ctx)
    await ctx.plugin({ name: routerName, apply: routerApply })
    await ctx.plugin({ name, apply })
    await ctx.plugin(nodeServer, { hostname: '127.0.0.1', port: 0 })
    const state = ctx.state
    const frameworkCell = state.cell('framework.secret', 'hidden')
    let updateApp!: (value: number) => void
    const app = {
      name: 'app-state',
      inject: ['state'],
      apply(a: Context) {
        const cell = a.state.cell('app.count', 1)
        updateApp = (value: number) => { cell.set(value) }
      },
    }
    await ctx.extend({ [Symbol.for('@acryldev/app-owned')]: true }).plugin(app)
    const sharedPort = await ctx.sharedApp.start()
    const shared = `http://127.0.0.1:${String(sharedPort)}`

    expect(await (await fetch(`${shared}/api/state`)).json()).toEqual({ keys: ['app.count'] })
    expect(await (await fetch(`${shared}/api/state/app.count`)).json()).toEqual({ key: 'app.count', value: 1 })
    expect((await fetch(`${shared}/api/state/framework.secret`)).status).toBe(404)
    expect((await (await fetch(`${shared}/api/state/client.js`)).text()).includes('watch')).toBe(true)

    const ws = new WebSocket(`ws://127.0.0.1:${String(sharedPort)}/api/state/ws`)
    await new Promise<void>((resolve, reject) => { ws.once('open', () => resolve()); ws.once('error', reject) })
    const frames: string[] = []
    const next = (needle: string) => new Promise<string>((resolve, reject) => {
      const timer = setTimeout(() => { reject(new Error(`no frame containing ${needle}; saw ${frames.join(' | ')}`)) }, 2000)
      const onMessage = (data: WebSocket.RawData) => {
        const text = String(data)
        frames.push(text)
        if (text.includes(needle)) { clearTimeout(timer); ws.off('message', onMessage); resolve(text) }
      }
      ws.on('message', onMessage)
    })
    const got = next('"app.count"')
    ws.send(JSON.stringify({ t: 'sub', key: 'app.count' }))
    expect(JSON.parse(await got)).toEqual({ key: 'app.count', value: 1 })
    const changed = next('"value":2')
    updateApp(2)
    expect(JSON.parse(await changed)).toEqual({ key: 'app.count', value: 2 })
    const refused = next('no such state')
    ws.send(JSON.stringify({ t: 'sub', key: 'framework.secret' }))
    expect(JSON.parse(await refused)).toEqual({ key: 'framework.secret', error: 'no such state' })
    ws.close()

    // The normal listener still serves both cells.
    const normal = ctx.nodeServer.url
    expect(await (await fetch(`${normal}/api/state/framework.secret`)).json()).toEqual({ key: 'framework.secret', value: 'hidden' })
    expect(frameworkCell.get()).toBe('hidden')
  })
})
