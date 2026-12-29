// cr-11-T87: the about page, one account of his life and work (R11, BA-131, BA-152 to BA-156, MK-78,
// MK-97 to MK-100, DS-176 to DS-184), rendered from the real configuration, and its head and
// structured data from a build.
import { mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Lang, SiteConfig } from '@clinic/shared'
import { lengthOf, paths } from '@clinic/shared'
import { PRODUCT_ROOT, testConfig, writeConfig } from '@clinic/shared/fixtures'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { buildSite } from '../src/build/build.js'
import { readAreas } from '../src/build/content.js'
import { PAGE_TEXT, structuredData } from '../src/build/seo.js'
import { digits } from '../src/format.js'
import { dict } from '../src/i18n/index.js'
import { places } from '../src/i18n/places.js'
import type { ImageSet } from '../src/images/pipeline.js'
import { AboutPage } from '../src/pages/about.js'
import { sampleFixtureContent } from './support/content-fixture.js'

const LANGS: readonly Lang[] = ['fa', 'en', 'ar', 'tg']
const CONTENT = sampleFixtureContent()
const sample = testConfig('sample')
const image = (name: string): ImageSet => ({
  name,
  src: `/assets/${name}.jpg`,
  srcset: `/assets/${name}.jpg 480w`,
  sizes: '100vw',
  width: 480,
  height: 600,
  sources: [],
  files: [],
  preload: { type: 'image/avif', imagesrcset: '', imagesizes: '' },
})
const IMAGES = new Map(['portrait', 'theatre', 'exam', 'cliff'].map((n) => [n, image(n)]))

function render(config: SiteConfig, lang: Lang, images = IMAGES): string {
  const areas = readAreas(CONTENT, config, lang)
  return renderToStaticMarkup(
    createElement(AboutPage, { ctx: { config, lang, areas, articles: [], images } }),
  )
}
const main = (html: string) => html.slice(html.indexOf('<main'), html.indexOf('</main>'))
/** Between the page's head and the booking card. */
const account = (html: string) =>
  main(html).slice(
    main(html).indexOf('class="wrap life"'),
    main(html).indexOf('<aside class="visit'),
  )
