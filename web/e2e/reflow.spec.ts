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

// DS-30 (bug cr-4-mobile-p1-1) and DS-44 (bug cr-4-mobile-p1-2): at 320 px with text at 200%, the
// home, office, abroad and booking pages do not scroll sideways in any language; the hero buttons
// stay in the 288 px column, the office number is whole on one line, no reason choice is wider
// than its column and its drawing is not shown. At the default size nothing moves: the call
// button keeps its 14 px padding, the steps share one row and each drawing is 60 px.
async function at320(page: Page, url: string, big: boolean): Promise<void> {
  await page.setViewportSize({ width: 320, height: 640 })
  await page.goto(url)
  await page.evaluate((big) => {
    if (big) document.documentElement.style.fontSize = '200%'
    return document.fonts.ready
  }, big)
}

for (const lang of LANGS) {
  const at = (path: string) => `${baseUrl('sample')}${prefix(lang)}${path}`

  test(`DS-30: at 320 px with text at 200% the home page has no sideways scroll and the hero buttons fit the column (${lang})`, async ({
    page,
  }) => {
    await at320(page, at('/'), true)
    expect(await reachingPast(page)).toEqual([])
    const widths = await page
      .locator('.hero__actions .btn')
      .evaluateAll((els) => els.map((e) => e.getBoundingClientRect().width))
    expect(widths).toHaveLength(2)
    for (const w of widths) expect(w).toBeLessThanOrEqual(288.5)
    const tel = page.locator('.hero__actions a[href^="tel:"]')
    expect(await tel.evaluate((a) => a.getClientRects().length)).toBe(1)
  })

  test(`DS-44: at 320 px with text at 200% the office page has no sideways scroll and the number is whole (${lang})`, async ({
    page,
  }) => {
    await at320(page, at('/office/'), true)
    expect(await reachingPast(page)).toEqual([])
    const tels = page.locator('main .facts a[href^="tel:"]')
    expect(await tels.count()).toBeGreaterThan(0)
    for (const n of await tels.evaluateAll((as) => as.map((a) => a.getClientRects().length)))
      expect(n).toBe(1)
  })

  test(`DS-44: at 320 px with text at 200% the abroad page's choices fit and drop their drawing (${lang})`, async ({
    page,
  }) => {
    await at320(page, at('/abroad/'), true)
    expect(await reachingPast(page)).toEqual([])
    const boxes = await page
      .locator('.choice')
      .evaluateAll((els) => els.map((e) => e.getBoundingClientRect().width))
    for (const w of boxes) expect(w).toBeLessThanOrEqual(288.5)
    for (const w of await page
      .locator('.choice .sketch')
      .evaluateAll((els) => els.map((e) => e.getBoundingClientRect().width)))
      expect(w).toBe(0)
  })

  test(`DS-44: at 320 px with text at 200% the booking page, before and with a time chosen, has no sideways scroll (${lang})`, async ({
    page,
  }) => {
    await at320(page, at('/_gallery/booking/'), true)
    expect(await reachingPast(page)).toEqual([])
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
    await expect(page.locator('.steps li')).toHaveCount(3)
    await page.locator('label.slot').first().click()
    await expect(page.locator('.sticky-next')).toBeVisible()
    expect(await reachingPast(page)).toEqual([])
  })

  for (const width of [320, 360])
    test(`DS-30, DS-44: at ${String(width)} px at the default size nothing moves (${lang})`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 640 })
      await page.goto(at('/'))
      expect(
        await page
          .locator('.hero__actions .btn--line')
          .evaluate((e) => getComputedStyle(e).paddingInlineStart),
      ).toBe('14px')
      await page.goto(at('/_gallery/booking/'))
      await page.evaluate(() => document.fonts.ready)
      const tops = await page
        .locator('.steps li')
        .evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().top)))
      expect(tops).toHaveLength(3)
      expect(new Set(tops).size).toBe(1)
      await page.goto(at('/abroad/'))
      for (const w of await page
        .locator('.choice .sketch')
        .evaluateAll((els) => els.map((e) => e.getBoundingClientRect().width)))
        expect(w).toBe(60)
    })
}
