// cr-3 regression (cr-3-T3): the strabismus area's new name and description (MK-18, MK-19), the lazy-eye topic
// page (MK-20, BA-19, BA-20, BA-21) and the header menu at every width (DS-28). The names, titles, descriptions and
// headings are read from content/ (cr3-support.ts); only the retired wording is spelled out here.
// BA-20's "age line set" half needs a second configuration (web unit tests); see the requirement table in the report.
import { expect, test, type Page } from '@playwright/test'
import { OLD_AREA_NAME_AR, OLD_DESCRIPTIONS_AR } from './ar.js'
import { must } from './cr2-support.js'
import { IN_ENGLISH } from './cr2-ar-tg-support.js'
import {
  CLANGS,
  allSitemapPaths,
  areaNames,
  firstParagraph,
  headings,
  lazyEye,
  lineCount,
  lp,
  squintArea,
  type CLang,
} from './cr3-support.js'

const OLD_NAME: Record<CLang, string> = {
  fa: 'انحراف چشم',
  en: 'Squint',
  ar: OLD_AREA_NAME_AR,
  tg: 'Ғилайии чашм',
}
const OLD_DESCRIPTIONS: Record<CLang, string[]> = {
  fa: ['انحراف چشم (لوچی) در کودکان و بزرگسالان'],
  en: ['Squint (strabismus) in children and adults'],
  ar: OLD_DESCRIPTIONS_AR,
  tg: ['Ғилайии чашм (страбизм) дар кӯдакон ва калонсолон'],
}
const SERVED = ['booking/', 'check/', 'privacy/', 'office/', 'abroad/']
const startsWith = (t: string) => new RegExp(`^${t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`)
const area = (lang: CLang) => `${lp(lang)}/strabismus/`
const lazy = (lang: 'fa' | 'en') => `${lp(lang)}/strabismus/lazy-eye/`

async function menuPanel(page: Page) {
  await page.locator('header details.menu > summary').click()
  return page.locator('header details.menu nav')
}

