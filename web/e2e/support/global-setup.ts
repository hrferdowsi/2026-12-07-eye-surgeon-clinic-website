// Builds the site twice from the compiled build (run `npm run build` first): with the `sample`
// and the `filled` configuration (M7), each with the plain test pages, the fixture content set
// (test/support/content-fixture.ts) and the fixture gallery (/_gallery/), and serves both with
// the contract's headers. The URLs reach the tests through the environment.
import { mkdirSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { writeConfig } from '@clinic/shared/fixtures'
import { buildSite } from '../../dist/build/build.js'
import { writeGallery } from '../../dist/build/gallery.js'
import { fixtureContent } from '../../test/support/content-fixture.js'
import { startServer } from './server.js'

const web = fileURLToPath(new URL('../../', import.meta.url))
const productRoot = join(web, '..')
// Under test-results/, which git, ESLint, Prettier and the scan already leave alone.
export const E2E_OUT = join(web, 'test-results', 'e2e-out')

// eslint-disable-next-line no-restricted-syntax -- Playwright loads the global setup as a default export
export default async function globalSetup(): Promise<() => Promise<void>> {
  rmSync(E2E_OUT, { recursive: true, force: true })
  mkdirSync(E2E_OUT, { recursive: true })
  const closers: (() => Promise<void>)[] = []
  const contentDir = fixtureContent(join(E2E_OUT, 'content'))
  for (const variant of ['sample', 'filled'] as const) {
    const outDir = join(E2E_OUT, variant)
    await buildSite({
      productRoot,
      configPath: writeConfig(join(E2E_OUT, 'config'), variant),
      outDir,
      contentDir,
      testPages: true,
    })
    writeGallery(outDir)
    const server = await startServer(outDir)
    process.env[`E2E_${variant.toUpperCase()}`] = server.url
    process.env[`E2E_${variant.toUpperCase()}_DIR`] = outDir
    closers.push(server.close)
  }
  return async () => {
    await Promise.all(closers.map((close) => close()))
  }
}
