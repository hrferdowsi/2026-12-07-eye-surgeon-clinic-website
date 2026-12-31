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
  /** What ended the server before anyone stopped it, with its stderr; else null. */
  died: () => string | null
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
  const env = {
    ...process.env,
    NODE_ENV: 'test',
    HOST: '127.0.0.1',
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
  // Another test's server may take the port between the choice and the listening: one more try.
  const server = await serve(env).catch(() => serve(env))
  return { password, ...server }
}

const gone = (server: ChildProcess) => server.exitCode !== null || server.signalCode !== null

/** The server on a port chosen now, once it answers. It fails, with the server's stderr, if the
 *  server ends: then whatever answers on that port is another test's. */
async function serve(env: NodeJS.ProcessEnv): Promise<Omit<Product, 'password'>> {
  const port = String(await freePort())
  const server = spawn(process.execPath, ['backend/dist/main.js'], {
    cwd: productRoot,
    env: { ...env, PORT: port },
    stdio: ['ignore', 'ignore', 'pipe'],
  })
  let errors = ''
  server.stderr.on('data', (d: Buffer) => (errors += d.toString()))
  const died = () =>
    gone(server)
      ? `the server ended (exit code ${String(server.exitCode)}, signal ${String(server.signalCode)}): ${errors}`
      : null
  const stop = () =>
    new Promise<void>((resolve) => {
      if (gone(server)) {
        resolve()
        return
      }
      server.on('exit', () => {
        resolve()
      })
      server.kill('SIGTERM')
    })
  const url = `http://127.0.0.1:${port}`
  for (let i = 0; ; i++) {
    const answers = await fetch(`${url}/healthz`).then(
      (r) => r.ok,
      () => false,
    )
    const end = died()
    if (end !== null) throw new Error(end)
    if (answers) return { url, died, stop }
    if (i > 100) {
      await stop()
      throw new Error(`the server did not start: ${errors}`)
    }
    await new Promise((r) => setTimeout(r, 100))
  }
}

/** FIXED_NOW with its offset, as FAKE_NOW takes it. */
const FAKE_NOW = FIXED_NOW.replace('Z', '+00:00')

/** A test with its own server; `scenario` defaults to `busy`. */
export const test = base.extend<{
  scenario: Scenario
  variant: Variant
  product: Product
}>({
  scenario: ['busy', { option: true }],
  variant: ['sample', { option: true }],
  product: async ({ scenario, variant }, use) => {
    const product = await startProduct(scenario, variant)
    await use(product)
    const end = product.died()
    await product.stop()
    if (end !== null) throw new Error(end)
  },
})

export { expect }

/** The page's text without the stylesheet, spaces collapsed. */
export const text = async (page: Page): Promise<string> =>
  (await page.locator('main').innerText()).replace(/\s+/g, ' ')
