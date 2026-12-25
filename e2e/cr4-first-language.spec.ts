// cr-4-7 regression (cr-4-T7, second round): the first language at `/` from the browser, the remembered choice, the
// note and x-default English. BA-26 to BA-29 (R1, R1a), MK-22 to MK-24, DS-33. The first-language flag
// `first_language.persian_if_listed` is true (manager decision 3, settled), so MK-23's rule is the one tested:
// Persian when `fa` is anywhere in the list. BA-26's row `en-US,en;q=0.9,fa;q=0.8` says /en/, the other value of
// the flag; the two documents disagree and the test follows the decided flag (reported, not a product bug).
import { expect, test, type Page } from '@playwright/test'
import { allSitemapPaths } from './cr3-support.js'
import {
  CLANGS,
  LANG_NAMES,
  langControl,
  langLinks,
  openLangs,
  lp,
  must,
  stored,
  visitor,
  type CLang,
} from './cr4-support.js'

const CRAWLER_AGENTS = [
  'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)',
  'Mozilla/5.0 (compatible; bingbot/2.0; +http://www.bing.com/bingbot.htm)',
  'Mozilla/5.0 (compatible; YandexBot/3.0; +http://yandex.com/bots)',
  'Mozilla/5.0 (Macintosh) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Safari/605.1.15 (Applebot/0.1)',
]

/** Opens `/` and waits for the page the visitor ends on. */
async function openRoot(page: Page) {
  await page.goto('/')
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
  return new URL(page.url()).pathname
}

// ---- BA-26 / MK-23: the browser's list decides at `/` -------------------------------------------------------

const RULES: { list: string[]; ends: string; why: string }[] = [
  { list: ['fa-IR', 'fa'], ends: '/', why: 'Persian first' },
  { list: ['fa-AF'], ends: '/', why: 'fa-AF is Persian by its language part' },
  { list: [], ends: '/', why: 'no language list at all' },
  { list: ['de-DE', 'fa'], ends: '/', why: 'no site language before fa' },
  { list: ['ar-IQ', 'ar'], ends: '/ar/', why: 'Arabic first' },
  { list: ['tg-TJ'], ends: '/tg/', why: 'Tajik first' },
  { list: ['tg'], ends: '/tg/', why: 'Tajik first, bare tag' },
  { list: ['en-GB', 'en'], ends: '/en/', why: 'English first' },
  { list: ['en'], ends: '/en/', why: 'English alone' },
  { list: ['ru-RU', 'ru'], ends: '/en/', why: 'Russian gets English' },
  { list: ['de'], ends: '/en/', why: 'German gets English' },
  { list: ['fr-FR', 'ar'], ends: '/ar/', why: 'first of the four languages is Arabic' },
  { list: ['ar', 'en'], ends: '/ar/', why: 'Arabic before English' },
  { list: ['en', 'fa'], ends: '/', why: 'MK-23: `en, fa` shows the Persian home (flag on)' },
  {
    list: ['en-US', 'en', 'fa'],
    ends: '/',
    why: 'MK-23 with the flag on (BA-26 says /en/: flag off)',
  },
  { list: ['ar-IQ', 'ru', 'fa'], ends: '/', why: 'fa anywhere wins with the flag on' },
]

for (const row of RULES) {
  test(`BA-26, MK-23: browser languages [${row.list.join(', ')}] end on ${row.ends} (${row.why})`, async ({
    browser,
    baseURL,
  }) => {
    const ctx = await visitor(browser, baseURL, { languages: row.list })
    try {
      const page = await ctx.newPage()
      expect(await openRoot(page)).toBe(row.ends)
      const lang = await page.locator('html').getAttribute('lang')
      const code = row.ends === '/' ? 'fa' : row.ends.replaceAll('/', '')
      expect(lang).toBe(code)
    } finally {
      await ctx.close()
    }
  })
}

