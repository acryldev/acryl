/** The install routes of Settings > Agents, for the app's own page only. A request names an agent id and nothing else. */

import { Acryl, type Context } from '@acryldev/blends'
import { failure, isRecord, jsonBody, ownPage, readJson, type ReportError } from '../private-route.ts'
import { WORKSPACE_AGENT_INSTALL_PATH, WORKSPACE_AGENT_UNINSTALL_PATH, type InstallErrorCode } from './install-contract.ts'
import { AgentInstallError, type AgentInstaller } from './install-service.ts'

const STATUS = {
  unknown_agent: 400,
  install_not_possible: 409,
  install_busy: 409,
  install_failed: 500,
} as const satisfies Record<InstallErrorCode, number>

/**
 * GET `agents/install` (what this host can do, and each recipe agent's installed and newest version); POST `agents/install` `{ id }` installs
 * or updates; POST `agents/install/remove` `{ id }` removes. Both answer with the whole view. A refusal is `{ error, code }`.
 */
export function agentInstallRoutes(installer: AgentInstaller, reportError: ReportError): Acryl {
  const change = (operation: 'install' | 'remove') => async (c: Context): Promise<Response> => {
    const body = await readJson(c)
    // Only `id`: there is no field a caller could use to say what runs.
    if (!isRecord(body) || Object.keys(body).length !== 1 || typeof body.id !== 'string') return c.json(failure('invalid agent install request'), 400)
    try {
      return c.json(await installer[operation](body.id))
    } catch (cause) {
      if (cause instanceof AgentInstallError) return c.json({ ...failure(cause.message), code: cause.code }, STATUS[cause.code])
      reportError(`${operation} agent`, cause)
      return c.json({ ...failure('the agent could not be changed'), code: 'install_failed' }, 500)
    }
  }
  return new Acryl()
    .get(WORKSPACE_AGENT_INSTALL_PATH, ownPage, async (c) => {
      try {
        return c.json(await installer.view())
      } catch (cause) {
        reportError('check agent installs', cause)
        return c.json(failure('the install state could not be read'), 500)
      }
    })
    .post(WORKSPACE_AGENT_INSTALL_PATH, ownPage, jsonBody(), change('install'))
    .post(WORKSPACE_AGENT_UNINSTALL_PATH, ownPage, jsonBody(), change('remove'))
}
