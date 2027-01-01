// cr-11-T61, the public pages: MK-7, MK-61 to MK-64 and MK-68 on the built pages, in four
// languages. The words are marketing's (content/messages.md), written out here as the criterion;
// titles and texts of the content pages are read from content/, as MK-62 and MK-64 say.
//
// Two kinds of test. What a visitor does is done in the browser. What must hold for "every page" is
// read from the built files (out/public), which also hold the pages served while an online service
// is off (_state/). Nothing is changed or stored, so there is nothing to take away again.
//
// Elsewhere: the map's drawing (MK-69) is cr11-map-mark.spec.ts's; the head of the printed slip
// (MK-68) is cr11-print.spec.ts's.
import { readFileSync, readdirSync } from 'node:fs'
import { join, relative } from 'node:path'
import { expect, test, type Page, type Request } from '@playwright/test'
import { parse } from 'yaml'
import { AR } from './ar/cr11-public.js'
import { allSitemapPaths } from './cr3-support.js'
import { ROOT } from './cr4-scratch.js'
import { must } from './cr2-support.js'
import { ALL_LANGS, decoded, pre, type AllLang } from './cr11-support.js'
import { SEEDED, SEED_PASSWORD, uiSignIn, visitor } from './cr8-support.js'

const PHONE = { width: 360, height: 740 }
const DESKTOP = { width: 1280, height: 900 }

// ---------------------------------------------------------------- the built files

const PUBLIC = join(ROOT, 'out', 'public')

interface Built {
  /** The path under out/public, for the failure message. */
  file: string
  html: string
}

const files = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? files(join(dir, e.name)) : [join(dir, e.name)],
  )

let built: Built[] | undefined
/** Every built page, the states of the online services included. */
function pages(): Built[] {
  built ??= files(PUBLIC)
    .filter((f) => f.endsWith('.html'))
    .map((f) => ({ file: relative(PUBLIC, f), html: readFileSync(f, 'utf8') }))
  // Four languages, the error pages and the states: far more than the sitemap alone.
  expect(built.length, 'the built pages').toBeGreaterThan(90)
  return built
}

const ldJson = (html: string): unknown[] =>
  [...html.matchAll(/<script[^>]*type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/g)].map(
    (m) => JSON.parse(m[1] ?? '') as unknown,
  )

/** Every value of this key, at any depth. */
function values(node: unknown, key: string): string[] {
  if (Array.isArray(node)) return node.flatMap((n) => values(n, key))
  if (typeof node !== 'object' || node === null) return []
  return Object.entries(node).flatMap(([k, v]) =>
    k === key ? [v].flat().filter((s) => typeof s === 'string') : values(v, key),
  )
}

/** What a reader, a screen reader or a search result gets from a page: the text (the map's labels
 *  included), alternative texts and names, title and descriptions, and structured-data names. */
function words(html: string): string {
  const attributes = [...html.matchAll(/\s(?:alt|title|content|placeholder|aria-label)="([^"]*)"/g)]
  const text = html
    .replace(/<(script|style)\b[\s\S]*?<\/\1>/g, ' ')
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<\/?(bdi|bdo|b|span|a|strong|em|time|small|tspan)\b[^>]*>/g, '')
    .replace(/<[^>]+>/g, '\n')
  const names = ldJson(html).flatMap((d) => [...values(d, 'name'), ...values(d, 'alternateName')])
  return decoded([text, ...attributes.map((m) => m[1] ?? ''), ...names].join('\n'))
}

/** The pages where `found` matches, with the words around the first match. */
function hits(found: RegExp, without: string[] = []): string[] {
  return pages().flatMap(({ file, html }) => {
    let text = words(html)
    for (const allowed of without) text = text.split(allowed).join('')
    const m = found.exec(text)
    return m ? [`${file}: …${text.slice(Math.max(0, m.index - 40), m.index + 60)}…`] : []
  })
}

// ================================================================ MK-7

const BUILDING: Record<AllLang, string> = {
  fa: 'ساختمان',
  en: 'The building',
  ar: AR.building,
  tg: 'Бино',
}
const RETIRED_PHOTO = /building-front|doctor-panel/

