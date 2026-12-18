/**
 * `@acryldev/kv-db` over `@acryldev/db-pglite`: PGlite is Postgres, so `kv.update` takes its `SELECT ... FOR UPDATE` path here; the updates
 * (parallel ones and a missing key) must land as they do on a Postgres server.
 */

import { kvOnDb } from '@acryldev/kv-db/open'
import { describe, expect, it } from 'vitest'
import { IN_MEMORY, openDb } from '../src/open.ts'

describe('kvOnDb over the PGlite provider', () => {
  it('updates an existing key in parallel and creates a missing key through the row-lock path', async () => {
    const opened = await openDb({ dataDir: IN_MEMORY })
    try {
      const kv = kvOnDb(opened.db)
      await kv.set('counter', 0)
      await Promise.all(Array.from({ length: 10 }, () => kv.update<number>('counter', current => (current ?? 0) + 1)))
      expect(await kv.get('counter')).toBe(10)
      await kv.update<number>('absent', current => (current ?? 0) + 1)
      expect(await kv.get('absent')).toBe(1)
    } finally {
      await opened.close()
    }
  })
})
