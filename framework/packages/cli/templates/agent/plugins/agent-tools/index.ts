/**
 * The app's agent tools for the ACRYL frame chat: the "builds itself" half of the agent template.
 *
 * The chat is DSH's (the frame's right panel, the model connected once in Settings > Models). Its tools
 * come from DSH's `tools` registry; this plugin registers the app's own with `defineTool`: list the
 * plugins, read or write a plugin's files under `plugins/`, install or update it live (with rollback),
 * remove it, or package it as a standalone plugin. Writes stay inside `plugins/`. The tools register in
 * `ctx.effect`, so they leave with the plugin; without a `tools` service (the app on its own server)
 * the row stays PENDING and the app still runs.
 */
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, extname, isAbsolute, join, normalize, relative, resolve, sep } from 'node:path'
import type {} from '@acryldev/instance'
import type { Context } from '@deepseek-ai/cordis'
import { defineTool } from '@deepseek-ai/dsh-tools'
import { NAME } from '../extensions/index.ts'
import { packagePlugin } from '../plugin-share/package.ts'

export const name = 'agent-tools'
export const inject = ['extensions', 'tools', 'appInstance']

export interface AgentToolsConfig {
  /** Where the chat writes plugins. Defaults to `<project>/plugins`. Must be one of the extensions sources. */
  readonly dir?: string
  /** Where `package_plugin` writes standalone packages. Defaults to `<project>/plugin-packages`. */
  readonly packagesDir?: string
}

class AgentToolsError extends Error {
  override name = 'AgentToolsError'
}

const EXTENSIONS = new Set(['.ts', '.js', '.mjs', '.json', '.md'])
const MAX_BYTES = 256 * 1024

const output = {
  schema: { type: 'string' as const },
  render: (_args: unknown, value: string) => [{ type: 'text' as const, text: value }],
}

function pluginName(input: unknown): string {
  const value = (input as { name?: unknown } | undefined)?.name
  if (typeof value !== 'string' || !NAME.test(value))
    throw new AgentToolsError('name must be lowercase letters, digits and dashes')
  return value
}

/** A relative file path inside a plugin folder, or an error. */
function safeFile(path: string): string {
  const clean = normalize(path)
  if (isAbsolute(path) || clean.startsWith('..') || clean.split(sep).includes('..'))
    throw new AgentToolsError(`"${path}" must be a path inside the plugin folder`)
  if (!EXTENSIONS.has(extname(clean)))
    throw new AgentToolsError(`"${path}": only ${[...EXTENSIONS].join(', ')} files may be written`)
  return clean
}

