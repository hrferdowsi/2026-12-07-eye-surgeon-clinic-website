// Builds the site three times from the compiled build (run `npm run build` first): with the `sample`
// and the `filled` configuration (M7) and with the mark switched off, each with the plain test pages, the real content set
// (product/content, T6) and the fixture gallery (/_gallery/), and serves them with the
// contract's headers. The URLs reach the tests through the environment.
import { mkdirSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { writeConfig } from '@clinic/shared/fixtures'
import { buildSite } from '../../dist/build/build.js'
import { writeGallery, writePortalGallery } from '../../dist/build/gallery.js'
import { REAL_CONTENT } from '../../test/support/content-fixture.js'
import { writeMarkOffConfig } from '../../test/support/mark-off.js'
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
  for (const variant of ['sample', 'filled', 'markoff'] as const) {
    const outDir = join(E2E_OUT, variant)
    await buildSite({
      productRoot,
      configPath:
        variant === 'markoff'
          ? writeMarkOffConfig(join(E2E_OUT, 'config', variant))
          : writeConfig(join(E2E_OUT, 'config'), variant),
      outDir,
      contentDir: REAL_CONTENT,
      testPages: true,
    })
    writeGallery(outDir)
    writePortalGallery(outDir)
    const server = await startServer(outDir)
    process.env[`E2E_${variant.toUpperCase()}`] = server.url
    process.env[`E2E_${variant.toUpperCase()}_DIR`] = outDir
    closers.push(server.close)
  }
  return async () => {
    await Promise.all(closers.map((close) => close()))
  }
}