test('MK-7: no built page, image address or structured data uses the retired photographs or a photograph placeholder, and neither file is in the served site', () => {
  const served = files(PUBLIC).map((f) => relative(PUBLIC, f))
  expect(served.filter((f) => RETIRED_PHOTO.test(f))).toEqual([])
  expect(
    pages()
      .filter((p) => RETIRED_PHOTO.test(p.html))
      .map((p) => p.file),
  ).toEqual([])
  expect(
    hits(/جای عکس|Photograph needed|نمای ساختمان از خیابان|The building from the street/),
  ).toEqual([])
})

for (const lang of ALL_LANGS) {
  test(`MK-7 (${lang}): the office page has no section about the building, and keeps its examination photograph`, async ({
    page,
  }) => {
    await page.setViewportSize(PHONE)
    await page.goto(`${pre(lang)}/office/`)
    const main = page.getByRole('main')
    await expect(page.getByRole('heading', { name: BUILDING[lang], exact: true })).toHaveCount(0)
    await expect(main.locator('figure img')).toHaveCount(1)
    await expect(main.locator('figure img')).toHaveAttribute('src', /\/assets\/exam-/)
  })
}

// ================================================================ MK-61

const GETTING_HERE: Record<AllLang, { heading: string; lines: string[] }> = {
  fa: {
    heading: 'رسیدن به مطب',
    lines: [
      'با مترو: خط ۱، ایستگاه دکتر شریعتی. از ایستگاه تا مطب چند دقیقه پیاده است. به آن سوی خیابان شریعتی بروید، کمی به سمت شمال بروید و وارد خیابان زیبا (کودکان میناب) شوید. پلاک ۵۸ دست راست است.',
      'با اتوبوس: ایستگاه مینا، در خیابان شریعتی، در همان سمتِ مطب. کمی به سمت شمال بروید و به دست راست، وارد خیابان زیبا (کودکان میناب) شوید. پلاک ۵۸ دست راست است.',
      'تاکسی: به راننده بگویید خیابان شریعتی، بین ظفر و میرداماد، خیابان زیبا (کودکان میناب).',
    ],
  },
  en: {
    heading: 'Getting here',
    lines: [
      "By metro: Line 1, Dr Shariati station. It is a few minutes' walk to the office. Cross Shariati St, walk a little way north, and turn right into Ziba St (Koodakan-e Minab). No. 58 is on your right.",
      'By bus: Mina stop on Shariati St, on the same side as the office. Walk a little way north and turn right into Ziba St (Koodakan-e Minab). No. 58 is on your right.',
      'Taxi: tell the driver "Khiaban-e Shariati, between Zafar and Mirdamad, Khiaban-e Ziba (Koodakan-e Minab)".',
    ],
  },
  // Arabic and Tajik have no taxi line: the Persian address for a driver stands above (MK-12).
  ar: { heading: AR.gettingHere, lines: [AR.metro, AR.bus] },
  tg: {
    heading: 'Чӣ тавр ба кабинет расидан',
    lines: [
      'Бо метро: хатти 1, истгоҳи «Доктор Шариатӣ». То кабинет чанд дақиқа пиёда аст. Аз хиёбони Шариатӣ гузаред, каме ба тарафи шимол равед ва ба дасти рост, ба кӯчаи Зибо (Кӯдакони Минаб) гардед. Бинои 58 дар тарафи рости шумост.',
      'Бо автобус: истгоҳи «Мино» дар хиёбони Шариатӣ, дар ҳамон тарафи кабинет. Каме ба тарафи шимол равед ва ба дасти рост, ба кӯчаи Зибо (Кӯдакони Минаб) гардед. Бинои 58 дар тарафи рости шумост.',
    ],
  },
}

const LIVE_MAP = [
  'باز کردن نقشهٔ آنلاین',
  'Open the live map',
  AR.liveMap,
  'Кушодани харитаи онлайн',
]
const PARKING = [/پارکینگ|جای پارک/, /\bparking\b|car park/i, AR.parking, /таваққуфгоҳ|парковк/i]