export function apply(ctx: Context, config: AgentToolsConfig = {}): void {
  const dir = resolve(config.dir ?? join(ctx.appInstance.root, 'plugins'))
  if (!ctx.extensions.sources.some((source) => resolve(source.dir) === dir)) {
    throw new AgentToolsError(
      `the agent tools write into ${dir}, which is not an extensions source; add it to the extensions plugin's sources`,
    )
  }
  const folder = (plugin: string) => join(dir, plugin)
  const register = (tool: ReturnType<typeof defineTool>) =>
    ctx.effect(() => ctx.tools.register(tool), `agent-tools: ${tool.name}`)

  register(
    defineTool({
      name: 'list_plugins',
      description:
        'List the plugins installed in this app and their state (active, pending with what they wait for), and the plugin folders not installed yet.',
      parameters: {},
      output,
      async execute() {
        return JSON.stringify({
          installed: ctx.extensions.list(),
          notInstalled: ctx.extensions.pending(),
        })
      },
    }),
  )

  register(
    defineTool({
      name: 'read_plugin',
      description:
        'Read a file of a plugin in this app: input { name, file? } (default index.ts). Returns its text.',
      parameters: {
        name: {
          type: 'string',
          required: true,
          description: 'The plugin folder name: lowercase letters, digits and dashes.',
        },
        file: { type: 'string', description: 'A file inside the plugin folder; default index.ts.' },
      },
      output,
      async execute(args) {
        const plugin = pluginName(args)
        const file = safeFile(args.file ?? 'index.ts')
        const path = join(folder(plugin), file)
        if (!existsSync(path)) throw new AgentToolsError(`${plugin}/${file} does not exist`)
        return JSON.stringify({ name: plugin, file, text: readFileSync(path, 'utf8') })
      },
    }),
  )

  register(
    defineTool({
      name: 'write_plugin',
      description:
        'Write files of a plugin into this app\'s plugins folder: input { name, files: { "index.ts": "..." } }. The folder is created; other files are kept. A plugin folder has an index.ts exporting name, inject and apply(ctx). Returns { ok, name, dir, written }.',
      parameters: {
        name: {
          type: 'string',
          required: true,
          description: 'The plugin folder name: lowercase letters, digits and dashes.',
        },
        files: {
          type: 'object',
          additionalProperties: true,
          required: true,
          description:
            'Files to write: relative path (.ts, .js, .mjs, .json or .md) to its text, e.g. {"index.ts": "..."}.',
        },
      },
      output,
      async execute(args) {
        const plugin = pluginName(args)
        const files = args.files as Record<string, unknown>
        const entries = Object.entries(files)
        const bytes = entries.reduce(
          (total, [, text]) => total + Buffer.byteLength(String(text)),
          0,
        )
        if (entries.length === 0) throw new AgentToolsError('files is empty')
        if (bytes > MAX_BYTES)
          throw new AgentToolsError(`files are ${bytes} bytes; the limit is ${MAX_BYTES}`)
        // Check every file before writing any: a refused file leaves the plugin as it was.
        const checked: Array<{ file: string; text: string }> = []
        for (const [path, text] of entries) {
          if (typeof text !== 'string')
            throw new AgentToolsError(`${path}: the content must be text`)
          const file = safeFile(path)
          if (relative(folder(plugin), join(folder(plugin), file)).startsWith('..'))
            throw new AgentToolsError(`"${path}" leaves the plugin folder`)
          checked.push({ file, text })
        }
        const written: string[] = []
        for (const { file, text } of checked) {
          const target = join(folder(plugin), file)
          mkdirSync(dirname(target), { recursive: true })
          writeFileSync(target, text)
          written.push(file)
        }
        return JSON.stringify({ ok: true, name: plugin, dir: folder(plugin), written })
      },
    }),
  )

  register(
    defineTool({
      name: 'install_plugin',
      description:
        "Install or update a plugin from its folder in this app's plugins folder, live: input { name }. Returns its real state (active, pending with what it waits for, or the error, with the previous version restored).",
      parameters: {
        name: {
          type: 'string',
          required: true,
          description: 'The plugin folder name: lowercase letters, digits and dashes.',
        },
      },
      output,
      async execute(args) {
        return JSON.stringify(await ctx.extensions.install(folder(pluginName(args))))
      },
    }),
  )

  register(
    defineTool({
      name: 'remove_plugin',
      description:
        'Remove an installed plugin from the running app: input { name, deleteSource? }. deleteSource true also deletes its folder.',
      parameters: {
        name: {
          type: 'string',
          required: true,
          description: 'The plugin folder name: lowercase letters, digits and dashes.',
        },
        deleteSource: {
          type: 'boolean',
          description: 'Also delete the plugin folder in plugins/.',
        },
      },
      output,
      async execute(args) {
        const plugin = pluginName(args)
        const result = await ctx.extensions.remove(plugin)
        if (args.deleteSource === true && existsSync(folder(plugin))) {
          rmSync(folder(plugin), { recursive: true, force: true })
        }
        return JSON.stringify(result)
      },
    }),
  )

  const packagesDir = resolve(config.packagesDir ?? join(ctx.appInstance.root, 'plugin-packages'))
  register(
    defineTool({
      name: 'package_plugin',
      description:
        'Turn a plugin into a standalone package other apps can pull: input { name, description? }. Writes the package folder and its release .tgz, the same bytes on every OS. Returns the folder, the file, its sha512 and its content digest.',
      parameters: {
        name: {
          type: 'string',
          required: true,
          description: 'The plugin folder name: lowercase letters, digits and dashes.',
        },
        description: { type: 'string', description: 'One line describing the plugin package.' },
      },
      output,
      async execute(args) {
        const plugin = pluginName(args)
        if (
          !existsSync(join(folder(plugin), 'index.ts')) &&
          !existsSync(join(folder(plugin), 'index.js'))
        ) {
          throw new AgentToolsError(
            `${plugin} has no index.ts in ${folder(plugin)}; write it first`,
          )
        }
        const description = args.description ?? `The ${plugin} Cordis plugin.`
        try {
          return JSON.stringify({
            ok: true,
            name: plugin,
            ...(await packagePlugin(folder(plugin), packagesDir, plugin, description)),
          })
        } catch (cause) {
          throw new AgentToolsError(
            `${plugin}: ${cause instanceof Error ? cause.message : String(cause)}`,
          )
        }
      },
    }),
  )
}