for (const lang of CLANGS) {
  const a = squintArea(lang).front
  const name = must(a.name, 'name')

  test(`MK-18 ${lang}: the menu lists the area by its name, first of the five, at the same address; the name is whole at 320 px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 640 })
    await page.goto(`${lp(lang)}/office/`)
    // cr-4 (DS-34): the menu is grouped; the five areas are the group heads, each holding its
    // drawing and its name.
    const links = (await menuPanel(page)).locator('a.mgroup__h')
    const first = links.first()
    await expect(first).toHaveText(name)
    await expect(first).toHaveAttribute('href', area(lang))
    const names = areaNames(lang)
    for (const [i, n] of names.entries()) await expect(links.nth(i)).toHaveText(n)
    const box = must(await first.boundingBox(), 'the first menu link')
    expect(box.x).toBeGreaterThanOrEqual(0)
    expect(box.x + box.width).toBeLessThanOrEqual(320)
    // cr-4 (DS-34): beside its drawing the Tajik name takes two lines, as in the design's mockups
    // (design/shots/cr-4/menu.home.tg.360.png, .1280.png); whole either way.
    if (lang === 'tg')
      expect(await lineCount(first), 'the name on two lines at most').toBeLessThanOrEqual(2)
    else expect(await lineCount(first), 'the name on one line').toBe(1)
    expect(await first.evaluate((e) => e.scrollWidth <= e.clientWidth + 1)).toBe(true)
  })

  test(`MK-18 ${lang}: the home page's list, the area page's heading, its breadcrumb, the footer and its structured data carry the name`, async ({
    page,
  }) => {
    await page.goto(`${lp(lang)}/`)
    const row = page.locator(`main a[href="${area(lang)}"]`).first()
    await expect(row).toContainText(name)
    await expect(row).toContainText(must(a.line, 'line'))
    await page.goto(area(lang))
    await expect(page.locator('main h1')).toContainText(must(a.heading, 'heading'))
    const crumbs = page.locator('.crumbs')
    await expect(crumbs).toContainText(name)
    const ld = (await page.locator('script[type="application/ld+json"]').allTextContents()).join('')
    expect(ld).toContain(`"name":"${name}"`)
    await expect(page.locator(`footer a[href="${area(lang)}"]`).first()).toHaveText(name)
  })

  test(`MK-18 DS-29 ${lang}: the reason choice on the booking form shows the name whole at 320 px, without sideways scrolling`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 640 })
    await page.goto(`${lp(lang)}/booking/`)
    const choice = page.locator('#b-reason label.choice', {
      has: page.locator('input[value="strabismus"]'),
    })
    await expect(choice).toHaveText(name)
    expect(await lineCount(choice), 'lines the name takes').toBeLessThanOrEqual(
      lang === 'tg' ? 2 : 1,
    )
    expect(await choice.evaluate((e) => e.scrollWidth <= e.clientWidth + 1)).toBe(true)
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= document.documentElement.clientWidth,
      ),
    ).toBe(true)
  })

  test(`MK-18 MK-19 ${lang}: the retired area name and the retired description appear on no page of the sitemap or the served pages`, async ({
    page,
  }) => {
    const paths = new Set(await allSitemapPaths(page.request))
    for (const p of SERVED) paths.add(`${lp(lang)}/${p}`)
    const mine = [...paths].filter((p) =>
      lang === 'fa' ? !/^\/(en|ar|tg)\//.test(p) : p.startsWith(`/${lang}/`),
    )
    expect(mine.length, 'pages found').toBeGreaterThan(10)
    const old = OLD_NAME[lang]
    for (const p of mine) {
      const res = await page.request.get(p)
      expect(res.status(), p).toBe(200)
      const html = await res.text()
      for (const d of OLD_DESCRIPTIONS[lang])
        expect(html, `${p} retired description`).not.toContain(d)
      // The old name alone, as the whole text of an element or as a structured-data name.
      expect(html, `${p} old name as an element's text`).not.toContain(`>${old}<`)
      expect(html, `${p} old name in structured data`).not.toContain(`"name":"${old}"`)
    }
  })

  test(`MK-19 ${lang}: the area page's title, description, home line and first paragraph are the file's`, async ({
    page,
  }) => {
    await page.goto(area(lang))
    await expect(page).toHaveTitle(
      new RegExp(`^${must(a.title, 'title').replace(/[()]/g, '\\$&')}`),
    )
    // The description of the file, then the office line the pages add (cr-2-seo-p1-1).
    await expect(page.locator('meta[name="description"]')).toHaveAttribute(
      'content',
      startsWith(must(a.description, 'description')),
    )
    const first = firstParagraph(squintArea(lang))
    await expect(page.locator('main')).toContainText(first.slice(0, 80))
    // The paragraph defines lazy eye: it carries the last two words of the area's name.
    const lazyWords = name.split(' ').slice(-2).join(' ')
    expect(first).toContain(lazyWords)
    await page.goto(`${lp(lang)}/`)
    await expect(page.locator(`main a[href="${area(lang)}"]`).first()).toContainText(
      must(a.line, 'line'),
    )
  })
}

