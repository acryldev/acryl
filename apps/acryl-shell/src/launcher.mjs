// ACRYL's entry into DeepSeek Harness's Electron shell. The shell itself (`../lib/main.js`) is DeepSeek's, built from the pinned checkout and unmodified;
// this file only decides who the app is and where it keeps its data, makes sure the profile composes ACRYL, and then hands over.
//
//   identity   the app name ACRYL, which names Electron's user-data folder (the same folder the earlier ACRYL Desktop used)
//   home       DSH_HOME defaults to ~/.acryl/.dsh, the engine home ACRYL has always used, unless the caller pinned one (DSH_HOME or ACRYL_HOME)
//   profile    the `desktop` profile selects the ACRYL bundle (DeepSeek's shell creates the profile with its two stock bundles; ACRYL adds its own)
//   sign-in    the bridge from the Welcome window to the Host's sign-in routes (src/welcome-bridge.mjs)
import { app, clipboard, shell } from 'electron'
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { resolveHomes } from './home.mjs'
import { createWelcomeBridge } from './welcome-bridge.mjs'

const APP_NAME = 'ACRYL'
const BUNDLE = 'acryl-shell-bundle'

app.setName(APP_NAME)
const homes = resolveHomes(process.env, homedir())
process.env.DSH_HOME = homes.dshHome
// Read by the ACRYL bundle's `workspace-controller` row (see plugins/acryl-shell-bundle): a pinned home keeps the first workspace inside itself.
if (homes.documentsDirectory !== undefined) process.env.ACRYL_DOCUMENTS_DIR = homes.documentsDirectory

/** The profile manifest after DeepSeek's `initProfile` has created it if it was missing, with the ACRYL bundle selected. Idempotent. */
async function selectAcrylBundle(dshHome) {
  const profileDir = join(dshHome, 'profiles', 'desktop')
  const manifestPath = join(profileDir, 'package.json')
  if (!existsSync(manifestPath)) {
    // The same call the shell makes on its first start, from the runtime tree the app carries (it resolves `@deepseek-ai/dsh-app-boot` itself).
    const bootEntry = join(app.getAppPath(), 'dsh', 'node_modules', '@deepseek-ai', 'dsh-app-boot', 'lib', 'index.js')
    const { initProfile, PROFILE_TEMPLATES } = await import(pathToFileURL(bootEntry).href)
    mkdirSync(profileDir, { recursive: true, mode: 0o700 })
    initProfile(profileDir, PROFILE_TEMPLATES.web.bundles)
  }
  const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
  const bundles = manifest.dsh?.profile?.bundles
  if (!Array.isArray(bundles)) throw new Error(`ACRYL: ${manifestPath} has no dsh.profile.bundles list`)
  if (bundles.includes(BUNDLE)) return
  manifest.dsh.profile.bundles = [...bundles, BUNDLE]
  const staged = `${manifestPath}.acryl-tmp`
  writeFileSync(staged, `${JSON.stringify(manifest, null, 2)}\n`)
  renameSync(staged, manifestPath)
}

await selectAcrylBundle(process.env.DSH_HOME)
// The Welcome window's sign-in for Claude, Codex and the other providers; DeepSeek's shell reaches it through the hooks of scripts/shell-hooks.mjs.
globalThis.__acrylWelcome = createWelcomeBridge({ shell, clipboard })
await import('../lib/main.js')
