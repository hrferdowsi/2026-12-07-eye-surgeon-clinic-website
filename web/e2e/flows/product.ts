// W10, W11: the product's own server for one test. A scratch database seeded with one of B13's
// scenarios (`npm run seed -w backend -- empty|busy|full|staff`) at FAKE_NOW, then backend/dist/main.js
// (wired to createRenderer) on the sample build the global setup made from the real content.
// Nothing is stubbed: every page and every answer below comes from the real routes.
import { spawn, spawnSync, type ChildProcess } from 'node:child_process'
import { mkdtempSync } from 'node:fs'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { test as base, expect, type Page } from '@playwright/test'
import { FIXED_NOW } from '@clinic/shared/fixtures'
import { outDir, type Variant } from '../support/env.js'

export type Scenario = 'empty' | 'busy' | 'full' | 'staff'
const productRoot = fileURLToPath(new URL('../../../', import.meta.url))

const freePort = () =>
  new Promise<number>((resolve, reject) => {
    const s = createServer()
    s.on('error', reject)
    s.listen(0, '127.0.0.1', () => {
      const address = s.address()
      const port = typeof address === 'object' && address !== null ? address.port : 0
      s.close(() => {
        resolve(port)
      })
    })
  })

export interface Product {
  url: string
  /** The `staff` scenario's account password, as the seed printed it once (W11); else null. */
  password: string | null
  stop: () => Promise<void>
}

/** `variant`: the build (and so the configuration) the server answers from; (cr-4-T14) `filled`
 *  sets a test WhatsApp number (BA-31). */
export async function startProduct(
  scenario: Scenario,
  variant: Variant = 'sample',
): Promise<Product> {
  const scratch = mkdtempSync(join(tmpdir(), 'clinic-flows-'))
  const port = await freePort()
  const env = {
    ...process.env,
    NODE_ENV: 'test',
    HOST: '127.0.0.1',
    PORT: String(port),
    OUT_DIR: outDir(variant),
    DATABASE_PATH: join(scratch, 'flows.db'),
    BACKUP_DIR: join(scratch, 'backups'),
    FAKE_NOW,
    LOG_LEVEL: 'warn',
  }
  const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm'
  const seed = spawnSync(npm, ['run', 'seed', '-w', 'backend', '--', scenario], {
    cwd: productRoot,
    env,
    encoding: 'utf8',
  })
  if (seed.status !== 0) throw new Error(`seed ${scenario} failed: ${seed.stderr}`)
  const password = /staff account \S+, password (\S+)/.exec(seed.stdout)?.[1] ?? null
  const server: ChildProcess = spawn(process.execPath, ['backend/dist/main.js'], {
    cwd: productRoot,
    env,
    stdio: ['ignore', 'ignore', 'pipe'],
  })
  let errors = ''
  server.stderr?.on('data', (d: Buffer) => (errors += d.toString()))
  const url = `http://127.0.0.1:${String(port)}`
  for (let i = 0; ; i++) {
    try {
      if ((await fetch(`${url}/healthz`)).ok) break
    } catch {
      if (i > 100) throw new Error(`the server did not start: ${errors}`)
      await new Promise((r) => setTimeout(r, 100))
    }
  }
  return {
    url,
    password,
    stop: () =>
      new Promise<void>((resolve) => {
        server.on('exit', () => {
          resolve()
        })
        server.kill('SIGTERM')
      }),
  }
}

/** FIXED_NOW with its offset, as FAKE_NOW takes it. */
const FAKE_NOW = FIXED_NOW.replace('Z', '+00:00')

/** A test with its own server; `scenario` defaults to `busy`. Every address a page visits is
 *  kept in `visited`, for criterion 5's "no typed value in an address". */
export const test = base.extend<{
  scenario: Scenario
  variant: Variant
  product: Product
  visited: string[]
}>({
  scenario: ['busy', { option: true }],
  variant: ['sample', { option: true }],
  product: async ({ scenario, variant }, use) => {
    const product = await startProduct(scenario, variant)
    await use(product)
    await product.stop()
  },
  visited: async ({ context }, use) => {
    const visited: string[] = []
    context.on('request', (r) => {
      if (r.isNavigationRequest() || r.resourceType() === 'fetch') visited.push(r.url())
    })
    await use(visited)
  },
})

export { expect }

/** Every visited address, decoded, holds none of the typed values (criterion 5, R28). */
export function expectNoTypedValue(visited: readonly string[], typed: readonly string[]): void {
  for (const url of visited) {
    const plain = decodeURIComponent(url)
    for (const value of typed) {
      expect(plain, url).not.toContain(value)
      expect(plain.replace(/\D/g, ''), url).not.toContain(value.replace(/\D/g, '') || '\u0000')
    }
  }
}

/** The page's text without the stylesheet, spaces collapsed. */
export const text = async (page: Page): Promise<string> =>
  (await page.locator('main').innerText()).replace(/\s+/g, ' ')