for (const lang of ['fa', 'en'] as const) {
  const c = lazyEye(lang)
  const f = c.front
  const path = lazy(lang)

  test(`MK-20 BA-19 ${lang}: the lazy-eye page answers 200 with its language, direction, title, heading, second line, description, contents and date`, async ({
    page,
  }) => {
    const res = await page.goto(path)
    expect(res?.status()).toBe(200)
    await expect(page.locator('html')).toHaveAttribute('lang', lang)
    await expect(page.locator('html')).toHaveAttribute('dir', lang === 'fa' ? 'rtl' : 'ltr')
    await expect(page).toHaveTitle(
      new RegExp(`^${must(f.title, 'title').replace(/[()]/g, '\\$&')}`),
    )
    await expect(page.locator('meta[name="description"]')).toHaveAttribute(
      'content',
      startsWith(must(f.description, 'description')),
    )
    await expect(page.locator('main h1')).toContainText(must(f.heading, 'heading'))
    await expect(page.locator('main h1')).toContainText(must(f.second_line, 'second line'))
    // The general-information sentence first in the file, and its date.
    const notice = page.locator('.notice')
    await expect(notice).toContainText(firstParagraph(c))
    const day = new Date(`${must(f.date, 'date')}T12:00:00Z`)
    const when = day.toLocaleDateString(lang === 'fa' ? 'fa-IR-u-ca-persian' : 'en-GB', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
      timeZone: 'UTC',
    })
    await expect(notice).toContainText(when)
    // The contents carry one link per `##` part of the file, in its order; the age and squint parts by their own words.
    const parts = headings(c)
    expect(parts.length).toBeGreaterThanOrEqual(9)
    const toc = page.locator('nav .toc a')
    await expect(toc).toHaveCount(parts.length)
    expect(await toc.evaluateAll((els) => els.map((e) => e.getAttribute('href')))).toEqual(
      parts.map((p) => `#${p.id}`),
    )
    for (const id of ['age', 'squint']) {
      const part = must(
        parts.find((p) => p.id === id),
        `part ${id}`,
      )
      await expect(page.locator(`nav .toc a[href="#${id}"]`)).toHaveText(part.text)
    }
    for (const p of parts) await expect(page.locator(`main h2#${p.id}`), p.id).toHaveText(p.text)
    // No author or reviewer line.
    await expect(page.locator('main')).not.toContainText(
      lang === 'fa' ? /نویسنده|بازبینی‌شده توسط/ : /Written by|Reviewed by/,
    )
  })

  test(`MK-20 BA-19 ${lang}: the page is in the sitemap, names the other language by hreflang (fa and en only) and the switch offers two languages`, async ({
    page,
  }) => {
    const paths = await allSitemapPaths(page.request)
    expect(paths).toContain(lazy('fa'))
    expect(paths).toContain(lazy('en'))
    await page.goto(path)
    const alt = await page
      .locator('link[rel="alternate"][hreflang]')
      .evaluateAll((els) =>
        els.map(
          (e) =>
            `${e.getAttribute('hreflang') ?? ''} ${new URL(e.getAttribute('href') ?? '').pathname}`,
        ),
      )
    expect(alt.sort()).toEqual(
      [`en ${lazy('en')}`, `fa ${lazy('fa')}`, `x-default ${lazy('en')}`].sort(),
    )
    // The language control (cr-10-1, DS-94) offers the two languages of a two-language page, no
    // Arabic or Tajik.
    const header = page.locator('.lang__panel')
    await expect(header.locator('a[hreflang="ar"], a[hreflang="tg"]')).toHaveCount(0)
    const other = lang === 'fa' ? 'en' : 'fa'
    await expect(header.locator(`a[hreflang="${other}"]`)).toHaveAttribute('href', lazy(other))
  })

  test(`MK-20 BA-19 ${lang}: the area page lists the topic with its "for whom" line, and the child squint page relates to it`, async ({
    page,
  }) => {
    await page.goto(area(lang))
    const item = page.locator(`main a[href="${path}"]`)
    await expect(item).toHaveCount(1)
    await expect(item).toContainText(must(f.heading, 'heading'))
    await expect(item).toContainText(must(f.for_whom, 'for whom'))
    await page.goto(`${lp(lang)}/strabismus/children/`)
    await expect(page.locator(`main a[href="${path}"]`).first()).toBeVisible()
  })

  test(`BA-19 ${lang}: opened cold at 360 by 640 px it shows the title, his name (and in Persian his role), the call control with the number as digits and a book control`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 360, height: 640 })
    await page.goto(path)
    const inside = async (loc: ReturnType<Page['locator']>, what: string) => {
      await expect(loc, what).toBeVisible()
      const box = must(await loc.boundingBox(), what)
      expect(box.y, what).toBeGreaterThanOrEqual(0)
      expect(box.y + box.height, `${what} inside the first screen`).toBeLessThanOrEqual(640)
      expect(box.x + box.width, what).toBeLessThanOrEqual(360)
    }
    await inside(page.locator('main h1'), 'the title')
    await inside(page.locator('.top .brand b'), 'his name')
    // DS-151: beside the mark the English role gives way under 480 px.
    if (lang === 'fa') await inside(page.locator('.top .brand span span'), 'his role')
    const call = page.locator('.bar a[href^="tel:"]')
    await inside(call, 'the call control')
    expect(await call.innerText()).toMatch(/[0-9۰-۹]{2,}/)
    await inside(page.locator(`.bar a[href^="${lp(lang)}/booking/"]`), 'the book control')
  })

  test(`BA-19 ${lang} (retest of cr-3-sit1-functional-1): the first screen's book control leads to the booking page with #strabismus`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 360, height: 640 })
    await page.goto(path)
    await expect(page.locator('.bar a.btn:not(.btn--line)')).toHaveAttribute(
      'href',
      `${lp(lang)}/booking/#strabismus`,
    )
    await page.locator('.bar a.btn:not(.btn--line)').click()
    await expect(page).toHaveURL(new RegExp(`${lp(lang)}/booking/#strabismus$`))
    await page.locator('label.slot:visible').first().click()
    await page.locator('[data-continue]').click()
    await expect(
      page.locator('input[name="reason"][value="strabismus"]:visible').first(),
    ).toBeChecked()
  })

  test(`BA-19 ${lang}: the home page's book control stays the plain booking address`, async ({
    page,
  }) => {
    await page.goto(lp(lang) || '/')
    const hrefs = await page
      .locator('.bar a.btn:not(.btn--line)')
      .evaluateAll((as) => as.map((a) => a.getAttribute('href')))
    expect(hrefs.length).toBeGreaterThan(0)
    for (const h of hrefs) expect(h).toBe(`${lp(lang)}/booking/`)
  })

  test(`BA-20 ${lang}: no age line while the minimum age is unset; no price, no figure, no promised result; Persian text uses Persian letters`, async ({
    page,
  }) => {
    await page.goto(path)
    const text = await page.locator('main').innerText()
    // The default configuration leaves the minimum age unset (R13): the page carries no age line.
    await expect(page.locator('main .agebox, main [data-age-line]')).toHaveCount(0)
    expect(text).not.toMatch(/تومان|ریال|هزینه|قیمت|\$|€|price|cost|fee\b/i)
    expect(text).not.toMatch(/[0-9۰-۹]+\s*(%|٪|درصد|percent|per cent)/i)
    expect(text).not.toMatch(/100%|cured for good|تضمین می/i)
    if (lang === 'fa') {
      expect(text).not.toMatch(/[\u064A\u0643]/u)
      expect(text).not.toMatch(/[٠-٩]/u)
    }
    // MK-20: no age named in years.
    expect(text).not.toMatch(/[0-9۰-۹]+[\s-]*(years?|سال)/i)
  })
}

