// cr-5-T2 and cr-5-T3 in Chromium, on the sample build of the real content: the theatre print
// (photograph 1) on the home page, in four languages: its laid-out size at 360 and 1280 px, its
// place below the first screen, lazy loading; and on the home and about pages no shift when a
// photograph loads and no sideways scroll (MK-30, DS-45, DS-47; the about page's own photographs
// are in cr-11-about.spec.ts).
import { paths, type Lang } from '@clinic/shared'
import { expect, test, type Browser, type Page } from '@playwright/test'
import { baseUrl } from './support/env.js'
import { checkPage } from './support/page-check.js'

const LANGS: readonly Lang[] = ['fa', 'en', 'ar', 'tg']

async function open(browser: Browser, path: string, width: number, height = 640): Promise<Page> {
  const context = await browser.newContext({ viewport: { width, height } })
  const page = await context.newPage()
  await page.goto(`${baseUrl('sample')}${path}`, { waitUntil: 'load' })
  await page.evaluate(() => document.fonts.ready)
  return page
}

/** The laid-out box of an element, before transforms (the print is tilted 3 degrees), and its top
 *  in the document. */
const box = (page: Page, selector: string) =>
  page.locator(selector).evaluate((e) => {
    const el = e as HTMLElement
    let top = 0
    for (let n: HTMLElement | null = el; n !== null; n = n.offsetParent as HTMLElement | null)
      top += n.offsetTop
    return { width: el.offsetWidth, height: el.offsetHeight, top }
  })

const near = (actual: number, expected: number, label: string) => {
  expect(
    Math.abs(actual - expected),
    `${label}: ${String(actual)} for ${String(expected)}`,
  ).toBeLessThanOrEqual(2)
}

for (const lang of LANGS) {
  test(`DS-45, MK-30 ${lang}: the print is 203 by 254 with its border at 360 px and 272 by 340 at 1280 px on the home page, below the first screen at 360 by 640, lazy`, async ({
    browser,
  }) => {
    for (const path of [paths.home(lang)]) {
      const page = await open(browser, path, 360)
      const img = page.locator('figure.snap img')
      await expect(img).toHaveCount(1)
      await expect(img).toHaveAttribute('loading', 'lazy')
      await expect(img).toHaveAttribute('width', '320')
      await expect(img).toHaveAttribute('height', '400')
      const phone = await box(page, 'figure.snap img')
      near(phone.width, 203, `${path} 360 width`)
      near(phone.height, 254, `${path} 360 height`)
      expect(phone.top, path).toBeGreaterThanOrEqual(640)
      await page.setViewportSize({ width: 1280, height: 800 })
      const desk = await box(page, 'figure.snap img')
      near(desk.width, 272, `${path} 1280 width`)
      near(desk.height, 340, `${path} 1280 height`)
      await page.context().close()
    }
  })

  test(`DS-47 ${lang}: no photograph moves the page when it loads, and nothing scrolls sideways at 320, 360, 768 and 1280 px`, async ({
    browser,
  }) => {
    for (const path of [paths.home(lang), paths.about(lang)]) {
      const page = await open(browser, path, 360)
      const footer = () => box(page, 'footer')
      const before = await footer()
      for (const selector of ['figure.snap img', '.plate--theatre img', '.plate--cliff img']) {
        const img = page.locator(selector)
        if ((await img.count()) === 0) continue
        await img.scrollIntoViewIfNeeded()
        await expect.poll(() => img.evaluate((i) => (i as HTMLImageElement).complete)).toBe(true)
      }
      expect((await footer()).top, path).toBe(before.top)
      for (const width of [320, 360, 768, 1280]) {
        await page.setViewportSize({ width, height: 800 })
        const sideways = await page.evaluate(
          () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
        )
        expect(sideways, `${path} at ${String(width)} px`).toBe(false)
      }
      await page.context().close()
    }
  })
}

for (const lang of LANGS)
  test(`criterion 9: the page checks pass on the ${lang} about page with its photographs`, async ({
    browser,
  }) => {
    expect(await checkPage(browser, `${baseUrl('sample')}${paths.about(lang)}`)).toEqual([])
  })
