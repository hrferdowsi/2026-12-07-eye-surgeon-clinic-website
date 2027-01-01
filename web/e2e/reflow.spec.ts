// DS-26 (bug cr-2-accessibility-p1-1, WCAG 1.4.4 and 1.4.10): at 360 px with the page's text at
// 200%, the contact page for patients abroad and the booking page with a time chosen do not scroll
// sideways in any of the four languages, and no visible element reaches past the window's sides
// (the body clips, so scrollWidth alone cannot see it). The office number in the side panel stays
// on one line. DS-27: the profile links and the abroad page's privacy link are 24 px high or more.
import type { Lang } from '@clinic/shared'
import { expect, test, type Page } from '@playwright/test'
import { baseUrl } from './support/env.js'
import { linesOf } from './support/lines.js'
import { reachingPast } from './support/page-check.js'
import { gotoInWebFont } from './support/web-font.js'

const LANGS = ['fa', 'en', 'ar', 'tg'] as const
const prefix = (lang: Lang) => (lang === 'fa' ? '' : `/${lang}`)

async function at200(page: Page, url: string): Promise<void> {
  await page.setViewportSize({ width: 360, height: 800 })
  await gotoInWebFont(page, url)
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
    expect(await linesOf(tel)).toEqual([1])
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
        // cr-9-2: Instagram only; the LinkedIn placeholder (sample: true) is never rendered
        ['about/', 'main .social a', 1],
        // (cr-11-T32, T85) the page's text no longer links the privacy page; its form does
        ['abroad/', 'main a[href$="/privacy/"]', 1],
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
  await gotoInWebFont(page, url)
  await page.evaluate((big) => {
    if (big) document.documentElement.style.fontSize = '200%'
    return document.fonts.ready
  }, big)
}

