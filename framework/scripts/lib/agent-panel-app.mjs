/**
 * The old agent template's app stack (agent-panel, agent, model, tools, memory, tasks, state, builder, openai) as a test fixture. The current agent
 * template follows the Blends frame; the plugins still exist in the library and existing apps still use them, so the gates that cover the panel, the
 * state socket, the builder loop and `add agent-panel` / `add driver-pty` build this fixture app instead of the current template.
 *
 * It starts from `init --template blank --bare` (the base plugins and scripts), writes the fixture's old template files (with the app name substituted)
 * and adds the missing library plugins through the CLI, so the data (`blend.yaml`, `src/app.ts`, `plugins/library.lock.json`) is the command's own.
 */
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const fixture = resolve(dirname(fileURLToPath(import.meta.url)), '../fixtures/agent-panel-app')
const FILES = [
  'blend.yaml',
  'tsconfig.json',
  'src/app.ts',
  'src/frame.ts',
  'src/main.ts',
  'src/routes.ts',
  'test/agent.test.ts',
  'test/app.test.ts',
  'test/builder.test.ts',
  'test/model.test.ts',
]

/** CLI plugins the old template's rows expect that `blank` does not copy. */
const PLUGINS = ['state', 'tasks', 'agent', 'openai', 'builder', 'agent-panel']

/**
 * Make the legacy agent-panel app at `app` with `cli` (this checkout's CLI source or an installed CLI's bin script), using `run(command, args, cwd)`
 * from the calling gate.
 */
export function scaffoldAgentPanelApp({ cli, app, name, scratch, run }) {
  run(
    process.execPath,
    [cli, 'init', app, '--template', 'blank', '--bare', '--name', name, '-y'],
    scratch,
  )
  rmSync(join(app, 'test'), { recursive: true, force: true })
  for (const file of FILES) {
    const target = join(app, file)
    mkdirSync(dirname(target), { recursive: true })
    writeFileSync(
      target,
      readFileSync(join(fixture, file), 'utf8').replaceAll('__APP_NAME__', name),
    )
  }
  run(process.execPath, [cli, 'add', ...PLUGINS, '--dir', app], scratch)
}