const text = (html: string) =>
  html
    .replace(/<[^>]+>/g, '')
    .replace(/&#x27;/g, "'")
    .replace(/&amp;/g, '&')
const at = (year: number) => {
  vi.stubEnv('FAKE_NOW', `${String(year)}-07-01T08:00:00Z`)
}
/** The number in Latin, Persian and Arabic digits. */
const anyDigits = (n: number) =>
  [digits(String(n), 'en'), digits(String(n), 'fa')].concat(
    String(n).replace(/\d/g, (d) => String.fromCodePoint(0x660 + Number(d))),
  )

afterEach(() => {
  vi.unstubAllEnvs()
})

describe('the account (BA-152, MK-78, DS-176)', () => {
  it('has the five configured paragraphs in order, one heading, the profile line and then the card, in four languages', () => {
    at(2026)
    for (const lang of LANGS) {
      const html = render(sample, lang)
      const part = account(html)
      const { account: a, personal_note } = sample.doctor
      const words = [a.lead, a.isfahan, a.tehran, a.travel, a.view].map((p) =>
        (p?.[lang] ?? '').replace('{years}', digits('45', lang)),
      )
      const paragraphs = [...part.matchAll(/<p[^>]*>(.*?)<\/p>/g)].map((m) => text(m[1] ?? ''))
      expect(paragraphs.slice(0, 6), lang).toEqual([...words, personal_note[lang]])
      expect(paragraphs, lang).toHaveLength(7) // and the profile line
      expect([...part.matchAll(/<h[1-6][^>]*>([^<]*)/g)].map((m) => m[1])).toEqual([
        places(lang).about.outside,
      ])
      expect(part).not.toMatch(/<(ul|ol|dl|table|svg class="sketch)/)
      expect(main(html).match(/<h1/g)).toHaveLength(1)
      expect(main(html).match(/<h2/g)).toHaveLength(2)
      expect(main(html)).toContain(`${dict(lang).reading.visitHeading}</h2>`)
    }
  })

  it('BA-154, cr-11-76: no link to an area or the office before the card; menu and footer still have them', () => {
    for (const lang of LANGS) {
      const html = render(sample, lang)
      const links = [...account(html).matchAll(/href="([^"]+)"/g)].map((m) => m[1] ?? '')
      expect(links.filter((l) => l.startsWith('/'))).toEqual([])
      const around = html.replace(main(html), '')
      for (const area of sample.areas.list) {
        const link = `href="${paths.area(lang, area.id)}"`
        expect(around.split(link).length - 1, `${lang} ${area.id}`).toBeGreaterThanOrEqual(2)
      }
      const footer = html.slice(html.indexOf('<footer'))
      expect(footer).toContain(`href="${paths.office(lang)}"`)
      expect(footer).toContain(places(lang).about.officeLink)
    }
  })

  it("MK-78, BA-131, BA-152: the retired headings, the county hospital and words of praise are on no language's page", () => {
    // Letters and spaces as they stood; the check of content/ does not read the built pages.
    const retired: Record<Lang, string[]> = {
      fa: [
        'سمت‌ها',
        'آموزش<',
        'چند خط دربارهٔ دکتر',
        'چه چیزهایی را جراحی می‌کند',
        'کجا بیمار می‌بیند',
        'یکی از شهرستان‌های استان اصفهان',
        'معتبر',
        'باتجربه',
        'برجسته',
        'بهترین',
      ],
      en: [
        'Positions',
        'Training<',
        'A few lines about him',
        'Operations he performs',
        'Where he sees patients',
        'county',
        'respected',
        'renowned',
        'trusted',
        'experienced',
        'leading',
        ' best',
      ],
      ar: [
        'المناصب',
        'بضعة أسطر عنه',
        'ما \u064Aجر\u064Aه من عمل\u064Aات',
        'أ\u064Aن \u064Aستقبل المرضى',
        'الأفضل',
      ],
      tg: [
        'Вазифаҳо',
        'Чанд сатр дар бораи ӯ',
        'Ӯ чӣ ҷарроҳӣ мекунад',
        'Беморонро дар куҷо',
        'беҳтарин',
      ],
    }
    for (const variant of ['sample', 'filled'] as const)
      for (const lang of LANGS)
        for (const word of retired[lang])
          expect(main(render(testConfig(variant), lang)), `${lang} ${word}`).not.toContain(word)
  })

  it('BA-131: the Persian page names Dushanbe in one sentence; the Persian name inside the Arabic text carries its lang', () => {
    expect(main(render(sample, 'fa')).split('دوشنبه، پایتخت').length - 1).toBe(1)
    expect(main(render(sample, 'ar'))).toContain('<span lang="fa">نگاه</span>')
  })

  it('M5: a paragraph that is null leaves no gap, and the council number and publications are one plain line each before the profile line', () => {
    const cut = {
      ...sample,
      doctor: { ...sample.doctor, account: { ...sample.doctor.account, travel: null } },
    }
    expect(account(render(cut, 'en'))).not.toContain('life__p--c')
    for (const lang of LANGS)
      expect(render(sample, lang)).not.toContain(places(lang).about.councilNumber(''))
    const filled = account(render(testConfig('filled'), 'fa'))
    expect(filled).toMatch(
      /<\/figure><div class="life__end"><p>شمارهٔ نظام پزشکی: ۰۰۰۰۰<\/p><p>مقاله‌ها: مقالهٔ نمونه، ۱۳۸۹؛ مقالهٔ نمونه، ۱۳۹۲<\/p><p class="social">/,
    )
    expect(account(render(testConfig('filled'), 'en'))).toContain(
      '<p>Medical Council number: 00000</p>',
    )
  })
})

describe('the head (BA-152, MK-99, DS-182)', () => {
  it('the h1 is the name alone; under it the configured titles, split only between the two, then the other spelling', () => {
    for (const lang of LANGS) {
      const html = main(render(sample, lang))
      expect(html).toContain(`<h1>${sample.doctor.name[lang]}</h1>`)
      const titles = /<p class="phead__titles">(.*?)<\/p>/.exec(html)?.[1] ?? ''
      expect(text(titles), lang).toBe(sample.doctor.fellowship_line?.[lang])
      expect(titles.match(/class="phead__dot"/g)).toHaveLength(1)
      expect(html).not.toContain(sample.doctor.role[lang])
      expect(html).toContain(
        `<p class="phead__also">${places(lang).about.alsoWritten} <span lang="en" dir="ltr">${sample.doctor.other_spellings.join(', ')}</span></p>`,
      )
    }
  })

  it('MK-99: another line in the configuration changes the page; one title has no dot; none leaves no line', () => {
    const line = (value: string | null) => {
      const text4 = value === null ? null : { fa: value, en: value, ar: value, tg: value }
      return main(render({ ...sample, doctor: { ...sample.doctor, fellowship_line: text4 } }, 'en'))
    }
    expect(line('A · B')).toContain(
      '<span>A</span> <span><span class="phead__dot">· </span>B</span>',
    )
    expect(line('A')).not.toContain('phead__dot')
    expect(line(null)).not.toContain('phead__titles')
  })
})

describe('the photographs (BA-156, MK-98, DS-178)', () => {
  it('the portrait, the operation after the Tehran paragraph and the cliff after "Away from work": each once, lazy but the portrait, sized, no caption; the examination nowhere', () => {
    for (const lang of LANGS) {
      const html = main(render(sample, lang))
      const imgs = [...html.matchAll(/<img [^>]*>/g)].map((m) => m[0])
      expect(imgs.map((i) => /src="\/assets\/(\w+)/.exec(i)?.[1])).toEqual([
        'portrait',
        'theatre',
        'cliff',
      ])
      expect(imgs.map((i) => i.includes('loading="lazy"'))).toEqual([false, true, true])
      for (const img of imgs) expect(img).toMatch(/width="\d+" height="\d+"/)
      expect(imgs[2]).toContain(`alt="${places(lang).about.cliffAlt(sample.doctor.name[lang])}"`)
      expect(html).not.toContain('<figcaption')
      expect(html).toMatch(/life__p--b">(?:(?!<\/p>).)*<\/p><figure class="plate plate--theatre">/)
      expect(html).toMatch(/<\/section><figure class="plate plate--cliff">/)
    }
  })

  it('without the files there is no figure and no empty box', () => {
    expect(render(sample, 'en', new Map())).not.toContain('<figure')
  })
})

describe('his years in medicine (BA-153, MK-97)', () => {
  const since = (year: number): SiteConfig => ({
    ...sample,
    doctor: { ...sample.doctor, medicine_since: year },
  })
  it('45 in 2026, 50 from 2030, 35 in 2026 with the start year 1990: in the page and in the description', () => {
    for (const [year, config, years] of [
      [2026, sample, '45'],
      [2029, sample, '45'],
      [2030, sample, '50'],
      [2026, since(1990), '35'],
    ] as const) {
      at(year)
      for (const lang of LANGS) {
        const lead = /class="life__lead">(.*?)<\/p>/.exec(render(config, lang))?.[1] ?? ''
        const n = digits(years, lang)
        expect(lead, `${lang} ${String(year)}`).toContain(
          {
            fa: `بیش از ${n} سال`,
            en: `more than ${n} years`,
            ar: `أ\u0643ثر من ${n} عام`,
            tg: `беш аз ${n} сол`,
          }[lang],
        )
        expect(lead).not.toMatch(/[{}]/)
      }
    }
  })

  it('the first paragraph opens with his standing as a surgeon', () => {
    const opens = {
      fa: 'جراح چشم',
      en: 'is an eye surgeon',
      ar: 'جرّاح ع\u064Aون',
      tg: 'ҷарроҳи чашм',
    }
    for (const lang of LANGS) {
      const [first = ''] = (sample.doctor.account.lead?.[lang] ?? '').split('. ')
      expect(first).toContain(opens[lang])
    }
  })
})

describe('the built page', () => {
  let dir = ''
  beforeAll(async () => {
    vi.stubEnv('FAKE_NOW', '2030-02-01T08:00:00Z')
    dir = mkdtempSync(join(tmpdir(), 'web-about-'))
    await buildSite({
      productRoot: PRODUCT_ROOT,
      configPath: writeConfig(mkdtempSync(join(tmpdir(), 'web-about-c-')), 'sample'),
      outDir: dir,
      states: false,
      contentDir: CONTENT,
      images: () => [],
    })
  }, 300_000)

  it('BA-153: built in 2030 page and description say 50; the start year and his age then are nowhere, in any digits; the birth year is once', () => {
    for (const lang of LANGS) {
      const html = readFileSync(join(dir, 'public', paths.about(lang), 'index.html'), 'utf8')
      const words = html.replace(/<style>[\s\S]*?<\/style>/, '').replace(/<svg[\s\S]*?<\/svg>/g, '')
      for (const n of [...anyDigits(1979), ...anyDigits(1358)]) expect(words, lang).not.toContain(n)
      expect(words).not.toMatch(/بیست‌ساله|twenty|عشر\u064Aن|бистсола/i)
      const n = digits('50', lang)
      expect(/<meta name="description" content="([^"]*)"/.exec(html)?.[1], lang).toContain(n)
      expect(/<meta property="og:description" content="([^"]*)"/.exec(html)?.[1], lang).toContain(n)
      const birth = digits(lang === 'fa' ? '1338' : '1959', lang)
      expect(words.split(birth).length - 1, lang).toBe(1)
    }
  })

  it('MK-97, MK-78: marketing’s title and description, 160 characters or less with the office line', () => {
    const title = {
      ar: 'جرّاح ع\u064Aون ف\u064A طهران، إ\u064Aران',
      tg: 'Ҷарроҳи чашм дар Теҳрон, Эрон',
    }
    for (const lang of LANGS) {
      const html = readFileSync(join(dir, 'public', paths.about(lang), 'index.html'), 'utf8')
      const description = /<meta name="description" content="([^"]*)"/.exec(html)?.[1] ?? ''
      const name = sample.doctor.name[lang]
      expect(description).toContain(PAGE_TEXT[lang].aboutDescription(name, digits('50', lang)))
      expect(lengthOf(description), `${lang}: ${description}`).toBeLessThanOrEqual(160)
      if (lang === 'ar' || lang === 'tg') expect(html).toContain(`| ${title[lang]}</title>`)
    }
  })

  it('BA-131: Physician has the one hospital of now and the areas by name, and no alumniOf', () => {
    for (const lang of LANGS) {
      const areas = readAreas(CONTENT, sample, lang).map(({ id, name }) => ({ id, name }))
      const [doctor] = structuredData(sample, lang, null, areas)
      expect(doctor?.hospitalAffiliation).toEqual({
        '@type': 'Hospital',
        name: sample.doctor.hospital_now?.[lang],
      })
      expect(doctor?.knowsAbout).toEqual(areas.map((a) => a.name))
      expect(JSON.stringify(doctor)).not.toMatch(/alumniOf|1979/)
      const html = readFileSync(join(dir, 'public', paths.about(lang), 'index.html'), 'utf8')
      expect(html).toContain('"hospitalAffiliation"')
      const bare = { ...sample, doctor: { ...sample.doctor, hospital_now: null } }
      expect(structuredData(bare, lang)[0]).not.toHaveProperty('hospitalAffiliation')
    }
  })
})
