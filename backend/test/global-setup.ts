// Writes the fixture build output once before the tests (test/fixtures/make-out.mjs). It runs on
// the compiled @clinic/shared, which the `test` script builds first.
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

export function setup(): void {
  execFileSync(process.execPath, [
    fileURLToPath(new URL('./fixtures/make-out.mjs', import.meta.url)),
  ])
}
