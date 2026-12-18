import { test } from 'node:test'
import assert from 'node:assert/strict'
import { pkgTagFor, publishRunId, versionsAgree } from './release-acryl.mjs'

test('npm latest and the GitHub Latest release agree only on the same version', () => {
  assert.equal(versionsAgree('0.3.5', 'acryl-v0.3.5'), true)
  assert.equal(versionsAgree('0.3.5', 'acryl-v0.3.1'), false)
  assert.equal(versionsAgree(undefined, 'acryl-v0.3.5'), false)
  assert.equal(versionsAgree('0.3.5', 'v0.3.5'), false)
})

test('the selector is published by npm-publish.yml on its pkg/<folder>/v<version> tag', () => {
  assert.equal(pkgTagFor('0.4.2'), 'pkg/distribution/acryl-npm-launcher/v0.4.2')
})

test('the publish run waited for is the one for this tag, not another run on the same commit', () => {
  const runs = [
    { databaseId: 11, headBranch: 'blends-v1.7.49' },
    { databaseId: 10, headBranch: 'pkg/distribution/acryl-npm-launcher/v0.4.2' },
  ]
  assert.equal(publishRunId(runs, pkgTagFor('0.4.2')), 10)
  assert.equal(publishRunId([{ databaseId: 12, headBranch: 'pkg/plugins/session-move/v0.2.0' }], pkgTagFor('0.4.2')), undefined)
  assert.equal(publishRunId([], pkgTagFor('0.4.2')), undefined)
})
