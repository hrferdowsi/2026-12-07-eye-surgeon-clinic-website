// W8: found on the web (criterion 8; R18, R18a, R11, R14). The whole built site with the
// fixture content, `sample` and `filled`; the renderer's pages from the gallery states; the two
// committed sharing images against their template.
import { existsSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { ALL_LANGS, loadConfig, paths, type Lang, type SiteConfig } from '@clinic/shared'
import { PRODUCT_ROOT, testConfig, writeConfig } from '@clinic/shared/fixtures'
import sharp from 'sharp'
import { beforeAll, describe, expect, it } from 'vitest'
import { buildSite, type BuildResult } from '../src/build/build.js'
import { jsonLdText, structuredData } from '../src/build/seo.js'
import { SHARE_LIMIT, shareHtml, templateHash } from '../src/build/share.js'
import { formatDay } from '../src/format.js'
import { loadContent } from '../src/content/loader.js'
import { galleryStates } from '../src/fixtures/states.js'
import { THEATRE } from '../src/images/manifest.js'
import { createRenderer } from '../src/renderer.js'
import { fixtureContent } from './support/content-fixture.js'

const tmp = () => mkdtempSync(join(tmpdir(), 'web-seo-'))

interface Built {
  outDir: string
  result: BuildResult
  config: SiteConfig
  html: (path: string) => string
}
const built = {} as Record<'sample' | 'filled', Built>
const contentDir = {} as Record<'sample' | 'filled', string>

beforeAll(async () => {
  for (const variant of ['sample', 'filled'] as const) {
    const outDir = tmp()
    contentDir[variant] = fixtureContent(join(tmp(), 'content'))
    const result = await buildSite({
      productRoot: PRODUCT_ROOT,
      configPath: writeConfig(tmp(), variant),
      outDir,
      contentDir: contentDir[variant],
      images: () => [THEATRE],
    })
    built[variant] = {
      outDir,
      result,
      config: testConfig(variant),
      html: (path) => readFileSync(join(outDir, 'public', path, 'index.html'), 'utf8'),
    }
  }
  // Several whole builds: 60 s timed out under a full parallel run (cr-8 cycle 14).
}, 300_000)

const attr = (html: string, re: RegExp) => re.exec(html)?.[1] ?? null
const head = (html: string) => html.slice(0, html.indexOf('</head>'))
const titleOf = (html: string) => attr(html, /<title>([^<]*)<\/title>/)
const descriptionOf = (html: string) => attr(html, /<meta name="description" content="([^"]*)"/)
const canonicalOf = (html: string) => attr(html, /<link rel="canonical" href="([^"]*)"/)
const hreflang = (html: string, lang: string) =>
  attr(html, new RegExp(`<link rel="alternate" hrefLang="${lang}" href="([^"]*)"`))
const jsonLd = (html: string): unknown[] =>
  [...html.matchAll(/<script type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/g)].map(
    (m) => JSON.parse(m[1] ?? '') as unknown,
  )
const pagesOf = (b: Built) => b.result.manifest.pages
/** The page types built in four languages (contract cr-2, "Key pages"). */
const KEY_TYPES = new Set(['home', 'about', 'office', 'area', 'abroad', 'privacy'])
const alternatesOf = (html: string) =>
  new Map(
    [...head(html).matchAll(/<link rel="alternate" hrefLang="([^"]+)" href="([^"]*)"/g)].map(
      (m) => [m[1] ?? '', m[2] ?? ''] as const,
    ),
  )

