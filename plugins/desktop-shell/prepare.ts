/**
 * The first desktop launch in a fresh HOME: Electron's package downloads and unpacks its dist on its first require (about 13 s on the test Mac), so the app's
 * install never does it and a web-only app never pays it. `npm run desktop` calls this once and says why the window takes longer; later launches and a packed
 * app (which carries Electron's binary and no electron package) do nothing.
 */
import { existsSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join } from 'node:path'

/** The binary's place inside Electron's `dist`, which its own `index.js` reads from `path.txt` (its fallback is right only on Linux). */
const ELECTRON_BINARY: Partial<Record<NodeJS.Platform, string>> = { darwin: 'Electron.app/Contents/MacOS/Electron', win32: 'electron.exe' }

export const PREPARING_DESKTOP = 'Preparing the desktop window (first time)...'

/** What a person sees when the first desktop launch cannot download Electron; the launch prints it instead of the require's stack. */
export const DESKTOP_DOWNLOAD_FAILED =
  "desktop: the first desktop launch needs to download Electron, and the download failed. Check this computer's internet connection, then run npm run desktop again."

/**
 * Unpack Electron for the app in `projectRoot` if this is its first desktop launch. The unpack happens in the require itself; the line before it tells the
 * person why the window takes longer. `requireElectron` is the seam tests use; it resolves the app's own electron package by default.
 * @returns whether Electron is unpacked now (false when the download failed; the launch then prints the clear message, not a stack).
 */
export function prepareDesktopWindow(
  projectRoot: string,
  requireElectron: () => unknown = () => createRequire(join(projectRoot, 'package.json'))('electron'),
): boolean {
  const folder = join(projectRoot, 'node_modules', 'electron')
  if (!existsSync(join(folder, 'package.json'))) return false
  if (existsSync(join(folder, 'dist')) && existsSync(join(folder, 'path.txt'))) return false
  console.log(PREPARING_DESKTOP)
  try {
    requireElectron()
  } catch {
    // The launch's own require reports the failure; a half-unpacked dist is not named by a path.txt here.
  }
  if (!existsSync(join(folder, 'dist'))) return false
  if (!existsSync(join(folder, 'path.txt')))
    writeFileSync(join(folder, 'path.txt'), ELECTRON_BINARY[process.platform] ?? 'electron')
  return true
}
