/**
 * DSH's upstream-skills download path with tar 8.0.2+ (the Dependabot floor). The workspace carries a pnpm patch that
 * moves @deepseek-ai/dsh-upstream-skills@0.3.0-rc.4 from tar 7's streaming `list()` to tar 8's `Parser` class
 * (specs/001-acryl-refactor-improvements-and-tech-debt/tasks.md T101 upstream request).
 */
import { createHash } from 'node:crypto'
import { createServer } from 'node:http'
import { readFileSync, statSync } from 'node:fs'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { gzipSync } from 'node:zlib'
import type { AddressInfo } from 'node:net'
import { Context } from '@deepseek-ai/cordis'
import SkillRegistry from '@deepseek-ai/dsh-skill'
import { afterEach, describe, expect, it } from 'vitest'

const require = createRequire(import.meta.url)
const baseRequire = createRequire(require.resolve('@deepseek-ai/dsh-base/package.json'))
const upstreamSkillsEntry = baseRequire.resolve('@deepseek-ai/dsh-upstream-skills')
const tarVersion = JSON.parse(
  readFileSync(createRequire(upstreamSkillsEntry).resolve('tar/package.json'), 'utf8'),
).version as string
const UpstreamSkills = (await import(pathToFileURL(upstreamSkillsEntry).href)).default as never

const ROOT = 'skills-repo-0123456789abcdef0123456789abcdef01234567'
const SELECTION = {
  repository: 'vendor/skills-repo',
  commit: '0123456789abcdef0123456789abcdef01234567',
  directory: 'skills',
  exclude: ['skills/alpha/scripts/init.py'],
  license: 'LICENSE',
} as const
const KEPT: Readonly<Record<string, string>> = {
  LICENSE: 'MIT License\n',
  'skills/alpha/SKILL.md': '# Alpha\n\nSee references/a.md.\n',
  'skills/alpha/references/a.md': 'multibyte\n',
  'skills/beta/SKILL.md': '# Beta\n',
}
const ENTRY = '---\nname: vendor\ndescription: Vendor plugin guides.\n---\n\n# Vendor\n\nOpen `skills/alpha/SKILL.md`.\n'
const BASE = 'https://skills.test'

interface Entry {
  readonly path: string
  readonly type?: string
  readonly content?: string
  readonly linkpath?: string
}

function octal(value: number, width: number): string {
  return `${value.toString(8).padStart(width - 1, '0')}\0`
}

function header(entry: Entry, size: number): Buffer {
  const block = Buffer.alloc(512)
  block.write(entry.path, 0, 100, 'utf8')
  block.write(octal(entry.type === '5' ? 0o755 : 0o644, 8), 100, 8, 'ascii')
  block.write(octal(0, 8), 108, 8, 'ascii')
  block.write(octal(0, 8), 116, 8, 'ascii')
  block.write(octal(size, 12), 124, 12, 'ascii')
  block.write(octal(0, 12), 136, 12, 'ascii')
  block.fill(0x20, 148, 156)
  block.write(entry.type ?? '0', 156, 1, 'ascii')
  if (entry.linkpath !== undefined) block.write(entry.linkpath, 157, 100, 'utf8')
  block.write('ustar\0', 257, 6, 'ascii')
  block.write('00', 263, 2, 'ascii')
  let checksum = 0
  for (const byte of block) checksum += byte
  block.write(`${checksum.toString(8).padStart(6, '0')}\0 `, 148, 8, 'ascii')
  return block
}

function tarball(entries: readonly Entry[]): Buffer {
  const blocks: Buffer[] = []
  for (const entry of entries) {
    const content = Buffer.from(entry.content ?? '')
    blocks.push(header(entry, content.length))
    if (content.length > 0) {
      blocks.push(content, Buffer.alloc((512 - (content.length % 512)) % 512))
    }
  }
  blocks.push(Buffer.alloc(1024))
  return gzipSync(Buffer.concat(blocks))
}

function pinned(): { bytes: number; sha256: string } {
  const hash = createHash('sha256')
  let bytes = 0
  for (const [path, content] of Object.entries(KEPT).toSorted(([left], [right]) => (left < right ? -1 : 1))) {
    const data = Buffer.from(content)
    bytes += data.length
    hash.update(`${path}\0${String(data.length)}\0`).update(data)
  }
  return { bytes, sha256: hash.digest('hex') }
}

