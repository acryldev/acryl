/**
 * The profile resolution in src/profile-resolution/ is ported from DeepSeek Harness 0.2.0-rc.2. When the installed DeepSeek Harness or the
 * pinned checkout moves, this fails until the port is redone against the new originals and the hashes below are updated with it.
 */
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { describe, expect, it } from 'vitest'

const ORIGINALS = {
  'packages/boot/app-boot/src/profile-resolution/resolver.ts': 'ccc4090d48c502ad7adaee20e7010d17de46e3c171808ca23b3dfd16fb1519e2',
  'packages/boot/app-boot/src/profile-resolution/service.ts': '83bb464e19ed9ad798b8c837d22fddb57c86d4b87b6771e0a58a162e91efab39',
  'packages/boot/app-boot/tests/profile-resolution.spec.ts': 'f999a9eaa8070cd29ccc3e7f6532becf1f67b45b900490f48f9255ed4b9da4cc',
  'packages/boot/app-boot/tests/profile-resolution-service.spec.ts': '3f40f33c2625551830c495d3ee8ae787da56eaffdcdd4f00016ca8d567ca9beb',
  'packages/boot/app-boot/tests/hooks-thread-stack.ts': '2e7e7859dc3bff52785caa21f69270470f642d5bd2fdc44c2804f1ccef46c1ca',
} as const

describe('profile resolution port', () => {
  it('runs against the DeepSeek Harness version it was ported from', () => {
    const manifest = createRequire(import.meta.url)('@deepseek-ai/dsh-app-boot/package.json') as { version: string }
    expect(manifest.version).toBe('0.3.0-rc.4')
  })

  it('matches the originals in the pinned DeepSeek Harness checkout', () => {
    for (const [path, sha256] of Object.entries(ORIGINALS)) {
      const text = readFileSync(new URL(`../../../deepseek-harness/${path}`, import.meta.url))
      expect(createHash('sha256').update(text).digest('hex'), path).toBe(sha256)
    }
  })
})
