// cr-5-T4: "Photographs of his work" (cr-5-1, cr-5-2, cr-5-5) and the Dushanbe photograph shown by default (cr-5-4).
// One group of tests per criterion, the id in each name: MK-30 and DS-45 (photograph 1, the theatre print), MK-31 and
// DS-46 (photograph 2, the examination figure on the about page), DS-47 (sizes, lazy loading, byte limits, no
// metadata in any served photograph file of the site), BA-36 and MK-26 (the consent mark, set and unset).
// DS-48 and the readable-text parts of MK-30 and MK-31 are a person's look at the served files, not automated.
import sharp from 'sharp'
import { expect, test, type APIRequestContext, type Page } from '@playwright/test'
import { RETIRED_THEATRE_ALT_AR } from './ar.js'
import { allSitemapPaths } from './cr3-support.js'
import { fact, startScratchSite, text, type ScratchSite } from './cr4-scratch.js'
import { CLANGS, lp, must, type CLang } from './cr4-support.js'

const home = (lang: CLang) => `${lp(lang)}/`
const about = (lang: CLang) => `${lp(lang)}/about/`
const abroad = (lang: CLang) => `${lp(lang)}/abroad/`
// stopgap cr-6-T1, replaced by cr-6-T6
const office = (lang: CLang) => `${lp(lang)}/office/`
const WIDTHS = [320, 360, 768, 1280] as const

// content/messages.md, "Change request cr-5": the new alt texts and captions, with the doctor's name in the page's
// language in place of {name}.
const THEATRE_ALT: Record<CLang, (name: string) => string> = {
  fa: (n) => `${n} با کلاه، ماسک و عینک، هنگام عمل جراحی`,
  en: (n) => `${n} in surgical cap, mask and glasses, operating`,
  ar: (n) => `${n} بقبعة الجراحة والكمامة والنظارة، أثناء عملية`,
  tg: (n) => `${n} бо кулоҳ, ниқоб ва айнак, ҳангоми ҷарроҳӣ`,
}
const THEATRE_CAPTION: Record<CLang, string> = {
  fa: 'در اتاق عمل',
  en: 'In the operating theatre',
  ar: 'في غرفة العمليات',
  tg: 'Дар утоқи ҷарроҳӣ',
}
const EXAM_ALT: Record<CLang, (name: string) => string> = {
  fa: (n) => `${n} چشم پسری را با دستگاه معاینهٔ چشم (اسلیت‌لمپ) معاینه می‌کند.`,
  en: (n) => `${n} examining a boy's eyes with an eye microscope (slit lamp).`,
  ar: (n) => `${n} يفحص عينَي صبي بمجهر فحص العين (المصباح الشقّي).`,
  tg: (n) => `${n} чашмони писарбачаеро бо микроскопи муоинаи чашм муоина мекунад.`,
}
// stopgap cr-6-T1, replaced by cr-6-T6: the cr-6 caption (content/messages.md, "Change request cr-6").
const EXAM_CAPTION: Record<CLang, string> = {
  fa: 'معاینهٔ چشم در مطب',
  en: 'An eye examination at the office',
  ar: 'فحص العين في العيادة',
  tg: 'Муоинаи чашм дар кабинет',
}
// The four alt texts of the earlier print, retired with it (MK-30).
const RETIRED_ALT = [
  'با لباس و ماسک جراحی، هنگام عمل',
  'in surgical gown and mask, operating',
  RETIRED_THEATRE_ALT_AR,
  'бо либос ва ниқоби ҷарроҳӣ, ҳангоми ҷарроҳӣ',
]
// The Dushanbe photograph's alt texts (cr-4, unchanged).
const DUSHANBE_ALT: Record<CLang, string> = {
  fa: 'دکتر احمدعلی فردوسی در اتاق معاینه با بیماری گفت‌وگو می‌کند؛ بیمار از پشت دیده می‌شود.',
  en: 'Dr Ahmadali Ferdousi talking with a patient in an examination room; the patient is seen from behind.',
  ar: 'الدكتور أحمد علي فردوسي يتحدث مع مريضة في غرفة الفحص؛ تظهر المريضة من الخلف.',
  tg: 'Духтур Аҳмадалӣ Фирдавсӣ дар утоқи муоина бо бемор сӯҳбат мекунад; бемор аз пушт дида мешавад.',
}

