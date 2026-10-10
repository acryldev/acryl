// Package DeepSeek's own Electron shell (built from the pinned submodule, unmodified) as ACRYL for macOS.
//
//   node apps/acryl-shell/scripts/package-mac.mjs [--arch arm64] [--version 0.2.5]
//
// Requires the target's runtime to be prepared first (`apps/acryl-shell/scripts/prepare-dsh.ts` after upstream's `prepare:runtime` and `prepare:packages`):
// Electron, the pinned pnpm and the primary runtime under `deepseek-harness/apps/desktop/.desktop-build/targets/mac-<arch>/`.
//
// Upstream's electron-builder configuration factory is reused, so the shell's file list, runtime layout, fuses and hooks stay upstream's. This script
// only supplies the identity (name, ids, icons) and removes what belongs to DeepSeek's release machinery: Developer ID signing, notarization, the
// mandatory-update policy and the update feed. The app is sealed ad hoc afterwards (see apps/acryl-desktop/scripts/seal-mac-app.mjs).

import { createRequire } from 'node:module'
import { existsSync, mkdirSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { parseArgs } from 'node:util'
import { stageShellAssets } from './branding.mjs'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../../..')
const desktop = join(root, 'deepseek-harness/apps/desktop')
const { values } = parseArgs({ options: { arch: { type: 'string', default: process.arch }, version: { type: 'string' }, dir: { type: 'boolean', default: true } } })
if (process.platform !== 'darwin') throw new Error('package-mac: this script builds the macOS app on a Mac')
if (values.arch !== 'arm64' && values.arch !== 'x64') throw new Error(`package-mac: unsupported arch ${String(values.arch)}`)

const APP_ID = 'dev.acryl.desktop'
const PRODUCT_NAME = 'ACRYL'
const output = join(root, 'apps/acryl-shell/.build', `mac-${values.arch}`)

// Placeholders only satisfy upstream's release-environment validation; none of them reaches the app (signing, notarization, the update feed and
// the mandatory-update policy are removed below).
const environment = {
  ...process.env,
  DSH_DESKTOP_TARGET_PLATFORM: 'darwin',
  DSH_DESKTOP_TARGET_ARCH: values.arch,
  DSH_DESKTOP_APP_ID: APP_ID,
  DSH_DESKTOP_MACOS_SIGNING_IDENTITY: '-',
  DSH_DESKTOP_MACOS_TEAM_ID: 'AAAAAAAAAA',
  APPLE_KEYCHAIN_PROFILE: 'unused',
  DSH_DESKTOP_AUTO_UPDATE_ENV: 'test',
  DOWNLOAD_TEST_ORIGIN: 'https://updates.invalid',
  DOWNLOAD_TEST_RELEASE_ID: '0123456789abcdef0123456789abcdef',
  DSH_DESKTOP_MANDATORY_UPDATE_TEST_ORIGIN: 'https://updates.invalid',
  DSH_DESKTOP_MANDATORY_UPDATE_CONFIG: JSON.stringify({ allowedAuthOrigins: ['https://login.invalid'] }),
}
const { createElectronBuilderConfig } = await import(pathToFileURL(join(desktop, 'scripts/electron-builder-config.mjs')).href)
const upstream = createElectronBuilderConfig(environment, 'darwin', values.arch)

const { verifyDesktopRuntime } = await import(pathToFileURL(join(desktop, 'lib/types/runtime-tree.js')).href)
const productVersion = JSON.parse((await import('node:fs')).readFileSync(join(desktop, 'package.json'), 'utf8')).version
const target = join(desktop, '.desktop-build/targets', `mac-${values.arch}`)

// DeepSeek's `lib` and `renderer` are staged and branded as copies (DeepSeek-named menus, About panel and Welcome window); everything else in the file
// list is upstream's, unchanged.
const stagedShell = join(root, 'apps/acryl-shell/.build/shell')
stageShellAssets(desktop, stagedShell)
const shellFiles = upstream.files.map(entry => typeof entry === 'string' && /^(lib|renderer)\//u.test(entry) ? { from: stagedShell, to: '.', filter: [entry] } : entry)

const config = {
  ...upstream,
  appId: APP_ID,
  productName: PRODUCT_NAME,
  protocols: [{ name: PRODUCT_NAME, schemes: ['acryl'] }],
  artifactName: `acryl-desktop-mac-${values.arch}-v\${version}.\${ext}`,
  directories: { output },
  // ACRYL's launcher is the app's entry; it hands over to DeepSeek's `lib/main.js`, which stays in the file list unchanged.
  files: [...shellFiles, { from: join(root, 'apps/acryl-shell/src'), to: 'acryl', filter: ['**/*'] }],
  extraMetadata: {
    main: 'acryl/launcher.mjs',
    dshDesktopAppId: APP_ID,
    ...(values.version === undefined ? {} : { version: values.version }),
  },
  mac: {
    ...upstream.mac,
    identity: null,
    forceCodeSigning: false,
    notarize: false,
    hardenedRuntime: false,
    target: ['dir'],
    extendInfo: { NSMicrophoneUsageDescription: 'ACRYL uses your microphone to transcribe speech into message drafts.' },
  },
  // Upstream's hooks sign, notarize and write DeepSeek's update feed; keep only the runtime integrity check.
  afterPack: async context => {
    await verifyDesktopRuntime(join(target, 'dsh'), productVersion, { platform: 'darwin', arch: values.arch })
    return undefined
  },
  afterSign: undefined,
  artifactBuildCompleted: undefined,
  publish: null,
}
delete config.dmg

if (!existsSync(join(target, 'dsh', 'desktop-runtime.json'))) throw new Error(`package-mac: prepare the runtime first (missing ${join(target, 'dsh', 'desktop-runtime.json')})`)
mkdirSync(output, { recursive: true })
const requireDesktop = createRequire(join(desktop, 'package.json'))
const { build } = requireDesktop('electron-builder')
process.chdir(desktop)
await build({ config, mac: ['dir'], publish: 'never', projectDir: desktop, [values.arch]: true })
process.stdout.write(`package-mac: ${join(output, values.arch === 'arm64' ? 'mac-arm64' : 'mac', `${PRODUCT_NAME}.app`)}\n`)
