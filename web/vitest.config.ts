// (cr-11-T167) The run's temporary folders go when it ends.
import '../tools/run-tmp.mjs'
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
    // A test or hook here may run the static build. Since cr-11-T122 a build writes every page in
    // each state of its services: on the hosted runner, with the other files' builds beside it, one
    // took 33 s and the real content 80 s.
    testTimeout: 120_000,
    hookTimeout: 240_000,
  },
})
