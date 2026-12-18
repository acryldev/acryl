import assert from 'node:assert/strict'
import test from 'node:test'
import { controlCenterManifest } from './lib/launcher-manifest.mjs'

test('the Control Center installs its optional Electron peer for the desktop window', () => {
  const manifest = controlCenterManifest(
    {
      name: 'blank',
      dependencies: { '@acryldev/blends': '^1.7.45' },
      peerDependencies: { electron: '44.9.3' },
      peerDependenciesMeta: { electron: { optional: true } },
      devDependencies: { '@types/node': '^24.0.0' },
    },
    '^0.2.3',
  )

  assert.equal(manifest.name, 'ACRYL')
  assert.equal(manifest.dependencies['@acryldev/launcher'], '^0.2.3')
  assert.equal(manifest.devDependencies.electron, '44.9.3')
  assert.equal(manifest.devDependencies['@types/node'], '^24.0.0')
  assert.deepEqual(manifest.peerDependenciesMeta, { electron: { optional: true } })
})

test('web-only manifests do not gain an Electron dependency', () => {
  const manifest = controlCenterManifest(
    {
      dependencies: { '@acryldev/blends': '^1.7.45' },
      devDependencies: { '@types/node': '^24.0.0' },
    },
    '^0.2.3',
  )

  assert.equal(manifest.devDependencies.electron, undefined)
  assert.equal(manifest.devDependencies['@types/node'], '^24.0.0')
})
