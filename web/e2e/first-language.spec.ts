// (cr-4-T7, architecture 3.8 "Tests") The first language at / in a real browser: the browser's
// locale moves / to its home page (BA-26, MK-23), a choice in the list is remembered (BA-28), an
// expired or malformed memory is ignored, a crawler is never moved, and BA-27's addresses never
// move. The note (DS-33) shows only on a home page reached by the browser's language, closes with
// a 44 px named button, moves nothing, and is gone after any language link, on a page opened by
// its address, on Persian and without script. Storage holds only the contract's keys (MK-24) and
// nothing is requested from another origin (BA-29).
import { paths, type Lang } from '@clinic/shared'
import { expect, test, type Browser, type BrowserContextOptions, type Page } from '@playwright/test'
import { baseUrl } from './support/env.js'

const base = baseUrl('sample')
const DAY = 864e5
const GOOGLEBOT =
  'Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; Googlebot/2.1; +http://www.google.com/bot.html) Chrome/140.0 Safari/537.36'

const NOTE: Record<Exclude<Lang, 'fa'>, { text: string; keep: string }> = {
  en: { text: "This page is in English because of your browser's language.", keep: 'Keep English' },
  ar: { text: 'تظهر هذه الصفحة بالعربية بسبب لغة متصفحك.', keep: 'البقاء على العربية' },
  tg: { text: 'Забони саҳифа аз рӯи браузери шумо интихоб шуд.', keep: 'Бо тоҷикӣ мондан' },
}

type Stored = { code: string; until: number } | string

function storage(
  value: Stored,
): Exclude<BrowserContextOptions['storageState'], string | undefined> {
  return {
    cookies: [],
    origins: [
      {
        origin: base,
        localStorage: [
          { name: 'lang', value: typeof value === 'string' ? value : JSON.stringify(value) },
        ],
      },
    ],
  }
}

interface Opened {
  page: Page
  others: string[]
  close: () => Promise<void>
}

/** Opens `path` in a fresh context and waits until the page has settled where the script sent it. */
async function open(
  browser: Browser,
  path: string,
  options: BrowserContextOptions,
): Promise<Opened> {
  const context = await browser.newContext(options)
  const page = await context.newPage()
  const others: string[] = []
  page.on('request', (r) => {
    if (new URL(r.url()).origin !== base) others.push(r.url())
  })
  await page.goto(`${base}${path}`, { waitUntil: 'load' })
  return { page, others, close: () => context.close() }
}

const pathOf = (page: Page) => new URL(page.url()).pathname

test.describe('BA-26, MK-23: the browser language at /', () => {
  const cases: [string, string][] = [
    ['fa', '/'],
    ['fa-IR', '/'],
    ['ar-IQ', '/ar/'],
    ['tg', '/tg/'],
    ['en-GB', '/en/'],
    ['ru', '/en/'],
    ['de-DE', '/en/'],
  ]
  for (const [locale, to] of cases)
    test(`locale ${locale}: / ends on ${to}, with no request to another origin`, async ({
      browser,
    }) => {
      const { page, others, close } = await open(browser, '/', { locale })
      expect(pathOf(page)).toBe(to)
      const lang = to === '/' ? 'fa' : to.slice(1, 3)
      await expect(page.locator('html')).toHaveAttribute('lang', lang)
      // replace(): the root is not in the history, so Back does not bounce. The new tab's blank
      // page and the page itself are the two entries, as when / stays Persian.
      expect(await page.evaluate(() => history.length)).toBe(2)
      expect(others).toEqual([])
      await close()
    })

  test('a topic address opened with an English browser stays the Persian topic (MK-23)', async ({
    browser,
  }) => {
    const topic = paths.topic('fa', 'strabismus', 'children')
    const { page, close } = await open(browser, topic, { locale: 'en-GB' })
    expect(pathOf(page)).toBe(topic)
    await expect(page.locator('html')).toHaveAttribute('lang', 'fa')
    await close()
  })

  test('a crawler naming itself stays on the Persian root (MK-22, architecture 3.8)', async ({
    browser,
  }) => {
    const { page, close } = await open(browser, '/', { locale: 'en-GB', userAgent: GOOGLEBOT })
    expect(pathOf(page)).toBe('/')
    await expect(page.locator('html')).toHaveAttribute('lang', 'fa')
    await close()
  })

  test('without script, / is the Persian page for every browser language (MK-22)', async ({
    browser,
  }) => {
    for (const locale of ['ar-IQ', 'en-GB', 'tg']) {
      const { page, close } = await open(browser, '/', { locale, javaScriptEnabled: false })
      expect(pathOf(page), locale).toBe('/')
      await expect(page.locator('html')).toHaveAttribute('lang', 'fa')
      await close()
    }
  })
})

