import assert from 'node:assert/strict'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, sep } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { test } from 'node:test'
import { parse as parseYaml } from 'yaml'
import { previousStagedDir, lintPackageDir, installLocalPlugin, materializeRequiredAcrylPackages, listLocalPlugins, removeLocalPlugin, reloadLocalPlugins, syncOnStartup, ensureProfileBundle, pinPublicHoistPattern, describeInstalledExtensions } from '../lib/install.js'
import { discoverPlugins, globalPluginsDir, installState } from '../lib/reconcile.js'
import { captureBlend, verifyBlend, writeBlend, readBundleRows } from '../lib/blend-capture.js'
import { applyBlend } from '../lib/blend-apply.js'
import { appendLedger, ledgerRecorder, readLedger, trackedBlendDir, verifyLedger } from '../lib/blend-ledger.js'
import { listInstalledPlugins, originOf, readLockfile } from '../lib/provenance.js'
import { checkManifest, describePermissions, EXTENSION_API_VERSION } from '../lib/manifest.js'
import { resolvePackRoot } from '../lib/pack-root.js'
import { entryOf, hashPackage, pruneOldStages, pruneOldVersions, stagePackage, stagedSource, VERSION_DIR_PREFIX } from '../lib/stage.js'
import { createSkillProvider, parseSkill } from '../lib/skills.js'
import { buildRouterText, estimateTokens, ROUTER_TOKEN_BUDGET } from '../lib/router.js'

const manifest = {
  navigation: [
    { title: 'Start here', items: [
      { title: 'This runtime', path: 'start-here/this-runtime.md', applies: 'all' },
      { title: 'Loader internals', path: 'x/loader.md', applies: 'not-for-authors' },
    ] },
  ],
}

test('router names real paths, the policy, the install tool, and omits not-for-authors docs', () => {
  const text = buildRouterText('/pack', manifest)
  // One absolute pack root; every doc path after it is relative (repeating the root per path was ~150 wasted tokens in every prompt).
  assert.match(text, /docs: \/pack\./)
  assert.equal(text.split('/pack').length - 1, 1)
  assert.match(text, /docs\/README\.md/)
  assert.match(text, /example-plugins\/README\.md/)
  assert.match(text, /acryl_install_plugin/)
  assert.match(text, /completely/i)
  assert.match(text, /publishing is the user's decision/)
  assert.match(text, /^<acryl_plugin_docs>/)
  assert.match(text, /<\/acryl_plugin_docs>$/)
  assert.match(text, /this-runtime\.md \(|start-here\/this-runtime\.md/)
  assert.doesNotMatch(text, /Loader internals/)
})

test('the real pack router is within the token budget', async () => {
  const { readFileSync } = await import('node:fs')
  const root = resolvePackRoot()
  const real = JSON.parse(readFileSync(join(root, 'docs/docs.json'), 'utf8'))
  const tokens = estimateTokens(buildRouterText(root, real))
  assert.ok(tokens <= ROUTER_TOKEN_BUDGET, `router is ${tokens} tokens, budget ${ROUTER_TOKEN_BUDGET}`)
})

test('resolvePackRoot maps a virtual app.asar path to app.asar.unpacked when it exists', () => {
  const base = mkdtempSync(join(tmpdir(), 'asar-'))
  try {
    const unpacked = join(base, 'app.asar.unpacked', 'node_modules', 'pack')
    mkdirSync(unpacked, { recursive: true })
    const url = pathToFileURL(join(base, 'app.asar', 'node_modules', 'pack', 'lib', 'pack-root.js')).href
    assert.equal(resolvePackRoot(url), unpacked)
    const plain = pathToFileURL(join(base, 'node_modules', 'pack', 'lib', 'pack-root.js')).href
    assert.equal(resolvePackRoot(plain), join(base, 'node_modules', 'pack'))
  } finally { rmSync(base, { recursive: true, force: true }) }
})

function makePkg(over = {}, { patch = true } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'pkg-'))
  const pkg = { name: 'my-plugin', version: '0.1.0', type: 'module', main: './index.js', exports: { '.': './index.js', './package.json': './package.json' }, files: ['index.js', 'cordis.patch.yml'], dsh: { bundle: { patch: './cordis.patch.yml' } }, ...over }
  writeFileSync(join(dir, 'package.json'), JSON.stringify(pkg))
  if (patch) writeFileSync(join(dir, 'cordis.patch.yml'), '- insert:\n    - id: my-plugin\n      name: my-plugin\n')
  return dir
}

test('lint accepts a correct package', () => {
  const dir = makePkg()
  try { assert.deepEqual(lintPackageDir(dir), { name: 'my-plugin', hasClient: false, hotShim: false, apiVersion: undefined, permissions: undefined, requiresAcrylPackages: [], errors: [] }) } finally { rmSync(dir, { recursive: true, force: true }) }
})

test('lint catches the measured failures: missing bundle, missing patch file, exports without ./package.json', () => {
  const noBundle = makePkg({ dsh: undefined })
  const noPatchFile = makePkg({}, { patch: false })
  const badExports = makePkg({ exports: './index.js' })
  try {
    assert.match(lintPackageDir(noBundle).errors.join('\n'), /dsh.*bundle/)
    assert.match(lintPackageDir(noPatchFile).errors.join('\n'), /does not exist/)
    assert.match(lintPackageDir(badExports).errors.join('\n'), /"\.\/package\.json"/)
    assert.match(lintPackageDir('/nonexistent-dir-xyz').errors.join('\n'), /no package\.json/)
  } finally { for (const d of [noBundle, noPatchFile, badExports]) rmSync(d, { recursive: true, force: true }) }
})

test('lint refuses a host package under dependencies (a second framework copy breaks every tool call after a restart) and accepts peerDependencies and third-party dependencies', () => {
  const asDependency = makePkg({ dependencies: { '@deepseek-ai/dsh-tools': '0.3.0-rc.4', '@earendil-works/pi-tui': '1.0.0', acrylblends: '^0.9.2' } })
  const asOptional = makePkg({ optionalDependencies: { '@deepseek-ai/cordis': '4.0.4' } })
  // A name that only starts like the framework's is somebody else's package.
  const asPeer = makePkg({ peerDependencies: { '@deepseek-ai/dsh-tools': '0.3.0-rc.4', acrylblends: '^0.9.2' }, dependencies: { 'left-pad': '1.3.0', 'acrylblends-extra': '1.0.0' } })
  try {
    const errors = lintPackageDir(asDependency).errors.join('\n')
    assert.match(errors, /"dependencies" lists "@deepseek-ai\/dsh-tools", "@earendil-works\/pi-tui", "acrylblends"/)
    assert.match(errors, /peerDependencies/)
    assert.match(lintPackageDir(asOptional).errors.join('\n'), /"optionalDependencies" lists "@deepseek-ai\/cordis"/)
    assert.deepEqual(lintPackageDir(asPeer).errors, [])
  } finally { for (const d of [asDependency, asOptional, asPeer]) rmSync(d, { recursive: true, force: true }) }
})

test('every shipped example plugin passes the package lint (examples are what authors and models copy)', () => {
  const base = new URL('../example-plugins/packages/', import.meta.url)
  for (const name of readdirSync(base)) {
    const dir = fileURLToPath(new URL(`${name}/`, base))
    if (!existsSync(join(dir, 'package.json'))) continue
    const hostOwned = lintPackageDir(dir).errors.filter(error => error.includes('which the app itself provides'))
    assert.deepEqual(hostOwned, [], `example ${name}`)
  }
})

const handle = (exitCode, text = '') => ({ done: Promise.resolve({ exitCode, signal: null }), stdout: (async function* () { yield text })(), stderr: (async function* () {})() })

function fakes({ addExit = 0, activateError = null, removeExit = 0, preinstalled = false } = {}) {
  const calls = []
  const mounted = new Set(preinstalled ? ['my-plugin'] : [])
  return {
    calls,
    pnpm: { runPlugin: (args) => { calls.push(['run', ...args]); return handle(args[0] === 'add' ? addExit : removeExit, args[0] === 'add' && addExit ? 'boom' : '') } },
    live: {
      activate: async name => { calls.push(['activate', name]); if (activateError) throw new Error(activateError); mounted.add(name) },
      deactivate: async name => { calls.push(['deactivate', name]); mounted.delete(name) },
      statusOf: name => (mounted.has(name) ? 'active' : undefined),
    },
  }
}

