// W8: found on the web (criterion 8; R18, R18a, R11, R14). The whole built site with the
// fixture content, `sample` and `filled`; the renderer's pages from the gallery states; the two
// committed sharing images against their template.
import { mkdtempSync, readFileSync, readdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { loadConfig, type Lang, type SiteConfig } from '@clinic/shared'
import { PRODUCT_ROOT, testConfig, writeConfig } from '@clinic/shared/fixtures'
import sharp from 'sharp'
import { beforeAll, describe, expect, it } from 'vitest'
import { buildSite, type BuildResult } from '../src/build/build.js'
import { jsonLdText } from '../src/build/seo.js'
import { SHARE_LIMIT, shareHtml, templateHash } from '../src/build/share.js'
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

beforeAll(async () => {
  for (const variant of ['sample', 'filled'] as const) {
    const outDir = tmp()
    const result = await buildSite({
      productRoot: PRODUCT_ROOT,
      configPath: writeConfig(tmp(), variant),
      outDir,
      contentDir: fixtureContent(join(tmp(), 'content')),
      images: () => [THEATRE],
    })
    built[variant] = {
      outDir,
      result,
      config: testConfig(variant),
      html: (path) => readFileSync(join(outDir, 'public', path, 'index.html'), 'utf8'),
    }
  }
}, 60_000)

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

describe('found on the web', () => {
  it('criterion 8: every title and every description is unique within its language', () => {
    for (const b of Object.values(built))
      for (const lang of ['fa', 'en'] as const) {
        const pages = pagesOf(b).filter((p) => p.lang === lang)
        expect(pages.length).toBeGreaterThan(10)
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

  it('criterion 8: canonicals are absolute on site.url; each hreflang pair points to its counterpart and back', () => {
    const b = built.sample
    const site = b.config.site.url.replace(/\/$/, '')
    for (const p of pagesOf(b)) {
      const html = b.html(p.path)
      expect(canonicalOf(html), p.path).toBe(`${site}${p.path}`)
      expect(hreflang(html, p.lang)).toBe(`${site}${p.path}`)
      const other = p.lang === 'fa' ? 'en' : 'fa'
      expect(hreflang(html, other), p.path).toBe(`${site}${p.counterpart}`)
      const back = b.html(p.counterpart)
      expect(hreflang(back, p.lang), p.counterpart).toBe(`${site}${p.path}`)
      expect(hreflang(html, 'x-default')).toBe(hreflang(html, 'fa'))
      expect(attr(html, /<meta property="og:url" content="([^"]*)"/)).toBe(`${site}${p.path}`)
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
        expect(Object.values(o.address)).toContain(address.streetAddress)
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
      if (!['home', 'about', 'office'].includes(p.type)) expect(jsonLd(html), p.path).toEqual([])
      expect(html).not.toMatch(/AggregateRating|"Review"/)
    }
  })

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
    const files = readdirSync(dir).filter((f) => f.endsWith('.png'))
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