const archiveEntries: Entry[] = [
  { path: `${ROOT}/`, type: '5' },
  { path: `${ROOT}/README.md`, content: 'upstream readme\n' },
  { path: `${ROOT}/bin/cli`, type: '2', linkpath: '../dist/cli' },
  { path: `${ROOT}/skills/`, type: '5' },
  { path: `${ROOT}/skills/alpha/scripts/init.py`, content: 'print("init")\n' },
  ...Object.entries(KEPT).map(([path, content]) => ({ path: `${ROOT}/${path}`, content })),
]
const archive = tarball(archiveEntries)
const linkOutsideArchive = tarball([
  ...archiveEntries,
  { path: `${ROOT}/skills/alpha/link`, type: '2', linkpath: '../../../outside' },
])
const zstdMagicArchive = Buffer.from([0x28, 0xb5, 0x2f, 0xfd])

const cleanups: Array<() => Promise<void> | void> = []
afterEach(async () => {
  for (const cleanup of cleanups.splice(0).reverse()) await cleanup()
})

describe('dsh-upstream-skills extraction with tar 8.0.2+', () => {
  async function startService(archiveBytes: Buffer) {
    const [major = 0, minor = 0, patch = 0] = tarVersion.split('.').map(Number)
    expect(major > 8 || (major === 8 && (minor > 0 || (minor === 0 && patch >= 2)))).toBe(true)

    const server = createServer((request, response) => {
      if (request.url === `/${SELECTION.repository}/tar.gz/${SELECTION.commit}`) {
        response.writeHead(200, { 'content-type': 'application/x-gzip' }).end(archiveBytes)
      } else {
        response.writeHead(404).end('not found')
      }
    })
    await new Promise<void>((resolve) => { server.listen(0, '127.0.0.1', resolve) })
    cleanups.push(() => new Promise<void>((resolve) => { server.closeAllConnections(); server.close(() => resolve()) }))
    const base = `http://127.0.0.1:${String((server.address() as AddressInfo).port)}`

    const home = await mkdtemp(join(tmpdir(), 'acryl-upstream-skills-'))
    cleanups.push(() => rm(home, { recursive: true, force: true }))
    const entryDir = await mkdtemp(join(tmpdir(), 'acryl-upstream-skills-entry-'))
    cleanups.push(() => rm(entryDir, { recursive: true, force: true }))
    const entry = join(entryDir, 'SKILL.md')
    await writeFile(entry, ENTRY)

    const savedHome = process.env.DSH_HOME
    process.env.DSH_HOME = home
    cleanups.push(() => {
      if (savedHome === undefined) delete process.env.DSH_HOME
      else process.env.DSH_HOME = savedHome
    })
    const realFetch = globalThis.fetch
    globalThis.fetch = ((input: string | URL | Request, init?: RequestInit) =>
      realFetch(String(input).replace(BASE, base), init)) as typeof fetch
    cleanups.push(() => { globalThis.fetch = realFetch })

    const ctx = new Context()
    cleanups.push(() => ctx.fiber.dispose())
    await ctx.plugin(SkillRegistry)
    await ctx.plugin(UpstreamSkills, { skillsUrls: [BASE], skillsTimeoutMs: 10_000 })
    const set = { ...SELECTION, ...pinned() }
    const handle = (ctx as unknown as {
      upstreamSkills: {
        register(registration: { name: string; entry: string; set: typeof set }): {
          directory: string
          install(signal: AbortSignal): Promise<void>
          dispose(): void
        }
      }
    }).upstreamSkills.register({ name: 'vendor', entry, set })
    cleanups.push(() => handle.dispose())
    return { handle, set, home }
  }

  it('installs the pinned files through the installed service and its HTTP archive path', async () => {
    const { handle, set, home } = await startService(archive)
    await handle.install(new AbortController().signal)
    for (const [path, content] of Object.entries(KEPT)) {
      expect(await readFile(join(handle.directory, path), 'utf8')).toBe(content)
    }
    expect(handle.directory).toBe(join(home, 'cache', 'vendor', `skills-${set.sha256.slice(0, 16)}`))
    expect(dirname(handle.directory)).toBe(join(home, 'cache', 'vendor'))
  })

  it('refuses a kept file that is a link pointing outside its folder', async () => {
    const { handle } = await startService(linkOutsideArchive)
    const error = await handle.install(new AbortController().signal).catch((thrown: unknown) => thrown)
    expect(error).toBeInstanceOf(Error)
    expect(String((error as Error).cause)).toContain('not a regular file')
    expect(statSync(handle.directory, { throwIfNoEntry: false })).toBeUndefined()
  })

  it('refuses a zstd header archive without crashing the process', async () => {
    const { handle } = await startService(zstdMagicArchive)
    await expect(handle.install(new AbortController().signal)).rejects.toThrow()
    expect(statSync(handle.directory, { throwIfNoEntry: false })).toBeUndefined()
  })
})
