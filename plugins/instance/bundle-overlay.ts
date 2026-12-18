/**
 * The frame host's first preload in a desktop product (`--import`, before the node server's): it registers `bundle.ts`'s resolver, so the Program
 * resolves from the bundle and the person's files from the app's source. A no-op in an app made with `acrylblends init`, which is one folder.
 */
import { createRequire, registerHooks } from 'node:module'
import { appTree, installRequireResolveFallback, overlayResolve } from './bundle.ts'
import { PROGRAM_ENV } from './index.ts'

/**
 * Whether this Node runs `require.resolve` through `registerHooks`' resolve hook: from Node 24.15, not in Node 22.15–22.x or Node 24.0–24.14.
 * The probe only asks whether the hook is called; whether its relative specifier resolves does not matter.
 */
function requireResolveRunsHooks(): boolean {
  let called = false
  const probe = registerHooks({
    resolve(specifier, context, nextResolve) {
      called = true
      return nextResolve(specifier, context)
    },
  })
  try {
    createRequire(import.meta.url).resolve('./bundle.ts')
  } catch {
    // The hook runs before resolution, so a missing file does not hide the answer.
  } finally {
    probe.deregister()
  }
  return called
}

const program = process.env[PROGRAM_ENV]?.trim()
const tree = program ? appTree(process.env, program) : undefined
if (tree !== undefined) {
  const requireResolveHooked = requireResolveRunsHooks()
  registerHooks({ resolve: overlayResolve(tree) })
  if (!requireResolveHooked) installRequireResolveFallback(tree)
}
