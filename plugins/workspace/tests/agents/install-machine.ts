/** A fake machine for the install service and route tests: processes, the registries and the platform are scripted, the agents folder is a real temp folder. */

import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { InstallPorts, RunResult } from '../../src/agents/install-service.ts'

export interface Call { readonly file: string; readonly args: readonly string[] }

export interface Machine {
  readonly ports: InstallPorts
  /** The agents folder (npm's global prefix). */
  readonly prefix: string
  /** Every program run, in order. */
  readonly calls: Call[]
  /** What `<command> --version` prints, by command; a missing command is "not found". */
  readonly versions: Map<string, string>
  /** The newest version the registries answer, by URL fragment (package name). */
  readonly registry: Map<string, string>
  /** Make the next run of a program whose arguments contain this text fail with this stderr. */
  failing: Map<string, string>
  /** Downloads by URL. */
  readonly downloads: Map<string, Uint8Array>
  /** When set, runs of `npm install` wait for this promise (and for abort). */
  hold?: Promise<void>
  /** Programs that cannot be found (spawn ENOENT). */
  readonly missing: Set<string>
  cleanup(): void
}

const ok = (stdout = ''): RunResult => ({ code: 0, stdout, stderr: '' })

export function machine(over: { platform?: NodeJS.Platform; arch?: string } = {}): Machine {
  const root = mkdtempSync(join(tmpdir(), 'acryl-install-'))
  const prefix = join(root, 'agents')
  mkdirSync(join(prefix, 'bin'), { recursive: true })
  mkdirSync(join(prefix, 'lib', 'node_modules'), { recursive: true })
  const calls: Call[] = []
  const state: Machine = {
    prefix, calls, versions: new Map(), registry: new Map(), failing: new Map(), downloads: new Map(), missing: new Set(),
    ports: undefined as unknown as InstallPorts,
    cleanup: () => { rmSync(root, { recursive: true, force: true }) },
  }
  const ports: InstallPorts = {
    platform: over.platform ?? 'linux',
    arch: over.arch ?? 'x64',
    npmRegistry: 'https://registry.test',
    run: async (file, args, signal) => {
      calls.push({ file, args })
      if (signal.aborted) throw signal.reason
      if (state.missing.has(file)) throw Object.assign(new Error(`spawn ${file} ENOENT`), { code: 'ENOENT' })
      const text = args.join(' ')
      for (const [needle, stderr] of state.failing) if (text.includes(needle)) return { code: 1, stdout: '', stderr }
      if (file === 'npm' && args[0] === 'prefix') return ok(`${prefix}\n`)
      if (file === 'npm' && args[0] === 'install' && state.hold !== undefined) {
        await new Promise<void>((resolve, reject) => {
          signal.addEventListener('abort', () => { reject(signal.reason as Error) }, { once: true })
          void state.hold?.then(resolve)
        })
      }
      if (args[0] === '--version') {
        const version = state.versions.get(file)
        if (version === undefined) throw Object.assign(new Error('not found'), { code: 'ENOENT' })
        return ok(`${version} (${file})\n`)
      }
      if (file === 'python3' && args[0] === '-m' && args[1] === 'venv') {
        mkdirSync(join(args[2] as string, 'bin'), { recursive: true })
        writeFileSync(join(args[2] as string, 'bin', 'python'), '')
      }
      if (file.endsWith(join('bin', 'python')) && args[1] === 'pip' && args[2] === 'install') {
        writeFileSync(join(file, '..', args.at(-1) === 'aider-chat' ? 'aider' : 'vibe'), '')
      }
      return ok()
    },
    getJson: async (url) => {
      for (const [name, version] of state.registry) {
        if (url.includes(encodeURIComponent(name))) return url.includes('pypi') ? { info: { version } } : { version, dist: { unpackedSize: 292_000_000 } }
      }
      throw new Error(`${url} answered HTTP 404`)
    },
    openDownload: async (url, signal) => {
      const bytes = state.downloads.get(url)
      if (bytes === undefined) throw new Error(`${url} answered HTTP 404`)
      return (async function* () {
        for (let offset = 0; offset < bytes.length; offset += 64 * 1024) {
          if (signal.aborted) throw signal.reason
          yield bytes.subarray(offset, offset + 64 * 1024)
        }
      })()
    },
  }
  return Object.assign(state, { ports })
}
