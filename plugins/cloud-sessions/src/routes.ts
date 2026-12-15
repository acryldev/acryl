/** Same-origin Host routes for the cloud-sessions client: state, its event stream, and the read-only preflight. */

import type { Context } from '@deepseek-ai/cordis'
import { Acryl } from '@acryldev/blends'
import { streamSSE } from '@acryldev/blends/streaming'
import { error } from '@acryldev/loopback-http'
import { ownPage, privateApi } from '@acryldev/loopback-http/router'
import { CLOUD_API_PREFIX, CLOUD_EVENTS_PATH, CLOUD_INSPECT_PATH, CLOUD_STATE_PATH, type CloudView } from './shared.ts'
import type { CloudSessions } from './state.ts'

/** Every cloud-sessions route, under the plugin's one prefix, for the app's own page only. */
export function cloudRoutes(state: CloudSessions, _ctx: Context): Acryl {
  const app = new Acryl()
    .get(CLOUD_STATE_PATH, ownPage, c => c.json(state.view()))
    .get(CLOUD_EVENTS_PATH, ownPage, c => streamSSE(c, async (stream) => {
      const ended = new Promise<void>((resolve) => { stream.onAbort(resolve) })
      let queue: Promise<unknown> = Promise.resolve()
      const enqueue = (write: () => Promise<unknown>): void => { queue = queue.then(write).catch(() => {}) }
      const send = (view: CloudView): void => { enqueue(() => stream.writeSSE({ data: JSON.stringify(view) })) }
      send(state.view())
      const stop = state.subscribe(() => { send(state.view()) })
      try {
        await ended
      } finally {
        stop()
      }
    }))
    .post(CLOUD_INSPECT_PATH, ownPage, async (c) => {
      const sessionId = c.req.query('sessionId')
      if (sessionId === undefined || sessionId === '') return c.json(error('sessionId is needed'), 400)
      return c.json(await state.inspect(sessionId))
    })
  return privateApi(CLOUD_API_PREFIX, app)
}