test.describe('BA-28: the remembered choice', () => {
  test('choosing «فارسی» on the English home is remembered: / shows Persian in a new context with the same storage; then Arabic', async ({
    browser,
  }) => {
    const first = await open(browser, '/', { locale: 'en-GB' })
    expect(pathOf(first.page)).toBe('/en/')
    await first.page.locator('.lang > summary').click()
    await first.page.locator('.lang__panel a[hreflang="fa"]').click()
    await first.page.waitForURL(`${base}/`)
    await expect(first.page.locator('html')).toHaveAttribute('lang', 'fa')
    const kept = await first.page.evaluate(() => localStorage.getItem('lang'))
    const value = JSON.parse(kept ?? 'null') as { code: string; until: number }
    expect(value.code).toBe('fa')
    // 365 days ahead, give or take the test's own seconds.
    expect(Math.abs(value.until - Date.now() - 365 * DAY)).toBeLessThan(60_000)
    const state = await first.page.context().storageState()
    await first.close()

    // "Close the browser, reopen it": a new context carrying the same storage.
    const again = await open(browser, '/', { locale: 'en-GB', storageState: state })
    expect(pathOf(again.page)).toBe('/')
    await expect(again.page.locator('html')).toHaveAttribute('lang', 'fa')
    await expect(again.page.locator('#langnote')).toHaveCount(0)
    // Choose Arabic, then open /: the Arabic home.
    await again.page.locator('.lang > summary').click()
    await again.page.locator('.lang__panel a[hreflang="ar"]').click()
    await again.page.waitForURL(`${base}/ar/`)
    await again.page.goto(`${base}/`)
    await again.page.waitForURL(`${base}/ar/`)
    await expect(again.page.locator('#langnote')).toBeHidden()
    // MK-24: only the language code and the two tab flags; no cookie.
    const keys = await again.page.evaluate(() => ({
      local: Object.keys(localStorage),
      session: Object.keys(sessionStorage),
    }))
    expect(keys.local).toEqual(['lang'])
    for (const k of keys.session) expect(['seen', 'autoLang']).toContain(k)
    expect(await again.page.context().cookies()).toEqual([])
    // Once the stored data is cleared, / follows the browser again (BA-28).
    await again.page.evaluate(() => {
      localStorage.clear()
    })
    await again.page.goto(`${base}/`)
    await again.page.waitForURL(`${base}/en/`)
    await again.close()
  })

  const ignored: [string, Stored][] = [
    ['expired', { code: 'ar', until: Date.now() - DAY }],
    ['an unknown code', { code: 'ru', until: Date.now() + DAY }],
    ['a path as code', { code: '//example.com', until: Date.now() + DAY }],
    ['malformed', '{"code":"ar"'],
    ['a bare code', 'ar'],
  ]
  for (const [what, value] of ignored)
    test(`a stored value that is ${what} is ignored and removed: a Persian browser stays on /`, async ({
      browser,
    }) => {
      const { page, close } = await open(browser, '/', {
        locale: 'fa',
        storageState: storage(value),
      })
      expect(pathOf(page)).toBe('/')
      expect(await page.evaluate(() => localStorage.getItem('lang'))).toBeNull()
      await close()
    })

  test('a stored Tajik moves a Persian browser to /tg/, with no note', async ({ browser }) => {
    const { page, close } = await open(browser, '/', {
      locale: 'fa',
      storageState: storage({ code: 'tg', until: Date.now() + DAY }),
    })
    expect(pathOf(page)).toBe('/tg/')
    await expect(page.locator('#langnote')).toBeHidden()
    await close()
  })
})

