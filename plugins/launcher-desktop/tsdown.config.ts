import { defineConfig } from 'tsdown'

const PACKAGE_NAME = '@acryldev/launcher-desktop'

export default defineConfig([
  {
    name: PACKAGE_NAME,
    entry: { index: 'src/index.ts', node: 'src/node.ts' },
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
    ],
    noExternal: (id: string) => id.startsWith('@deepseek-ai/') ? undefined : true,
    outputOptions: {
      entryFileNames: 'client.js',
      banner: `window.__ModuleLoader__.load({ id: ${JSON.stringify(PACKAGE_NAME)}, factory: (require) => {`,
      footer: 'return module.exports; } });',
      intro: 'var module = { exports: {} }; var exports = module.exports;',
    },
  },
  {
    // The launcher as a page of its own (T016): one self-contained browser file, React included.
    name: `${PACKAGE_NAME}/page`,
    entry: { page: 'src/page/main.tsx' },
    tsconfig: 'tsconfig.client.json',
    outDir: 'lib',
    format: 'iife',
    platform: 'browser',
    target: 'es2022',
    fixedExtension: false,
    dts: false,
    clean: false,
    sourcemap: false,
    minify: true,
    noExternal: () => true,
    outputOptions: { entryFileNames: 'page.js' },
  },
])
