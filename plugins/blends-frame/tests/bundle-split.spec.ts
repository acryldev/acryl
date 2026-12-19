/** The built client splits the plugin graph (with cytoscape) and the terminal layer (with xterm) into package-local chunks fetched on demand. */
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const lib = join(root, 'lib')
const entryPath = join(lib, 'client.js')
const chunkName = 'client.GraphView.js'
const chunkPath = join(lib, chunkName)
const terminalChunkName = 'client.TerminalRuntime.js'
const terminalChunkPath = join(lib, terminalChunkName)
const settingsChunkName = 'client.AgentsSettings.js'
const settingsChunkPath = join(lib, settingsChunkName)
const toolChunkName = 'client.ToolViews.js'
const toolChunkPath = join(lib, toolChunkName)

interface Registration {
  readonly id: string
  readonly chunk?: string
  readonly factory: (require: (name: string) => unknown) => unknown
}

function registrationOf(source: string): Registration {
  let captured: Registration | undefined
  new Function('window', source)({ __ModuleLoader__: { load: (registration: Registration) => { captured = registration } } })
  if (captured === undefined) throw new Error('the script did not call __ModuleLoader__.load')
  return captured
}

describe.skipIf(!existsSync(entryPath))('the built client chunk split', () => {
  it('keeps the graph and cytoscape out of the entry bundle', () => {
    expect(readdirSync(lib).filter((name) => /^client\..+\.js$/u.test(name)).sort()).toEqual([chunkName, terminalChunkName, settingsChunkName, toolChunkName].sort())
    const entry = readFileSync(entryPath, 'utf8')
    expect(entry).toMatch(/require\.async\([`"']\.\/client\.GraphView\.js[`"']\)/u)
    expect(entry).toMatch(/require\.async\([`"']\.\/client\.TerminalRuntime\.js[`"']\)/u)
    expect(entry).toMatch(/require\.async\([`"']\.\/client\.AgentsSettings\.js[`"']\)/u)
    expect(entry).toMatch(/require\.async\([`"']\.\/client\.ToolViews\.js[`"']\)/u)
    expect(entry).not.toContain('cytoscape')
    expect(entry).not.toContain('acrylBlendsGraphCanvas')
    expect(entry).not.toContain('dshWorkspaceXtermScreen')
    expect(entry).not.toContain('xterm-dom-renderer')
    expect(entry).not.toContain('dshAgentsSection')
    expect(entry).not.toContain('Add your own agent')
    expect(entry).not.toContain('Search files')
    expect(entry).not.toContain('/api/acryl-workspace/files')
    expect(entry).not.toMatch(/Promise\.resolve\(\)\.then\(\(\)\s*=>\s*require\(/u)

    const entryRegistration = registrationOf(entry)
    expect(entryRegistration.id).toBe('@acryldev/blends-frame')
    expect(entryRegistration.chunk).toBeUndefined()
    expect(typeof entryRegistration.factory).toBe('function')

    const chunk = readFileSync(chunkPath, 'utf8')
    expect(chunk).toContain('cytoscape')
    expect(chunk).toContain('acrylBlendsGraphCanvas')
    const chunkRegistration = registrationOf(chunk)
    expect(chunkRegistration.id).toBe('@acryldev/blends-frame')
    expect(chunkRegistration.chunk).toBe(chunkName)
    expect(typeof chunkRegistration.factory).toBe('function')
  })

  it('keeps the terminal layer and xterm in its own chunk', () => {
    const terminalChunk = readFileSync(terminalChunkPath, 'utf8')
    expect(terminalChunk).toContain('dshWorkspaceXtermScreen')
    expect(terminalChunk).toContain('xterm-dom-renderer')
    expect(terminalChunk).toContain('xterm-viewport')
    const registration = registrationOf(terminalChunk)
    expect(registration.id).toBe('@acryldev/blends-frame')
    expect(registration.chunk).toBe(terminalChunkName)
    expect(typeof registration.factory).toBe('function')
    expect([...new Set([...terminalChunk.matchAll(/require\("([^"]+)"\)/gu)].map((match) => match[1]))]).toEqual([])
    expect(terminalChunk).not.toMatch(/require\((['"])\.\//u)
  })

  it('keeps Settings > Agents and its styles in their own chunk', () => {
    const settingsChunk = readFileSync(settingsChunkPath, 'utf8')
    expect(settingsChunk).toContain('dshAgentsSection')
    expect(settingsChunk).toContain('Add your own agent')
    const registration = registrationOf(settingsChunk)
    expect(registration.id).toBe('@acryldev/blends-frame')
    expect(registration.chunk).toBe(settingsChunkName)
    expect(typeof registration.factory).toBe('function')
    expect([...new Set([...settingsChunk.matchAll(/require\("([^"]+)"\)/gu)].map((match) => match[1]))].sort()).toEqual(['react', 'react/jsx-runtime'])
    expect(settingsChunk).not.toMatch(/require\((['"])\.\//u)
  })

  it('keeps the Files and Git tools in their own chunk', () => {
    const toolChunk = readFileSync(toolChunkPath, 'utf8')
    expect(toolChunk).toContain('Search files')
    expect(toolChunk).toContain('/api/acryl-workspace/files')
    const registration = registrationOf(toolChunk)
    expect(registration.id).toBe('@acryldev/blends-frame')
    expect(registration.chunk).toBe(toolChunkName)
    expect(typeof registration.factory).toBe('function')
    expect(
      [...new Set([...toolChunk.matchAll(/require\("([^"]+)"\)/gu)].map((match) => match[1]))].sort(),
    ).toEqual(['@acryldev/versions/client', 'react', 'react/jsx-runtime'])
    expect(toolChunk).not.toMatch(/require\((['"])\.\//u)
  })

  it('keeps the chunks self-contained and ships them in the package', () => {
    const chunk = readFileSync(chunkPath, 'utf8')
    expect([...new Set([...chunk.matchAll(/require\("([^"]+)"\)/gu)].map((match) => match[1]))].sort()).toEqual(['react', 'react/jsx-runtime'])
    expect(chunk).not.toMatch(/require\((['"])\.\//u)
    expect(readFileSync(entryPath, 'utf8')).not.toMatch(/require\((['"])\.\/client\./u)

    const manifest = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')) as {
      files?: string[]
      acryl?: { artifacts?: { plugins?: string[] } }
    }
    expect(manifest.files).toContain('lib/**')
    expect(manifest.acryl?.artifacts?.plugins).toContain(`./lib/${chunkName}`)
    expect(manifest.acryl?.artifacts?.plugins).toContain(`./lib/${terminalChunkName}`)
    expect(manifest.acryl?.artifacts?.plugins).toContain(`./lib/${settingsChunkName}`)
    expect(manifest.acryl?.artifacts?.plugins).toContain(`./lib/${toolChunkName}`)
  })
})