describe('found on the web', () => {
  it('criterion 8: every title and every description is unique within its language', () => {
    for (const b of Object.values(built))
      for (const lang of ALL_LANGS) {
        const pages = pagesOf(b).filter((p) => p.lang === lang)
        expect(pages.length).toBeGreaterThan(8)
        const titles = pages.map((p) => titleOf(b.html(p.path)))
        const descriptions = pages.map((p) => descriptionOf(b.html(p.path)))
        expect(titles.every((t) => t !== null && t !== '')).toBe(true)
        expect(
          descriptions.every((d) => d !== null && d !== ''),
          lang,
        ).toBe(true)
        expect(new Set(titles).size, `${lang} titles`).toBe(titles.length)
        expect(new Set(descriptions).size, `${lang} descriptions`).toBe(descriptions.length)
      }
  })

  it("criterion 8, BA-7, MK-8: canonicals are absolute; each page's hreflang lists exactly its built languages plus x-default, and each points back", () => {
    const b = built.sample
    const site = b.config.site.url.replace(/\/$/, '')
    const byPath = new Map(pagesOf(b).map((p) => [p.path, p]))
    for (const p of pagesOf(b)) {
      const html = b.html(p.path)
      expect(canonicalOf(html), p.path).toBe(`${site}${p.path}`)
      const links = alternatesOf(html)
      const langs = KEY_TYPES.has(p.type) ? ALL_LANGS : (['fa', 'en'] as const)
      expect([...links.keys()], p.path).toEqual([...langs, 'x-default'])
      expect(links.get(p.lang)).toBe(`${site}${p.path}`)
      for (const l of langs) {
        const path = (links.get(l) ?? '').slice(site.length)
        expect(byPath.get(path)?.lang, `${p.path} -> ${l}`).toBe(l)
        expect(hreflang(b.html(path), p.lang), `${path} back to ${p.path}`).toBe(`${site}${p.path}`)
      }
      // (cr-4-7, MK-22) x-default is the English version; every page here has one.
      expect(links.get('x-default'), p.path).toBe(links.get('en'))
      expect(attr(html, /<meta property="og:url" content="([^"]*)"/)).toBe(`${site}${p.path}`)
    }
  })

  it('BA-5, BA-7: Arabic and Tajik pages are the key pages only: no topic, article, questions or index page under /ar/ or /tg/', () => {
    const b = built.sample
    for (const lang of ['ar', 'tg'] as const) {
      const types = new Set(
        pagesOf(b)
          .filter((p) => p.lang === lang)
          .map((p) => p.type),
      )
      expect([...types].sort(), lang).toEqual([
        'about',
        'abroad',
        'area',
        'home',
        'office',
        'privacy',
      ])
      for (const p of pagesOf(b).filter((x) => x.lang === lang)) {
        expect(p.path.startsWith(`/${lang}/`)).toBe(true)
        const html = b.html(p.path)
        expect(html).toContain(`<html lang="${lang}" dir="${lang === 'ar' ? 'rtl' : 'ltr'}">`)
      }
    }
  })

  it('BA-7, MK-8: the sitemap lists every Arabic and Tajik key page, each with its four languages and x-default, and no other ar or tg address', () => {
    const b = built.sample
    const site = b.config.site.url.replace(/\/$/, '')
    const xml = readFileSync(join(b.outDir, 'public', 'sitemap.xml'), 'utf8')
    const urls = [...xml.matchAll(/<url>([\s\S]*?)<\/url>/g)].map((m) => m[1] ?? '')
    const keyPaths = (lang: Lang) =>
      [
        paths.home(lang),
        paths.about(lang),
        paths.office(lang),
        paths.abroad(lang),
        paths.privacy(lang),
        ...b.config.areas.list.map((a) => paths.area(lang, a.id)),
      ].sort()
    for (const lang of ['ar', 'tg'] as const) {
      const locs = urls
        .map((u) => /<loc>([^<]+)<\/loc>/.exec(u)?.[1] ?? '')
        .filter((l) => l.startsWith(`${site}/${lang}/`))
        .map((l) => l.slice(site.length))
      expect(locs.sort(), lang).toEqual(keyPaths(lang))
    }
    const arHome = urls.find((u) => u.includes(`<loc>${site}/ar/</loc>`)) ?? ''
    for (const l of [...ALL_LANGS, 'x-default']) expect(arHome, l).toContain(`hreflang="${l}"`)
    const topic = urls.find((u) => u.includes('/strabismus/children/</loc>')) ?? ''
    expect(topic).toContain('hreflang="en"')
    expect(topic).not.toMatch(/hreflang="(ar|tg)"/)
    // (cr-4-7, MK-22) In the sitemap too, x-default names the English version.
    for (const u of urls) {
      const en = /hreflang="en" href="([^"]+)"/.exec(u)?.[1]
      const fa = /hreflang="fa" href="([^"]+)"/.exec(u)?.[1]
      expect(/hreflang="x-default" href="([^"]+)"/.exec(u)?.[1], u.slice(0, 80)).toBe(en ?? fa)
    }
  })

  it('R18: sharing tags give the title, description and the image of the page’s language on the site’s origin', () => {
    const b = built.sample
    const site = b.config.site.url.replace(/\/$/, '')
    for (const lang of ['fa', 'en'] as const) {
      const html = b.html(lang === 'fa' ? '/' : '/en/')
      const image = attr(html, /<meta property="og:image" content="([^"]*)"/) ?? ''
      expect(image).toBe(`${site}${b.result.manifest.assets[`share-${lang}.png`] ?? 'none'}`)
      expect(attr(html, /<meta property="og:title" content="([^"]*)"/)).toBe(titleOf(html))
      expect(attr(html, /<meta property="og:description" content="([^"]*)"/)).toBe(
        descriptionOf(html),
      )
    }
  })

  it('cr-2-seo-p1-1: the four home descriptions are marketing’s sentences and the office line, 160 characters or less (fa and en exempt, cr-9-5)', () => {
    // marketing-plan section 3, "Length"; content/messages.md, cr-2, "descriptions: home".
    // (cr-4-T2, standards 13a) The name is read from the configuration, as the page reads it.
    const name = built.sample.config.doctor.name
    const expected: Record<Lang, string> = {
      fa: `${name.fa}، جراح و فوق‌تخصص چشم: جراحی چشم، پلک و حدقه، فوق‌تخصص استرابیسم و جراح لیزیک و کاتاراکت. نوبت مطب را همین‌جا بگیرید. مطب: تهران، خیابان شریعتی، بین ظفر و میرداماد.`,
      en: `${name.en}, ophthalmic surgeon and oculoplastic specialist: eye, eyelid and eye socket surgery; strabismus subspecialist; LASIK and cataract surgeon. Book a visit here. Office: Shariati St, Tehran, Iran.`,
      ar: `${name.ar}، جرّاح عيون، اختصاص دقيق في جراحة الجفون ومحجر العين. احجز موعدًا هنا. العيادة: طهران، شارع شريعتي، إيران.`,
      tg: `${name.tg}, ҷарроҳи чашм, мутахассиси ҷарроҳии пилк ва косаи чашм. Ба қабул дар ин ҷо сабт шавед. Кабинет: Теҳрон, хиёбони Шариатӣ, Эрон.`,
    }
    for (const b of Object.values(built))
      for (const lang of ALL_LANGS) {
        const html = b.html(paths.home(lang))
        const description = descriptionOf(html) ?? ''
        expect(description, lang).toBe(expected[lang])
        // cr-9-5: the Persian and English home descriptions carry the doctor's own words
        // (strabismus subspecialist, LASIK and cataract surgeon); they are never cut to fit,
        // so the 160-character limit applies to Arabic and Tajik only.
        if (lang !== 'fa' && lang !== 'en')
          expect(description.length, lang).toBeLessThanOrEqual(160)
        expect(attr(html, /<meta property="og:description" content="([^"]*)"/), lang).toBe(
          description,
        )
      }
  })

  it('cr-2-seo-p1-2: every Arabic and Tajik sitemap page shares the English image, 1200 by 630, with its English alt and the large card, as /en/ does', () => {
    const b = built.sample
    const site = b.config.site.url.replace(/\/$/, '')
    const tags = (html: string) => ({
      image: attr(html, /<meta property="og:image" content="([^"]*)"/),
      width: attr(html, /<meta property="og:image:width" content="([^"]*)"/),
      height: attr(html, /<meta property="og:image:height" content="([^"]*)"/),
      alt: attr(html, /<meta property="og:image:alt" content="([^"]*)"/),
      card: attr(html, /<meta name="twitter:card" content="([^"]*)"/),
    })
    const en = tags(b.html('/en/'))
    expect(en).toEqual({
      image: `${site}${b.result.manifest.assets['share-en.png'] ?? 'none'}`,
      width: '1200',
      height: '630',
      alt: `${b.config.doctor.name.en}, ${b.config.doctor.role.en}`,
      card: 'summary_large_image',
    })
    const pages = pagesOf(b).filter((p) => p.lang === 'ar' || p.lang === 'tg')
    // Two languages, each with home, about, office, abroad, privacy and one page per configured
    // area (six since cr-6-4).
    expect(pages).toHaveLength(2 * (5 + b.config.areas.list.length))
    for (const p of pages) expect(tags(b.html(p.path)), p.path).toEqual(en)
    // The English file is served from the build output.
    expect(existsSync(join(b.outDir, 'public', en.image?.slice(site.length) ?? 'none'))).toBe(true)
  })

  it('criterion 8: the sitemap lists every public page in both languages and no outcome, gallery or staff path', () => {
    const b = built.sample
    const site = b.config.site.url.replace(/\/$/, '')
    const xml = readFileSync(join(b.outDir, 'public', 'sitemap.xml'), 'utf8')
    const locs = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1])
    const expected = pagesOf(b).map((p) => `${site}${p.path}`)
    expect([...locs].sort()).toEqual([...expected].sort())
    for (const type of ['home', 'about', 'office', 'area', 'topic', 'article', 'abroad'])
      for (const lang of ['fa', 'en'])
        expect(
          pagesOf(b).some((p) => p.type === type && p.lang === lang),
          `${type} ${lang}`,
        ).toBe(true)
    expect(xml).not.toMatch(/\/(staff|_gallery|_test|booking|request|check)\//)
    expect(xml).toContain('hreflang="x-default"')
    const robots = readFileSync(join(b.outDir, 'public', 'robots.txt'), 'utf8')
    expect(robots).toContain(`Sitemap: ${site}/sitemap.xml`)
    expect(robots).not.toMatch(/booking|request|check|staff/)
  })

  it('R18, R11, R14, seo-1: the JSON-LD on home, about and office parses and holds address, hours, the one office number, Ophthalmology, the configured coordinates and the other spellings', () => {
    const b = built.sample
    const o = b.config.office
    for (const path of ['/', '/about/', '/office/', '/en/', '/en/about/', '/en/office/']) {
      const [data] = jsonLd(b.html(path)) as [{ '@graph': Record<string, unknown>[] }]
      const graph = data['@graph']
      const doctor = graph.find((g) => g['@type'] === 'Physician')
      const clinic = graph.find((g) => g['@type'] === 'MedicalClinic')
      expect(doctor, path).toBeDefined()
      expect(clinic, path).toBeDefined()
      expect(doctor?.alternateName).toEqual(expect.arrayContaining(b.config.doctor.other_spellings))
      expect(doctor?.medicalSpecialty).toBe('https://schema.org/Ophthalmology')
      expect(doctor?.description).toBe(b.config.doctor.role[path.startsWith('/en/') ? 'en' : 'fa'])
      // cr-1-8: one telephone, the office's, wherever the graph names one
      const phones = new Set(
        JSON.stringify(data)
          .match(/"telephone":(\[[^\]]*\]|"[^"]*")/g)
          ?.map((m) => JSON.parse(m.slice('"telephone":'.length)) as unknown),
      )
      expect([...phones]).toEqual([o.phone])
      for (const g of [doctor, clinic]) {
        expect(g?.geo).toEqual({
          '@type': 'GeoCoordinates',
          latitude: o.coordinates.lat,
          longitude: o.coordinates.lng,
        })
        const address = g?.address as { streetAddress: string }
        expect(Object.values(o.postal.street)).toContain(address.streetAddress)
        expect(g?.openingHoursSpecification).toEqual([
          expect.objectContaining({
            dayOfWeek: ['Saturday', 'Monday', 'Wednesday'],
            opens: b.config.hours.opens,
            closes: b.config.hours.closes,
          }),
        ])
      }
    }
    for (const p of pagesOf(b)) {
      const html = b.html(p.path)
      if (!['home', 'about', 'office'].includes(p.type))
        expect(html, p.path).not.toMatch(/"Physician"|"MedicalClinic"/)
      expect(html).not.toMatch(/AggregateRating|"Review"/)
    }
  })

  it('seo-2: the address in its parts, hasMap the Google link, sameAs as configured, one @id per entity in both languages, inLanguage on each page', () => {
    for (const variant of ['sample', 'filled'] as const) {
      const b = built[variant]
      const o = b.config.office
      const site = b.config.site.url.replace(/\/$/, '')
      for (const path of ['/', '/about/', '/office/', '/en/', '/en/about/', '/en/office/']) {
        const lang = path.startsWith('/en/') ? 'en' : 'fa'
        const [data] = jsonLd(b.html(path)) as [{ '@graph': Record<string, unknown>[] }]
        const graph = data['@graph']
        const byType = (t: string) => graph.find((g) => g['@type'] === t)
        const doctor = byType('Physician')
        const clinic = byType('MedicalClinic')
        expect(doctor?.['@id'], path).toBe(`${site}/#doctor`)
        expect(clinic?.['@id'], path).toBe(`${site}/#office`)
        for (const g of [doctor, clinic])
          expect(g?.address, path).toEqual({
            '@type': 'PostalAddress',
            streetAddress: o.postal.street[lang],
            addressLocality: o.postal.locality[lang],
            ...(o.postal.region === undefined ? {} : { addressRegion: o.postal.region[lang] }),
            ...(o.postal.postal_code === undefined ? {} : { postalCode: o.postal.postal_code }),
            addressCountry: o.postal.country,
          })
        expect(o.postal.country).toBe('IR')
        expect(clinic?.hasMap).toBe(o.map_links.google)
        expect(doctor?.sameAs ?? []).toEqual(b.config.sameAs)
        expect(JSON.stringify(data)).not.toContain('REPLACE-ME')
        expect(
          (doctor?.openingHoursSpecification as { closes: string }[] | undefined)?.[0]?.closes,
        ).toBe(b.config.hours.closes)
        const page = byType('WebPage')
        expect(page?.inLanguage, path).toBe(lang)
        expect(page?.url, path).toBe(`${site}${path}`)
      }
    }
    // the sample's Instagram address is confirmed, its LinkedIn the placeholder
    expect(built.sample.config.sameAs).toEqual(['https://www.instagram.com/ahmadaliferdosi/'])
  })

  it('seo-2: the doctor carries the served portrait as image, and no sameAs when none is configured', () => {
    const config = { ...testConfig('sample'), sameAs: [] }
    const [doctor] = structuredData(config, 'fa', '/assets/portrait.jpg')
    expect(doctor?.image).toBe(`${config.site.url.replace(/\/$/, '')}/assets/portrait.jpg`)
    expect(doctor).not.toHaveProperty('sameAs')
  })

  it('cr-9-1: postalCode and addressRegion in the address when configured, in the page language; absent otherwise', () => {
    const base = testConfig('sample')
    const bare = {
      ...base,
      office: {
        ...base.office,
        postal: {
          street: base.office.postal.street,
          locality: base.office.postal.locality,
          country: 'IR',
        },
      },
    }
    const [plain] = structuredData(bare, 'fa')
    expect(plain?.address).not.toHaveProperty('postalCode')
    expect(plain?.address).not.toHaveProperty('addressRegion')
    const region = {
      fa: 'استان تهران',
      en: 'Tehran Province',
      ar: 'محافظة طهران',
      tg: 'Вилояти Теҳрон',
    }
    const full = {
      ...base,
      office: {
        ...base.office,
        postal: { ...base.office.postal, postal_code: '1948845615', region },
      },
    }
    for (const lang of ALL_LANGS)
      for (const node of structuredData(full, lang))
        expect(node.address).toMatchObject({
          postalCode: '1948845615',
          addressRegion: region[lang],
        })
  })

  it('cr-9-3: the doctor and the office list the areas as MedicalProcedure services; each area page carries its own', () => {
    const b = built.sample
    const site = b.config.site.url.replace(/\/$/, '')
    const content = loadContent(contentDir.sample, b.config)
    const ids = b.config.areas.list.map((a) => a.id)
    for (const lang of ['fa', 'en', 'ar', 'tg'] as const) {
      const expected = content[lang].areas.map((a) => ({
        '@type': 'MedicalProcedure',
        '@id': `${site}${paths.area('fa', a.id)}#service`,
        name: a.name,
        url: `${site}${paths.area(lang, a.id)}`,
        relevantSpecialty: 'https://schema.org/Ophthalmology',
      }))
      expect(expected.map((s) => s.url)).toEqual(ids.map((id) => `${site}${paths.area(lang, id)}`))
      for (const path of [paths.home(lang), paths.about(lang), paths.office(lang)]) {
        const [data] = jsonLd(b.html(path)) as [{ '@graph': Record<string, unknown>[] }]
        for (const type of ['Physician', 'MedicalClinic'])
          expect(data['@graph'].find((g) => g['@type'] === type)?.availableService, path).toEqual(
            expected,
          )
      }
      for (const [i, id] of ids.entries()) {
        const path = paths.area(lang, id)
        const graphs = jsonLd(head(b.html(path))).flatMap(
          (d) => (d as { '@graph'?: Record<string, unknown>[] })['@graph'] ?? [],
        )
        const services = graphs.filter((g) => g['@type'] === 'MedicalProcedure')
        expect(services, path).toEqual([expected[i]])
        expect(services[0]?.url).toBe(canonicalOf(b.html(path)))
      }
    }
    for (const p of pagesOf(b))
      expect(b.html(p.path), p.path).not.toMatch(/"Offer"|"offers"|"price"|AggregateRating/)
  })

  it('cr-9-2: no built page links to a sample or placeholder profile, in the footer, sameAs or anywhere', () => {
    for (const variant of ['sample', 'filled'] as const) {
      const b = built[variant]
      expect(b.config.links.linkedin).toBeNull()
      for (const p of pagesOf(b)) {
        const html = b.html(p.path)
        expect(html, p.path).not.toContain('REPLACE-ME')
        expect(html, p.path).not.toContain('linkedin.com')
      }
    }
  })

  it('seo-3: every page with a visible trail carries a BreadcrumbList whose names and addresses equal it', () => {
    for (const variant of ['sample', 'filled'] as const) {
      const b = built[variant]
      const site = b.config.site.url.replace(/\/$/, '')
      let seen = 0
      for (const p of pagesOf(b)) {
        const html = b.html(p.path)
        const nav = /<nav class="crumbs"[^>]*>([\s\S]*?)<\/nav>/.exec(html)?.[1]
        const lists = jsonLd(html).filter(
          (d) => (d as { '@type'?: string })['@type'] === 'BreadcrumbList',
        ) as { itemListElement: { position: number; name: string; item?: string }[] }[]
        if (nav === undefined) {
          expect(lists, p.path).toEqual([])
          continue
        }
        seen++
        const unescape = (s: string) =>
          s
            .replace(/&quot;/g, '"')
            .replace(/&#x27;/g, "'")
            .replace(/&lt;/g, '<')
            .replace(/&gt;/g, '>')
            .replace(/&amp;/g, '&')
        const trail = [
          ...nav.matchAll(/<a href="([^"]+)">([^<]*)<\/a>|<span>([^<]*)<\/span>/g),
        ].map((m) =>
          m[1] === undefined
            ? { name: unescape(m[3] ?? '') }
            : { name: unescape(m[2] ?? ''), item: `${site}${m[1]}` },
        )
        expect(lists, p.path).toHaveLength(1)
        expect(
          lists[0]?.itemListElement.map(({ name, item }) =>
            item === undefined ? { name } : { name, item },
          ),
          p.path,
        ).toEqual(trail)
        expect(lists[0]?.itemListElement.map((x) => x.position)).toEqual(trail.map((_, i) => i + 1))
      }
      expect(seen).toBeGreaterThan(20)
    }
  })

  it('seo-3: every topic and article page is a MedicalWebPage dated as it shows; articles are og:type article', () => {
    const b = built.sample
    const content = loadContent(contentDir.sample, b.config)
    let topics = 0
    for (const lang of ['fa', 'en'] as const) {
      const docs = [
        ...content[lang].topics.map((d) => ({
          d,
          path: paths.topic(lang, d.area, d.slug),
          article: false,
        })),
        ...content[lang].articles.map((d) => ({
          d,
          path: paths.article(lang, d.slug),
          article: true,
        })),
      ]
      for (const { d, path, article } of docs) {
        const html = b.html(path)
        const graph = (jsonLd(head(html))[0] as { '@graph': Record<string, unknown>[] })['@graph']
        const page = graph.find((g) => g['@type'] === 'MedicalWebPage')
        expect(page?.inLanguage, path).toBe(lang)
        expect(page?.name, path).toBe(d.title)
        if (d.date === null) expect(page, path).not.toHaveProperty('dateModified')
        else {
          expect(page?.dateModified, path).toBe(d.date)
          expect(html, path).toContain(formatDay(d.date, lang))
        }
        expect(head(html), path).toContain(
          `<meta property="og:type" content="${article ? 'article' : 'website'}"/>`,
        )
        topics++
      }
    }
    expect(topics).toBeGreaterThan(3)
    expect(head(b.html('/about/'))).toContain('<meta property="og:type" content="website"/>')
  })

  it('seo-5: every topic and article in the sitemap has lastmod equal to its file date; no other entry has one', () => {
    for (const variant of ['sample', 'filled'] as const) {
      const b = built[variant]
      const site = b.config.site.url.replace(/\/$/, '')
      const content = loadContent(contentDir[variant], b.config)
      const dates = new Map<string, string | null>()
      for (const lang of ['fa', 'en'] as const) {
        for (const d of content[lang].topics) dates.set(paths.topic(lang, d.area, d.slug), d.date)
        for (const d of content[lang].articles) dates.set(paths.article(lang, d.slug), d.date)
      }
      const xml = readFileSync(join(b.outDir, 'public', 'sitemap.xml'), 'utf8')
      expect(xml).toMatch(
        /^<\?xml version="1.0" encoding="UTF-8"\?>\n<urlset [^>]+>\n(<url>.*<\/url>\n)+<\/urlset>\n$/s,
      )
      const urls = [...xml.matchAll(/<url><loc>([^<]+)<\/loc>(?:<lastmod>([^<]+)<\/lastmod>)?/g)]
      expect(urls.length).toBe(pagesOf(b).length)
      for (const [, loc = '', lastmod] of urls) {
        const path = loc.slice(site.length)
        expect(lastmod ?? null, path).toBe(dates.get(path) ?? null)
      }
      expect([...dates.values()].filter((d) => d !== null).length).toBeGreaterThan(0)
      expect(xml.match(/<lastmod>/g)?.length).toBe(
        [...dates.values()].filter((d) => d !== null).length,
      )
    }
  })

  it('seo-7: no internal link on any public page goes to /request/ or /en/request/; home links to the booking page request form', () => {
    for (const variant of ['sample', 'filled'] as const) {
      const b = built[variant]
      for (const p of pagesOf(b))
        expect(b.html(p.path), p.path).not.toMatch(
          /href="(https?:\/\/[^"/]+)?\/(en\/)?request\/?(#[^"]*)?"/,
        )
      expect(b.html('/')).toContain(`href="${paths.booking('fa')}#request"`)
      expect(b.html('/en/')).toContain(`href="${paths.booking('en')}#request"`)
    }
  })

  it('seo-8: /favicon.ico (16, 32, 48 px) and /apple-touch-icon.png (180 px) are built and linked, in the order of standing decision 7', async () => {
    const b = built.sample
    const ico = readFileSync(join(b.outDir, 'public', 'favicon.ico'))
    expect([ico.readUInt16LE(0), ico.readUInt16LE(2)]).toEqual([0, 1])
    const sizes = Array.from({ length: ico.readUInt16LE(4) }, (_, i) => ico[6 + i * 16] ?? -1)
    expect(sizes.sort((x, y) => x - y)).toEqual([16, 32, 48])
    const png = readFileSync(join(b.outDir, 'public', 'apple-touch-icon.png'))
    const meta = await sharp(png).metadata()
    expect([meta.format, meta.width, meta.height, meta.hasAlpha]).toEqual(['png', 180, 180, false])
    for (const p of pagesOf(b)) {
      const h = head(b.html(p.path))
      const links = [...h.matchAll(/<link rel="(icon|apple-touch-icon)"[^>]*>/g)].map((m) => m[0])
      expect(links, p.path).toEqual([
        '<link rel="icon" href="/favicon.ico" sizes="48x48"/>',
        '<link rel="icon" href="/favicon.svg" type="image/svg+xml"/>',
        '<link rel="apple-touch-icon" href="/apple-touch-icon.png"/>',
      ])
    }
  })

  it('seo-8: with the plain-square tab icon only the SVG is served and linked', async () => {
    const outDir = tmp()
    const configPath = writeConfig(tmp(), 'sample')
    const yaml = readFileSync(configPath, 'utf8')
    expect(yaml).toMatch(/tab_icon:\n\s+value: letter/)
    writeFileSync(configPath, yaml.replace(/(tab_icon:\n\s+value:) letter/, '$1 square'))
    await buildSite({
      productRoot: PRODUCT_ROOT,
      configPath,
      outDir,
      contentDir: contentDir.sample,
      images: () => [THEATRE],
    })
    expect(existsSync(join(outDir, 'public', 'favicon.ico'))).toBe(false)
    expect(existsSync(join(outDir, 'public', 'apple-touch-icon.png'))).toBe(false)
    const h = head(readFileSync(join(outDir, 'public', 'index.html'), 'utf8'))
    expect(h).not.toMatch(/favicon\.ico|apple-touch-icon/)
  }, 60_000)

  it('R18: text holding "</script>" cannot close the structured data', () => {
    expect(jsonLdText({ name: '</script><script>x()</script>' })).not.toContain('<')
    expect(JSON.parse(jsonLdText({ name: '</script>' }))).toEqual({ name: '</script>' })
  })

  it('R18a: the verification tag is there when set and absent when unset', () => {
    expect(head(built.filled.html('/'))).toContain(
      '<meta name="google-site-verification" content="sample-verification-0000"/>',
    )
    expect(built.sample.html('/')).not.toContain('site-verification')
  })

  it('the tab icon is an SVG at /favicon.svg, the letter drawn as a path, linked from every page', () => {
    const svg = readFileSync(join(built.sample.outDir, 'public', 'favicon.svg'), 'utf8')
    expect(svg).toMatch(/^<svg xmlns="http:\/\/www.w3.org\/2000\/svg" viewBox="0 0 64 64">/)
    expect(svg).toMatch(/<path fill="#faf4ea" [^>]*d="M[^"]{200,}"/)
    expect(svg).not.toMatch(/<text|font/)
    expect(built.sample.html('/about/')).toContain('<link rel="icon" href="/favicon.svg"')
  })

  it('dynamic and outcome pages carry noindex and no canonical or hreflang to a patient address', () => {
    const b = built.sample
    const renderer = createRenderer(b.outDir)
    let seen = 0
    for (const state of galleryStates(b.config))
      for (const lang of ['fa', 'en'] as const satisfies readonly Lang[]) {
        const html = head(state.render(renderer, lang))
        seen++
        expect(html, state.id).toContain('<meta name="robots" content="noindex"/>')
        expect(html, state.id).not.toContain('rel="canonical"')
        expect(html, state.id).not.toMatch(/og:url|done\/[A-Za-z0-9_-]{22}/)
      }
    expect(seen).toBeGreaterThan(20)
  })
})

