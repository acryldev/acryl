import { execFileSync, spawnSync } from 'node:child_process'
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import { FRAME_PACKAGES } from '../src/ide-profile'
import {
  closure,
  copyPlugin,
  HELP,
  type Io,
  isOmitted,
  mergeDependencies,
  mergeTooling,
  nameFrom,
  parseInitOptions,
  readLibrary,
  readTemplatePlugins,
  runCli,
  TEMPLATE_SUMMARY,
  TEMPLATES,
  templatesRoot,
  UsageError,
  VERSION,
} from '../src/index'

const scratch = mkdtempSync(join(tmpdir(), 'acrylblends-cli-test-'))
/** The version of a packaged library plugin in this workspace: what a new app installs, exactly (spec 051 T011). */
const workspaceVersion = (plugin: string, group = 'plugins'): string =>
  (
    JSON.parse(
      readFileSync(
        join(import.meta.dirname, '..', '..', '..', '..', group, plugin, 'package.json'),
        'utf8',
      ),
    ) as { version: string }
  ).version
afterAll(() => rmSync(scratch, { recursive: true, force: true }))

/** A test Io: captures output, answers prompts from a list, and records install calls. */
function fakeIo(options: { answers?: string[]; installCode?: number } = {}) {
  const out: string[] = []
  const err: string[] = []
  const installed: string[] = []
  const answers = options.answers ? [...options.answers] : undefined
  const io: Io = {
    stdout: { write: (text: string) => out.push(text) },
    stderr: { write: (text: string) => err.push(text) },
    cwd: scratch,
    ask: answers ? async () => answers.shift() ?? '' : undefined,
    install: async (directory) => {
      installed.push(directory)
      return options.installCode ?? 0
    },
  }
  return { io, out: () => out.join(''), err: () => err.join(''), installed }
}

const manifest = (dir: string) => JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8'))

describe('templates', () => {
  it('are exactly the folders of templates/, each with a one-line summary, and the help lists them all', () => {
    expect(readdirSync(templatesRoot()).sort()).toEqual([...TEMPLATES].sort())
    expect(Object.keys(TEMPLATE_SUMMARY).sort()).toEqual([...TEMPLATES].sort())
    for (const name of TEMPLATES)
      expect(HELP).toContain(`${name.padEnd(7)} ${TEMPLATE_SUMMARY[name]}`)
  })

  it('init accepts every template by name, and the old create name acryl-app means agent', () => {
    for (const name of TEMPLATES)
      expect(parseInitOptions(['app', '--template', name]).template).toBe(name)
    expect(parseInitOptions(['app', '--template', 'acryl-app']).template).toBe('agent')
    expect(() => parseInitOptions(['app', '--template', 'nope'])).toThrow(/unknown template/)
  })

  it.each(TEMPLATES)(
    '%s lists library plugins that exist, and declares only typescript of its own (the .tsx hook compiles with it at start, so a production install needs it)',
    (template) => {
      const library = readLibrary()
      for (const name of readTemplatePlugins(join(templatesRoot(), template)))
        expect(library.has(name)).toBe(true)
      // The Cordis templates made for the web also depend on the framework package, for its command (check-deps, build-client) and its browser files.
      // Every template depends on the framework: a shared plugin imports it, and the app runs it.
      expect(manifest(join(templatesRoot(), template)).dependencies).toEqual({
        '@acryldev/blends': '__ACRYLBLENDS_RANGE__',
        typescript: '6.0.3',
        // The agent template's agent-tools plugin defines the chat's tools with defineTool from @deepseek-ai/dsh-tools.
        ...(template === 'agent' ? { '@deepseek-ai/dsh-tools': '0.3.0-rc.4' } : {}),
      })
    },
  )
})

describe('what an app needs at run time is not also a development dependency', () => {
  const manifestIn = (dir: string) =>
    JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8')) as {
      dependencies?: Record<string, string>
      devDependencies?: Record<string, string>
    }
  const appWith = (name: string, manifest: object): string => {
    const dir = join(scratch, name)
    mkdirSync(dir, { recursive: true })
    writeFileSync(join(dir, 'package.json'), JSON.stringify({ name, ...manifest }))
    return dir
  }

  it('a run-time dependency added after a development one of the same name takes its place (npm lets the development entry win, and --omit=dev would leave it out)', () => {
    const dir = appWith('dev-first', { devDependencies: { ws: '8.21.3', vitest: '4' } })
    mergeDependencies(dir, { ws: '8.21.3' })
    expect(manifestIn(dir).dependencies).toEqual({ ws: '8.21.3' })
    expect(manifestIn(dir).devDependencies).toEqual({ vitest: '4' })
  })

  it('a plugin that asks for a newer version moves the app forward, because its code was written against that version', () => {
    const dir = appWith('older-pin', { dependencies: { core: '0.4.0', caret: '^1.2.0' } })
    expect(mergeDependencies(dir, { core: '0.5.0', caret: '1.3.0' })).toEqual(['core', 'caret'])
    expect(manifestIn(dir).dependencies).toEqual({ caret: '1.3.0', core: '0.5.0' })
  })

  it('a plugin never moves the app back, and leaves a tag or a path alone', () => {
    const dir = appWith('newer-pin', {
      dependencies: { core: '0.6.0', same: '1.0.0', tagged: 'latest', local: 'file:../x' },
    })
    expect(
      mergeDependencies(dir, { core: '0.5.0', same: '1.0.0', tagged: '9.0.0', local: '9.0.0' }),
    ).toEqual([])
    expect(manifestIn(dir).dependencies).toEqual({
      core: '0.6.0',
      local: 'file:../x',
      same: '1.0.0',
      tagged: 'latest',
    })
  })

  it('a development dependency of a package the app already needs at run time is not added', () => {
    const dir = appWith('runtime-first', { dependencies: { ws: '8.21.3' } })
    expect(
      mergeTooling(dir, { devDependencies: { ws: '8.21.3', tsx: '4' } }).devDependencies,
    ).toEqual(['tsx'])
    expect(manifestIn(dir).devDependencies).toEqual({ tsx: '4' })
  })

  it('an agent app made by init carries the chat tools dependency and none of the old agent stack', async () => {
    const session = fakeIo()
    expect(await runCli(['init', 'agent-current', '--template', 'agent', '-y'], session.io)).toBe(0)
    const dir = join(scratch, 'agent-current')
    expect(manifestIn(dir).dependencies?.['@deepseek-ai/dsh-tools']).toBeDefined()
    expect(existsSync(join(dir, 'plugins/agent-tools/index.ts'))).toBe(true)
    for (const old of ['agent', 'agent-panel', 'builder', 'openai', 'state', 'tasks'])
      expect(existsSync(join(dir, 'plugins', old)), old).toBe(false)
  })
})