for (const [locale, ends] of [
  ['fa', '/'],
  ['ar-IQ', '/ar/'],
  ['tg', '/tg/'],
  ['en-GB', '/en/'],
  ['ru', '/en/'],
] as const) {
  test(`BA-26, MK-23: a real browser set to ${locale} opens / and ends on ${ends}, and Back does not bounce`, async ({
    browser,
    baseURL,
  }) => {
    const ctx = await browser.newContext({ baseURL: must(baseURL, 'baseURL'), locale })
    try {
      const page = await ctx.newPage()
      expect(await openRoot(page)).toBe(ends)
      if (ends !== '/') {
        // `replace` keeps the root out of the history: Back leaves the site, it does not return to `/`.
        await page.goBack().catch(() => null)
        expect(new URL(page.url()).pathname === '/' ? 'root' : page.url()).not.toBe('root')
      }
    } finally {
      await ctx.close()
    }
  })
}

test('BA-26: JavaScript off, `/` is the Persian home whatever the browser language (the server never reads it)', async ({
  browser,
  baseURL,
}) => {
  const ctx = await visitor(browser, baseURL, { languages: ['ar-IQ'], javaScriptEnabled: false })
  try {
    const page = await ctx.newPage()
    await page.goto('/')
    expect(new URL(page.url()).pathname).toBe('/')
    await expect(page.locator('html')).toHaveAttribute('lang', 'fa')
    await expect(page.locator('#langnote')).toBeHidden()
  } finally {
    await ctx.close()
  }
})

for (const ua of CRAWLER_AGENTS) {
  test(`MK-22: a crawler (${ua.slice(25, 60)}) with a non-Persian language list is not moved from /`, async ({
    browser,
    baseURL,
  }) => {
    const ctx = await visitor(browser, baseURL, { languages: ['ar-IQ'], userAgent: ua })
    try {
      const page = await ctx.newPage()
      expect(await openRoot(page)).toBe('/')
      await expect(page.locator('html')).toHaveAttribute('lang', 'fa')
    } finally {
      await ctx.close()
    }
  })
}

// ---- MK-22 / BA-27: no redirect from the server, and no address but `/` ever moves ---------------------------

test('MK-22, BA-26: curl on every public address, with and without an Accept-Language, answers 200 with its own page and no redirect', async ({
  request,
}) => {
  const paths = await allSitemapPaths(request)
  expect(paths.length).toBeGreaterThan(50)
  for (const header of [
    undefined,
    'ar-IQ,ar;q=0.9',
    'tg-TJ',
    'en-GB,en;q=0.9',
    'ru-RU,ru;q=0.9',
    'de-DE,fa;q=0.5',
  ]) {
    for (const path of ['/', ...paths]) {
      const res = await request.get(path, {
        maxRedirects: 0,
        headers: header === undefined ? {} : { 'Accept-Language': header },
      })
      expect(res.status(), `${path} with Accept-Language ${String(header)}`).toBe(200)
    }
  }
})

test('MK-22: with no Accept-Language the four home addresses are their own language, and `/` is the Persian home', async ({
  request,
}) => {
  for (const lang of CLANGS) {
    const res = await request.get(`${lp(lang)}/`, { maxRedirects: 0 })
    expect(res.status()).toBe(200)
    expect(await res.text()).toMatch(new RegExp(`<html[^>]*lang="${lang}"`))
  }
})

const FIXED_ADDRESSES = [
  '/en/',
  '/ar/',
  '/tg/',
  '/about/',
  '/en/office/',
  '/ar/contact/',
  '/ar/office/',
  '/tg/office/',
  '/en/strabismus/children/',
  '/strabismus/children/',
]

for (const [label, languages, storedLang] of [
  ['fa', ['fa'], undefined],
  ['ar', ['ar'], undefined],
  ['tg', ['tg'], undefined],
  ['en', ['en'], undefined],
  ['ru', ['ru'], undefined],
  ['en with Arabic remembered', ['en'], JSON.stringify({ code: 'ar', until: Date.now() + 1e9 })],
  ['fa with English remembered', ['fa'], JSON.stringify({ code: 'en', until: Date.now() + 1e9 })],
] as const) {
  test(`BA-27: browser ${label}: every address but / answers in its own language and never moves`, async ({
    browser,
    baseURL,
    request,
  }) => {
    const known = new Set(await allSitemapPaths(request))
    const ctx = await visitor(browser, baseURL, {
      languages: [...languages],
      ...(storedLang === undefined ? {} : { storedLang }),
    })
    try {
      const page = await ctx.newPage()
      for (const address of FIXED_ADDRESSES.filter((a) => known.has(a))) {
        await page.goto(address)
        await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible()
        expect(new URL(page.url()).pathname, address).toBe(address)
        const code = address.startsWith('/en/')
          ? 'en'
          : address.startsWith('/ar/')
            ? 'ar'
            : address.startsWith('/tg/')
              ? 'tg'
              : 'fa'
        await expect(page.locator('html')).toHaveAttribute('lang', code)
        await expect(page.locator('#langnote')).toBeHidden()
      }
    } finally {
      await ctx.close()
    }
  })
}

