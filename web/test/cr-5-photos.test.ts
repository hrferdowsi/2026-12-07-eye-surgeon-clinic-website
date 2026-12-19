// cr-5-T2 and cr-5-T3 (MK-30, MK-31, DS-45 to DS-47, D31): the user's photograph 1 in the theatre
// print and photograph 2 in the about page's "Where he sees patients", built from the delivered
// configuration and the real content: where each is referenced, its markup in four languages, and
// the home byte total counting the print's 640 px AVIF.
import { mkdtempSync, readdirSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { paths, type Lang } from '@clinic/shared'
import { PRODUCT_ROOT, testConfig, writeConfig } from '@clinic/shared/fixtures'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { beforeAll, describe, expect, it } from 'vitest'
import { buildSite, type BuildResult } from '../src/build/build.js'
import { readAreas, readArticles } from '../src/build/content.js'
import { dict } from '../src/i18n/index.js'
import { EXAM, EXAM_ENTRY, PORTRAIT, THEATRE } from '../src/images/manifest.js'
import { processImage, type ImageSet } from '../src/images/pipeline.js'
import { PublicDir } from '../src/build/assets.js'
import { AboutPage } from '../src/pages/about.js'
import { OFFICE_EXAM_SIZES, OfficePage } from '../src/pages/office.js'
import { REAL_CONTENT, sampleFixtureContent } from './support/content-fixture.js'

const LANGS: readonly Lang[] = ['fa', 'en', 'ar', 'tg']
const tmp = () => mkdtempSync(join(tmpdir(), 'web-cr5-'))

let dir: string
let result: BuildResult
/** The same build without the print, to isolate what the print adds to the home total. */
let without: BuildResult

beforeAll(async () => {
  dir = tmp()
  const configPath = writeConfig(tmp(), 'sample')
  result = await buildSite({
    productRoot: PRODUCT_ROOT,
    configPath,
    outDir: dir,
    contentDir: REAL_CONTENT,
    images: () => [PORTRAIT, THEATRE, EXAM_ENTRY],
  })
  without = await buildSite({
    productRoot: PRODUCT_ROOT,
    configPath,
    outDir: tmp(),
    contentDir: REAL_CONTENT,
    images: () => [PORTRAIT, EXAM_ENTRY],
  })
}, 240_000)

const html = (path: string) => readFileSync(join(dir, 'public', path, 'index.html'), 'utf8')
const body = (path: string) => {
  const page = html(path)
  return page.slice(page.indexOf('<body'))
}
const publicPages = () =>
  result.manifest.pages.filter((p) => p.path.endsWith('/') && p.type !== 'test').map((p) => p.path)
const name = (lang: Lang) => testConfig('sample').doctor.name[lang]
/** React escapes an apostrophe in an attribute. */
const attr = (s: string) => s.replace(/&/g, '&amp;').replace(/'/g, '&#x27;')
const figureOf = (page: string, cls: string) => {
  const at = page.indexOf(`<figure class="${cls}">`)
  expect(at, cls).toBeGreaterThan(-1)
  return page.slice(at, page.indexOf('</figure>', at) + '</figure>'.length)
}
const jsonLd = (page: string) =>
  [...page.matchAll(/<script type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/g)]
    .map((m) => m[1] ?? '')
    .join('\n')
const ogImage = (page: string) =>
  [...page.matchAll(/<meta (?:property|name)="(?:og|twitter):image[^"]*" content="([^"]*)"/g)]
    .map((m) => m[1] ?? '')
    .join('\n')

describe('cr-5-T3: the examination photograph (MK-31, DS-46, DS-47)', () => {
  it('MK-31, BA-37 (cr-6-T2): files of `exam` are referenced by exactly the four about and the four office pages, and by no sharing image, og:image or JSON-LD', () => {
    const using = publicPages()
      .filter((p) => html(p).includes(`/assets/${EXAM}-`))
      .sort()
    expect(using).toEqual(LANGS.flatMap((l) => [paths.about(l), paths.office(l)]).sort())
    for (const p of publicPages()) {
      const page = html(p)
      expect(jsonLd(page), p).not.toContain(`${EXAM}-`)
      expect(ogImage(page), p).not.toContain(`${EXAM}-`)
    }
    const shares = readdirSync(join(dir, 'public', 'assets')).filter((f) => f.startsWith('share-'))
    expect(shares.length).toBeGreaterThan(0)
    expect(shares.some((f) => f.includes(EXAM))).toBe(false)
  })

  it('DS-46: in four languages the section holds its paragraph, the office link, the figure with alt and caption, then the profile line', () => {
    for (const lang of LANGS) {
      const page = body(paths.about(lang))
      const t = dict(lang)
      const figure = figureOf(page, 'shot shot--exam')
      const at = page.indexOf(figure)
      // The section's own link (the header's menu links the office page too, earlier).
      const office = page.lastIndexOf(`<p><a href="${paths.office(lang)}">`, at)
      const heading = page.lastIndexOf('<h2>', at)
      expect(page.slice(heading, office)).toMatch(/^<h2>[^<]+<\/h2><p>[^<]+<\/p>$/)
      const profile = page.indexOf('<p class="social">')
      expect(office, lang).toBeGreaterThan(-1)
      expect(at, lang).toBeGreaterThan(office)
      expect(profile, lang).toBeGreaterThan(at)
      // Nothing but the office link's paragraph between the link and the figure.
      expect(page.slice(office, at)).toMatch(/^<p><a href="[^"]+">[^<]+<\/a><\/p>$/)
      expect(figure).toContain(`alt="${attr(t.photo.exam.alt(name(lang)))}"`)
      expect(figure).toContain(`<figcaption>${t.photo.exam.caption}</figcaption>`)
      expect(figure).not.toContain('<a ')
      const img = /<img [^>]*>/.exec(figure)?.[0] ?? ''
      expect(img).toContain('loading="lazy"')
      expect(img).toContain('width="640" height="480"')
      expect(img).toMatch(/srcSet="[^"]* 640w, [^"]* 960w"/i)
      expect(img).not.toContain('fetchPriority')
    }
  })

  it('DS-47: no page preloads either photograph', () => {
    for (const p of publicPages()) {
      const links = (html(p).match(/<link rel="preload"[^>]*>/g) ?? []).join('\n')
      expect(links, p).not.toContain(`${EXAM}-`)
      expect(links, p).not.toContain('theatre-')
    }
  })

  it('DS-46: without the entry in a test build the about page draws no figure, no caption and no empty box', () => {
    const config = testConfig('sample')
    const content = sampleFixtureContent()
    const render = (images: Map<string, ImageSet>) =>
      renderToStaticMarkup(
        createElement(AboutPage, {
          ctx: {
            config,
            lang: 'en',
            areas: readAreas(content, config, 'en'),
            articles: readArticles(content, config, 'en'),
            images,
          },
        }),
      )
    const out = render(new Map())
    expect(out).not.toContain('shot--exam')
    expect(out).not.toContain(dict('en').photo.exam.caption)
    expect(out).not.toContain('<figure class="shot')
  })

  it('MK-31: the alt text names the doctor and the caption names no place, in four languages', () => {
    for (const lang of LANGS) {
      const t = dict(lang).photo.exam
      expect(t.alt(name(lang))).toContain(name(lang))
      expect(t.caption.length).toBeGreaterThan(0)
    }
    expect(dict('en').photo.exam.alt('X')).toBe(
      "X examining a boy's eyes with an eye microscope (slit lamp).",
    )
    // (cr-6-T2) marketing's cr-6 caption, on both pages (content/messages.md, "Change request cr-6").
    expect(dict('en').photo.exam.caption).toBe('An eye examination at the office')
    expect(dict('fa').photo.exam.caption).toBe('معاینهٔ چشم در مطب')
    expect(dict('tg').photo.exam.caption).toBe('Муоинаи чашм дар кабинет')
  })

  it('DS-50 (cr-6-T2): in four languages "At the office" ends with the figure, after the services, the optometrist line and the office number; office sizes, lazy, not a link, outside "The building"', () => {
    for (const lang of LANGS) {
      const page = body(paths.office(lang))
      const t = dict(lang)
      const column = page.indexOf('<h2 id="h-services">')
      expect(column, lang).toBeGreaterThan(-1)
      const end = page.indexOf('</section>', column)
      const figure = figureOf(page, 'shot shot--exam')
      const at = page.indexOf(figure)
      expect(page.split('shot--exam').length - 1, lang).toBe(1)
      // Inside the column: services list, the optometrist line, the number's list, then the figure,
      // and nothing after it in the column.
      const services = page.indexOf('<ul class="services">', column)
      const more = page.indexOf('<p class="services__more">', column)
      const number = page.indexOf('<ul class="facts">', more)
      expect(services, lang).toBeGreaterThan(column)
      expect(more, lang).toBeGreaterThan(services)
      expect(number, lang).toBeGreaterThan(more)
      expect(at, lang).toBeGreaterThan(number)
      expect(page.slice(at + figure.length, end), lang).toBe('</div></div>')
      // Not in "The building" (MK-7): this build has no building photographs, so the section is
      // absent and the one exam figure is the column's (the count above); `office.test.ts` pins
      // the building's two figures.
      expect(page.indexOf('id="h-look"'), lang).toBe(-1)
      expect(figure).toContain(`alt="${attr(t.photo.exam.alt(name(lang)))}"`)
      expect(figure).toContain(`<figcaption>${t.photo.exam.caption}</figcaption>`)
      expect(figure).not.toContain('<a ')
      const img = /<img [^>]*>/.exec(figure)?.[0] ?? ''
      expect(img).toContain('loading="lazy"')
      expect(img).toContain('width="640" height="480"')
      expect(img).toContain(`sizes="${OFFICE_EXAM_SIZES}"`)
      expect(img).toMatch(/srcSet="[^"]* 640w, [^"]* 960w"/i)
      expect(img).not.toContain('fetchPriority')
      for (const source of figure.match(/<source [^>]*>/g) ?? [])
        expect(source).toContain(`sizes="${OFFICE_EXAM_SIZES}"`)
    }
    expect(OFFICE_EXAM_SIZES).toBe(
      '(min-width: 60rem) min(34rem, 50vw - 4rem), (min-width: 42rem) 38rem, 100vw',
    )
  })

  it('DS-50 (cr-6-T2): without the entry in a test build the office page draws no figure, no caption and no empty box', () => {
    const config = testConfig('sample')
    const content = sampleFixtureContent()
    const out = renderToStaticMarkup(
      createElement(OfficePage, {
        ctx: {
          config,
          lang: 'en',
          areas: readAreas(content, config, 'en'),
          articles: readArticles(content, config, 'en'),
          images: new Map(),
        },
      }),
    )
    expect(out).toContain('<h2 id="h-services">')
    expect(out).not.toContain('shot--exam')
    expect(out).not.toContain(dict('en').photo.exam.caption)
    expect(out).not.toContain('<figure class="shot')
    expect(out).toMatch(/<\/ul><\/div><\/div><\/section>/)
  })
})

describe('cr-5-T2: the theatre print (MK-30, DS-45, DS-47, D31)', () => {
  it('MK-30, DS-45: on the four home and about pages the print has the cr-5 alt, the unchanged caption, 320 by 400 with 320w and 640w, lazy; no other page holds it', () => {
    const where = LANGS.flatMap((l) => [paths.home(l), paths.about(l)])
    for (const lang of LANGS) {
      const t = dict(lang).home
      for (const p of [paths.home(lang), paths.about(lang)]) {
        const figure = figureOf(body(p), 'snap')
        expect(figure, p).toContain(`alt="${attr(t.theatreAlt(name(lang)))}"`)
        expect(figure, p).toContain(`<figcaption>${t.theatreCaption}</figcaption>`)
        const img = /<img [^>]*>/.exec(figure)?.[0] ?? ''
        expect(img, p).toContain('loading="lazy"')
        expect(img, p).toContain('width="320" height="400"')
        expect(img, p).toMatch(/srcSet="[^"]* 320w, [^"]* 640w"/i)
      }
    }
    const using = publicPages()
      .filter((p) => html(p).includes('/assets/theatre-'))
      .sort()
    expect(using).toEqual([...where].sort())
    for (const p of publicPages()) {
      expect(jsonLd(html(p)), p).not.toContain('theatre-')
      expect(ogImage(html(p)), p).not.toContain('theatre-')
    }
  })

  it('MK-30: the cr-5 words in four languages; the caption is unchanged', () => {
    expect(dict('en').home.theatreAlt('X')).toBe('X in surgical cap, mask and glasses, operating')
    expect(dict('fa').home.theatreAlt('X')).toBe('X با کلاه، ماسک و عینک، هنگام عمل جراحی')
    const words = { ar: 'X بقبعة الجراحة والكمامة والنظارة، أثناء عملية' }
    expect(dict('ar').home.theatreAlt('X')).toBe(words.ar)
    expect(dict('tg').home.theatreAlt('X')).toBe('X бо кулоҳ, ниқоб ва айнак, ҳангоми ҷарроҳӣ')
    expect(dict('en').home.theatreCaption).toBe('In the operating theatre')
    expect(dict('fa').home.theatreCaption).toBe('در اتاق عمل')
  })

  it("D31, standards 13d: the home total counts the print's 640 px AVIF, and stays within 200 kB", async () => {
    const set = await processImage(THEATRE, PRODUCT_ROOT, new PublicDir(tmp()).emit)
    const avif640 = set.files.find((f) => f.format === 'avif' && f.width === 640)?.bytes ?? 0
    const avif320 = set.files.find((f) => f.format === 'avif' && f.width === 320)?.bytes ?? 0
    expect(avif640).toBeGreaterThan(avif320)
    for (const lang of LANGS) {
      const path = paths.home(lang)
      const a = result.weights.find((w) => w.path === path)
      const b = without.weights.find((w) => w.path === path)
      const extra = (w: typeof a) => (w?.firstLoad ?? 0) - (w?.html ?? 0) - (w?.scripts ?? 0)
      expect(extra(a) - extra(b), lang).toBe(avif640)
      expect(a?.firstLoad ?? Infinity, lang).toBeLessThanOrEqual(200_000)
    }
  })
})
