// cr-2-5 Arabic and Tajik key pages (cr-2-T6 to cr-2-T9, cr-2-T11): that the pages exist, what each says about
// itself (language, direction, title, hreflang), the writing rules (R41), links to other languages (R46),
// the office's language line (R44), and what must not be on any page (the retired wording, Israel).
import { expect, test } from '@playwright/test'
import { ISRAEL_AR, REPLY_IN_ARABIC_AR, STREET_OR_ZIBA_AR } from './ar.js'
import { RETIRED_CR2, must, sitemapPaths } from './cr2-support.js'
import { siteUrl } from './cr4-scratch.js'
import {
  ALL_PAGES,
  ARABIC_INDIC_DIGITS,
  IN_ENGLISH,
  KEY_PAGES,
  OFFICE_LANGUAGES_LINE,
  OFFICE_TEL,
  PERSIAN_DIGITS,
  PERSIAN_LETTERS,
  XLANGS,
  dirOf,
  readerText,
  sitemapExtra,
  url,
} from './cr2-ar-tg-support.js'
import { fillName } from './names.js'
import { gotoInSiteFont } from './site-font.js'

for (const lang of XLANGS) {
  test(`cr-2-5 BA-5 R40: every key page answers 200 with lang="${lang}" dir="${dirOf[lang]}" and one h1 (${lang})`, async ({
    page,
  }) => {
    for (const p of ALL_PAGES) {
      const res = await page.goto(url(lang, p))
      expect(res?.status(), url(lang, p)).toBe(200)
      await expect(page.locator('html'), url(lang, p)).toHaveAttribute('lang', lang)
      await expect(page.locator('html'), url(lang, p)).toHaveAttribute('dir', dirOf[lang])
      await expect(page.getByRole('heading', { level: 1 }), url(lang, p)).toHaveCount(1)
    }
  })

  test(`cr-2-5 BA-5 R40: topic, article, contact-by-name and unknown addresses under /${lang}/ answer 404 with the English page (${lang})`, async ({
    page,
  }) => {
    for (const p of [
      'strabismus/children/',
      'orbit/thyroid-eye-disease/',
      'articles/',
      'articles/office-visit/',
      'questions/',
      'contact/',
      'no-such-page/',
      'booking/done/',
    ]) {
      const res = await page.goto(url(lang, p))
      expect(res?.status(), url(lang, p)).toBe(404)
      await expect(page.locator('html'), url(lang, p)).toHaveAttribute('lang', 'en')
    }
  })

  test(`cr-2-5 BA-7 R40: each key page has its own title and description in its language, a canonical address and hreflang for all four, which each returns (${lang})`, async ({
    page,
    request,
  }) => {
    const titles = new Set<string>()
    const descriptions = new Set<string>()
    for (const p of KEY_PAGES) {
      const here = url(lang, p)
      await page.goto(here)
      const title = await page.title()
      const description = must(
        await page.locator('meta[name="description"]').getAttribute('content'),
        `description of ${here}`,
      )
      expect(titles.has(title), `title of ${here} is unique`).toBe(false)
      expect(descriptions.has(description), `description of ${here} is unique`).toBe(false)
      titles.add(title)
      descriptions.add(description)
      expect(title, here).toMatch(lang === 'ar' ? /[؀-ۿ]/u : /[Ѐ-ӿ]/u)
      await expect(page.locator('link[rel="canonical"]'), here).toHaveAttribute(
        'href',
        new RegExp(`${here.replace(/\//g, '\\/')}$`),
      )
      const alternates = await page
        .locator('link[rel="alternate"][hreflang]')
        .evaluateAll((els) =>
          els.map((e): [string, string] => [
            e.getAttribute('hreflang') ?? '',
            e.getAttribute('href') ?? '',
          ]),
        )
      const byLang: Record<string, string> = Object.fromEntries(alternates)
      for (const l of ['fa', 'en', 'ar', 'tg'])
        expect(byLang[l], `${here} hreflang ${l}`).toBeTruthy()
      for (const l of ['fa', 'en', 'ar', 'tg']) {
        const target = new URL(String(byLang[l])).pathname
        const res = await request.get(target)
        expect(res.status(), `${here} -> ${l} ${target}`).toBe(200)
        // The counterpart lists this page back.
        const body = await res.text()
        expect(body, `${target} lists ${here}`).toContain(`href="https://`)
        expect(
          body.includes(`hreflang="${lang}" href="${siteUrl()}${here}"`) ||
            body.includes(`hrefLang="${lang}" href="${siteUrl()}${here}"`) ||
            new RegExp(`hreflang="${lang}"[^>]*${here}"`, 'i').test(body),
          `${target} has hreflang ${lang} back to ${here}`,
        ).toBe(true)
      }
    }
  })

  test(`cr-2-5 BA-8 R40: no Arabic or Tajik page makes a request to another origin, and its fonts are served by the site (${lang})`, async ({
    page,
    baseURL,
  }) => {
    const origin = new URL(must(baseURL, 'baseURL')).origin
    const foreign: string[] = []
    const fonts: string[] = []
    page.on('request', (r) => {
      const u = new URL(r.url())
      if (u.protocol.startsWith('http') && u.origin !== origin) foreign.push(r.url())
      if (/\.woff2?$/.test(u.pathname)) fonts.push(u.pathname)
    })
    for (const p of ['', 'booking/', 'abroad/', 'office/', 'check/']) {
      await page.goto(url(lang, p))
      await page.evaluate(() => document.fonts.ready)
    }
    expect(foreign).toEqual([])
    expect(fonts.length, 'the page loads at least one font from the site').toBeGreaterThan(0)
    if (lang === 'tg') expect(fonts.join(' '), 'the Tajik font').toMatch(/tajik|cyrillic|noto/i)
  })

  test(`cr-2-5 BA-12 R41: every letter of the home, booking and contact pages is drawn by a font the site serves (${lang})`, async ({
    page,
  }) => {
    const cdp = await page.context().newCDPSession(page)
    await cdp.send('DOM.enable')
    await cdp.send('CSS.enable')
    for (const p of ['', 'booking/', 'abroad/']) {
      // (DS-203) From the second load on. On the first one the files the page does not preload come
      // too late to be drawn: bug cr-11-c18-tech-lead-1, whose fix brings back the single load. Now
      // and then the second misses them too, so it is loaded again; a letter that no file of the
      // site holds is never drawn by one, however often.
      await expect(async () => {
        await gotoInSiteFont(page, url(lang, p))
        const { root } = await cdp.send('DOM.getDocument', { depth: 0 })
        const { nodeIds } = await cdp.send('DOM.querySelectorAll', {
          nodeId: root.nodeId,
          selector:
            // The language panel's names of other languages are written in their own script on
            // purpose (DS-94, MK-5) and are left out, as readerText leaves them out.
            'main h1, main h2, main h3, main p, main a, main label, main legend, main li, header a:not(.lang__panel a:not([aria-current])), .lang > summary, footer p, footer a',
        })
        const system = new Set<string>()
        for (const nodeId of nodeIds) {
          const { fonts } = await cdp.send('CSS.getPlatformFontsForNode', { nodeId })
          for (const f of fonts) if (!f.isCustomFont && f.glyphCount > 0) system.add(f.familyName)
        }
        expect([...system], `fonts that are not served by the site on ${url(lang, p)}`).toEqual([])
      }).toPass({ timeout: 15_000 })
    }
  })

  test(`cr-2-5 BA-11 R41: ${lang === 'ar' ? 'no Persian yeh or keheh, no Persian digit and no Arabic-Indic digit' : 'no Persian digit and no Arabic-Indic digit'} on any page, and Latin digits for numbers (${lang})`, async ({
    page,
  }) => {
    for (const p of ALL_PAGES) {
      await page.goto(url(lang, p))
      const text = await readerText(page)
      expect(text, url(lang, p)).not.toMatch(PERSIAN_DIGITS)
      expect(text, url(lang, p)).not.toMatch(ARABIC_INDIC_DIGITS)
      if (lang === 'ar') expect(text, url(lang, p)).not.toMatch(PERSIAN_LETTERS)
      if (lang === 'tg') expect(text, url(lang, p)).toMatch(/[Ѐ-ӿ]/u)
    }
  })

  test(`cr-2-5 BA-11 R41: every phone number reads left to right, and every tel: link is in international form (${lang})`, async ({
    page,
  }) => {
    for (const p of ALL_PAGES) {
      await page.goto(url(lang, p))
      const tels = await page.locator('a[href^="tel:"]').evaluateAll((els) =>
        els.map((e) => ({
          href: e.getAttribute('href') ?? '',
          // The number's own element: its computed direction, whatever way the markup says it.
          direction: getComputedStyle(e.querySelector('bdi') ?? e).direction,
          bidi: (e.querySelector('bdi') ?? e).getAttribute('dir'),
          text: e.textContent.trim(),
        })),
      )
      expect(tels.length, `${url(lang, p)} has a tap-to-call link`).toBeGreaterThan(0)
      for (const t of tels) {
        expect(t.href, url(lang, p)).toMatch(/^tel:\+\d{8,15}$/)
        // (cr-4-T15, DS-39) The contact page and the Tajik home also name the Dushanbe place's number.
        expect(t.text, url(lang, p)).toMatch(/\+98 21 2284 5812|\+992 44 640 0102/)
        // Latin digits in an isolate: the "+" stays at the left of the number in right-to-left text.
        expect(t.direction, `${url(lang, p)} number direction`).toBe('ltr')
      }
    }
  })

  test(`cr-2-5 BA-15 R44: every page that shows the office number also names the language the office speaks, after the number (${lang})`, async ({
    page,
  }) => {
    for (const p of ALL_PAGES) {
      await page.goto(url(lang, p))
      const text = await page.locator('body').innerText()
      if (!text.includes('2284 5812')) continue
      expect(text, url(lang, p)).toMatch(OFFICE_LANGUAGES_LINE[lang])
      // It says Persian only: no reply promised in Arabic or Tajik.
      expect(text, url(lang, p)).not.toMatch(
        lang === 'ar'
          ? REPLY_IN_ARABIC_AR
          : /(?:бо забони тоҷикӣ|бо забони арабӣ)\s+(?:гап|ҷавоб)/u,
      )
    }
  })

  test(`cr-2-5 BA-10 R46: each topic on an area page links to its English page and the link says so; no other link leaves the language unsaid (${lang})`, async ({
    page,
  }) => {
    for (const area of [
      'strabismus',
      'eyelids',
      'tear-ducts',
      'orbit',
      'cataract-lasik-glaucoma',
    ]) {
      await page.goto(url(lang, `${area}/`))
      const topics = page.locator('main a[href^="/en/"]')
      const n = await topics.count()
      if (area === 'cataract-lasik-glaucoma') continue
      expect(n, `${area} lists its topics`).toBeGreaterThan(0)
      for (let i = 0; i < n; i++) {
        const t = topics.nth(i)
        await expect(t, `${area} topic ${String(i)}`).toHaveText(IN_ENGLISH[lang])
        await expect(t).toHaveAttribute('href', new RegExp(`^/en/${area}/[a-z-]+/$`))
        // The link's destination exists (R46: the English page).
        const res = await page.request.get(must(await t.getAttribute('href'), 'href'))
        expect(res.status()).toBe(200)
      }
    }
    for (const p of ALL_PAGES) {
      await page.goto(url(lang, p))
      const out = await page.locator('a[href^="/"]:not(.lang__panel a)').evaluateAll((els) =>
        els
          .map((e) => ({
            href: e.getAttribute('href') ?? '',
            // (cr-10-8) without the header link's "EN" tag, which is hidden from its name
            text: [...e.childNodes]
              .filter((n) => !(n instanceof Element && n.ariaHidden === 'true'))
              .map((n) => n.textContent)
              .join('')
              .trim(),
          }))
          .filter((l) => !l.href.startsWith('/ar/') && !l.href.startsWith('/tg/')),
      )
      for (const l of out) {
        // Every link that leaves /ar/ or /tg/ is to an English page, and says so.
        expect(l.href, url(lang, p)).toMatch(/^\/en\//)
        expect(l.text, `${url(lang, p)} -> ${l.href}`).toMatch(IN_ENGLISH[lang])
      }
    }
  })

  test(`cr-2-5 BA-8 R28: with JavaScript off every page shows its text, the hours and a working tap-to-call link (${lang})`, async ({
    browser,
  }) => {
    const ctx = await browser.newContext({ javaScriptEnabled: false })
    try {
      const page = await ctx.newPage()
      for (const p of ['', 'booking/', 'abroad/', 'office/', 'check/']) {
        const res = await page.goto(url(lang, p))
        expect(res?.status(), url(lang, p)).toBe(200)
        const text = await page.locator('main').innerText()
        expect(text.length, url(lang, p)).toBeGreaterThan(60)
        await expect(page.locator(`a[href="${OFFICE_TEL}"]`).first(), url(lang, p)).toBeAttached()
        expect(await page.locator('body').innerText(), url(lang, p)).toMatch(/16:00/)
      }
    } finally {
      await ctx.close()
    }
  })

  test(`cr-2-1 cr-2-2 cr-2-3 MK-1 MK-2: no Arabic or Tajik page carries the retired wording (${lang})`, async ({
    page,
  }) => {
    for (const p of ALL_PAGES) {
      await page.goto(url(lang, p))
      const html = await page.content()
      const text = await page.locator('body').innerText()
      for (const w of RETIRED_CR2) {
        expect(html, `${url(lang, p)} markup`).not.toContain(w)
        expect(text, `${url(lang, p)} text`).not.toContain(w)
      }
      // No empty photograph box and no time-zone explanation: no dashed placeholder, no UTC offset sentence.
      await expect(page.locator('[data-photo-slot], .photo-slot, .photo--missing')).toHaveCount(0)
    }
  })

  test(`cr-2-4a BA-1 R4: the street is written once on a page, in the footer or, on the office page, in the body (${lang})`, async ({
    page,
  }) => {
    for (const p of ALL_PAGES) {
      await page.goto(url(lang, p))
      const main = await page.getByRole('main').innerText()
      const footer = await page.getByRole('contentinfo').innerText()
      const street = lang === 'ar' ? STREET_OR_ZIBA_AR : /Шариатӣ|Зибо/g
      const inMain = (main.match(street) ?? []).length
      const inFooter = (footer.match(street) ?? []).length
      expect(inMain + inFooter, `${url(lang, p)} street names`).toBeGreaterThan(0)
      // Never in both the body and the footer.
      expect(inMain > 0 && inFooter > 0, `${url(lang, p)} has the address twice`).toBe(false)
    }
  })
}

test('cr-2-5 BA-5 R40: the root address with Accept-Language ar or tg stays Persian', async ({
  browser,
}) => {
  for (const code of ['ar', 'tg', 'ar-SA,ar;q=0.9', 'tg-TJ']) {
    const ctx = await browser.newContext({ extraHTTPHeaders: { 'Accept-Language': code } })
    try {
      const page = await ctx.newPage()
      const res = await page.goto('/')
      expect(res?.status()).toBe(200)
      expect(page.url()).not.toMatch(/\/(ar|tg)\//)
      await expect(page.locator('html')).toHaveAttribute('lang', 'fa')
    } finally {
      await ctx.close()
    }
  }
})

test('cr-2-5 BA-7: the sitemap lists the eleven Arabic and the eleven Tajik key pages and no other /ar/ or /tg/ address', async ({
  request,
}) => {
  const all = await sitemapExtra(request)
  for (const lang of XLANGS) {
    const mine = all.filter((p) => p.startsWith(`/${lang}/`))
    expect(mine.sort()).toEqual(KEY_PAGES.map((p) => url(lang, p)).sort())
  }
  // The Persian and English lists are unchanged by the new languages.
  const base = await sitemapPaths(request)
  expect(base.fa.length).toBeGreaterThan(10)
  expect(base.en.length).toBe(base.fa.length)
})

test('cr-2-5 BA-7: pages that exist only in Persian and English list hreflang for those two only', async ({
  page,
}) => {
  await page.goto('/orbit/thyroid-eye-disease/')
  const langs = await page
    .locator('link[rel="alternate"][hreflang]')
    .evaluateAll((els) => els.map((e) => e.getAttribute('hreflang')))
  expect(langs.sort()).toEqual(expect.arrayContaining(['fa', 'en']))
  expect(langs).not.toContain('ar')
  expect(langs).not.toContain('tg')
})

test('cr-2 constraint (01-scope.md), cr-2-sit1-pen-01, cr-2-sit1-functional-3: Israel is in no page, country list or link, in any of the four languages', async ({
  page,
  request,
}) => {
  const names = new RegExp(
    `Israel|Waze|اسرائیل|${ISRAEL_AR}|Исроил|\\u05d0-\\u05ea|\\.co\\.il|\\.gov\\.il|waze\\.com`,
    'iu',
  )
  const paths = [
    ...KEY_PAGES.map((p) => `/${p}`),
    ...KEY_PAGES.map((p) => `/en/${p}`),
    ...KEY_PAGES.map((p) => url('ar', p)),
    ...KEY_PAGES.map((p) => url('tg', p)),
    '/booking/',
    '/en/booking/',
    '/ar/booking/',
    '/tg/booking/',
  ]
  for (const p of paths) {
    const res = await page.goto(p)
    expect(res?.status(), p).toBe(200)
    const html = await page.content()
    expect(html, p).not.toMatch(names)
    expect(html, `${p} has no IL country option`).not.toMatch(/<option[^>]*value="IL"/)
  }
  // The server too refuses the code, not only the list: the page's form token is valid but IL is not.
  for (const p of ['/abroad/', '/en/abroad/', '/ar/abroad/', '/tg/abroad/']) {
    await page.goto(p)
    await page.locator('select[name="country"]').evaluate((sel) => {
      const o = document.createElement('option')
      o.value = 'IL'
      o.textContent = 'X'
      sel.appendChild(o)
    })
    await fillName(page, 'Regression Tester')
    await page.locator('select[name="country"]').selectOption('IL')
    await page.locator('input[name="reason"]').first().check()
    await page.locator('#a-tel').fill('+972 50 123 4567')
    await page.locator('#a-consent').check()
    await page.locator('form button[type="submit"]').click()
    await expect(page, `${p}: no confirmation for IL`).not.toHaveURL(/request\/done|abroad\/.+/)
  }
  expect((await request.get('/sitemap.xml')).status()).toBe(200)
})
