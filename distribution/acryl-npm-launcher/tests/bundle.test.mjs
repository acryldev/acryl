import assert from 'node:assert/strict'
import { test } from 'node:test'
import { refuseOutsideImports } from '../tui/bundle.mjs'

test('a bundle that still imports a package is refused: the published acryl has no node_modules', () => {
  refuseOutsideImports({ output: [{ imports: ['node:fs', 'events'] }, {}] })
  assert.throws(() => refuseOutsideImports({ output: [{ imports: ['node:fs', '@acryldev/instance/home'] }] }), /imports @acryldev\/instance\/home/u)
})