for (const lang of ['ar', 'tg'] as const) {
  test(`BA-21 MK-20 ${lang}: the area page lists the lazy-eye topic in the page's language with one link to the English page, which says it is in English`, async ({
    page,
  }) => {
    await page.goto(area(lang))
    const links = page.locator('main a[href="/en/strabismus/lazy-eye/"]')
    await expect(links).toHaveCount(1)
    await expect(links).toHaveAttribute('hreflang', 'en')
    const label = await links.innerText()
    expect(label).toMatch(IN_ENGLISH[lang])
    // The topic's name is in the page's language, not the English heading.
    expect(label).not.toContain(must(lazyEye('en').front.heading, 'English heading'))
  })

  test(`BA-21 ${lang}: the topic's address under /${lang}/ answers 404, and no sitemap entry or hreflang names it`, async ({
    page,
  }) => {
    const res = await page.request.get(`/${lang}/strabismus/lazy-eye/`)
    expect(res.status()).toBe(404)
    const paths = await allSitemapPaths(page.request)
    expect(paths.filter((p) => p.includes('lazy-eye'))).toEqual([lazy('fa'), lazy('en')])
    const sitemap = await (await page.request.get('/sitemap.xml')).text()
    expect(sitemap).not.toContain(`/${lang}/strabismus/lazy-eye/`)
    for (const p of [area(lang), '/strabismus/lazy-eye/', '/en/strabismus/lazy-eye/']) {
      await page.goto(p)
      const hrefs = await page
        .locator('link[rel="alternate"][hreflang]')
        .evaluateAll((els) => els.map((e) => e.getAttribute('href') ?? ''))
      expect(
        hrefs.filter((h) => h.includes(`/${lang}/strabismus/lazy-eye/`)),
        p,
      ).toEqual([])
    }
  })
}

