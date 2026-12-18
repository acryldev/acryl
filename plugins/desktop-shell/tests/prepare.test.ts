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
import { hashFile, hashTree, snapshotProgram } from '@acryldev/instance/program-state'
import { installApp } from '@acryldev/launcher'
import { hostCwd } from '../frame.ts'
import { prepareFailure } from '../launch.ts'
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
        'ready',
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
          throw new Error('must not unpack an app copy that is already ready')
        },
      }),
      'ready',
      'an unpacked app copy is ready without another unpack',
    )
    const fresh = join(root, 'fresh')
    const freshElectron = join(fresh, 'node_modules', 'electron')
    mkdirSync(freshElectron, { recursive: true })
    writeFileSync(join(fresh, 'package.json'), '{"dependencies":{}}')
    writeFileSync(join(freshElectron, 'package.json'), '{"name":"electron"}')
    const failed = prepareCaptured(root, fresh, {
      requireFrom: () => {
        throw new TypeError('fetch failed')
      },
    })
    assert.equal(failed.result, 'download_failed')
    assert.match(DESKTOP_DOWNLOAD_FAILED, /internet connection/u)
    assert.match(DESKTOP_DOWNLOAD_FAILED, /npm run desktop again/u)
  }))

/** A stand-in on-demand install: writes the electron package, its dist and the hidden lockfile into the staging folder. */
function fakeInstall(versions: string[] = []): (staging: string, version: string) => void {
  return (staging, version) => {
    versions.push(version)
    const electron = join(staging, 'node_modules', 'electron')
    mkdirSync(join(electron, 'dist'), { recursive: true })
    writeFileSync(join(electron, 'package.json'), JSON.stringify({ name: 'electron', version }))
    writeFileSync(join(electron, 'dist', 'electron'), 'bin')
    writeFileSync(join(electron, 'path.txt'), 'electron')
    writeFileSync(
      join(staging, 'node_modules', '.package-lock.json'),
      JSON.stringify({
        lockfileVersion: 3,
        packages: { '': { name: 'acryl-desktop-runtime' }, 'node_modules/electron': { version } },
      }),
    )
  }
}

/** An app on the Program with no Electron of its own, naming the version it needs as its optional peer. */
function appWithoutElectron(root: string, name = 'app'): string {
  const app = join(root, name)
  mkdirSync(join(app, 'node_modules'), { recursive: true })
  writeFileSync(
    join(app, 'package.json'),
    JSON.stringify({
      dependencies: { '@acryldev/blends': '^1.7.43' },
      peerDependencies: { electron: '44.9.3' },
      peerDependenciesMeta: { electron: { optional: true } },
    }),
  )
  return app
}

test('a Program changed before the launch installs Electron into an app that has none of its own, not a false download failure', () =>
  scratch((root) => {
    const { program, appElectron } = programSetup(root)
    const programElectron = join(program, 'node_modules', 'electron')
    appendFileSync(join(programElectron, 'package.json'), '\n// changed\n')
    rmSync(appElectron, { recursive: true, force: true })
    const app = appWithoutElectron(root)
    const versions: string[] = []
    const { result, lines, errors } = prepareCaptured(root, app, {
      installElectron: fakeInstall(versions),
    })
    assert.equal(result, 'ready', 'the desktop window can start from the app copy')
    assert.match(errors.join('\n'), /changed on this computer/u)
    assert.doesNotMatch(errors.join('\n'), /download failed/u)
    assert.deepEqual(versions, ['44.9.3'], 'the version the app names')
    assert.deepEqual(lines, [PREPARING_DESKTOP])
    assert.equal(existsSync(join(appElectron, 'dist', 'electron')), true)
    assert.equal(existsSync(join(appElectron, 'path.txt')), true)
    assert.equal(existsSync(join(programElectron, 'dist')), false, 'the Program was not unpacked')
    assert.deepEqual(
      readdirSync(app).filter((name) => name.startsWith('.desktop-preparing-')),
      [],
      'no staging is left beside the app',
    )
    assert.equal(existsSync(join(app, '.desktop-prepare')), false, 'the app lock is released')
    const again = prepareCaptured(root, app, { installElectron: fakeInstall() })
    assert.equal(again.result, 'ready')
    assert.deepEqual(again.lines, [], 'the installed app copy is reused without another install')
  }))

