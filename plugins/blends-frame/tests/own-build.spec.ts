/** `acrylblends own` builds a copy of the package from its published files: that build must emit the graph and terminal chunks too. */
import { spawnSync } from 'node:child_process'
import { copyFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, expect, it } from 'vitest'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const roots: string[] = []

afterEach(() => {
  for (const created of roots.splice(0)) rmSync(created, { recursive: true, force: true })
})

const npmBin: readonly [string, ...string[]] =
  process.platform === 'win32'
    ? [process.execPath, join(dirname(process.execPath), 'node_modules', 'npm', 'bin', 'npm-cli.js')]
    : ['npm']
const npm = (cwd: string, args: readonly string[]) => {
  const [command, ...prefix] = npmBin
  return spawnSync(command, [...prefix, ...args], { cwd, encoding: 'utf8' })
}

it('builds the published files and emits the graph chunk beside the entry', () => {
  const packed = npm(root, ['pack', '--dry-run', '--json', '--ignore-scripts'])
  expect(packed.status, String(packed.stdout) + String(packed.stderr)).toBe(0)
  const report = JSON.parse(String(packed.stdout)) as { files: { path: string }[] }[]
  const files = (report[0]?.files ?? []).map((file) => file.path)
  expect(files).toContain('tsdown.config.ts')
  expect(files).toContain('src/client/GraphView.tsx')

  const copy = mkdtempSync(join(tmpdir(), 'acryl-own-build-'))
  roots.push(copy)
  for (const file of files.filter((path) => !path.startsWith('lib/'))) {
    mkdirSync(dirname(join(copy, file)), { recursive: true })
    copyFileSync(join(root, file), join(copy, file))
  }
  if (process.platform === 'win32') {
    // A junction for the whole node_modules breaks pnpm's relative package links on Windows; link each declared package to its real folder and copy the bin shims.
    const manifest = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')) as {
      dependencies?: Record<string, string>
      devDependencies?: Record<string, string>
      optionalDependencies?: Record<string, string>
    }
    const modules = join(copy, 'node_modules')
    mkdirSync(modules, { recursive: true })
    const names = new Set([...Object.keys(manifest.dependencies ?? {}), ...Object.keys(manifest.devDependencies ?? {}), ...Object.keys(manifest.optionalDependencies ?? {})])
    for (const name of names) {
      const target = join(modules, name)
      mkdirSync(dirname(target), { recursive: true })
      symlinkSync(realpathSync(join(root, 'node_modules', name)), target, 'junction')
    }
    cpSync(join(root, 'node_modules', '.bin'), join(modules, '.bin'), { recursive: true })
  } else {
    symlinkSync(join(root, 'node_modules'), join(copy, 'node_modules'), 'dir')
  }

  const built = npm(copy, ['run', 'build'])
  expect(built.status, built.stdout + built.stderr).toBe(0)
  const entry = join(copy, 'lib', 'client.js')
  const chunk = join(copy, 'lib', 'client.GraphView.js')
  const terminalChunk = join(copy, 'lib', 'client.TerminalRuntime.js')
  const settingsChunk = join(copy, 'lib', 'client.AgentsSettings.js')
  const toolChunk = join(copy, 'lib', 'client.ToolViews.js')
  expect(existsSync(entry)).toBe(true)
  expect(existsSync(chunk)).toBe(true)
  expect(existsSync(terminalChunk)).toBe(true)
  expect(existsSync(settingsChunk)).toBe(true)
  expect(existsSync(toolChunk)).toBe(true)
  const entrySource = readFileSync(entry, 'utf8')
  expect(entrySource).toMatch(/require\.async\([`"']\.\/client\.GraphView\.js[`"']\)/u)
  expect(entrySource).toMatch(/require\.async\([`"']\.\/client\.TerminalRuntime\.js[`"']\)/u)
  expect(entrySource).toMatch(/require\.async\([`"']\.\/client\.AgentsSettings\.js[`"']\)/u)
  expect(entrySource).toMatch(/require\.async\([`"']\.\/client\.ToolViews\.js[`"']\)/u)
  expect(entrySource).not.toContain('cytoscape')
  expect(entrySource).not.toContain('dshWorkspaceXtermScreen')
  expect(entrySource).not.toContain('dshAgentsSection')
  expect(entrySource).not.toContain('Search files')
  expect(readFileSync(chunk, 'utf8')).toMatch(/chunk:\s*[`"']client\.GraphView\.js[`"']/u)
  expect(readFileSync(terminalChunk, 'utf8')).toMatch(/chunk:\s*[`"']client\.TerminalRuntime\.js[`"']/u)
  expect(readFileSync(settingsChunk, 'utf8')).toMatch(/chunk:\s*[`"']client\.AgentsSettings\.js[`"']/u)
  expect(readFileSync(toolChunk, 'utf8')).toMatch(/chunk:\s*[`"']client\.ToolViews\.js[`"']/u)
}, 60_000)
