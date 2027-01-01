// (cr-11-T167) The run's temporary folders go when it ends.
import '../tools/run-tmp.mjs'
import { defineConfig } from 'vitest/config'

export default defineConfig({ test: { include: ['test/**/*.test.ts'] } })
