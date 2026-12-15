import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    testTimeout: process.platform === 'linux' ? 5_000 : 30_000,
    environment: 'node',
    include: ['tests/**/*.spec.{ts,tsx}'],
    setupFiles: ['../../scripts/testing/isolate-home.ts', './tests/setup.ts'],
  },
})