const mapOf = (page: Page) =>
  page.getByRole('img', { name: /Shariati|شریعتی|شر\u064Aعت\u064A|Шариат/i })

for (const lang of ALL_LANGS) {
  for (const size of [PHONE, DESKTOP]) {
    test(`MK-61 (${lang}, ${String(size.width)} px): the office page shows the drawn map and asks no other site for anything; "Getting here" holds only the lines whose facts are set`, async ({
      page,
      baseURL,
    }) => {
      const own = new URL(must(baseURL, 'the base address')).origin
      const elsewhere: string[] = []
      page.on('request', (r: Request) => {
        const url = new URL(r.url())
        if (url.protocol !== 'data:' && url.origin !== own) elsewhere.push(r.url())
      })
      await page.setViewportSize(size)
      await page.goto(`${pre(lang)}/office/`, { waitUntil: 'networkidle' })
      await expect(mapOf(page)).toBeVisible()
      await mapOf(page).scrollIntoViewIfNeeded()

      const main = page.getByRole('main')
      const { heading, lines } = GETTING_HERE[lang]
      const title = main.getByRole('heading', { name: heading, exact: true })
      await expect(title).toBeVisible()
      // The list that follows the heading.
      const list = title.locator('xpath=following-sibling::ul[1]')
      await expect(list.getByRole('listitem')).toHaveText(lines)
      for (const parking of PARKING) await expect(main).not.toContainText(parking)
      // No live map is built: no button for one, and no frame of another site.
      for (const name of LIVE_MAP) await expect(page.getByText(name)).toHaveCount(0)
      await expect(page.locator('iframe')).toHaveCount(0)
      expect(elsewhere).toEqual([])
    })
  }
}

for (const lang of ALL_LANGS) {
  test(`MK-61 (${lang}): on the drawn map the station is west of Shariati St and the office in Ziba St east of it`, async ({
    page,
  }) => {
    await page.setViewportSize(DESKTOP)
    await page.goto(`${pre(lang)}/office/`)
    const at = await mapOf(page).evaluate((svg, officeAr) => {
      const middle = (el: Element) => {
        const r = el.getBoundingClientRect()
        return r.left + r.width / 2
      }
      const labels = [...svg.querySelectorAll('text')]
      const find = (re: RegExp) => labels.filter((t) => re.test(t.textContent)).map(middle)
      // Shariati St is the street drawn from north to south: the taller of the two.
      const streets = [...svg.querySelectorAll('path.st')]
      const tall = streets.sort(
        (a, b) => b.getBoundingClientRect().height - a.getBoundingClientRect().height,
      )[0]
      if (!tall) throw new Error('no street')
      const box = tall.getBoundingClientRect()
      return {
        street: box.left + box.width / 2,
        metro: find(/مترو|metro|Метро|метрои/i),
        office: find(new RegExp(`مطب|Office|Кабинет|${officeAr}`)),
      }
    }, AR.office)
    expect(at.metro.length, 'the station is labelled').toBeGreaterThan(0)
    expect(at.office.length, 'the office is labelled').toBeGreaterThan(0)
    for (const x of at.metro) expect(x, 'the station is west').toBeLessThan(at.street)
    for (const x of at.office) expect(x, 'the office is east').toBeGreaterThan(at.street)
  })
}

test('MK-61: no page in any language says that the office is near, opposite or beside the station', () => {
  expect(
    hits(
      /\b(near|next to|opposite|beside|close to|across from|adjacent to)\b[^.\n]{0,30}\b(metro|station)\b/i,
    ),
  ).toEqual([])
  expect(
    hits(/\b(metro|station)\b[^.\n]{0,20}\b(next to|opposite|beside)\b[^.\n]{0,20}\boffice\b/i),
  ).toEqual([])
  expect(hits(/(نزدیک|روبه‌روی|روبروی|کنار|جنب)\s[^.\n]{0,30}(مترو|ایستگاه دکتر)/)).toEqual([])
  expect(hits(AR.nearStation)).toEqual([])
  expect(
    hits(/(назди|наздики|паҳлӯи|рӯ ба рӯи|рӯбарӯи) [^.\n]{0,30}(метро|истгоҳи «Доктор)/i),
  ).toEqual([])
})