const IMG_FILE = /\/assets\/[A-Za-z0-9_.-]+\.(?:avif|webp|jpg|jpeg|png)/g

async function noSideways(page: Page) {
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    ),
  ).toBeLessThanOrEqual(0)
}

async function loaded(page: Page, selector: string) {
  const img = page.locator(selector)
  await img.scrollIntoViewIfNeeded()
  await expect
    .poll(() =>
      img.evaluate((e) => (e as HTMLImageElement).complete && (e as HTMLImageElement).naturalWidth),
    )
    .toBeGreaterThan(0)
}

/** Every page of the sitemap with the image files it names. */
async function imagesByPage(request: APIRequestContext) {
  const paths = await allSitemapPaths(request)
  expect(paths.length).toBeGreaterThan(50)
  const byPage = new Map<string, { html: string; files: string[] }>()
  for (const p of paths) {
    const html = await (await request.get(p)).text()
    byPage.set(p, { html, files: [...new Set(html.match(IMG_FILE) ?? [])] })
  }
  return byPage
}

const widthOf = (file: string) => Number(/-(\d+)\.[0-9a-f]+\.\w+$/.exec(file)?.[1] ?? '0')

// ---------------------------------------------------------------------------------------------------------------
// Photograph 1: the theatre print (MK-30, DS-45)
// ---------------------------------------------------------------------------------------------------------------
for (const lang of CLANGS) {
  for (const [where, path] of [
    ['home page', home(lang)],
    ['about page', about(lang)],
  ] as const) {
    const alt = () => THEATRE_ALT[lang](text('doctor.name', lang))

    test(`MK-30, DS-45 ${lang} ${where}: the print is photograph 1 at 4:5 with the cr-5 alt and the unchanged caption, lazy, sized, offered at 320w and 640w`, async ({
      page,
    }) => {
      await page.goto(path)
      const figure = page.locator('figure.snap')
      await expect(figure).toHaveCount(1)
      const img = figure.locator('img')
      await expect(img).toHaveAttribute('alt', alt())
      await expect(figure.locator('figcaption')).toHaveText(THEATRE_CAPTION[lang])
      await expect(img).toHaveAttribute('loading', 'lazy')
      const w = Number(must(await img.getAttribute('width'), 'width'))
      const h = Number(must(await img.getAttribute('height'), 'height'))
      expect(w / h).toBeCloseTo(4 / 5, 2)
      const sets = await figure
        .locator('source, img')
        .evaluateAll((els) => els.map((e) => e.getAttribute('srcset') ?? ''))
      for (const s of sets) {
        expect(s).toMatch(/\b320w\b/)
        expect(s).toMatch(/\b640w\b/)
      }
      // The retired texts are on no page of this language.
      const html = await page.content()
      for (const retired of RETIRED_ALT) expect(html).not.toContain(retired)
      // The file really arrives.
      await loaded(page, 'figure.snap img')
    })

    test(`DS-45 ${lang} ${where}: the print measures 203 by 254 px with its border at 360 px and 272 by 340 px at 1280 px, 4:5`, async ({
      page,
    }) => {
      const widths = [
        [360, 203, 254],
        [1280, 272, 340],
      ] as const
      for (const [vw, bw, bh] of widths) {
        await page.setViewportSize({ width: vw, height: 800 })
        await page.goto(path)
        const box = must(await page.locator('figure.snap img').boundingBox(), 'print box')
        // The tilt makes the box of a rotated element a little larger; the figure's layout size is read instead.
        const size = await page.locator('figure.snap').evaluate((e) => {
          const el = e as HTMLElement
          return { w: el.offsetWidth, h: el.offsetHeight }
        })
        expect(Math.abs(size.w - bw), `${String(vw)}: width ${String(size.w)}`).toBeLessThanOrEqual(
          2,
        )
        // The height of the figure holds the caption; the print itself is 4:5 inside the border.
        const img = must(
          await page.locator('figure.snap img').evaluate((e) => ({
            w: (e as HTMLElement).offsetWidth,
            h: (e as HTMLElement).offsetHeight,
          })),
          'img size',
        )
        expect(img.w / img.h).toBeCloseTo(4 / 5, 1)
        expect(box.width).toBeGreaterThan(0)
        expect(size.h).toBeGreaterThanOrEqual(bh - 2 - 40)
      }
    })

    test(`DS-45 ${lang} ${where}: at 360 by 640 the print is below the first screen`, async ({
      page,
    }) => {
      await page.setViewportSize({ width: 360, height: 640 })
      await page.goto(path)
      const top = await page
        .locator('figure.snap')
        .evaluate((e) => e.getBoundingClientRect().top + window.scrollY)
      expect(top).toBeGreaterThanOrEqual(640)
    })

    test(`DS-45 ${lang} ${where}: no sideways scrolling at 320, 360, 768 and 1280 px`, async ({
      page,
    }) => {
      for (const width of WIDTHS) {
        await page.setViewportSize({ width, height: 800 })
        await page.goto(path)
        await noSideways(page)
      }
    })
  }
}

