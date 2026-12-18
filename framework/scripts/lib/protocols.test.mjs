import assert from 'node:assert/strict'
import { test } from 'node:test'
import { builderProtocols, nsisProtocolInclude, protocolsOf } from './protocols.mjs'

test('protocols come from acrylblends.protocols: lower-case, valid, unique; absent means none; malformed throws', () => {
  assert.deepEqual(protocolsOf({ acrylblends: { protocols: ['acryl'] } }), ['acryl'])
  assert.deepEqual(protocolsOf({ acrylblends: { protocols: ['acryl', 'acryl', 'my-app'] } }), [
    'acryl',
    'my-app',
  ])
  assert.deepEqual(protocolsOf({}), [])
  assert.deepEqual(protocolsOf({ acrylblends: {} }), [])
  assert.deepEqual(protocolsOf(null), [])
  assert.throws(
    () => protocolsOf({ acrylblends: { protocols: 'acryl' } }),
    /must be a list of URL schemes/u,
  )
  assert.throws(
    () => protocolsOf({ acrylblends: { protocols: ['Acryl'] } }),
    /is not a URL scheme/u,
  )
  assert.throws(
    () => protocolsOf({ acrylblends: { protocols: ['acryl://'] } }),
    /is not a URL scheme/u,
  )
  assert.throws(() => protocolsOf({ acrylblends: { protocols: [7] } }), /is not a URL scheme/u)
})

test('electron-builder protocols name the product and list the scheme (macOS Info.plist, Linux .desktop MimeType)', () => {
  assert.deepEqual(builderProtocols(['acryl'], 'ACRYL Control Center'), [
    { name: 'ACRYL Control Center link', schemes: ['acryl'], role: 'Viewer' },
  ])
})

test('the NSIS include writes HKCU\\Software\\Classes\\<scheme> on install and deletes it on uninstall, not on an update', () => {
  const script = nsisProtocolInclude(['acryl'])
  const lines = script.split('\n')
  assert.equal(lines[1], '!macro customInstall')
  assert.ok(lines.includes('  WriteRegStr HKCU "Software\\Classes\\acryl" "" "URL:acryl Protocol"'))
  assert.ok(lines.includes('  WriteRegStr HKCU "Software\\Classes\\acryl" "URL Protocol" ""'))
  assert.ok(
    lines.includes(
      `  WriteRegStr HKCU "Software\\Classes\\acryl\\shell\\open\\command" "" '"$INSTDIR\\\${APP_EXECUTABLE_FILENAME}" "%1"'`,
    ),
  )
  const uninstall = script.slice(script.indexOf('!macro customUnInstall'))
  assert.match(uninstall, /\$\{ifNot\} \$\{isUpdated\}/u)
  assert.ok(uninstall.includes('    DeleteRegKey HKCU "Software\\Classes\\acryl"'))
  assert.ok(script.indexOf('!macro customUnInstall') < script.indexOf('DeleteRegKey'))
})