describe('a coding agent in a generated app', () => {
  it.each(TEMPLATES)(
    '%s: docs/framework is inside the app, and AGENTS.md and CLAUDE.md point to it',
    async (template) => {
      const session = fakeIo()
      expect(
        await runCli(['init', `app-${template}`, '--template', template, '-y'], session.io),
      ).toBe(0)
      const dir = join(scratch, `app-${template}`)
      const agents = readFileSync(join(dir, 'AGENTS.md'), 'utf8')
      expect(agents).toContain(`# app-${template}`)
      expect(agents).toContain('docs/framework/README.md')
      expect(agents).not.toContain('__APP_NAME__')
      expect(agents).toContain(`## This app (${template})`)
      // CLAUDE.md is an import of AGENTS.md, never a second copy that can drift.
      expect(readFileSync(join(dir, 'CLAUDE.md'), 'utf8')).toBe('@AGENTS.md\n')
      expect(agents).toContain('## Defaults you can swap')
      // One skills folder; activation links it for Claude Code (templates may not carry symlinks).
      expect(existsSync(join(dir, '.claude/skills'))).toBe(false)
      const appSkill = readFileSync(join(dir, '.agents/skills/acryl-app/SKILL.md'), 'utf8')
      expect(appSkill).toContain(`Working in app-${template}`)
      const pluginSkill = readFileSync(join(dir, '.agents/skills/cordis-plugin/SKILL.md'), 'utf8')
      expect(pluginSkill).toContain('Adding a Cordis plugin')
      // One plugin folder: the generated text and both skills name no second one except to forbid it.
      for (const text of [agents, appSkill, pluginSkill])
        expect(
          text.replace(
            /Do not create `src\/plugins\/` or `extensions\/`\.|There is no `src\/plugins\/` and no `extensions\/`\./gu,
            '',
          ),
        ).not.toMatch(/src\/plugins|extensions\//u)
      const ignored = readFileSync(join(dir, '.gitignore'), 'utf8').split('\n')
      expect(ignored).toContain('.acryl/')
      // The engine reads a key from a .env in the app's folder: never committed, so never pushed or shared.
      expect(ignored).toEqual(expect.arrayContaining(['.env', '.env.*']))
      for (const page of [
        'README.md',
        'api/routing.md',
        'api/request.md',
        'api/context.md',
        'api/summary.md',
        'guides/validation.md',
        'guides/helpers.md',
        'cordis/migration-from-0-4.md',
      ])
        expect(existsSync(join(dir, 'docs/framework', page))).toBe(true)
      expect(existsSync(join(dir, 'docs/framework/upstream.json'))).toBe(false)
      expect(existsSync(join(dir, 'docs/framework/UPSTREAM.md'))).toBe(false)
      expect(existsSync(join(dir, 'AGENTS.md.bak'))).toBe(false)
      // every page the README links exists in the copy
      for (const [, target] of readFileSync(join(dir, 'docs/framework/README.md'), 'utf8').matchAll(
        /\]\((?!http|#)([^)#]+)/g,
      ))
        expect(existsSync(join(dir, 'docs/framework', target as string)), String(target)).toBe(true)
    },
  )
})

describe('library', () => {
  it('orders each plugin after what it requires, without duplicates', () => {
    const names = closure(['node-server', 'instance', 'router'], readLibrary()).map(
      (plugin) => plugin.name,
    )
    expect(names).toEqual(['router', 'node-server', 'instance'])
  })

  it('refuses an unknown plugin and names who required it', () => {
    expect(() => closure(['nope'], readLibrary())).toThrow(/no plugin "nope"/)
  })

  it('every plugin states the services it provides and injects, and every injected service has a provider', () => {
    const library = [...readLibrary().values()] as unknown as Array<{
      name: string
      inject: string[]
      provides: string[]
    }>
    const provided = new Set(library.flatMap((plugin) => plugin.provides))
    for (const plugin of library) {
      expect(Array.isArray(plugin.provides) && Array.isArray(plugin.inject), plugin.name).toBe(true)
      for (const service of plugin.inject)
        expect(provided.has(service), `${plugin.name} injects ${service}`).toBe(true)
    }
  })

  it('every plugin depends only on the named run-time packages', () => {
    const allowed = new Set([
      '@deepseek-ai/cordis',
      '@deepseek-ai/schemastery',
      '@acryldev/app-persistence',
      '@acryldev/blends-core',
      '@acryldev/plugin-hub-core',
      '@acryldev/share',
      'node-pty',
      'ws',
      'yaml',
    ])
    for (const plugin of readLibrary().values()) {
      for (const name of Object.keys(plugin.dependencies)) expect(allowed.has(name)).toBe(true)
    }
  })
})

describe('vendored framework plugins', () => {
  it('copy their source with the plugins they require, and leave out tests and what an app cannot type-check', () => {
    const library = readLibrary()
    const names = closure(['state'], library).map((plugin) => plugin.name)
    expect(names).toEqual(['router', 'state'])
    const app = mkdtempSync(join(tmpdir(), 'vendored-copy-'))
    try {
      for (const plugin of closure(['state'], library)) copyPlugin(plugin, app)
      const copied = (path: string) => existsSync(join(app, 'plugins', path))
      expect(copied('router/src/index.ts')).toBe(true)
      expect(copied('state/src/index.ts')).toBe(true)
      // A package is copied as its source: no build files, tests or manifest of the repository.
      expect(copied('@acryldev/state/package.json')).toBe(false)
      expect(copied('state/tsdown.config.ts')).toBe(false)
      expect(copied('state/tests')).toBe(false)
      expect(copied('state/LICENSE')).toBe(true)
      expect(copied('state/src/react.ts')).toBe(false)
      expect(copied('state/tests')).toBe(false)
      expect(copied('state/plugin.json')).toBe(false)
    } finally {
      rmSync(app, { recursive: true, force: true })
    }
  })
})

describe('declared built includes', () => {
  it('copies only the declared built file beside a source package and leaves its other lib files behind', () => {
    const library = mkdtempSync(join(tmpdir(), 'include-lib-'))
    const app = mkdtempSync(join(tmpdir(), 'include-app-'))
    try {
      const folder = join(library, 'demo')
      mkdirSync(join(folder, 'src'), { recursive: true })
      mkdirSync(join(folder, 'lib'), { recursive: true })
      writeFileSync(join(folder, 'plugin.json'), JSON.stringify({ name: 'demo' }))
      writeFileSync(
        join(folder, 'package.json'),
        JSON.stringify({ name: '@acryldev/demo', version: '0.0.1' }),
      )
      writeFileSync(join(folder, 'LICENSE'), 'MIT')
      writeFileSync(join(folder, 'src', 'index.ts'), 'export {}')
      writeFileSync(join(folder, 'lib', 'page-runtime.js'), 'export {}')
      writeFileSync(join(folder, 'lib', 'index.js'), 'export {}')
      copyPlugin(
        {
          name: 'demo',
          description: '',
          requires: [],
          dependencies: {},
          entries: { '': 'src/index.ts' },
          include: ['lib/page-runtime.js'],
        },
        app,
        library,
      )
      const copied = (path: string) => existsSync(join(app, 'plugins', 'demo', path))
      expect(copied('src/index.ts')).toBe(true)
      expect(copied('lib/page-runtime.js')).toBe(true)
      expect(copied('lib/index.js')).toBe(false)
    } finally {
      rmSync(library, { recursive: true, force: true })
      rmSync(app, { recursive: true, force: true })
    }
  })
})

describe('omit patterns', () => {
  it('match exact paths and globs: * within a folder name, ** across folders', () => {
    const omit = ['src/react.ts', '**/*.test.*', '**/*.case.ts', 'fixtures/**']
    for (const path of [
      'src/react.ts',
      'a.test.ts',
      'src/core/app.test.ts',
      'src/core/helper/streaming/sse.test.tsx',
      'src/core/router/common.case.ts',
      'fixtures/data.json',
      'fixtures/deep/er/data.json',
    ])
      expect(isOmitted(path, omit), path).toBe(true)
    for (const path of [
      'src/index.ts',
      'src/core/app.ts',
      'src/core/latest.tsx',
      'src/core/testing.ts',
      'src/core/test/helper.ts',
      'src/react.tsx',
      'fixtures.ts',
    ])
      expect(isOmitted(path, omit), path).toBe(false)
    expect(isOmitted('anything', undefined)).toBe(false)
    expect(isOmitted('a.b', ['a.b'])).toBe(true)
    expect(isOmitted('axb', ['a.b'])).toBe(false)
  })

  it('keep colocated test files out of an app while the sources arrive', () => {
    const library = mkdtempSync(join(tmpdir(), 'omit-lib-'))
    const app = mkdtempSync(join(tmpdir(), 'omit-app-'))
    try {
      const folder = join(library, 'demo')
      mkdirSync(join(folder, 'src', 'core'), { recursive: true })
      writeFileSync(join(folder, 'plugin.json'), '{}')
      writeFileSync(join(folder, 'src', 'index.ts'), 'export {}')
      writeFileSync(join(folder, 'src', 'core', 'app.ts'), 'export {}')
      writeFileSync(join(folder, 'src', 'core', 'app.test.ts'), 'export {}')
      writeFileSync(join(folder, 'src', 'core', 'view.test.tsx'), 'export {}')
      writeFileSync(join(folder, 'src', 'core', 'router.case.ts'), 'export {}')
      copyPlugin(
        {
          name: 'demo',
          description: '',
          requires: [],
          dependencies: {},
          omit: ['**/*.test.*', '**/*.case.ts'],
        },
        app,
        library,
      )
      const copied = (path: string) => existsSync(join(app, 'plugins', 'demo', path))
      expect(copied('src/index.ts')).toBe(true)
      expect(copied('src/core/app.ts')).toBe(true)
      expect(copied('src/core/app.test.ts')).toBe(false)
      expect(copied('src/core/view.test.tsx')).toBe(false)
      expect(copied('src/core/router.case.ts')).toBe(false)
    } finally {
      rmSync(library, { recursive: true, force: true })
      rmSync(app, { recursive: true, force: true })
    }
  })
})

describe('command line', () => {
  it('prints help and version', async () => {
    const help = fakeIo()
    expect(await runCli(['--help'], help.io)).toBe(0)
    expect(help.out()).toContain('acrylblends init [dir]')
    const version = fakeIo()
    expect(await runCli(['--version'], version.io)).toBe(0)
    expect(version.out()).toBe(`${VERSION}\n`)
  })

  it('exits 2 with help on no command or an unknown one', async () => {
    expect(await runCli([], fakeIo().io)).toBe(2)
    const unknown = fakeIo()
    expect(await runCli(['graph'], unknown.io)).toBe(2)
    expect(unknown.err()).toContain('unknown command "graph"')
  })

  it('parses init flags and rejects bad ones', () => {
    expect(parseInitOptions(['shop', '--agent', '--name', 'my-shop', '-y'])).toEqual({
      directory: 'shop',
      name: 'my-shop',
      template: 'agent',
      install: undefined,
      // In the frame unless --bare: the README's own command (`init my-app --agent -y`) once made a plain app nobody asked for.
      desktop: true,
      quietNext: false,
      yes: true,
    })
    expect(parseInitOptions(['--desktop']).desktop).toBe(true)
    expect(parseInitOptions(['--bare']).desktop).toBe(false)
    expect(() => parseInitOptions(['--bare', '--desktop'])).toThrow(UsageError)
    expect(parseInitOptions(['--no-agent']).template).toBe('blank')
    expect(parseInitOptions(['x', '--template', 'blank']).template).toBe('blank')
    expect(parseInitOptions(['x', '--template', 'agent', '--agent']).template).toBe('agent')
    expect(parseInitOptions(['x']).template).toBeUndefined()
    expect(() => parseInitOptions(['--agent', '--no-agent'])).toThrow(/not both/)
    expect(() => parseInitOptions(['--template', 'wiki'])).toThrow(/unknown template "wiki"/)
    expect(() => parseInitOptions(['--template', 'blank', '--agent'])).toThrow(/contradicts/)
    expect(() => parseInitOptions(['a', 'b'])).toThrow(UsageError)
    expect(() => parseInitOptions(['--host', 'x'])).toThrow(UsageError)
  })

  it('derives a valid name from a directory', () => {
    expect(nameFrom('/tmp/My Cool_App')).toBe('my-cool-app')
    expect(nameFrom('/tmp/123')).toBe('my-app')
  })
})

describe('the library pins', () => {
  // init and add write a plugin's plugin.json dependencies into the app as they are: an @acryldev pin that is not the version this workspace
  // builds names a release nobody tested, and one never published (blends-core 0.5.0 while the workspace built 0.6.0, found by the 1.7.0
  // release dry run) makes every new app uninstallable.
  it('pins every @acryldev package at the version its workspace package has', () => {
    const repo = join(import.meta.dirname, '..', '..', '..', '..')
    // A package ACRYL depends on that lives in another repository: its pin is the published version.
    const versions = new Map<string, string>([['@acryldev/share', '0.1.0']])
    for (const group of ['plugins', 'runtime'])
      for (const folder of readdirSync(join(repo, group))) {
        const file = join(repo, group, folder, 'package.json')
        if (!existsSync(file)) continue
        const pkg = JSON.parse(readFileSync(file, 'utf8')) as { name?: string; version?: string }
        if (pkg.name !== undefined && pkg.version !== undefined) versions.set(pkg.name, pkg.version)
      }
    const stale = [...readLibrary().values()].flatMap((plugin) =>
      Object.entries(plugin.dependencies)
        .filter(([name, pin]) => name.startsWith('@acryldev/') && versions.get(name) !== pin)
        .map(
          ([name, pin]) =>
            `${plugin.name}: ${name}@${pin}, workspace ${versions.get(name) ?? 'none'}`,
        ),
    )
    expect(stale).toEqual([])
  })
})

describe('the frame core packages', () => {
  // An app owns a core part by building its own copy (spec 052 D18, T068). No published package records its commit and most versions have no tag,
  // so the package itself carries its source and build config: the code an app runs is the code it can own.
  it('each publishes its src and the build files it has', () => {
    const repo = join(import.meta.dirname, '..', '..', '..', '..')
    const folders = new Map<string, string>()
    for (const group of ['plugins', 'runtime'])
      for (const folder of readdirSync(join(repo, group))) {
        const file = join(repo, group, folder, 'package.json')
        if (existsSync(file))
          folders.set(
            (JSON.parse(readFileSync(file, 'utf8')) as { name?: string }).name ?? '',
            join(repo, group, folder),
          )
      }
    const build = ['tsdown.config.ts', 'tsconfig.json', 'tsconfig.client.json', 'scripts/clean.mjs']
    const missing = FRAME_PACKAGES.flatMap(({ name }) => {
      const folder = folders.get(name)
      if (folder === undefined) return []
      const files =
        (JSON.parse(readFileSync(join(folder, 'package.json'), 'utf8')) as { files?: string[] })
          .files ?? []
      const wanted = ['src/**', ...build.filter((file) => existsSync(join(folder, file)))]
      return wanted.filter((file) => !files.includes(file)).map((file) => `${name}: ${file}`)
    })
    expect(missing).toEqual([])
  })
})

describe('init', () => {
  it('copies the blank template with the name filled in', async () => {
    const session = fakeIo()
    expect(await runCli(['init', 'plain', '--bare', '-y'], session.io)).toBe(0)
    const dir = join(scratch, 'plain')
    expect(manifest(dir).name).toBe('plain')
    expect(readFileSync(join(dir, 'src/routes.ts'), 'utf8')).toContain("APP_NAME = 'plain'")
    // Where the app keeps things is a package it installs at the workspace's version, not a copy.
    expect(manifest(dir).dependencies['@acryldev/instance']).toBe(workspaceVersion('instance'))
    expect(existsSync(join(dir, 'plugins/instance'))).toBe(false)
    for (const plugin of ['router', 'node-server'])
      expect(existsSync(join(dir, 'plugins', plugin, 'src/index.ts'))).toBe(true)
    expect(existsSync(join(dir, 'plugins/agent'))).toBe(false)
    expect(existsSync(join(dir, 'plugins/router/plugin.json'))).toBe(false)
    expect(existsSync(join(dir, 'plugins/router/tests'))).toBe(false)
    expect(existsSync(join(dir, 'plugins/router/package.json'))).toBe(false)
    expect(existsSync(join(dir, 'plugins/router/src/index.ts'))).toBe(true)
    expect(existsSync(join(dir, '.gitignore'))).toBe(true)
    expect(readFileSync(join(dir, '.gitattributes'), 'utf8')).toMatch(/^\* text=auto eol=lf$/mu)
    expect(existsSync(join(dir, 'template.json'))).toBe(false)
    expect(manifest(dir).dependencies).toEqual({
      '@deepseek-ai/cordis': '4.2.1',
      // Every template depends on the framework: a shared plugin imports it, and the app runs it.
      '@acryldev/blends': `^${VERSION}`,
      '@deepseek-ai/schemastery': '3.20.1',
      '@acryldev/app-persistence': workspaceVersion('app-persistence', 'runtime'),
      '@acryldev/blends-core': workspaceVersion('blends-core', 'runtime'),
      '@acryldev/instance': workspaceVersion('instance'),
      '@acryldev/plugin-hub-core': workspaceVersion('plugin-hub-core', 'runtime'),
      '@acryldev/share': '0.1.0',
      typescript: '6.0.3',
      yaml: '2.9.0',
    })
    expect(existsSync(join(dir, 'blend.yaml'))).toBe(true)
    expect(session.out()).toContain('created plain (blank)')
    expect(session.out()).toContain('cd plain\n  npm install\n  npm run dev')
    expect(session.installed).toEqual([])
  })

  it('a CORE app carries only CORE files: no frame/ folder, no src/frame.ts, and an AGENTS.md that does not speak of the frame', async () => {
    const session = fakeIo()
    expect(
      await runCli(['init', 'core-only', '--template', 'blank', '--bare', '-y'], session.io),
    ).toBe(0)
    const dir = join(scratch, 'core-only')
    expect(existsSync(join(dir, 'frame'))).toBe(false)
    expect(existsSync(join(dir, 'src', 'frame.ts'))).toBe(false)
    const agents = readFileSync(join(dir, 'AGENTS.md'), 'utf8')
    expect(agents).not.toMatch(
      /src\/frame\.ts|\bACRYL frame\b|\bframe\/|\bframe (?:close|open|toggle|settings|build|preview)\b/u,
    )
    expect(agents).toContain('ACRYL CORE')
  })

  it('copies the template named on the terminal, and refuses an unknown one', async () => {
    const unknown = fakeIo({ answers: ['', 'wiki', 'n'] })
    expect(await runCli(['init', 'nope'], unknown.io)).toBe(2)
    expect(unknown.err()).toContain('unknown template "wiki"')
    expect(existsSync(join(scratch, 'nope'))).toBe(false)
  })

  it('copies the agent template when asked on the terminal', async () => {
    const session = fakeIo({ answers: ['', 'agent', 'n'] })
    expect(await runCli(['init', 'asked'], session.io)).toBe(0)
    expect(existsSync(join(scratch, 'asked/plugins/agent-tools/index.ts'))).toBe(true)
    expect(existsSync(join(scratch, 'asked/plugins/agent'))).toBe(false)
    expect(session.out()).toContain('created asked (agent)')
  })

  it('refuses a non-empty directory and changes nothing', async () => {
    const dir = join(scratch, 'full')
    mkdirSync(dir)
    writeFileSync(join(dir, 'notes.md'), 'mine')
    const session = fakeIo()
    expect(await runCli(['init', 'full', '-y'], session.io)).toBe(1)
    expect(session.err()).toContain('refusing to write')
    expect(readdirSync(dir)).toEqual(['notes.md'])
  })

  it('rejects an invalid name before writing', async () => {
    const session = fakeIo()
    expect(await runCli(['init', 'bad', '--name', 'Bad Name', '-y'], session.io)).toBe(2)
    expect(existsSync(join(scratch, 'bad'))).toBe(false)
  })

  it('installs when asked and reports a failed install', async () => {
    const ok = fakeIo()
    expect(await runCli(['init', 'installed', '-y', '--install'], ok.io)).toBe(0)
    expect(ok.installed).toEqual([join(scratch, 'installed')])
    expect(ok.out()).not.toContain('npm install')
    const failing = fakeIo({ installCode: 1 })
    expect(await runCli(['init', 'install-fails', '-y', '--install'], failing.io)).toBe(1)
    expect(failing.err()).toContain('npm install failed')
  })
})

describe('the desktop shell', () => {
  it('init --desktop adds the plugin, electron as an optional peer, the script and the todo window address', async () => {
    const session = fakeIo()
    expect(
      await runCli(['init', 'desk', '--template', 'todo', '--desktop', '-y'], session.io),
    ).toBe(0)
    const dir = join(scratch, 'desk')
    const pkg = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8'))
    expect(pkg.peerDependencies.electron).toBe('44.9.3')
    expect(pkg.peerDependenciesMeta.electron).toEqual({ optional: true })
    expect(pkg.devDependencies?.electron).toBeUndefined()
    expect(pkg.dependencies.electron).toBeUndefined()
    expect(pkg.scripts.desktop).toBe('acryl-desktop')
    expect(pkg.acrylblends).toEqual({ desktopPath: '/todo' })
    // The shell and the instance are packages at the workspace's versions, never copies.
    expect(pkg.dependencies['@acryldev/desktop-shell']).toBe(workspaceVersion('desktop-shell'))
    expect(pkg.dependencies['@acryldev/instance']).toBe(workspaceVersion('instance'))
    expect(existsSync(join(dir, 'plugins/desktop-shell'))).toBe(false)
    expect(existsSync(join(dir, 'plugins/instance'))).toBe(false)
  })

  it('a plain init has no electron, and add desktop brings it later as an optional peer without replacing a script the app has', async () => {
    const session = fakeIo()
    expect(
      await runCli(['init', 'plain-desk', '--template', 'blank', '--bare', '-y'], session.io),
    ).toBe(0)
    const dir = join(scratch, 'plain-desk')
    const file = join(dir, 'package.json')
    expect(JSON.parse(readFileSync(file, 'utf8')).devDependencies.electron).toBeUndefined()
    const pkg = JSON.parse(readFileSync(file, 'utf8'))
    pkg.scripts.desktop = 'echo mine'
    writeFileSync(file, JSON.stringify(pkg))
    expect(await runCli(['add', 'desktop-shell', '--dir', dir], fakeIo().io)).toBe(0)
    const after = JSON.parse(readFileSync(file, 'utf8'))
    expect(after.peerDependencies.electron).toBe('44.9.3')
    expect(after.peerDependenciesMeta.electron).toEqual({ optional: true })
    expect(after.devDependencies?.electron).toBeUndefined()
    expect(after.scripts.desktop).toBe('echo mine')
  })
})

describe('install script allowlist', () => {
  const expected = {
    '@deepseek-ai/dsh-subprocess-local': true,
    koffi: true,
    'node-pty': true,
    protobufjs: true,
  }

  it('every template allows only the named packages, by name, never a wildcard or a versioned key', () => {
    for (const template of TEMPLATES) {
      const pkg = JSON.parse(readFileSync(join(templatesRoot(), template, 'package.json'), 'utf8'))
      expect(pkg.allowScripts, template).toEqual(expected)
      for (const key of Object.keys(pkg.allowScripts)) {
        expect(key, template).not.toContain('*')
        expect(key, template).not.toMatch(/@[0-9]/)
      }
      // A package outside the list is not approved.
      expect(pkg.allowScripts.esbuild, template).toBeUndefined()
    }
  })

  it('a scaffolded app keeps the same allowlist on its package.json', async () => {
    const session = fakeIo()
    expect(
      await runCli(['init', 'allowlist-app', '--template', 'agent', '--desktop', '-y'], session.io),
    ).toBe(0)
    const pkg = JSON.parse(readFileSync(join(scratch, 'allowlist-app', 'package.json'), 'utf8'))
    expect(pkg.allowScripts).toEqual(expected)
  })
})

describe('the desktop shell in a plain Acryl app', () => {
  it('add desktop picks desktop-web for an app without the Blend plugins, adds the script, electron, the gitignore line and the instance plugin that decides where its data lives', async () => {
    const dir = join(scratch, 'plain-acryl')
    mkdirSync(join(dir, 'src'), { recursive: true })
    writeFileSync(
      join(dir, 'package.json'),
      JSON.stringify({
        name: 'plain-acryl',
        scripts: { dev: 'x' },
        dependencies: { '@acryldev/blends': '^0.6.0' },
      }),
    )
    writeFileSync(join(dir, 'src/app.ts'), 'export default {}\n')
    writeFileSync(join(dir, '.gitignore'), 'node_modules/\n')
    // `desktop`, the command 1.6.0 documents, is the desktop shell's short name.
    expect(await runCli(['add', 'desktop', '--dir', dir], fakeIo().io)).toBe(0)
    const pkg = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8'))
    expect(pkg.scripts).toEqual({ desktop: 'node plugins/desktop-web/launch.ts', dev: 'x' })
    expect(pkg.devDependencies.electron).toBe('44.9.3')
    expect(existsSync(join(dir, 'plugins/desktop-web/main.ts'))).toBe(true)
    // The instance comes with it, as its package: it alone decides where the app's data lives (~/.acryl/apps/<id>/data).
    expect(pkg.dependencies['@acryldev/instance']).toBe(workspaceVersion('instance'))
    expect(existsSync(join(dir, 'plugins/desktop-shell'))).toBe(false)
    expect(readFileSync(join(dir, '.gitignore'), 'utf8')).toBe('node_modules/\n.acrylblends/\n')
    // Adding it again changes nothing and is refused.
    expect(await runCli(['add', 'desktop-shell', '--dir', dir], fakeIo().io)).toBe(1)
  })
})

describe('add and plugins', () => {
  it('adds a plugin to an app, refuses it twice, and refuses a folder that is not an app', async () => {
    expect(await runCli(['init', 'grows', '-y'], fakeIo().io)).toBe(0)
    const dir = join(scratch, 'grows')
    const first = fakeIo()
    expect(await runCli(['add', 'agent', '--dir', dir], first.io)).toBe(0)
    expect(existsSync(join(dir, 'plugins/agent/index.ts'))).toBe(true)
    expect(first.out()).toContain('added agent')
    const again = fakeIo()
    expect(await runCli(['add', 'agent', '--dir', dir], again.io)).toBe(1)
    expect(again.err()).toContain('already has plugins/agent')
    const nowhere = fakeIo()
    expect(await runCli(['add', 'agent', '--dir', join(scratch, 'missing')], nowhere.io)).toBe(1)
    expect(nowhere.err()).toContain('is not an app')
  })

  it('mounts plugin-share when its folder is there without its row (an upgrade brought it), and refuses it once it is mounted', async () => {
    expect(await runCli(['init', 'unrowed', '-y'], fakeIo().io)).toBe(0)
    const dir = join(scratch, 'unrowed')
    const manifest = join(dir, 'blend.yaml')
    const rowed = readFileSync(manifest, 'utf8')
    expect(rowed).toContain('name: plugin-share')
    writeFileSync(
      manifest,
      rowed.replace(/^ *- id: plugin-share\r?\n *name: plugin-share\r?\n/mu, ''),
    )
    expect(readFileSync(manifest, 'utf8')).not.toContain('name: plugin-share')
    const first = fakeIo()
    expect(await runCli(['add', 'plugin-share', '--dir', dir], first.io)).toBe(0)
    expect(first.out()).toContain('plugin-share: mounted in blend.yaml (row plugin-share)')
    const names = (text: string) =>
      [...text.matchAll(/^ *name: ?(\S+)\r?$/gmu)].map((match) => match[1])
    expect(names(readFileSync(manifest, 'utf8'))).toEqual(names(rowed))
    const again = fakeIo()
    expect(await runCli(['add', 'plugin-share', '--dir', dir], again.io)).toBe(1)
    expect(again.err()).toContain('already has plugins/plugin-share')
  })

  it('records library copies in plugins/library.json, and keeps copying into src/plugins for an app that still has the old layout', async () => {
    expect(await runCli(['init', 'grows2', '-y'], fakeIo().io)).toBe(0)
    const dir = join(scratch, 'grows2')
    expect(await runCli(['add', 'agent', '--dir', dir], fakeIo().io)).toBe(0)
    const listed = JSON.parse(readFileSync(join(dir, 'plugins/library.json'), 'utf8')) as {
      plugins: string[]
    }
    expect(listed.plugins).toContain('agent')
    // A packaged plugin is a dependency, so it is not a copy the list records.
    expect(listed.plugins).not.toContain('instance')
    const old = join(scratch, 'old')
    mkdirSync(join(old, 'src/plugins'), { recursive: true })
    writeFileSync(join(old, 'package.json'), '{"name":"old"}\n')
    const legacy = fakeIo()
    expect(await runCli(['add', 'agent', '--dir', old], legacy.io)).toBe(0)
    expect(existsSync(join(old, 'src/plugins/agent/index.ts'))).toBe(true)
    expect(existsSync(join(old, 'plugins'))).toBe(false)
    expect(legacy.err()).toContain('plugins now live in one folder, plugins/')
  })

  it('add kv --suite brings the conformance suite of the port and the vitest it runs on; without it the suite stays out', async () => {
    expect(await runCli(['init', 'suited', '-y'], fakeIo().io)).toBe(0)
    const dir = join(scratch, 'suited')
    expect(await runCli(['add', 'kv', '--dir', dir], fakeIo().io)).toBe(0)
    expect(existsSync(join(dir, 'plugins/kv/src/conformance.ts'))).toBe(false)
    // The port is imported by name in tests, the type-check and plugins installed live: package.json "imports".
    const imports = (
      JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8')) as {
        imports: Record<string, string>
      }
    ).imports
    expect(imports['#acryl-kv']).toBe('./plugins/kv/src/index.ts')
    expect(imports['#acryl-kv-json']).toBe('./plugins/kv-json/src/index.ts')
    expect(imports['#acryl-kv/conformance']).toBe('./plugins/kv/src/conformance.ts')
    const session = fakeIo()
    expect(await runCli(['add', 'kv', '--suite', '--dir', dir], session.io)).toBe(0)
    expect(existsSync(join(dir, 'plugins/kv/src/conformance.ts'))).toBe(true)
    expect(session.out()).toContain('plugins/kv/src/conformance.ts')
    const pkg = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8')) as {
      devDependencies: Record<string, string>
    }
    expect(pkg.devDependencies.vitest).toBeDefined()
    const none = fakeIo()
    expect(await runCli(['add', 'agent', '--suite', '--dir', dir], none.io)).toBe(1)
    expect(none.err()).toContain('has no conformance suite')
  })

  it('brings an external plugin folder into the app extensions, and refuses one without an entry', async () => {
    expect(await runCli(['init', 'outside', '-y'], fakeIo().io)).toBe(0)
    const app = join(scratch, 'outside')
    const external = join(scratch, 'my-plugin')
    mkdirSync(external)
    writeFileSync(
      join(external, 'index.ts'),
      "export const name = 'my-plugin'\nexport function apply() {}\n",
    )
    writeFileSync(
      join(external, 'package.json'),
      JSON.stringify({ name: '@me/my-plugin', dependencies: { left: '1.0.0' } }),
    )
    const session = fakeIo()
    expect(await runCli(['add', external, '--dir', app], session.io)).toBe(0)
    expect(existsSync(join(app, 'plugins/my-plugin/index.ts'))).toBe(true)
    expect(session.out()).toContain('it uses left')
    const again = fakeIo()
    expect(await runCli(['add', external, '--dir', app], again.io)).toBe(1)
    const empty = join(scratch, 'empty-plugin')
    mkdirSync(empty)
    const refused = fakeIo()
    expect(await runCli(['add', empty, '--dir', app], refused.io)).toBe(1)
    expect(refused.err()).toContain('has no index.ts')
  })

  it('lists the library', async () => {
    const session = fakeIo()
    expect(await runCli(['plugins'], session.io)).toBe(0)
    expect(session.out()).toMatch(/^node-server .*requires router\b/m)
  })
})

