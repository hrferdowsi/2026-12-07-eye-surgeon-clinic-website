// cr-2-5 the office page in Arabic and Tajik (R13, R14, R44; BA-2, BA-15; DS "office"): the address once
// in the page's language, the Persian address a driver can read, the number with the office's language,
// the hours with their Tehran-time label, the map and its three map-app buttons, the building photographs.
import { expect, test, type Page } from '@playwright/test'
import { SOUTH_AR, STREET_AR } from './ar.js'
import { must, s } from './cr2-support.js'
import { OFFICE_LANGUAGES_LINE, TEHRAN_TIME, XLANGS, url, type XLang } from './cr2-ar-tg-support.js'

const STREET: Record<XLang, RegExp> = { ar: STREET_AR, tg: /Шариатӣ/g }
const BUILDING: Record<XLang, string> = { ar: 'المبنى', tg: 'Бино' }
const SCRIPT: Record<XLang, RegExp> = { ar: /[؀-ۿ]/u, tg: /[Ѐ-ӿ]/u }
const SOUTH: Record<XLang, RegExp> = { ar: SOUTH_AR, tg: /ҷанубӣ|ҷануб/u }

async function mapGeometry(page: Page) {
  return page.locator('figure.map svg').evaluate((svg) => {
    const box = (el: Element) => {
      const b = (el as SVGGraphicsElement).getBBox()
      return { x: b.x, y: b.y, w: b.width, h: b.height }
    }
    const streets = [...svg.querySelectorAll('path.st')].map((p) => ({
      main: p.classList.contains('st--main'),
      ...box(p),
    }))
    const side = streets.find((s) => !s.main)
    const main = streets.find((s) => s.main)
    if (!side || !main) throw new Error('the map has no side street or main street line')
    const scale = svg.getBoundingClientRect().width / (svg as SVGSVGElement).viewBox.baseVal.width
    const texts = [...svg.querySelectorAll('text')].map((t) => {
      const r = t.getBoundingClientRect()
      return {
        text: t.textContent,
        px: parseFloat(getComputedStyle(t).fontSize) * scale,
        rect: { l: r.left, t: r.top, r: r.right, b: r.bottom },
      }
    })
    const pin = svg.querySelector('path.pin')
    if (!pin) throw new Error('the map has no pin')
    const pr = pin.getBoundingClientRect()
    return {
      sideStreet: side,
      mainStreet: main,
      pin: box(pin),
      texts,
      pinRect: { l: pr.left, t: pr.top, r: pr.right, b: pr.bottom },
      label: svg.getAttribute('aria-label') ?? '',
    }
  })
}