test('a Program changed before the launch with no Electron version named is no_version, not a download failure', () =>
  scratch((root) => {
    const { program, appElectron } = programSetup(root)
    appendFileSync(join(program, 'node_modules', 'electron', 'package.json'), '\n// changed\n')
    rmSync(appElectron, { recursive: true, force: true })
    const app = join(root, 'app')
    writeFileSync(
      join(app, 'package.json'),
      JSON.stringify({ dependencies: { '@acryldev/blends': '^1.7.43' } }),
    )
    const { result, lines, errors } = prepareCaptured(root, app, {
      installElectron: () => {
        throw new Error('must not try an install without a version')
      },
    })
    assert.equal(result, 'no_version')
    assert.match(errors.join('\n'), /changed on this computer/u)
    assert.doesNotMatch(errors.join('\n'), /download failed/u)
    assert.deepEqual(lines, [], 'no preparing line for a version that does not exist')
    assert.equal(existsSync(join(appElectron, 'package.json')), false)
  }))

test('a failed install into the app is download_failed and leaves neither a half-dist nor staging behind', () =>
  scratch((root) => {
    const { program, appElectron } = programSetup(root)
    appendFileSync(join(program, 'node_modules', 'electron', 'package.json'), '\n// changed\n')
    rmSync(appElectron, { recursive: true, force: true })
    const app = appWithoutElectron(root)
    const thrown = prepareCaptured(root, app, {
      installElectron: () => {
        throw new Error('npm ERR! network')
      },
    })
    assert.equal(thrown.result, 'download_failed')
    assert.equal(existsSync(appElectron), false, 'nothing moved into the app')
    assert.deepEqual(
      readdirSync(app).filter((name) => name.startsWith('.desktop-preparing-')),
      [],
      'the staging folder is removed',
    )
    assert.equal(existsSync(join(app, '.desktop-prepare')), false, 'the lock is released')
    assert.equal(existsSync(join(program, 'node_modules', 'electron', 'dist')), false)

    const partial = prepareCaptured(root, app, {
      installElectron: (staging) => {
        const electron = join(staging, 'node_modules', 'electron')
        mkdirSync(electron, { recursive: true })
        writeFileSync(join(electron, 'package.json'), '{"name":"electron"}')
        writeFileSync(join(electron, 'dist-partial'), 'half')
      },
    })
    assert.equal(partial.result, 'download_failed', 'an install with no finished dist is a failure')
    assert.equal(existsSync(appElectron), false, 'no half-dist reaches the app')
    assert.deepEqual(
      readdirSync(app).filter((name) => name.startsWith('.desktop-preparing-')),
      [],
    )
  }))

test('a Program from an older launcher (sha256.json only) is verified once and used, not reported as changed', () =>
  scratch(async (root) => {
    const { home, program, app } = programSetup(root)
    const baseline = hashTree(join(program, 'node_modules'))
    rmSync(join(program, 'program.json'))
    writeFileSync(join(program, 'sha256.json'), JSON.stringify(baseline))
    const first = prepareCaptured(root, app, { unpack: fakeUnpack })
    assert.equal(first.result, 'ready')
    assert.doesNotMatch(first.errors.join('\n'), /changed on this computer/u)
    assert.deepEqual(first.lines, [PREPARING_DESKTOP])
    assert.equal(existsSync(join(program, 'node_modules', 'electron', 'dist', 'electron')), true)
    const migrated = JSON.parse(readFileSync(join(program, 'program.json'), 'utf8')) as {
      version: number
      sha256: Record<string, string>
      files: Record<string, [number, number]>
    }
    assert.equal(migrated.version, 2)
    assert.equal(migrated.sha256['electron/package.json'], baseline['electron/package.json'])
    assert.equal(migrated.files['electron/dist/electron'] !== undefined, true)

    const second = prepareCaptured(root, app, { unpack: fakeUnpack })
    assert.equal(second.result, 'ready')
    assert.doesNotMatch(second.errors.join('\n'), /changed on this computer/u)
    assert.deepEqual(second.lines, [])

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
    assert.equal(installed.program, 'used', 'the next install still sees the Program as shared')
  }))

