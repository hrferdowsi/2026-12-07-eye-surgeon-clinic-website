// Regression suite for the delivered product (change request cr-1 and its flows).
// It builds the site and serves it itself, on E2E_PORT (default 4120), with a scratch database
// and a fixed clock. Run from the repository root: `npm run test:e2e`. Chromium, and for the
// language spec and one file of retests WebKit as well; no retries.
//
// cr-11-T10 (architecture D54; a declared exception for this file): the target is the Cloudflare
// Worker in Wrangler's local mode, and nothing else; the Node server is frozen. The site is built
// into out/ (the Worker bundles out/'s JSON), the D1 migrations are applied to a scratch
// --persist-to directory, and `wrangler dev --local` serves. Nothing remote is run.
//
// Some specs (cr4-scratch.ts and those beside it, the service worker's kill switch) still build a
// site from an edited configuration and serve it with the frozen Node server on a port of their
// own: they test the shared renderer and the build. Their other tests use the Worker.
// (cr-11-T167) The run's temporary folders go when it ends.
import '../tools/run-tmp.mjs'
import { randomBytes } from 'node:crypto'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { defineConfig } from '@playwright/test'

const port = process.env.E2E_PORT ?? '4120'
const scratch = mkdtempSync(join(tmpdir(), 'clinic-e2e-'))
// The specs' helpers (cr7-support.ts and others) read this to start the right private server.
process.env.E2E_TARGET = 'worker'
const fakeNow = '2026-12-12T08:00:00+03:30'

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

// Wrangler's inspector would otherwise take port 9229. Above E2E_PORT: +1 to +6 are the scratch
// sites (cr4-scratch.ts and the specs beside it), +7 to +20 the private servers (cr7-support.ts),
// +21 and +22 the portal's Worker and its inspector, so this one is +23.
// A machine that gives a narrower range of ports can move it with E2E_INSPECTOR_PORT.
const inspectorPort = process.env.E2E_INSPECTOR_PORT ?? String(Number(port) + 23)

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
      ' --var DEV_CLIENT_HEADER:x-forwarded-for --var DEV_COUNTRY_HEADER:x-test-country --var LOG_LEVEL:warn',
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
      ' --var DEV_CLIENT_HEADER:x-forwarded-for --var DEV_COUNTRY_HEADER:x-test-country --var STAFF_PASSWORD_KEY:$STAFF_PASSWORD_KEY' +
      ' --var LOG_LEVEL:warn',
  ].join(' && '),
  cwd: '..',
  url: `http://127.0.0.1:${cr8Port}/healthz`,
  reuseExistingServer: false,
  timeout: 300_000,
  env: cr8Env,
}

export default defineConfig({
  testDir: '.',
  outputDir: join(scratch, 'results'),
  retries: 0,
  forbidOnly: true,
  fullyParallel: true,
  timeout: 120_000,
  expect: { timeout: 20_000 },
  reporter: 'list',
  use: {
    baseURL: `http://127.0.0.1:${port}`,
    locale: 'fa',
    // (c14-devsecops-screenshots) A failure's screenshot is kept from a CI run only.
    screenshot: process.env.CI ? 'only-on-failure' : 'off',
  },
  // (cr-11-T136, BA-136) The language spec runs in WebKit too, and so do the retests of what only
  // Safari's engine showed (bug cr-11-sit1-mobile-1); everything else in Chromium only.
  projects: [
    { name: 'chromium', use: { browserName: 'chromium' } },
    {
      name: 'webkit',
      testMatch: ['cr11-language.spec.ts', 'cr11-retests-webkit.spec.ts'],
      use: { browserName: 'webkit' },
    },
  ],
  webServer: [workerServer, portalServer],
})