// ================================================================ MK-62, MK-64

interface Content {
  title: string
  description: string
  heading: string
  /** The body's words, cut where the site puts a configured value or a link's address. */
  pieces: string[]
}

function content(lang: 'fa' | 'en', name: string): Content {
  const file = readFileSync(join(ROOT, 'content', lang, `${name}.md`), 'utf8')
  const [, front = '', body = ''] = /^---\n([\s\S]*?)\n---\n([\s\S]*)$/.exec(file) ?? []
  const meta = parse(front) as Omit<Content, 'pieces'>
  const pieces = body
    .split('\n')
    .map((line) =>
      line
        .replace(/^(#+|-|\d+\.)\s+/, '')
        .replace(/\s*\{#[\w-]+\}/, '')
        .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
        .replace(/\*\*/g, ''),
    )
    .flatMap((line) => line.split(/\{\{\w+\}\}/))
    .map((piece) => piece.replace(/\s+/g, ' ').trim())
    .filter((piece) => piece.length > 3)
  return { ...meta, pieces }
}

const plain = (s: string) => s.replace(/[\u2066-\u2069\u200e\u200f]/g, '').replace(/\s+/g, ' ')

const head = (page: Page) => page.locator('meta[name="description"]')

/** Title, description, heading and (with `body`) every piece of text are the content file's. */
async function isTheContent(page: Page, expected: Content) {
  // The site adds his name to the title and the office's street to the description.
  expect((await page.title()).split(' | ')[0]).toBe(expected.title)
  const description = must(await head(page).getAttribute('content'), 'a description')
  expect(description.startsWith(expected.description), description).toBe(true)
}

const TITLED: [string, string][] = [
  ['/strabismus/', 'areas/strabismus'],
  ['/strabismus/children/', 'topics/strabismus/children'],
  ['/strabismus/adults/', 'topics/strabismus/adults'],
  ['/eyelids/', 'areas/eyelids'],
  ['/eyelids/ptosis/', 'topics/eyelids/ptosis'],
]

for (const lang of ['fa', 'en'] as const) {
  test(`MK-62 (${lang}): the squint and eyelid pages have the titles and descriptions of their content files`, async ({
    page,
  }) => {
    for (const [path, name] of TITLED) {
      await page.goto(`${pre(lang)}${path}`)
      await isTheContent(page, content(lang, name))
    }
  })
}

test('MK-62: no two pages in a language have the same title', async ({ request }) => {
  const paths = await allSitemapPaths(request)
  for (const lang of ALL_LANGS) {
    const own = paths.filter((p) => (/^\/(fa|en|ar|tg)\//.exec(p)?.[1] ?? 'fa') === lang)
    expect(own.length, `${lang} pages`).toBeGreaterThan(5)
    const titles = new Map<string, string>()
    for (const path of own) {
      const html = await (await request.get(path)).text()
      const title = must(/<title>([^<]*)<\/title>/.exec(html)?.[1], `the title of ${path}`)
      expect(titles.get(title), `${path} has the title of another page: ${title}`).toBeUndefined()
      titles.set(title, path)
    }
  }
})

const NEW_PAGES = [
  { path: '/eyelids/turned-lids/', name: 'topics/eyelids/turned-lids', from: '/eyelids/' },
  { path: '/eyelids/lid-lumps/', name: 'topics/eyelids/lid-lumps', from: '/eyelids/' },
  { path: '/other-cities/', name: 'pages/other-cities', from: '/questions/' },
]

for (const lang of ['fa', 'en'] as const) {
  for (const { path, name, from } of NEW_PAGES) {
    const address = `${pre(lang)}${path}`
    for (const size of [PHONE, DESKTOP]) {
      test(`MK-64 (${lang}, ${String(size.width)} px): ${address} is reached in two clicks from the home page and shows its content file`, async ({
        page,
      }) => {
        await page.setViewportSize(size)
        const expected = content(lang, name)
        await page.goto(`/${lang}/`)
        const link = (to: string) => page.locator(`a[href="${pre(lang)}${to}"]`)
        const shownLink = (to: string) => link(to).filter({ visible: true }).first()
        // Two links, each followed once; the menu and an answer may have to be opened to see one.
        if ((await shownLink(from).count()) === 0)
          await page
            .getByRole('banner')
            .locator('summary')
            .filter({ hasText: lang === 'fa' ? 'فهرست' : 'Menu' })
            .click()
        await shownLink(from).click()
        await expect(page).toHaveURL(new RegExp(`${pre(lang)}${from}$`))
        const there = shownLink(path)
        if ((await there.count()) === 0) {
          const closed = page
            .getByRole('main')
            .locator('details')
            .filter({ has: link(path) })
          await closed.locator('summary').click()
        }
        const answer = page.waitForResponse((r) => new URL(r.url()).pathname === address)
        await there.click()
        expect((await answer).status()).toBe(200)

        await isTheContent(page, expected)
        const h1 = page.getByRole('heading', { level: 1 })
        await expect(h1).toContainText(expected.heading)
        const main = page.getByRole('main')
        const shown = plain(await main.evaluate((el) => el.textContent))
        for (const piece of expected.pieces) expect(shown).toContain(plain(piece))
        expect(
          await page.evaluate(
            () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
          ),
        ).toBe(0)
      })
    }
  }
}

test('MK-64: the three pages are in the sitemap with hreflang for Persian and English only, and have no Arabic or Tajik copy; no page is for another single city', async ({
  request,
}) => {
  const sitemap = await (await request.get('/sitemap.xml')).text()
  const entries = [...sitemap.matchAll(/<url>([\s\S]*?)<\/url>/g)].map((m) => m[1] ?? '')
  for (const { path } of NEW_PAGES) {
    for (const lang of ['fa', 'en'] as const) {
      const address = `${pre(lang)}${path}`
      const entry = must(
        entries.find((e) => new URL(/<loc>([^<]+)</.exec(e)?.[1] ?? '').pathname === address),
        `${address} in the sitemap`,
      )
      const langs = [...entry.matchAll(/hreflang="([^"]+)"/g)].map((m) => m[1])
      expect(langs.filter((l) => l !== 'x-default').sort()).toEqual(['en', 'fa'])
    }
    for (const lang of ['ar', 'tg'])
      expect((await request.get(`/${lang}${path}`)).status(), `/${lang}${path}`).toBe(404)
  }
  const paths = await allSitemapPaths(request)
  expect(
    paths.filter((p) =>
      /isfahan|esfahan|mashhad|shiraz|tabriz|rasht|ahvaz|kerman|dushanbe/i.test(p),
    ),
  ).toEqual([])
})

// ================================================================ MK-63

test('MK-63: only the two questions pages carry FAQPage, one each; no built page in any language claims a review or a rating', () => {
  const faq = pages()
    .map((p) => ({
      file: p.file,
      count: ldJson(p.html)
        .flatMap((d) => values(d, '@type'))
        .filter((t) => t === 'FAQPage').length,
    }))
    .filter((p) => p.count > 0)
  // The states of the online services have their own copies of the same two pages.
  for (const { file, count } of faq) {
    expect(file).toMatch(/^(_state\/\w+\/)?(en\/)?questions\/index\.html$/)
    expect(count, file).toBe(1)
  }
  expect(faq.map((p) => p.file)).toEqual(
    expect.arrayContaining(['questions/index.html', 'en/questions/index.html']),
  )
  expect(
    pages()
      .filter((p) => /aggregateRating|reviewRating|"Review"/.test(p.html))
      .map((p) => p.file),
  ).toEqual([])
})

for (const lang of ['fa', 'en'] as const) {
  test(`MK-63 (${lang}): every question and answer of the FAQPage equals the visible one, in order`, async ({
    page,
  }) => {
    await page.setViewportSize(PHONE)
    await page.goto(`${pre(lang)}/questions/`)
    interface Question {
      name: string
      acceptedAnswer: { text: string }
    }
    const data = await page
      .locator('script[type="application/ld+json"]')
      .evaluateAll((all) => all.map((s) => s.textContent))
    const questions = data
      .flatMap((d) => {
        const json = JSON.parse(d) as { '@graph'?: unknown[] }
        return (json['@graph'] ?? [json]) as {
          '@type': string | string[]
          mainEntity?: Question[]
        }[]
      })
      .filter((n) => [n['@type']].flat().includes('FAQPage'))
      .flatMap((n) => n.mainEntity ?? [])
    const shown = await page
      .getByRole('main')
      .locator('details')
      .filter({ has: page.locator('summary').getByRole('heading') })
      .evaluateAll((all) =>
        all.map((d) => ({
          question: d.querySelector('summary')?.textContent ?? '',
          answer: [...d.childNodes]
            .filter((n) => n.nodeName !== 'SUMMARY')
            .map((n) => n.textContent ?? '')
            .join(' '),
        })),
      )
    const same = (s: string) => plain(s).replace(/\s/g, '')
    expect(questions.length).toBeGreaterThan(5)
    expect(shown.map((q) => same(q.question))).toEqual(questions.map((q) => same(q.name)))
    expect(shown.map((q) => same(q.answer))).toEqual(
      questions.map((q) => same(q.acceptedAnswer.text)),
    )
  })
}

const HIS_OFFICE: Record<AllLang, string> = {
  fa: 'مطب دکتر احمدعلی فردوسی',
  en: 'Office of Dr Ahmadali Ferdousi',
  ar: AR.hisOffice,
  tg: 'Кабинети Духтур Аҳмадалӣ Фирдавсӣ',
}

for (const lang of ALL_LANGS) {
  test(`MK-63, MK-68 (${lang}): the home page still describes one Physician and one MedicalClinic, named with the form that has his name; so does the office page's title`, async ({
    page,
  }) => {
    await page.goto(`/${lang}/`)
    const nodes = (
      await page
        .locator('script[type="application/ld+json"]')
        .evaluateAll((all) => all.map((s) => s.textContent))
    ).flatMap((d) => {
      const json = JSON.parse(d) as { '@graph'?: unknown[] }
      return (json['@graph'] ?? [json]) as { '@type': string; name?: string }[]
    })
    const of = (type: string) => nodes.filter((n) => n['@type'] === type)
    expect(of('Physician')).toHaveLength(1)
    expect(of('MedicalClinic').map((n) => n.name)).toEqual([HIS_OFFICE[lang]])
    await page.goto(`${pre(lang)}/office/`)
    expect((await page.title()).split(' | ')[0]).toBe(HIS_OFFICE[lang])
  })
}

// ================================================================ MK-68

/** content/check-content.py, PLACE_BAN: the refused second words for the office; the Dushanbe
 *  hospital's configured name is the one exception (PLACE_OK). */
const PLACE = [
  /کلینیک|درمانگاه|دفتر (?:دکتر|پزشک)/,
  AR.place,
  /\b(?:poly)?clinics?\b|\bmedical cent(?:re|er)\b|\bconsulting rooms?\b|\b(?:his|the doctor's) (?:practice|surgery)\b/i,
  /клиник|дармонгоҳ|матаб/i,
]
const HOSPITAL = [
  'کلینیک بین‌المللی ابن سینا',
  'Ibn Sina International Clinic',
  AR.hospital,
  'Клиникаи байналмилалии Ибни Сино',
]

test('MK-68: no built page, title, description, alternative text or structured-data name in any language calls the place by a second word', () => {
  for (const word of PLACE) expect(hits(word, HOSPITAL), String(word)).toEqual([])
})

// The signed-in portal's header (design spec, "Portal header"); the sign-in pages have the name
// alone, as account.*.html draws them. Under 480 px the header drops the first word, so desktop.
test.describe('the portal', () => {
  test.use(visitor())

  for (const lang of ['fa', 'en'] as const) {
    test(`MK-68 (${lang}): the signed-in portal's header uses the form with his name`, async ({
      page,
    }) => {
      await page.setViewportSize(DESKTOP)
      await uiSignIn(page, SEEDED.assistant, SEED_PASSWORD, pre(lang))
      await expect(page.getByRole('banner')).toContainText(HIS_OFFICE[lang])
    })
  }
})
