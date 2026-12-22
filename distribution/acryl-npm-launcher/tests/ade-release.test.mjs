import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { adePlan, ensurePrebuiltAde, prebuiltAdeSteps, selectAdeAsset } from '../ade-release.js'
import { MANAGED, managedSteps } from '../managed.js'

const context = { env: {}, platform: 'linux', cwd: '/work', execPath: '/usr/bin/node', exists: () => false }
const sha = bytes => createHash('sha256').update(bytes).digest('hex')
const asset = (name, bytes) => ({ name, browser_download_url: `https://example.test/${name}`, size: bytes.length, digest: `sha256:${sha(bytes)}` })
const names = {
  'darwin-arm64': 'ACRYL-ADE-mac-arm64.dmg',
  'linux-x64': 'ACRYL-ADE-linux-x64.tar.gz',
  'win32-arm64': 'ACRYL-ADE-win-arm64.exe',
}
const releaseFor = (platform, arch, bytes = Buffer.from('ade-bytes')) => ({ tag_name: 'v9.9.9', assets: [asset(names[`${platform}-${arch}`], bytes)] })

test('selects the exact release asset for each OS and CPU and takes the SHA-256 from the release digest', () => {
  const bytes = Buffer.from('ade-bytes')
  for (const [platform, arch, name] of [['darwin', 'arm64', 'ACRYL-ADE-mac-arm64.dmg'], ['linux', 'x64', 'ACRYL-ADE-linux-x64.tar.gz'], ['win32', 'arm64', 'ACRYL-ADE-win-arm64.exe']]) {
    const chosen = selectAdeAsset({ tag_name: 'v1', assets: [asset(name, bytes)] }, { platform, arch })
    assert.equal(chosen.name, name)
    assert.equal(chosen.digest, sha(bytes))
    assert.equal(chosen.version, 'v1')
  }
  assert.match(selectAdeAsset({ assets: [] }, { platform: 'linux', arch: 'x64' }).error, /no ACRYL-ADE-linux-x64\.tar\.gz/u)
  assert.match(selectAdeAsset({ tag_name: 'v1', assets: [{ name: 'ACRYL-ADE-linux-x64.tar.gz', browser_download_url: 'https://example.test/x' }] }, { platform: 'linux', arch: 'x64' }).error, /publishes no sha256 digest/u)
  assert.match(selectAdeAsset({ assets: [] }, { platform: 'freebsd', arch: 'x64' }).error, /no prebuilt app for freebsd-x64/u)
})

test('downloads, verifies against the release digest, unpacks under the home and remembers the app', async () => {
  const home = mkdtempSync(join(tmpdir(), 'acryl-ade-release-test-'))
  try {
    const bytes = Buffer.from('the-real-download')
    const release = releaseFor('linux', 'x64', bytes)
    let downloaded
    const root = join(home, 'app-root')
    const gui = join(home, 'app-gui')
    const install = ({ home: where, archive }) => {
      assert.equal(existsSync(archive), true)
      mkdirSync(root, { recursive: true })
      writeFileSync(gui, '')
      return { root, gui }
    }
    const said = []
    const result = await ensurePrebuiltAde({
      home, platform: 'linux', arch: 'x64',
      fetchRelease: async () => release,
      download: async (url, target) => { downloaded = url; writeFileSync(target, bytes) },
      installArchive: install,
      say: line => said.push(line),
    })
    assert.equal(result.ok, true)
    assert.equal(downloaded, release.assets[0].browser_download_url)
    assert.equal(result.digest, sha(bytes))
    assert.equal(result.root, root)
    assert.equal(result.gui, gui)
    assert.equal(existsSync(join(home, 'downloads', 'ade', release.assets[0].name)), false)
    assert.match(readFileSync(join(home, 'ade', '.prebuilt.json'), 'utf8'), /the-real-download|ACRYL-ADE-linux-x64\.tar\.gz/u)
    assert.ok(said.some(line => /verified ACRYL-ADE-linux-x64\.tar\.gz against the release asset digest/u.test(line)))
  } finally { rmSync(home, { recursive: true, force: true }) }
})

