// (cr-11-T51; DS-125) "Practical questions" in a browser: the disclosures by pointer and keyboard,
// with and without script, a link to one question, print, large text and the page checks.
import { paths } from '@clinic/shared'
import { expect, test } from '@playwright/test'
import { baseUrl } from './support/env.js'
import { axe, settle, type Problems } from './support/page-check.js'

for (const lang of ['fa', 'en'] as const) {
  const url = () => `${baseUrl('sample')}${paths.questions(lang)}`
  for (const width of [320, 1280])
    test(`DS-125 ${lang} ${String(width)} px: summaries of 52 px or more, opened by pointer and keyboard, a chevron that turns, no violation open or closed`, async ({
      page,
    }) => {
      await page.emulateMedia({ reducedMotion: 'reduce' })
      await page.setViewportSize({ width, height: 800 })
      await page.goto(url())
      const items = page.locator('.qa details')
      const count = await items.count()
      expect(count).toBeGreaterThanOrEqual(8)
      const problems: Problems = []
      await settle(page)
      await axe(page, 'closed', problems)
      const heights = await page
        .locator('.qa summary')
        .evaluateAll((all) => all.map((e) => e.getBoundingClientRect().height))
      expect(Math.min(...heights)).toBeGreaterThanOrEqual(52)
      const first = items.first()
      await expect(first.locator('div')).toBeHidden()
      await first.locator('summary').click()
      await expect(first.locator('div')).toBeVisible()
      expect(
        await first.locator('summary .icon').evaluate((e) => getComputedStyle(e).transform),
      ).toBe('matrix(-1, 0, 0, -1, 0, 0)')
      await first.locator('summary').focus()
      await page.keyboard.press('Enter')
      await expect(first.locator('div')).toBeHidden()
      await page.keyboard.press('Tab')
      await expect(items.nth(1).locator('summary')).toBeFocused()
      expect(
        await items
          .nth(1)
          .locator('summary')
          .evaluate((e) => getComputedStyle(e).outlineStyle),
      ).toBe('solid')
      await page.keyboard.press('Space')
      await expect(items.nth(1).locator('div')).toBeVisible()
      for (let i = 0; i < count; i += 1)
        await items.nth(i).evaluate((e) => {
          e.setAttribute('open', '')
        })
      await axe(page, 'open', problems)
      expect(problems).toEqual([])
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
        width,
      )
    })

  test(`DS-125 ${lang}: a link to a question opens it with the question in view; printed, every answer shows`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 360, height: 640 })
    await page.goto(`${url()}#check`)
    const item = page.locator('.qa details:has(#check)')
    await expect(page.locator('#check')).toBeInViewport()
    await expect(item.locator('summary')).toBeInViewport()
    await expect(page.locator('.qa details[open]')).toHaveCount(1)
    await page.emulateMedia({ media: 'print' })
    const hidden = await page
      .locator('.qa details > div')
      .evaluateAll((all) => all.filter((e) => e.getBoundingClientRect().height < 10).length)
    expect(hidden).toBe(0)
  })

  test(`DS-125 ${lang}: at 320 px with 200% text nothing is cut and the page does not scroll sideways; without script the questions open`, async ({
    browser,
  }) => {
    const context = await browser.newContext({ javaScriptEnabled: false, locale: lang })
    const page = await context.newPage()
    await page.setViewportSize({ width: 320, height: 640 })
    await page.goto(url())
    await page.locator('.qa summary').first().click()
    await expect(page.locator('.qa details').first().locator('div')).toBeVisible()
    await context.close()
    const big = await browser.newPage()
    await big.setViewportSize({ width: 320, height: 640 })
    await big.goto(url())
    const seen = await big.evaluate(() => {
      document.documentElement.style.fontSize = '200%'
      for (const d of document.querySelectorAll('.qa details')) d.setAttribute('open', '')
      return {
        page: document.documentElement.scrollWidth,
        out: [...document.querySelectorAll('.qa h2, .qa summary .icon, .qa p')].filter((e) => {
          const r = e.getBoundingClientRect()
          return r.left < 0 || r.right > innerWidth || e.scrollWidth > e.clientWidth + 1
        }).length,
      }
    })
    expect(seen).toEqual({ page: 320, out: 0 })
  })
}