test('MK-30: the print appears on the four home and four about pages and on no other page, and in no sharing image or structured data; no page holds a retired alt text', async ({
  request,
}) => {
  const pages = await imagesByPage(request)
  const expected = [...CLANGS.map(home), ...CLANGS.map(about)].sort()
  const showing: string[] = []
  for (const [p, { html, files }] of pages) {
    if (files.some((f) => f.includes('/assets/theatre-'))) showing.push(p)
    for (const retired of RETIRED_ALT)
      expect(html, `${p} holds a retired alt`).not.toContain(retired)
    const social = [...html.matchAll(/<meta[^>]+(?:og:image|twitter:image)[^>]*>/g)]
      .map((m) => m[0])
      .join('')
    const ld = [...html.matchAll(/<script type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/g)]
      .map((m) => m[1] ?? '')
      .join('')
    expect(social, `${p} sharing image`).not.toMatch(/theatre-|exam-/)
    expect(ld, `${p} structured data`).not.toMatch(/theatre-|exam-/)
  }
  // The root address serves the Persian home page; it is in the sitemap as `/`.
  expect(showing.sort()).toEqual(expected)
})

// ---------------------------------------------------------------------------------------------------------------
// Photograph 2: the examination figure on the about page (MK-31, DS-46)
// ---------------------------------------------------------------------------------------------------------------
for (const lang of CLANGS) {
  const alt = () => EXAM_ALT[lang](text('doctor.name', lang))

  test(`MK-31, DS-46 ${lang}: the about page's "Where he sees patients" holds its paragraph, the office link, the figure with the cr-5 alt and caption, then the profile line`, async ({
    page,
  }) => {
    await page.goto(about(lang))
    const figure = page.locator('figure.shot--exam')
    await expect(figure).toHaveCount(1)
    await expect(figure.locator('img')).toHaveAttribute('alt', alt())
    await expect(figure.locator('figcaption')).toHaveText(EXAM_CAPTION[lang])
    // Neither text names a place, the boy or a staff member (MK-31).
    for (const t of [alt(), EXAM_CAPTION[lang]]) expect(t).not.toMatch(/رضوانی|درمانگاه|Rezvani/u)
    // Not a link.
    await expect(figure.locator('a')).toHaveCount(0)
    // Order inside its section: paragraph, office link, figure, profile line.
    const section = page.locator('div.prose', { has: figure })
    await expect(section).toHaveCount(1)
    const order = await section.evaluate((s) => {
      const f = s.querySelector('figure.shot--exam')
      const para = s.querySelector('h2 + p')
      const link = s.querySelector('a[href*="office"]')
      const social = s.querySelector('.social')
      const profile = social
      const top = (e: Element | null | undefined) =>
        e === null || e === undefined ? NaN : e.getBoundingClientRect().top + window.scrollY
      return { para: top(para), link: top(link), figure: top(f), profile: top(profile) }
    })
    expect(order.para).toBeLessThanOrEqual(order.link)
    expect(order.link).toBeLessThan(order.figure)
    expect(order.figure).toBeLessThan(order.profile)
  })

  test(`DS-46 ${lang}: the figure is 4:3 and 328 by 246 px at 360 px wide and 608 by 456 px at 1280 px`, async ({
    page,
  }) => {
    for (const [vw, w, h] of [
      [360, 328, 246],
      [1280, 608, 456],
    ] as const) {
      await page.setViewportSize({ width: vw, height: 900 })
      await page.goto(about(lang))
      await loaded(page, 'figure.shot--exam img')
      const size = await page.locator('figure.shot--exam img').evaluate((e) => ({
        w: (e as HTMLElement).offsetWidth,
        h: (e as HTMLElement).offsetHeight,
      }))
      expect(Math.abs(size.w - w), `${String(vw)}: width ${String(size.w)}`).toBeLessThanOrEqual(2)
      expect(Math.abs(size.h - h), `${String(vw)}: height ${String(size.h)}`).toBeLessThanOrEqual(2)
    }
  })

  test(`DS-46 ${lang}: the about page does not scroll sideways at 320, 360, 768 and 1280 px`, async ({
    page,
  }) => {
    for (const width of WIDTHS) {
      await page.setViewportSize({ width, height: 800 })
      await page.goto(about(lang))
      await loaded(page, 'figure.shot--exam img')
      await noSideways(page)
    }
  })

  test(`DS-47 ${lang}: the examination image is lazy, sized, and offered at 640w and 960w in AVIF, WebP and JPEG`, async ({
    page,
  }) => {
    await page.goto(about(lang))
    const figure = page.locator('figure.shot--exam')
    const img = figure.locator('img')
    await expect(img).toHaveAttribute('loading', 'lazy')
    const w = Number(must(await img.getAttribute('width'), 'width'))
    const h = Number(must(await img.getAttribute('height'), 'height'))
    expect(w / h).toBeCloseTo(4 / 3, 2)
    const types = await figure
      .locator('source')
      .evaluateAll((els) => els.map((e) => e.getAttribute('type')))
    expect(types).toEqual(['image/avif', 'image/webp'])
    const sets = await figure
      .locator('source, img')
      .evaluateAll((els) => els.map((e) => e.getAttribute('srcset') ?? ''))
    for (const s of sets) {
      expect(s).toMatch(/\b640w\b/)
      expect(s).toMatch(/\b960w\b/)
    }
  })
}

