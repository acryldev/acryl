import { defineConfig } from 'tsdown'
import { xtermCssPlugin } from './scripts/xterm-css-plugin.mjs'

const PACKAGE_NAME = '@acryldev/workspace'

/** One plain browser module another root owner's client bundles (the full `ui` barrel or one of its subpaths). */
const browserLayer = (layer: string, entry: string, plugins: ReturnType<typeof xtermCssPlugin>[] = []) => ({
  // The reusable client layers (`src/client/ui.ts` and its subpaths) on their own: one file each, with no shared chunk to resolve.
  name: `${PACKAGE_NAME}/${layer}`,
  entry: { [layer]: entry },
  tsconfig: 'tsconfig.client.json',
  outDir: 'lib',
  format: 'esm' as const,
  platform: 'browser' as const,
  // Keep the loader factory's require/module/exports names (the __ModuleLoader__ contract).
  minify: { mangle: { reserved: ['require', 'module', 'exports'] } },
  target: 'es2022',
  fixedExtension: false,
  dts: false,
  clean: false,
  sourcemap: true,
  plugins,
  // React and the DSH packages stay the importer's own (one React per page, the shared Module Loader for DSH); the rest is bundled in.
  external: ['react', 'react/jsx-runtime', 'react-dom'],
  noExternal: (id: string) => id === 'react' || id.startsWith('react/') || id === 'react-dom' || id.startsWith('@deepseek-ai/') ? undefined : true,
})

export default defineConfig([
  {
    name: PACKAGE_NAME,
    entry: { index: 'src/index.ts' },
    outDir: 'lib',
    format: 'esm',
    platform: 'node',
    target: 'es2024',
    fixedExtension: false,
    dts: false,
    clean: false,
    sourcemap: true,
  },
  browserLayer('ui', 'src/client/ui.ts', [xtermCssPlugin()]),
  browserLayer('ui-core', 'src/client/ui-core.ts'),
  browserLayer('ui-terminal', 'src/client/ui-terminal.ts', [xtermCssPlugin()]),
  browserLayer('ui-settings', 'src/client/ui-settings.ts'),
  browserLayer('ui-files', 'src/client/ui-files.ts'),
  browserLayer('ui-git', 'src/client/ui-git.ts'),
  {
    name: `${PACKAGE_NAME}/client`,
    entry: { client: 'src/client/index.ts' },
    tsconfig: 'tsconfig.client.json',
    outDir: 'lib',
    format: 'cjs',
    platform: 'browser',
    // Keep the loader factory's require/module/exports names (the __ModuleLoader__ contract).
    minify: { mangle: { reserved: ['require', 'module', 'exports'] } },
    target: 'es2022',
    fixedExtension: false,
    dts: false,
    clean: false,
    sourcemap: true,
    // The client is one JS file, so xterm's own stylesheet is inlined as text and injected with ours.
    plugins: [xtermCssPlugin()],
    external: [
      'react',
      'react/jsx-runtime',
      'react-dom',
      '@deepseek-ai/cordis',
      '@deepseek-ai/dsh-client-runtime/client',
      '@deepseek-ai/dsh-client-ui-slots',
      // Its own Loader row (like every `@deepseek-ai/*` client package here): resolved through the shared
      // Module Loader registry at runtime, not bundled in - bundling a sibling package's own
      // `window.__ModuleLoader__`-wrapped client.js fails outright (rolldown cannot read named exports out
      // of that wrapper), discovered live extracting `@acryldev/app-shell` out of this package's own `shell/`.
      '@acryldev/app-shell/client',
    ],
    noExternal: (id: string) => id.startsWith('@deepseek-ai/') ? undefined : true,
    outputOptions: {
      // The Module Loader evaluates this one file, so the editor's on-demand language packs must be
      // inlined into it rather than emitted as separate chunk files that nothing would load.
      inlineDynamicImports: true,
      entryFileNames: 'client.js',
      banner: `window.__ModuleLoader__.load({ id: ${JSON.stringify(PACKAGE_NAME)}, factory: (require) => {`,
      footer: 'return module.exports; } });',
      intro: 'var module = { exports: {} }; var exports = module.exports;',
    },
  },
])
