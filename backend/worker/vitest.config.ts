import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vitest/config'

// The Worker's tests (cr-7-T2): Node pool, a local D1 from getPlatformProxy() per test file.
// Workspace packages resolve to their sources, so no build is needed first.
const at = (path: string) => fileURLToPath(new URL(path, import.meta.url))

export default defineConfig({
  resolve: {
    alias: [
      { find: /^@clinic\/shared$/, replacement: at('../../shared/src/index.ts') },
      { find: /^@clinic\/shared\/core$/, replacement: at('../../shared/src/core.ts') },
      {
        find: /^@clinic\/shared\/fixtures$/,
        replacement: at('../../shared/src/fixtures/index.ts'),
      },
      { find: /^@clinic\/backend\/pure$/, replacement: at('../src/pure.ts') },
      { find: /^@clinic\/web\/renderer$/, replacement: at('../../web/src/renderer-core.ts') },
    ],
  },
  test: {
    root: at('.'),
    include: ['test/**/*.test.ts'],
    // The fixture build output the backend tests use (backend/test/fixtures/out).
    globalSetup: [at('../test/global-setup.ts')],
    // Each file starts a local workerd for its D1; give it room on a busy machine.
    testTimeout: 30_000,
    hookTimeout: 60_000,
  },
})
