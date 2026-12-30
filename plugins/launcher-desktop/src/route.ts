/** Strict same-origin loopback routes for the ACRYL screen. Reads need the app's own page; a change needs the exact `Origin` and a small JSON body. */
import { Acryl } from '@acryldev/blends'
import { error } from '@acryldev/loopback-http'
import { INVALID_JSON, jsonBody, jsonContent, ownPage, privateApi, readJson, type ReportError } from '@acryldev/loopback-http/router'
import {
  LAUNCHER_ADD_PATH, LAUNCHER_ADE_PATH, LAUNCHER_APPLICATIONS_PATH, LAUNCHER_ASSISTANT_FOLDER_PATH, LAUNCHER_BLENDS_PATH, LAUNCHER_BUILD_PATH, LAUNCHER_LINK_ACK_PATH, LAUNCHER_LINK_PATH, LAUNCHER_PLUGIN_CATALOG_PATH, LAUNCHER_TEAM_RELEASE_PATH, LAUNCHER_PLUGIN_PULL_PATH, LAUNCHER_PLUGINS_PATH, LAUNCHER_PUBLISH_PATH, LAUNCHER_PUBLISH_PLAN_PATH, LAUNCHER_SHARE_PATH, LAUNCHER_GITHUB_PATH, LAUNCHER_GITHUB_START_PATH, LAUNCHER_GITHUB_POLL_PATH, LAUNCHER_GITHUB_DISCONNECT_PATH, LAUNCHER_SHARE_PLAN_PATH, LAUNCHER_SHARE_LIVE_PATH, LAUNCHER_SHARE_LIVE_DESCRIBE_PATH, LAUNCHER_SHARE_LIVE_START_PATH, LAUNCHER_SHARE_LIVE_STOP_PATH, LAUNCHER_SHARE_LIVE_CANCEL_PATH, LAUNCHER_API_PREFIX, LAUNCHER_HEALTH_PATH, LAUNCHER_NEW_PATH, LAUNCHER_REMOVE_PATH, LAUNCHER_START_PATH, LAUNCHER_STATE_PATH, LAUNCHER_STOP_PATH, LAUNCHER_UPDATE_PATH, LAUNCHER_UPDATE_SELF_PATH,
  SURFACES, type AppSharePlanRequest, type AppSharePlanView, type AppShareRequest, type NewAppRequest, type PublishPlanRequest, type PublishPlanView, type PublishRequest, type Surface,
} from './contract.ts'
import { RegistryUnavailable } from './registry.ts'
import { LauncherRefusal, type LauncherService } from './service.ts'

const MAX_FIELD = 1024

const record = (value: unknown): Record<string, unknown> | undefined => value !== null && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : undefined
const text = (value: unknown): string | undefined => typeof value === 'string' && value.trim() !== '' && value.length <= MAX_FIELD ? value.trim() : undefined
const onlyKeys = (value: Record<string, unknown>, allowed: readonly string[]): boolean => Object.keys(value).every(key => allowed.includes(key))

function parseOne(field: string) {
  return (value: unknown): string | undefined => {
    const body = record(value)
    return body === undefined || !onlyKeys(body, [field]) ? undefined : text(body[field])
  }
}

function parseNew(value: unknown): NewAppRequest | undefined {
  const body = record(value)
  if (body === undefined || !onlyKeys(body, ['where', 'name', 'starter', 'blend', 'surface'])) return undefined
  const where = text(body.where)
  const name = text(body.name)
  const starter = text(body.starter)
  const blend = text(body.blend)
  const surface = SURFACES.find((known): known is Surface => known === body.surface)
  if (where === undefined || name === undefined || surface === undefined || (starter === undefined) === (blend === undefined)) return undefined
  return { where, name, surface, ...starter === undefined ? {} : { starter }, ...blend === undefined ? {} : { blend } }
}

