// Regression suite for the delivered product (change request cr-1 and its flows).
// It starts the product itself from the README: `npm run dev` (build, then serve), on
// E2E_PORT (default 4120), with a scratch database and a fixed clock. Run from the repository
// root: `npx playwright test -c e2e`. Chromium only; no retries.
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { defineConfig } from '@playwright/test'

const port = process.env.E2E_PORT ?? '4120'
const scratch = mkdtempSync(join(tmpdir(), 'clinic-e2e-'))

export default defineConfig({
  testDir: '.',
  outputDir: join(scratch, 'results'),
  retries: 0,
  forbidOnly: true,
  fullyParallel: true,
  timeout: 120_000,
  expect: { timeout: 20_000 },
  reporter: 'list',
  use: { baseURL: `http://127.0.0.1:${port}`, browserName: 'chromium', locale: 'fa' },
  webServer: {
    command: 'npm run dev',
    cwd: '..',
    url: `http://127.0.0.1:${port}/healthz`,
    reuseExistingServer: false,
    timeout: 300_000,
    env: {
      NODE_ENV: 'development',
      HOST: '127.0.0.1',
      PORT: port,
      OUT_DIR: join(scratch, 'out'),
      DATABASE_PATH: join(scratch, 'clinic.db'),
      BACKUP_DIR: join(scratch, 'backups'),
      // The tests that look up a wrong pair give themselves their own client address (ownClient).
      TRUSTED_PROXY: '127.0.0.1',
      FAKE_NOW: '2026-12-12T08:00:00+03:30',
      LOG_LEVEL: 'warn',
    },
  },
})
