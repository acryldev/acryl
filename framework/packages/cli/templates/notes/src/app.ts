import { isAbsolute, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { type AppInstance, instance } from '@acryldev/instance'
import { Context, type Fiber } from '@deepseek-ai/cordis'
import * as db from '../plugins/db-sqlite/src/index.ts'
import * as door from '../plugins/door/src/index.ts'
import { extensions } from '../plugins/extensions/index.ts'
import {
  appPluginNames,
  blueprintsIn,
  compose,
  loadAppPlugins,
  loadManifest,
  type ParameterValue,
} from '../plugins/manifest/index.ts'
import * as nodeServer from '../plugins/node-server/src/index.ts'
import { pluginShare } from '../plugins/plugin-share/index.ts'
import * as router from '../plugins/router/src/index.ts'
import * as shareLive from '../plugins/share-live/index.ts'
import { doorEnabled } from './door.ts'
import { FRAME_MOUNT_PREFIX, routes } from './routes.ts'

/** The plugins this app's code provides. `blend.yaml` chooses, orders and configures them. */
export const registry = {
  'acryl-router': router,
  'acryl-db-sqlite': db,
  'acryl-node-server': nodeServer,
  'acryl-door': door,
  'share-live': shareLive,
  extensions,
  'plugin-share': pluginShare,
  routes,
}

const projectRoot = fileURLToPath(new URL('..', import.meta.url))

/** The manifest next to this app's source. */
export const MANIFEST = join(projectRoot, 'blend.yaml')
/** The app's plugins: the library copies `registry` imports, and the app's own plugins (a feature each), which `blend.yaml` mounts by their folder name. */
const PLUGINS_DIR = join(projectRoot, 'plugins')

/** The manifest, resolved. `createApp` and the tests read it the same way. */
export function readManifest(values?: Readonly<Record<string, ParameterValue>>) {
  return loadManifest(MANIFEST, {
    known: [...Object.keys(registry), ...appPluginNames(PLUGINS_DIR)],
    getBlueprint: blueprintsIn(join(projectRoot, 'blueprints')),
    ...(values ? { values } : {}),
  })
}

/** The manifest without some rows: without its server (and so its door) the app is reached in process, through `root.router.request`; the door is also left out in production. */
function without<M extends { plugins: readonly { use: string }[] }>(
  manifest: M,
  ...uses: string[]
): M {
  return {
    ...manifest,
    plugins: manifest.plugins.map((row) =>
      uses.includes(row.use) ? { ...row, disabled: true } : row,
    ),
  }
}

export interface App {
  readonly root: Context
  /** The address the server listens on; empty when the app was made with `listen: false`. */
  readonly url: string
  stop(): Promise<void>
}

export interface AppOptions {
  readonly values?: Readonly<Record<string, ParameterValue>>
  /** The SQLite file, relative to the app folder; an absolute path is used as it is (tests give a file in a throwaway home). Default: `data/notes.sqlite`. */
  readonly database?: string
  /** The path the app is mounted at; absent on its own server, where it keeps the root, and {@link FRAME_MOUNT_PREFIX} in the frame. */
  readonly prefix?: string
  /** Start the HTTP server (default). Tests pass `false` and call `app.root.router.request(path)`: it needs no port, so it also runs where a sandbox forbids listening. */
  readonly listen?: boolean
}

/** The rows the frame host provides: the app contributes only the plugins that are its own. */
const HOST_ROWS = [
  'instance',
  'acryl-router',
  'acryl-node-server',
  'acryl-web-server',
  'acryl-page',
  'manifest',
  'save',
  'acryl-door',
]

/**
 * The app's rows, composed into `ctx`: the app's own server calls this from `createApp`, and the generated frame layer mounts it as one row, so the frame
 * runs the app exactly as the app's own server does (same rows, same order, same config). `host: true` leaves the infrastructure rows to the frame host,
 * which is where the door lives too, and mounts the app at {@link FRAME_MOUNT_PREFIX}. The `db` row opens the database and applies `migrations/`; the one
 * place that names the SQLite provider is this file (`acrylblends check-deps`), so a different provider is a change here.
 */
export async function composeInto(
  ctx: Context,
  chosen: AppInstance,
  options: AppOptions & { readonly host?: boolean } = {},
): Promise<Fiber[]> {
  const read = readManifest(options.values)
  const own = options.host !== true && options.listen !== false
  // The frame host mounts the app under its own prefix; the app's own server keeps the root.
  const prefix = options.prefix ?? (options.host === true ? FRAME_MOUNT_PREFIX : undefined)
  // Rows left out: the server (and the door, which needs it) when the app is reached in process or inside the frame host; the door when it is switched
  // off.
  const leaveOut = new Set<string>(options.host === true ? HOST_ROWS : [])
  if (!own) leaveOut.add('acryl-node-server').add('acryl-door')
  if (!doorEnabled()) leaveOut.add('acryl-door')
  // A pull runs a stranger's code and a publish leaves the machine: development only, like the door.
  if (process.env.NODE_ENV === 'production') leaveOut.add('plugin-share')
  const manifest = without(read, ...leaveOut)
  // The rows that name one of the app's own plugin folders (a feature: plugins/<name>/ and its row) rather than a registry import. Each one that runs
  // is imported here; all of them, off or on, belong to their row, so the extensions row never starts them a second time.
  const ownRows = [
    ...new Set(read.plugins.map((row) => row.use).filter((use) => !Object.hasOwn(registry, use))),
  ]
  const ownPlugins = await loadAppPlugins(
    PLUGINS_DIR,
    ownRows.filter((use) => manifest.plugins.some((row) => row.use === use && !row.disabled)),
  )
  const file = options.database ?? 'data/notes.sqlite'
  return compose(
    ctx,
    manifest,
    { ...registry, ...ownPlugins },
    {
      db: {
        path: isAbsolute(file) ? file : resolve(projectRoot, file),
        migrations: join(projectRoot, 'migrations'),
      },
      // The routes row mounts the app (and its client modules) at the prefix the frame host chose.
      routes: { ...(prefix === undefined ? {} : { prefix }) },
      // The app's own plugins live in plugins/, next to the plugins copied from the library (plugins/library.json lists those, so they are not installed twice).
      // In production they start read-only from where they are deployed: the app keeps its features, and nothing can be installed while it runs.
      extensions: {
        ...(process.env.NODE_ENV === 'production' ? { readOnly: true } : {}),
        sources: [{ dir: PLUGINS_DIR, trust: 'install' }],
        rows: ownRows,
        // Installed plugins are not shared by default; only names the manifest lists under spec.sharedPlugins are.
        shared:
          (read as unknown as { readonly sharedPlugins?: readonly string[] }).sharedPlugins ?? [],
        // Messages name a route as the plugin wrote it, not under the frame's canvas prefix.
        ...(prefix === undefined ? {} : { routePrefix: prefix }),
      },
      // Pulled plugins go where the extensions row installs from.
      'plugin-share': { dir: PLUGINS_DIR },
      // Only the app's own server listens; the frame host owns the server and its port.
      ...(own ? { server: { port: chosen.port.start, scan: chosen.port.scan ? 20 : 0 } } : {}),
    },
  )
}

/** The app: `instance` first (where it lives, chosen at run time), then the manifest's rows in order. */
export async function createApp(chosen: AppInstance, options: AppOptions = {}): Promise<App> {
  const root = new Context()
  const first = root.plugin(instance, chosen)
  await first.await()
  const fibers: Fiber[] = [first, ...(await composeInto(root, chosen, options))]
  return {
    root,
    url: options.listen === false ? '' : root.nodeServer.url,
    async stop() {
      for (const fiber of [...fibers].reverse()) await fiber.dispose()
    },
  }
}