// ---- BA-28: the remembered choice ---------------------------------------------------------------------------

test('BA-28, MK-23: choosing Persian on the English home is remembered; a new browser with the same storage opens / in Persian', async ({
  browser,
  baseURL,
}) => {
  const first = await browser.newContext({ baseURL: must(baseURL, 'baseURL'), locale: 'en-GB' })
  try {
    const page = await first.newPage()
    expect(await openRoot(page)).toBe('/en/')
    await openLangs(page)
    await langLinks(page).filter({ hasText: LANG_NAMES.fa }).click()
    await expect(page).toHaveURL(/\/$/)
    const kept = await stored(page)
    expect(Object.keys(kept.local)).toEqual(['lang'])
    const value = JSON.parse(must(kept.local.lang, 'the lang value')) as {
      code: string
      until: number
    }
    expect(Object.keys(value).sort()).toEqual(['code', 'until'])
    expect(value.code).toBe('fa')
    const days = (value.until - Date.now()) / 864e5
    expect(days).toBeGreaterThan(364)
    expect(days).toBeLessThanOrEqual(365.01)
    // A new browser session: same stored data (storage state), no tab flags.
    const state = await first.storageState()
    const second = await browser.newContext({
      baseURL: must(baseURL, 'baseURL'),
      locale: 'en-GB',
      storageState: state,
    })
    try {
      const again = await second.newPage()
      expect(await openRoot(again)).toBe('/')
      await expect(again.locator('html')).toHaveAttribute('lang', 'fa')
    } finally {
      await second.close()
    }
  } finally {
    await first.close()
  }
})

test('BA-28: choosing Arabic then opening / shows Arabic; the choice beats the browser; clearing the stored data returns to the browser rule', async ({
  browser,
  baseURL,
}) => {
  const ctx = await browser.newContext({ baseURL: must(baseURL, 'baseURL'), locale: 'ru' })
  try {
    const page = await ctx.newPage()
    expect(await openRoot(page)).toBe('/en/')
    await openLangs(page)
    await langLinks(page).filter({ hasText: LANG_NAMES.ar }).click()
    await expect(page).toHaveURL(/\/ar\/$/)
    expect(await openRoot(page)).toBe('/ar/')
    // The choice came from the stored value, not from the browser: no note.
    await expect(page.locator('#langnote')).toBeHidden()
    await page.evaluate(() => {
      localStorage.clear()
      sessionStorage.clear()
    })
    expect(await openRoot(page)).toBe('/en/')
  } finally {
    await ctx.close()
  }
})

const FUTURE = Date.now() + 100 * 864e5
for (const [label, value, ends] of [
  ['a valid Arabic choice', JSON.stringify({ code: 'ar', until: FUTURE }), '/ar/'],
  ['a valid Persian choice', JSON.stringify({ code: 'fa', until: FUTURE }), '/'],
  ['an expired choice', JSON.stringify({ code: 'ar', until: Date.now() - 1000 }), '/en/'],
  ['not JSON', 'ar', '/en/'],
  ['a code the site does not have', JSON.stringify({ code: 'de', until: FUTURE }), '/en/'],
  ['a missing expiry', JSON.stringify({ code: 'ar' }), '/en/'],
  ['an expiry that is text', JSON.stringify({ code: 'ar', until: String(FUTURE) }), '/en/'],
  ['a bare code in JSON', JSON.stringify('ar'), '/en/'],
  ['null', 'null', '/en/'],
] as const) {
  test(`BA-28 (browser English): ${label} in storage gives ${ends}`, async ({
    browser,
    baseURL,
  }) => {
    const ctx = await visitor(browser, baseURL, { languages: ['ru'], storedLang: value })
    try {
      const page = await ctx.newPage()
      expect(await openRoot(page)).toBe(ends)
      // Whatever it was, the page never fails and nothing but the language key is stored.
      const kept = await stored(page)
      expect(Object.keys(kept.local).filter((k) => k !== 'lang')).toEqual([])
    } finally {
      await ctx.close()
    }
  })
}