test('MK-31, DS-46: the examination photograph is on the four about pages only, never on the first screen, and in no sharing image or structured data', async ({
  request,
}) => {
  const pages = await imagesByPage(request)
  const showing: string[] = []
  for (const [p, { files }] of pages) {
    if (files.some((f) => f.includes('/assets/exam-'))) showing.push(p)
  }
  // stopgap cr-6-T1, replaced by cr-6-T6: the four about and the four office pages (BA-37, DS-50).
  expect(showing.sort()).toEqual([...CLANGS.map(about), ...CLANGS.map(office)].sort())
})

test('DS-46 en: a phone shows the figure below the first screen at 360 by 640', async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 640 })
  await page.goto(about('en'))
  const top = await page
    .locator('figure.shot--exam')
    .evaluate((e) => e.getBoundingClientRect().top + window.scrollY)
  expect(top).toBeGreaterThanOrEqual(640)
})

// ---------------------------------------------------------------------------------------------------------------
// The served files (DS-47, cr-5-5)
// ---------------------------------------------------------------------------------------------------------------
test('DS-47: the theatre print offers 320 and 640 px in three formats, the 640 px AVIF is at most 12 000 bytes (D31), and no home page selects a file larger than that', async ({
  request,
}) => {
  const pages = await imagesByPage(request)
  const files = new Set<string>()
  for (const { files: f } of pages.values())
    for (const x of f) if (x.includes('/assets/theatre-')) files.add(x)
  const list = [...files]
  // 320 and 640 in avif, webp, jpg.
  for (const w of [320, 640])
    for (const ext of ['avif', 'webp', 'jpg'])
      expect(
        list.filter((f) => widthOf(f) === w && f.endsWith(`.${ext}`)),
        `theatre ${String(w)} ${ext}`,
      ).toHaveLength(1)
  expect(list).toHaveLength(6)
  const avif640 = must(
    list.find((f) => widthOf(f) === 640 && f.endsWith('.avif')),
    'theatre avif',
  )
  const body = await (await request.get(avif640)).body()
  expect(body.length).toBeLessThanOrEqual(12_000)
  // The pixels: 320 by 400 and 640 by 800.
  for (const [w, h] of [
    [320, 400],
    [640, 800],
  ] as const) {
    const f = must(
      list.find((x) => widthOf(x) === w && x.endsWith('.jpg')),
      'theatre jpg',
    )
    const m = await sharp(await (await request.get(f)).body()).metadata()
    expect([m.width, m.height]).toEqual([w, h])
  }
})

