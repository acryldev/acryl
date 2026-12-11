/**
 * The first desktop launch: once per Program (into the Program, its apps synced by clone/link), or into the app when it has none. A web install never reaches
 * this (app-install.test.mjs). The Program's state update must keep the launcher's next install on `used`; the launcher's install is imported here for that.
 */
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import {
  appendFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  statSync,
  symlinkSync,
  utimesSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { hashFile, snapshotProgram } from '@acryldev/instance/program-state'
import { installApp } from '@acryldev/launcher'
import { hostCwd } from '../frame.ts'
import {
  DESKTOP_DOWNLOAD_FAILED,
  PREPARING_DESKTOP,
  prepareDesktopWindow,
  programOfApp,
} from '../prepare.ts'

function scratch(run: (root: string) => void | Promise<void>): Promise<void> {
  const root = mkdtempSync(join(tmpdir(), 'acryl-desktop-'))
  return Promise.resolve(run(root)).finally(() => rmSync(root, { recursive: true, force: true }))
}

const hash = (path: string): string => createHash('sha256').update(readFileSync(path)).digest('hex')

/** An ACRYL home with the Program `blends-1.7.43` (an electron package, no dist, a manifest and a lockfile) and an app on it. */
function programSetup(root: string) {
  const home = join(root, '.acryl')
  const program = join(home, 'program', 'blends-1.7.43')
  const programModules = join(program, 'node_modules')
  const programElectron = join(programModules, 'electron')
  mkdirSync(programElectron, { recursive: true })
  writeFileSync(join(programElectron, 'package.json'), '{"name":"electron"}')
  writeFileSync(join(programModules, '.package-lock.json'), '{"lock":1}\n')
  // The state the launcher left: the cheap state now, with a content baseline for the package file.
  writeFileSync(
    join(program, 'program.json'),
    JSON.stringify({
      version: 2,
      ...snapshotProgram(programModules),
      sha256: { 'electron/package.json': hashFile(join(programElectron, 'package.json')) },
    }),
  )
  const app = join(root, 'app')
  const appElectron = join(app, 'node_modules', 'electron')
  mkdirSync(appElectron, { recursive: true })
  writeFileSync(
    join(app, 'package.json'),
    JSON.stringify({ dependencies: { '@acryldev/blends': '^1.7.43' } }),
  )
  writeFileSync(join(appElectron, 'package.json'), '{"name":"electron"}')
  return { home, program, programElectron, app, appElectron }
}

/** A stand-in unpack: the electron require leaves a dist and path.txt in the staging's copy. */
const fakeUnpack = (staging: string): void => {
  const electron = join(staging, 'node_modules', 'electron')
  mkdirSync(join(electron, 'dist'), { recursive: true })
  writeFileSync(join(electron, 'dist', 'electron'), 'bin')
  writeFileSync(join(electron, 'path.txt'), 'electron')
}

test("the frame host's cwd is the app source's real folder, so its rows agree with the bundle overlay under a symlink", () => {
  const real = mkdtempSync(join(tmpdir(), 'acryl-host-cwd-'))
  const link = `${real}-link`
  symlinkSync(real, link)
  try {
    assert.equal(hostCwd(link), realpathSync(real))
  } finally {
    rmSync(link, { force: true })
    rmSync(real, { recursive: true, force: true })
  }
})

test('a Program app unpacks once into the Program, syncs the app, and leaves the next install on used', () =>
  scratch(async (root) => {
    const { home, program, programElectron, app, appElectron } = programSetup(root)
    const lines = prepareWith(root, app, { unpack: fakeUnpack })
    assert.deepEqual(lines, [PREPARING_DESKTOP])
    assert.equal(
      existsSync(join(programElectron, 'dist', 'electron')),
      true,
      'the Program carries the one dist',
    )
    assert.equal(readFileSync(join(programElectron, 'path.txt'), 'utf8'), 'electron')
    assert.equal(
      existsSync(join(appElectron, 'dist', 'electron')),
      true,
      'the app was synced without unpacking its own',
    )
    assert.equal(existsSync(join(appElectron, 'path.txt')), true)
    assert.equal(existsSync(join(program, '.desktop-prepare')), false, 'the lock is released')
    assert.deepEqual(
      readdirSync(program).filter((name) => name.startsWith('.preparing-')),
      [],
      'no staging is left',
    )

    const manifest = JSON.parse(readFileSync(join(program, 'program.json'), 'utf8')) as {
      version: number
      lockfile: string
      files: Record<string, [number, number]>
      sha256: Record<string, string>
    }
    assert.equal(manifest.version, 2)
    assert.equal(manifest.lockfile, hash(join(program, 'node_modules', '.package-lock.json')))
    assert.equal(
      manifest.files['electron/dist/electron'] !== undefined,
      true,
      'the new dist is in the stats',
    )
    assert.equal(manifest.files['electron/package.json'] !== undefined, true)
    assert.equal(
      manifest.sha256['electron/dist/electron'],
      hash(join(programElectron, 'dist', 'electron')),
    )
    assert.equal(
      manifest.sha256['electron/package.json'],
      hash(join(programElectron, 'package.json')),
    )

    const app2 = join(root, 'app2')
    mkdirSync(app2)
    writeFileSync(
      join(app2, 'package.json'),
      JSON.stringify({ dependencies: { '@acryldev/blends': '^1.7.43' } }),
    )
    const installed = await installApp({
      folder: app2,
      home,
      npm: async () => 0,
      platform: 'linux',
    })
    assert.equal(installed.program, 'used', 'the updated stats keep the Program shared')
  }))

test('a second app on the same Program gets the Program dist by link and never unpacks', () =>
  scratch((root) => {
    const { app, appElectron } = programSetup(root)
    prepareWith(root, app, { unpack: fakeUnpack })
    const app2 = join(root, 'app2')
    mkdirSync(join(app2, 'node_modules', 'electron'), { recursive: true })
    writeFileSync(
      join(app2, 'package.json'),
      JSON.stringify({ dependencies: { '@acryldev/blends': '^1.7.43' } }),
    )
    writeFileSync(join(app2, 'node_modules', 'electron', 'package.json'), '{"name":"electron"}')
    const lines = prepareWith(root, app2, {
      unpack: () => {
        throw new Error('must not unpack a second time')
      },
    })
    assert.deepEqual(lines, [], 'the Program was ready, so nothing is said')
    assert.equal(existsSync(join(app2, 'node_modules', 'electron', 'dist', 'electron')), true)
    assert.equal(existsSync(join(appElectron, 'dist', 'electron')), true)
  }))

test('the lock stops a second prepare, and a stale lock from a dead one is taken over', () =>
  scratch((root) => {
    const { program, app } = programSetup(root)
    const lock = join(program, '.desktop-prepare')
    writeFileSync(lock, '1')
    const blocked = prepareWith(root, app, { unpack: fakeUnpack, lockWaitMs: 50 })
    assert.deepEqual(
      blocked,
      [PREPARING_DESKTOP],
      'it says what it is doing, waits, then gives up without unpacking',
    )
    assert.equal(existsSync(join(program, 'node_modules', 'electron', 'dist')), false)
    const old = new Date(Date.now() - 60 * 60_000)
    utimesSync(lock, old, old)
    const lines = prepareWith(root, app, { unpack: fakeUnpack })
    assert.deepEqual(lines, [PREPARING_DESKTOP])
    assert.equal(existsSync(join(program, 'node_modules', 'electron', 'dist')), true)
    assert.equal(existsSync(lock), false)
  }))

test('the Program read-only seal covers the new dist on Linux; a failed unpack renames nothing in', () =>
  scratch((root) => {
    const { app, programElectron } = programSetup(root)
    prepareWith(root, app, { unpack: fakeUnpack })
    assert.equal(
      statSync(join(programElectron, 'dist', 'electron')).mode & 0o222,
      0,
      'the new file is read-only',
    )
    assert.equal(statSync(join(programElectron, 'path.txt')).mode & 0o222, 0)
  }))

test('a failed unpack leaves no dist in the Program', () =>
  scratch((root) => {
    const { app, programElectron } = programSetup(root)
    const failed = prepareWith(root, app, {
      unpack: () => {
        throw new TypeError('fetch failed')
      },
    })
    assert.deepEqual(failed, [PREPARING_DESKTOP])
    assert.equal(
      existsSync(join(programElectron, 'dist')),
      false,
      'a failed unpack renames nothing in',
    )
  }))

test('a Program changed before the launch is not blessed: the app falls back, and the next install retires it', () =>
  scratch(async (root) => {
    const { home, program, app } = programSetup(root)
    appendFileSync(join(program, 'node_modules', 'electron', 'package.json'), '\n// changed\n')
    const errors: string[] = []
    const log = console.log
    const error = console.error
    console.log = () => {}
    console.error = (line?: unknown) => {
      errors.push(String(line))
    }
    try {
      prepareDesktopWindow(app, {
        env: { HOME: root },
        platform: 'linux',
        requireFrom: () => {
          const appElectron = join(app, 'node_modules', 'electron')
          mkdirSync(join(appElectron, 'dist'), { recursive: true })
          writeFileSync(join(appElectron, 'dist', 'electron'), 'own')
        },
      })
    } finally {
      console.log = log
      console.error = error
    }
    assert.match(errors.join('\n'), /changed on this computer/u)
    assert.equal(
      existsSync(join(app, 'node_modules', 'electron', 'dist', 'electron')),
      true,
      'the app used its own copy',
    )
    assert.equal(
      existsSync(join(program, 'node_modules', 'electron', 'dist')),
      false,
      'the Program was not unpacked',
    )
    const manifest = JSON.parse(readFileSync(join(program, 'program.json'), 'utf8')) as {
      files: Record<string, unknown>
    }
    assert.equal(
      manifest.files['electron/dist/electron'],
      undefined,
      'the change was not blessed into the state',
    )

    const app2 = join(root, 'app2')
    mkdirSync(app2)
    writeFileSync(
      join(app2, 'package.json'),
      JSON.stringify({ dependencies: { '@acryldev/blends': '^1.7.43' } }),
    )
    const installed = await installApp({
      folder: app2,
      home,
      npm: async () => 0,
      platform: 'linux',
    })
    assert.equal(installed.program, 'retired', 'the launcher still sees the changed Program')
  }))

test('a web-only app installs Electron into the Program on its first desktop launch and syncs the app', () =>
  scratch(async (root) => {
    const home = join(root, '.acryl')
    const program = join(home, 'program', 'blends-1.7.43')
    const programModules = join(program, 'node_modules')
    mkdirSync(programModules, { recursive: true })
    writeFileSync(join(programModules, '.package-lock.json'), '{"lock":1}\n')
    writeFileSync(
      join(program, 'program.json'),
      JSON.stringify({
        version: 2,
        ...snapshotProgram(programModules),
        sha256: { '.package-lock.json': hashFile(join(programModules, '.package-lock.json')) },
      }),
    )
    const app = join(root, 'app')
    mkdirSync(join(app, 'node_modules'), { recursive: true })
    writeFileSync(
      join(app, 'package.json'),
      JSON.stringify({
        dependencies: { '@acryldev/blends': '^1.7.43' },
        peerDependencies: { electron: '44.9.3' },
        peerDependenciesMeta: { electron: { optional: true } },
      }),
    )
    let asked: string | undefined
    const lines = prepareWith(root, app, {
      installElectron: (staging, version) => {
        asked = version
        const electron = join(staging, 'node_modules', 'electron')
        mkdirSync(join(electron, 'dist'), { recursive: true })
        writeFileSync(join(electron, 'package.json'), '{"name":"electron","version":"44.9.3"}')
        writeFileSync(join(electron, 'dist', 'electron'), 'bin')
        writeFileSync(join(electron, 'path.txt'), 'electron')
        writeFileSync(
          join(staging, 'node_modules', '.package-lock.json'),
          JSON.stringify({
            lockfileVersion: 3,
            packages: {
              '': { name: 'acryl-desktop-runtime' },
              'node_modules/electron': { version: '44.9.3' },
            },
          }),
        )
      },
    })
    assert.equal(asked, '44.9.3', "the app's optional peer names the version")
    assert.deepEqual(lines, [PREPARING_DESKTOP])
    assert.equal(
      existsSync(join(program, 'node_modules', 'electron', 'dist', 'electron')),
      true,
      'the Program got the one Electron',
    )
    assert.equal(
      existsSync(join(app, 'node_modules', 'electron', 'dist', 'electron')),
      true,
      'and the app was synced',
    )
    const app2 = join(root, 'app2')
    mkdirSync(app2)
    writeFileSync(
      join(app2, 'package.json'),
      JSON.stringify({ dependencies: { '@acryldev/blends': '^1.7.43' } }),
    )
    const installed = await installApp({
      folder: app2,
      home,
      npm: async () => 0,
      platform: 'linux',
    })
    assert.equal(installed.program, 'used', 'the Program state kept the next install on used')
  }))

test('the app-side fallback (no Program) and the offline message', () =>
  scratch((root) => {
    const app = join(root, 'plain')
    const electron = join(app, 'node_modules', 'electron')
    mkdirSync(electron, { recursive: true })
    writeFileSync(join(app, 'package.json'), '{"dependencies":{}}')
    writeFileSync(join(electron, 'package.json'), '{"name":"electron"}')
    const lines: string[] = []
    const log = console.log
    console.log = (line?: unknown) => {
      lines.push(String(line))
    }
    try {
      assert.equal(
        prepareDesktopWindow(app, {
          env: { HOME: root },
          requireFrom: () => {
            mkdirSync(join(electron, 'dist'))
            writeFileSync(join(electron, 'dist', 'electron'), 'bin')
          },
        }),
        true,
      )
      assert.deepEqual(lines, [PREPARING_DESKTOP])
      assert.equal(existsSync(join(electron, 'path.txt')), true)
    } finally {
      console.log = log
    }
    assert.equal(
      prepareDesktopWindow(app, {
        env: { HOME: root },
        requireFrom: () => {
          throw new TypeError('fetch failed')
        },
      }),
      false,
    )
    assert.match(DESKTOP_DOWNLOAD_FAILED, /internet connection/u)
    assert.match(DESKTOP_DOWNLOAD_FAILED, /npm run desktop again/u)
  }))

test('programOfApp finds the Program from the app install marker, and none otherwise', () =>
  scratch((root) => {
    const app = join(root, 'app')
    mkdirSync(app)
    writeFileSync(
      join(app, 'package.json'),
      JSON.stringify({ dependencies: { '@acryldev/blends': '~1.7.43' } }),
    )
    assert.equal(
      programOfApp(app, { HOME: root }, 'linux'),
      join(root, '.acryl', 'program', 'blends-1.7.43'),
    )
    writeFileSync(
      join(app, 'package.json'),
      JSON.stringify({ dependencies: { '@acryldev/blends': 'latest' } }),
    )
    assert.equal(programOfApp(app, { HOME: root }, 'linux'), undefined)
  }))

/** Run a prepare with the test's env and platform, capturing the console lines it prints. */
function prepareWith(
  root: string,
  app: string,
  options: Parameters<typeof prepareDesktopWindow>[1] & {
    readonly unpack?: (staging: string) => void
  },
): string[] {
  const lines: string[] = []
  const log = console.log
  console.log = (line?: unknown) => {
    lines.push(String(line))
  }
  try {
    prepareDesktopWindow(app, { env: { HOME: root }, platform: 'linux', ...options })
  } finally {
    console.log = log
  }
  return lines
}
