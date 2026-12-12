// cr-2-T6 in the browser: the Arabic and Tajik key pages pass the page checks (axe at 360 and
// 1280 px, no sideways scroll, reduced motion, no script); the four-language switch by keyboard,
// in the first viewport at 320 px (DS-3); the header one row at 320 and 360 px (DS-6); which pages
// download the Tajik font files (DS-8).
import { paths, type Lang } from '@clinic/shared'
import { expect, test, type Page } from '@playwright/test'
import { baseUrl } from './support/env.js'
import { checkPage } from './support/page-check.js'

const AREAS = ['strabismus', 'eyelids', 'tear-ducts', 'orbit', 'cataract-lasik-glaucoma']
const KEY = (lang: Lang) => [
  paths.home(lang),
  paths.about(lang),
  paths.office(lang),
  paths.abroad(lang),
  paths.privacy(lang),
  ...AREAS.map((a) => paths.area(lang, a)),
]

for (const lang of ['ar', 'tg'] as const)
  for (const path of KEY(lang))
    test(`DS-7, criterion 9: the page checks pass on ${path}`, async ({ browser }) => {
      expect(await checkPage(browser, `${baseUrl('sample')}${path}`)).toEqual([])
    })

async function switchBox(page: Page) {
  return page.locator('.top details.langs summary').boundingBox()
}

for (const path of ['/ar/office/', '/tg/office/', '/office/', '/en/office/', '/ar/', '/tg/'])
  test(`DS-3, BA-6, MK-5: on ${path} the switch opens by keyboard, lists four links of 44 px, and sits in the first viewport at 320 px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 640 })
    await page.goto(`${baseUrl('sample')}${path}`)
    const summary = page.locator('.top details.langs summary')
    const box = await switchBox(page)
    expect(box).not.toBeNull()
    if (box !== null) {
      expect(box.x).toBeGreaterThanOrEqual(0)
      expect(box.x + box.width).toBeLessThanOrEqual(320)
      expect(box.y + box.height).toBeLessThanOrEqual(640)
      expect(box.height).toBeGreaterThanOrEqual(44)
    }
    // Keyboard: Tab reaches the summary, which shows a focus ring; Enter opens; Space closes.
    await page.keyboard.press('Tab')
    for (let i = 0; i < 12 && !(await summary.evaluate((el) => el === document.activeElement)); i++)
      await page.keyboard.press('Tab')
    await expect(summary).toBeFocused()
    expect(await summary.evaluate((el) => getComputedStyle(el).outlineStyle)).not.toBe('none')
    const links = page.locator('.top .langs__panel a')
    await expect(links.first()).toBeHidden()
    await page.keyboard.press('Enter')
    await expect(links).toHaveCount(4)
    await expect(links.first()).toBeVisible()
    expect(await links.evaluateAll((as) => as.map((a) => a.getAttribute('lang')))).toEqual([
      'fa',
      'en',
      'ar',
      'tg',
    ])
    // offsetHeight: the layout height, unaffected by the panel's opening scale (Motion, pop).
    for (const h of await links.evaluateAll((as) => as.map((a) => (a as HTMLElement).offsetHeight)))
      expect(h).toBeGreaterThanOrEqual(44)
    await expect(page.locator('.top .langs__panel a[aria-current="true"]')).toHaveCount(1)
    await page.keyboard.press('Space')
    await expect(links.first()).toBeHidden()
    await page.keyboard.press('Space')
    await expect(links.first()).toBeVisible()
    await links.nth(3).click()
    await expect(page).toHaveURL(
      new RegExp(`/tg/${path.replace(/^\/(ar|tg|en)\//, '').replace(/^\//, '')}$`),
    )
  })

test('DS-3: the switch opens with JavaScript disabled', async ({ browser }) => {
  const context = await browser.newContext({ javaScriptEnabled: false })
  const page = await context.newPage()
  await page.goto(`${baseUrl('sample')}/ar/about/`)
  await page.locator('.top details.langs summary').click()
  await expect(page.locator('.top .langs__panel a').first()).toBeVisible()
  await context.close()
})

test('DS-4: a page in Persian and English only shows the single word, no globe', async ({
  page,
}) => {
  await page.goto(`${baseUrl('sample')}/en/strabismus/children/`)
  await expect(page.locator('.top details.langs')).toHaveCount(0)
  await expect(page.locator('.top a.lang')).toHaveText('فارسی')
})

for (const lang of ['ar', 'tg'] as const)
  for (const width of [320, 360])
    test(`DS-6: the ${lang} office page's header is one row at ${String(width)} px: mark, name, switch, menu`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 640 })
      await page.goto(`${baseUrl('sample')}${paths.office(lang)}`)
      const rows = await page.evaluate(() => {
        const boxes = ['.top .brand', '.top .langs summary', '.top .menu summary'].map((s) => {
          const el = document.querySelector(s)
          if (el === null) throw new Error(`no ${s}`)
          return el.getBoundingClientRect()
        })
        const vw = document.documentElement.clientWidth
        const top = Math.max(...boxes.map((b) => b.top))
        const bottom = Math.min(...boxes.map((b) => b.bottom))
        return {
          oneRow: top < bottom,
          inside: boxes.every((b) => b.left >= -1 && b.right <= vw + 1),
          roleShown:
            getComputedStyle(document.querySelector('.top .brand span span') ?? document.body)
              .display !== 'none',
        }
      })
      expect(rows).toEqual({ oneRow: true, inside: true, roleShown: false })
    })

/** The font files a page downloads, with the switch opened (its names are in other scripts). */
async function fontsLoaded(page: Page, path: string): Promise<{ url: string; bytes: number }[]> {
  const fonts: { url: string; bytes: number }[] = []
  page.on('response', (res) => {
    if (!res.url().endsWith('.woff2')) return
    void res.body().then((b) => fonts.push({ url: res.url(), bytes: b.length }))
  })
  await page.setViewportSize({ width: 360, height: 640 })
  await page.goto(`${baseUrl('sample')}${path}`)
  await page.locator('.top details.langs summary').click()
  await page.evaluate(() => document.fonts.ready)
  await page.waitForLoadState('networkidle')
  return fonts
}

for (const path of ['/', '/en/', '/ar/', '/ar/office/'])
  test(`DS-8: ${path} does not download the Tajik font files, even with the switch open`, async ({
    page,
  }) => {
    const fonts = await fontsLoaded(page, path)
    expect(fonts.length).toBeGreaterThan(0)
    expect(fonts.filter((f) => f.url.includes('noto-sans'))).toEqual([])
  })

test('DS-8: the Tajik home page draws with Noto Sans and downloads only its files', async ({
  page,
}) => {
  const fonts = await fontsLoaded(page, '/tg/')
  expect(
    fonts.every((f) => f.url.includes('noto-sans')),
    JSON.stringify(fonts),
  ).toBe(true)
  // The 90 kB budget is not met by the stock files (change request tajik-font-budget): the sum
  // is reported here, not asserted against the budget.
  const total = fonts.reduce((n, f) => n + f.bytes, 0)
  test.info().annotations.push({ type: 'tajik font bytes', description: String(total) })
  expect(
    await page.evaluate(() => getComputedStyle(document.body).fontFamily.startsWith('"Noto Sans"')),
  ).toBe(true)
})
