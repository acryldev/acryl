/**
 * The operator's routes: an agent's shell on this machine, through `.acryl/bin/acryl`. Loopback only, with this run's secret.
 *
 * `POST <prefix>/call` takes `{ verb, args }` and answers {@link CallResponse}; `GET <prefix>/verbs` lists the verbs. A caller that goes
 * away aborts its call through the request's signal.
 */

import { Acryl } from '@acryldev/router'
import { UiControlError } from '../page/protocol.ts'
import { Door, DoorError, type PublishPlanView } from './door.ts'
import { error, INVALID_JSON, jsonBody, operatorOnly, readJson, type ReportError } from './http.ts'

export type CallResponse =
  | { readonly ok: true; readonly value: unknown; readonly text: string }
  | { readonly ok: false; readonly code: string; readonly message: string }

/** The app's own share-live service (the plugin provides it); absent in an app made before Share live. */
export interface ShareLivePort {
  status(): Promise<unknown>
  describe(): Promise<unknown>
  start(): Promise<unknown>
  stop(): Promise<unknown>
  cancel(): Promise<unknown>
}

export function operatorRoutes(prefix: string, secret: string, door: Door, reportError: ReportError, shareLive?: () => ShareLivePort | undefined): Acryl {
  return new Acryl()
    .get(`${prefix}/verbs`, operatorOnly(secret), c => c.json({ verbs: door.availableVerbs() }))
    .post(`${prefix}/call`, operatorOnly(secret), jsonBody, async (c) => {
      const body = await readJson(c)
      if (body === INVALID_JSON || typeof body !== 'object' || body === null || typeof (body as { verb?: unknown }).verb !== 'string') {
        return c.json({ ok: false, code: 'invalid', message: 'the body is { verb, args }' } satisfies CallResponse, 400)
      }
      const { verb, args } = body as { verb: string; args?: unknown }
      try {
        const answer = await door.run(verb, args, c.req.raw.signal)
        return c.json({ ok: true, value: answer.value, text: answer.text } satisfies CallResponse)
      } catch (cause) {
        if (cause instanceof UiControlError || cause instanceof DoorError) {
          return c.json({ ok: false, code: cause.code, message: cause.message } satisfies CallResponse, cause.code === 'invalid' || cause.code === 'unknown-verb' ? 400 : 200)
        }
        reportError(`run the door verb ${verb}`, cause)
        return c.json(error('the verb could not be run'), 500)
      }
    })
    // Share live: the Control Center's calls, not verbs, so MCP and the chat never offer them. An app made before the plugin has no service and is told
    // to update; the key itself stays in the app's home and never appears in this answer.
    .post(`${prefix}/share-live`, operatorOnly(secret), jsonBody, async (c) => {
      const body = await readJson(c)
      const op = body !== INVALID_JSON && typeof body === 'object' && body !== null ? (body as { op?: unknown }).op : undefined
      if (op !== 'status' && op !== 'describe' && op !== 'start' && op !== 'stop' && op !== 'cancel') {
        return c.json({ ok: false, code: 'invalid', message: 'the body is { op: status | describe | start | stop | cancel }' } satisfies CallResponse, 400)
      }
      const service = shareLive?.()
      if (service === undefined) return c.json({ ok: false, code: 'unavailable', message: 'This app was made before Share live: update it to share it live.' } satisfies CallResponse, 404)
      try {
        const value: unknown = op === 'describe' ? await service.describe() : op === 'start' ? await service.start() : op === 'stop' ? await service.stop() : op === 'cancel' ? await service.cancel() : await service.status()
        return c.json({ ok: true, value, text: '' } satisfies CallResponse)
      } catch (cause) {
        const message = cause instanceof Error ? cause.message : String(cause)
        return c.json({ ok: false, code: 'failed', message } satisfies CallResponse)
      }
    })
    // A person's yes to a plan, from the prompt in their own terminal. Not a verb, so MCP and the chat do not offer it. An agent with this machine's
    // secret could still reach it: the door keeps honest agents from publishing by accident, the person's account is the real boundary.
    .post(`${prefix}/publish-confirmed`, operatorOnly(secret), jsonBody, async (c) => {
      const body = await readJson(c)
      const { name, confirm, owner, license, to, scope, registry } = (body === INVALID_JSON || typeof body !== 'object' || body === null ? {} : body) as { name?: unknown; confirm?: unknown; owner?: unknown; license?: unknown; to?: unknown; scope?: unknown; registry?: unknown }
      if (typeof name !== 'string' || typeof confirm !== 'object' || confirm === null) {
        return c.json({ ok: false, code: 'invalid', message: 'the body is { name, confirm }' } satisfies CallResponse, 400)
      }
      try {
        const value = await door.publishConfirmed(name, confirm as PublishPlanView, {
          ...(typeof owner === 'string' ? { owner } : {}),
          ...(typeof license === 'string' ? { license } : {}),
          ...(to === 'npm' ? { to } : {}),
          ...(typeof scope === 'string' ? { scope } : {}),
          ...(typeof registry === 'string' ? { registry } : {}),
        })
        return c.json({ ok: true, value, text: JSON.stringify(value, null, 2) } satisfies CallResponse)
      } catch (cause) {
        if (cause instanceof DoorError) return c.json({ ok: false, code: cause.code, message: cause.message } satisfies CallResponse, 409)
        reportError('publish a plugin', cause)
        return c.json(error('the plugin could not be published'), 500)
      }
    })
}
