// The branding rules turn DeepSeek's shell assets and runtime tree into ACRYL's, and fail loudly when upstream changes under them.
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, describe, it } from 'node:test'
import { PRODUCT_NAME, PRODUCT_TAGLINE, brandRuntimeTree, stageShellAssets, welcomeWordmark } from '../scripts/branding.mjs'

const LOGO = '<svg><g><path d="M0 0 l10 10\n 5 5z"/></g></svg>'

const roots = []
function scratch() {
  const dir = mkdtempSync(join(tmpdir(), 'acryl-branding-'))
  roots.push(dir)
  return dir
}
after(() => { for (const dir of roots) rmSync(dir, { recursive: true, force: true }) })

function file(root, name, text) {
  mkdirSync(join(root, name, '..'), { recursive: true })
  writeFileSync(join(root, name), text)
}

const MAIN = 'aboutMenu: "About DeepSeek Harness", tagline: "Build potential. Explore intelligence.", app.setAsDefaultProtocolClient("dsh"); if (url === "dsh://open" || url === "dsh://open/")'

function fakeDesktop({ main = MAIN } = {}) {
  const desktop = scratch()
  file(desktop, 'lib/main.js', main)
  file(desktop, 'lib/preload-welcome.cjs', 'welcomeBrand: "DeepSeek Harness"')
  file(desktop, 'lib/welcome/welcome.css', '/* DeepSeek Harness */')
  file(desktop, 'renderer/update-dialog.html', '<title>DeepSeek Harness</title>')
  file(desktop, 'renderer/assets/welcome-brand.svg', '<svg>DeepSeek logo</svg>')
  return desktop
}

describe('stageShellAssets', () => {
  it('brands the copies of the shell menus, About panel, Welcome window and tagline, and leaves the source alone', () => {
    const desktop = fakeDesktop()
    const staged = join(scratch(), 'shell')
    stageShellAssets(desktop, staged, LOGO)
    assert.equal(readFileSync(join(staged, 'lib/main.js'), 'utf8'),
      `aboutMenu: "About ${PRODUCT_NAME}", tagline: "${PRODUCT_TAGLINE}", app.setAsDefaultProtocolClient("acryl"); if (url === "acryl://open" || url === "acryl://open/")`)
    assert.equal(readFileSync(join(staged, 'lib/preload-welcome.cjs'), 'utf8'), `welcomeBrand: "${PRODUCT_NAME}"`)
    assert.match(readFileSync(join(desktop, 'lib/main.js'), 'utf8'), /DeepSeek Harness/u)
  })

  it('replaces the Welcome wordmark with ACRYL mark and name', () => {
    const staged = join(scratch(), 'shell')
    stageShellAssets(fakeDesktop(), staged, LOGO)
    const svg = readFileSync(join(staged, 'renderer/assets/welcome-brand.svg'), 'utf8')
    assert.match(svg, /width="472" height="40"/u)
    assert.match(svg, />ACRYL<\/text>/u)
    assert.doesNotMatch(svg, /DeepSeek/u)
    assert.throws(() => welcomeWordmark('<svg></svg>'), /no path/u)
  })

  it('fails when a rule matches nothing, so an upstream change cannot leave the old name in the product', () => {
    const desktop = fakeDesktop({ main: 'aboutMenu: "About Something Else"' })
    assert.throws(() => stageShellAssets(desktop, join(scratch(), 'shell'), LOGO), /shell rules matched nothing/u)
  })
})

describe('brandRuntimeTree', () => {
  const conversation = '@deepseek-ai/dsh-client-ui-conversation/lib/client.js'
  const heroSource = [
    '"hero.headline": "Into the Unknown",', '"hero.headline": "探索未至之境",',
    'children: [(0, react_jsx_runtime.jsx)("span", { children: t("hero.headline") }), (0, react_jsx_runtime.jsx)("span", {',
    '\t\tclassName: HeroShell_module_css_default.previewBadge,', '\t\tchildren: t("hero.preview")', '\t})] ',
  ].join('\n')

  it('renames the hero headline and removes the preview badge', () => {
    const root = scratch()
    file(join(root, 'node_modules'), conversation, heroSource)
    assert.throws(() => brandRuntimeTree(root, root), /is not in the runtime tree/u) // the first rule passes, the repo patches need their packages
    const text = readFileSync(join(root, 'node_modules', conversation), 'utf8')
    assert.match(text, new RegExp(`"hero.headline": "${PRODUCT_NAME}",`, 'u'))
    assert.doesNotMatch(text, /previewBadge|Into the Unknown/u)
  })

  it('fails when the file or the code it edits is gone', () => {
    const missing = scratch()
    mkdirSync(join(missing, 'node_modules'), { recursive: true })
    assert.throws(() => brandRuntimeTree(missing, missing), /dsh-client-ui-conversation\/lib\/client\.js is not in the runtime tree/u)
    const changed = scratch()
    file(join(changed, 'node_modules'), conversation, 'nothing recognisable')
    assert.throws(() => brandRuntimeTree(changed, changed), /no longer contains/u)
  })
})
