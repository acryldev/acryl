import { defineConfig } from 'tsdown'

export default defineConfig({
  name: '@acryldev/session-move',
  entry: { index: 'src/index.ts', bin: 'src/bin.ts' },
  outDir: 'lib',
  format: 'esm',
  platform: 'node',
  target: 'es2024',
  fixedExtension: false,
  dts: false,
  clean: false,
  sourcemap: false,
})
