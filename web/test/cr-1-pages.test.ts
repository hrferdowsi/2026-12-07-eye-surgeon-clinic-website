// cr-1-T5 (items cr-1-2, cr-1-13, cr-1-14): the approach line on home and about, the services at
// the office with their anchors, and the profile links in every footer and on the about page.
// Expected values come from the configuration the page renders with (standards section 13a).
import type { Lang, SiteConfig } from '@clinic/shared'
import { testConfig } from '@clinic/shared/fixtures'
import { createElement, type FunctionComponent } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { readAreas, readArticles } from '../src/build/content.js'
import type { PageContext } from '../src/components/context.js'
import { dict } from '../src/i18n/index.js'
import { places } from '../src/i18n/places.js'
import { AboutPage } from '../src/pages/about.js'
import { HomePage } from '../src/pages/home.js'
import { OfficePage } from '../src/pages/office.js'
import { sampleFixtureContent } from './support/content-fixture.js'

const CONTENT = sampleFixtureContent()
const LANGS = ['fa', 'en'] as const
const PAGES = { home: HomePage, about: AboutPage, office: OfficePage } as const

function render(page: FunctionComponent<{ ctx: PageContext }>, config: SiteConfig, lang: Lang) {
  const ctx: PageContext = {
    config,
    lang,
    areas: readAreas(CONTENT, config, lang),
    articles: readArticles(CONTENT, config, lang),
    images: new Map(),
  }
  return renderToStaticMarkup(createElement(page, { ctx }))
}
const main = (html: string) => html.slice(html.indexOf('<main'), html.indexOf('</main>'))
const footer = (html: string) => html.slice(html.indexOf('<footer'), html.indexOf('</footer>'))
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;')
const count = (html: string, s: string) => html.split(s).length - 1

const sample = testConfig('sample')

describe('cr-1-2: the approach line', () => {
  it('appears once as a paragraph on home and on about in each language, never as a heading', () => {
    for (const variant of ['sample', 'filled'] as const) {
      const config = testConfig(variant)
      for (const lang of LANGS)
        for (const page of [HomePage, AboutPage]) {
          const html = main(render(page, config, lang))
          const line = esc(config.doctor.approach_line[lang])
          expect(count(html, line), `${variant} ${lang}`).toBe(1)
          expect(html).toContain(`<p>${line}</p>`)
        }
    }
  })

  it('on about it is the first paragraph under "What he operates on"', () => {
    for (const lang of LANGS) {
      const html = main(render(AboutPage, sample, lang))
      expect(html).toContain(
        `<h2>${esc(places(lang).about.operates)}</h2><p>${esc(sample.doctor.approach_line[lang])}</p>`,
      )
    }
  })

  it('is absent, with no empty paragraph, when an override leaves it out', () => {
    const unset = {
      ...sample,
      doctor: { ...sample.doctor, approach_line: null },
    } as unknown as SiteConfig
    for (const lang of LANGS)
      for (const page of [HomePage, AboutPage]) {
        const html = render(page, unset, lang)
        expect(html).not.toContain(esc(sample.doctor.approach_line[lang]))
        expect(html).not.toContain('<p></p>')
      }
  })
})

describe('R14a, cr-1-13: the services at the office', () => {
  it('the office page has the heading and one item per configured service, each with its anchor', () => {
    expect(sample.office.services.map((s) => s.id)).toEqual(['glasses', 'contact-lenses', 'botox'])
    for (const lang of LANGS) {
      const html = main(render(OfficePage, sample, lang))
      expect(html).toMatch(
        new RegExp(`<h2 id="h-services">.*?${places(lang).office.services}</h2>`),
      )
      const items = [...html.matchAll(/<ul class="services">(.*?)<\/ul>/g)].map((m) => m[1])
      expect(items).toHaveLength(1)
      const lis = [...(items[0] ?? '').matchAll(/<li id="([^"]+)">([^<]+)<\/li>/g)].map((m) => [
        m[1],
        m[2],
      ])
      expect(lis).toEqual(sample.office.services.map((s) => [s.id, esc(s.name[lang])]))
    }
  })

  it('no service is listed with the areas on home, in the menu or footer, or on about', () => {
    for (const lang of LANGS)
      for (const page of [HomePage, AboutPage]) {
        const html = render(page, sample, lang)
        for (const s of sample.office.services) {
          expect(html).not.toContain(esc(s.name[lang]))
          expect(html).not.toContain(`id="${s.id}"`)
        }
      }
    const areaIds = sample.areas.list.map((a) => a.id)
    for (const s of sample.office.services) expect(areaIds).not.toContain(s.id)
  })
})

// (cr-4-3, DS-36, DS-27 amended) The links are glyphs: no visible word, the accessible name on the
// link and the network's name as its `title`; the link holds one drawn icon and nothing else.
describe('R6, cr-1-14, DS-36: the profile links', () => {
  const links = (html: string) =>
    [
      ...html.matchAll(
        /<a href="([^"]+)" rel="noopener noreferrer" aria-label="([^"]+)" title="([^"]+)">(<svg class="icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">(?:(?!<\/svg>).)*<\/svg>)<\/a>/g,
      ),
    ].map((m) => [m[1], m[2], m[3]])
  const expected = (config: SiteConfig, lang: Lang) => {
    const t = dict(lang).footer.profiles
    return (['instagram', 'linkedin'] as const).flatMap((k) => {
      const href = config.links[k]
      return href === null ? [] : [[href, t[k].name, t[k].text]]
    })
  }

  it('every page footer carries the configured links with their accessible names, same tab', () => {
    expect(sample.links.instagram).toBe('https://www.instagram.com/ahmadaliferdosi/')
    for (const lang of LANGS)
      for (const page of Object.values(PAGES)) {
        const foot = footer(render(page, sample, lang))
        expect(links(foot)).toEqual(expected(sample, lang))
        expect(foot).toContain(
          `<p class="social small soft"><span>${dict(lang).footer.profiles.lead}</span> `,
        )
        expect(foot).not.toMatch(/target=|<img|<iframe|<script/)
      }
  })

  it('the about page ends "Where he sees patients" with the same links', () => {
    for (const lang of LANGS) {
      const html = main(render(AboutPage, sample, lang))
      const sees = html.slice(html.indexOf(`<h2>${places(lang).about.sees}</h2>`))
      expect(links(sees)).toEqual(expected(sample, lang))
      expect(sees).toContain('<p class="social">')
    }
  })

  it('a link whose value is null renders nothing; with neither, no line at all', () => {
    const noLinkedin = { ...sample, links: { ...sample.links, linkedin: null } }
    const none = { ...sample, links: { ...sample.links, linkedin: null, instagram: null } }
    for (const lang of LANGS) {
      const one = render(AboutPage, noLinkedin, lang)
      expect(links(one)).toHaveLength(2)
      expect(one).not.toContain('linkedin.com')
      const zero = render(AboutPage, none, lang)
      expect(links(zero)).toEqual([])
      expect(zero).not.toContain('class="social')
      expect(zero).not.toContain(dict(lang).footer.profiles.lead)
    }
  })
})