describe('sharing images (D9)', () => {
  const dir = join(PRODUCT_ROOT, 'web', 'assets')

  it('R18: two PNG files, 1200 by 630 px, under 60 kB', async () => {
    const files = readdirSync(dir).filter((f) => f.startsWith('share-') && f.endsWith('.png'))
    expect(files.sort()).toEqual(['share-en.png', 'share-fa.png'])
    for (const f of files) {
      const bytes = readFileSync(join(dir, f))
      expect(bytes.length, f).toBeLessThan(SHARE_LIMIT)
      const meta = await sharp(bytes).metadata()
      expect([meta.format, meta.width, meta.height], f).toEqual(['png', 1200, 630])
    }
  })

  it('R18: the template is type only: no picture, drawing or address other than its font', () => {
    const config = testConfig('sample')
    for (const lang of ['fa', 'en'] as const) {
      const html = shareHtml(config, lang, ['a'], 'FONT')
      expect(html).not.toMatch(/<(img|svg|picture|image)\b/)
      expect([...html.matchAll(/url\(([^)]*)\)/g)].map((m) => m[1])).toEqual(['"FONT"'])
    }
  })

  it('the committed images were made from the current template: run `npm run share-images -w web` when this fails', () => {
    const config = loadConfig(join(PRODUCT_ROOT, 'config', 'site.yaml'))
    const content = loadContent(join(PRODUCT_ROOT, 'content'), config)
    const hash = templateHash(config, {
      fa: content.fa.areas.map((a) => a.name),
      en: content.en.areas.map((a) => a.name),
    })
    const recorded = JSON.parse(readFileSync(join(dir, 'share-images.json'), 'utf8')) as {
      templateHash: string
    }
    expect(recorded.templateHash).toBe(hash)
  })

  it('the companion: a changed template gives another hash, so the check can fail', () => {
    const config = testConfig('sample')
    const areas = { fa: ['الف'], en: ['A'] }
    const changed = {
      ...config,
      doctor: { ...config.doctor, role: { ...config.doctor.role, en: 'Changed' } },
    }
    expect(templateHash(changed, areas)).not.toBe(templateHash(config, areas))
  })
})
