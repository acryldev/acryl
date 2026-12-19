import { defineConfig, Rolldown } from 'tsdown'

const PACKAGE_NAME = '@acryldev/blends-frame'

/** Render rolldown's split dynamic import through the Module Loader's asynchronous chunk operation. */
function asyncChunkRequire() {
  return {
    name: 'acryl-client-async-chunk',
    renderChunk(code: string, chunk: { readonly dynamicImports?: readonly string[] }) {
      const transformed = new Rolldown.RolldownMagicString(code)
      for (const dynamicImport of chunk.dynamicImports ?? []) {
        const fileName = dynamicImport.startsWith('./') ? dynamicImport.slice(2) : dynamicImport
        if (!/^client\.[A-Za-z0-9][A-Za-z0-9._-]*\.js$/u.test(fileName)) continue
        const specifier = `./${fileName}`
        const escaped = specifier.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&')
        const call = new RegExp(`Promise\\.resolve\\(\\)\\.then\\(\\(\\)\\s*=>\\s*require\\((['"])${escaped}\\1\\)\\)`, 'gu')
        const matches = [...code.matchAll(call)]
        if (matches.length === 0) throw new Error(`blends-frame client: no generated import for ${specifier}`)
        for (const match of matches)
          transformed.overwrite(match.index, match.index + match[0].length, `require.async(${JSON.stringify(specifier)})`)
      }
      return transformed.hasChanged() ? transformed : null
    },
  }
}

export default defineConfig([
  {
    name: PACKAGE_NAME,
    // `app-generation` is the dev launcher's own entry (scripts/ide-host.mjs loads it before the app's code), so it is a file of its own.
    entry: { index: 'src/index.ts', 'app-generation': 'src/app-generation.ts' },
    outDir: 'lib',
    format: 'esm',
    platform: 'node',
    target: 'es2024',
    fixedExtension: false,
    dts: false,
    clean: false,
    sourcemap: true,
  },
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
    external: [
      'react',
      'react/jsx-runtime',
      '@deepseek-ai/cordis',
      '@deepseek-ai/dsh-client-runtime/client',
      '@deepseek-ai/dsh-client-ui-slots',
      // Sibling plugins with their own Loader rows: resolved through the shared Module Loader registry at runtime, since rolldown
      // cannot read named exports out of another package's `window.__ModuleLoader__`-wrapped client.js (see @acryldev/workspace).
      '@acryldev/app-shell/client',
      '@acryldev/versions/client',
    ],
    noExternal: (id: string) => id.startsWith('@deepseek-ai/') ? undefined : true,
    plugins: [asyncChunkRequire()],
    outputOptions: {
      entryFileNames: 'client.js',
      chunkFileNames: 'client.[name].js',
      banner: (chunk: { readonly fileName: string; readonly isEntry: boolean }) =>
        `window.__ModuleLoader__.load({ id: ${JSON.stringify(PACKAGE_NAME)}, ${chunk.isEntry ? '' : `chunk: ${JSON.stringify(chunk.fileName)}, `}factory: (require) => {`,
      footer: 'return module.exports; } });',
      intro: 'var module = { exports: {} }; var exports = module.exports;',
    },
  },
])