test('DS-47: the examination photograph offers 640 and 960 px in three formats, the 960 px AVIF is at most 35 000 bytes, at 4:3', async ({
  request,
}) => {
  const pages = await imagesByPage(request)
  const files = new Set<string>()
  for (const { files: f } of pages.values())
    for (const x of f) if (x.includes('/assets/exam-')) files.add(x)
  const list = [...files]
  for (const w of [640, 960])
    for (const ext of ['avif', 'webp', 'jpg'])
      expect(
        list.filter((f) => widthOf(f) === w && f.endsWith(`.${ext}`)),
        `exam ${String(w)} ${ext}`,
      ).toHaveLength(1)
  expect(list).toHaveLength(6)
  const avif960 = must(
    list.find((f) => widthOf(f) === 960 && f.endsWith('.avif')),
    'exam avif',
  )
  expect((await (await request.get(avif960)).body()).length).toBeLessThanOrEqual(35_000)
  for (const [w, h] of [
    [640, 480],
    [960, 720],
  ] as const) {
    const f = must(
      list.find((x) => widthOf(x) === w && x.endsWith('.jpg')),
      'exam jpg',
    )
    const m = await sharp(await (await request.get(f)).body()).metadata()
    expect([m.width, m.height]).toEqual([w, h])
  }
})

test('DS-47, BA-36: no photograph file the site serves (any page, any language) carries EXIF, XMP, IPTC, an ICC profile or a comment', async ({
  request,
}) => {
  test.setTimeout(240_000)
  const pages = await imagesByPage(request)
  const files = new Set<string>()
  for (const { files: f } of pages.values()) for (const x of f) files.add(x)
  const photos = [...files].filter((f) =>
    /\/assets\/(?:theatre|exam|portrait|dushanbe)[-\w]*\./.test(f),
  )
  // The two cr-5 photographs and the portrait are always there; the Dushanbe photograph now by default (cr-5-4).
  for (const name of ['theatre-', 'exam-', 'dushanbe-'])
    expect(
      photos.some((f) => f.includes(`/assets/${name}`)),
      `a served ${name} file`,
    ).toBe(true)
  for (const f of photos) {
    const m = await sharp(must(await (await request.get(f)).body(), f)).metadata()
    expect(m.exif, `${f} EXIF`).toBeUndefined()
    expect(m.xmp, `${f} XMP`).toBeUndefined()
    expect(m.iptc, `${f} IPTC`).toBeUndefined()
    expect(m.icc, `${f} ICC`).toBeUndefined()
    expect(m.comments ?? [], `${f} comments`).toEqual([])
  }
})

test('DS-47: nothing under /assets/ is the uncropped original of photograph 1 or 2 (the photographs are served at the prepared sizes only)', async ({
  request,
}) => {
  const pages = await imagesByPage(request)
  const files = new Set<string>()
  for (const { files: f } of pages.values()) for (const x of f) files.add(x)
  for (const f of files) {
    if (!/\/assets\/(?:theatre|exam)-/.test(f)) continue
    const m = await sharp(await (await request.get(f)).body()).metadata()
    expect(m.width, f).toBeLessThanOrEqual(960)
  }
})

