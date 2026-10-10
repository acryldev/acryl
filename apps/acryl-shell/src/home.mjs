// Where an ACRYL shell keeps its data, decided from the caller's environment. Pure, so the launcher's choice is tested against the runtime's own
// `hostedInstance` (the services side derives the same instance from the engine home the shell was started on).
import { basename, dirname, join } from 'node:path'

const ENGINE_DIR_NAME = '.dsh'

/**
 * @param env - the process environment.
 * @param osHome - the OS user's home directory.
 * @returns the engine home (`DSH_HOME`) and, for a home the caller pinned, the folder that holds the chat's first workspace.
 * An unpinned shell uses `~/.acryl/.dsh` and DeepSeek's default workspace under the OS user's Documents; a pinned one (a test, a throwaway home, an
 * app folder) must not touch the OS user's Documents, so its first workspace lives inside its own home, as every non-default ACRYL instance does.
 */
export function resolveHomes(env, osHome) {
  const pinned = (env.DSH_HOME ?? '').trim() !== ''
  const acrylHome = (env.ACRYL_HOME ?? '').trim()
  const dshHome = pinned ? env.DSH_HOME.trim() : acrylHome !== '' ? join(acrylHome, ENGINE_DIR_NAME) : join(osHome, '.acryl', ENGINE_DIR_NAME)
  const isolated = pinned || acrylHome !== ''
  const home = basename(dshHome) === ENGINE_DIR_NAME ? dirname(dshHome) : join(dshHome, 'acryl')
  return { dshHome, ...(isolated ? { documentsDirectory: join(home, 'documents') } : {}) }
}
