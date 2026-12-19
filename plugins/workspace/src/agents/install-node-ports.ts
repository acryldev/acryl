/** The real machine behind {@link InstallPorts}: child processes as the current user, and `fetch`. */

import { execFile } from 'node:child_process'
import { Readable } from 'node:stream'
import type { ReadableStream as WebReadableStream } from 'node:stream/web'
import type { InstallPorts } from './install-service.ts'

const MAX_OUTPUT = 8 * 1024 * 1024

export function nodeInstallPorts(env: NodeJS.ProcessEnv = process.env): InstallPorts {
  const windows = process.platform === 'win32'
  const get = async (url: string, signal: AbortSignal): Promise<Response> => {
    const response = await fetch(url, { signal })
    if (!response.ok) throw new Error(`${url} answered HTTP ${String(response.status)}`)
    return response
  }
  return {
    platform: process.platform,
    arch: process.arch,
    npmRegistry: (env.npm_config_registry ?? env.NPM_CONFIG_REGISTRY ?? 'https://registry.npmjs.org').replace(/\/+$/, ''),
    // Arguments come only from catalog recipes (names checked against a strict pattern), so the Windows shell, needed for `npm.cmd`, sees nothing a client wrote.
    run: (file, args, signal, overrides) => new Promise((resolve, reject) => {
      const runEnv = overrides === undefined ? env : { ...env, ...overrides }
      execFile(file, [...args], { env: runEnv, signal, shell: windows, windowsHide: true, maxBuffer: MAX_OUTPUT }, (error, stdout, stderr) => {
        if (error === null) resolve({ code: 0, stdout, stderr })
        else if (typeof error.code === 'number') resolve({ code: error.code, stdout, stderr })
        else reject(error)
      })
    }),
    getJson: async (url, signal) => (await get(url, signal)).json() as Promise<unknown>,
    openDownload: async (url, signal) => {
      const response = await get(url, signal)
      if (response.body === null) throw new Error(`${url} answered with no body`)
      return Readable.fromWeb(response.body as unknown as WebReadableStream<Uint8Array>)
    },
  }
}
