import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, test } from 'vitest'
import { parse } from 'yaml'
import { OMIT_PLACEHOLDER, OMITTED_PACKAGES } from '../src/frame-omit.ts'
import {
  AGENT_PRESET_ID,
  AGENT_PRESET_ROWS,
  applyIdeProfile,
  CLIENT_ROWS,
  DRIVER_ROWS,
  FRAME_PACKAGES,
  ideProfilePlan,
  LAZY_CLIENT_ROW_IDS,
  LAZY_CLIENT_ROWS,
  ownedOf,
  planIdeProfileWrite,
  profileNameFor,
} from '../src/ide-profile.ts'
import { FRAME_MCP_CLIENT_VERSION, FRAME_MCP_SERVER_VERSION } from '../src/pnpm-settings.ts'

const cleanups: Array<() => void> = []
afterEach(() => {
  for (const step of cleanups.splice(0).reverse()) step()
})

function folder(): string {
  const dir = mkdtempSync(join(tmpdir(), 'ide-profile-'))
  cleanups.push(() => rmSync(dir, { recursive: true, force: true }))
  return dir
}

const SPECS: Record<string, string> = Object.fromEntries(
  FRAME_PACKAGES.map((entry) => [
    entry.row ?? entry.name,
    `file:../${entry.name.replaceAll('/', '-')}`,
  ]),
)
const input = {
  appName: 'My App',
  dshVersion: '0.3.0-rc.4',
  frameworkVersion: '^1.0.10',
  spec: (name: string) => SPECS[name],
}

test('one profile per app, named from the app and safe for a DSH profile', () => {
  assert.equal(profileNameFor('My App'), 'acrylblends-my-app')
  assert.equal(profileNameFor('notes'), 'acrylblends-notes')
  assert.notEqual(profileNameFor('a'), profileNameFor('b'))
  assert.match(
    ideProfilePlan(input).packageJson,
    /"dev": "node --import \.\/plugins\/node-server\/src\/register\.ts scripts\/ide-host\.mjs"/u,
  )
})

test("the frame's row is told the app's page, and the IDE's workbench is not mounted", () => {
  const overlay = ideProfilePlan(input).overlay
  assert.match(
    overlay,
    /- id: acryl-blends-frame\n {6}name: '?@acryldev\/blends-frame'?\n {6}config:\n {8}appPage: \/app/u,
  )
  assert.doesNotMatch(overlay, /acryl-workspace/u)
})

test("the overlay mounts the frame rows and leaves DSH's own brand row out", () => {
  const overlay = ideProfilePlan(input).overlay
  for (const entry of FRAME_PACKAGES) {
    const id = entry.row ?? entry.name
    const shownId = id.startsWith('@') ? `'${id}'` : id
    assert.match(
      overlay,
      new RegExp(`- id: ${shownId}\\n\\s+name: '?${entry.name.replaceAll('/', '\\/')}'?`, 'u'),
    )
  }
  assert.match(overlay, /- id: ui-brand-official\n {2}disabled: true/u)
})

test('the frame mounts the UI library and Continue in the cloud on its own chats', () => {
  const plan = ideProfilePlan(input)
  const cloud = FRAME_PACKAGES.find((entry) => entry.name === '@acryldev/cloud-sessions')
  assert.ok(cloud, 'the frame package list includes @acryldev/cloud-sessions')
  assert.equal(cloud.row ?? cloud.name, '@acryldev/cloud-sessions')
  assert.match(
    plan.overlay,
    /- id: '@acryldev\/cloud-sessions'\n {6}name: '@acryldev\/cloud-sessions'/u,
  )
  assert.match(plan.overlay, /- id: '@acryl\/ui'\n {6}name: '@acryldev\/ui'/u)
  const manifest = JSON.parse(plan.packageJson)
  assert.equal(manifest.dependencies['@acryldev/cloud-sessions'], SPECS['@acryldev/cloud-sessions'])
  assert.equal(manifest.dependencies['@acryldev/ui'], SPECS['@acryl/ui'])
})