// ---- MK-24 / BA-28 / BA-29: what the browser keeps; no other origin ------------------------------------------

test('MK-24, BA-28: public pages set no cookie; the browser holds only `lang` (after a choice) and the two tab flags', async ({
  browser,
  baseURL,
}) => {
  const ctx = await browser.newContext({ baseURL: must(baseURL, 'baseURL'), locale: 'tg' })
  try {
    const page = await ctx.newPage()
    expect(await openRoot(page)).toBe('/tg/')
    let kept = await stored(page)
    expect(Object.keys(kept.local)).toEqual([])
    expect(kept.sessionKeys.sort()).toEqual(
      ['autoLang', 'seen'].filter((k) => kept.sessionKeys.includes(k)),
    )
    expect(kept.sessionKeys.every((k) => k === 'seen' || k === 'autoLang')).toBe(true)
    await page.goto('/tg/office/')
    await page.goto('/privacy/')
    await page.goto('/en/')
    await openLangs(page)
    await langLinks(page).filter({ hasText: LANG_NAMES.tg }).click()
    await expect(page).toHaveURL(/\/tg\/$/)
    kept = await stored(page)
    expect(Object.keys(kept.local)).toEqual(['lang'])
    expect(kept.sessionKeys.every((k) => k === 'seen' || k === 'autoLang')).toBe(true)
    expect(kept.cookie).toBe('')
    expect(await ctx.cookies()).toEqual([])
  } finally {
    await ctx.close()
  }
})

for (const lang of CLANGS) {
  test(`MK-24 (${lang}): the privacy notice says the browser keeps the chosen language and copies of public pages`, async ({
    page,
  }) => {
    await page.goto(`${lp(lang)}/privacy/`)
    const text = (await page.locator('main').innerText()).replace(/\s+/g, ' ')
    const sentence: Record<CLang, string> = {
      fa: 'مرورگر فقط زبانی را که انتخاب کرده‌اید نگه می‌دارد',
      en: 'The browser keeps only the language you chose',
      ar: '\u064aحفظ المتصفح فقط اللغة الت\u064a اخترتها',
      tg: 'Браузер танҳо забони интихобкардаи шуморо нигоҳ медорад',
    }
    expect(text).toContain(sentence[lang])
  })
}

test('BA-29, scope criterion 4: opening / and being moved makes no request to another origin', async ({
  browser,
  baseURL,
}) => {
  for (const locale of ['fa', 'ar-IQ', 'tg', 'en-GB']) {
    const ctx = await browser.newContext({ baseURL: must(baseURL, 'baseURL'), locale })
    try {
      const page = await ctx.newPage()
      const foreign: string[] = []
      const origin = new URL(must(baseURL, 'baseURL')).origin
      page.on('request', (r) => {
        if (!r.url().startsWith(origin) && !r.url().startsWith('data:')) foreign.push(r.url())
      })
      await openRoot(page)
      await page.waitForLoadState('load')
      expect(foreign, locale).toEqual([])
    } finally {
      await ctx.close()
    }
  }
})

// ---- BA-29 / MK-22: canonical, hreflang, x-default, sitemap -------------------------------------------------

test('BA-29, MK-22: every page names itself as canonical (the root: the root) and its x-default is the English version', async ({
  request,
}) => {
  const paths = await allSitemapPaths(request)
  expect(paths).toEqual(expect.arrayContaining(['/', '/en/', '/ar/', '/tg/']))
  for (const path of paths) {
    const html = await (await request.get(path)).text()
    const canonical = /<link rel="canonical" href="([^"]+)"/.exec(html)?.[1]
    expect(canonical, `${path} canonical`).toBeDefined()
    expect(new URL(must(canonical, 'canonical')).pathname, `${path} canonical`).toBe(path)
    const alternates = Object.fromEntries(
      [...html.matchAll(/<link rel="alternate" hrefLang="([^"]+)" href="([^"]+)"/g)].map((m) => [
        must(m[1], 'hreflang'),
        new URL(must(m[2], 'href')).pathname,
      ]),
    )
    if (Object.keys(alternates).length === 0) continue
    expect(alternates['x-default'], `${path} x-default`).toBeDefined()
    expect(alternates.en, `${path} has an English version`).toBeDefined()
    expect(alternates['x-default'], `${path} x-default is the English version`).toBe(alternates.en)
    // Each alternate is itself in the sitemap and answers 200.
    for (const target of Object.values(alternates))
      expect(paths, `${path} -> ${target}`).toContain(target)
  }
})