function parseApplications(value: unknown): { id: string, on: boolean } | undefined {
  const body = record(value)
  if (body === undefined || !onlyKeys(body, ['id', 'on'])) return undefined
  const id = text(body.id)
  return id === undefined || typeof body.on !== 'boolean' ? undefined : { id, on: body.on }
}

const optional = (value: unknown): string | undefined | null => value === undefined ? undefined : text(value) ?? null

function parsePublishPlan(value: unknown): PublishPlanRequest | undefined {
  const body = record(value)
  if (body === undefined || !onlyKeys(body, ['id', 'plugin', 'owner', 'license'])) return undefined
  const id = text(body.id)
  const plugin = text(body.plugin)
  const owner = optional(body.owner)
  const license = optional(body.license)
  if (id === undefined || plugin === undefined || owner === null || license === null) return undefined
  return { id, plugin, ...owner === undefined ? {} : { owner }, ...license === undefined ? {} : { license } }
}

function parsePlan(value: unknown): PublishPlanView | undefined {
  const plan = record(value)
  if (plan === undefined || !Array.isArray(plan.files) || !plan.files.every(file => typeof file === 'string')) return undefined
  const fields = ['owner', 'repo', 'version', 'visibility', 'license', 'integrity', 'digest', 'pullLine'] as const
  if (!fields.every(field => typeof plan[field] === 'string') || typeof plan.createsRepository !== 'boolean') return undefined
  return plan as unknown as PublishPlanView
}

function parsePublish(value: unknown): PublishRequest | undefined {
  const body = record(value)
  if (body === undefined) return undefined
  const { plan, ...rest } = body
  const request = parsePublishPlan(rest)
  const confirmed = parsePlan(plan)
  return request === undefined || confirmed === undefined ? undefined : { ...request, plan: confirmed }
}

function parseSharePlan(value: unknown): AppSharePlanRequest | undefined {
  const body = record(value)
  if (body === undefined || !onlyKeys(body, ['id', 'owner', 'visibility'])) return undefined
  const id = text(body.id)
  const owner = optional(body.owner)
  if (body.visibility !== undefined && body.visibility !== 'private' && body.visibility !== 'public') return undefined
  const visibility = body.visibility as 'private' | 'public' | undefined
  return id === undefined || owner === null ? undefined : { id, ...owner === undefined ? {} : { owner }, ...visibility === undefined ? {} : { visibility } }
}

const nothing = (value: unknown): {} | undefined => (record(value) !== undefined && Object.keys(value as object).length === 0 ? {} : undefined)

function parseShare(value: unknown): AppShareRequest | undefined {
  const body = record(value)
  if (body === undefined) return undefined
  const { plan, ...rest } = body
  const request = parseSharePlan(rest)
  const read = record(plan)
  if (request === undefined || read === undefined || !onlyKeys(read, ['repository', 'create', 'visibility', 'changes'])) return undefined
  const repository = text(read.repository)
  if (repository === undefined || typeof read.create !== 'boolean' || (read.visibility !== 'private' && read.visibility !== 'public')) return undefined
  if (typeof read.changes !== 'number' || !Number.isSafeInteger(read.changes) || read.changes < 0) return undefined
  const confirmed: AppSharePlanView = { repository, create: read.create, visibility: read.visibility, changes: read.changes }
  return { ...request, plan: confirmed }
}

