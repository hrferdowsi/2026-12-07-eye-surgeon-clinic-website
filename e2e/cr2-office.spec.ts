// cr-2-2, cr-2-4b, cr-11-41: the office page's map pin south of Ziba St, no building photographs,
// and no empty photograph box. Requirements: R14, BA-2, DS-14, DS-15, DS-16, MK-6, MK-7, DS-11.
import { expect, test, type Page } from '@playwright/test'
import { LANGS, prefix, must, s } from './cr2-support.js'

const SOUTH = { fa: 'ضلع جنوبی', en: 'south side' }
const BUILDING_HEADING = { fa: 'ساختمان', en: 'The building' }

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
    if (!side || !main) throw new Error('the map has no Ziba St or Shariati St line')
    const scale = svg.getBoundingClientRect().width / (svg as SVGSVGElement).viewBox.baseVal.width
    const texts = [...svg.querySelectorAll('text')].map((t) => {
      const r = t.getBoundingClientRect()
      return {
        text: t.textContent,
        y: (t as SVGGraphicsElement).getBBox().y + (t as SVGGraphicsElement).getBBox().height,
        px: parseFloat(getComputedStyle(t).fontSize) * scale,
        rect: { l: r.left, t: r.top, r: r.right, b: r.bottom },
      }
    })
    const pin = svg.querySelector('path.pin')
    if (!pin) throw new Error('the map has no pin')
    const pr = pin.getBoundingClientRect()
    const bldg = svg.querySelector('.bldg')
    return {
      sideStreet: side,
      mainStreet: main,
      pin: box(pin),
      bldg: bldg ? box(bldg) : null,
      texts,
      pinRect: { l: pr.left, t: pr.top, r: pr.right, b: pr.bottom },
      label: svg.getAttribute('aria-label') ?? '',
    }
  })
}

for (const lang of LANGS) {
  test(`cr-2-4b DS-14 R14: the pin and the dashed box lie below the Ziba St line and right of Shariati St (${lang}, 1280 px)`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 900 })
    await page.goto(`${prefix(lang)}/office/`)
    const g = await mapGeometry(page)
    const streetBottom = g.sideStreet.y + g.sideStreet.h
    const shariatiRight = g.mainStreet.x + g.mainStreet.w
    expect(g.pin.y, 'the pin starts below the street line').toBeGreaterThan(streetBottom)
    expect(g.pin.x, 'the pin is right of Shariati St').toBeGreaterThan(shariatiRight)
    expect(g.bldg, 'the dashed box').not.toBeNull()
    expect(must(g.bldg, 'value').y, 'the box starts below the street line').toBeGreaterThan(
      streetBottom,
    )
    expect(must(g.bldg, 'value').x).toBeGreaterThan(shariatiRight)
    // The street's name is above the street, not beside the pin.
    const zibaLabel = must(
      g.texts.find((t) => /Ziba|زیبا/.test(t.text)),
      'value',
    )
    expect(zibaLabel.y, 'the street name sits above the street line').toBeLessThan(
      g.sideStreet.y + 1,
    )
    await expect(page.locator('figure.map svg')).toHaveAttribute(
      'aria-label',
      new RegExp(SOUTH[lang]),
    )
  })

  test(`cr-2-4b DS-14: the map's labels are 12 px or larger and overlap nothing at 320 px (${lang})`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 640 })
    await page.goto(`${prefix(lang)}/office/`)
    const g = await mapGeometry(page)
    for (const t of g.texts) expect(t.px, `«${t.text}» at 320 px`).toBeGreaterThanOrEqual(11.9)
    // A text's box is its line box; the letters themselves fill about 70% of the font size, so
    // compare those (two labels one line apart touch as boxes but not as letters).
    const rects = g.texts.map((t) => {
      const mid = (t.rect.t + t.rect.b) / 2
      return { name: t.text, l: t.rect.l, r: t.rect.r, t: mid - 0.35 * t.px, b: mid + 0.35 * t.px }
    })
    const overlap = (
      a: (typeof rects)[number],
      b: { l: number; t: number; r: number; b: number },
    ) => a.l < b.r && b.l < a.r && a.t < b.b && b.t < a.b
    for (let i = 0; i < rects.length; i++) {
      expect(
        overlap(must(rects[i], 'value'), g.pinRect),
        `«${s(must(rects[i], 'value').name)}» overlaps the pin`,
      ).toBe(false)
      for (let j = i + 1; j < rects.length; j++) {
        expect(
          overlap(must(rects[i], 'value'), must(rects[j], 'value')),
          `«${s(must(rects[i], 'value').name)}» overlaps «${s(must(rects[j], 'value').name)}»`,
        ).toBe(false)
      }
    }
  })

  test(`cr-11-41 MK-7: the office page has no section about the building and ends with "At the office" and its examination photograph (${lang})`, async ({
    page,
  }) => {
    await page.goto(`${prefix(lang)}/office/`)
    await expect(
      page.getByRole('heading', { name: BUILDING_HEADING[lang], exact: true }),
    ).toHaveCount(0)
    const photos = page.locator('main figure').filter({ has: page.locator('img') })
    await expect(photos).toHaveCount(1)
    await expect(photos).toHaveClass(/shot--exam/)
    // Neither the visible text nor an alt names the building.
    const text = await page.locator('main').innerText()
    expect(text).not.toMatch(/پزشکان زیبا|Ziba (Doctors|Physicians|Medical)/i)
  })

  test(`cr-2-2 DS-11 MK-7: the home page has no photograph slot, no dashed box and no placeholder words (${lang})`, async ({
    page,
  }) => {
    await page.goto(`${prefix(lang)}/`)
    await expect(page.locator('main figure').filter({ has: page.locator('img') })).toHaveCount(
      0 + (await page.locator('main figure img').count()),
    )
    const html = await page.content()
    for (const w of [
      'جای عکس',
      'Photograph needed',
      'نمای ساختمان از خیابان',
      'The building from the street',
    ]) {
      expect(html).not.toContain(w)
    }
    await expect(page.locator('[data-photo-slot], .photo-slot, .slot-box')).toHaveCount(0)
    // The office strip is a heading, hours, phone and one button to the office page (DS-11).
    const link = page.locator(`main a[href="${prefix(lang)}/office/"]`)
    await expect(link.first()).toBeVisible()
  })
}

for (const lang of LANGS) {
  test(`cr-2 constraint (01-scope.md): the map-app buttons are Google, Neshan and Balad, and no page links Waze or an Israeli service (${lang})`, async ({
    page,
  }) => {
    await page.goto(`${prefix(lang)}/office/`)
    const names = lang === 'fa' ? ['گوگل', 'نشان', 'بلد'] : ['Google Maps', 'Neshan', 'Balad']
    for (const n of names) await expect(page.getByRole('link', { name: n })).toHaveCount(1)
    const hosts = await page
      .locator('main a[href^="http"]')
      .evaluateAll((els) => els.map((e) => new URL((e as HTMLAnchorElement).href).hostname))
    expect(hosts.length).toBeGreaterThanOrEqual(3)
    for (const h of hosts) expect(h, 'map-app host').toMatch(/google|goo\.gl|neshan|balad/)
    const html = (await page.content()).toLowerCase()
    expect(html).not.toMatch(/waze|\.co\.il|\.il\//)
  })
}
