import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { mkdirSync } from 'node:fs'
import { mkdtemp, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { pinnedInstance, withPort } from '@acryldev/instance'
import type { ToolDefinition } from '@deepseek-ai/dsh-tools'
import { createApp } from '../src/app.ts'

/** A plugin of its own: a route the app itself has can never shadow it. */
const NAME = `agent-probe-${randomBytes(3).toString('hex')}`

const SOURCE = (text: string): string => `import type { Context } from '@deepseek-ai/cordis'
import { Acryl } from '@acryldev/blends'

export const name = '${NAME}'
export const inject = ['router']

export function apply(ctx: Context) {
  ctx.router.route('/', new Acryl().get('/${NAME}', (c) => c.json({ text: ${JSON.stringify(text)} })))
}

export async function check(ctx: Context) {
  const reply = await ctx.router.request('/${NAME}')
  if (!reply.ok) throw new Error('GET /${NAME} answered ' + reply.status)
}
`

/** Throwaway homes live inside the project (`.acrylblends/` is ignored by git): a sandboxed agent may not write to the system temp folder. */
const scratch = join(fileURLToPath(new URL('..', import.meta.url)), '.acrylblends', 'test')
mkdirSync(scratch, { recursive: true })

/** DSH's tool registry, as the frame host provides it: the app tools register definitions on it and the chat reads them from it. */
class FakeTools {
  readonly definitions = new Map<string, ToolDefinition>()

  register(definition: ToolDefinition): () => void {
    if (this.definitions.has(definition.name))
      throw new Error(`tool "${definition.name}" is already registered`)
    this.definitions.set(definition.name, definition)
    return () => {
      this.definitions.delete(definition.name)
    }
  }

  schemas(): Array<{ name: string; description: string }> {
    return [...this.definitions.values()].map((definition) => ({
      name: definition.name,
      description: definition.description,
    }))
  }
}

const tick = () =>
  new Promise<void>((resolve) => {
    setTimeout(resolve, 15)
  })

/** Provide the frame host's `tools` service and wait until the app's agent-tools row has registered its tools on it. */
async function withFakeTools(app: Awaited<ReturnType<typeof createApp>>): Promise<FakeTools> {
  const fake = new FakeTools()
  const provider = app.root.plugin({
    name: 'fake-tools',
    apply(ctx: typeof app.root) {
      ctx.provide('tools' as never, fake as never)
    },
  })
  await provider
  for (let waited = 0; waited < 2000 && fake.definitions.size === 0; waited += 15) await tick()
  return fake
}

async function call(
  fake: FakeTools,
  name: string,
  args: Record<string, unknown> = {},
): Promise<Record<string, unknown>> {
  const definition = fake.definitions.get(name)
  assert.ok(definition, `tool ${name} is registered`)
  const value = await definition.execute(args, { signal: new AbortController().signal } as never)
  return JSON.parse(String(value)) as Record<string, unknown>
}

test("the app tools register on DSH's tools registry and build, update, restore and remove a plugin in the running app", async () => {
  const project = await mkdtemp(join(scratch, 'agent-tools-project-'))
  const chosen = withPort(pinnedInstance(join(project, '.acrylblends'), { root: project }), 0)
  let app = await createApp(chosen, { listen: false })
  try {
    const fake = await withFakeTools(app)
    assert.deepEqual([...fake.definitions.keys()].sort(), [
      'install_plugin',
      'list_plugins',
      'package_plugin',
      'read_plugin',
      'remove_plugin',
      'write_plugin',
    ])
    const listed = await call(fake, 'list_plugins')
    assert.ok(Array.isArray(listed.installed))

    // The chat writes a plugin and installs it live; the running app answers its route.
    const written = await call(fake, 'write_plugin', {
      name: NAME,
      files: { 'index.ts': SOURCE('Hello') },
    })
    assert.equal(written.ok, true)
    assert.deepEqual(written.written, ['index.ts'])
    assert.equal((await call(fake, 'read_plugin', { name: NAME })).text, SOURCE('Hello'))
    const installed = await call(fake, 'install_plugin', { name: NAME })
    assert.equal(installed.ok, true)
    assert.equal(installed.state, 'active')
    assert.deepEqual(await (await app.root.router.request(`/${NAME}`)).json(), { text: 'Hello' })

    // An update replaces it, and a broken update brings the previous version back.
    await call(fake, 'write_plugin', { name: NAME, files: { 'index.ts': SOURCE('Bonjour') } })
    assert.equal((await call(fake, 'install_plugin', { name: NAME })).action, 'updated')
    assert.deepEqual(await (await app.root.router.request(`/${NAME}`)).json(), { text: 'Bonjour' })
    await call(fake, 'write_plugin', {
      name: NAME,
      files: {
        'index.ts': `export const name = '${NAME}'\nexport function apply() { throw new Error('refuses to start') }\n`,
      },
    })
    const broken = await call(fake, 'install_plugin', { name: NAME })
    assert.equal(broken.ok, false)
    assert.equal(broken.restoredPrevious, true)
    assert.deepEqual(await (await app.root.router.request(`/${NAME}`)).json(), { text: 'Bonjour' })
    await call(fake, 'write_plugin', { name: NAME, files: { 'index.ts': SOURCE('Hello') } })
    await call(fake, 'install_plugin', { name: NAME })

    // A restart keeps what was built.
    await app.stop()
    app = await createApp(chosen, { listen: false })
    assert.deepEqual(await (await app.root.router.request(`/${NAME}`)).json(), { text: 'Hello' })

    const restarted = await withFakeTools(app)
    const packaged = await call(restarted, 'package_plugin', {
      name: NAME,
      description: 'A probe made by the agent tools test.',
    })
    assert.equal(packaged.ok, true)
    assert.equal(typeof packaged.tarball, 'string')

    // Removing it from the running app and its folder takes the route away.
    assert.equal(
      (await call(restarted, 'remove_plugin', { name: NAME, deleteSource: true })).ok,
      true,
    )
    assert.equal((await app.root.router.request(`/${NAME}`)).status, 404)
  } finally {
    await app.stop()
    await rm(project, { recursive: true, force: true })
  }
})

test('the agent tools refuse a bad name, a path outside the plugin folder, and a file that is not text', async () => {
  const project = await mkdtemp(join(scratch, 'agent-tools-refusals-'))
  const chosen = withPort(pinnedInstance(join(project, '.acrylblends'), { root: project }), 0)
  const app = await createApp(chosen, { listen: false })
  try {
    const fake = await withFakeTools(app)
    const rejects = (name: string, args: Record<string, unknown>, pattern: RegExp) =>
      assert.rejects(() => call(fake, name, args), pattern)
    await rejects(
      'write_plugin',
      { name: 'Bad Name', files: { 'index.ts': 'x' } },
      /lowercase letters/,
    )
    await rejects(
      'write_plugin',
      { name: NAME, files: { '../outside.ts': 'x' } },
      /inside the plugin folder/,
    )
    await rejects(
      'write_plugin',
      { name: NAME, files: { 'index.ts': 'x', 'run.sh': 'x' } },
      /only \.ts/,
    )
    await rejects('write_plugin', { name: NAME, files: { 'index.ts': 42 } }, /must be text/)
    await rejects('read_plugin', { name: NAME }, /does not exist/)
  } finally {
    await app.stop()
    await rm(project, { recursive: true, force: true })
  }
})