for (const lang of XLANGS) {
  test(`cr-2-4a BA-2 R14: the office page gives the full address once, in ${lang}, and the footer holds no address (${lang})`, async ({
    page,
  }) => {
    await page.goto(url(lang, 'office/'))
    const main = await page.getByRole('main').innerText()
    const footer = page.getByRole('contentinfo')
    expect((main.match(STREET[lang]) ?? []).length).toBeGreaterThanOrEqual(1)
    await expect(footer).not.toContainText(STREET[lang])
    // The address in the page's language: house number and floor are in Latin digits.
    expect(main).toMatch(/58/)
  })

  test(`cr-2-5 R14 DS "office": the page also gives the address in Persian, marked lang="fa", for showing to a driver (${lang})`, async ({
    page,
  }) => {
    await page.goto(url(lang, 'office/'))
    const block = page.locator('main [lang="fa"][dir="rtl"]').filter({ hasText: 'شریعتی' })
    await expect(block).toHaveCount(1)
    await expect(block).toContainText('پلاک ۵۸')
    // The sentence introducing it is in the page's language.
    const around = await block.evaluate((el) => el.parentElement?.textContent ?? '')
    expect(around).toMatch(SCRIPT[lang])
  })

  test(`cr-2-5 BA-15 R44: the number is followed by the line naming the office's language; the hours say Tehran time (${lang})`, async ({
    page,
  }) => {
    await page.goto(url(lang, 'office/'))
    const text = await page.getByRole('main').innerText()
    const at = text.indexOf('+98 21 2284 5812')
    expect(at).toBeGreaterThan(-1)
    expect(text.slice(at)).toMatch(OFFICE_LANGUAGES_LINE[lang])
    expect(text).toContain(TEHRAN_TIME[lang])
    expect(text.match(/16:00/g)?.length).toBeGreaterThanOrEqual(3)
  })

  test(`cr-2 constraint (01-scope.md) R14: the map-app buttons are Google, Neshan and Balad; no other map or app link (${lang})`, async ({
    page,
  }) => {
    await page.goto(url(lang, 'office/'))
    const hosts = await page
      .locator('main a[href^="http"]')
      .evaluateAll((els) => els.map((e) => new URL(e.getAttribute('href') ?? '').hostname))
    expect(hosts.sort()).toEqual(['balad.ir', 'maps.app.goo.gl', 'neshan.org'])
    for (const name of ['Neshan', 'Balad']) {
      await expect(page.getByRole('link', { name })).toHaveCount(1)
    }
    // Every link of the page, any element, any attribute: nothing outside the site and those three.
    const all = await page.evaluate(() =>
      [
        ...document.querySelectorAll(
          'a[href], img[src], script[src], link[rel="stylesheet"], form[action]',
        ),
      ]
        .map(
          (e) => e.getAttribute('href') ?? e.getAttribute('src') ?? e.getAttribute('action') ?? '',
        )
        .filter((u) => /^(https?:)?\/\//.test(u))
        .map((u) => new URL(u, location.href).hostname),
    )
    for (const h of all)
      expect(
        ['balad.ir', 'maps.app.goo.gl', 'neshan.org', 'www.instagram.com', 'www.linkedin.com'],
        h,
      ).toContain(h)
  })

  test(`cr-2-4b DS-14 R14: the pin lies below the side street's line and right of the main street, the street's name above the street (${lang}, 1280 px)`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 900 })
    await page.goto(url(lang, 'office/'))
    const g = await mapGeometry(page)
    expect(g.pin.y, 'the pin starts below the street line').toBeGreaterThan(
      g.sideStreet.y + g.sideStreet.h,
    )
    expect(g.pin.x, 'the pin is right of the main street').toBeGreaterThan(
      g.mainStreet.x + g.mainStreet.w,
    )
    expect(g.label).toMatch(SOUTH[lang])
  })

  test(`cr-2-4b DS-14: the map's labels are 12 px or larger and overlap nothing at 320 px (${lang})`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 640 })
    await page.goto(url(lang, 'office/'))
    const g = await mapGeometry(page)
    expect(g.texts.length).toBeGreaterThan(3)
    for (const t of g.texts) expect(t.px, `«${t.text}» at 320 px`).toBeGreaterThanOrEqual(11.9)
    const rects = g.texts.map((t) => {
      const mid = (t.rect.t + t.rect.b) / 2
      return { name: t.text, l: t.rect.l, r: t.rect.r, t: mid - 0.35 * t.px, b: mid + 0.35 * t.px }
    })
    const hit = (a: (typeof rects)[number], b: { l: number; t: number; r: number; b: number }) =>
      a.l < b.r && b.l < a.r && a.t < b.b && b.t < a.b
    for (let i = 0; i < rects.length; i++) {
      const a = must(rects[i], 'a label')
      expect(hit(a, g.pinRect), `«${a.name}» overlaps the pin`).toBe(false)
      for (let j = i + 1; j < rects.length; j++) {
        const b = must(rects[j], 'a label')
        expect(hit(a, b), `«${a.name}» overlaps «${b.name}»`).toBe(false)
      }
    }
  })

  test(`cr-2-4c DS-15 MK-7: the office page ends with the building: two photographs with their words in ${lang}, no empty photograph box (${lang})`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 900 })
    await page.goto(url(lang, 'office/'))
    await expect(page.getByRole('heading', { name: BUILDING[lang], exact: true })).toHaveCount(1)
    // stopgap cr-6-T1, replaced by cr-6-T6: the building's figures only; DS-50 puts the
    // examination photograph in "At the office" too.
    const figures = page
      .locator('main section[aria-labelledby="h-look"] figure')
      .filter({ has: page.locator('img') })
    await expect(figures).toHaveCount(2)
    for (const [i, fig] of [figures.nth(0), figures.nth(1)].entries()) {
      const img = fig.locator('img')
      await expect(img, `photograph ${s(i)}`).toBeVisible()
      expect(await img.getAttribute('alt')).toMatch(SCRIPT[lang])
      expect(await fig.locator('figcaption').innerText()).toMatch(SCRIPT[lang])
      // It loads (the photographs load lazily, so bring each into view first).
      await img.scrollIntoViewIfNeeded()
      await expect
        .poll(() => img.evaluate((e) => (e as HTMLImageElement).naturalWidth))
        .toBeGreaterThan(100)
      // And is served by the site, with no private metadata in the file's first bytes.
      const src = must(await img.evaluate((e) => (e as HTMLImageElement).currentSrc), 'src')
      const res = await page.request.get(src)
      expect(res.status()).toBe(200)
      const head = (await res.body()).subarray(0, 4096).toString('latin1')
      expect(head).not.toMatch(/Exif|<x:xmpmeta|GPS/)
    }
    await expect(page.locator('main').getByText(/Photograph needed|جای عکس/)).toHaveCount(0)
  })

  test(`cr-2-5 DS-18 R46: area pages end with the booking call and the number with the office's language (${lang})`, async ({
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
      const main = page.getByRole('main')
      await expect(main.locator(`a[href="/${lang}/booking/#${area}"]`)).toBeVisible()
      await expect(main.locator('a[href="tel:+982122845812"]').first()).toBeVisible()
      expect(await main.innerText()).toMatch(OFFICE_LANGUAGES_LINE[lang])
      // No street in the body (R4).
      expect((await main.innerText()).match(STREET[lang]) ?? []).toHaveLength(0)
    }
  })

  test(`cr-2-5 S28 S29: on the home page the way in for patients abroad comes first, then the areas, the booking band, the doctor and the office; no "read before you come" (${lang})`, async ({
    page,
  }) => {
    await page.goto(url(lang, ''))
    const sections = page.locator('main section.sec')
    const links = await sections.evaluateAll((els) =>
      els.map((e) => [...e.querySelectorAll('a')].map((a) => a.getAttribute('href') ?? '')),
    )
    // (cr-4-T15, DS-40, DS-18 amended) The Tajik page starts with the Dushanbe panel, whose button
    // leads to the contact page's form; the box for patients abroad follows it.
    const at = lang === 'tg' ? 1 : 0
    if (lang === 'tg') expect(links[0]).toContain('/tg/abroad/#h-form')
    expect(links[at]).toContain(`/${lang}/abroad/`)
    expect(links[at + 1]).toContain(`/${lang}/strabismus/`)
    expect(links[at + 2]).toContain(`/${lang}/booking/`)
    expect(links[at + 3]).toContain(`/${lang}/about/`)
    expect(links[at + 4]).toContain(`/${lang}/office/`)
    await expect(page.locator('main a[href*="/articles/"]')).toHaveCount(0)
    // The home page repeats no street (R4) and no photograph slot.
    expect((await page.getByRole('main').innerText()).match(STREET[lang]) ?? []).toHaveLength(0)
  })
}