describe('build-client', () => {
  it('refuses a missing client folder, too many arguments and options; the help names it', async () => {
    const missing = fakeIo()
    expect(await runCli(['build-client'], missing.io)).toBe(1)
    expect(missing.err()).toContain('src/client')
    expect(await runCli(['build-client', 'a', 'b', 'c'], fakeIo().io)).toBe(2)
    expect(await runCli(['build-client', '--watch'], fakeIo().io)).toBe(2)
    const help = fakeIo()
    await runCli(['--help'], help.io)
    expect(help.out()).toContain('build-client')
  })
})

describe('a blank app made under another folder name', () => {
  // `create-acrylblends --from <entry>` and a WebBox make the app in a folder of their own and only rename package.json's name, so what the app calls itself is the
  // instance's name (the app answers with it), never the APP_NAME the template was written with. A test that compared the two failed in every such app.
  it("has a first test that expects the app's own name, the instance's, not the template constant", async () => {
    expect(
      await runCli(['init', 'renamed-later', '--template', 'blank', '--bare', '-y'], fakeIo().io),
    ).toBe(0)
    const test = readFileSync(join(scratch, 'renamed-later', 'test', 'app.test.ts'), 'utf8')
    expect(test).not.toContain('{ app: APP_NAME')
    expect(test).not.toContain('<h1>$' + '{APP_NAME}</h1>')
    expect(test).toContain('appInstance')
  })
})