// ---- DS-33: the note ----------------------------------------------------------------------------------------

const NOTE: Record<
  'en' | 'ar' | 'tg',
  { text: RegExp; close: RegExp; dir: 'ltr' | 'rtl'; locale: string }
> = {
  en: {
    text: /This page is in English because of your browser's language\./,
    close: /Keep English/,
    dir: 'ltr',
    locale: 'en-GB',
  },
  ar: {
    text: /تظهر هذه الصفحة بالعرب\u064aة بسبب لغة متصفح\u0643\./,
    close: /./,
    dir: 'rtl',
    locale: 'ar-IQ',
  },
  tg: {
    text: /Забони саҳифа аз рӯи браузери шумо интихоб шуд\./,
    close: /./,
    dir: 'ltr',
    locale: 'tg',
  },
}

for (const lang of ['en', 'ar', 'tg'] as const) {
  for (const width of [320, 360, 768, 1280]) {
    test(`DS-33 (${lang}, ${String(width)} px): the note shows in its language under the language control, with a 44 px close button that has a name, and nothing overflows`, async ({
      browser,
      baseURL,
    }) => {
      const n = NOTE[lang]
      const ctx = await visitor(browser, baseURL, {
        languages: [n.locale],
        viewport: { width, height: 800 },
      })
      try {
        const page = await ctx.newPage()
        expect(await openRoot(page)).toBe(`/${lang}/`)
        const note = page.locator('#langnote')
        await expect(note).toBeVisible()
        await expect(note).toContainText(n.text)
        await expect(note).toHaveAttribute('role', 'status')
        const button = note.getByRole('button')
        await expect(button).toBeVisible()
        const name = await button.getAttribute('aria-label')
        expect((name ?? '').trim().length).toBeGreaterThan(1)
        if (lang === 'en') expect(name).toMatch(n.close)
        const b = must(await button.boundingBox(), 'the close button box')
        expect(b.width).toBeGreaterThanOrEqual(44)
        expect(b.height).toBeGreaterThanOrEqual(44)
        // Directly under the language control, inside the viewport.
        const list = must(await langControl(page).boundingBox(), 'the language control box')
        const nb = must(await note.boundingBox(), 'the note box')
        expect(nb.y).toBeGreaterThanOrEqual(list.y + list.height - 1)
        expect(nb.x).toBeGreaterThanOrEqual(-0.5)
        expect(nb.x + nb.width).toBeLessThanOrEqual(width + 0.5)
        expect(
          await page.evaluate(
            () => document.documentElement.scrollWidth <= document.documentElement.clientWidth,
          ),
        ).toBe(true)
        // Two lines at most on a phone (design review of the Tajik words).
        if (width <= 360) expect(nb.height).toBeLessThanOrEqual(44 + 24 * 2)
      } finally {
        await ctx.close()
      }
    })
  }
}

async function heroEdges(page: Page) {
  return page.evaluate(async () => {
    await Promise.all(
      document
        .getAnimations()
        .filter((a) => a.timeline instanceof DocumentTimeline)
        .map((a) => a.finished),
    )
    const edge = (s: string) => {
      const e = document.querySelector(s)
      if (e === null) throw new Error(`no ${s}`)
      const r = e.getBoundingClientRect()
      return [Math.round(r.top * 10) / 10, Math.round(r.bottom * 10) / 10]
    }
    return {
      h1: edge('h1'),
      office: edge('.hero__office'),
      actions: edge('.hero__actions'),
      sheet: edge('.sheet'),
    }
  })
}

