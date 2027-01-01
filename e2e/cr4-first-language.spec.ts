// The first language at `/` (cr-11-65, cr-11-T104, cr-11-T118; R1a, BA-26 to BA-29 and BA-136 as amended by
// cr-11, MK-22, MK-95, DS-33; openapi.yaml Q18, Q19). The server answers `/` with one of the four homes: the
// choice this browser holds, then the country, then the browser's languages, then English. `/` never moves.
// What a visitor's own choice stores in the browser (the language control, T121) is cr-11-T136's.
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
import { gotoInSiteFont } from './site-font.js'

/** The header that stands for Cloudflare's country on the test Worker (playwright.config.ts). */
const COUNTRY = 'x-test-country'

/** Opens `/`, which stays at `/`, and returns the language of the page it shows. */
async function openRoot(page: Page) {
  await page.goto('/')
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
  expect(new URL(page.url()).pathname).toBe('/')
  return page.locator('html').getAttribute('lang')
}

// ---- BA-26, BA-136: the browser's list decides at `/` when the country does not ------------------------------

const RULES: { list: string[]; ends: CLang; why: string }[] = [
  { list: ['fa-IR', 'fa'], ends: 'fa', why: 'Persian first' },
  { list: ['fa-AF'], ends: 'fa', why: 'fa-AF is Persian by its language part' },
  { list: ['de-DE', 'fa'], ends: 'fa', why: 'no site language before fa' },
  { list: ['en-US', 'en', 'fa'], ends: 'fa', why: 'fa anywhere in the list' },
  { list: ['ar-IQ', 'ru', 'fa'], ends: 'fa', why: 'fa anywhere wins over Arabic' },
  { list: ['ar-IQ', 'ar'], ends: 'ar', why: 'Arabic first' },
  { list: ['fr-FR', 'ar'], ends: 'ar', why: 'Arabic is the only language of ours' },
  { list: ['tg-TJ'], ends: 'tg', why: 'Tajik first' },
  { list: ['tg', 'ar'], ends: 'tg', why: 'the earlier of Tajik and Arabic' },
  { list: ['en-GB', 'en'], ends: 'en', why: 'English first' },
  { list: ['ru-RU', 'ru'], ends: 'en', why: 'Russian gets English' },
]

for (const row of RULES) {
  test(`BA-26, BA-136: browser languages [${row.list.join(', ')}] and no country show ${row.ends} at / (${row.why})`, async ({
    browser,
    baseURL,
  }) => {
    const ctx = await visitor(browser, baseURL, { languages: row.list })
    try {
      expect(await openRoot(await ctx.newPage())).toBe(row.ends)
    } finally {
      await ctx.close()
    }
  })
}

test('BA-26: script off, `/` is the same page as with it', async ({ browser, baseURL }) => {
  const ctx = await visitor(browser, baseURL, { languages: ['ar-IQ'], javaScriptEnabled: false })
  try {
    const page = await ctx.newPage()
    expect(await openRoot(page)).toBe('ar')
    await expect(page.locator('#langnote')).toBeHidden()
  } finally {
    await ctx.close()
  }
})

test('BA-136, Q18: the country comes before the browser, the remembered choice before the country; the answer is 200 with that home and its canonical', async ({
  request,
}) => {
  const rows: [string | null, string | null, string | null, CLang][] = [
    // country, Accept-Language, remembered, language
    ['IR', 'en-GB', null, 'fa'],
    ['AF', 'en-GB', null, 'fa'],
    ['TJ', 'ru', null, 'tg'],
    ['IQ', 'en-GB', null, 'ar'],
    ['DE', 'de,fa;q=0.5', null, 'fa'],
    ['DE', 'de', null, 'en'],
    ['XX', 'ar', null, 'ar'],
    [null, null, null, 'en'],
    ['IR', 'fa', '1.tg', 'tg'],
    ['IR', 'fa', '1.xx', 'fa'],
  ]
  for (const [country, accept, prefs, lang] of rows) {
    const res = await request.get('/', {
      maxRedirects: 0,
      headers: {
        'accept-language': accept ?? '',
        ...(country === null ? {} : { [COUNTRY]: country }),
        ...(prefs === null ? {} : { cookie: `prefs=${prefs}` }),
      },
    })
    const row = JSON.stringify([country, accept, prefs])
    expect(res.status(), row).toBe(200)
    const html = await res.text()
    expect(html, row).toMatch(new RegExp(`<html[^>]*lang="${lang}"`))
    const canonical = must(/<link rel="canonical" href="([^"]+)"/.exec(html)?.[1], 'canonical')
    expect(new URL(canonical).pathname, row).toBe(`/${lang}/`)
    expect(res.headers()['cache-control'], row).toBe('private, no-cache')
    expect(res.headers().vary, row).toMatch(/Cookie, Accept-Language/)
  }
})

