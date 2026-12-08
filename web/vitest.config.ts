import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vitest/config'

// Tests run against @clinic/shared's source, so no build is needed first.
const shared = (path: string) => fileURLToPath(new URL(`../shared/src/${path}`, import.meta.url))

export default defineConfig({
  resolve: {
    alias: [
      { find: /^@clinic\/shared$/, replacement: shared('index.ts') },
      { find: /^@clinic\/shared\/fixtures$/, replacement: shared('fixtures/index.ts') },
    ],
  },
  test: { include: ['test/**/*.test.ts'], passWithNoTests: true },
})