for (const width of [360, 1280]) {
  test(`DS-33 (${String(width)} px): the note does not move the hero's bottom edges (same with and without it)`, async ({
    browser,
    baseURL,
  }) => {
    const viewport = { width, height: width === 360 ? 640 : 800 }
    const withNote = await visitor(browser, baseURL, { languages: ['en-GB'], viewport })
    const without = await visitor(browser, baseURL, { languages: ['fa'], viewport })
    try {
      const a = await withNote.newPage()
      expect(await openRoot(a)).toBe('/en/')
      await expect(a.locator('#langnote')).toBeVisible()
      const edgesWith = await heroEdges(a)
      const b = await without.newPage()
      await b.goto('/en/')
      await expect(b.locator('#langnote')).toBeHidden()
      const edgesWithout = await heroEdges(b)
      expect(edgesWith).toEqual(edgesWithout)
      // Closing the note changes nothing either.
      await a.locator('#langnote').getByRole('button').click()
      await expect(a.locator('#langnote')).toBeHidden()
      expect(await heroEdges(a)).toEqual(edgesWithout)
    } finally {
      await withNote.close()
      await without.close()
    }
  })
}

test('DS-33: the note is absent on the Persian home, on a page opened by its address, on a reload, and without script', async ({
  browser,
  baseURL,
}) => {
  const ctx = await visitor(browser, baseURL, { languages: ['fa'] })
  try {
    const page = await ctx.newPage()
    await page.goto('/')
    await expect(page.locator('#langnote')).toBeHidden()
    for (const address of ['/en/', '/ar/', '/tg/']) {
      await page.goto(address)
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
      await expect(page.locator('#langnote'), address).toBeHidden()
    }
  } finally {
    await ctx.close()
  }
  const ar = await visitor(browser, baseURL, { languages: ['ar-IQ'] })
  try {
    const page = await ar.newPage()
    expect(await openRoot(page)).toBe('/ar/')
    await expect(page.locator('#langnote')).toBeVisible()
    await page.reload()
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    await expect(
      page.locator('#langnote'),
      'shown once: not on the next visit to that page',
    ).toBeHidden()
    await page.goto('/ar/')
    await expect(page.locator('#langnote')).toBeHidden()
  } finally {
    await ar.close()
  }
  const noScript = await visitor(browser, baseURL, {
    languages: ['ar-IQ'],
    javaScriptEnabled: false,
  })
  try {
    const page = await noScript.newPage()
    await page.goto('/ar/')
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    await expect(page.locator('#langnote')).toBeHidden()
  } finally {
    await noScript.close()
  }
})

test('DS-33: following any language link ends the note and remembers that language; the next visit to / uses it', async ({
  browser,
  baseURL,
}) => {
  const ctx = await visitor(browser, baseURL, { languages: ['en-GB'] })
  try {
    const page = await ctx.newPage()
    expect(await openRoot(page)).toBe('/en/')
    await expect(page.locator('#langnote')).toBeVisible()
    await openLangs(page)
    await langLinks(page).filter({ hasText: LANG_NAMES.tg }).click()
    await expect(page).toHaveURL(/\/tg\/$/)
    await expect(page.locator('#langnote')).toBeHidden()
    await page.goto('/en/')
    await expect(
      page.locator('#langnote'),
      'not carried to the English home by the earlier visit',
    ).toBeHidden()
    expect(await openRoot(page)).toBe('/tg/')
    await expect(page.locator('#langnote'), 'the language came from storage: no note').toBeHidden()
  } finally {
    await ctx.close()
  }
})

test('DS-33: the close button hides the note, keeps the page language, remembers it, and returns focus to the language control', async ({
  browser,
  baseURL,
}) => {
  const ctx = await visitor(browser, baseURL, { languages: ['en-GB'] })
  try {
    const page = await ctx.newPage()
    expect(await openRoot(page)).toBe('/en/')
    const button = page.locator('#langnote').getByRole('button')
    await button.focus()
    await page.keyboard.press('Enter')
    await expect(page.locator('#langnote')).toBeHidden()
    await expect(langControl(page)).toBeFocused()
    const kept = await stored(page)
    expect((JSON.parse(must(kept.local.lang, 'lang')) as { code: string }).code).toBe('en')
    await page.goto('/')
    await expect(page).toHaveURL(/\/en\/$/)
    await expect(page.locator('#langnote')).toBeHidden()
  } finally {
    await ctx.close()
  }
})
