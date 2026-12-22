// The published tarball is what people install: every module the package's files import from beside them has to be in it. timing.mjs was left out of
// "files" once, and app-install.js failed to import with ERR_MODULE_NOT_FOUND. So: pack the package, unpack the tarball and import app-install.js from it.
import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, symlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath, pathToFileURL } from 'node:url'

const packageRoot = join(dirname(fileURLToPath(import.meta.url)), '..')
const windows = process.platform === 'win32'

test('the packed tarball carries the files its code imports: app-install.js imports from the unpacked tarball', async () => {
  const work = mkdtempSync(join(tmpdir(), 'acryl-launcher-pack-'))
  try {
    const packed = spawnSync(windows ? 'npm.cmd' : 'npm', ['pack', '--silent', '--pack-destination', work], {
      cwd: packageRoot,
      encoding: 'utf8',
      shell: windows,
    })
    assert.equal(packed.status, 0, packed.stderr || packed.stdout)
    const tarball = readdirSync(work).find((name) => name.endsWith('.tgz'))
    assert.ok(tarball, `npm pack wrote no tarball: ${packed.stdout}${packed.stderr}`)
    execFileSync('tar', ['-xzf', tarball, '-C', '.'], { cwd: work, stdio: 'ignore' })
    const extracted = join(work, 'package')
    // Its dependencies sit beside it as npm installs them; the files it imports from its own folder can only come from the tarball.
    // Each declared dependency is linked to its real workspace folder: a whole node_modules junction breaks pnpm's relative workspace symlinks on Windows.
    const manifest = JSON.parse(readFileSync(join(packageRoot, 'package.json'), 'utf8'))
    for (const dependency of Object.keys(manifest.dependencies ?? {})) {
      const target = join(extracted, 'node_modules', dependency)
      mkdirSync(dirname(target), { recursive: true })
      symlinkSync(realpathSync(join(packageRoot, 'node_modules', dependency)), target, windows ? 'junction' : 'dir')
    }
    const module = await import(pathToFileURL(join(extracted, 'app-install.js')).href)
    assert.equal(typeof module.installApp, 'function')
    assert.equal(typeof module.runNpm, 'function')
    assert.equal(typeof module.linkTree, 'function')
    assert.ok(module.INSTALL_CLI.endsWith('app-install-cli.mjs'))
  } finally {
    rmSync(work, { recursive: true, force: true })
  }
})
