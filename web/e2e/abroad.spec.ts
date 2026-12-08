// W12: the page for patients abroad and the built error pages pass the page checks in both
// languages with the sample and the filled configuration.
import { expect, test } from '@playwright/test'
import { baseUrl } from './support/env.js'
import { checkPage } from './support/page-check.js'

const PATHS = ['/abroad/', '/en/abroad/', '/404.html', '/500.html', '/en/404.html', '/en/500.html']

for (const variant of ['sample', 'filled'] as const)
  for (const path of PATHS)
    test(`criterion 9: the page checks pass on ${path} (${variant})`, async ({ browser }) => {
      expect(await checkPage(browser, `${baseUrl(variant)}${path}`)).toEqual([])
    })

test('R15: the country field offers the platform’s names with "another country" last, and the other-country field is in the page without script', async ({
  browser,
}) => {
  const context = await browser.newContext({ javaScriptEnabled: false })
  const page = await context.newPage()
  await page.goto(`${baseUrl('sample')}/en/abroad/`)
  const values = await page
    .locator('#a-country option')
    .evaluateAll((os) => os.map((o) => (o as HTMLOptionElement).value))
  expect(values.at(-1)).toBe('other')
  await expect(page.locator('#a-country_other')).toBeVisible()
  await context.close()
})
