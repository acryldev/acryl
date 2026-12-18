import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, describe, expect, test } from 'vitest'
import { readBase, readWebBoxesToken, redactToken, saveWebBoxesToken, WebBoxesConfigError, webBoxesTokenFile } from '../src/auth.ts'
import { DEFAULT_BASE, TOKEN_URL } from '../src/config.ts'

const cleanup: string[] = []
afterEach(() => {
  for (const folder of cleanup.splice(0)) rmSync(folder, { recursive: true, force: true })
})
const temp = (prefix: string): string => {
  const folder = mkdtempSync(join(tmpdir(), prefix))
  cleanup.push(folder)
  return folder
}
const linux = (home: string, overrides: Record<string, string | undefined> = {}) => ({ HOME: home, ...overrides })

describe('the shared WebBoxes token file', () => {
  test('lives at <person home>/.secure-storage/webboxes/token', () => {
    const home = temp('session-move-home-')
    expect(webBoxesTokenFile(linux(home), 'linux')).toBe(join(home, '.secure-storage', 'webboxes', 'token'))
  })

  test('WEBBOXES_TOKEN wins, else the saved file is read trimmed', () => {
    const home = temp('session-move-home-')
    const file = webBoxesTokenFile(linux(home), 'linux')
    mkdirSync(dirname(file), { recursive: true })
    writeFileSync(file, 'from-file\n')
    expect(readWebBoxesToken({ env: linux(home, { WEBBOXES_TOKEN: '  from-env  ' }), platform: 'linux' })).toBe('from-env')
    expect(readWebBoxesToken({ env: linux(home, { WEBBOXES_TOKEN: '' }), platform: 'linux' })).toBe('from-file')
  })

  test('a missing or blank token is refused with where to make one and where to save it', () => {
    const home = temp('session-move-home-')
    const file = webBoxesTokenFile(linux(home), 'linux')
    const expected = `No WebBoxes access token. Make one at ${TOKEN_URL} (write scope to send or take back, read is enough to watch),\n` +
      `then either set WEBBOXES_TOKEN or save it in the file ${file} (chmod 600 it).`
    for (const prepare of [() => {}, () => { mkdirSync(dirname(file), { recursive: true }); writeFileSync(file, '  \n') }]) {
      prepare()
      let thrown: unknown
      try {
        readWebBoxesToken({ env: linux(home, { WEBBOXES_TOKEN: '' }), platform: 'linux' })
      } catch (error) {
        thrown = error
      }
      expect(thrown).toBeInstanceOf(WebBoxesConfigError)
      expect((thrown as Error).message).toBe(expected)
    }
  })

  test('saveWebBoxesToken creates the folder owner-only, writes the trimmed token at 0600, and replaces an existing one', async () => {
    const home = temp('session-move-home-')
    const env = linux(home, { WEBBOXES_TOKEN: '' })
    const file = webBoxesTokenFile(env, 'linux')
    await saveWebBoxesToken('  wbx_pat_SAVED  ', { env, platform: 'linux' })
    expect(readFileSync(file, 'utf8')).toBe('wbx_pat_SAVED')
    expect(readWebBoxesToken({ env, platform: 'linux' })).toBe('wbx_pat_SAVED')
    if (process.platform !== 'win32') {
      expect(statSync(file).mode & 0o777).toBe(0o600)
      expect(statSync(dirname(file)).mode & 0o777).toBe(0o700)
      const mode = statSync(file).mode & 0o777
      await saveWebBoxesToken('wbx_pat_NEW', { env, platform: 'linux' })
      expect(statSync(file).mode & 0o777).toBe(mode)
    }
    expect(readFileSync(file, 'utf8')).toBe('wbx_pat_NEW')
  })

  test('saveWebBoxesToken refuses an empty or whitespace token and creates no file', async () => {
    const home = temp('session-move-home-')
    const env = linux(home, { WEBBOXES_TOKEN: '' })
    for (const token of ['', '   \n']) {
      await expect(saveWebBoxesToken(token, { env, platform: 'linux' })).rejects.toThrow('A WebBoxes access token cannot be empty.')
    }
    expect(existsSync(webBoxesTokenFile(env, 'linux'))).toBe(false)
  })

  test('the token file option stays inside a caller-given path', () => {
    const home = temp('session-move-home-')
    const file = join(temp('session-move-token-'), 'token')
    writeFileSync(file, 'custom\n')
    expect(readWebBoxesToken({ env: linux(home, { WEBBOXES_TOKEN: '' }), platform: 'linux', file })).toBe('custom')
  })
})

describe('the WebBoxes server address', () => {
  test('defaults to webboxes.ai, strips trailing slashes, accepts https wherever and http only on this computer', () => {
    expect(readBase({})).toBe(DEFAULT_BASE)
    expect(readBase({ WEBBOXES_URL: 'https://webboxes.example///' })).toBe('https://webboxes.example')
    expect(readBase({ WEBBOXES_URL: 'http://localhost:3000' })).toBe('http://localhost:3000')
    expect(readBase({ WEBBOXES_URL: 'http://127.0.0.1:3000' })).toBe('http://127.0.0.1:3000')
  })

  test('refuses a plain address or an insecure remote address with the CLI wording', () => {
    expect(() => readBase({ WEBBOXES_URL: 'not an address' })).toThrow(new WebBoxesConfigError('WEBBOXES_URL is not an address (for example https://webboxes.ai)'))
    expect(() => readBase({ WEBBOXES_URL: 'http://webboxes.example' })).toThrow(
      new WebBoxesConfigError('WEBBOXES_URL must be https (http is accepted only for this computer), so the token is never sent in the clear'),
    )
  })
})

describe('redaction', () => {
  test('replaces every occurrence of the token and leaves text alone when no token is known', () => {
    expect(redactToken('token abc and abc', 'abc')).toBe('token [token] and [token]')
    expect(redactToken('unchanged', '')).toBe('unchanged')
  })
})
