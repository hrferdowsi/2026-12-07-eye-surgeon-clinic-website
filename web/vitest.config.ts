import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vitest/config'

// Tests run against @clinic/shared's source, so no build is needed first.
const shared = (path: string) => fileURLToPath(new URL(`../shared/src/${path}`, import.meta.url))

export default defineConfig({
  resolve: {
    alias: [
      { find: /^@clinic\/shared$/, replacement: shared('index.ts') },
      { find: /^@clinic\/shared\/core$/, replacement: shared('core.ts') },
      { find: /^@clinic\/shared\/fixtures$/, replacement: shared('fixtures/index.ts') },
    ],
  },
  test: {
    include: ['test/**/*.test.{ts,tsx}'],
    passWithNoTests: true,
    // A test or hook here may run the static build: about 6 s for one build on the hosted
    // pipeline runner, and a hook builds up to three configurations (15 s measured there).
    // Vitest's defaults (5 s, 10 s) are below that; these are about four times what it needed.
    testTimeout: 30_000,
    hookTimeout: 60_000,
  },
})