test('install: lint failure stops before any install', async () => {
  const dir = makePkg({ dsh: undefined }); const s = fakes()
  try {
    const r = await installLocalPlugin({ path: dir }, s)
    assert.equal(r.ok, false); assert.equal(r.stage, 'check'); assert.deepEqual(s.calls, [])
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

test('install: success adds, activates and reports status', async () => {
  const dir = makePkg(); const s = fakes()
  try {
    const r = await installLocalPlugin({ path: dir }, s)
    assert.deepEqual(r, { ok: true, package: 'my-plugin', status: 'active', action: 'installed' })
    assert.deepEqual(s.calls, [['run', 'add', `file:${dir}`], ['activate', 'my-plugin']])
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

test('install: an add failure is reported with the output and nothing is activated', async () => {
  const dir = makePkg(); const s = fakes({ addExit: 1 })
  try {
    const r = await installLocalPlugin({ path: dir }, s)
    assert.equal(r.ok, false); assert.equal(r.stage, 'install'); assert.match(r.detail, /boom/)
    assert.ok(!s.calls.some(c => c[0] === 'activate'))
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

test('install: an activation failure runs the compensating remove and reports rolledBack', async () => {
  const dir = makePkg(); const s = fakes({ activateError: 'Plugin my-plugin failed to activate: deliberate failure' })
  try {
    const r = await installLocalPlugin({ path: dir }, s)
    assert.equal(r.ok, false); assert.equal(r.stage, 'activate'); assert.equal(r.rolledBack, true)
    assert.match(r.errors[0], /deliberate failure/)
    assert.deepEqual(s.calls.at(-1), ['run', 'remove', 'my-plugin'])
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

/** A running profile: `my-plugin` installed from a staged copy (what a successful install leaves), and a source folder the agent has since changed. */
function runningProfile({ staged = true } = {}) {
  const profile = mkdtempSync(join(tmpdir(), 'profile-'))
  const stageRoot = join(profile, '.acryl-staged')
  const previous = staged ? join(stageRoot, 'my-plugin@000000000000001') : join(profile, 'elsewhere')
  mkdirSync(previous, { recursive: true })
  writeFileSync(join(previous, 'package.json'), JSON.stringify({ name: 'my-plugin', version: '0.1.0' }))
  writeFileSync(join(profile, 'package.json'), JSON.stringify({ name: 'dsh-profile-x', dependencies: { 'my-plugin': `file:${previous}` }, dsh: { profile: { bundles: ['my-plugin'] } } }))
  const dir = makePkg()
  writeFileSync(join(dir, 'index.js'), 'export const name = "my-plugin"\nexport function apply() {}\n')
  return { profile, stageRoot, previous, dir }
}

/** Fakes where only the previous staged copy activates, so any other install "fails to activate". */
function updateFakes(previous) {
  const s = fakes({ preinstalled: true })
  let lastAdd
  const run = s.pnpm.runPlugin
  s.pnpm.runPlugin = (args, ...rest) => { if (args[0] === 'add') lastAdd = args[1]; return run(args, ...rest) }
  const activate = s.live.activate
  s.live.activate = async name => { if (lastAdd !== `file:${previous}`) { s.calls.push(['activate', name]); throw new Error('Plugin my-plugin failed to activate: deliberate failure') } return activate(name) }
  return s
}

test('install: a failed UPDATE brings the version that was running back, and drops the failed copy', async () => {
  const { profile, stageRoot, previous, dir } = runningProfile(); const s = { ...updateFakes(previous), profileDir: profile }
  try {
    const r = await installLocalPlugin({ path: dir }, s)
    assert.equal(r.ok, false); assert.equal(r.stage, 'activate'); assert.equal(r.rolledBack, true); assert.equal(r.restoredPrevious, true)
    assert.match(r.next, /running again/)
    assert.deepEqual(s.calls.slice(-3), [['run', 'remove', 'my-plugin'], ['run', 'add', `file:${previous}`], ['activate', 'my-plugin']])
    assert.equal(s.live.statusOf('my-plugin'), 'active')
    assert.deepEqual(readdirSync(stageRoot), ['my-plugin@000000000000001'])
  } finally { rmSync(dir, { recursive: true, force: true }); rmSync(profile, { recursive: true, force: true }) }
})

test('install: an update whose add fails re-activates the previous version too', async () => {
  const { profile, previous, dir } = runningProfile(); const s = { ...fakes({ preinstalled: true, addExit: 1 }), profileDir: profile }
  const addCalls = []
  const run = s.pnpm.runPlugin
  s.pnpm.runPlugin = (args, ...rest) => { if (args[0] === 'add') addCalls.push(args[1]); return run(args, ...rest) }
  try {
    const r = await installLocalPlugin({ path: dir }, s)
    assert.equal(r.ok, false); assert.equal(r.stage, 'install')
    // Every add fails in this fake, including the restore: the answer must say the previous version could not be brought back.
    assert.equal(r.restoredPrevious, false)
    assert.equal(addCalls.at(-1), `file:${previous}`)
  } finally { rmSync(dir, { recursive: true, force: true }); rmSync(profile, { recursive: true, force: true }) }
})

test('install: nothing is restored from a folder this tool did not stage, and a first install never claims a restore', async () => {
  const outside = runningProfile({ staged: false }); const s = { ...fakes({ preinstalled: true, activateError: 'deliberate failure' }), profileDir: outside.profile }
  const first = makePkg(); const fresh = { ...fakes({ activateError: 'deliberate failure' }), profileDir: mkdtempSync(join(tmpdir(), 'profile-')) }
  try {
    const r = await installLocalPlugin({ path: outside.dir }, s)
    assert.equal(r.ok, false); assert.equal(r.restoredPrevious, false); assert.match(r.next, /undone/)
    assert.ok(!s.calls.some(c => c[0] === 'run' && c[1] === 'add' && c[2] === `file:${outside.previous}`))
    const created = await installLocalPlugin({ path: first }, fresh)
    assert.equal(created.ok, false); assert.equal('restoredPrevious' in created, false)
  } finally { for (const d of [outside.dir, outside.profile, first, fresh.profileDir]) rmSync(d, { recursive: true, force: true }) }
})

test('install: missing services are reported, not thrown', async () => {
  const dir = makePkg()
  try {
    assert.equal((await installLocalPlugin({ path: dir }, { pnpm: undefined, live: {} })).stage, 'services')
    assert.equal((await installLocalPlugin({ path: dir }, { pnpm: {}, live: undefined })).stage, 'services')
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

test('skills: frontmatter parses, and the real pack lists its skills with real doc paths', async () => {
  assert.equal(parseSkill('no frontmatter'), undefined)
  assert.deepEqual(parseSkill('---\nname: a-b\ndescription: does x\n---\nbody'), { name: 'a-b', description: 'does x', body: 'body' })
  const root = resolvePackRoot()
  const provider = createSkillProvider(root)
  const list = await provider.list()
  assert.deepEqual(list.map(c => c.name).sort(), ['acryl-add-provider-or-capability', 'acryl-add-ui', 'acryl-build-plugin', 'acryl-change-plugin', 'acryl-desktop-shell', 'acryl-diagnose-plugin', 'acryl-fix-plugin', 'acryl-improve-ui', 'acryl-remove-plugin', 'acryl-restyle-ui', 'acryl-share-plugin', 'acryl-tui-ui'])
  assert.ok(list.every(c => c.rank === 600 && c.source === 'bundled'))
  // DSH refuses a name outside its skill-name rule, and that refusal ends every turn (a package-shaped `@acryldev/desktop-shell` did, spec 051
  // T038): each name is that rule's shape and its own folder's name.
  for (const dir of readdirSync(join(root, 'skills'))) {
    const text = readFileSync(join(root, 'skills', dir, 'SKILL.md'), 'utf8')
    const parsed = parseSkill(text)
    // Strict YAML, as Pi and other agents read it: an unquoted ": " in a description is an error there (owner hit it in a box, 2026-12-12).
    assert.equal(typeof parseYaml(text.split('\n---')[0].replace(/^---\n/u, '')).description, 'string', `skills/${dir}`)
    assert.match(parsed.name, /^[a-z0-9]+(?:-[a-z0-9]+)*$/u, `skills/${dir}`)
    assert.equal(parsed.name, dir)
  }
  const skill = await provider.get(list.find(c => c.name === 'acryl-build-plugin'))
  assert.ok(skill.content.includes(`${root}/docs/start-here/this-runtime.md`))
  assert.doesNotMatch(skill.content, /\{\{pack\}\}/)
})

test('update: an already-mounted plugin is deactivated first, re-added, and warned about host caching', async () => {
  const dir = makePkg(); const s = fakes({ preinstalled: true })
  try {
    const r = await installLocalPlugin({ path: dir }, s)
    assert.equal(r.ok, true); assert.equal(r.action, 'updated'); assert.match(r.warning, /hot shim/)
    assert.deepEqual(s.calls.map(c => c[0]), ['deactivate', 'run', 'activate'])
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

test('update: a plugin using the hot shim gets no caching warning', async () => {
  const dir = makePkg({ files: ['index.js', 'cordis.patch.yml'] })
  writeFileSync(join(dir, 'index.js'), "export async function apply(ctx){ const m = await import(new URL('./impl.js', import.meta.url).href + '?t=' + Date.now()); return m.apply(ctx) }")
  const s = fakes({ preinstalled: true })
  try {
    assert.equal(lintPackageDir(dir).hotShim, true)
    const r = await installLocalPlugin({ path: dir }, s)
    assert.equal(r.warning, undefined)
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

test('list reads file: dependencies of the profile; remove deactivates then removes', async () => {
  const profile = mkdtempSync(join(tmpdir(), 'profile-'))
  try {
    writeFileSync(join(profile, 'package.json'), JSON.stringify({ dependencies: { a: 'file:/src/a', b: '^1.0.0' } }))
    assert.deepEqual(listLocalPlugins(profile), [{ name: 'a', installedDir: '/src/a', installedFrom: '/src/a' }])
    assert.deepEqual(listLocalPlugins('/nonexistent-profile'), [])
  } finally { rmSync(profile, { recursive: true, force: true }) }
  const calls = []
  const svc = { pnpm: { runPlugin: args => { calls.push(args.join(' ')); return handle(0) } }, live: { deactivate: async n => { calls.push(`deactivate ${n}`) } } }
  const r = await removeLocalPlugin({ package: 'a' }, svc)
  assert.equal(r.ok, true); assert.deepEqual(calls, ['deactivate a', 'remove a'])
  assert.equal((await removeLocalPlugin({}, svc)).ok, false)
})

test('install: a relative path is refused (the runtime cwd is not the workspace) unless a cwd is supplied', async () => {
  const s = fakes()
  const r = await installLocalPlugin({ path: 'my-plugin' }, s)
  assert.equal(r.ok, false); assert.match(r.errors[0], /ABSOLUTE/); assert.deepEqual(s.calls, [])
  assert.equal((await installLocalPlugin({}, s)).ok, false)
})

test('desktop path: runPlugin add is refused, so pnpm run is used and the bundle is registered', async () => {
  const dir = makePkg(); const profile = mkdtempSync(join(tmpdir(), 'profile-'))
  writeFileSync(join(profile, 'package.json'), JSON.stringify({ dsh: { profile: { bundles: ['@deepseek-ai/dsh-base'] } } }))
  const calls = []
  const s = fakes()
  s.pnpm = {
    runPlugin: () => { throw new Error('acryl-desktop: plugin add must use the recoverable install boundary') },
    run: args => { calls.push(args.join(' ')); return handle(0) },
  }
  s.profileDir = profile
  try {
    const r = await installLocalPlugin({ path: dir }, s)
    assert.equal(r.ok, true); assert.deepEqual(calls, [`add -w file:${dir}`])
    const bundles = JSON.parse(readFileSync(join(profile, 'package.json'), 'utf8')).dsh.profile.bundles
    assert.deepEqual(bundles, ['@deepseek-ai/dsh-base', 'my-plugin'])
    assert.equal(ensureProfileBundle(profile, 'my-plugin'), false)   // idempotent
  } finally { rmSync(dir, { recursive: true, force: true }); rmSync(profile, { recursive: true, force: true }) }
})

test('desktop path: an unrelated runPlugin error is not swallowed', async () => {
  const dir = makePkg(); const s = fakes()
  s.pnpm = { runPlugin: () => { throw new Error('something else') }, run: () => handle(0) }
  try { await assert.rejects(installLocalPlugin({ path: dir }, s), /something else/) } finally { rmSync(dir, { recursive: true, force: true }) }
})

test('reload: re-installs each local plugin from its source folder and reports per plugin', async () => {
  const dir = makePkg(); const profile = mkdtempSync(join(tmpdir(), 'profile-')); const s = { ...fakes({ preinstalled: true }), profileDir: profile }
  try {
    writeFileSync(join(profile, 'package.json'), JSON.stringify({ dependencies: { 'my-plugin': `file:${dir}`, other: '^1.0.0' } }))
    const r = await reloadLocalPlugins(s)
    assert.equal(r.length, 1); assert.equal(r[0].name, 'my-plugin'); assert.equal(r[0].ok, true); assert.equal(r[0].action, 'updated')
    assert.deepEqual(await reloadLocalPlugins({ ...s, profileDir: mkdtempSync(join(tmpdir(), 'empty-')) }), [])
  } finally { rmSync(dir, { recursive: true, force: true }); rmSync(profile, { recursive: true, force: true }) }
})

test('reload: an install whose source folder is gone is reported stale, and removed only on request', async () => {
  const profile = mkdtempSync(join(tmpdir(), 'profile-')); const gone = join(tmpdir(), `gone-${Date.now()}`); const s = { ...fakes({ preinstalled: true }), profileDir: profile }
  try {
    writeFileSync(join(profile, 'package.json'), JSON.stringify({ dependencies: { 'my-plugin': `file:${gone}` } }))
    const reported = await reloadLocalPlugins(s)
    assert.equal(reported.length, 1); assert.equal(reported[0].stale, true); assert.equal(reported[0].ok, true, 'stale is not a failure')
    assert.deepEqual(s.calls, [], 'nothing is installed or removed by default')
    const removed = await reloadLocalPlugins(s, undefined, { removeStale: true })
    assert.equal(removed[0].stale, true); assert.equal(removed[0].removed, true); assert.deepEqual(s.calls, [['deactivate', 'my-plugin'], ['run', 'remove', 'my-plugin']])
  } finally { rmSync(profile, { recursive: true, force: true }) }
})

test('example state.workspace-file: notes persist as .acryl/notes.md in the session workspace and are refused without one', async () => {
  const { apply } = await import('../example-plugins/packages/state-workspace-file/index.js')
  const tools = new Map()
  apply({ tools: { register: def => tools.set(def.name, def) } })
  assert.deepEqual([...tools.keys()].sort(), ['notes_add', 'notes_list'])
  const workspace = mkdtempSync(join(tmpdir(), 'ws-'))
  const exec = { agent: { session: { header: { cwd: workspace } } } }
  try {
    assert.equal(await tools.get('notes_list').execute({}, exec), '(no notes yet)')
    await tools.get('notes_add').execute({ text: 'first\nnote' }, exec)
    await tools.get('notes_add').execute({ text: 'second' }, exec)
    const file = join(workspace, '.acryl', 'notes.md')
    const lines = readFileSync(file, 'utf8').trim().split('\n')
    assert.equal(lines.length, 2); assert.match(lines[0], /first note$/u); assert.match(lines[1], /second$/u)
    assert.equal(await tools.get('notes_list').execute({}, exec), readFileSync(file, 'utf8'))
    await assert.rejects(tools.get('notes_add').execute({ text: '  ' }, exec), /text is required/u)
    await assert.rejects(tools.get('notes_add').execute({ text: 'x' }, { agent: { session: { header: {} } } }), /no workspace directory/u)
  } finally { rmSync(workspace, { recursive: true, force: true }) }
})

test('example state.host-store: RPC routes on /api persist notes atomically under the DSH home and answer the RPC envelope', async () => {
  const { apply, inject } = await import('../example-plugins/packages/state-host-store/index.js')
  // No webServer: the routes are connection's (stock DSH's connection row lacks webServer for a third-party rpc.handle, spec 044 S11).
  assert.deepEqual(inject, ['connection', 'dshHomePath'])
  const home = mkdtempSync(join(tmpdir(), 'dshhome-')); const routes = new Map()
  try {
    apply({ get: name => (name === 'dshHomePath' ? (...segments) => join(home, ...segments) : undefined), connection: { fetch: { register: route => { routes.set(route.path, route); return () => {} } } } })
    assert.deepEqual([...routes.keys()].sort(), ['/api/acryl-example-state-host/add', '/api/acryl-example-state-host/list', '/api/acryl-example-state-host/remove'])
    for (const route of routes.values()) assert.deepEqual([route.methods, route.requestBody], [['POST'], 'buffered'])
    const call = async (endpoint, payload, rpcId = `r-${endpoint}`) => {
      const response = await routes.get(`/api/acryl-example-state-host/${endpoint}`).fetch(new Request('http://127.0.0.1/', { method: 'POST', body: JSON.stringify({ type: 'client-request', rpcId, method: `acryl-example-state-host/${endpoint}`, payload }) }))
      const body = await response.json()
      assert.equal(body.type, 'server-response'); assert.equal(body.rpcId, rpcId)
      return body.result
    }
    assert.deepEqual((await call('list', {})).value.notes, [])
    const added = await call('add', { text: '  hello  ' })
    assert.equal(added.ok, true); assert.equal(added.value.notes[0].text, 'hello')
    assert.equal(JSON.parse(readFileSync(join(home, 'plugin-data', 'acryl-example-state-host', 'notes.json'), 'utf8')).length, 1)
    assert.equal((await call('add', { text: '' })).ok, false)
    assert.deepEqual((await call('remove', { id: added.value.notes[0].id })).value.notes, [])
    assert.equal((await routes.get('/api/acryl-example-state-host/list').fetch(new Request('http://127.0.0.1/', { method: 'POST', body: '{"not":"rpc"}' }))).status, 400)
  } finally { rmSync(home, { recursive: true, force: true }) }
})

test('plugin registers /reload when a commands service exists and reports an unavailable profile', async () => {
  const { apply } = await import('../index.js')
  const registered = []
  const ctx = {
    effect: fn => { const it = fn(); if (it && typeof it.next === 'function') for (let r = it.next(); !r.done; r = it.next()) { /* effect yields disposers */ } },
    provide() {}, get: () => undefined, root: {},
    inject: (names, fn) => { if (names.includes('commands')) fn({ commands: { register: def => { registered.push(def); return () => {} } } }) },
    systemPrompt: { section: () => () => {} },
  }
  try { apply(ctx) } catch { /* other seams are not under test */ }
  const reload = registered.find(d => d.name === 'reload')
  assert.ok(reload, '/reload is registered')
  // `/reload new` only reaches the handler when the command declares an argument hint; otherwise the client sends it to the model as chat.
  assert.equal(reload.input?.hint, '[new|remove-stale]', '/reload declares its arguments')
  assert.equal((await reload.handler()).kind, 'error')
})

test('publish prep: catalog metadata is enforced, the service contract is written, the dry run runs, nothing is published', async () => {
  const { preparePublish } = await import('../lib/publish.js')
  const dir = makePkg()
  writeFileSync(join(dir, 'index.js'), "export const inject = ['tools']\nexport function apply() {}\n")
  try {
    const bad = await preparePublish({ path: dir }, { pack: async () => ({ ok: true, files: 3 }) })
    assert.equal(bad.ok, false); assert.match(bad.errors.join('\n'), /acryl-package/); assert.match(bad.errors.join('\n'), /GitHub/)
    const pkg = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8'))
    writeFileSync(join(dir, 'package.json'), JSON.stringify({ ...pkg, version: '1.0.0', license: 'MIT', keywords: ['acryl-package'], repository: { type: 'git', url: 'git+https://github.com/x/y.git' } }))
    const ok = await preparePublish({ path: dir }, { pack: async () => ({ ok: true, files: 3 }) })
    assert.equal(ok.ok, true); assert.equal(ok.readyForHumanPublish, true); assert.match(ok.next, /cannot and must not publish|must not publish/)
    assert.deepEqual(ok.contract, { requires: { host: ['tools'] }, provides: { host: [] }, slots: { offers: [], fills: [] } }); assert.equal(ok.contractWritten, true)
    assert.deepEqual(JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8')).acryl, { schemaVersion: 1, artifacts: { plugins: ['./index.js'] }, requires: { host: ['tools'] }, provides: { host: [] }, slots: { offers: [], fills: [] } })
    const failed = await preparePublish({ path: dir }, { pack: async () => ({ ok: false, output: 'boom' }) })
    assert.match(failed.errors[0], /boom/)
    assert.equal((await preparePublish({ path: 'rel/dir' })).ok, false)
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

test('verify: reports the real import error, the default+named trap, and passes a good package', async () => {
  const { verifyPackage } = await import('../lib/verify.js')
  const dir = makePkg()
  try {
    writeFileSync(join(dir, 'index.js'), 'export const name = "p"; export function apply(ctx) {}')
    const good = await verifyPackage({ path: dir }); assert.equal(good.ok, true)
    writeFileSync(join(dir, 'index.js'), 'throw new Error("kaboom")')
    const broken = await verifyPackage({ path: dir })
    assert.equal(broken.ok, false); assert.equal(broken.findings[0].code, 'import-failed'); assert.match(broken.findings[0].message, /kaboom/); assert.ok(broken.docs.length > 0)
    writeFileSync(join(dir, 'index.js'), 'export const name = "p"; export default function () {}')
    assert.equal((await verifyPackage({ path: dir })).findings[0].code, 'default-with-named-metadata')
    writeFileSync(join(dir, 'index.js'), 'export const name = "p"')
    assert.equal((await verifyPackage({ path: dir })).findings[0].code, 'invalid-plugin-shape')
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

test('every pack path a skill or the docs README-referenced text names exists on disk', async () => {
  const { readdirSync, existsSync } = await import('node:fs')
  const root = resolvePackRoot()
  const missing = []
  for (const dir of readdirSync(join(root, 'skills'))) {
    const text = readFileSync(join(root, 'skills', dir, 'SKILL.md'), 'utf8')
    for (const [, rel] of text.matchAll(/\{\{pack\}\}\/([\w./-]+\.md)/gu)) if (!existsSync(join(root, rel))) missing.push(`${dir}: ${rel}`)
  }
  assert.deepEqual(missing, [])
})

test('every plugin type in the coverage matrix has a doc and an example, and every example has a header', async () => {
  const { PLUGIN_TYPES } = await import('./lib/manifest.mjs')
  const root = resolvePackRoot()
  const manifest = JSON.parse(readFileSync(join(root, 'docs/docs.json'), 'utf8'))
  const covered = new Set(manifest.examples.map(e => e.type))
  // Types with no package example, each with a doc that states why: diagnostics is a doc, packaging is a template.
  const docOnly = new Set(['diagnostics', 'packaging'])
  const missing = PLUGIN_TYPES.filter(type => !covered.has(type) && !docOnly.has(type))
  assert.deepEqual(missing, [])
  for (const example of manifest.examples) {
    const dir = join(root, 'example-plugins/packages', example.path)
    const entry = ['index.js', 'client.js', 'agent.cordis.yml'].map(f => join(dir, f)).find(f => existsSync(f))
    assert.ok(entry, `${example.id}: no entry file`)
    assert.match(readFileSync(entry, 'utf8').slice(0, 400), /Example:/u, `${example.id}: missing Example header`)
  }
})

test('generated maps exist, name the slots the examples use, and cover every surface', () => {
  const root = resolvePackRoot()
  const mount = readFileSync(join(root, 'docs/maps/mount-points.md'), 'utf8')
  for (const slot of ['conversation.session.header.actions', 'sidebar.right.pane.tab', 'desktop.main', 'plugins.item']) assert.ok(mount.includes(`\`${slot}\``), `mount-points lists ${slot}`)
  assert.match(mount, /tuiCommands/u)
  const taxonomy = readFileSync(join(root, 'docs/maps/taxonomy.md'), 'utf8')
  assert.match(taxonomy, /distinct plugin packages are composed across the three surfaces/u)
  for (const type of ['client-slot', 'tool', 'llm-adapter', 'chat-command', 'desktop-main', 'core-infrastructure']) assert.ok(taxonomy.includes(`## ${type} (`), `taxonomy has ${type}`)
})

test('hoist pattern drift: the recorded pattern is pinned once and the add is retried', async () => {
  const profile = mkdtempSync(join(tmpdir(), 'profile-')); const dir = makePkg()
  try {
    mkdirSync(join(profile, 'node_modules'), { recursive: true })
    writeFileSync(join(profile, 'node_modules', '.modules.yaml'), "layoutVersion: 5\npublicHoistPattern:\n  - '*eslint*'\n  - '*prettier*'\nregistries: {}\n")
    writeFileSync(join(profile, 'pnpm-workspace.yaml'), 'packages:\n  - .\n')
    let adds = 0
    const s = fakes()
    s.pnpm = { runPlugin: (args) => { s.calls.push(['run', ...args]); adds += 1; return adds === 1 ? handle(1, 'ERR_PNPM_PUBLIC_HOIST_PATTERN_DIFF: This modules directory was created using a different public-hoist-pattern value') : handle(0) } }
    const r = await installLocalPlugin({ path: dir }, { ...s, profileDir: profile })
    assert.equal(r.ok, true); assert.equal(adds, 2)
    const workspace = readFileSync(join(profile, 'pnpm-workspace.yaml'), 'utf8')
    assert.match(workspace, /publicHoistPattern:\n {2}- '\*eslint\*'\n {2}- '\*prettier\*'/)
    assert.equal(pinPublicHoistPattern(profile), false, 'already pinned: no second write')
    assert.equal(pinPublicHoistPattern(join(profile, 'missing')), false)
  } finally { rmSync(dir, { recursive: true, force: true }); rmSync(profile, { recursive: true, force: true }) }
})

test('a project\'s .acryl-extensions/ from before the rename is moved to .acryl-plugins/ on discovery, and an install recorded there still finds its source', () => {
  const workspace = realpathSync(mkdtempSync(join(tmpdir(), 'ws-'))); const stage = mkdtempSync(join(tmpdir(), 'stage-'))
  try {
    const old = join(workspace, '.acryl-extensions', 'my-plugin')
    const pkg = makePkg(); mkdirSync(old, { recursive: true })
    for (const f of readdirSync(pkg)) writeFileSync(join(old, f), readFileSync(join(pkg, f)))
    writeFileSync(join(old, 'index.js'), 'export function apply() {}\n')
    const staged = stagePackage(old, stage).dir
    assert.deepEqual(discoverPlugins({ workspaceDir: workspace }).map(found => found.dir), [join(workspace, '.acryl-plugins', 'my-plugin')])
    assert.equal(existsSync(join(workspace, '.acryl-extensions')), false)
    assert.equal(stagedSource(staged), join(workspace, '.acryl-plugins', 'my-plugin'))
  } finally { rmSync(workspace, { recursive: true, force: true }); rmSync(stage, { recursive: true, force: true }) }
})

test('workspace discovery finds plugin folders, and /reload installs the new ones', async () => {
  const workspace = mkdtempSync(join(tmpdir(), 'ws-')); const profile = mkdtempSync(join(tmpdir(), 'profile-'))
  try {
    const dir = join(workspace, '.acryl-plugins', 'my-plugin'); mkdirSync(dir, { recursive: true })
    const pkg = makePkg(); // a valid package elsewhere; copy its files into the workspace folder
    for (const f of ['package.json', 'cordis.patch.yml']) writeFileSync(join(dir, f), readFileSync(join(pkg, f)))
    mkdirSync(join(workspace, '.acryl-plugins', 'not-a-package'), { recursive: true })
    assert.deepEqual(discoverPlugins({ workspaceDir: workspace }).map(found => found.dir), [realpathSync(dir)])
    assert.deepEqual(discoverPlugins({ workspaceDir: 'relative/path' }), [])
    writeFileSync(join(profile, 'package.json'), JSON.stringify({ dependencies: {} }))
    const s = { ...fakes(), profileDir: profile }
    const listed = await reloadLocalPlugins(s, undefined, { workspaceDir: workspace })
    assert.equal(listed.length, 1); assert.equal(listed[0].pending, true); assert.deepEqual(s.calls, [], 'a new folder is only listed, never installed, by default')
    const results = await reloadLocalPlugins(s, undefined, { workspaceDir: workspace, installDiscovered: true })
    assert.equal(results.length, 1); assert.equal(results[0].discovered, true); assert.equal(results[0].ok, true); assert.equal(results[0].action, 'installed')
    rmSync(pkg, { recursive: true, force: true })
  } finally { rmSync(workspace, { recursive: true, force: true }); rmSync(profile, { recursive: true, force: true }) }
})

test('discovery: project and global scopes, one level deep, real-path dedupe, project wins a name clash', () => {
  const root = mkdtempSync(join(tmpdir(), 'scopes-')); const workspace = join(root, 'ws'); const globalDir = join(root, 'home', 'plugins')
  const make = (dir, name) => { mkdirSync(dir, { recursive: true }); writeFileSync(join(dir, 'package.json'), JSON.stringify({ name })) }
  try {
    make(join(workspace, '.acryl-plugins', 'notes'), 'acryl-notes')
    make(join(workspace, '.acryl-plugins', 'notes', 'helper'), 'not-an-extension')   // below an extension: never a second extension
    make(join(globalDir, 'notes-global'), 'acryl-notes')                                // same package name as the project one: shadowed
    make(join(globalDir, 'shared'), 'acryl-shared')
    symlinkSync(join(globalDir, 'shared'), join(globalDir, 'shared-link'))              // another spelling of the same folder: loaded once
    mkdirSync(join(globalDir, '.hidden')); mkdirSync(join(globalDir, 'no-manifest'))
    const found = discoverPlugins({ workspaceDir: workspace, globalDir })
    assert.deepEqual(found.map(f => [f.name, f.scope, f.shadowed]), [['acryl-notes', 'project', false], ['acryl-notes', 'global', true], ['acryl-shared', 'global', false]])
    assert.equal(found[2].dir, realpathSync(join(globalDir, 'shared')))
    assert.equal(globalPluginsDir(join('/home/u/.acryl', '.dsh')), join('/home/u/.acryl', 'plugins'))
    assert.equal(globalPluginsDir(join('/home/u/.acryl-dev', '.dsh')), join('/home/u/.acryl-dev', 'plugins'))
    assert.equal(globalPluginsDir('/custom/dsh-home'), join('/custom/dsh-home', 'plugins'))
    assert.equal(globalPluginsDir(undefined), undefined)
  } finally { rmSync(root, { recursive: true, force: true }) }
})

test('reload: source is authoritative - unchanged installs are skipped, changed ones updated, gone ones reported', async () => {
  const dir = makePkg(); const profile = mkdtempSync(join(tmpdir(), 'profile-')); const s = { ...fakes({ preinstalled: true }), profileDir: profile }
  const stageRoot = mkdtempSync(join(tmpdir(), 'stage-'))
  try {
    writeFileSync(join(dir, 'index.js'), 'export const name = "my-plugin"\nexport function apply() {}\n')
    const staged = stagePackage(dir, stageRoot)
    assert.equal(staged.ok, true, staged.reason)
    writeFileSync(join(profile, 'package.json'), JSON.stringify({ dependencies: { 'my-plugin': `file:${staged.dir}` } }))
    const [plugin] = listLocalPlugins(profile)
    assert.equal(installState(plugin, hashPackage), 'in-sync')
    const same = await reloadLocalPlugins(s)
    assert.equal(same[0].action, 'unchanged'); assert.deepEqual(s.calls, [], 'an unchanged source triggers no package-manager run')
    writeFileSync(join(dir, 'index.js'), `${readFileSync(join(dir, 'index.js'), 'utf8')}\n// edited\n`)
    assert.equal(installState(plugin, hashPackage), 'changed')
    const changed = await reloadLocalPlugins(s)
    assert.equal(changed[0].action, 'updated'); assert.ok(s.calls.length > 0)
    rmSync(dir, { recursive: true, force: true })
    assert.equal(installState(plugin, hashPackage), 'stale')
  } finally { rmSync(dir, { recursive: true, force: true }); rmSync(profile, { recursive: true, force: true }); rmSync(stageRoot, { recursive: true, force: true }) }
})

test('manifest: apiVersion and permissions are validated, and shown before a NEW extension is installed', () => {
  assert.deepEqual(checkManifest({}), [])
  assert.deepEqual(checkManifest({ acryl: { apiVersion: 1, permissions: ['shell', 'net'] } }), [])
  assert.match(checkManifest({ acryl: { apiVersion: EXTENSION_API_VERSION + 1 } })[0], /needs ACRYL plugin API version/)
  assert.match(checkManifest({ acryl: { apiVersion: 'one' } })[0], /positive integer/)
  assert.match(checkManifest({ acryl: { permissions: ['shel'] } })[0], /unknown permission "shel"/)
  assert.match(checkManifest({ acryl: { permissions: 'shell' } })[0], /must be an array/)
  assert.equal(describePermissions(undefined), 'declares no permissions (unknown)')
  assert.equal(describePermissions([]), 'requests no special permissions')
  assert.equal(describePermissions(['shell', 'net']), 'requests: shell, net')
  const dir = makePkg({ acryl: { schemaVersion: 1, artifacts: { plugins: ['./index.js'] }, apiVersion: 1, permissions: ['fs.write'] } })
  const root = mkdtempSync(join(tmpdir(), 'perm-')); const ws = join(root, 'ws'); mkdirSync(join(ws, '.acryl-plugins', 'p'), { recursive: true })
  try {
    writeFileSync(join(ws, '.acryl-plugins', 'p', 'package.json'), readFileSync(join(dir, 'package.json')))
    assert.deepEqual(discoverPlugins({ workspaceDir: ws })[0].permissions, ['fs.write'])
    assert.deepEqual(lintPackageDir(dir).permissions, ['fs.write'])
    const bad = makePkg({ acryl: { permissions: ['everything'] } })
    assert.match(lintPackageDir(bad).errors.join(' '), /unknown permission "everything"/); rmSync(bad, { recursive: true, force: true })
  } finally { rmSync(dir, { recursive: true, force: true }); rmSync(root, { recursive: true, force: true }) }
})

test('startup sync: a changed GLOBAL source is re-installed; a changed project source, a missing source and a new folder are only reported', async () => {
  const root = mkdtempSync(join(tmpdir(), 'startup-')); const globalDir = join(root, 'plugins'); const profile = join(root, 'profile'); const stageRoot = join(root, 'stage')
  mkdirSync(profile, { recursive: true }); mkdirSync(stageRoot, { recursive: true })
  const make = (dir, name) => {
    mkdirSync(dir, { recursive: true })
    writeFileSync(join(dir, 'package.json'), JSON.stringify({ name, version: '0.1.0', type: 'module', main: './index.js', exports: { '.': './index.js', './package.json': './package.json' }, dsh: { bundle: { patch: './cordis.patch.yml' } } }))
    writeFileSync(join(dir, 'cordis.patch.yml'), `- insert:\n    - id: ${name}\n      name: ${name}\n`)
    writeFileSync(join(dir, 'index.js'), `export const name = ${JSON.stringify(name)}\nexport function apply() {}\n`)
  }
  const globalSrc = join(globalDir, 'g'); const projectSrc = join(root, 'ws', '.acryl-plugins', 'p'); const goneSrc = join(root, 'gone')
  make(globalSrc, 'ext-global'); make(projectSrc, 'ext-project'); make(goneSrc, 'ext-gone'); make(join(globalDir, 'fresh'), 'ext-fresh')
  const deps = {}
  for (const [name, src] of [['ext-global', globalSrc], ['ext-project', projectSrc], ['ext-gone', goneSrc]]) deps[name] = `file:${stagePackage(src, stageRoot).dir}`
  writeFileSync(join(profile, 'package.json'), JSON.stringify({ dependencies: deps }))
  const s = { ...fakes({ preinstalled: true }), profileDir: profile }
  try {
    assert.deepEqual(await syncOnStartup(s, { globalDir }), { updated: [], installed: [], changed: [], stale: [], pending: ['ext-fresh'], failed: [], retried: [] }, 'in sync: nothing to do except list the new global folder')
    assert.deepEqual(s.calls, [])
    writeFileSync(join(globalSrc, 'index.js'), 'export const name = "ext-global"\nexport function apply() { /* v2 */ }\n')
    writeFileSync(join(projectSrc, 'index.js'), 'export const name = "ext-project"\nexport function apply() { /* v2 */ }\n')
    rmSync(goneSrc, { recursive: true, force: true })
    const summary = await syncOnStartup(s, { globalDir })
    assert.deepEqual([summary.updated, summary.changed, summary.stale, summary.pending, summary.failed], [['ext-global'], ['ext-project'], ['ext-gone'], ['ext-fresh'], []])
    assert.ok(s.calls.length > 0, 'the global extension was re-installed')
    assert.ok(!JSON.stringify(s.calls).includes('ext-project'), 'the project extension was NOT touched')
    // Inside an app (installPending) a new folder in the app's extensions is the app's own code: it is installed, not just reported.
    const inApp = await syncOnStartup(s, { globalDir, installPending: true })
    assert.deepEqual([inApp.installed, inApp.pending], [['ext-fresh'], []])
  } finally { rmSync(root, { recursive: true, force: true }) }
})

test('provenance: local, registry, git and linked installs are told apart from what the profile already records', () => {
  assert.deepEqual(['file:/x', '0.2.6', '^1.2.0', 'npm:foo@1', 'latest', 'git+https://github.com/a/b.git', 'github:a/b', 'workspace:*', 'link:../x', {}].map(originOf),
    ['local', 'registry', 'registry', 'registry', 'registry', 'git', 'git', 'linked', 'linked', 'unknown'])
  const root = mkdtempSync(join(tmpdir(), 'prov-')); const profile = join(root, 'profile'); const globalDir = join(root, 'home', 'plugins'); const stage = join(root, 'stage')
  mkdirSync(profile, { recursive: true }); mkdirSync(join(globalDir, 'g'), { recursive: true }); mkdirSync(stage, { recursive: true })
  try {
    writeFileSync(join(globalDir, 'g', 'package.json'), JSON.stringify({ name: 'ext-g', version: '0.1.0', type: 'module', main: './index.js' }))
    writeFileSync(join(globalDir, 'g', 'index.js'), 'export const name = "ext-g"\nexport function apply() {}\n')
    const staged = stagePackage(join(globalDir, 'g'), stage)
    writeFileSync(join(profile, 'package.json'), JSON.stringify({ dependencies: { 'market-plugin': '0.2.6', 'ext-g': `file:${staged.dir}`, 'from-git': 'github:a/b' } }))
    writeFileSync(join(profile, 'pnpm-lock.yaml'), ["lockfileVersion: '9.0'", '', 'importers:', '', '  .:', '    dependencies:', '      market-plugin:', '        specifier: 0.2.6', '        version: 0.2.6', '',
      'packages:', '', '  market-plugin@0.2.6:', '    resolution: {integrity: sha512-abc123==}', '    engines: {node: \'>=20\'}', ''].join('\n'))
    const lock = readLockfile(profile)
    assert.equal(lock.resolved.get('market-plugin'), '0.2.6'); assert.equal(lock.integrity.get('market-plugin@0.2.6'), 'sha512-abc123==')
    const byName = Object.fromEntries(listInstalledPlugins(profile, { globalDir }).map(p => [p.name, p]))
    assert.deepEqual([byName['market-plugin'].origin, byName['market-plugin'].version, byName['market-plugin'].integrity], ['registry', '0.2.6', 'sha512-abc123=='])
    assert.equal(byName['ext-g'].origin, 'local'); assert.equal(byName['ext-g'].scope, 'global'); assert.equal(byName['ext-g'].source, realpathSync(join(globalDir, 'g')) === join(globalDir, 'g') ? join(globalDir, 'g') : byName['ext-g'].source)
    assert.equal(byName['ext-g'].contentHash, staged.version)
    assert.equal(byName['from-git'].origin, 'git')
    // The prompt context names marketplace plugins as managed, next to the editable local ones.
    const text = describeInstalledExtensions(profile, undefined)
    assert.match(text, /ext-g/); assert.match(text, /Marketplace plugins \(managed, not editable here\): market-plugin@0.2.6/)
    assert.deepEqual(listInstalledPlugins(join(root, 'none')), [])
  } finally { rmSync(root, { recursive: true, force: true }) }
})

test('blend capture: marketplace and local plugins become rows and a lock; local sources are vendored; verify catches an edit', () => {
  const root = mkdtempSync(join(tmpdir(), 'blend-')); const profile = join(root, 'profile'); const globalDir = join(root, 'home', 'plugins'); const stage = join(root, 'stage'); const ws = join(root, 'my-app')
  const nm = join(profile, 'node_modules')
  mkdirSync(join(nm, 'market-plugin'), { recursive: true }); mkdirSync(join(globalDir, 'g'), { recursive: true }); mkdirSync(stage, { recursive: true }); mkdirSync(ws, { recursive: true })
  try {
    writeFileSync(join(nm, 'market-plugin', 'package.json'), JSON.stringify({ name: 'market-plugin', dsh: { bundle: { patch: './cordis.patch.yml' } } }))
    writeFileSync(join(nm, 'market-plugin', 'cordis.patch.yml'), "- insert:\n    - id: market-row\n      name: 'market-plugin'\n      config:\n        title: Hello\n")
    const gsrc = join(globalDir, 'g')
    writeFileSync(join(gsrc, 'package.json'), JSON.stringify({ name: 'ext-g', version: '0.3.0', type: 'module', main: './index.js', dsh: { bundle: { patch: './cordis.patch.yml' } } }))
    writeFileSync(join(gsrc, 'cordis.patch.yml'), '- insert:\n    - id: ext-g\n      name: ext-g\n')
    writeFileSync(join(gsrc, 'index.js'), 'export const name = "ext-g"\nexport function apply() {}\n')
    const staged = stagePackage(gsrc, stage)
    // The staged copy is what the profile installs; node_modules/ext-g resolves to it (a symlink in a real profile, a copy here).
    mkdirSync(join(nm, 'ext-g'), { recursive: true }); writeFileSync(join(nm, 'ext-g', 'package.json'), readFileSync(join(gsrc, 'package.json'))); writeFileSync(join(nm, 'ext-g', 'cordis.patch.yml'), readFileSync(join(gsrc, 'cordis.patch.yml')))
    writeFileSync(join(profile, 'package.json'), JSON.stringify({ dsh: { profile: { bundles: ['@deepseek-ai/dsh-base', 'market-plugin', 'ext-g'] } }, dependencies: { 'market-plugin': '1.2.0', 'ext-g': `file:${staged.dir}` } }))
    writeFileSync(join(profile, 'pnpm-lock.yaml'), ["lockfileVersion: '9.0'", '', 'importers:', '', '  .:', '    dependencies:', '      market-plugin:', '        specifier: 1.2.0', '        version: 1.2.0', '', 'packages:', '', '  market-plugin@1.2.0:', '    resolution: {integrity: sha512-zzz==}', ''].join('\n'))
    writeFileSync(join(profile, 'cordis.patch.yml'), '- id: market-row\n  config:\n    title: Overridden\n')
    const capture = captureBlend({ profileDir: profile, workspaceDir: ws, globalDir })
    assert.equal(capture.manifest.kind, 'Blueprint'); assert.equal(capture.manifest.metadata.id, 'local.my-app')
    assert.deepEqual(capture.manifest.spec.rows.map(r => [r.id, r.name]), [['market-row', 'market-plugin'], ['ext-g', 'ext-g']])
    assert.deepEqual(capture.manifest.spec.overrides, [{ id: 'market-row', config: { title: 'Overridden' } }])
    assert.deepEqual(capture.lock.modules.map(m => [m.name, m.origin, m.version]), [['ext-g', 'local', '0.3.0'], ['market-plugin', 'registry', '1.2.0']])
    assert.equal(capture.lock.modules[1].digest, 'sha512-zzz=='); assert.match(capture.lock.modules[0].digest, /^sha256:[0-9a-f]{64}$/u)
    assert.equal(captureBlend({ profileDir: profile, workspaceDir: ws, globalDir, lineage: { blueprint: 'acryl.blank', blueprintVersion: '0.1.0' } }).manifest.kind, 'Blend')
    assert.equal(captureBlend({ profileDir: profile, workspaceDir: ws, globalDir }).lockText, capture.lockText, 'the lock is deterministic')
    const out = join(ws, '.acryl', 'blend')
    writeBlend(capture, out)
    assert.equal(existsSync(join(out, 'plugins', 'ext-g', 'index.js')), true)
    assert.deepEqual(verifyBlend(out), { ok: true, problems: [], checked: 2 })
    writeFileSync(join(out, 'plugins', 'ext-g', 'index.js'), 'export const name = "tampered"\n')
    assert.match(verifyBlend(out).problems[0], /differs from the locked digest/)
    writeFileSync(join(out, 'blend.yaml'), `${readFileSync(join(out, 'blend.yaml'), 'utf8')}# edited\n`)
    assert.ok(verifyBlend(out).problems.some(p => /blend\.yaml changed/u.test(p)))
    assert.equal(readBundleRows(profile, 'not-installed').rows.length, 0)
  } finally { rmSync(root, { recursive: true, force: true }) }
})

test('blend apply: verifies first, installs local modules from the vendored source, checks registry integrity, never overwrites', async () => {
  const root = mkdtempSync(join(tmpdir(), 'apply-')); const ws = join(root, 'ws'); const blendDir = join(ws, '.acryl', 'blend'); const profile = join(root, 'profile')
  mkdirSync(join(blendDir, 'plugins', 'ext-a'), { recursive: true }); mkdirSync(profile, { recursive: true }); mkdirSync(join(ws, '.acryl-plugins'), { recursive: true })
  try {
    const src = join(blendDir, 'plugins', 'ext-a')
    writeFileSync(join(src, 'package.json'), JSON.stringify({ name: 'ext-a', version: '0.1.0', type: 'module', main: './index.js', exports: { '.': './index.js', './package.json': './package.json' }, dsh: { bundle: { patch: './cordis.patch.yml' } }, acryl: { apiVersion: 1, permissions: ['shell'] } }))
    writeFileSync(join(src, 'cordis.patch.yml'), '- insert:\n    - id: ext-a\n      name: ext-a\n'); writeFileSync(join(src, 'index.js'), 'export const name = "ext-a"\nexport function apply() {}\n')
    const digest = `sha256:${hashPackage(src, 64)}`
    const manifestText = 'apiVersion: blends.acryl.dev/v1alpha1\nkind: Blueprint\n'
    const { createHash } = await import('node:crypto')
    const lock = { formatVersion: 2, origin: { id: 'local.x', kind: 'Blueprint', version: '0.1.0', digest: createHash('sha256').update(manifestText).digest('hex') }, rows: [],
      modules: [{ name: 'ext-a', origin: 'local', version: '0.1.0', digest, source: 'plugins/ext-a' }, { name: 'market-b', origin: 'registry', version: '2.0.0', digest: 'sha512-good==' }, { name: 'git-c', origin: 'git', spec: 'github:a/c' }] }
    writeFileSync(join(blendDir, 'blend.yaml'), manifestText); writeFileSync(join(blendDir, 'blend.lock.json'), JSON.stringify(lock))
    writeFileSync(join(profile, 'package.json'), JSON.stringify({ dependencies: {} }))
    const writeLock = integrity => writeFileSync(join(profile, 'pnpm-lock.yaml'), ["lockfileVersion: '9.0'", '', 'importers:', '', '  .:', '    dependencies:', '      market-b:', '        specifier: 2.0.0', '        version: 2.0.0', '', 'packages:', '', '  market-b@2.0.0:', `    resolution: {integrity: ${integrity}}`, ''].join('\n'))

    // a Blend that no longer matches its lock installs nothing
    writeFileSync(join(src, 'index.js'), '// edited\n')
    const stale = await applyBlend(blendDir, { ...fakes(), profileDir: profile }, { workspaceDir: ws })
    assert.equal(stale.ok, false); assert.match(stale.problems.join(' '), /differs from the locked digest/)
    writeFileSync(join(src, 'index.js'), 'export const name = "ext-a"\nexport function apply() {}\n')

    writeLock('sha512-good==')
    const s = { ...fakes(), profileDir: profile }
    const applied = await applyBlend(blendDir, s, { workspaceDir: ws })
    const by = Object.fromEntries(applied.results.map(r => [r.name, r]))
    assert.equal(by['ext-a'].status, 'installed'); assert.equal(by['ext-a'].permissions, 'requests: shell')
    assert.equal(existsSync(join(ws, '.acryl-plugins', 'ext-a', 'index.js')), true, 'the vendored source was placed in the project extension scope')
    assert.equal(by['market-b'].status, 'installed'); assert.equal(by['git-c'].status, 'skipped'); assert.equal(applied.ok, true)
    assert.ok(s.calls.some(c => c.join(' ') === 'run add market-b@2.0.0'))

    // an integrity mismatch undoes the install and fails the apply
    writeLock('sha512-evil=='); const t = { ...fakes(), profileDir: profile }
    const bad = await applyBlend(blendDir, t, { workspaceDir: ws })
    const badB = bad.results.find(r => r.name === 'market-b')
    assert.equal(badB.status, 'failed'); assert.match(badB.detail, /integrity mismatch/); assert.equal(bad.ok, false)
    assert.ok(t.calls.some(c => c.join(' ') === 'run remove market-b'), 'the mismatching install was removed')

    // a same-named folder with different content is never overwritten
    writeFileSync(join(ws, '.acryl-plugins', 'ext-a', 'index.js'), '// my own edit\n')
    const conflict = await applyBlend(blendDir, { ...fakes(), profileDir: profile }, { workspaceDir: ws })
    assert.equal(conflict.results.find(r => r.name === 'ext-a').status, 'conflict'); assert.equal(readFileSync(join(ws, '.acryl-plugins', 'ext-a', 'index.js'), 'utf8'), '// my own edit\n')
  } finally { rmSync(root, { recursive: true, force: true }) }
})

test('blend: a plugin pulled through the plugin hub is recorded by its source and sha512, and restoring pulls it again (spec 036 T026)', async () => {
  // The real shape, read from a live Web run: `/plugin pull github:...` stores the tarball and the profile installs it as `file:<store>/<name>/<version>.tgz`.
  const root = mkdtempSync(join(tmpdir(), 'pulled-')); const profile = join(root, 'profile'); const store = join(root, 'home', 'plugins', '.store'); const ws = join(root, 'ws')
  const nm = join(profile, 'node_modules', 'quick-notes')
  mkdirSync(join(store, 'quick-notes'), { recursive: true }); mkdirSync(nm, { recursive: true }); mkdirSync(ws, { recursive: true })
  try {
    const tarball = join(store, 'quick-notes', '0.3.0.tgz')
    writeFileSync(tarball, 'not read by the capture')
    writeFileSync(join(store, 'index.json'), JSON.stringify({ formatVersion: 1, plugins: { 'quick-notes': { '0.3.0': { integrity: 'sha512-abc==', storedAt: '2026-10-19T00:00:00.000Z', from: 'github:someone/quick-notes@0.3.0' } } } }))
    writeFileSync(join(nm, 'package.json'), JSON.stringify({ name: 'quick-notes', version: '0.3.0', dsh: { bundle: { patch: './cordis.patch.yml' } } }))
    writeFileSync(join(nm, 'cordis.patch.yml'), '- insert:\n    - id: quick-notes\n      name: quick-notes\n')
    writeFileSync(join(profile, 'package.json'), JSON.stringify({ dsh: { profile: { bundles: ['@deepseek-ai/dsh-base', 'quick-notes'] } }, dependencies: { 'quick-notes': `file:${tarball}`, 'not-stored': `file:${join(root, 'elsewhere', 'x.tgz')}` } }))

    const byName = Object.fromEntries(listInstalledPlugins(profile).map(p => [p.name, p]))
    assert.deepEqual(byName['quick-notes'], { name: 'quick-notes', origin: 'pulled', spec: `file:${tarball}`, version: '0.3.0', from: 'github:someone/quick-notes@0.3.0', integrity: 'sha512-abc==' })
    assert.equal(byName['not-stored'].origin, 'local', 'a tarball outside the plugin store stays a local install')

    const capture = captureBlend({ profileDir: profile, workspaceDir: ws })
    assert.deepEqual(capture.notes, [])
    assert.equal(capture.lock.formatVersion, 3); assert.deepEqual(capture.lock.parameters, {})
    assert.deepEqual(Object.keys(capture.lock), ['formatVersion', 'generator', 'origin', 'parameters', 'rows', 'modules'])
    assert.deepEqual(capture.lock.modules, [{ name: 'quick-notes', origin: 'pulled', version: '0.3.0', spec: 'github:someone/quick-notes@0.3.0', digest: 'sha512-abc==' }])
    const out = join(ws, '.acryl', 'blend')
    writeBlend(capture, out)
    assert.deepEqual(verifyBlend(out), { ok: true, problems: [], checked: 1 })

    // Restoring on a machine without it: pulled again from the locked source and refused unless the sha512 matches.
    const fresh = join(root, 'fresh'); mkdirSync(fresh, { recursive: true }); writeFileSync(join(fresh, 'package.json'), JSON.stringify({ dependencies: {} }))
    const pulls = []
    const hub = { pull: async (source, options) => { pulls.push([source, options]); return { status: 'installed' } } }
    const restored = await applyBlend(out, { ...fakes(), profileDir: fresh, pluginHub: hub }, { workspaceDir: ws })
    assert.deepEqual(restored.results, [{ name: 'quick-notes', origin: 'pulled', status: 'installed' }]); assert.equal(restored.ok, true)
    assert.deepEqual(pulls, [['github:someone/quick-notes@0.3.0', { expectIntegrity: 'sha512-abc==' }]])
    // Already installed at the locked version and digest: left alone.
    const again = await applyBlend(out, { ...fakes(), profileDir: profile, pluginHub: hub }, { workspaceDir: ws })
    assert.equal(again.results[0].status, 'unchanged'); assert.equal(pulls.length, 1)
    // A refused pull (a different tarball) and an app without the hub both fail the restore, with the reason.
    const refused = await applyBlend(out, { ...fakes(), profileDir: fresh, pluginHub: { pull: async () => ({ status: 'refused', reason: 'integrity mismatch' }) } }, { workspaceDir: ws })
    assert.deepEqual([refused.ok, refused.results[0].status, refused.results[0].detail], [false, 'failed', 'integrity mismatch'])
    // DSH's installer often answers restart-required: installed, loading on the next start (what a live restore showed).
    const later = await applyBlend(out, { ...fakes(), profileDir: fresh, pluginHub: { pull: async () => ({ status: 'restart-required' }) } }, { workspaceDir: ws })
    assert.deepEqual([later.ok, later.results[0]], [true, { name: 'quick-notes', origin: 'pulled', status: 'installed', detail: 'restart the app to load it' }])
    const noHub = await applyBlend(out, { ...fakes(), profileDir: fresh }, { workspaceDir: ws })
    assert.match(noHub.results[0].detail, /no plugin hub/u)
  } finally { rmSync(root, { recursive: true, force: true }) }
})

test('ledger: append-only JSONL with a hash chain; tampering is detected; nothing is written for a workspace that tracks no Blend', async () => {
  const root = mkdtempSync(join(tmpdir(), 'ledger-')); const ws = join(root, 'ws'); const dir = join(ws, '.acryl', 'blend')
  mkdirSync(ws, { recursive: true })
  try {
    // an untracked workspace: the recorder does nothing and never throws
    const record = ledgerRecorder(ws, 'agent'); record({ kind: 'installed', module: 'x' })
    assert.equal(trackedBlendDir(ws), undefined); assert.equal(existsSync(join(ws, '.acryl')), false)
    mkdirSync(dir, { recursive: true }); writeFileSync(join(dir, 'blend.yaml'), 'kind: Blueprint\n')
    assert.equal(trackedBlendDir(ws), dir)
    record({ kind: 'installed', module: 'a', version: '1.0.0' }); record({ kind: 'updated', module: 'a', version: '1.1.0' }); appendLedger(dir, { actor: 'human', kind: 'removed', module: 'a' })
    const entries = readLedger(dir)
    assert.deepEqual(entries.map(e => [e.actor, e.kind, e.module]), [['agent', 'installed', 'a'], ['agent', 'updated', 'a'], ['human', 'removed', 'a']])
    assert.equal(entries[0].prev, null); assert.match(entries[1].prev, /^[0-9a-f]{64}$/u)
    assert.deepEqual(verifyLedger(dir), { ok: true, problems: [], entries: 3 })
    // editing a middle line, or dropping a line, breaks the chain at the following line
    const file = join(dir, 'ledger.jsonl'); const original = readFileSync(file, 'utf8'); const lines = original.trim().split('\n')
    writeFileSync(file, `${[lines[0], lines[1].replace('1.1.0', '9.9.9'), lines[2]].join('\n')}\n`)
    assert.match(verifyLedger(dir).problems[0], /line 3 does not follow line 2/)
    writeFileSync(file, `${[lines[0], lines[2]].join('\n')}\n`)
    assert.match(verifyLedger(dir).problems[0], /line 2 does not follow line 1/)
    writeFileSync(file, `${original}not json\n`)
    assert.ok(verifyLedger(dir).problems.some(p => /not valid JSON/u.test(p)))
    assert.equal(readLedger(dir).at(-1).invalid, 'not json')
  } finally { rmSync(root, { recursive: true, force: true }) }
})

test('install and remove report to the recorder: a successful install carries its version and content digest', async () => {
  const dir = makePkg(); const recorded = []
  try {
    writeFileSync(join(dir, 'index.js'), 'export const name = "my-plugin"\nexport function apply() {}\n')
    const s = { ...fakes(), record: entry => recorded.push(entry) }
    assert.equal((await installLocalPlugin({ path: dir }, s)).ok, true)
    assert.equal(recorded[0].kind, 'installed'); assert.equal(recorded[0].module, 'my-plugin'); assert.equal(recorded[0].version, '0.1.0'); assert.match(recorded[0].digest, /^sha256:[0-9a-f]{64}$/u)
    assert.equal((await removeLocalPlugin({ package: 'my-plugin' }, s)).ok, true)
    assert.deepEqual(recorded[1], { kind: 'removed', module: 'my-plugin' })
    const failing = { ...fakes({ addExit: 1 }), record: entry => recorded.push(entry) }
    await installLocalPlugin({ path: dir }, failing)
    assert.equal(recorded.length, 2, 'a failed install records nothing')
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

test('the live extensions context lists installed plugins with their live status, and is empty when there are none', () => {
  const profile = mkdtempSync(join(tmpdir(), 'profile-'))
  try {
    assert.equal(describeInstalledExtensions(profile, undefined), '')
    assert.equal(describeInstalledExtensions(undefined, undefined), '')
    writeFileSync(join(profile, 'package.json'), JSON.stringify({ dependencies: { a: 'file:/src/a', b: '^1.0.0' } }))
    const text = describeInstalledExtensions(profile, { statusOf: name => (name === 'a' ? 'active' : undefined) })
    assert.match(text, /- a \(active\) source: \/src\/a/)
    assert.doesNotMatch(text, /- b/)
  } finally { rmSync(profile, { recursive: true, force: true }) }
})

test('staging: the author package is copied twice (root and versioned), the entry becomes a wrapper, the source is untouched', () => {
  const src = mkdtempSync(join(tmpdir(), 'src-')); const root = mkdtempSync(join(tmpdir(), 'stage-'))
  try {
    writeFileSync(join(src, 'package.json'), JSON.stringify({ name: 'my-plugin', version: '1.0.0', type: 'module', main: './index.js', files: ['index.js'], dsh: { bundle: { patch: './cordis.patch.yml' } } }))
    writeFileSync(join(src, 'index.js'), 'export const name = "my-plugin"\nexport function apply() {}\n')
    writeFileSync(join(src, 'helper.js'), 'export const x = 1\n'); writeFileSync(join(src, 'client.js'), '// client')
    const before = readFileSync(join(src, 'index.js'), 'utf8')
    const staged = stagePackage(src, root)
    assert.equal(staged.ok, true)
    assert.match(staged.dir, /my-plugin@\d+$/)
    const versionDir = join(staged.dir, staged.versionDir)
    assert.ok(staged.versionDir.startsWith(VERSION_DIR_PREFIX))
    assert.equal(readFileSync(join(versionDir, 'index.js'), 'utf8'), before, 'the versioned copy is the author code')
    assert.ok(readFileSync(join(staged.dir, 'index.js'), 'utf8').includes('Generated by ACRYL'), 'the root entry is the wrapper')
    assert.equal(readFileSync(join(src, 'index.js'), 'utf8'), before, 'the source folder is never modified')
    assert.equal(JSON.parse(readFileSync(join(staged.dir, 'package.json'), 'utf8')).files, undefined, '"files" is dropped so the versioned copy ships')
    assert.equal(stagedSource(staged.dir), src)
    assert.equal(hashPackage(src), staged.version)
    // A second stage is a NEW path (pnpm skips an unchanged file: path) and the older ones can be pruned.
    const again = stagePackage(src, root)
    assert.notEqual(again.dir, staged.dir)
    assert.equal(pruneOldStages(root, 'my-plugin', again.dir), 1)
    // Pruning old versions inside an installed copy keeps only the newest.
    mkdirSync(join(again.dir, `${VERSION_DIR_PREFIX}000000000000001-old`))
    assert.equal(pruneOldVersions(again.dir, again.versionDir), 1)
  } finally { rmSync(src, { recursive: true, force: true }); rmSync(root, { recursive: true, force: true }) }
})

test('staging wraps an entry below the package root named by conditional exports, and the wrapper loads the author code', async () => {
  const src = mkdtempSync(join(tmpdir(), 'src-')); const root = mkdtempSync(join(tmpdir(), 'stage-'))
  try {
    writeFileSync(join(src, 'package.json'), JSON.stringify({ name: 'deep-entry', version: '1.0.0', type: 'module', main: 'lib/index.js', exports: { '.': { types: './lib/types/index.d.ts', default: './lib/index.js' }, './package.json': './package.json' } }))
    mkdirSync(join(src, 'lib'))
    writeFileSync(join(src, 'lib', 'index.js'), 'export const name = "deep-entry"\nexport function apply() { return "applied" }\n')
    assert.equal(entryOf(JSON.parse(readFileSync(join(src, 'package.json'), 'utf8'))), 'lib/index.js')
    const staged = stagePackage(src, root)
    assert.equal(staged.ok, true)
    const wrapper = await import(pathToFileURL(join(staged.dir, 'lib', 'index.js')).href)
    assert.equal(wrapper.name, 'deep-entry')
    assert.equal(await wrapper.apply({}, {}), 'applied')
    assert.equal(entryOf({ type: 'module', exports: { '.': { import: './a.js', require: './a.cjs' } } }), 'a.js')
    assert.equal(entryOf({ type: 'module', exports: { '.': { node: { import: './n.js' }, default: './d.js' } } }), 'n.js')
  } finally { rmSync(src, { recursive: true, force: true }); rmSync(root, { recursive: true, force: true }) }
})

test('staging declines what it cannot wrap, with a reason', () => {
  const src = mkdtempSync(join(tmpdir(), 'src-')); const root = mkdtempSync(join(tmpdir(), 'stage-'))
  try {
    writeFileSync(join(src, 'package.json'), JSON.stringify({ name: 'cjs', version: '1.0.0', main: './index.js' }))
    writeFileSync(join(src, 'index.js'), 'module.exports = {}')
    const r = stagePackage(src, root)
    assert.equal(r.ok, false); assert.match(r.reason, /ES module/)
    assert.equal(entryOf({ type: 'module', exports: { '.': './x.js' } }), 'x.js')
    assert.equal(entryOf({ main: './y.mjs' }), 'y.mjs')
    assert.equal(entryOf({ main: './z.js' }), undefined)
  } finally { rmSync(src, { recursive: true, force: true }); rmSync(root, { recursive: true, force: true }) }
})

test('lookup routes a topic to docs and examples with absolute paths, and reports no match honestly', async () => {
  const { lookupExtensionDocs } = await import('../lib/lookup.js')
  const root = resolvePackRoot()
  const manifest = JSON.parse(readFileSync(join(root, 'docs/docs.json'), 'utf8'))
  const tab = lookupExtensionDocs('add a sidebar tab', manifest, root)
  assert.equal(tab.ok, true)
  assert.ok(tab.docs.some(d => d.id === 'extending.client-slot'), 'sidebar tab routes to the client-slot doc')
  assert.ok(tab.examples.some(e => e.id === 'client-slot.sidebar-tab'), 'and to the sidebar-tab example')
  for (const d of tab.docs) assert.ok(existsSync(d.path), `${d.path} exists`)
  for (const e of tab.examples) assert.ok(existsSync(e.path), `${e.path} exists`)
  assert.ok(lookupExtensionDocs('change the accent color and font', manifest, root).docs.some(d => d.id === 'extending.ui-theme'))
  assert.ok(lookupExtensionDocs('hook the prompt', manifest, root).docs.some(d => d.id === 'extending.event-hook'))
  const nothing = lookupExtensionDocs('zzzz qqqq', manifest, root)
  assert.equal(nothing.docs[0].id, 'start.this-runtime'); assert.ok(nothing.note)
  assert.equal(lookupExtensionDocs('the a', manifest, root).ok, false)
})

test('previousStagedDir finds the running staged copy whatever slashes pnpm wrote, and never a path outside the stage root', () => {
  const profile = mkdtempSync(join(tmpdir(), 'acryl-prev-'))
  const stageRoot = join(profile, '.acryl-staged')
  const staged = join(stageRoot, 'probe@1')
  mkdirSync(staged, { recursive: true }); writeFileSync(join(staged, 'package.json'), '{}')
  const outside = join(profile, 'elsewhere'); mkdirSync(outside, { recursive: true }); writeFileSync(join(outside, 'package.json'), '{}')
  const spec = value => writeFileSync(join(profile, 'package.json'), JSON.stringify({ dependencies: { probe: value } }))
  try {
    spec(`file:${staged}`); assert.equal(previousStagedDir(profile, 'probe', stageRoot), staged)
    // pnpm writes forward slashes on Windows; the lookup compares resolved paths, so the spelling cannot hide the copy.
    spec(`file:${staged.split(sep).join('/')}`); assert.equal(previousStagedDir(profile, 'probe', stageRoot), staged)
    spec(`file:${outside}`); assert.equal(previousStagedDir(profile, 'probe', stageRoot), undefined)
    spec(`file:${join(stageRoot, '..', 'elsewhere')}`); assert.equal(previousStagedDir(profile, 'probe', stageRoot), undefined)
    spec(`file:${stageRoot}`); assert.equal(previousStagedDir(profile, 'probe', stageRoot), undefined)
    spec('^1.0.0'); assert.equal(previousStagedDir(profile, 'probe', stageRoot), undefined)
  } finally { rmSync(profile, { recursive: true, force: true }) }
})

test('startup-settled route: the Host API admission first, then 204 once the pass settles, and a page that leaves releases the hold at once', async () => {
  const { startupRoutes, STARTUP_PATH, STARTUP_HOLD_LIMIT_MS } = await import('../index.js')
  const ask = (app, init = {}) => app.fetch(new Request(`http://127.0.0.1:3290${STARTUP_PATH}`, init))
  const scope = connection => ({ get: name => (name === 'connection' ? connection : undefined) })

  // Settled: reload. No connection on this host: no admission to pass.
  const settledAnswer = await ask(startupRoutes(Promise.resolve({ status: 'done', lines: [] }), scope(undefined)))
  assert.equal(settledAnswer.status, 204)
  assert.equal(settledAnswer.headers.get('cache-control'), 'no-store')

  // Refused like the Host API, before any hold; the admission sees the request's headers.
  const seen = []
  const refusing = { admit: request => { seen.push(request.headers.get('origin')); return { rejection: 401 } } }
  assert.equal((await ask(startupRoutes(new Promise(() => {}), scope(refusing)), { headers: { origin: 'http://evil.test' } })).status, 401)
  assert.deepEqual(seen, ['http://evil.test'])

  // Still running, and the page goes away: the hold ends with the request, long before its limit.
  const leaving = new AbortController()
  const started = Date.now()
  const pending = ask(startupRoutes(new Promise(() => {}), scope({ admit: () => ({ peer: {} }) })), { signal: leaving.signal })
  setTimeout(() => leaving.abort(), 20)
  assert.equal((await pending).status, 503)
  assert.ok(Date.now() - started < STARTUP_HOLD_LIMIT_MS / 10, 'the hold outlived the page')
})

test('startup hold script: holds the client boot, reloads on 204, boots as served on any other answer or a network error', async () => {
  const { startupHoldScript, STARTUP_PATH } = await import('../index.js')
  const { runInNewContext } = await import('node:vm')
  const run = async (answer) => {
    const seen = { reloads: 0, fetched: [] }
    const page = {
      Promise,
      fetch: (url, init) => { seen.fetched.push([url, init]); return answer() },
      location: { reload: () => { seen.reloads += 1 } },
    }
    page.globalThis = page
    runInNewContext(startupHoldScript(STARTUP_PATH), page)
    // The served tail script settles the deferred it finds (`??=`): with the hold installed that resolve does nothing.
    runInNewContext('(globalThis.__DSH_BOOT_READY__ ??= Promise.withResolvers()).resolve()', page)
    const booted = await Promise.race([page.__DSH_BOOT_READY__.promise.then(() => true), new Promise(resolve => setTimeout(() => resolve(false), 50))])
    return { ...seen, booted }
  }
  const settled = await run(() => Promise.resolve({ status: 204 }))
  // JSON: the init object comes from the page's realm, with that realm's Object prototype.
  assert.deepEqual(JSON.parse(JSON.stringify(settled)), { reloads: 1, fetched: [[STARTUP_PATH, { cache: 'no-store', credentials: 'same-origin' }]], booted: false })
  const timedOut = await run(() => Promise.resolve({ status: 503 }))
  assert.equal(timedOut.reloads, 0)
  assert.equal(timedOut.booted, true)
  const offline = await run(() => Promise.reject(new Error('network')))
  assert.equal(offline.reloads, 0)
  assert.equal(offline.booted, true)
})

test('startup sync: an app plugin whose install fails at a machine stage is tried once more; one failing its check is not', async () => {
  const root = mkdtempSync(join(tmpdir(), 'startup-retry-')); const globalDir = join(root, 'plugins'); const profile = join(root, 'profile')
  mkdirSync(profile, { recursive: true })
  writeFileSync(join(profile, 'package.json'), JSON.stringify({ dependencies: {} }))
  const plugin = (name, over = {}) => {
    const dir = join(globalDir, name)
    mkdirSync(dir, { recursive: true })
    writeFileSync(join(dir, 'package.json'), JSON.stringify({ name, version: '0.1.0', type: 'module', main: './index.js', exports: { '.': './index.js', './package.json': './package.json' }, dsh: { bundle: { patch: './cordis.patch.yml' } }, ...over }))
    writeFileSync(join(dir, 'cordis.patch.yml'), `- insert:\n    - id: ${name}\n      name: ${name}\n`)
    writeFileSync(join(dir, 'index.js'), `export const name = ${JSON.stringify(name)}\nexport function apply() {}\n`)
  }
  // pnpm answers each `add` with the next exit code in the list, then 0.
  const services = (exits) => {
    const s = { ...fakes(), profileDir: profile }
    s.pnpm = { runPlugin: args => { s.calls.push(['run', ...args]); const exit = args[0] === 'add' ? (exits.shift() ?? 0) : 0; return handle(exit, exit ? 'EBUSY: resource busy or locked' : '') } }
    return s
  }
  const adds = s => s.calls.filter(call => call[1] === 'add').length
  try {
    plugin('ext-flaky')
    const once = services([1])
    const recovered = await syncOnStartup(once, { globalDir, installPending: true })
    assert.deepEqual([recovered.installed, recovered.failed], [['ext-flaky'], []])
    assert.equal(recovered.retried.length, 1)
    assert.equal(recovered.retried[0].name, 'ext-flaky')
    assert.match(recovered.retried[0].error, /EBUSY/)
    assert.equal(adds(once), 2)

    rmSync(join(profile, 'node_modules'), { recursive: true, force: true })
    writeFileSync(join(profile, 'package.json'), JSON.stringify({ dependencies: {} }))
    const twice = services([1, 1])
    const failed = await syncOnStartup(twice, { globalDir, installPending: true })
    assert.deepEqual([failed.installed, failed.retried], [[], []])
    assert.equal(failed.failed.length, 1)
    assert.match(failed.failed[0].error, /EBUSY.*\(twice\)$/)
    assert.equal(adds(twice), 2, 'one retry, not more')

    rmSync(join(globalDir, 'ext-flaky'), { recursive: true, force: true })
    plugin('ext-unlinted', { dsh: undefined })
    const checked = services([])
    const refused = await syncOnStartup(checked, { globalDir, installPending: true })
    assert.deepEqual([refused.installed, refused.retried, refused.failed.map(f => f.name)], [[], [], ['ext-unlinted']])
    assert.deepEqual(checked.calls, [], 'a plugin that fails its check is not installed, and not tried again')
  } finally { rmSync(root, { recursive: true, force: true }) }
})

test('required framework modules: an acrylblends module is mounted through live.requireModules for its plugin, all in one call, and its failure is reported (spec 049 T001)', async () => {
  const profileDir = mkdtempSync(join(tmpdir(), 'acryl-required-live-'))
  try {
    writeFileSync(join(profileDir, 'package.json'), JSON.stringify({ dsh: { profile: { bundles: [] } } }))
    const modules = {
      '@acryldev/state': { module: '@acryldev/blends/cordis/state', packageName: '@acryldev/blends', mounted: false },
      '@acryldev/blends/cordis/router': { module: '@acryldev/blends/cordis/router', packageName: '@acryldev/blends', mounted: true },
    }
    const required = []
    let fail = false
    const services = {
      profileDir,
      acrylFrameworkPackages: { materialize: () => {}, describe: name => modules[name] },
      live: { statusOf: () => undefined, activate: async () => {}, requireModules: async (owner, list) => { required.push([owner, list]); if (fail) throw new Error('state-failed-3') } },
    }
    assert.deepEqual(await materializeRequiredAcrylPackages(services, Object.keys(modules), undefined, 'my-plugin'), { errors: [] })
    // Today's names, the mounted one included: the controller uses a mounted row as it is and owns only what it inserts.
    assert.deepEqual(required, [['my-plugin', ['@acryldev/blends/cordis/state', '@acryldev/blends/cordis/router']]])
    fail = true
    const failed = await materializeRequiredAcrylPackages(services, ['@acryldev/state'], undefined, 'my-plugin')
    assert.equal(failed.errors.length, 1)
    assert.match(failed.errors[0], /could not start what my-plugin needs: state-failed-3/)
  } finally {
    rmSync(profileDir, { recursive: true, force: true })
  }
})

test('removing a plugin releases the module rows it owned, after the plugin itself stopped (spec 049 T001)', async () => {
  const calls = []
  const services = {
    cwd: tmpdir(),
    pnpm: { runPlugin: (args) => { calls.push(['pnpm', ...args]); return { done: Promise.resolve({ exitCode: 0 }), stdout: null, stderr: null } } },
    live: { deactivate: async name => { calls.push(['deactivate', name]) }, requireModules: async (owner, list) => { calls.push(['requireModules', owner, list]) } },
  }
  assert.equal((await removeLocalPlugin({ package: 'my-plugin' }, services)).ok, true)
  assert.deepEqual(calls, [['deactivate', 'my-plugin'], ['requireModules', 'my-plugin', []], ['pnpm', 'remove', 'my-plugin']])
})

test('required framework modules: a package is linked, registered and started; a mounted acrylblends module is only linked; an unmounted one is refused with what to do', async () => {
  const profileDir = mkdtempSync(join(tmpdir(), 'acryl-required-'))
  try {
    writeFileSync(join(profileDir, 'package.json'), JSON.stringify({ dsh: { profile: { bundles: [] } } }))
    const linked = []
    const started = []
    const modules = {
      '@acryldev/router': { module: '@acryldev/blends/cordis/router', packageName: '@acryldev/blends', mounted: true },
      '@acryldev/blends/cordis/db': { module: '@acryldev/blends/cordis/db', packageName: '@acryldev/blends', mounted: false },
      '@acryldev/app-shell': { module: '@acryldev/app-shell', packageName: '@acryldev/app-shell', mounted: false },
    }
    const services = {
      profileDir,
      acrylFrameworkPackages: { materialize: (_dir, name) => { linked.push(name) }, describe: name => modules[name] },
      live: { statusOf: () => undefined, activate: async (name) => { started.push(name) } },
    }
    const result = await materializeRequiredAcrylPackages(services, Object.keys(modules))
    assert.deepEqual(linked, ['@acryldev/blends/cordis/router', '@acryldev/blends/cordis/db', '@acryldev/app-shell'])
    assert.deepEqual(started, ['@acryldev/app-shell'])
    // Only a package is a bundle: the profile's bundle list never names a module inside a package.
    assert.deepEqual(JSON.parse(readFileSync(join(profileDir, 'package.json'), 'utf8')).dsh.profile.bundles, ['@acryldev/app-shell'])
    assert.equal(result.errors.length, 1)
    assert.match(result.errors[0], /"@acryldev\/blends\/cordis\/db" is not mounted in this app .* plugins\/ folder, and it mounts at the next start/)
  } finally {
    rmSync(profileDir, { recursive: true, force: true })
  }
})
