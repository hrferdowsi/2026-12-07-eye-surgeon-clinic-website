// Browser tests (standards section 8): Chromium only, no retries. `npm run build` comes first,
// and `npm run build:preview` for preview.spec.ts; `npm test` runs both.
// (cr-4-T7) Browsers default to en-US, and the root now follows the browser's language: the
// suite runs in Persian, so a test that opens / keeps testing the Persian page; the first-language
// tests set their own locales. (cr-4-T8) Service workers are blocked so `page.route` sees every
// request as before; sw.spec.ts allows them.
// (cr-11-T167) The run's temporary folders go when it ends.
import '../tools/run-tmp.mjs'
import { defineConfig } from '@playwright/test'

export default defineConfig({
  testDir: 'e2e',
  outputDir: 'test-results/playwright',
  globalSetup: './e2e/support/global-setup.ts',
  retries: 0,
  forbidOnly: true,
  fullyParallel: true,
  timeout: 120_000,
  reporter: 'list',
  // (cr-11, approved in c14-devsecops-screenshots) A picture of a test that fails in the pipeline.
  use: {
    browserName: 'chromium',
    locale: 'fa',
    serviceWorkers: 'block',
    screenshot: process.env.CI ? 'only-on-failure' : 'off',
  },
})