test("the frame leaves DSH's Office converter out: its row is off and npm installs the empty placeholder for its 153 MB engines", () => {
  assert.match(ideProfilePlan(input).overlay, /- id: office-to-pdf\n {2}disabled: true/u)
  const theirs = JSON.stringify({ name: 'my-app', overrides: { 'left-pad': '1.0.0' } })
  const manifest = JSON.parse(ideProfilePlan(input, theirs).packageJson)
  assert.equal(manifest.overrides['left-pad'], '1.0.0')
  assert.equal(
    manifest.overrides['@deepseek-ai/cordis'],
    manifest.dependencies['@deepseek-ai/cordis'],
  )
  assert.equal(manifest.overrides['@modelcontextprotocol/client'], FRAME_MCP_CLIENT_VERSION)
  assert.equal(manifest.overrides['@modelcontextprotocol/server'], FRAME_MCP_SERVER_VERSION)
  for (const name of OMITTED_PACKAGES)
    assert.equal(manifest.overrides[name], `npm:${OMIT_PLACEHOLDER}`)
  assert.ok(OMITTED_PACKAGES.includes('@deepseek-ai/libreoffice-kit-darwin-arm64'))
})

test('the driver rows carry no DSH web surface: our node server and page serve the app', () => {
  for (const id of [
    'webserver',
    'web-startup',
    'web-runtime',
    'client-hmr',
    'ui-layout',
    'ui-sidebar',
    'ui-conversation',
  ])
    assert.ok(!DRIVER_ROWS.includes(id), `${id} must not be a driver row`)
  assert.doesNotMatch(ideProfilePlan(input).overlay, /- id: ui-layout/u)
  assert.doesNotMatch(ideProfilePlan(input).overlay, /- id: webserver/u)
})

test('the client rows load the script realm and the immediate React and UI module rows before the renderer', () => {
  const ids = CLIENT_ROWS.map((row) => row.id)
  for (const id of [
    'script-realm',
    'script-realm-iframe',
    'ui-react',
    'ui-slots',
    'ui-primitives',
    'ui-dockkit',
    'ui-renderer',
  ])
    assert.ok(ids.includes(id), `${id} is a client row`)
  assert.ok(ids.indexOf('script-realm') < ids.indexOf('script-realm-iframe'))
  const ordered = ['ui-react', 'ui-slots', 'ui-primitives', 'ui-dockkit', 'ui-renderer']
  for (let i = 1; i < ordered.length; i += 1)
    assert.ok(
      ids.indexOf(ordered[i - 1]!) < ids.indexOf(ordered[i]!),
      `${ordered[i]} mounts after ${ordered[i - 1]}`,
    )
  const names = new Map(CLIENT_ROWS.map((row) => [row.id, row.name]))
  assert.equal(names.get('ui-react'), '@deepseek-ai/dsh-client-ui-react')
  assert.equal(names.get('ui-slots'), '@deepseek-ai/dsh-client-ui-slots')
  assert.equal(names.get('ui-primitives'), '@deepseek-ai/dsh-client-ui-primitives')
  assert.equal(names.get('ui-dockkit'), '@deepseek-ai/dsh-client-ui-dockkit')
  assert.equal(names.get('script-realm'), '@deepseek-ai/dsh-client-script-realm')
  assert.equal(names.get('script-realm-iframe'), '@deepseek-ai/dsh-client-script-realm-iframe')
})

test("the frame draws the left panel, so DSH's left sidebar is not mounted, its right sidebar is, and the chat starts dark like the frame", () => {
  const ids = CLIENT_ROWS.map((row) => row.id)
  assert.ok(!ids.includes('ui-sidebar'))
  for (const id of ['ui-sidebar-right', 'ui-plan', 'ui-deliverables'])
    assert.ok(
      ids.indexOf(id) > -1 &&
        (id === 'ui-sidebar-right' || ids.indexOf(id) > ids.indexOf('ui-sidebar-right')),
      `${id} is mounted after the right sidebar`,
    )
  assert.deepEqual(CLIENT_ROWS.find((row) => row.id === 'ui-theme')?.config, { preference: 'dark' })
})

