// The hooks that connect DeepSeek's shell to ACRYL's sign-in apply exactly once, and the pinned build still has every anchor.
import assert from 'node:assert/strict'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, describe, it } from 'node:test'
import { SHELL_HOOKS, applyShellHooks } from '../scripts/shell-hooks.mjs'

const roots = []
function scratch() {
  const dir = mkdtempSync(join(tmpdir(), 'acryl-hooks-'))
  roots.push(dir)
  return dir
}
after(() => { for (const dir of roots) rmSync(dir, { recursive: true, force: true }) })

function stage(files) {
  const dir = scratch()
  for (const [name, text] of Object.entries(files)) {
    mkdirSync(join(dir, name, '..'), { recursive: true })
    writeFileSync(join(dir, name), text)
  }
  return dir
}

const anchors = file => SHELL_HOOKS.filter(hook => hook.file === file).map(hook => hook.anchor).join('\n')

describe('applyShellHooks', () => {
  it('adds each hook next to its anchor, once, and leaves the rest of the file alone', () => {
    const dir = stage({ 'lib/main.js': `head\n${anchors('lib/main.js')}\ntail`, 'lib/preload-welcome.cjs': `a ${anchors('lib/preload-welcome.cjs')} b` })
    applyShellHooks(dir)
    const main = readFileSync(join(dir, 'lib/main.js'), 'utf8')
    assert.match(main, /^head\n/u)
    assert.match(main, /\ntail$/u)
    assert.equal(main.split('globalThis.__acrylWelcome?.connect(origin, send);').length - 1, 1)
    assert.match(main, /\|\| await globalThis\.__acrylWelcome\?\.signedIn\(\) === true,/u)
    assert.match(main, /attach\(\{ ipcMain, assertSender \}\);[\s\S]*window\.once\("closed", disposeHandlers\);/u)
    assert.match(readFileSync(join(dir, 'lib/preload-welcome.cjs'), 'utf8'), /^a skip: .*,\n\tacrylCall: .*"acryl-welcome:call".* b$/su)
  })

  it('fails when an anchor is missing or appears more than once', () => {
    const missing = stage({ 'lib/main.js': 'nothing here', 'lib/preload-welcome.cjs': anchors('lib/preload-welcome.cjs') })
    assert.throws(() => applyShellHooks(missing), /contains 0 times/u)
    const twice = stage({ 'lib/main.js': `${anchors('lib/main.js')}\n${anchors('lib/main.js')}`, 'lib/preload-welcome.cjs': anchors('lib/preload-welcome.cjs') })
    assert.throws(() => applyShellHooks(twice), /contains 2 times/u)
  })

  const built = join(import.meta.dirname, '../../../deepseek-harness/apps/desktop')
  it('finds every anchor exactly once in the pinned DeepSeek build', { skip: !existsSync(join(built, 'lib/main.js')) && 'the upstream desktop is not built' }, () => {
    const dir = stage({ 'lib/main.js': readFileSync(join(built, 'lib/main.js'), 'utf8'), 'lib/preload-welcome.cjs': readFileSync(join(built, 'lib/preload-welcome.cjs'), 'utf8') })
    assert.doesNotThrow(() => applyShellHooks(dir))
  })
})
