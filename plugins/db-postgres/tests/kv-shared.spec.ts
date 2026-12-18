import { describeKvSharedConformance } from '@acryldev/kv/conformance'
import { kvOnDb } from '@acryldev/kv-db/open'
import { afterAll, beforeAll } from 'vitest'
import { openDb } from '../src/open.ts'
import { startTestServer, type TestServer } from './server.ts'

// Two connections to the same database (PGlite's socket server by default, a real server with ACRYL_DB_POSTGRES_URL): the kv update lock
// has to hold when two processes share one database, as an edit box and its published copy do.
let server: TestServer
beforeAll(async () => {
  server = await startTestServer()
})
afterAll(async () => {
  await server.stop()
})

describeKvSharedConformance('@acryldev/kv-db on @acryldev/db-postgres', async () => {
  const url = await server.fresh()
  const first = await openDb({ url })
  const second = await openDb({ url })
  return {
    first: kvOnDb(first.db),
    second: kvOnDb(second.db),
    close: async () => {
      await second.close()
      await first.close()
    },
  }
})