test("the chat view's rows are mounted, so an answer and its tool calls are drawn, and the frame's own agent preset is the default", () => {
  const ids = CLIENT_ROWS.map((row) => row.id)
  for (const id of ['ui-chat', 'ui-tool', 'ui-approval', 'ui-attachment'])
    assert.ok(ids.includes(id), `${id} is a client row`)
  const [registry, preset] = AGENT_PRESET_ROWS
  assert.deepEqual(registry?.config, { default: AGENT_PRESET_ID })
  assert.equal(preset?.id, `preset-${AGENT_PRESET_ID}`)
  const tools = ((preset?.config.plugins ?? []) as { id: string }[]).map((plugin) => plugin.id)
  for (const id of ['tool-bash', 'tool-fs', 'tool-fs-search', 'tool-jobs'])
    assert.ok(tools.includes(id), `${id} is in the preset`)
  // The tools are the preset's own; the host rows they stand on are driver rows, and DSH's `standard` preset (and its host rows) is not mounted.
  for (const id of [
    'fs-observation-policy',
    'shell-env',
    'jobs',
    'workspace-changes',
    'subprocess',
  ])
    assert.ok(DRIVER_ROWS.includes(id), `${id} is a driver row`)
  for (const id of ['preset-standard', 'tool-fs', 'tool-bash', 'agent-preset-registry'])
    assert.ok(!DRIVER_ROWS.includes(id), `${id} must not be a driver row`)
  const script = ideProfilePlan(input).hostScript
  assert.match(script, /const agentRows = \[/u)
  assert.match(script, /\.\.\.agentRows,/u)
})

test('the lazy DSH client rows (Settings panes and viewers) stay disabled at boot until the launcher enables them', () => {
  assert.deepEqual(LAZY_CLIENT_ROW_IDS, [
    'ui-settings-general',
    'ui-settings-models',
    'ui-settings-session-log',
    'ui-shortcuts',
    'ui-trajectory',
    'ui-sidebar-documentpreview',
    'ui-open-in-app',
    'ui-plan',
    'ui-tool',
    'ui-attachment',
    'ui-goal',
    'ui-message-feedback',
    'ui-deliverables',
  ])
  assert.deepEqual(
    LAZY_CLIENT_ROWS.map((row) => row.id),
    [...LAZY_CLIENT_ROW_IDS],
  )
  for (const id of LAZY_CLIENT_ROW_IDS)
    assert.ok(
      CLIENT_ROWS.some((row) => row.id === id),
      `${id} stays in CLIENT_ROWS`,
    )
  for (const id of ['ui-approval', 'ui-user-questions'])
    assert.ok(!LAZY_CLIENT_ROW_IDS.includes(id), `${id} stays booted for its live host waterfall`)
  const script = ideProfilePlan(input).hostScript
  assert.match(script, /const lazyClientRowIds = \[/u)
  assert.match(
    script,
    /clientRows\.map\(\(row\) => lazyClientRowIds\.includes\(row\.id\) \? \{ \.\.\.row, disabled: true \} : row\)/u,
  )
  assert.match(script, /\.post\("\/client-rows"/u)
  assert.match(script, /webserver\/request/u)
  assert.match(script, /setLazyDisabled\(true\)/u)
})

test('the frame router reads /app/ as /app, so the app root answers with or without the slash', () => {
  assert.match(
    ideProfilePlan(input).overlay,
    /- id: acryl-router\n {6}name: '?@acryldev\/blends\/cordis\/router'?\n {6}config:\n {8}trailingSlash: ignore\n/u,
  )
})

test("the overlay keeps the first chat's workspace in the app's own data home", () => {
  assert.match(
    ideProfilePlan(input).overlay,
    // The launcher sets DSH_HOME to the home the app's family chose, before any row loads: the overlay names no folder of its own.
    /- id: workspace-controller\n {2}config:\n {4}documentsDirectory: !!js process\.env\.DSH_HOME\n/u,
  )
})

test("the overlay gives the chat driver's connection our trust fact, not DSH's web runtime", () => {
  assert.match(
    ideProfilePlan(input).overlay,
    // The public host of a hosted app (ACRYL_PUBLIC_ORIGIN) is trusted beside the loopback, read when the row is composed.
    /- id: connection\n {2}inject: \[\]\n {2}config:\n {4}trustedHosts: !!js "\['127\.0\.0\.1', \.\.\.\(process\.env\.ACRYL_PUBLIC_ORIGIN \? \[new URL\(process\.env\.ACRYL_PUBLIC_ORIGIN\)\.host\] : \[\]\)\]"\n/u,
  )
})

test('the overlay parses, and the trusted hosts are one expression the loader evaluates, which names the public host when one is set', () => {
  const js = { tag: 'tag:yaml.org,2002:js', resolve: (source: string) => ({ js: source }) }
  const rows = parse(ideProfilePlan(input).overlay, { customTags: [js] }) as Array<{
    id: string
    config?: { trustedHosts?: { js: string } }
  }>
  const source = rows.find((row) => row.id === 'connection')?.config?.trustedHosts?.js
  assert.equal(typeof source, 'string')
  const hosts = (origin: string | undefined) =>
    new Function('process', `return ${String(source)}`)({
      env: origin === undefined ? {} : { ACRYL_PUBLIC_ORIGIN: origin },
    })
  assert.deepEqual(hosts(undefined), ['127.0.0.1'])
  assert.deepEqual(hosts('https://my-app.webboxes.ai'), ['127.0.0.1', 'my-app.webboxes.ai'])
})

test("the manifest carries the DSH pin, the framework, the frame packages, and keeps the app's own keys", () => {
  const existing = JSON.stringify({
    name: 'my-app',
    scripts: { start: 'node src/main.ts' },
    dependencies: { yaml: '^2.9.0' },
  })
  const manifest = JSON.parse(ideProfilePlan(input, existing).packageJson)
  assert.equal(manifest.dependencies['@deepseek-ai/dsh-base'], '0.3.0-rc.4')
  assert.equal(manifest.dependencies['@deepseek-ai/dsh-web-app'], '0.3.0-rc.4')
  assert.equal(manifest.dependencies['@deepseek-ai/dsh'], undefined)
  assert.equal(manifest.dependencies['@acryldev/blends'], '^1.0.10')
  // One framework copy: the profile pins the package the templates depend on, never the acrylblends alias beside it.
  assert.equal(manifest.dependencies.acrylblends, undefined)
  assert.equal(manifest.dependencies['@acryldev/web'], 'file:../@acryldev-web')
  assert.equal(manifest.dependencies.yaml, '^2.9.0')
  assert.equal(manifest.scripts.start, 'node src/main.ts')
})

test("the launcher listens on the app's own stable port, so a restart keeps the frame's origin and its cookie", () => {
  const plan = ideProfilePlan(input)
  // The app's own family chooses the app, its home and its port once: this folder, or the source a desktop product names.
  assert.match(
    plan.hostScript,
    /const chosen = selectInstance\(\{ projectRoot: frameworkRoot, env: process\.env \}\)\nconst appRoot = chosen\.root\nconst home = chosen\.home\n/u,
  )
  assert.match(plan.hostScript, /const port = String\(chosen\.port\.start\)/u)
  assert.doesNotMatch(plan.hostScript, /process\.env\.ACRYLBLENDS_HOME/u)
  assert.doesNotMatch(plan.hostScript, /ACRYLBLENDS_PORT \?\? '0'/u)
})

test('a Ctrl-C that reaches the host twice (the terminal, then npm) still lets the host finish stopping', {
  skip: process.platform === 'win32',
}, async () => {
  const { hostScript } = ideProfilePlan(input)
  // The stop block is the last branch of the launcher: what runs when no self-check was asked for.
  const start = hostScript.lastIndexOf('} else {\n') + '} else {\n'.length
  const dir = folder()
  const disposed = join(dir, 'disposed')
  const host = join(dir, 'host.mjs')
  // The launcher's own stop block, on a host whose dispose() takes a while, as the real one does.
  writeFileSync(
    host,
    [
      "import { writeFileSync } from 'node:fs'",
      'const running = setInterval(() => {}, 1000)',
      `const ctx = { fiber: { dispose: () => new Promise((done) => setTimeout(() => { writeFileSync(${JSON.stringify(disposed)}, ''); clearInterval(running); done() }, 300)) } }`,
      hostScript.slice(start, hostScript.indexOf('\n}', start)),
      "console.log('ready')",
    ].join('\n'),
  )
  const child = spawn(process.execPath, [host], { stdio: ['ignore', 'pipe', 'inherit'] })
  await once(child.stdout, 'data')
  child.kill('SIGINT')
  // npm passes its own copy on a moment later, after the host's listener has run; two at once would arrive as one.
  await new Promise((done) => setTimeout(done, 50))
  child.kill('SIGINT')
  const [code, signal] = await once(child, 'exit')
  assert.deepEqual(
    { code, signal, disposed: existsSync(disposed) },
    { code: 0, signal: null, disposed: true },
  )
})

test("the launcher installs the app's generation hook before DSH or any row of the app loads, so the app's code can be loaded again", () => {
  const { hostScript } = ideProfilePlan(input)
  const hook = hostScript.indexOf("import('@acryldev/blends-frame/app-generation')")
  assert.ok(hook > 0, "the launcher loads the frame package's hook")
  assert.match(hostScript, /installAppGeneration\(\{ appRoot \}\)/u)
  assert.ok(
    hook < hostScript.indexOf("import('@deepseek-ai/dsh-app-boot')"),
    'before the boot imports any row',
  )
  // A frame package that predates the hook is a missing subpath: tolerated; any other failure is not.
  assert.match(hostScript, /ERR_PACKAGE_PATH_NOT_EXPORTED/u)
  assert.match(hostScript, /throw error/u)
})

test("the launcher writes every layer's rows as absolute URLs, so a Settings write that re-reads the profile cannot point an app row into the bundle", () => {
  const { hostScript } = ideProfilePlan(input)
  // The composition is a profile bundle; DSH re-reads it through the bundle's own package and anchors a relative insert name at the bundle directory
  // (the rule this mirrors). A relative `./src/frame.ts` then becomes `<app>/.acrylblends/node_modules/acrylblends-frame/src/frame.ts` on the first
  // Settings write, and the frame's next reload reports "Not reloaded: Cannot find module ...". The launcher anchors each layer at the directory the
  // layer was written for, so boot, a Settings reconcile and a reload import the same file.
  assert.match(hostScript, /import \{ dirname, isAbsolute, join, resolve \} from 'node:path'/u)
  assert.match(hostScript, /function anchorRows\(patches, baseDir\) \{/u)
  assert.match(hostScript, /row\.name = pathToFileURL\(resolve\(baseDir, row\.name\)\)\.href/u)
  // The app's overlay and the host's own rows belong to the app folder; the overlay file is the framework's, read beside the launcher.
  assert.match(
    hostScript,
    /const frameLayer = anchorRows\(load\(readFileSync\(join\(frameworkRoot, 'cordis\.patch\.yml'\), 'utf8'\)\) \?\? \[\], appRoot\)/u,
  )
  assert.match(hostScript, /const hostLayer = anchorRows\(\[\{/u)
  assert.match(hostScript, /\}\], appRoot\)/u)
  // The settings document belongs to the app's home, and a DSH bundle's own relative rows belong to that package.
  assert.match(
    hostScript,
    /const settingsLayer = anchorRows\(load\(readFileSync\(settingsPath, 'utf8'\)\) \?\? \[\], home\)/u,
  )
  assert.match(
    hostScript,
    /return anchorRows\(list\.flatMap\(\(file\) => load\(readFileSync\(join\(dir, file\), 'utf8'\)\) \?\? \[\]\), dir\)/u,
  )
})

test('applying twice changes nothing the second time', () => {
  const root = folder()
  const first = applyIdeProfile(root, input)
  assert.deepEqual([...first.written].sort(), [
    'app/runtime.mjs',
    'cordis.patch.yml',
    'cordis.yml',
    'package.json',
    'pnpm-workspace.yaml',
    'scripts/ide-host.mjs',
  ])
  const bytes = [
    'app/runtime.mjs',
    'cordis.patch.yml',
    'cordis.yml',
    'package.json',
    'pnpm-workspace.yaml',
    'scripts/ide-host.mjs',
  ].map((file) => readFileSync(join(root, file), 'utf8'))
  const second = applyIdeProfile(root, input)
  assert.deepEqual(second.written, [])
  assert.deepEqual([...second.unchanged].sort(), [
    'app/runtime.mjs',
    'cordis.patch.yml',
    'cordis.yml',
    'package.json',
    'pnpm-workspace.yaml',
    'scripts/ide-host.mjs',
  ])
  assert.deepEqual(
    bytes,
    [
      'app/runtime.mjs',
      'cordis.patch.yml',
      'cordis.yml',
      'package.json',
      'pnpm-workspace.yaml',
      'scripts/ide-host.mjs',
    ].map((file) => readFileSync(join(root, file), 'utf8')),
  )
})

test('a hand edit to an unrelated key survives, and the generated fields are put back', () => {
  const root = folder()
  applyIdeProfile(root, input)
  const manifest = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'))
  manifest.version = '0.2.0'
  writeFileSync(join(root, 'package.json'), `${JSON.stringify(manifest, null, 2)}\n`)
  const again = applyIdeProfile(root, input)
  assert.deepEqual(again.written, [])
  assert.equal(JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).version, '0.2.0')
})

test('a product rooted in the workbench (acrylblends.root: workspace) keeps its workbench row when the overlay is regenerated (spec 051 T034)', () => {
  const rootRow = (overlay: string) =>
    (
      parse(overlay) as {
        insert?: { id: string; name: string; config?: Record<string, unknown> }[]
      }[]
    )
      .flatMap((block) => block.insert ?? [])
      .filter((row) => row.id === 'acryl-blends-frame' || row.id === 'acryl-workspace')
  const blend = folder()
  writeFileSync(join(blend, 'package.json'), '{ "name": "my-app", "private": true }\n')
  assert.deepEqual(
    rootRow(planIdeProfileWrite(blend, input).plan.overlay).map((row) => row.id),
    ['acryl-blends-frame'],
  )

  const product = folder()
  writeFileSync(
    join(product, 'package.json'),
    '{ "name": "acryl-ade", "private": true, "acrylblends": { "root": "workspace" } }\n',
  )
  const overlay = planIdeProfileWrite(product, input).plan.overlay
  assert.deepEqual(
    rootRow(overlay).map((row) => [row.id, row.name]),
    [['acryl-workspace', '@acryldev/workspace']],
  )
  assert.match(overlay, /openFolder: !!js process\.env\.ACRYL_OPEN_FOLDER/)
  assert.doesNotMatch(overlay, /identity:/)
  // An upgrade passes the frame packages under their published names, with the row id beside them.
  const published = FRAME_PACKAGES.map((entry) =>
    entry.name === '@acryldev/system-prompt'
      ? { ...entry, name: '@acryldev/system-prompt', row: 'acryl-system-prompt' }
      : entry,
  )
  assert.doesNotMatch(
    ideProfilePlan({ ...input, root: 'workspace', packages: published }).overlay,
    /identity:/,
  )
  assert.match(planIdeProfileWrite(blend, input).plan.overlay, /identity:/)
  // The frame package stays installed: the host imports its app generation.
  assert.match(
    ideProfilePlan({ ...input, root: 'workspace' }).hostScript,
    /blends-frame\/app-generation|@acryldev\/blends-frame\/app-generation/,
  )

  writeFileSync(
    join(product, 'package.json'),
    '{ "name": "x", "acrylblends": { "root": "ide" } }\n',
  )
  assert.throws(() => planIdeProfileWrite(product, input), /acrylblends.root is "ide"/)
})

test('an upgraded app installs a frame package once, under its new scope (spec 051 T036)', () => {
  const app = folder()
  writeFileSync(
    join(app, 'package.json'),
    `${JSON.stringify({ name: 'my-app', dependencies: { '@acryldev/web': '^0.1.0', '@acryldev/unrelated': '1.0.0', 'left-pad': '1.0.0' } })}\n`,
  )
  const published = FRAME_PACKAGES.map((entry) =>
    entry.name === '@acryldev/web' ? { ...entry, name: '@acryldev/web', spec: '0.2.0' } : entry,
  )
  const deps = JSON.parse(
    planIdeProfileWrite(app, { ...input, packages: published }).plan.packageJson,
  ).dependencies
  assert.equal(deps['@acryldev/web'], '0.2.0')
  // Not a frame package under the new scope: the app's own, kept.
  assert.equal(deps['@acryldev/unrelated'], '1.0.0')
  assert.equal(deps['left-pad'], '1.0.0')
})

test("the frame mounts Agent Control's loopback MCP gateway with online on", () => {
  const row = FRAME_PACKAGES.find((entry) => entry.name === '@acryldev/agent-control')
  assert.ok(row, 'the frame package list includes @acryldev/agent-control')
  assert.equal(row.row, 'acryl-agent-control')
  assert.deepEqual(row.config, { online: true })
  const plan = ideProfilePlan(input)
  assert.match(
    plan.overlay,
    /- id: acryl-agent-control\n {6}name: '@acryldev\/agent-control'\n {6}config:\n {8}online: true/u,
  )
  assert.equal(
    JSON.parse(plan.packageJson).dependencies['@acryldev/agent-control'],
    SPECS['acryl-agent-control'],
  )
})

test('the door drives the canvas page of a framed app, and the window itself of a workbench product (spec 051 T022)', () => {
  const doorRow = (overlay: string) =>
    (parse(overlay) as { insert?: { id: string; config?: Record<string, unknown> }[] }[])
      .flatMap((block) => block.insert ?? [])
      .find((row) => row.id === 'acryl-door')
  // A Blend: the frame's page is not the app, so the script stays out of it and paths go to the canvas prefix.
  assert.deepEqual(doorRow(ideProfilePlan({ ...input, door: true }).overlay)?.config, {
    hostIndex: false,
    appBase: '/app',
  })
  // ACRYL ADE: the window is the app the chat and the terminal agents drive, so the door's defaults put its script in that page.
  const workbench = doorRow(ideProfilePlan({ ...input, door: true, root: 'workspace' }).overlay)
  assert.equal(workbench?.id, 'acryl-door')
  assert.equal(workbench?.config, undefined)
})

test("the dev script loads the TypeScript hook from the server plugin folder the app's own scripts use", () => {
  // ACRYL Control Center and ADE carry plugins/acryl-node-server; generating their profile must not point dev at plugins/node-server.
  const product = JSON.stringify({
    name: 'acryl-control-center',
    scripts: { start: 'node --import ./plugins/acryl-node-server/src/register.ts src/main.ts' },
  })
  assert.equal(
    JSON.parse(ideProfilePlan(input, product).packageJson).scripts.dev,
    'node --import ./plugins/acryl-node-server/src/register.ts scripts/ide-host.mjs',
  )
  const plain = JSON.stringify({ name: 'my-app', scripts: { start: 'node src/main.ts' } })
  assert.equal(
    JSON.parse(ideProfilePlan(input, plain).packageJson).scripts.dev,
    'node --import ./plugins/node-server/src/register.ts scripts/ide-host.mjs',
  )
})

test('an installed app (no plugin folders on disk, the bundle overlay resolves them) gets plugins/<id>; only an app with plugins/acryl-<id> keeps that name', async () => {
  const line = ideProfilePlan(input)
    .hostScript.split('\n')
    .find((l) => l.startsWith('const hostPlugin = '))
  assert.ok(line)
  const { mkdirSync } = await import('node:fs')
  const hostPluginIn = (appRoot: string) =>
    new Function('existsSync', 'join', 'appRoot', `${line}\nreturn hostPlugin`)(
      existsSync,
      join,
      appRoot,
    ) as (id: string) => string
  const installed = folder()
  assert.equal(hostPluginIn(installed)('node-server'), 'node-server')
  const old = folder()
  mkdirSync(join(old, 'plugins', 'acryl-node-server'), { recursive: true })
  assert.equal(hostPluginIn(old)('node-server'), 'acryl-node-server')
})

test('an owned frame package is mounted from its built copy in plugins/, and a regenerated frame keeps it (spec 052 D18, T068)', () => {
  const app = folder()
  const own = (dir: string, name: string, built: boolean) => {
    mkdirSync(join(app, 'plugins', dir, 'lib'), { recursive: true })
    writeFileSync(join(app, 'plugins', dir, 'package.json'), JSON.stringify({ name }))
    if (built) writeFileSync(join(app, 'plugins', dir, 'lib', 'index.js'), '')
  }
  own('blends-frame', '@acryldev/blends-frame', true)
  own('unbuilt', '@acryldev/settings', false)
  own('notes', 'notes', true)
  assert.deepEqual(
    ownedOf(app),
    { '@acryldev/blends-frame': 'blends-frame' },
    'a built frame package only',
  )
  const plan = ideProfilePlan({ ...input, owned: ownedOf(app) })
  const rows = parse(plan.overlay)[0].insert as { id: string; name: string }[]
  assert.equal(
    rows.find((row) => row.id === 'acryl-blends-frame')?.name,
    './plugins/blends-frame/lib/index.js',
  )
  assert.equal(rows.find((row) => row.id === 'acryl-settings')?.name, '@acryldev/settings')
  assert.match(
    plan.hostScript,
    /await import\('\.\.\/plugins\/blends-frame\/lib\/app-generation\.js'\)/u,
  )
  assert.match(
    ideProfilePlan(input).hostScript,
    /await import\('@acryldev\/blends-frame\/app-generation'\)/u,
  )
  // Generated from the app's files: the regeneration `upgrade` does reads the same folder.
  assert.match(
    planIdeProfileWrite(app, input)
      .files.map((file) => file.text)
      .join('\n'),
    /name: \.\/plugins\/blends-frame\/lib\/index\.js/u,
  )
})

test('an app renamed after it was made keeps the profile its launcher already runs on, so its chats stay where they are', () => {
  const app = folder()
  writeFileSync(join(app, 'package.json'), '{ "name": "acryl", "private": true }\n')
  applyIdeProfile(app, { ...input, appName: 'acryl' })
  assert.match(
    readFileSync(join(app, 'scripts/ide-host.mjs'), 'utf8'),
    /^const profileName = 'acrylblends-acryl'$/mu,
  )
  // The package is renamed (a hosted box took its own name); regenerating must not move it to acrylblends-invite-proof.
  writeFileSync(join(app, 'package.json'), '{ "name": "invite-proof", "private": true }\n')
  const again = planIdeProfileWrite(app, { ...input, appName: 'invite-proof' })
  assert.equal(again.plan.profile, 'acrylblends-acryl')
  assert.equal(again.files.find((file) => file.file === 'scripts/ide-host.mjs')?.state, 'same')
})
