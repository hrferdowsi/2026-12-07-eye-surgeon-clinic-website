// Regression suite for the delivered product (change request cr-1 and its flows).
// It starts the product itself from the README: `npm run dev` (build, then serve), on
// E2E_PORT (default 4120), with a scratch database and a fixed clock. Run from the repository
// root: `npx playwright test -c e2e`. Chromium only; no retries.
//
// cr-7-T9 (tech lead, a declared exception for this file): with E2E_TARGET=worker
// (`npm run test:e2e:worker`) the same specs run against the Cloudflare Worker in Wrangler's local
// mode (standards 13f, "Testing"). The site is built into out/ (the Worker bundles out/'s JSON),
// the D1 migrations are applied to a scratch --persist-to directory, and `wrangler dev --local`
// serves on E2E_PORT with the same fixed clock. Nothing remote is run.
import { randomBytes } from 'node:crypto'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { defineConfig } from '@playwright/test'

const port = process.env.E2E_PORT ?? '4120'
const scratch = mkdtempSync(join(tmpdir(), 'clinic-e2e-'))
const worker = process.env.E2E_TARGET === 'worker'
const fakeNow = '2026-12-12T08:00:00+03:30'

// These specs build and start their own Node server from an edited configuration (cr4-scratch.ts
// and the service worker's kill switch). They test the shared renderer and the build, not the
// Worker, so the Worker run leaves them to the Node run (plan section 1, "Tests against the Worker").
const NODE_ONLY = [
  'cr2-ar-tg-pages.spec.ts',
  'cr2-office.spec.ts',
  'cr4-abroad.spec.ts',
  'cr4-menu-groups.spec.ts',
  'cr4-optometrist.spec.ts',
  'cr4-preview-docs.spec.ts',
  'cr4-service-worker.spec.ts',
  'cr5.spec.ts',
]

// cr-7: these need the Worker itself (the Cron Trigger, D1's concurrency), so the Node run leaves
// them to the Worker run.
const WORKER_ONLY = [
  'cr7-worker.spec.ts',
  // cr-8: the portal is served by the Worker only (architecture D40).
  'cr8-accounts.spec.ts',
  'cr8-acting.spec.ts',
  'cr8-admin.spec.ts',
  'cr8-admin-pages.spec.ts',
  'cr8-admin-records.spec.ts',
  'cr8-c16.spec.ts',
  'cr8-messages.spec.ts',
  'cr8-admin-reports.spec.ts',
  'cr8-calendar.spec.ts',
  'cr8-fix-r1.spec.ts',
  'cr8-calendars.spec.ts',
  'cr8-move.spec.ts',
  'cr8-new-record.spec.ts',
  'cr8-notes.spec.ts',
  'cr8-permissions.spec.ts',
  'cr8-payments.spec.ts',
  'cr8-portal.spec.ts',
  'cr8-portal-book.spec.ts',
  'cr8-pathway.spec.ts',
  'cr8-merge.spec.ts',
  'cr8-record-sections.spec.ts',
  'cr8-records.spec.ts',
  'cr8-signup-ceiling.spec.ts',
  'cr8-sit1-retest.spec.ts',
  'cr8-sit4-retest.spec.ts',
  'cr8-sit7.spec.ts',
  'cr8-sit6-retest.spec.ts',
  'cr8-sit9.spec.ts',
  'cr8-sit11.spec.ts',
  'cr8-staff-frame.spec.ts',
  'cr8-staff-search.spec.ts',
  'cr8-notes-routes.spec.ts',
  'cr8-sit8.spec.ts',
  'cr8-sit10.spec.ts',
  'cr9-later.spec.ts',
]

// cr-8: the portal specs share a second Worker with its own database, seeded with the portal's test
// logins (`seed:worker`, as `npm run dev:worker` does), so they neither change nor see the other
// specs' diary. Ports: E2E_CR8_PORT (default E2E_PORT+21) and the next one for the inspector. The
// secrets are made for this run and reach the test workers through the environment; this file is
// read again in every test worker, so each value is made once (`??=`).
const cr8Port = (process.env.E2E_CR8_PORT ??= String(Number(port) + 21))
const cr8Persist = (process.env.E2E_CR8_PERSIST ??= join(scratch, 'd1-portal'))
const cr8Env = {
  WRANGLER_SEND_METRICS: 'false',
  SEED_PASSWORD: (process.env.E2E_CR8_SEED_PASSWORD ??= randomBytes(18).toString('base64url')),
  STAFF_PASSWORD_KEY: (process.env.E2E_CR8_KEY ??= randomBytes(32).toString('base64')),
}

// Wrangler's inspector would otherwise take port 9229; it stays next to E2E_PORT.
const inspectorPort = String(Number(port) + 5)

const persist = join(scratch, 'd1')
const workerServer = {
  // The tests that look up a wrong pair give themselves their own client address (ownClient) in
  // X-Forwarded-For; DEV_CLIENT_HEADER lets the Worker read it outside production only.
  command: [
    'npm run build',
    // cr-7: what `npm run staff:sql` compiles, once here, for the staff specs' accounts.
    'npx --no-install tsc -p backend/worker/tsconfig.json --noEmit false --outDir backend/worker/dist --rootDir backend/worker/src',
    `npx --no-install wrangler d1 migrations apply DB --local --persist-to ${persist}`,
    `npx --no-install wrangler dev --local --ip 127.0.0.1 --port ${port} --persist-to ${persist}` +
      ` --inspector-port ${inspectorPort}` +
      ` --var ENVIRONMENT:development --var FAKE_NOW:${fakeNow}` +
      ' --var DEV_CLIENT_HEADER:x-forwarded-for --var LOG_LEVEL:warn',
  ].join(' && '),
  cwd: '..',
  url: `http://127.0.0.1:${port}/healthz`,
  reuseExistingServer: false,
  timeout: 300_000,
  env: { WRANGLER_SEND_METRICS: 'false' },
}

// Started after workerServer is up, so the build and the compiled Worker are there.
const portalServer = {
  command: [
    `npx --no-install wrangler d1 migrations apply DB --local --persist-to ${cr8Persist}`,
    `node backend/worker/scripts/seed-portal.mjs --persist-to ${cr8Persist}`,
    `npx --no-install wrangler dev --local --ip 127.0.0.1 --port ${cr8Port} --persist-to ${cr8Persist}` +
      ` --inspector-port ${String(Number(cr8Port) + 1)}` +
      ` --var ENVIRONMENT:development --var FAKE_NOW:${fakeNow}` +
      ' --var DEV_CLIENT_HEADER:x-forwarded-for --var STAFF_PASSWORD_KEY:$STAFF_PASSWORD_KEY' +
      ' --var LOG_LEVEL:warn',
  ].join(' && '),
  cwd: '..',
  url: `http://127.0.0.1:${cr8Port}/healthz`,
  reuseExistingServer: false,
  timeout: 300_000,
  env: cr8Env,
}

const nodeServer = {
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
    FAKE_NOW: fakeNow,
    LOG_LEVEL: 'warn',
  },
}

export default defineConfig({
  testDir: '.',
  testIgnore: worker ? NODE_ONLY : WORKER_ONLY,
  outputDir: join(scratch, 'results'),
  retries: 0,
  forbidOnly: true,
  fullyParallel: true,
  timeout: 120_000,
  expect: { timeout: 20_000 },
  reporter: 'list',
  use: { baseURL: `http://127.0.0.1:${port}`, browserName: 'chromium', locale: 'fa' },
  webServer: worker ? [workerServer, portalServer] : nodeServer,
})
