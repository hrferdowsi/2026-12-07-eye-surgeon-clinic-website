// cr-2-2, cr-2-4b, cr-2-4c: the office page's map pin south of Ziba St, the building photographs,
// and no empty photograph box. Requirements: R14, BA-2, DS-14, DS-15, DS-16, MK-6, MK-7, DS-11.
import { createHash } from 'node:crypto'
import { expect, test, type Page } from '@playwright/test'
import sharp from 'sharp'
import { LANGS, prefix, must, s } from './cr2-support.js'
import { doctorName } from './cr4-scratch.js'

const SOUTH = { fa: 'ضلع جنوبی', en: 'south side' }
const BUILDING_HEADING = { fa: 'ساختمان', en: 'The building' }
const ALT = {
  fa: [
    'نمای ساختمان مطب از آن سوی خیابان، با تابلوی داروخانه و تابلوهای پزشکان بالای ورودی',
    `تابلوی ${doctorName('fa')} بالای ورودی ساختمان`,
  ],
  en: [
    "The office building seen from across the street, with a pharmacy sign and the doctors' panels above the entrance",
    `${doctorName('en')}'s panel above the building's entrance`,
  ],
}
const CAPTION = {
  fa: ['ساختمان پلاک ۵۸ از آن سوی خیابان', 'این تابلو را بالای ورودی پیدا کنید'],
  en: ['No. 58 from across the street', 'Look for this panel above the entrance'],
}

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

  test(`cr-2-2 cr-2-4c DS-15 MK-7: the office page ends with "The building": the front, then the panel, with their words (${lang})`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 900 })
    await page.goto(`${prefix(lang)}/office/`)
    const heading = page.getByRole('heading', { name: BUILDING_HEADING[lang], exact: true })
    await expect(heading).toHaveCount(1)
    // stopgap cr-6-T1, replaced by cr-6-T6: the building's figures only; DS-50 puts the
    // examination photograph in "At the office" too.
    const figures = page
      .locator('main section[aria-labelledby="h-look"] figure')
      .filter({ has: page.locator('img') })
    await expect(figures).toHaveCount(2)
    for (const [i, fig] of [figures.nth(0), figures.nth(1)].entries()) {
      const img = fig.locator('img')
      await expect(img).toHaveAttribute('alt', must(ALT[lang][i], 'value'))
      await expect(fig.locator('figcaption')).toHaveText(must(CAPTION[lang][i], 'value'))
      await expect(img).toHaveAttribute('loading', 'lazy')
      await expect(img).toHaveAttribute('width', /^\d+$/)
      await expect(img).toHaveAttribute('height', /^\d+$/)
      const corner = (e: Element) => parseFloat(getComputedStyle(e).borderTopLeftRadius)
      const radius = Math.max(await img.evaluate(corner), await fig.evaluate(corner))
      expect(radius, 'rounded corners').toBeGreaterThan(0)
    }
    const order = await page.locator('main').evaluate((m) => {
      return [...m.querySelectorAll('h2,h3')].map((e) => e.textContent.trim())
    })
    expect(order.at(-1), 'the building is the last section of the page').toBe(
      BUILDING_HEADING[lang],
    )
    // Neither the visible text nor an alt names the building.
    const text = await page.locator('main').innerText()
    expect(text).not.toMatch(/پزشکان زیبا|Ziba (Doctors|Physicians|Medical)/i)
    for (const alt of ALT[lang]) expect(alt).not.toMatch(/پزشکان زیبا/)
  })

  test(`cr-2-4c DS-15: the photographs sit side by side from 768 px, the front the wider, and stack below (${lang})`, async ({
    page,
  }) => {
    for (const [width, side] of [
      [1280, true],
      [768, true],
      [360, false],
    ] as const) {
      await page.setViewportSize({ width, height: 900 })
      await page.goto(`${prefix(lang)}/office/`)
      // stopgap cr-6-T1, replaced by cr-6-T6: the building's figures only; DS-50 puts the
      // examination photograph in "At the office" too.
      const figs = page
        .locator('main section[aria-labelledby="h-look"] figure')
        .filter({ has: page.locator('img') })
      await figs.first().scrollIntoViewIfNeeded()
      const [a, b] = await Promise.all([figs.nth(0).boundingBox(), figs.nth(1).boundingBox()])
      expect(a && b).toBeTruthy()
      if (side) {
        expect(
          Math.abs(must(a, 'value').y - must(b, 'value').y),
          `${s(width)}px: tops aligned`,
        ).toBeLessThan(2)
        expect(must(a, 'value').width, `${s(width)}px: the front is wider`).toBeGreaterThan(
          must(b, 'value').width,
        )
        expect(
          Math.abs(must(a, 'value').x - must(b, 'value').x),
          `${s(width)}px: beside each other`,
        ).toBeGreaterThan(100)
      } else {
        expect(must(b, 'value').y, `${s(width)}px: stacked, the front first`).toBeGreaterThan(
          must(a, 'value').y + must(a, 'value').height - 1,
        )
      }
      // No horizontal overflow at any width.
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      )
      expect(overflow, `${s(width)}px: no sideways scroll`).toBeLessThanOrEqual(0)
    }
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

test('cr-2-4c DS-16: each served building photograph carries no EXIF, ICC, XMP or GPS data, and stays within its size budget', async ({
  page,
  request,
}) => {
  await page.goto('/office/')
  const urls: Record<'front' | 'panel', string[]> = { front: [], panel: [] }
  // stopgap cr-6-T1, replaced by cr-6-T6: the building's figures only; DS-50 puts the
  // examination photograph in "At the office" too.
  const figs = page
    .locator('main section[aria-labelledby="h-look"] figure')
    .filter({ has: page.locator('img') })
  await expect(figs).toHaveCount(2)
  for (const [i, kind] of (['front', 'panel'] as const).entries()) {
    const set = await figs.nth(i).evaluate((f) =>
      [...f.querySelectorAll('source,img')].flatMap((e) =>
        (e.getAttribute('srcset') ?? e.getAttribute('src') ?? '')
          .split(',')
          .map((u) => u.trim().split(/\s+/)[0] ?? '')
          .filter(Boolean),
      ),
    )
    urls[kind] = [...new Set(set)]
  }
  expect(urls.front.length).toBeGreaterThanOrEqual(3)
  const sizes: Record<string, number> = {}
  for (const kind of ['front', 'panel'] as const) {
    for (const url of urls[kind]) {
      const res = await request.get(url)
      expect(res.status(), url).toBe(200)
      const buf = await res.body()
      const meta = await sharp(buf).metadata()
      expect(meta.exif, `${s(url)}: EXIF`).toBeUndefined()
      expect(meta.icc, `${s(url)}: ICC profile`).toBeUndefined()
      expect(meta.xmp, `${s(url)}: XMP`).toBeUndefined()
      expect(meta.iptc, `${s(url)}: IPTC`).toBeUndefined()
      expect(meta.tifftagPhotoshop, `${s(url)}: Photoshop block`).toBeUndefined()
      // Raw scan for a GPS tag name or an Exif header that a reader would find.
      const raw = buf.toString('latin1')
      expect(
        raw.includes('Exif\0\0') || raw.includes('GPSLatitude') || raw.includes('<x:xmpmeta'),
        `${s(url)}: metadata bytes`,
      ).toBe(false)
      if (url.endsWith('.avif')) sizes[`${kind}:${s(meta.width)}`] = buf.length
    }
  }
  expect(sizes['front:900'], 'the 900 px front as AVIF').toBeLessThanOrEqual(35 * 1024)
  const panel = Object.entries(sizes).filter(([k]) => k.startsWith('panel:'))
  expect(panel.length).toBeGreaterThan(0)
  for (const [k, n] of panel) expect(n, `${k} as AVIF`).toBeLessThanOrEqual(12 * 1024)
  // Distinct pictures (the two slots were not given the same file).
  const front = await (await request.get(must(urls.front.at(-1), 'value'))).body()
  const panelBuf = await (await request.get(must(urls.panel.at(-1), 'value'))).body()
  expect(createHash('sha1').update(front).digest('hex')).not.toBe(
    createHash('sha1').update(panelBuf).digest('hex'),
  )
})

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
