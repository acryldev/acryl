/**
 * Mounting a plugin after startup from inside a Service method (what an Extensions service does). Cordis 4.2 passes the caller's context to a
 * service method, so both `this.ctx.plugin(...)` and the context captured in the constructor mount a child that behaves like one mounted at
 * startup; the earlier Cordis shadow behavior (which threw "cannot get property router without inject" for `this.ctx`) no longer applies.
 */
import { Context, Service } from '@deepseek-ai/cordis'
import { afterEach, describe, expect, it } from 'vitest'
import { Acryl, apply, name } from '../src/index.ts'

const contexts: Context[] = []
const settle = (): Promise<void> => new Promise(resolve => setTimeout(resolve, 0))
afterEach(async () => {
  while (contexts.length > 0) await contexts.pop()?.fiber.dispose()
})

class Installer extends Service {
  private readonly owner: Context
  constructor(ctx: Context) {
    super(ctx, 'installer')
    this.owner = ctx
  }

  /** Right: mount from the context captured in the constructor. */
  async install(module: object): Promise<void> {
    await this.owner.plugin(module as { apply(ctx: Context): void })
  }

  /** `this.ctx` inside a method resolves as the caller's context under Cordis 4.2. */
  async installFromShadow(module: object): Promise<void> {
    await this.ctx.plugin(module as { apply(ctx: Context): void })
  }
}

async function system(): Promise<Context & { installer: Installer }> {
  const root = new Context()
  contexts.push(root)
  root.plugin({ name, apply })
  root.plugin({ name: 'installer', apply: (ctx: Context) => { new Installer(ctx) } })
  await settle()
  return root as Context & { installer: Installer }
}

const extension = (): object => ({
  name: 'live-ext',
  inject: ['router'],
  apply(ctx: Context): void {
    ctx.router.route('/', new Acryl().get('/live', c => c.json({ ok: true })))
  },
})

describe('live install from a service method', () => {
  it('works from the constructor context: the plugin reads ctx.router like one mounted at startup', async () => {
    const root = await system()
    await root.installer.install(extension())
    expect(await (await root.router.request('/live')).json()).toEqual({ ok: true })
  })

  it('works from this.ctx as well under Cordis 4.2', async () => {
    const root = await system()
    await root.installer.installFromShadow(extension())
    expect(await (await root.router.request('/live')).json()).toEqual({ ok: true })
  })
})
