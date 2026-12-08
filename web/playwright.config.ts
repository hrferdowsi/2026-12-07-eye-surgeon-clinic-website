// Browser tests (standards section 8): Chromium only, no retries. `npm run build` comes first,
// and `npm run build:preview` for preview.spec.ts; `npm test` runs both.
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
  use: { browserName: 'chromium' },
})
