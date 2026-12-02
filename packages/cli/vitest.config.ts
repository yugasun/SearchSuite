import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vitest/config'

// Test against SDK sources so CLI tests do not require a prior SDK build.
const sdk = (path: string) => fileURLToPath(new URL(`../sdk/src/${path}`, import.meta.url))

export default defineConfig({
  resolve: {
    alias: [
      { find: /^searchsuite\/catalog$/, replacement: sdk('catalog.ts') },
      { find: /^searchsuite$/, replacement: sdk('index.ts') },
    ],
  },
  test: {
    globals: true,
    environment: 'node',
    include: ['test/**/*.test.ts'],
  },
})