describe('add agent-panel and driver-pty', () => {
  it('refuses a blank app before copying anything, and says which rows it lacks and where they come from', async () => {
    expect(await runCli(['init', 'blank-panel', '--template', 'blank', '-y'], fakeIo().io)).toBe(0)
    const dir = join(scratch, 'blank-panel')
    const refused = fakeIo()
    expect(await runCli(['add', 'agent-panel', '--dir', dir], refused.io)).toBe(1)
    // A blank app has the extensions row (its own plugins start by their rows next to it); the agent row is the agent template's.
    expect(refused.err()).toContain('needs the `agent` row in blend.yaml')
    expect(refused.err()).toContain('npm create @acryldev/blends@latest my-app agent')
    expect(refused.err()).toContain('Nothing was changed')
    expect(existsSync(join(dir, 'plugins/agent-panel'))).toBe(false)
    const pty = fakeIo()
    expect(await runCli(['add', 'driver-pty', '--dir', dir], pty.io)).toBe(1)
    expect(pty.err()).toContain('needs the `agent-panel` row')
  })

  it('the agent template carries the frame chat tools (agent-tools), not the old panel; adding the old panel is refused', async () => {
    expect(
      await runCli(['init', 'agent-current-app', '--template', 'agent', '-y'], fakeIo().io),
    ).toBe(0)
    const dir = join(scratch, 'agent-current-app')
    const shipped = readFileSync(join(dir, 'blend.yaml'), 'utf8')
    expect(shipped).toMatch(
      /- id: agent-tools\n {6}name: agent-tools\n(?: {4}#[^\n]*\n)* {4}- id: routes\n/u,
    )
    expect(shipped).not.toContain('agent-panel')
    expect(readFileSync(join(dir, 'src/app.ts'), 'utf8')).toContain('sandbox: sandboxPlugin,')
    expect(existsSync(join(dir, 'plugins/agent-tools/index.ts'))).toBe(true)
    expect(existsSync(join(dir, 'plugins/agent-panel'))).toBe(false)
    expect(readFileSync(join(dir, 'package.json'), 'utf8')).toContain('"@deepseek-ai/dsh-tools"')
    const again = fakeIo()
    expect(await runCli(['add', 'agent-panel', '--dir', dir], again.io)).toBe(1)
    expect(again.err()).toContain('needs the `agent` row in blend.yaml')
    expect(existsSync(join(dir, 'plugins/agent-panel'))).toBe(false)
  })
})

describe('the Node preflight', () => {
  it('writes scripts/check-node.cjs and runs it before dev, start, test and check; it passes on this Node and says what to do on an old one', async () => {
    expect(await runCli(['init', 'preflight', '--template', 'nodejs', '-y'], fakeIo().io)).toBe(0)
    const dir = join(scratch, 'preflight')
    const { scripts, engines } = manifest(dir)
    for (const name of ['dev', 'start', 'test', 'check'])
      expect(scripts[`pre${name}`], name).toBe('node scripts/check-node.cjs')
    expect(engines.node).toBe('>=22.19.0')
    const file = join(dir, 'scripts', 'check-node.cjs')
    expect(execFileSync(process.execPath, [file], { encoding: 'utf8' })).toBe('')
    expect(readFileSync(file, 'utf8')).toContain('Node 22.19+ needed, you have')
    // Pretend to be Node 18: the same file, run with the version replaced.
    const old = readFileSync(file, 'utf8').replaceAll('process.versions.node', "'18.19.1'")
    const result = spawnSync(process.execPath, ['-e', old], { encoding: 'utf8' })
    expect(result.status).toBe(1)
    expect(result.stderr).toContain(
      'Node 22.19+ needed, you have 18.19.1: install it from https://nodejs.org or with nvm',
    )
  })
})
