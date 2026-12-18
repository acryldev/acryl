/**
 * The person's WebBoxes access token and server address, read the same way by the terminal command and by the ACRYL app:
 * `WEBBOXES_TOKEN` first, else `<person home>/.secure-storage/webboxes/token` (owner-only), and `WEBBOXES_URL` (https, except on this computer).
 * The token is only ever the `Authorization: Bearer` header. Nothing here logs it; callers pass printed or returned text through {@link redactToken}.
 */

import { randomUUID } from 'node:crypto'
import { chmod, mkdir, rename, rm, writeFile } from 'node:fs/promises'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { personHome } from '@acryldev/instance/home'
import { DEFAULT_BASE, TOKEN_URL } from './config.ts'

type Env = Readonly<Record<string, string | undefined>>

/** A problem with the WebBoxes token or address the person can act on. Its message is the whole explanation. */
export class WebBoxesConfigError extends Error {
  override readonly name = 'WebBoxesConfigError'
}

export interface TokenOptions {
  readonly env: Env
  readonly platform: NodeJS.Platform
  /** Override the token file location; tests use it to stay inside their temporary home. */
  readonly file?: string
}

/** The file the CLI and the app share for the token: `<person home>/.secure-storage/webboxes/token`. */
export function webBoxesTokenFile(env: Env, platform: NodeJS.Platform): string {
  return join(personHome(env, platform), '.secure-storage', 'webboxes', 'token')
}

/** The person's WebBoxes access token: `WEBBOXES_TOKEN`, else the saved file, else the actionable missing-token error. */
export function readWebBoxesToken(options: TokenOptions): string {
  const fromEnv = options.env.WEBBOXES_TOKEN?.trim()
  if (fromEnv) return fromEnv
  const file = options.file ?? webBoxesTokenFile(options.env, options.platform)
  try {
    const fromFile = readFileSync(file, 'utf8').trim()
    if (fromFile) return fromFile
  } catch {
    // Missing or unreadable: the message below says where to put one.
  }
  throw new WebBoxesConfigError(
    `No WebBoxes access token. Make one at ${TOKEN_URL} (write scope to send or take back, read is enough to watch),\n` +
      `then either set WEBBOXES_TOKEN or save it in the file ${file} (chmod 600 it).`,
  )
}

/**
 * Save a WebBoxes access token for the CLI and the app: owner-only (0600) in a private directory, written through a temporary file and renamed into place.
 * Empty or whitespace-only tokens are refused rather than stored.
 */
export async function saveWebBoxesToken(token: string, options: Omit<TokenOptions, 'file'>): Promise<void> {
  const value = token.trim()
  if (value === '') throw new WebBoxesConfigError('A WebBoxes access token cannot be empty.')
  const file = webBoxesTokenFile(options.env, options.platform)
  const dir = dirname(file)
  await mkdir(dir, { recursive: true, mode: 0o700 })
  const temporary = join(dir, `.token-${randomUUID()}.tmp`)
  try {
    await writeFile(temporary, value, { mode: 0o600, flag: 'wx' })
    await rename(temporary, file)
    await chmod(file, 0o600)
  } catch (error) {
    await rm(temporary, { force: true }).catch(() => {})
    throw error
  }
}

/** The WebBoxes server origin (`WEBBOXES_URL`, default `https://webboxes.ai`); https only except on this computer. */
export function readBase(env: Env): string {
  const text = (env.WEBBOXES_URL?.trim() || DEFAULT_BASE).replace(/\/+$/, '')
  let url: URL
  try {
    url = new URL(text)
  } catch {
    throw new WebBoxesConfigError('WEBBOXES_URL is not an address (for example https://webboxes.ai)')
  }
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)
  if (url.protocol !== 'https:' && !(url.protocol === 'http:' && local)) {
    throw new WebBoxesConfigError(
      'WEBBOXES_URL must be https (http is accepted only for this computer), so the token is never sent in the clear',
    )
  }
  return text
}

/** Replace every occurrence of a known token in text that may be printed or returned. */
export function redactToken(text: string, token: string): string {
  return token === '' ? text : text.replaceAll(token, '[token]')
}