test.describe('BA-27: every other address answers in its own language, whatever is set', () => {
  const addresses: [string, Lang][] = [
    ['/en/', 'en'],
    ['/ar/', 'ar'],
    ['/tg/', 'tg'],
    [paths.office('fa'), 'fa'],
    [paths.topic('en', 'strabismus', 'children'), 'en'],
    [paths.abroad('ar'), 'ar'],
  ]
  for (const [path, lang] of addresses)
    test(`${path} never moves (locales fa, ar, tg, en, ru; and a different language remembered)`, async ({
      browser,
    }) => {
      const other = lang === 'ar' ? 'tg' : 'ar'
      const runs: BrowserContextOptions[] = [
        ...['fa', 'ar', 'tg', 'en', 'ru'].map((locale) => ({ locale })),
        { locale: 'ru', storageState: storage({ code: other, until: Date.now() + DAY }) },
      ]
      for (const options of runs) {
        const { page, close } = await open(browser, path, options)
        expect(pathOf(page), JSON.stringify(options.locale)).toBe(path)
        await expect(page.locator('html')).toHaveAttribute('lang', lang)
        await expect(page.locator('#langnote')).toBeHidden()
        await close()
      }
    })
})

test.describe('DS-33: the note', () => {
  for (const [locale, lang] of [
    ['en-GB', 'en'],
    ['ar-IQ', 'ar'],
    ['tg', 'tg'],
  ] as const)
    test(`${lang}: shown in its language under the language control after the browser choice, with a 44 px named close button; it moves nothing`, async ({
      browser,
    }) => {
      for (const width of [360, 1280]) {
        const viewport = { width, height: width === 360 ? 640 : 800 }
        const reducedMotion = 'reduce' as const
        const auto = await open(browser, '/', { locale, viewport, reducedMotion })
        expect(pathOf(auto.page)).toBe(`/${lang}/`)
        const note = auto.page.locator('#langnote')
        await expect(note).toBeVisible()
        await expect(note).toHaveText(NOTE[lang].text)
        await expect(note).toHaveAttribute('role', 'status')
        const close = auto.page.getByRole('button', { name: NOTE[lang].keep })
        const box = await close.boundingBox()
        expect(box?.width).toBeGreaterThanOrEqual(44)
        expect(box?.height).toBeGreaterThanOrEqual(44)
        // Under the language control, inside the screen.
        const list = await auto.page.locator('header .lang > summary').boundingBox()
        const noteBox = await note.boundingBox()
        expect(noteBox?.y).toBeGreaterThanOrEqual((list?.y ?? 0) + (list?.height ?? 0) - 1)
        expect((noteBox?.x ?? -1) >= 0 && (noteBox?.x ?? 0) + (noteBox?.width ?? 0) <= width).toBe(
          true,
        )
        const edges = (page: Page) =>
          page.evaluate(() =>
            ['.hero', '.hero__body', '.hero__photo', '.hero__actions'].map((s) => {
              const r = document.querySelector(s)?.getBoundingClientRect()
              return r === undefined ? null : [r.top, r.bottom, r.left, r.right]
            }),
          )
        const plain = await open(browser, `/${lang}/`, { locale, viewport, reducedMotion })
        await expect(plain.page.locator('#langnote')).toBeHidden()
        expect(await edges(auto.page), `${String(width)} px`).toEqual(await edges(plain.page))
        await plain.close()
        await auto.close()
      }
    })

  test('closing it keeps the language: the note goes, focus is on the language control, and / opens the same page without a note', async ({
    browser,
  }) => {
    const { page, close } = await open(browser, '/', { locale: 'en-GB' })
    await page.getByRole('button', { name: 'Keep English' }).focus()
    await page.keyboard.press('Enter')
    await expect(page.locator('#langnote')).toBeHidden()
    await expect(page.locator('.lang > summary')).toBeFocused()
    expect(
      JSON.parse((await page.evaluate(() => localStorage.getItem('lang'))) ?? '{}'),
    ).toMatchObject({
      code: 'en',
    })
    await page.goto(`${base}/`)
    await page.waitForURL(`${base}/en/`)
    await expect(page.locator('#langnote')).toBeHidden()
    await close()
  })

  test('absent after any language link, on the next visit to that page, and on a page reached by a link', async ({
    browser,
  }) => {
    const { page, close } = await open(browser, '/', { locale: 'ar-IQ' })
    await expect(page.locator('#langnote')).toBeVisible()
    // A reload is a visit to the page by its address: no note.
    await page.reload()
    await expect(page.locator('#langnote')).toBeHidden()
    await close()

    const second = await open(browser, '/', { locale: 'tg' })
    await expect(second.page.locator('#langnote')).toBeVisible()
    await second.page.locator('.lang > summary').click()
    await second.page.locator('.lang__panel a[hreflang="en"]').click()
    await second.page.waitForURL(`${base}/en/`)
    await expect(second.page.locator('#langnote')).toBeHidden()
    expect(await second.page.evaluate(() => sessionStorage.getItem('autoLang'))).toBeNull()
    await second.close()
  })

  test('never on Persian, and never without script', async ({ browser }) => {
    const fa = await open(browser, '/', { locale: 'fa' })
    await expect(fa.page.locator('#langnote')).toHaveCount(0)
    await fa.close()
    const noScript = await open(browser, '/en/', { locale: 'en-GB', javaScriptEnabled: false })
    await expect(noScript.page.locator('#langnote')).toBeHidden()
    await noScript.close()
  })

  test('the redirected request: /en without its slash reaches /en/ with no note', async ({
    browser,
  }) => {
    const { page, close } = await open(browser, '/en', { locale: 'en-GB' })
    expect(pathOf(page)).toBe('/en/')
    await expect(page.locator('#langnote')).toBeHidden()
    await close()
  })
})