for (const lang of LANGS) {
  const at = (path: string) => `${baseUrl('sample')}${prefix(lang)}${path}`
  const home = `${baseUrl('sample')}/${lang}/`

  test(`DS-30: at 320 px with text at 200% the home page has no sideways scroll and the hero buttons fit the column (${lang})`, async ({
    page,
  }) => {
    await at320(page, home, true)
    expect(await reachingPast(page)).toEqual([])
    const widths = await page
      .locator('.hero__actions .btn')
      .evaluateAll((els) => els.map((e) => e.getBoundingClientRect().width))
    expect(widths).toHaveLength(2)
    for (const w of widths) expect(w).toBeLessThanOrEqual(288.5)
    // The number on the button, in the office strip and in the footer (bug cr-11-sit7-mobile-2-1)
    for (const place of ['.hero__actions', '.office-strip', '.foot'])
      expect(await linesOf(page.locator(`${place} a[href^="tel:"] bdi`)), place).toEqual([1])
  })

  test(`DS-44: at 320 px with text at 200% the office page has no sideways scroll and the number is whole (${lang})`, async ({
    page,
  }) => {
    await at320(page, at('/office/'), true)
    expect(await reachingPast(page)).toEqual([])
    // beside the map and under the services
    expect(await linesOf(page.locator('main .facts a[href^="tel:"] bdi'))).toEqual([1, 1])
  })

  test(`cr-11-sit7-mobile-2-1: at 320 px with text at 200% the number in a reading page's visit panel is whole (${lang})`, async ({
    page,
  }) => {
    await at320(page, at('/eyelids/'), true)
    expect(await reachingPast(page)).toEqual([])
    const lines = await linesOf(page.locator('.visit__office a[href^="tel:"] bdi'))
    expect(lines.length).toBeGreaterThan(0)
    for (const n of lines) expect(n).toBe(1)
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
      await page.goto(home)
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

// DS-49 (cr-6-T3, bug cr-5-mobile-p1-1): on a window 960 to 1200 px wide with text at 200% the home
// page is in its wide layout with every word twice as wide. The office strip and the Tajik Dushanbe
// panel are wrapping rows: no sideways scroll, the strip's button inside the strip, the panel's text
// under its photograph and at least 18rem wide with both buttons inside the panel. At the default
// size nothing moves: at 960, 1024 and 1280 px both stand on one row as before. One page per
// language; the viewport changes between widths (2-core CI runner).
type Box = { left: number; right: number; top: number; bottom: number; width: number }
const inside = (inner: Box, outer: Box) =>
  inner.left >= outer.left - 0.5 &&
  inner.right <= outer.right + 0.5 &&
  inner.top >= outer.top - 0.5 &&
  inner.bottom <= outer.bottom + 0.5

/** The boxes DS-49 measures, read in one round trip. */
function measure(page: Page) {
  return page.evaluate(() => {
    const box = (sel: string): Box | null => {
      const r = document.querySelector(sel)?.getBoundingClientRect()
      return r === undefined
        ? null
        : { left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: r.width }
    }
    const strip = document.querySelector('.office-strip')
    const pad = strip === null ? 0 : parseFloat(getComputedStyle(strip).paddingInlineEnd)
    const boxes = (sel: string) =>
      [...document.querySelectorAll(sel)].map((e) => {
        const r = e.getBoundingClientRect()
        return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: r.width }
      })
    return {
      scroll: document.documentElement.scrollWidth,
      client: document.documentElement.clientWidth,
      rem: parseFloat(getComputedStyle(document.documentElement).fontSize),
      rtl: document.documentElement.dir === 'rtl',
      pad,
      strip: box('.office-strip'),
      facts: box('.office-strip > .facts'),
      button: box('.office-strip > .btn'),
      panel: box('.dush--panel'),
      photo: box('.dush--panel > .dush__photo'),
      text: box('.dush--panel > .stack'),
      panelButtons: boxes('.dush--panel > .stack .btn, .dush--panel > .stack .chip'),
    }
  })
}

for (const lang of LANGS) {
  test(`DS-49: the home page with text at 200% at 960 to 1200 px, and at the default size at 960, 1024 and 1280 px (${lang})`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 960, height: 800 })
    await page.goto(`${baseUrl('sample')}${prefix(lang)}/`)
    await page.evaluate(() => {
      document.documentElement.style.fontSize = '200%'
      return document.fonts.ready
    })
    for (const width of [960, 1024, 1080, 1200]) {
      await page.setViewportSize({ width, height: 800 })
      const m = await measure(page)
      const at = `${String(width)} px, 200%`
      expect(m.scroll, at).toBe(m.client)
      expect(m.strip && m.button && inside(m.button, m.strip), `${at}: strip button`).toBe(true)
      if (lang === 'tg') {
        expect(m.panel && m.photo && m.text, at).toBeTruthy()
        if (!m.panel || !m.photo || !m.text) continue
        expect(m.text.top, `${at}: panel text under its photograph`).toBeGreaterThanOrEqual(
          m.photo.bottom - 0.5,
        )
        expect(m.text.width, `${at}: panel text width`).toBeGreaterThanOrEqual(18 * m.rem)
        expect(m.panelButtons.length, at).toBeGreaterThanOrEqual(2)
        for (const b of m.panelButtons) expect(inside(b, m.panel), `${at}: panel button`).toBe(true)
      }
    }
    await page.evaluate(() => {
      document.documentElement.style.fontSize = ''
    })
    for (const width of [960, 1024, 1280]) {
      await page.setViewportSize({ width, height: 800 })
      const m = await measure(page)
      const at = `${String(width)} px, default size`
      expect(m.scroll, at).toBe(m.client)
      expect(m.strip && m.facts && m.button, at).toBeTruthy()
      if (!m.strip || !m.facts || !m.button) continue
      // One row: the button starts above the facts' bottom, and stands at the strip's end edge.
      expect(m.button.top, `${at}: strip button on the first row`).toBeLessThan(m.facts.bottom)
      const end = m.rtl
        ? m.strip.left + m.pad - m.button.left
        : m.strip.right - m.pad - m.button.right
      expect(Math.abs(end), `${at}: strip button at the end edge`).toBeLessThanOrEqual(1)
      if (lang === 'tg') {
        expect(m.photo && m.text, at).toBeTruthy()
        if (!m.photo || !m.text) continue
        expect(Math.round(m.photo.width), `${at}: panel photo`).toBe(480)
        expect(m.text.top, `${at}: panel two columns`).toBeLessThan(m.photo.bottom)
        expect(m.text.left >= m.photo.right - 0.5 || m.text.right <= m.photo.left + 0.5, at).toBe(
          true,
        )
      }
    }
  })
}
