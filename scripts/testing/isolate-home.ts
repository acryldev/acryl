/**
 * Every vitest test file runs with a HOME of its own, before any test module loads.
 *
 * A test that boots a real composition root (the engine host, `serveWeb`, the desktop Host) writes where the product writes: the running-app Registry
 * and its run lock under `~/.acryl-instances`, session logs under `~/.acryl*`, engine state under `~/.dsh`. Pointed at the developer's real home, that
 * is how a suite silently edits or breaks the installed app's data (spec 048 T011 found the registry the first time a test booted one of these for
 * real). This module is the structural fix: `scripts/real-home-guard.mjs` fails the gate if a real ACRYL home changes during `check`, and this setup
 * is why nothing reaches one in the first place.
 *
 * Vitest runs setup files once per test file, so parallel test files do not contend for one home. It ends its forks-pool workers with SIGTERM, which
 * skips `process.on('exit')`, so the folder is removed at the end of the test file (`afterAll`), on SIGINT/SIGTERM/SIGHUP, and on process exit. A test
 * that needs a particular HOME (to read a fixture, or to exercise the non-isolated path) still sets its own afterwards; module-level code in the test
 * file runs after this file, so a `process.env.HOME = …` there wins. `ACRYL_TESTS_KEEP_REAL_HOME=1` opts a debugging session out of the isolation.
 */
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, dirname, join, resolve } from 'node:path'

const PREFIX = 'acryl-test-home-'
const STATE = Symbol.for('acryl.testHomes')

interface CleanupState {
  removers: Set<() => void>
  listening: boolean
}

if (process.env.ACRYL_TESTS_KEEP_REAL_HOME !== '1') {
  const temp = resolve(tmpdir())
  const home = mkdtempSync(join(temp, PREFIX))
  process.env.HOME = home
  // `os.homedir()` reads USERPROFILE on Windows; HOMEDRIVE/HOMEPATH stay as they are because nothing in the repo reads them.
  process.env.USERPROFILE = home
  // XDG_CONFIG_HOME and friends, when a caller exported them, would send tools back to the real home's configuration.
  for (const name of ['XDG_CONFIG_HOME', 'XDG_DATA_HOME', 'XDG_STATE_HOME', 'XDG_CACHE_HOME']) delete process.env[name]

  const holder = process as unknown as Record<symbol, CleanupState | undefined>
  const state = (holder[STATE] ??= { removers: new Set(), listening: false })
  const removeHome = () => {
    if (!state.removers.delete(removeHome)) return
    // Only ever the folder mkdtemp made for this process, directly under its temp root.
    if (dirname(home) !== temp || !basename(home).startsWith(PREFIX)) return
    try {
      rmSync(home, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 })
    } catch {
      // A worker killed mid-write leaves its folder in tmp; the OS cleans tmp.
    }
  }
  state.removers.add(removeHome)
  if (!state.listening) {
    state.listening = true
    const removeAll = () => { for (const remove of [...state.removers]) remove() }
    process.on('exit', removeAll)
    for (const [signal, code] of [['SIGINT', 2], ['SIGTERM', 15], ['SIGHUP', 1]] as const) {
      process.once(signal, () => {
        removeAll()
        process.exit(128 + code)
      })
    }
  }
  if (process.env.VITEST) {
    const { afterAll } = await import('vitest')
    afterAll(removeHome)
  }
}
