/** The first desktop launch unpacks Electron and says so once; a web install never reaches this (app-install.test.mjs). */
import assert from 'node:assert/strict'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { DESKTOP_DOWNLOAD_FAILED, PREPARING_DESKTOP, prepareDesktopWindow } from '../prepare.ts'

function scratch(run: (root: string) => void): void {
  const root = mkdtempSync(join(tmpdir(), 'acryl-desktop-'))
  try {
    run(root)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
}

const binary =
  process.platform === 'darwin'
    ? 'Electron.app/Contents/MacOS/Electron'
    : process.platform === 'win32'
      ? 'electron.exe'
      : 'electron'

test('the first desktop launch unpacks Electron once, says so, and names the binary', () =>
  scratch((root) => {
    const folder = join(root, 'node_modules', 'electron')
    mkdirSync(folder, { recursive: true })
    writeFileSync(join(folder, 'package.json'), '{"name":"electron"}')
    const lines: string[] = []
    const log = console.log
    console.log = (line?: unknown) => {
      lines.push(String(line))
    }
    try {
      const first = prepareDesktopWindow(root, () => {
        mkdirSync(join(folder, 'dist'), { recursive: true })
        writeFileSync(join(folder, 'dist', 'electron'), 'bin')
      })
      assert.equal(first, true)
      assert.deepEqual(lines, [PREPARING_DESKTOP])
      assert.equal(readFileSync(join(folder, 'path.txt'), 'utf8'), binary)
      const second = prepareDesktopWindow(root, () => {
        throw new Error('must not require Electron again')
      })
      assert.equal(second, false, 'a prepared Electron is not unpacked again, and nothing is printed')
      assert.deepEqual(lines, [PREPARING_DESKTOP])
    } finally {
      console.log = log
    }
  }))

test('a failed download is reported as not prepared, so the launch can print the clear message', () =>
  scratch((root) => {
    const folder = join(root, 'node_modules', 'electron')
    mkdirSync(folder, { recursive: true })
    writeFileSync(join(folder, 'package.json'), '{"name":"electron"}')
    assert.equal(
      prepareDesktopWindow(root, () => {
        throw new TypeError('fetch failed')
      }),
      false,
    )
    assert.equal(existsSync(join(folder, 'path.txt')), false, 'no binary is named after a failed download')
    assert.match(DESKTOP_DOWNLOAD_FAILED, /internet connection/u)
    assert.match(DESKTOP_DOWNLOAD_FAILED, /npm run desktop again/u)
  }))

test('no electron package, or an already prepared one, says and does nothing', () =>
  scratch((root) => {
    assert.equal(
      prepareDesktopWindow(root, () => {
        throw new Error('must not require Electron')
      }),
      false,
      'a packed app has no electron package',
    )
    const folder = join(root, 'node_modules', 'electron')
    mkdirSync(join(folder, 'dist'), { recursive: true })
    writeFileSync(join(folder, 'package.json'), '{"name":"electron"}')
    writeFileSync(join(folder, 'path.txt'), 'electron')
    assert.equal(
      prepareDesktopWindow(root, () => {
        throw new Error('must not require Electron')
      }),
      false,
    )
  }))
