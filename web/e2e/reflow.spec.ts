// DS-26 (bug cr-2-accessibility-p1-1, WCAG 1.4.4 and 1.4.10): at 360 px with the page's text at
// 200%, the contact page for patients abroad and the booking page with a time chosen do not scroll
// sideways in any of the four languages, and no visible element reaches past the window's sides
// (the body clips, so scrollWidth alone cannot see it). The office number in the side panel stays
// on one line. DS-27: the profile links and the abroad page's privacy link are 24 px high or more.
import type { Lang } from '@clinic/shared'
import { expect, test, type Page } from '@playwright/test'
import { baseUrl } from './support/env.js'
import { reachingPast } from './support/page-check.js'

const LANGS = ['fa', 'en', 'ar', 'tg'] as const
const prefix = (lang: Lang) => (lang === 'fa' ? '' : `/${lang}`)

async function at200(page: Page, url: string): Promise<void> {
  await page.setViewportSize({ width: 360, height: 800 })
  await page.goto(url)
  await page.evaluate(() => {
    document.documentElement.style.fontSize = '200%'
    return document.fonts.ready
  })
}

for (const lang of LANGS) {
  test(`DS-26: at 360 px with text at 200% the abroad page has no sideways scroll and the office number is whole (${lang})`, async ({
    page,
  }) => {
    await at200(page, `${baseUrl('sample')}${prefix(lang)}/abroad/`)
    expect(await reachingPast(page)).toEqual([])
    const tel = page.locator('.aside ul.facts a[href^="tel:"]')
    await expect(tel).toHaveCount(1)
    const lines = await tel.evaluate((a) => a.getClientRects().length)
    expect(lines).toBe(1)
  })

  test(`DS-26: at 360 px with text at 200% the booking page with a time chosen has no sideways scroll (${lang})`, async ({
    page,
  }) => {
    await at200(page, `${baseUrl('sample')}${prefix(lang)}/_gallery/booking/`)
    await page.locator('label.slot').first().click()
    const bar = page.locator('.sticky-next')
    await expect(bar).toBeVisible()
    expect(await reachingPast(page)).toEqual([])
    const [barBox, buttonBox] = await Promise.all([
      bar.boundingBox(),
      bar.locator('.btn').boundingBox(),
    ])
    expect(buttonBox).not.toBeNull()
    expect((buttonBox?.x ?? -1) + (buttonBox?.width ?? 0)).toBeLessThanOrEqual(
      (barBox?.x ?? 0) + (barBox?.width ?? 0) + 0.5,
    )
  })

  for (const width of [360, 768])
    test(`DS-27: at ${String(width)} px the profile links on the about page and the abroad page's privacy link are 24 px high or more (${lang})`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 900 })
      for (const [path, selector, count] of [
        ['about/', 'main .social a', 2],
        ['abroad/', 'main .prose a[href$="/privacy/"]', 1],
      ] as const) {
        await page.goto(`${baseUrl('sample')}${prefix(lang)}/${path}`)
        await page.evaluate(() => document.fonts.ready)
        const heights = await page
          .locator(selector)
          .evaluateAll((links) => links.map((a) => a.getBoundingClientRect().height))
        expect(heights.length, path).toBeGreaterThanOrEqual(count)
        for (const h of heights) expect(h, path).toBeGreaterThanOrEqual(24)
      }
    })
}
