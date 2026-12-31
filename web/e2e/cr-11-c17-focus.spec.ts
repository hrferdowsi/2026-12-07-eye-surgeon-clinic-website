// Cycle 17: where the focus is after an answer, with the script and without it, in two engines.
// Bugs cr-11-sit7-accessibility-2, cr-11-sit9-accessibility-2-1, -2-2, cr-11-sit10-accessibility-3-4.
import { existsSync } from 'node:fs'
import AxeBuilder from '@axe-core/playwright'
import { chromium, expect, test, webkit } from '@playwright/test'
import { baseUrl } from './support/env.js'
import { settle } from './support/page-check.js'

/** The page, the address's end as the form sends it, and what has the focus. */
const LANDS: [string, string, string][] = [
  ['portal-password-first-mismatch', '', '.errsum'],
  ['portal-password-first-refused', '', '.errsum'],
  ['portal-password-change-errors', '', '.errsum'],
  ['portal-password-locked', '', '[role=alert]'],
  ['portal-signup-failed', '', '[role=alert]'],
  ['portal-otp-signup', '', 'h1'],
  ['portal-patient-book-time', '', 'h1'],
  ['portal-patient-details-erase-waiting', '#done', '[role=status]'],
  ['record-care-withdrawn', '', '[role=alert]'],
  ['record-emails-refused-email-in-use', '', '.kv__note'],
  ['record-link-login-choose', '', 'input[type=search], input[role=combobox], .combo input'],
  ['message-new-choose', '', 'input[type=search], input[role=combobox], .combo input'],
]

for (const [name, engine] of [
  ['Chromium', chromium],
  // Where it is installed: on a developer's machine, not in the pipeline.
  ...(existsSync(webkit.executablePath()) ? ([['WebKit', webkit]] as const) : []),
] as const)
  for (const lang of ['fa', 'en'] as const)
    for (const script of [false, true])
      test(`the answer has the focus and is on the screen (${name}, ${lang}, script ${script ? 'on' : 'off'})`, async () => {
        const browser = await engine.launch()
        const page = await browser.newPage({
          javaScriptEnabled: script,
          viewport: { width: 360, height: 640 },
        })
        const at = (id: string) =>
          `${baseUrl('sample')}${lang === 'fa' ? '' : '/en'}/_gallery/${id}/`
        for (const [id, hash, target] of LANDS) {
          await page.goto('about:blank')
          expect((await page.goto(at(id) + hash))?.status(), id).toBe(200)
          const has = page.locator('main').locator(target).and(page.locator(':focus'))
          await expect(has, id).toHaveCount(1)
          await expect(has, id).toBeInViewport()
        }
        // Only opened, the details page keeps the reader at its top.
        await page.goto('about:blank')
        await page.goto(at('portal-patient-details-erase-waiting'))
        await expect(page.locator('main :focus')).toHaveCount(0)
        await browser.close()
      })

for (const lang of ['fa', 'en'] as const)
  for (const width of [320, 1280])
    test(`the summary of /password/: nothing sideways, no accessibility fault (${lang}, ${String(width)} px)`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 800 })
      for (const id of ['portal-password-first-refused', 'portal-password-change-errors']) {
        await page.goto(`${baseUrl('sample')}${lang === 'fa' ? '' : '/en'}/_gallery/${id}/`)
        expect(
          await page.evaluate(() => document.documentElement.scrollWidth - innerWidth),
        ).toBeLessThanOrEqual(0)
        await settle(page)
        const { violations } = await new AxeBuilder({ page }).analyze()
        expect(violations).toEqual([])
      }
    })
