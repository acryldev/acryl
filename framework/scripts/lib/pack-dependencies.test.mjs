import assert from 'node:assert/strict'
import { test } from 'node:test'
import { isLocalSpec, productDependencies } from './pack-dependencies.mjs'

test('a local package keeps the app spec; the other installed packages are declared at their versions', () => {
  const app = {
    'left-pad': '1.3.0',
    '@acryldev/instance': 'file:/tmp/acryldev-instance-0.1.5.tgz',
    linked: 'link:../linked',
    electron: '44.9.3',
  }
  const installed = {
    'left-pad': '1.3.0',
    '@acryldev/instance': '0.1.5',
    linked: '0.0.1',
    electron: '44.9.3',
    'is-odd': '3.0.1',
  }
  const { dependencies, declared } = productDependencies(app, installed)
  assert.equal(
    dependencies['@acryldev/instance'],
    'file:/tmp/acryldev-instance-0.1.5.tgz',
    'the local tarball spec stays',
  )
  assert.equal(dependencies.linked, 'link:../linked', 'the linked folder spec stays')
  assert.equal(
    dependencies['is-odd'],
    '3.0.1',
    'a package the app does not declare is declared at its installed version',
  )
  assert.equal(
    dependencies.electron,
    '44.9.3',
    'the app spec is kept; the installed electron is never declared',
  )
  assert.deepEqual(declared, ['left-pad', 'is-odd'])
})

test('an override wins for a non-local package (the LibreOffice placeholder)', () => {
  const { dependencies } = productDependencies({}, { libre: '1.0.0' }, { libre: '' })
  assert.equal(dependencies.libre, '')
})

test('isLocalSpec names file: and link: specs only', () => {
  assert.equal(isLocalSpec('file:../x.tgz'), true)
  assert.equal(isLocalSpec('link:../x'), true)
  assert.equal(isLocalSpec('1.2.3'), false)
  assert.equal(isLocalSpec(undefined), false)
})
