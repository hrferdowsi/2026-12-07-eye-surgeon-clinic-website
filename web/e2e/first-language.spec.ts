// (cr-11-T118; R1a, DS-33, BA-26, BA-29, architecture 3.11) `/` in a real browser. The server
// answers it with one of the four homes; the test server does so by the product's own rule
// (`rootLanguage` of shared/), from the browser's languages or a country a test sets. The page is
// shown at `/` itself, without a move; the note stands there once on a device, never on Persian or
// at an address that names its language; each home preloads its fonts.
import { paths, type Lang } from '@clinic/shared'
import { expect, test, type Browser, type BrowserContextOptions, type Page } from '@playwright/test'
import { dict } from '../dist/i18n/index.js'
import { PAGE_FONTS } from '../dist/styles/fonts.js'
import { baseUrl } from './support/env.js'

const base = baseUrl('sample')
const pathOf = (page: Page) => new URL(page.url()).pathname
const note = (page: Page) => page.locator('#langnote')

async function open(browser: Browser, path: string, options: BrowserContextOptions) {
  const context = await browser.newContext(options)
  const page = await context.newPage()
  const asked: string[] = []
  page.on('request', (r) => asked.push(r.url()))
  await page.goto(`${base}${path}`, { waitUntil: 'load' })
  return { page, asked, close: () => context.close() }
}

const CASES: [string, Lang][] = [
  ['fa-IR', 'fa'],
  ['ar-IQ', 'ar'],
  ['tg', 'tg'],
  ['en-GB', 'en'],
  ['ru', 'en'],
]
for (const [locale, lang] of CASES)
  test(`BA-26, BA-29 locale ${locale}: / is the ${lang} home at once, at its own address, with script or without; one page is asked for and nothing from another origin`, async ({
    browser,
  }) => {
    for (const javaScriptEnabled of [true, false]) {
      const { page, asked, close } = await open(browser, '/', { locale, javaScriptEnabled })
      expect(pathOf(page)).toBe('/')
      await expect(page.locator('html')).toHaveAttribute('lang', lang)
      await expect(page.locator('link[rel=canonical]')).toHaveAttribute(
        'href',
        new RegExp(`${paths.home(lang)}$`),
      )
      expect(asked.filter((u) => u.endsWith('/'))).toEqual([`${base}/`])
      expect(asked.filter((u) => new URL(u).origin !== base)).toEqual([])
      await close()
    }
  })

const ADDRESSES: [string, Lang][] = [
  ['/fa/', 'fa'],
  ['/en/', 'en'],
  ['/ar/', 'ar'],
  ['/tg/', 'tg'],
  [paths.office('fa'), 'fa'],
  [paths.topic('en', 'strabismus', 'children'), 'en'],
]
for (const [path, lang] of ADDRESSES)
  test(`BA-27 ${path} answers in its own language for every browser, with no note`, async ({
    browser,
  }) => {
    for (const locale of ['fa', 'ar', 'tg', 'en', 'ru']) {
      const { page, close } = await open(browser, path, { locale })
      expect(pathOf(page), locale).toBe(path)
      await expect(page.locator('html')).toHaveAttribute('lang', lang)
      expect(await note(page).isVisible()).toBe(false)
      await close()
    }
  })

