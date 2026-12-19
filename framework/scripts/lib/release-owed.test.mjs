import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  missingProductPins,
  orderForPublish,
  owedListing,
  owedPackages,
  pkgTag,
  productPins,
  workspaceDir,
} from './release-owed.mjs'

test('owed packages are public @acryldev packages whose exact version npm lacks, minus the closure release', () => {
  const packages = [
    { name: '@acryldev/agent', version: '0.4.0', dir: 'plugins/agent' },
    { name: '@acryldev/blends', version: '1.8.0', dir: 'framework/packages/cli' },
    { name: '@acryldev/blends-core', version: '0.8.0', dir: 'runtime/blends-core' },
    { name: '@acryldev/door', version: '0.3.0', dir: 'plugins/door' },
    { name: '@acryldev/launcher-desktop', version: '0.4.0', dir: 'plugins/launcher-desktop' },
    { name: 'acryl', version: '0.4.5', dir: 'distribution/acryl-npm-launcher' },
  ]
  const onNpm = (name, version) =>
    (name === '@acryldev/agent' && version === '0.4.0') ||
    (name === '@acryldev/blends-core' && version === '0.9.0')
  const owed = owedPackages(packages, { onNpm, releasing: ['@acryldev/blends'] })
  assert.deepEqual(
    owed.map((entry) => `${entry.name}@${entry.version}`),
    ['@acryldev/blends-core@0.8.0', '@acryldev/door@0.3.0', '@acryldev/launcher-desktop@0.4.0'],
  )
  // A different version on npm does not pay this release's version.
  assert.equal(
    owed.some((entry) => entry.name === '@acryldev/blends-core' && entry.version === '0.9.0'),
    false,
  )
})

test('closure packages never appear as owed even before they are on npm', () => {
  const packages = [
    { name: '@acryldev/blends', version: '1.8.0', dir: 'framework/packages/cli' },
    { name: '@acryldev/ui', version: '0.9.0', dir: 'plugins/ui' },
  ]
  const owed = owedPackages(packages, {
    onNpm: () => false,
    releasing: ['@acryldev/blends', '@acryldev/ui'],
  })
  assert.deepEqual(owed, [])
})

test('the listing puts owed packages in publish order with their pkg tags', () => {
  const packages = [
    {
      name: '@acryldev/foo',
      version: '1.2.0',
      dir: 'plugins/foo',
      manifest: { dependencies: { '@acryldev/bar': '^1.0.0' } },
    },
    { name: '@acryldev/bar', version: '1.0.0', dir: 'runtime/bar', manifest: {} },
    { name: '@acryldev/blends', version: '1.8.0', dir: 'framework/packages/cli', manifest: {} },
  ]
  const listed = owedListing(packages, {
    onNpm: () => false,
    releasing: ['@acryldev/blends'],
    dependenciesOf: (entry) => Object.keys(entry.manifest.dependencies ?? {}),
  })
  assert.deepEqual(
    listed.map((entry) => `${entry.name}@${entry.version} ${entry.tag}`),
    ['@acryldev/bar@1.0.0 pkg/runtime/bar/v1.0.0', '@acryldev/foo@1.2.0 pkg/plugins/foo/v1.2.0'],
  )
})

test('workspace folders are normalised to repo-relative paths for tags and packing', () => {
  assert.equal(workspaceDir('/repo/acryl', '/repo/acryl/plugins/door'), 'plugins/door')
  assert.equal(workspaceDir('/repo/acryl', 'runtime/harness-runtime'), 'runtime/harness-runtime')
})

test('the package tag is pkg/<folder>/v<version>', () => {
  assert.equal(
    pkgTag({ dir: 'plugins/launcher-desktop', version: '0.4.0' }),
    'pkg/plugins/launcher-desktop/v0.4.0',
  )
  assert.equal(
    pkgTag({ dir: 'runtime/harness-runtime', version: '0.5.0' }),
    'pkg/runtime/harness-runtime/v0.5.0',
  )
  assert.equal(
    pkgTag({ dir: 'distribution/acryl-npm-launcher', version: '0.4.5' }),
    'pkg/distribution/acryl-npm-launcher/v0.4.5',
  )
})

test('publish order is dependency first and stable for unrelated packages', () => {
  const entries = [
    { name: '@acryldev/c', version: '1.0.0', dir: 'plugins/c' },
    { name: '@acryldev/b', version: '1.0.0', dir: 'plugins/b' },
    { name: '@acryldev/a', version: '1.0.0', dir: 'plugins/a' },
    { name: '@acryldev/d', version: '1.0.0', dir: 'plugins/d' },
  ]
  const deps = {
    '@acryldev/a': ['@acryldev/c'],
    '@acryldev/c': ['@acryldev/b'],
    '@acryldev/d': ['@acryldev/blends', '@acryldev/a'],
  }
  assert.deepEqual(
    orderForPublish(entries, (entry) => deps[entry.name] ?? []).map((entry) => entry.name),
    ['@acryldev/b', '@acryldev/c', '@acryldev/a', '@acryldev/d'],
  )
})

test('a dependency cycle among owed packages is refused', () => {
  const entries = [
    { name: '@acryldev/a', version: '1.0.0', dir: 'plugins/a' },
    { name: '@acryldev/b', version: '1.0.0', dir: 'plugins/b' },
  ]
  assert.throws(
    () =>
      orderForPublish(entries, (entry) =>
        entry.name === '@acryldev/a' ? ['@acryldev/b'] : ['@acryldev/a'],
      ),
    /dependency cycle/u,
  )
})

test('product pins read @acryldev dependency fields and report only missing ones', () => {
  const pins = productPins({
    dependencies: {
      '@acryldev/blends': '1.7.61',
      '@acryldev/ui': '^0.9.0',
      '@deepseek-ai/cordis': '4.2.1',
      typescript: '6.0.3',
    },
    peerDependencies: { '@acryldev/instance': '0.5.0' },
    devDependencies: { '@acryldev/save': '0.6.0' },
  })
  assert.deepEqual(pins, [
    { name: '@acryldev/blends', range: '1.7.61' },
    { name: '@acryldev/instance', range: '0.5.0' },
    { name: '@acryldev/ui', range: '^0.9.0' },
  ])
  const onNpm = (name, range) =>
    (name === '@acryldev/blends' && range === '1.7.61') ||
    (name === '@acryldev/ui' && range === '^0.9.0')
  assert.deepEqual(missingProductPins(pins, onNpm), [
    { name: '@acryldev/instance', range: '0.5.0' },
  ])
  assert.deepEqual(
    missingProductPins(pins, () => true),
    [],
  )
})