test.describe('cr-4-performance-p1-1 (architecture D28, 3.8): the root preloads its font only for a visitor who stays', () => {
  /** Opens / in a fresh context and lists the font files requested until the fonts are ready. */
  async function fontsAtRoot(
    browser: Browser,
    options: BrowserContextOptions,
  ): Promise<{ to: string; fonts: string[]; preloads: (string | null)[] }> {
    const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, ...options })
    const page = await context.newPage()
    const fonts: string[] = []
    page.on('request', (r) => {
      if (r.resourceType() === 'font' || r.url().endsWith('.woff2'))
        fonts.push(new URL(r.url()).pathname)
    })
    await page.goto(`${base}/`, { waitUntil: 'load' })
    await page.evaluate(() => document.fonts.ready)
    await page.waitForTimeout(300)
    const preloads = await page
      .locator('link[rel=preload][as=font]')
      .evaluateAll((links) => links.map((l) => l.getAttribute('href')))
    const to = pathOf(page)
    await context.close()
    return { to, fonts, preloads }
  }

  for (const locale of ['en-US', 'tg-TJ'])
    test(`locale ${locale}: / moves on and no Vazirmatn file is requested`, async ({ browser }) => {
      const got = await fontsAtRoot(browser, { locale })
      expect(got.to).not.toBe('/')
      expect(got.fonts.filter((f) => f.includes('vazirmatn'))).toEqual([])
    })

  test('Persian: / requests exactly one font file, the one its script preloads (crossorigin)', async ({
    browser,
  }) => {
    const got = await fontsAtRoot(browser, { locale: 'fa-IR' })
    expect(got.to).toBe('/')
    expect(got.fonts).toHaveLength(1)
    expect(got.fonts[0]).toMatch(/\/assets\/vazirmatn-nl\.[^/]+\.woff2$/)
    expect(got.preloads).toEqual([got.fonts[0]])
  })

  test('the root HTML carries no static font preload; the image preload stays', async ({
    request,
  }) => {
    const html = await (await request.get(`${base}/`)).text()
    expect(html).not.toMatch(/<link rel="preload" as="font"/)
    expect(html).toMatch(/<link rel="preload" as="image"/)
  })
})

test.describe('cr-4-seo-p1-1: named fetchers that do not say "bot" stay on the Persian root', () => {
  for (const userAgent of [
    'Mozilla/5.0 (compatible; Google-InspectionTool/1.0;)',
    'Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; GoogleOther) Chrome/140.0 Safari/537.36',
    'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Safari/537.36 Google-Read-Aloud',
    'Mozilla/5.0 (compatible; Yahoo! Slurp; http://help.yahoo.com/help/us/ysearch/slurp)',
    'Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko); compatible; ChatGPT-User/1.0',
  ])
    test(userAgent.slice(0, 60), async ({ browser }) => {
      const { page, close } = await open(browser, '/', { locale: 'en-US', userAgent })
      expect(pathOf(page)).toBe('/')
      await expect(page.locator('html')).toHaveAttribute('lang', 'fa')
      await close()
    })
})