// ---- MK-22, BA-27: no redirect from the server, and no address but `/` looks at the visitor -------------------

test('MK-22, BA-27: every public address answers 200 with its own page and no redirect, whatever the languages and the country', async ({
  request,
}) => {
  const paths = await allSitemapPaths(request)
  expect(paths.length).toBeGreaterThan(50)
  const langOf = (path: string) => /^\/(en|ar|tg)\//.exec(path)?.[1] ?? 'fa'
  for (const headers of [
    { 'accept-language': '' },
    { 'accept-language': 'ar-IQ,ar;q=0.9', [COUNTRY]: 'IQ' },
    { 'accept-language': 'tg-TJ', [COUNTRY]: 'TJ' },
    { 'accept-language': 'en-GB,en;q=0.9', [COUNTRY]: 'GB' },
  ]) {
    for (const path of paths) {
      const res = await request.get(path, { maxRedirects: 0, headers })
      const at = `${path} with ${JSON.stringify(headers)}`
      expect(res.status(), at).toBe(200)
      expect(await res.text(), at).toMatch(new RegExp(`<html[^>]*lang="${langOf(path)}"`))
    }
  }
})

// ---- MK-24, BA-137: what the browser keeps; no other origin ---------------------------------------------------

test('MK-24, BA-137: opening pages sets no cookie and stores nothing but the mark that the note was shown', async ({
  browser,
  baseURL,
}) => {
  const ctx = await visitor(browser, baseURL, { languages: ['tg'] })
  try {
    const page = await ctx.newPage()
    expect(await openRoot(page)).toBe('tg')
    await page.goto('/tg/office/')
    await page.goto('/privacy/')
    await page.goto('/en/')
    const kept = await stored(page)
    expect(Object.keys(kept.local)).toEqual(['langNote'])
    expect(kept.sessionKeys.filter((k) => k !== 'seen')).toEqual([])
    expect(kept.cookie).toBe('')
    expect(await ctx.cookies()).toEqual([])
  } finally {
    await ctx.close()
  }
})

test('BA-28 as amended: a language left in storage by the earlier site changes nothing at /', async ({
  browser,
  baseURL,
}) => {
  const storedLang = JSON.stringify({ code: 'ar', until: Date.now() + 1e9 })
  const ctx = await visitor(browser, baseURL, { languages: ['ru'], storedLang })
  try {
    expect(await openRoot(await ctx.newPage())).toBe('en')
  } finally {
    await ctx.close()
  }
})

for (const lang of CLANGS) {
  test(`MK-24 (${lang}): the privacy notice says that one cookie keeps the chosen language, for 180 days, and that the browser keeps copies of public pages`, async ({
    page,
  }) => {
    await page.goto(`${lp(lang)}/privacy/`)
    const text = (await page.locator('main').innerText()).replace(/\s+/g, ' ')
    // (cr-11-T62, MK-96) The words of content/<lang>/pages/privacy.md.
    const sentences: Record<CLang, readonly string[]> = {
      fa: ['زبانی که در فهرست زبان‌ها انتخاب کرده‌اید', '۱۸۰ روز', 'نسخه‌ای از صفحه‌های عمومی'],
      en: [
        'the language you chose in the language list',
        'deleted after 180 days',
        'copies of the public pages',
      ],
      ar: ['اللغة التي اخترتها من قائمة اللغات', '180 يومًا', 'نسخًا من الصفحات العامة'],
      tg: [
        'забонеро, ки дар рӯйхати забонҳо интихоб кардаед',
        '180 рӯз',
        'нусхаи саҳифаҳои умумиро',
      ],
    }
    for (const sentence of sentences[lang]) expect(text).toContain(sentence)
  })
}

