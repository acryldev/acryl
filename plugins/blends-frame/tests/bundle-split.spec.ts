/** The built client splits the plugin graph (and cytoscape) into a package-local chunk the Module Loader fetches on demand. */
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const lib = join(root, 'lib')
const entryPath = join(lib, 'client.js')
const chunkName = 'client.GraphView.js'
const chunkPath = join(lib, chunkName)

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
    expect(readdirSync(lib).filter((name) => /^client\..+\.js$/u.test(name))).toEqual([chunkName])
    const entry = readFileSync(entryPath, 'utf8')
    expect(entry).toMatch(/require\.async\([`"']\.\/client\.GraphView\.js[`"']\)/u)
    expect(entry).not.toContain('cytoscape')
    expect(entry).not.toContain('acrylBlendsGraphCanvas')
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

  it('keeps the chunk self-contained and ships it in the package', () => {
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
  })
})