test('a legacy Program whose Electron is already unpacked serves an app without its own copy, with no changed report and no download', () =>
  scratch((root) => {
    const { program, appElectron } = programSetup(root)
    const programElectron = join(program, 'node_modules', 'electron')
    mkdirSync(join(programElectron, 'dist'), { recursive: true })
    writeFileSync(join(programElectron, 'dist', 'electron'), 'bin')
    writeFileSync(join(programElectron, 'path.txt'), 'electron')
    const baseline = hashTree(join(program, 'node_modules'))
    rmSync(join(program, 'program.json'))
    writeFileSync(join(program, 'sha256.json'), JSON.stringify(baseline))
    rmSync(appElectron, { recursive: true, force: true })
    const app = appWithoutElectron(root)
    const { result, lines, errors } = prepareCaptured(root, app, {
      installElectron: () => {
        throw new Error('must not download Electron when the Program already has it')
      },
    })
    assert.equal(result, 'ready')
    assert.doesNotMatch(errors.join('\n'), /changed on this computer/u)
    assert.deepEqual(lines, [], 'nothing is unpacked or installed: the Program is already ready')
    assert.equal(
      existsSync(join(appElectron, 'dist', 'electron')),
      true,
      'the app got the Program copy',
    )
    assert.equal(
      existsSync(join(program, 'program.json')),
      true,
      'the verified legacy Program was migrated',
    )
  }))

test('a legacy Program whose content changed is still reported as changed and not migrated', () =>
  scratch((root) => {
    const { program, app, appElectron } = programSetup(root)
    const baseline = hashTree(join(program, 'node_modules'))
    rmSync(join(program, 'program.json'))
    writeFileSync(join(program, 'sha256.json'), JSON.stringify(baseline))
    appendFileSync(join(program, 'node_modules', 'electron', 'package.json'), '\n// changed\n')
    const { result, errors } = prepareCaptured(root, app, {
      requireFrom: () => {
        mkdirSync(join(appElectron, 'dist'), { recursive: true })
        writeFileSync(join(appElectron, 'dist', 'electron'), 'own')
      },
    })
    assert.equal(result, 'ready')
    assert.match(errors.join('\n'), /changed on this computer/u)
    assert.equal(
      existsSync(join(program, 'program.json')),
      false,
      'an unverified legacy Program is not migrated',
    )
    assert.equal(existsSync(join(program, 'node_modules', 'electron', 'dist')), false)
  }))

test("another app's install into the same Program does not trip the changed check on the next launch", () =>
  scratch(async (root) => {
    const { home, app } = programSetup(root)
    assert.equal(prepareCaptured(root, app, { unpack: fakeUnpack }).result, 'ready')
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
    assert.equal(installed.program, 'used', 'the other install leaves the Program shared')
    const second = prepareCaptured(root, app2, { unpack: fakeUnpack })
    assert.equal(second.result, 'ready')
    assert.doesNotMatch(second.errors.join('\n'), /changed on this computer/u)
    assert.deepEqual(second.lines, [])
  }))

test('each prepare result has its own true message, and only a failed install or unpack says download failed', () => {
  assert.equal(prepareFailure('ready'), undefined)
  assert.match(prepareFailure('download_failed') ?? '', /download failed/u)
  assert.match(prepareFailure('no_version') ?? '', /does not name the Electron/u)
  assert.match(prepareFailure('busy') ?? '', /another window/u)
  assert.doesNotMatch(prepareFailure('no_version') ?? '', /download failed/u)
  assert.doesNotMatch(prepareFailure('busy') ?? '', /download failed/u)
})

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

/** Run a prepare with the test's env and platform, capturing its result and the lines it prints to log and error. */
function prepareCaptured(
  root: string,
  app: string,
  options: Parameters<typeof prepareDesktopWindow>[1] & {
    readonly unpack?: (staging: string) => void
  } = {},
): {
  readonly result: ReturnType<typeof prepareDesktopWindow>
  readonly lines: string[]
  readonly errors: string[]
} {
  const lines: string[] = []
  const errors: string[] = []
  const log = console.log
  const error = console.error
  console.log = (line?: unknown) => {
    lines.push(String(line))
  }
  console.error = (line?: unknown) => {
    errors.push(String(line))
  }
  try {
    const result = prepareDesktopWindow(app, { env: { HOME: root }, platform: 'linux', ...options })
    return { result, lines, errors }
  } finally {
    console.log = log
    console.error = error
  }
}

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
