// cr-5-T2 and cr-5-T3 in Chromium, on the sample build of the real content: the theatre print
// (photograph 1) on the home and about pages and the examination photograph (photograph 2) on
// the about page, in four languages: their laid-out sizes at 360 and 1280 px, their place below
// the first screen, their lazy loading, no sideways scroll, and the page checks on the about pages
// (MK-30, MK-31, DS-45 to DS-47).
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
  test(`DS-45, MK-30 ${lang}: the print is 203 by 254 with its border at 360 px and 272 by 340 at 1280 px on the home and about pages, below the first screen at 360 by 640, lazy`, async ({
    browser,
  }) => {
    for (const path of [paths.home(lang), paths.about(lang)]) {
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

  test(`DS-46, MK-31 ${lang}: the examination photograph is 328 by 246 at 360 px and 608 by 456 at 1280 px, after the office link and before the profile line, lazy, not a link`, async ({
    browser,
  }) => {
    const page = await open(browser, paths.about(lang), 360)
    const img = page.locator('figure.shot--exam img')
    await expect(img).toHaveCount(1)
    await expect(img).toHaveAttribute('loading', 'lazy')
    await expect(img).toHaveAttribute('width', '640')
    await expect(img).toHaveAttribute('height', '480')
    await expect(page.locator('a figure, figure.shot--exam a')).toHaveCount(0)
    const phone = await box(page, 'figure.shot--exam img')
    near(phone.width, 328, '360 width')
    near(phone.height, 246, '360 height')
    expect(phone.top).toBeGreaterThanOrEqual(640)
    // Order in the section: the office link, the figure, the profile line.
    const office = await box(page, `.prose p:has(> a[href="${paths.office(lang)}"])`)
    const profile = await box(page, '.prose p.social')
    expect(office.top).toBeLessThan(phone.top)
    expect(profile.top).toBeGreaterThan(phone.top + phone.height)
    await page.setViewportSize({ width: 1280, height: 800 })
    const desk = await box(page, 'figure.shot--exam img')
    near(desk.width, 608, '1280 width')
    near(desk.height, 456, '1280 height')
    await page.context().close()
  })

  test(`DS-47 ${lang}: neither photograph moves the page when it loads, and nothing scrolls sideways at 320, 360, 768 and 1280 px`, async ({
    browser,
  }) => {
    for (const path of [paths.home(lang), paths.about(lang)]) {
      const page = await open(browser, path, 360)
      const footer = () => box(page, 'footer')
      const before = await footer()
      for (const selector of ['figure.snap img', 'figure.shot--exam img']) {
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

for (const lang of ['fa', 'en'] as const)
  test(`criterion 9, DS-46: the page checks pass on the ${lang} about page with both photographs`, async ({
    browser,
  }) => {
    expect(await checkPage(browser, `${baseUrl('sample')}${paths.about(lang)}`)).toEqual([])
  })