for (const lang of ['en', 'ar', 'tg'] as const)
  test(`DS-33 ${lang}: the note is under the language control with its words and a named 44 px button, and moves nothing; it comes once on this device`, async ({
    browser,
  }) => {
    const words = dict(lang).autoNote ?? { text: '', keep: '' }
    for (const width of [360, 1280]) {
      const options = {
        locale: lang,
        viewport: { width, height: width === 360 ? 640 : 800 },
        reducedMotion: 'reduce' as const,
      }
      const { page, close } = await open(browser, '/', options)
      await expect(note(page)).toBeVisible()
      await expect(note(page)).toHaveText(words.text)
      await expect(note(page)).toHaveAttribute('role', 'status')
      const box = await page.getByRole('button', { name: words.keep }).boundingBox()
      expect(box?.width).toBeGreaterThanOrEqual(44)
      expect(box?.height).toBeGreaterThanOrEqual(44)
      const control = await page.locator('header .lang > summary').boundingBox()
      const at = await note(page).boundingBox()
      expect(at?.y).toBeGreaterThanOrEqual((control?.y ?? 0) + (control?.height ?? 0) - 1)
      expect(at?.x).toBeGreaterThanOrEqual(0)
      expect((at?.x ?? 0) + (at?.width ?? 0)).toBeLessThanOrEqual(width)
      const edges = () =>
        page.evaluate(() =>
          ['.hero', '.hero__body', '.hero__photo', '.hero__actions'].map((s) => {
            const r = document.querySelector(s)?.getBoundingClientRect()
            return r === undefined ? null : [r.top, r.bottom, r.left, r.right]
          }),
        )
      const withNote = await edges()
      await page.goto(`${base}/`)
      await expect(page.locator('html')).toHaveAttribute('lang', lang)
      await expect(note(page)).toBeHidden()
      expect(await edges(), `${String(width)} px`).toEqual(withNote)
      await close()
    }
  })

test('DS-33: closing the note by keyboard puts focus on the language control', async ({
  browser,
}) => {
  const { page, close } = await open(browser, '/', { locale: 'en-GB' })
  await page.getByRole('button', { name: 'Keep English' }).focus()
  await page.keyboard.press('Enter')
  await expect(note(page)).toBeHidden()
  await expect(page.locator('.lang > summary')).toBeFocused()
  await close()
})

test('DS-33: a visitor who has chosen a language is not shown the note later; never on Persian, never without script', async ({
  browser,
}) => {
  const chose = await open(browser, '/fa/', { locale: 'en-GB' })
  await chose.page.locator('.lang > summary').click()
  await chose.page.locator('.lang__panel a[hreflang="en"]').click()
  await chose.page.waitForURL(`${base}/en/`)
  await chose.page.goto(`${base}/`)
  await expect(note(chose.page)).toBeHidden()
  await chose.close()

  const fa = await open(browser, '/', { locale: 'fa' })
  await expect(note(fa.page)).toHaveCount(0)
  expect(await fa.page.evaluate(() => Object.keys(localStorage))).toEqual([])
  await fa.close()

  const plain = await open(browser, '/', { locale: 'en-GB', javaScriptEnabled: false })
  await expect(note(plain.page)).toBeHidden()
  await plain.close()
})

test('MK-95: "home" on every kind of Persian page leads to /fa/, and /fa without its slash reaches it', async ({
  browser,
}) => {
  for (const path of [
    paths.office('fa'),
    paths.topic('fa', 'strabismus', 'children'),
    '/404.html',
  ]) {
    const { page, close } = await open(browser, path, { locale: 'en-GB' })
    await expect(page.locator('a[href="/"]')).toHaveCount(0)
    await page.locator('header a[href="/fa/"]').first().click()
    await page.waitForURL(`${base}/fa/`)
    await expect(page.locator('html')).toHaveAttribute('lang', 'fa')
    await close()
  }
  const { page, close } = await open(browser, '/fa', { locale: 'en-GB' })
  expect(pathOf(page)).toBe('/fa/')
  await close()
})

test('cr-11-T118: each home asks once for each preloaded font file of its language, at / as at its address', async ({
  browser,
}) => {
  for (const [locale, lang] of CASES.slice(0, 4))
    for (const path of ['/', paths.home(lang)]) {
      const { page, asked, close } = await open(browser, path, { locale })
      await page.evaluate(() => document.fonts.ready)
      const preload = page.locator('link[rel=preload][as=font]')
      await expect(preload).toHaveCount(PAGE_FONTS[lang].length)
      for (const link of await preload.all()) {
        const href = (await link.getAttribute('href')) ?? ''
        expect(asked.filter((u) => u === `${base}${href}`)).toHaveLength(1)
      }
      // The Arabic page draws with Vazirmatn too.
      if (lang === 'en' || lang === 'tg')
        expect(asked.filter((u) => u.includes('vazirmatn-nl'))).toEqual([])
      await close()
    }
})
