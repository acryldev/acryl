// Build ACRYL's Welcome window (welcome/) the way DeepSeek builds theirs, and put it where theirs would be in the staged shell copy.
//
//   node apps/acryl-shell/scripts/build-welcome.mjs <staged shell dir>
//
// DeepSeek's `lib/welcome/welcome.js` is a Vite bundle of src/client/welcome.tsx. ACRYL's sources are forks of it (welcome/UPSTREAM.json pins the
// originals' hashes); they are bundled with the same Vite settings, resolving React and DeepSeek's UI packages from the pinned checkout's own
// installation, and replace `lib/welcome/welcome.{js,css}`. The extra styles are appended to `renderer/welcome.css`.
import { createHash } from 'node:crypto'
import { createRequire } from 'node:module'
import { appendFileSync, copyFileSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, isAbsolute, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const source = resolve(here, '../welcome')

/** The pinned originals must be the ones the fork was made from. */
export function assertForkIsCurrent(desktopDir) {
  const pinned = JSON.parse(readFileSync(join(source, 'UPSTREAM.json'), 'utf8')).forkedFrom
  for (const [file, expected] of Object.entries(pinned)) {
    const actual = createHash('sha256').update(readFileSync(join(desktopDir, file))).digest('hex')
    if (actual !== expected) {
      throw new Error(`build-welcome: DeepSeek's ${file} changed (sha256 ${actual}). Review ACRYL's fork in apps/acryl-shell/welcome against it, then update UPSTREAM.json.`)
    }
  }
}

/** Resolve bare imports of ACRYL's welcome sources from the pinned checkout's desktop package, where React and the UI packages are installed. */
function resolveFromDesktop(desktopDir) {
  const anchor = join(desktopDir, 'src/client/welcome.tsx')
  return {
    name: 'acryl-welcome-resolve',
    async resolveId(id, importer, options) {
      if (importer === undefined || !importer.startsWith(source) || id.startsWith('.') || isAbsolute(id) || id.startsWith('\0')) return null
      return this.resolve(id, anchor, { ...options, skipSelf: true })
    },
  }
}

export async function buildWelcome(desktopDir, stagedShell) {
  assertForkIsCurrent(desktopDir)
  const { build } = await import(pathToFileURL(createRequire(join(desktopDir, 'package.json')).resolve('vite')).href)
  const out = mkdtempSync(join(tmpdir(), 'acryl-welcome-'))
  try {
    await build({
      configFile: false,
      logLevel: 'warn',
      plugins: [resolveFromDesktop(desktopDir)],
      root: source,
      esbuild: { jsx: 'automatic' },
      define: { 'process.env.NODE_ENV': JSON.stringify('production') },
      build: {
        outDir: out,
        emptyOutDir: true,
        lib: { entry: join(source, 'welcome.tsx'), formats: ['iife'], name: 'DesktopWelcome', fileName: () => 'welcome.js', cssFileName: 'welcome' },
      },
    })
    copyFileSync(join(out, 'welcome.js'), join(stagedShell, 'lib/welcome/welcome.js'))
    copyFileSync(join(out, 'welcome.css'), join(stagedShell, 'lib/welcome/welcome.css'))
    appendFileSync(join(stagedShell, 'renderer/welcome.css'), `\n${readFileSync(join(source, 'welcome.css'), 'utf8')}`)
  } finally {
    rmSync(out, { recursive: true, force: true })
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const staged = process.argv[2]
  if (staged === undefined) throw new Error('usage: build-welcome.mjs <staged shell dir>')
  await buildWelcome(resolve(here, '../../../deepseek-harness/apps/desktop'), resolve(staged))
}
