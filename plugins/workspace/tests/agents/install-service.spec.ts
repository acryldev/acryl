import { createHash } from 'node:crypto'
import { once } from 'node:events'
import { chmodSync, createReadStream, createWriteStream, existsSync, lstatSync, readdirSync, readFileSync, readlinkSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { finished } from 'node:stream/promises'
import { createGzip, gzipSync } from 'node:zlib'
import { afterEach, describe, expect, it } from 'vitest'
import { AgentInstallError, AgentInstaller } from '../../src/agents/install-service.ts'
import { KNOWN_AGENTS, type KnownAgent } from '../../src/agents/known-agents.ts'
import { machine, type Machine } from './install-machine.ts'

let current: Machine | undefined
const fresh = (over?: Parameters<typeof machine>[0]): Machine => (current = machine(over))
afterEach(() => { current?.cleanup() })

const rejection = async (work: Promise<unknown>): Promise<AgentInstallError> => {
  const error = await work.then(() => undefined, (cause: unknown) => cause)
  expect(error).toBeInstanceOf(AgentInstallError)
  return error as AgentInstallError
}
const commands = (m: Machine): string[] => m.calls.map(call => `${call.file} ${call.args.join(' ')}`)
const mutating = (m: Machine): string[] => commands(m).filter(line => /^(npm (install|uninstall|cache)|python3|.*pip install)/.test(line))

describe('AgentInstaller.view', () => {
  it('reports the installed and the newest version of every agent that has a recipe, and which ones live in the agents folder', async () => {
    const m = fresh()
    m.versions.set('claude', '2.1.300')
    m.versions.set('aider', '0.86.2')
    m.registry.set('@anthropic-ai/claude-code', '2.1.346')
    m.registry.set('aider-chat', '0.86.2')
    writeFileSync(join(m.prefix, 'bin', 'claude'), '')
    const view = await new AgentInstaller(m.ports).view()
    expect(view.host).toEqual({ canInstall: true })
    expect(view.agents.find(a => a.id === 'claude')).toEqual({ id: 'claude', recipe: 'npm', version: '2.1.300', latest: '2.1.346', sizeBytes: 292_000_000, managed: true })
    expect(view.agents.find(a => a.id === 'aider')).toMatchObject({ recipe: 'pip', version: '0.86.2', latest: '0.86.2', managed: false })
    // Not installed: no version. The registry could not be asked: no newest version, and the row still exists.
    expect(view.agents.find(a => a.id === 'codex')).toMatchObject({ version: null, latest: null })
    expect(view.agents.find(a => a.id === 'goose')).toMatchObject({ recipe: 'binary', version: null, latest: '1.64.0', managed: false })
    expect(view.agents.find(a => a.id === 'kimi')).toMatchObject({ recipe: 'npm', version: null, latest: '2.10.1', managed: false })
  })

  it('says why this host cannot install: npm missing, or the agents folder not writable without root', async () => {
    const none = fresh()
    none.missing.add('npm')
    expect((await new AgentInstaller(none.ports).view()).host).toMatchObject({ canInstall: false, reason: expect.stringContaining('npm was not found') })
    // POSIX permissions: Windows ignores a folder's mode bits, and root writes anywhere
    if (process.platform === 'win32' || process.getuid?.() === 0) return
    const locked = fresh()
    chmodSync(join(locked.prefix, 'bin'), 0o555)
    const host = (await new AgentInstaller(locked.ports).view()).host
    expect(host).toMatchObject({ canInstall: false, reason: expect.stringContaining('administrator rights') })
    chmodSync(join(locked.prefix, 'bin'), 0o755)
  })
})

describe('AgentInstaller.install and remove', () => {
  it('installs an npm agent as the current user, then empties the npm cache; an update is the same install', async () => {
    const m = fresh()
    const installer = new AgentInstaller(m.ports)
    await installer.install('claude')
    await installer.install('claude')
    expect(mutating(m)).toEqual([
      'npm install -g @anthropic-ai/claude-code@latest', 'npm cache clean --force',
      'npm install -g @anthropic-ai/claude-code@latest', 'npm cache clean --force',
    ])
  })

  it('installs a pinned npm recipe at its exact version, including pinned runtimes', async () => {
    const m = fresh()
    const installer = new AgentInstaller(m.ports)
    await installer.install('kimi')
    await installer.install('mimo-code')
    await installer.install('omp')
    expect(mutating(m)).toEqual([
      'npm install -g @moonshot-ai/kimi-code@2.10.1', 'npm cache clean --force',
      'npm install -g @mimo-ai/cli@0.1.18', 'npm cache clean --force',
      'npm install -g @oh-my-pi/pi-coding-agent@19.8.4 bun@1.5.0', 'npm cache clean --force',
    ])
    await installer.remove('omp')
    expect(mutating(m).at(-2)).toBe('npm uninstall -g @oh-my-pi/pi-coding-agent bun')
  })

  it('reports why an npm install failed, and still empties the cache', async () => {
    const m = fresh()
    m.failing.set('install -g @openai/codex', 'npm ERR! code EACCES\nnpm ERR! permission denied')
    const error = await rejection(new AgentInstaller(m.ports).install('codex'))
    expect(error.code).toBe('install_failed')
    expect(error.message).toContain('permission denied')
    expect(mutating(m).at(-1)).toBe('npm cache clean --force')
  })

  it('removes an npm agent with npm uninstall', async () => {
    const m = fresh()
    await new AgentInstaller(m.ports).remove('pi')
    expect(mutating(m)).toEqual(['npm uninstall -g @earendil-works/pi-coding-agent', 'npm cache clean --force'])
  })

  it('puts a pip agent in its own venv, links its entry script into bin, and removes both', async () => {
    const m = fresh()
    const installer = new AgentInstaller(m.ports)
    await installer.install('aider')
    const venv = join(m.prefix, 'venvs', 'aider-chat')
    expect(mutating(m)).toEqual([`python3 -m venv ${venv}`, `${join(venv, 'bin', 'python')} -m pip install --upgrade --no-cache-dir aider-chat`])
    expect(readlinkSync(join(m.prefix, 'bin', 'aider'))).toBe(join(venv, 'bin', 'aider'))
    // An update reuses the venv.
    m.calls.length = 0
    await installer.install('aider')
    expect(mutating(m)).toEqual([`${join(venv, 'bin', 'python')} -m pip install --upgrade --no-cache-dir aider-chat`])
    await installer.remove('aider')
    expect(existsSync(venv)).toBe(false)
    expect(() => lstatSync(join(m.prefix, 'bin', 'aider'))).toThrow()
  })

  it('removes a pip agent without touching a program of the same name that was put there by hand', async () => {
    const m = fresh()
    writeFileSync(join(m.prefix, 'bin', 'aider'), 'mine')
    await new AgentInstaller(m.ports).remove('aider')
    expect(existsSync(join(m.prefix, 'bin', 'aider'))).toBe(true)
  })

  it('leaves no half-made venv behind when python3 is missing or pip fails', async () => {
    const m = fresh()
    m.missing.add('python3')
    expect((await rejection(new AgentInstaller(m.ports).install('aider'))).message).toContain('python3 was not found')
    m.missing.delete('python3')
    m.failing.set('pip install', 'No matching distribution')
    expect((await rejection(new AgentInstaller(m.ports).install('aider'))).message).toContain('No matching distribution')
    expect(existsSync(join(m.prefix, 'venvs', 'aider-chat'))).toBe(false)
  })

  describe('a release binary', () => {
    const body = new TextEncoder().encode('#!/bin/sh\necho hi\n')
    const sha256 = createHash('sha256').update(body).digest('hex')
    const url = 'https://example.test/tool'
    const tool = (checksum: string, platform = 'linux-x64'): KnownAgent => ({
      id: 'tool', label: 'Tool', command: 'tool', yoloArgs: [], homepageUrl: 'https://example.test', badge: { letter: 'T', color: '#000' },
      install: { kind: 'binary', version: '1.0.0', files: { [platform]: { url, sha256: checksum } } },
    })

    it('is written into bin, executable, once its checksum matches', async () => {
      const m = fresh()
      m.downloads.set(url, body)
      await new AgentInstaller(m.ports, [tool(sha256)]).install('tool')
      // Windows has no execute bit
      if (process.platform !== 'win32') expect(statSync(join(m.prefix, 'bin', 'tool')).mode & 0o111).not.toBe(0)
      expect(existsSync(join(m.prefix, 'bin', 'tool.part'))).toBe(false)
      await new AgentInstaller(m.ports, [tool(sha256)]).remove('tool')
      expect(existsSync(join(m.prefix, 'bin', 'tool'))).toBe(false)
    })

    it('creates the agents prefix when a fresh box does not have it yet', async () => {
      const m = fresh()
      rmSync(m.prefix, { recursive: true, force: true })
      m.downloads.set(url, body)
      await new AgentInstaller(m.ports, [tool(sha256)]).install('tool')
      expect(readFileSync(join(m.prefix, 'bin', 'tool'), 'utf8')).toBe('#!/bin/sh\necho hi\n')
    })

    it('checks a sha512 binary recipe when the manifest publishes sha512', async () => {
      const m = fresh()
      const sha512 = createHash('sha512').update(body).digest('hex')
      const tool512: KnownAgent = {
        id: 'tool', label: 'Tool', command: 'tool', yoloArgs: [], homepageUrl: 'https://example.test', badge: { letter: 'T', color: '#000' },
        install: { kind: 'binary', version: '1.0.0', files: { 'linux-x64': { url, sha512 } } },
      }
      m.downloads.set(url, body)
      await new AgentInstaller(m.ports, [tool512]).install('tool')
      expect(readFileSync(join(m.prefix, 'bin', 'tool'), 'utf8')).toBe('#!/bin/sh\necho hi\n')
      const wrong = '0'.repeat(128)
      m.downloads.set(url, body)
      const wrongTool: KnownAgent = { ...tool512, install: { kind: 'binary', version: '1.0.0', files: { 'linux-x64': { url, sha512: wrong } } } }
      expect((await rejection(new AgentInstaller(m.ports, [wrongTool]).install('tool'))).message).toContain('checksum')
    })

    it('is refused, and nothing is written, when the checksum does not match', async () => {
      const m = fresh()
      m.downloads.set(url, body)
      const error = await rejection(new AgentInstaller(m.ports, [tool('0'.repeat(64))]).install('tool'))
      expect(error.message).toContain('checksum')
      expect(existsSync(join(m.prefix, 'bin', 'tool'))).toBe(false)
    })

    it('asks the CLI about its version with its own folder when the CLI would write into the person\'s home', async () => {
      const m = fresh()
      writeFileSync(join(m.prefix, 'bin', 'trae'), '')
      const trae: KnownAgent = {
        id: 'trae', label: 'Trae', command: 'trae', yoloArgs: [], homepageUrl: 'https://example.test', badge: { letter: 'T', color: '#000' },
        versionEnv: 'TRAE_HOME',
        install: { kind: 'binary', version: '0.225.0', files: { 'linux-x64': { url: 'https://example.test/trae.tar.gz', sha256: '0'.repeat(64) } } },
      }
      const base = m.ports
      const seen: Array<Readonly<Record<string, string>> | undefined> = []
      const ports: typeof base = {
        ...base,
        run: async (file, args, signal, env) => {
          if (file === 'trae' && args[0] === '--version') seen.push(env)
          return base.run(file, args, signal)
        },
      }
      m.versions.set('trae', '0.225.0')
      await new AgentInstaller(ports, [trae]).view()
      expect(seen).toHaveLength(1)
      expect(seen[0]?.TRAE_HOME).toEqual(expect.any(String))
      expect(seen[0]?.TRAE_HOME?.includes('acryl-version-')).toBe(true)
    })

    it('is not installable on a platform the recipe has no file for', async () => {
      const m = fresh({ platform: 'darwin', arch: 'arm64' })
      expect((await rejection(new AgentInstaller(m.ports, [tool(sha256)]).install('tool'))).code).toBe('install_not_possible')
    })

    const tarHeaderForSize = (name: string, size: number, type = '0', linkName = ''): Buffer => {
      const header = Buffer.alloc(512)
      header.write(name, 0, 100, 'utf8')
      header.write('0000755\0', 100, 8, 'ascii')
      header.write('0000000\0', 108, 8, 'ascii')
      header.write('0000000\0', 116, 8, 'ascii')
      header.write(`${size.toString(8).padStart(11, '0')}\0`, 124, 12, 'ascii')
      header.write('00000000000\0', 136, 12, 'ascii')
      header.fill(0x20, 148, 156)
      header.write(type, 156, 1, 'ascii')
      if (linkName !== '') header.write(linkName, 157, 100, 'utf8')
      header.write('ustar\0', 257, 6, 'ascii')
      header.write('00', 263, 2, 'ascii')
      let sum = 0
      for (const byte of header) sum += byte
      header.write(`${sum.toString(8).padStart(6, '0')}\0 `, 148, 8, 'ascii')
      return header
    }
    const tarHeader = (name: string, body: Buffer, type = '0', linkName = ''): Buffer => Buffer.concat([
      tarHeaderForSize(name, body.length, type, linkName),
      body,
      Buffer.alloc((512 - body.length % 512) % 512),
    ])
    const tarGz = (files: Record<string, string>): Uint8Array => new Uint8Array(gzipSync(Buffer.concat([
      ...Object.entries(files).map(([name, body]) => tarHeader(name, Buffer.from(body))),
      Buffer.alloc(1024),
    ])))
    const tarGzEntries = (entries: ReadonlyArray<{ name: string; body?: string; type?: string; linkName?: string }>): Uint8Array => new Uint8Array(gzipSync(Buffer.concat([
      ...entries.map(entry => tarHeader(entry.name, Buffer.from(entry.body ?? ''), entry.type ?? '0', entry.linkName ?? '')),
      Buffer.alloc(1024),
    ])))
    const archiveAgent = (archiveBytes: Uint8Array, member = 'goose', checksum = createHash('sha256').update(archiveBytes).digest('hex')): KnownAgent => ({
      id: 'goose', label: 'Goose', command: 'goose', yoloArgs: [], homepageUrl: 'https://example.test', badge: { letter: 'G', color: '#000' },
      install: {
        kind: 'binary',
        version: '1.64.0',
        files: {
          'linux-x64': {
            url: 'https://example.test/goose.tar.gz',
            sha256: checksum,
            archive: { format: 'tar.gz', member },
          },
        },
      },
    })

    it('unpacks the named member of a tar.gz download after checking the archive checksum', async () => {
      const m = fresh()
      const archiveBytes = tarGz({ './goose': '#!/bin/sh\necho goose-1.64.0\n', 'README.md': 'read me\n' })
      m.downloads.set('https://example.test/goose.tar.gz', archiveBytes)
      await new AgentInstaller(m.ports, [archiveAgent(archiveBytes)]).install('goose')
      expect(readFileSync(join(m.prefix, 'bin', 'goose'), 'utf8')).toBe('#!/bin/sh\necho goose-1.64.0\n')
      if (process.platform !== 'win32') expect(statSync(join(m.prefix, 'bin', 'goose')).mode & 0o111).not.toBe(0)
      expect(existsSync(join(m.prefix, 'bin', 'goose.part'))).toBe(false)
      await new AgentInstaller(m.ports, [archiveAgent(archiveBytes)]).remove('goose')
      expect(existsSync(join(m.prefix, 'bin', 'goose'))).toBe(false)
    })

    it('streams the download through a 0600 temp file in a 0700 folder and removes the folder', async () => {
      const m = fresh()
      m.downloads.set(url, body)
      const base = m.ports
      const seen: Array<{ dirMode: number; fileMode: number }> = []
      const ports: typeof m.ports = {
        ...base,
        openDownload: async (downloadUrl, signal) => {
          const chunks = await base.openDownload(downloadUrl, signal)
          return (async function* () {
            const dirName = readdirSync(m.prefix).find(name => name.startsWith('.install-'))
            const dir = dirName === undefined ? undefined : join(m.prefix, dirName)
            const file = dir === undefined ? undefined : join(dir, 'download')
            seen.push({
              dirMode: dir === undefined ? 0 : statSync(dir).mode,
              fileMode: file === undefined || !existsSync(file) ? 0 : statSync(file).mode,
            })
            for await (const chunk of chunks) yield chunk
          })()
        },
      }
      await new AgentInstaller(ports, [tool(sha256)]).install('tool')
      expect(seen).toHaveLength(1)
      const first = seen[0]
      if (first !== undefined && process.platform !== 'win32') {
        expect(first.dirMode & 0o777).toBe(0o700)
        expect(first.fileMode & 0o777).toBe(0o600)
      }
      expect(readdirSync(m.prefix).filter(name => name.startsWith('.install-'))).toEqual([])
      expect(readFileSync(join(m.prefix, 'bin', 'tool'), 'utf8')).toBe('#!/bin/sh\necho hi\n')
    })

    it('keeps only regular files: a symlink or directory with the member name does not satisfy the archive', async () => {
      const m = fresh()
      const linkArchive = new Uint8Array(gzipSync(Buffer.concat([
        tarHeader('goose', Buffer.alloc(0), '2', '/etc/passwd'),
        tarHeader('./other', Buffer.from('not goose\n')),
        Buffer.alloc(1024),
      ])))
      m.downloads.set('https://example.test/goose.tar.gz', linkArchive)
      const linkError = await rejection(new AgentInstaller(m.ports, [archiveAgent(linkArchive)]).install('goose'))
      expect(linkError.code).toBe('install_failed')
      expect(linkError.message).toContain('goose')
      expect(existsSync(join(m.prefix, 'bin', 'goose'))).toBe(false)

      const dirArchive = new Uint8Array(gzipSync(Buffer.concat([
        tarHeader('goose', Buffer.alloc(0), '5'),
        Buffer.alloc(1024),
      ])))
      m.downloads.set('https://example.test/goose.tar.gz', dirArchive)
      const dirError = await rejection(new AgentInstaller(m.ports, [archiveAgent(dirArchive)]).install('goose'))
      expect(dirError.message).toContain('goose')
      expect(existsSync(join(m.prefix, 'bin', 'goose'))).toBe(false)
      expect(readdirSync(m.prefix).filter(name => name.startsWith('.install-'))).toEqual([])
    })

    it('checks the archive checksum before unpacking', async () => {
      const m = fresh()
      const archiveBytes = tarGz({ './goose': '#!/bin/sh\n' })
      m.downloads.set('https://example.test/goose.tar.gz', archiveBytes)
      // Even a member name that would fail parsing cannot be reached: the wrong checksum stops the install first.
      const error = await rejection(new AgentInstaller(m.ports, [archiveAgent(archiveBytes, 'goose', '0'.repeat(64))]).install('goose'))
      expect(error.message).toContain('checksum')
      expect(existsSync(join(m.prefix, 'bin', 'goose'))).toBe(false)
      expect(readdirSync(m.prefix).filter(name => name.startsWith('.install-'))).toEqual([])
    })

    it('streams a large archive member without holding the archive body in memory', async () => {
      const m = fresh()
      const bigSize = 32 * 1024 * 1024
      const small = Buffer.from('#!/bin/sh\necho goose-1.64.0\n')
      const archivePath = join(m.prefix, 'large.tar.gz')
      const fileOut = createWriteStream(archivePath)
      const gzip = createGzip({ level: 1 })
      gzip.pipe(fileOut)
      const write = async (chunk: Uint8Array): Promise<void> => {
        if (!gzip.write(chunk)) await once(gzip, 'drain')
      }
      await write(tarHeaderForSize('big.bin', bigSize))
      const block = Buffer.alloc(64 * 1024)
      let state = 0x12345678
      for (let sent = 0; sent < bigSize; sent += block.length) {
        for (let i = 0; i < block.length; i += 4) {
          state ^= state << 13
          state ^= state >>> 17
          state ^= state << 5
          block.writeUInt32LE(state >>> 0, i)
        }
        const length = Math.min(block.length, bigSize - sent)
        await write(length === block.length ? block : block.subarray(0, length))
      }
      const bigPadding = (512 - (bigSize % 512)) % 512
      if (bigPadding > 0) await write(Buffer.alloc(bigPadding))
      await write(tarHeader('goose', small))
      await write(Buffer.alloc(1024))
      gzip.end()
      await finished(fileOut)
      const archiveHash = createHash('sha256')
      for await (const chunk of createReadStream(archivePath)) archiveHash.update(chunk as Buffer)
      const archiveSha = archiveHash.digest('hex')
      expect(statSync(archivePath).size).toBeGreaterThan(24 * 1024 * 1024)
      const largeAgent: KnownAgent = {
        id: 'goose', label: 'Goose', command: 'goose', yoloArgs: [], homepageUrl: 'https://example.test', badge: { letter: 'G', color: '#000' },
        install: {
          kind: 'binary',
          version: '1.64.0',
          files: { 'linux-x64': { url: 'https://example.test/large.tar.gz', sha256: archiveSha, archive: { format: 'tar.gz', member: 'goose' } } },
        },
      }
      const base = m.ports
      const ports: typeof m.ports = {
        ...base,
        openDownload: async (downloadUrl, signal) => {
          if (downloadUrl !== 'https://example.test/large.tar.gz') throw new Error(`unexpected URL ${downloadUrl}`)
          return (async function* () {
            for await (const chunk of createReadStream(archivePath, { highWaterMark: 64 * 1024 })) {
              if (signal.aborted) throw signal.reason
              yield chunk as Buffer
            }
          })()
        },
      }
      const before = process.memoryUsage()
      let peakArrayBuffers = before.arrayBuffers
      let peakRss = before.rss
      const timer = setInterval(() => {
        const now = process.memoryUsage()
        if (now.arrayBuffers > peakArrayBuffers) peakArrayBuffers = now.arrayBuffers
        if (now.rss > peakRss) peakRss = now.rss
      }, 5)
      try {
        await new AgentInstaller(ports, [largeAgent]).install('goose')
      } finally {
        clearInterval(timer)
      }
      expect(readFileSync(join(m.prefix, 'bin', 'goose'), 'utf8')).toBe(small.toString())
      // The old path held the whole 32 MB download (and its 32 MB gunzip copy) at once; streaming stays below one body.
      expect(peakArrayBuffers - before.arrayBuffers).toBeLessThan(bigSize)
      expect(peakRss - before.rss).toBeLessThan(128 * 1024 * 1024)
    })

    it('refuses an archive without the member or a wrong archive checksum, writing nothing', async () => {
      const m = fresh()
      const archiveBytes = tarGz({ './other': 'not goose\n' })
      m.downloads.set('https://example.test/goose.tar.gz', archiveBytes)
      const missing = await rejection(new AgentInstaller(m.ports, [archiveAgent(archiveBytes)]).install('goose'))
      expect(missing.code).toBe('install_failed')
      expect(missing.message).toContain('goose')
      expect(existsSync(join(m.prefix, 'bin', 'goose'))).toBe(false)

      const good = tarGz({ './goose': '#!/bin/sh\n' })
      m.downloads.set('https://example.test/goose.tar.gz', good)
      expect((await rejection(new AgentInstaller(m.ports, [archiveAgent(good, 'goose', '0'.repeat(64))]).install('goose'))).message).toContain('checksum')
      expect(existsSync(join(m.prefix, 'bin', 'goose'))).toBe(false)
    })

    describe('a multi-member archive', () => {
      const multiUrl = 'https://example.test/multi.tar.gz'
      const setArchive = { format: 'tar.gz' as const, members: ['tool', 'extra/helper', 'lib/data.so'], executables: ['tool', 'extra/helper'], entry: 'tool', files: { 'trae-installation.json': '{"auto_update":false}\n' } }
      const multiAgent = (archiveBytes: Uint8Array, archive: typeof setArchive = setArchive, checksum = createHash('sha256').update(archiveBytes).digest('hex')): KnownAgent => ({
        id: 'multi', label: 'Multi', command: 'multi', yoloArgs: [], homepageUrl: 'https://example.test', badge: { letter: 'M', color: '#000' },
        install: { kind: 'binary', version: '1.0.0', files: { 'linux-x64': { url: multiUrl, sha256: checksum, archive } } },
      })
      const goodArchive = (): Uint8Array => tarGzEntries([
        { name: './tool', body: '#!/bin/sh\necho multi\n' },
        { name: 'extra/helper', body: 'helper\n' },
        { name: 'lib/data.so', body: 'data\n' },
        { name: 'NOTICE', body: 'unlisted\n' },
      ])

      it('extracts only listed regular files into lib/<command>, links bin/<command>, writes extra files, and removes both', async () => {
        const m = fresh()
        const bytes = goodArchive()
        m.downloads.set(multiUrl, bytes)
        const installer = new AgentInstaller(m.ports, [multiAgent(bytes)])
        await installer.install('multi')
        const lib = join(m.prefix, 'lib', 'multi')
        expect(readFileSync(join(lib, 'tool'), 'utf8')).toBe('#!/bin/sh\necho multi\n')
        expect(readFileSync(join(lib, 'extra', 'helper'), 'utf8')).toBe('helper\n')
        expect(readFileSync(join(lib, 'lib', 'data.so'), 'utf8')).toBe('data\n')
        expect(readFileSync(join(lib, 'trae-installation.json'), 'utf8')).toBe('{"auto_update":false}\n')
        expect(existsSync(join(lib, 'NOTICE'))).toBe(false)
        if (process.platform !== 'win32') {
          expect(readlinkSync(join(m.prefix, 'bin', 'multi'))).toBe(join('..', 'lib', 'multi', 'tool'))
          expect(statSync(join(lib, 'tool')).mode & 0o777).toBe(0o755)
          expect(statSync(join(lib, 'extra', 'helper')).mode & 0o777).toBe(0o755)
          expect(statSync(join(lib, 'lib', 'data.so')).mode & 0o777).toBe(0o644)
          expect(statSync(join(lib, 'trae-installation.json')).mode & 0o777).toBe(0o644)
        }
        expect(readFileSync(join(m.prefix, 'bin', 'multi'), 'utf8')).toBe('#!/bin/sh\necho multi\n')
        await installer.remove('multi')
        expect(existsSync(join(m.prefix, 'bin', 'multi'))).toBe(false)
        expect(existsSync(lib)).toBe(false)
      })

      it('replaces an older release folder on update', async () => {
        const m = fresh()
        const first = goodArchive()
        m.downloads.set(multiUrl, first)
        const installer = new AgentInstaller(m.ports, [multiAgent(first)])
        await installer.install('multi')
        const second = tarGzEntries([
          { name: 'tool', body: '#!/bin/sh\necho v2\n' },
          { name: 'extra/helper', body: 'helper v2\n' },
          { name: 'lib/data.so', body: 'data v2\n' },
        ])
        m.downloads.set(multiUrl, second)
        await new AgentInstaller(m.ports, [multiAgent(second)]).install('multi')
        expect(readFileSync(join(m.prefix, 'lib', 'multi', 'tool'), 'utf8')).toBe('#!/bin/sh\necho v2\n')
        expect(readFileSync(join(m.prefix, 'lib', 'multi', 'extra', 'helper'), 'utf8')).toBe('helper v2\n')
        await installer.remove('multi')
      })

      it('refuses links and traversal paths and writes nothing outside the target folder', async () => {
        const m = fresh()
        for (const entry of [
          { name: 'tool', body: '', type: '2', linkName: '/etc/passwd' },
          { name: 'tool', body: '', type: '1', linkName: 'lib/data.so' },
          { name: 'unlisted-link', body: '', type: '2', linkName: '/etc/passwd' },
          { name: '../escape', body: 'escape\n' },
          { name: 'sub/../../escape', body: 'escape\n' },
        ]) {
          const bytes = tarGzEntries([entry])
          m.downloads.set(multiUrl, bytes)
          const error = await rejection(new AgentInstaller(m.ports, [multiAgent(bytes)]).install('multi'))
          expect(error.code).toBe('install_failed')
          expect(existsSync(join(m.prefix, 'bin', 'multi'))).toBe(false)
          expect(existsSync(join(m.prefix, 'lib', 'multi'))).toBe(false)
          expect(existsSync(join(m.prefix, 'escape'))).toBe(false)
          expect(existsSync(join(m.prefix, 'lib', 'escape'))).toBe(false)
          expect(readdirSync(m.prefix).filter(name => name.startsWith('.install-'))).toEqual([])
        }
      })

      it('refuses a missing listed member and checks the archive checksum before unpacking', async () => {
        const m = fresh()
        const missingBytes = tarGzEntries([{ name: 'tool', body: '#!/bin/sh\n' }, { name: 'NOTICE', body: 'x\n' }])
        m.downloads.set(multiUrl, missingBytes)
        const missing = await rejection(new AgentInstaller(m.ports, [multiAgent(missingBytes)]).install('multi'))
        expect(missing.message).toContain('extra/helper')
        expect(existsSync(join(m.prefix, 'bin', 'multi'))).toBe(false)

        const bytes = goodArchive()
        m.downloads.set(multiUrl, bytes)
        const checksum = await rejection(new AgentInstaller(m.ports, [multiAgent(bytes, setArchive, '0'.repeat(64))]).install('multi'))
        expect(checksum.message).toContain('checksum')
        expect(existsSync(join(m.prefix, 'bin', 'multi'))).toBe(false)
        expect(existsSync(join(m.prefix, 'lib', 'multi'))).toBe(false)
      })
    })

  })

  it('refuses everything with install_not_possible, running nothing, when the host cannot install', async () => {
    const m = fresh()
    m.missing.add('npm')
    const error = await rejection(new AgentInstaller(m.ports).install('claude'))
    expect(error.code).toBe('install_not_possible')
    expect(error.message).toContain('npm was not found')
    expect(mutating(m)).toEqual([])
  })

  it('refuses an unknown id and an agent that has no recipe, running nothing', async () => {
    const m = fresh()
    const installer = new AgentInstaller(m.ports)
    for (const id of ['nope', 'cursor', '', '../claude', 'claude; rm -rf ~', 'my-custom-agent']) expect((await rejection(installer.install(id))).code).toBe('unknown_agent')
    expect((await rejection(installer.remove('cursor'))).code).toBe('unknown_agent')
    expect(m.calls).toEqual([])
    expect(KNOWN_AGENTS.some(agent => agent.id === 'goose' && 'install' in agent)).toBe(true)
  })

  it('runs one install at a time', async () => {
    const m = fresh()
    let release = (): void => {}
    m.hold = new Promise<void>((resolve) => { release = resolve })
    const installer = new AgentInstaller(m.ports)
    const first = installer.install('claude')
    await new Promise(resolve => setTimeout(resolve, 20))
    expect((await rejection(installer.install('codex'))).code).toBe('install_busy')
    expect((await rejection(installer.remove('claude'))).code).toBe('install_busy')
    release()
    await first
    await expect(installer.install('codex')).resolves.toBeDefined()
  })

  it('cancels the running install when the Host disposes it, and refuses new work', async () => {
    const m = fresh()
    m.hold = new Promise<void>(() => {})
    const installer = new AgentInstaller(m.ports)
    const running = installer.install('claude').then(() => 'done', (cause: unknown) => cause)
    await new Promise(resolve => setTimeout(resolve, 20))
    await installer.dispose()
    expect(await running).not.toBe('done')
    expect((await rejection(installer.install('codex'))).code).toBe('install_failed')
  })
})
