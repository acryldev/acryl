/** Same-origin Host routes for the cloud-sessions client: state, token, boxes, preflight and the move lifecycle. */

import type { Context } from '@deepseek-ai/cordis'
import { Acryl } from '@acryldev/blends'
import { streamSSE } from '@acryldev/blends/streaming'
import { error } from '@acryldev/loopback-http'
import { jsonBody, ownPage, privateApi, readJson } from '@acryldev/loopback-http/router'
import {
  CLOUD_API_PREFIX,
  CLOUD_BOXES_PATH,
  CLOUD_EVENTS_PATH,
  CLOUD_INSPECT_PATH,
  CLOUD_SESSIONS_PATH,
  CLOUD_STATE_PATH,
  CLOUD_TOKEN_PATH,
  type CloudView,
} from './shared.ts'
import type { CloudSessions } from './state.ts'

const record = (value: unknown): Record<string, unknown> | undefined =>
  typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined

/** Every cloud-sessions route, under the plugin's one prefix, for the app's own page only. */
export function cloudRoutes(state: CloudSessions, _ctx: Context): Acryl {
  const app = new Acryl()
    .get(CLOUD_STATE_PATH, ownPage, (c) => c.json(state.view()))
    .get(CLOUD_EVENTS_PATH, ownPage, (c) =>
      streamSSE(c, async (stream) => {
        const ended = new Promise<void>((resolve) => {
          stream.onAbort(resolve)
        })
        let queue: Promise<unknown> = Promise.resolve()
        const enqueue = (write: () => Promise<unknown>): void => {
          queue = queue.then(write).catch(() => {})
        }
        const send = (view: CloudView): void => {
          enqueue(() => stream.writeSSE({ data: JSON.stringify(view) }))
        }
        send(state.view())
        const stop = state.subscribe(() => {
          send(state.view())
        })
        try {
          await ended
        } finally {
          stop()
        }
      }),
    )
    .post(CLOUD_INSPECT_PATH, ownPage, async (c) => {
      const sessionId = c.req.query('sessionId')
      if (sessionId === undefined || sessionId === '')
        return c.json(error('sessionId is needed'), 400)
      return c.json(await state.inspect(sessionId))
    })
    .post(`${CLOUD_SESSIONS_PATH}/:sessionId/inspect`, ownPage, async (c) =>
      c.json(await state.inspect(c.req.param('sessionId'))),
    )
    .post(CLOUD_TOKEN_PATH, ownPage, jsonBody(), async (c) => {
      const body = record(await readJson(c))
      if (body === undefined) return c.json(error('invalid request body'), 400)
      if (typeof body.token !== 'string') return c.json(error('token is needed'), 400)
      return c.json(await state.saveToken(body.token))
    })
    .get(CLOUD_BOXES_PATH, ownPage, async (c) => {
      const sessionId = c.req.query('sessionId')
      if (sessionId === undefined || sessionId === '')
        return c.json(error('sessionId is needed'), 400)
      return c.json(await state.boxes(sessionId))
    })
    .post(CLOUD_BOXES_PATH, ownPage, jsonBody(), async (c) => {
      const body = record(await readJson(c))
      if (body === undefined) return c.json(error('invalid request body'), 400)
      if (
        typeof body.sessionId !== 'string' ||
        typeof body.name !== 'string' ||
        typeof body.organizationId !== 'string'
      ) {
        return c.json(error('sessionId, name and organizationId are needed'), 400)
      }
      return c.json(await state.createBox(body.sessionId, body.name, body.organizationId))
    })
    .get(`${CLOUD_BOXES_PATH}/:boxId`, ownPage, async (c) =>
      c.json(await state.boxStatus(c.req.param('boxId'))),
    )
    .post(`${CLOUD_SESSIONS_PATH}/:sessionId/prepare`, ownPage, jsonBody(), async (c) => {
      const body = record(await readJson(c))
      if (body === undefined || typeof body.boxId !== 'string')
        return c.json(error('boxId is needed'), 400)
      return c.json(await state.prepare(c.req.param('sessionId'), body.boxId))
    })
    .post(`${CLOUD_SESSIONS_PATH}/:sessionId/send`, ownPage, jsonBody(), async (c) => {
      const body = record(await readJson(c))
      if (body === undefined || typeof body.boxId !== 'string')
        return c.json(error('boxId is needed'), 400)
      return c.json(
        await state.send(c.req.param('sessionId'), body.boxId, body.keyRemovalConfirmed === true),
      )
    })
    .post(`${CLOUD_SESSIONS_PATH}/:sessionId/cancel`, ownPage, async (c) =>
      c.json(await state.cancel(c.req.param('sessionId'))),
    )
    .post(`${CLOUD_SESSIONS_PATH}/:sessionId/message`, ownPage, jsonBody(), async (c) => {
      const body = record(await readJson(c))
      if (body === undefined || typeof body.text !== 'string')
        return c.json(error('text is needed'), 400)
      const messageId = typeof body.messageId === 'string' ? body.messageId : undefined
      return c.json(await state.message(c.req.param('sessionId'), body.text, messageId))
    })
    .post(`${CLOUD_SESSIONS_PATH}/:sessionId/bring-back`, ownPage, async (c) =>
      c.json(await state.bringBack(c.req.param('sessionId'))),
    )
    .post(`${CLOUD_SESSIONS_PATH}/:sessionId/retry-merge`, ownPage, async (c) =>
      c.json(await state.retryMerge(c.req.param('sessionId'))),
    )
  return privateApi(CLOUD_API_PREFIX, app)
}