test('a hash mismatch fails closed, installs nothing, and falls back to source with a clear message', async () => {
  const home = mkdtempSync(join(tmpdir(), 'acryl-ade-release-test-'))
  try {
    const release = releaseFor('linux', 'x64', Buffer.from('the-real-download'))
    let installed = false
    const plan = await adePlan({
      home, surface: 'web', context, platform: 'linux', arch: 'x64',
      fetchRelease: async () => release,
      download: async (url, target) => writeFileSync(target, 'some-other-bytes'),
      installArchive: () => { installed = true; throw new Error('must not install') },
    })
    assert.equal(installed, false)
    assert.match(plan.message, /did not match the release sha256/u)
    assert.match(plan.message, new RegExp(sha(Buffer.from('the-real-download')), 'u'))
    assert.match(plan.message, /making ACRYL ADE from source instead/u)
    assert.equal(existsSync(join(home, 'ade')), false)
    assert.deepEqual(plan.steps, managedSteps(MANAGED.ade, 'web', { home, context }))
  } finally { rmSync(home, { recursive: true, force: true }) }
})

test('a release without a digest of the asset fails closed before downloading and falls back to source', async () => {
  const home = mkdtempSync(join(tmpdir(), 'acryl-ade-release-test-'))
  try {
    let downloaded = false
    const plan = await adePlan({
      home, surface: 'gui', context, platform: 'linux', arch: 'x64',
      fetchRelease: async () => ({ tag_name: 'v1', assets: [{ name: 'ACRYL-ADE-linux-x64.tar.gz', browser_download_url: 'https://example.test/x' }] }),
      download: async () => { downloaded = true },
      installArchive: () => { throw new Error('must not install') },
    })
    assert.equal(downloaded, false)
    assert.match(plan.message, /publishes no sha256 digest/u)
    assert.match(plan.message, /making ACRYL ADE from source instead/u)
    assert.deepEqual(plan.steps, managedSteps(MANAGED.ade, 'gui', { home, context }))
  } finally { rmSync(home, { recursive: true, force: true }) }
})

test('a source copy is kept on its source path, and an installed prebuilt app starts from its marker', async () => {
  const home = mkdtempSync(join(tmpdir(), 'acryl-ade-release-test-'))
  try {
    mkdirSync(join(home, 'ade'), { recursive: true })
    writeFileSync(join(home, 'ade', 'blend.yaml'), 'metadata: {}\n')
    let fetched = false
    const source = await adePlan({ home, surface: 'web', context, fetchRelease: async () => { fetched = true }, download: async () => {}, installArchive: () => {} })
    assert.equal(fetched, false)
    assert.deepEqual(source.steps, managedSteps(MANAGED.ade, 'web', { home, context }))

    const root = join(home, 'ade', 'app')
    const gui = join(home, 'ade', 'gui')
    mkdirSync(root, { recursive: true })
    writeFileSync(gui, '')
    writeFileSync(join(home, 'ade', '.prebuilt.json'), JSON.stringify({ version: 'v9.9.9', root, gui }))
    const prebuilt = await adePlan({ home, surface: 'web', context, fetchRelease: async () => { fetched = true }, download: async () => {}, installArchive: () => {} })
    assert.equal(fetched, false)
    assert.deepEqual(prebuilt.steps, prebuiltAdeSteps({ root, gui }, 'web', { context }))
  } finally { rmSync(home, { recursive: true, force: true }) }
})

test('the prebuilt app starts its frame host in Node for the browser and its own executable for the window', () => {
  const prebuilt = { root: '/u/.acryl/ade/app', gui: '/u/.acryl/ade/ACRYL ADE' }
  assert.deepEqual(prebuiltAdeSteps(prebuilt, 'web', { context }), [{
    label: 'starting ACRYL ADE', command: '/usr/bin/node',
    args: ['--import', './plugins/node-server/src/register.ts', 'scripts/ide-host.mjs'], cwd: prebuilt.root,
  }])
  assert.deepEqual(prebuiltAdeSteps(prebuilt, 'gui', { context }), [{ label: 'starting ACRYL ADE', command: prebuilt.gui, args: [], cwd: prebuilt.root }])
})
