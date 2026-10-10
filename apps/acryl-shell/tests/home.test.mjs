// The launcher's choice of homes agrees with the runtime's own `hostedInstance`, and a pinned home never reaches for the OS user's Documents.
import assert from 'node:assert/strict'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { describe, it } from 'node:test'
import { resolveHomes } from '../src/home.mjs'

const runtime = await import(pathToFileURL(join(import.meta.dirname, '../../../runtime/acryl-harness-runtime/lib/index.mjs')).href)

describe('resolveHomes', () => {
  it('uses ~/.acryl/.dsh and leaves the default workspace alone when nothing is pinned', () => {
    assert.deepEqual(resolveHomes({}, '/Users/someone'), { dshHome: '/Users/someone/.acryl/.dsh' })
    assert.deepEqual(resolveHomes({ DSH_HOME: '  ' }, '/Users/someone'), { dshHome: '/Users/someone/.acryl/.dsh' })
  })

  it('keeps the first workspace inside a pinned home, as the runtime does for every non-default instance', () => {
    for (const dshHome of ['/tmp/throwaway/.dsh', '/tmp/throwaway/engine']) {
      const homes = resolveHomes({ DSH_HOME: dshHome }, '/Users/someone')
      assert.equal(homes.dshHome, dshHome)
      assert.equal(homes.documentsDirectory, runtime.hostedInstance(dshHome).documentsDirectory)
    }
  })

  it('maps ACRYL_HOME to its engine home', () => {
    const homes = resolveHomes({ ACRYL_HOME: '/tmp/app' }, '/Users/someone')
    assert.equal(homes.dshHome, '/tmp/app/.dsh')
    assert.equal(homes.documentsDirectory, '/tmp/app/documents')
  })
})