// DS-28: the header has no row of links; the menu button is shown at every width, in all four languages.
const WIDTHS = [320, 360, 768, 1024, 1120, 1280, 1400, 1472, 1920]
for (const lang of CLANGS) {
  test(`DS-28 ${lang}: no row of page links in the header and a menu button that opens the five areas, from 320 to 1920 px`, async ({
    page,
  }) => {
    const heights: Record<number, number> = {}
    const squint = must(squintArea(lang).front.name, 'name')
    for (const width of WIDTHS) {
      await page.setViewportSize({ width, height: 900 })
      await page.goto(`${lp(lang)}/office/`)
      const header = page.locator('header')
      const summary = page.locator('header details.menu > summary')
      await expect(summary, `${String(width)} px menu button`).toBeVisible()
      const sbox = must(await summary.boundingBox(), 'menu button')
      expect(sbox.x, `${String(width)} px`).toBeGreaterThanOrEqual(0)
      expect(sbox.x + sbox.width, `${String(width)} px`).toBeLessThanOrEqual(width)
      // The menu closed: no visible link in the header leads to an area or to a page of the menu.
      const menuHrefs = await header
        .locator('details.menu nav a')
        .evaluateAll((els) => els.map((e) => e.getAttribute('href')))
      // cr-4 (DS-34): the menu's clinic links include "book a visit", which the header's own book
      // button (DS-28) also leads to; that button is not a row of page links.
      const shown = await header
        .getByRole('link')
        .and(page.locator(':not(.top__book)'))
        .evaluateAll((els) =>
          els
            .filter((e) => e.getClientRects().length > 0 && e.checkVisibility())
            .map((e) => e.getAttribute('href')),
        )
      for (const h of shown)
        expect(menuHrefs, `${String(width)} px: ${String(h)} is shown in the header`).not.toContain(
          h,
        )
      // From 768 px the call link and the book button share the menu button's row.
      if (width >= 768) {
        const call = must(await header.locator('a[href^="tel:"]').boundingBox(), 'call link')
        const book = must(await header.locator('a.btn').boundingBox(), 'book button')
        for (const b of [call, book]) {
          expect(
            Math.abs(b.y + b.height / 2 - (sbox.y + sbox.height / 2)),
            `${String(width)} px same row`,
          ).toBeLessThan(8)
        }
      }
      heights[width] = must((await header.boundingBox())?.height, 'header height')
      // Opened: the areas, the squint area first, by its name, on one line.
      await summary.click()
      // (cr-11-T86, DS-132) Below 1024 px the areas are one closed row under the site's pages.
      if (width < 1024) await page.locator('header details.mareas > summary').click()
      const links = page.locator('header details.menu nav a.mgroup__h:visible')
      await expect(links.first()).toBeVisible()
      for (const [i, n] of areaNames(lang).entries())
        await expect(links.nth(i), `${String(width)} px`).toHaveText(n)
      await expect(links.first()).toHaveText(squint)
      // (cr-11-T86) Three columns from 1024 px: up to 1199 px the name may take two lines.
      if (lang === 'tg' || (width >= 1024 && width < 1200))
        expect(
          await lineCount(links.first()),
          `${String(width)} px: the name on two lines at most`,
        ).toBeLessThanOrEqual(2)
      else
        expect(await lineCount(links.first()), `${String(width)} px: the name on one line`).toBe(1)
      const lb = must(await links.first().boundingBox(), 'first link')
      expect(lb.x, `${String(width)} px`).toBeGreaterThanOrEqual(0)
      expect(lb.x + lb.width, `${String(width)} px`).toBeLessThanOrEqual(width)
    }
    if (lang === 'fa' || lang === 'ar') {
      // One row of 60 px at every width, and no taller at 1920 than at 1280 px.
      for (const width of WIDTHS)
        expect(heights[width], `${String(width)} px header height`).toBeLessThanOrEqual(61)
      expect(must(heights[1920], 'h1920')).toBeLessThanOrEqual(must(heights[1280], 'h1280'))
    }
  })
}

for (const lang of ['fa', 'ar'] as const) {
  test(`DS-28 ${lang}: on the home page the header is one row with the menu button at 1400 and 1472 px, and the call link and book button join it from 1120 px`, async ({
    page,
  }) => {
    for (const width of [1120, 1400, 1472]) {
      await page.setViewportSize({ width, height: 900 })
      await page.goto(`${lp(lang)}/`)
      const summary = page.locator('header details.menu > summary')
      await expect(summary, `${String(width)} px`).toBeVisible()
      expect(
        must((await page.locator('header').boundingBox())?.height, 'height'),
      ).toBeLessThanOrEqual(61)
      await expect(page.locator('header a[href^="tel:"]'), `${String(width)} px call`).toBeVisible()
    }
  })
}
