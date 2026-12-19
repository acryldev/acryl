import { defineConfig } from 'tsdown'

export default defineConfig([
  {
    name: '@acryldev/door',
    entry: { index: 'src/index.ts', cli: 'src/cli/acryl.ts', host: 'src/host/api.ts', page: 'src/page/api.ts', protocol: 'src/page/protocol.ts' },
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
    // The browser runtime, one minified ES module (no inline source map): the Host serves it compressed and immutable.
    name: '@acryldev/door/page-runtime',
    entry: { 'page-runtime': 'src/page/main.ts' },
    outDir: 'lib',
    format: 'esm',
    platform: 'browser',
    target: 'es2022',
    fixedExtension: false,
    dts: false,
    clean: false,
    sourcemap: false,
    minify: true,
  },
])