test('BA-29, scope criterion 4: opening / makes no request to another origin', async ({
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

test('BA-29, MK-22: every page names itself as canonical (the Persian home: /fa/, and / is in no sitemap) and its x-default is the English version', async ({
  request,
}) => {
  const paths = await allSitemapPaths(request)
  expect(paths).toEqual(expect.arrayContaining(['/fa/', '/en/', '/ar/', '/tg/']))
  expect(paths).not.toContain('/')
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
    text: /This page opened in English\. You can choose another language here\./,
    close: /Keep English/,
    dir: 'ltr',
    locale: 'en-GB',
  },
  ar: {
    text: /فُتحت هذه الصفحة بالعرب\u064aة\. \u064aم\u0643ن\u0643 اخت\u064aار لغة أخرى من هنا\./,
    close: /./,
    dir: 'rtl',
    locale: 'ar-IQ',
  },
  tg: {
    text: /Ин саҳифа бо забони тоҷикӣ кушода шуд\. Забони дигарро аз ин ҷо интихоб кунед\./,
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
        // Measured in the web font: on Linux the text is wider in the font it waits in. The note is
        // shown at the first opening of `/` only, so the font is stored from another page first.
        await gotoInSiteFont(page, `/${lang}/office/`)
        expect(await openRoot(page)).toBe(lang)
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
        // DS-33: at 360 px two lines, three in Tajik. At 320 px the design sets no number and the
        // English words of cr-11 (MK-95) fill the second line to 4 px, so three are allowed there.
        if (width <= 360)
          expect(nb.height).toBeLessThanOrEqual(lang === 'tg' || width === 320 ? 100 : 92)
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
      expect(await openRoot(a)).toBe('en')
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
    expect(await openRoot(page)).toBe('fa')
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
    expect(await openRoot(page)).toBe('ar')
    await expect(page.locator('#langnote')).toBeVisible()
    await page.reload()
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    await expect(page.locator('#langnote'), 'shown once on this device').toBeHidden()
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

test('DS-33: following a language link ends the note on this device', async ({
  browser,
  baseURL,
}) => {
  const ctx = await visitor(browser, baseURL, { languages: ['en-GB'] })
  try {
    const page = await ctx.newPage()
    expect(await openRoot(page)).toBe('en')
    await expect(page.locator('#langnote')).toBeVisible()
    await openLangs(page)
    await langLinks(page).filter({ hasText: LANG_NAMES.tg }).click()
    await expect(page).toHaveURL(/\/tg\/$/)
    await expect(page.locator('#langnote')).toBeHidden()
    await openRoot(page)
    await expect(page.locator('#langnote')).toBeHidden()
  } finally {
    await ctx.close()
  }
})

test('DS-33: the close button hides the note for good and returns focus to the language control', async ({
  browser,
  baseURL,
}) => {
  const ctx = await visitor(browser, baseURL, { languages: ['en-GB'] })
  try {
    const page = await ctx.newPage()
    expect(await openRoot(page)).toBe('en')
    const button = page.locator('#langnote').getByRole('button')
    await button.focus()
    await page.keyboard.press('Enter')
    await expect(page.locator('#langnote')).toBeHidden()
    await expect(langControl(page)).toBeFocused()
    expect(await openRoot(page)).toBe('en')
    await expect(page.locator('#langnote')).toBeHidden()
  } finally {
    await ctx.close()
  }
})
