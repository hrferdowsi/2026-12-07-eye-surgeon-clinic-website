import { fileURLToPath } from 'node:url'

/** Written by test/fixtures/make-out.mjs in the global setup. */
export const FIXTURE_OUT = fileURLToPath(new URL('../fixtures/out/', import.meta.url))