export function launcherRoutes(service: LauncherService, report: ReportError = () => {}): Acryl {
  const app = new Acryl()
  app.get(LAUNCHER_STATE_PATH, ownPage, (c) => c.json(service.state()))
  app.get(LAUNCHER_HEALTH_PATH, ownPage, async (c) => {
    try {
      return c.json({ ...await service.health(), keyMask: service.maskedModelKey() ?? null })
    } catch (cause) {
      report('check this machine', cause)
      return c.json(error('the launcher is unavailable'), 500)
    }
  })

  app.get(LAUNCHER_SHARE_LIVE_PATH, ownPage, async (c) => {
    try {
      return c.json(await service.shareStatuses())
    } catch (cause) {
      report('read Share live', cause)
      return c.json(error('the launcher is unavailable'), 500)
    }
  })
  app.get(LAUNCHER_BLENDS_PATH, ownPage, async (c) => {
    try {
      return c.json({ blends: await service.blends() })
    } catch (cause) {
      if (cause instanceof RegistryUnavailable) return c.json(error(cause.message), 502)
      report('read the registry', cause)
      return c.json(error('the launcher is unavailable'), 500)
    }
  })

  app.get(LAUNCHER_PLUGIN_CATALOG_PATH, ownPage, async (c) => {
    try {
      return c.json(await service.pluginCatalog())
    } catch (cause) {
      if (cause instanceof LauncherRefusal) return c.json(error(cause.message), 409)
      if (cause instanceof RegistryUnavailable) return c.json(error(cause.message), 502)
      report('read the plugin catalog', cause)
      return c.json(error('the launcher is unavailable'), 500)
    }
  })

  /** A question or an action on a running app's door: same-origin JSON in, the answer out. A refusal is 409 with its reason. */
  const ask = <T>(path: string, parse: (value: unknown) => T | undefined, run: (request: T) => Promise<unknown>, operation: string): void => {
    app.post(path, ownPage, jsonContent, jsonBody(), async (c) => {
      const value = await readJson(c)
      if (value === INVALID_JSON) return c.json(error('invalid JSON request'), 400)
      const request = parse(value)
      if (request === undefined) return c.json(error(`invalid ${operation} request`), 400)
      try {
        return c.json(await run(request))
      } catch (cause) {
        if (cause instanceof LauncherRefusal) return c.json(error(cause.message), 409)
        report(operation, cause)
        return c.json(error('the launcher is unavailable'), 500)
      }
    })
  }
  /** A link from the OS protocol handler: the pending request (the Blend to confirm or the refusal), or 429 when the rate limit drops it. */
  app.post(LAUNCHER_LINK_PATH, ownPage, jsonContent, jsonBody(), async (c) => {
    const value = await readJson(c)
    if (value === INVALID_JSON) return c.json(error('invalid JSON request'), 400)
    const body = record(value)
    const url = body === undefined || !onlyKeys(body, ['url']) || typeof body.url !== 'string' || body.url.length === 0 || body.url.length > MAX_FIELD ? undefined : body.url
    if (url === undefined) return c.json(error('invalid link request'), 400)
    try {
      const incoming = await service.openLink(url)
      if (incoming === undefined) return c.json(error('too many links: ignored'), 429)
      return c.json({ incoming })
    } catch (cause) {
      report('open a link', cause)
      return c.json(error('the launcher is unavailable'), 500)
    }
  })
  ask(LAUNCHER_LINK_ACK_PATH, parseOne('nonce'), nonce => { service.ackIncoming(nonce); return Promise.resolve({ ok: true }) }, 'acknowledge a link')
  ask(LAUNCHER_ASSISTANT_FOLDER_PATH, (value) => (record(value) !== undefined && Object.keys(value as object).length === 0 ? {} : undefined), () => Promise.resolve({ folder: service.assistantFolder() }), 'prepare the assistant\'s folder')
  ask(LAUNCHER_PLUGINS_PATH, parseOne('id'), async id => ({ plugins: await service.plugins(id) }), 'list plugins')
  ask(LAUNCHER_PLUGIN_PULL_PATH, (value) => {
    const body = record(value)
    const id = body === undefined || !onlyKeys(body, ['id', 'source']) ? undefined : text(body.id)
    const source = body === undefined ? undefined : text(body.source)
    return id === undefined || source === undefined ? undefined : { id, source }
  }, request => service.pullPlugin(request.id, request.source), 'pull a plugin')
  ask(LAUNCHER_PUBLISH_PLAN_PATH, parsePublishPlan, request => service.publishPlan(request), 'plan a publish')
  ask(LAUNCHER_PUBLISH_PATH, parsePublish, request => service.publish(request), 'publish a plugin')
  ask(LAUNCHER_SHARE_PLAN_PATH, parseSharePlan, request => service.sharePlan(request), 'plan a share')
  ask(LAUNCHER_SHARE_PATH, parseShare, request => service.share(request), 'share an app')
  ask(LAUNCHER_SHARE_LIVE_DESCRIBE_PATH, parseOne('id'), id => service.shareDescribe(id), 'describe Share live')
  ask(LAUNCHER_SHARE_LIVE_START_PATH, parseOne('id'), id => service.shareStart(id), 'start Share live')
  ask(LAUNCHER_SHARE_LIVE_STOP_PATH, parseOne('id'), id => service.shareStop(id), 'stop Share live')
  ask(LAUNCHER_SHARE_LIVE_CANCEL_PATH, parseOne('id'), id => service.shareCancel(id), 'cancel Share live')
  ask(LAUNCHER_GITHUB_PATH, nothing, () => Promise.resolve(service.github()), 'read the GitHub connection')
  ask(LAUNCHER_GITHUB_START_PATH, nothing, () => service.githubStart(), 'start the GitHub sign-in')
  ask(LAUNCHER_GITHUB_POLL_PATH, nothing, () => service.githubPoll(), 'check the GitHub sign-in')
  ask(LAUNCHER_GITHUB_DISCONNECT_PATH, nothing, () => Promise.resolve(service.githubDisconnect()), 'disconnect GitHub')

  /** A change: same-origin JSON in, the new state out. A refusal is 409 with its reason; anything else is reported and 500. */
  const change = <T>(path: string, parse: (value: unknown) => T | undefined, run: (request: T) => void, operation: string): void => {
    app.post(path, ownPage, jsonContent, jsonBody(), async (c) => {
      const value = await readJson(c)
      if (value === INVALID_JSON) return c.json(error('invalid JSON request'), 400)
      const request = parse(value)
      if (request === undefined) return c.json(error(`invalid ${operation} request`), 400)
      try {
        run(request)
        return c.json(service.state())
      } catch (cause) {
        if (cause instanceof LauncherRefusal) return c.json(error(cause.message), 409)
        report(operation, cause)
        return c.json(error('the launcher is unavailable'), 500)
      }
    })
  }
  change(LAUNCHER_ADD_PATH, parseOne('path'), path => { service.add(path) }, 'add an app')
  change(LAUNCHER_REMOVE_PATH, parseOne('id'), id => { service.remove(id) }, 'remove an app')
  change(LAUNCHER_APPLICATIONS_PATH, parseApplications, ({ id, on }) => { service.appShortcut(id, on) }, 'add an app to Applications or take it out')
  change(LAUNCHER_NEW_PATH, parseNew, request => { service.create(request) }, 'make an app')
  change(LAUNCHER_START_PATH, parseOne('id'), id => { service.start(id) }, 'start an app')
  change(LAUNCHER_STOP_PATH, parseOne('id'), id => { service.stop(id) }, 'stop an app')
  change(LAUNCHER_UPDATE_PATH, parseOne('id'), id => { service.update(id) }, 'update an app')
  change(LAUNCHER_BUILD_PATH, parseOne('id'), id => { service.buildInstaller(id) }, 'build an installer')
  change(LAUNCHER_TEAM_RELEASE_PATH, parseOne('id'), id => { service.teamRelease(id) }, 'share an app with the team')
  change(LAUNCHER_UPDATE_SELF_PATH, (value) => { const body = record(value); return body !== undefined && onlyKeys(body, []) ? true : undefined }, () => { service.updateSelf() }, 'update this app')
  change(LAUNCHER_ADE_PATH, (value) => { const surface = parseOne('surface')(value); return surface === 'web' || surface === 'desktop' ? surface : undefined }, surface => { service.openAde(surface) }, 'open ACRYL ADE')
  return privateApi(LAUNCHER_API_PREFIX, app)
}