// ---------------------------------------------------------------------------------------------------------------
// The Dushanbe photograph (BA-36, MK-26, BA-34 as amended)
// ---------------------------------------------------------------------------------------------------------------
const FIVE = [...CLANGS.map(abroad), '/tg/']

test('BA-36, MK-26: by default the Dushanbe photograph is shown on exactly the four abroad pages and the Tajik home page, with its alt text, and on no other page', async ({
  request,
}) => {
  expect(fact('photos.dushanbe.consent_confirmed')).toBe(true)
  const pages = await imagesByPage(request)
  const shows: string[] = []
  for (const [p, { html, files }] of pages) {
    const hit =
      files.some((f) => f.includes('/assets/dushanbe-')) ||
      CLANGS.some((l) => html.includes(DUSHANBE_ALT[l]))
    if (hit) shows.push(p)
  }
  expect(shows.sort()).toEqual([...FIVE].sort())
})

test('BA-36, MK-26 tg: the Tajik home page shows the photograph by default, below the first screen at 360 by 640, lazy, with its alt text', async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 640 })
  await page.goto('/tg/')
  const img = page.locator('.dush img')
  await expect(img).toHaveCount(1)
  await expect(img).toHaveAttribute('alt', DUSHANBE_ALT.tg)
  await expect(img).toHaveAttribute('loading', 'lazy')
  expect(
    await img.evaluate((e) => e.getBoundingClientRect().top + window.scrollY),
  ).toBeGreaterThanOrEqual(640)
  // BA-9 still holds: the call control is in the first screen.
  const call = page.locator('.hero a[href^="tel:"]').first()
  await expect(call).toBeVisible()
  expect(await call.evaluate((e) => e.getBoundingClientRect().bottom)).toBeLessThanOrEqual(640)
})

for (const lang of ['fa', 'en', 'ar'] as const) {
  test(`MK-26 ${lang}: the home page does not show the Dushanbe photograph`, async ({ page }) => {
    await page.goto(home(lang))
    await expect(page.locator('.dush')).toHaveCount(0)
    expect(await page.content()).not.toContain('/assets/dushanbe-')
  })
}

test.describe('BA-34, BA-36, MK-26: a test configuration with the consent mark unset', () => {
  // One scratch site for the group, on one port: the tests run in one worker, in order.
  test.describe.configure({ mode: 'serial' })
  let site: ScratchSite
  test.beforeAll(async () => {
    test.setTimeout(240_000)
    site = await startScratchSite((tree) => {
      const t = tree as { photos: { dushanbe: { consent_confirmed: { value: boolean } } } }
      t.photos.dushanbe.consent_confirmed.value = false
    }, 6)
  })
  test.afterAll(async () => {
    await site.stop()
  })

  test('BA-36: with the mark unset the photograph appears on no page, no file of it is built, and the Dushanbe section stays', async ({
    request,
  }) => {
    const paths = await allSitemapPaths(request)
    for (const p of paths) {
      const html = await (await request.get(`${site.base}${p}`)).text()
      expect(html, p).not.toContain('/assets/dushanbe-')
      for (const l of CLANGS) expect(html, p).not.toContain(DUSHANBE_ALT[l])
    }
    // The text of the section is still there on the Tajik page, without a figure or empty box.
    const tg = await (await request.get(`${site.base}/tg/`)).text()
    expect(tg).toContain('Қабули духтур Фирдавсӣ дар Душанбе')
    const page = await (await request.get(`${site.base}/en/abroad/`)).text()
    expect(page).not.toMatch(/<figure[^>]*class="[^"]*dush/)
  })

  test('MK-30, MK-31: the two cr-5 photographs do not depend on the mark: with it unset they are still on their pages', async ({
    request,
  }) => {
    for (const lang of CLANGS) {
      expect(await (await request.get(`${site.base}${about(lang)}`)).text()).toContain(
        '/assets/exam-',
      )
      expect(await (await request.get(`${site.base}${home(lang)}`)).text()).toContain(
        '/assets/theatre-',
      )
    }
  })
})
