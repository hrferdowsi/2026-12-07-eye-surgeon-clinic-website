// cr-11-sit1-mobile-1 (DS-149, BA-134, MK-69): Safari's engine does not apply a `dy` to a second
// line of right-to-left text in a drawing, so the two lines of Ziba St on the office map printed on
// each other. The config runs this file in Chromium and in WebKit. The office page is the built
// page; the map on the confirmation is the same drawing inside a ticket.
import { expect, test, type Page } from '@playwright/test'
import { BASE, clientAddress } from './cr8-support.js'
import { pre, sendBooking, type AllLang } from './cr11-support.js'

test.use({ baseURL: BASE })
test.beforeEach(async ({ page }) => {
  await page.setExtraHTTPHeaders({ 'X-Forwarded-For': clientAddress() })
})

/** Every label of two lines has its second line under its first. */
async function linesApart(page: Page) {
  const labels = page.locator('.map svg text').filter({ visible: true })
  await expect(labels.first()).toBeVisible()
  await page.evaluate(() => document.fonts.ready)
  const two = await labels.evaluateAll((all) =>
    all
      .map((text) => ({
        words: text.textContent,
        // A second line starts again at an `x` of its own; a `tspan` without one stays on its line.
        tops: [...text.querySelectorAll('tspan[x]')].map((t) => t.getBoundingClientRect().top),
      }))
      .filter((label) => label.tops.length > 1),
  )
  expect(two.length).toBeGreaterThan(0)
  for (const { words, tops } of two)
    expect((tops[1] ?? 0) - (tops[0] ?? 0), words).toBeGreaterThan(10)
}

for (const lang of ['fa', 'ar', 'en', 'tg'] as AllLang[]) {
  test(`DS-149, BA-134 (${lang}): on the office page every two-line name of the map stands on two lines (bug cr-11-sit1-mobile-1)`, async ({
    page,
  }) => {
    for (const width of [320, 1280]) {
      await page.setViewportSize({ width, height: 800 })
      await page.goto(`${pre(lang)}/office/`)
      await linesApart(page)
    }
  })
}

test('DS-149, BA-134: the map on the Persian confirmation has its two-line names on two lines (bug cr-11-sit1-mobile-1)', async ({
  page,
}) => {
  const sent = await sendBooking({})
  expect(sent.status).toBe(303)
  await page.setViewportSize({ width: 1024, height: 800 })
  await page.goto(sent.location)
  await linesApart(page)
})
