// cr-2-T4 (items cr-2-1, cr-2-4a; DS-1, DS-2, DS-10 to DS-12): the address once per page, in the
// footer, with a link to the office page under it; the hero, the home office strip, the about
// sentence and the visit panel name the city only; the "own site" sentence is gone. Expected
// values come from the configuration the page renders with (standards section 13a).
import type { Lang, SiteConfig } from '@clinic/shared'
import { testConfig } from '@clinic/shared/fixtures'
import { createElement, type FunctionComponent } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { readAreas, readArticles } from '../src/build/content.js'
import type { PageContext } from '../src/components/context.js'
import { TaskLayout } from '../src/components/layout.js'
import { VisitPanel } from '../src/components/reading.js'
import { hoursLine } from '../src/format.js'
import { dict } from '../src/i18n/index.js'
import { places } from '../src/i18n/places.js'
import { AboutPage } from '../src/pages/about.js'
import { HomePage } from '../src/pages/home.js'
import { sampleFixtureContent } from './support/content-fixture.js'

const CONTENT = sampleFixtureContent()
const LANGS = ['fa', 'en'] as const
const STREETS = /شریعتی|زیبا|Shariati|Ziba/g
const config = testConfig('sample')

function ctxOf(c: SiteConfig, lang: Lang): PageContext {
  return {
    config: c,
    lang,
    areas: readAreas(CONTENT, c, lang),
    articles: readArticles(CONTENT, c, lang),
    images: new Map(),
  }
}
function render(page: FunctionComponent<{ ctx: PageContext }>, lang: Lang, c = config): string {
  return renderToStaticMarkup(createElement(page, { ctx: ctxOf(c, lang) }))
}
const main = (html: string) => html.slice(html.indexOf('<main'), html.indexOf('</main>'))
const footer = (html: string) => html.slice(html.indexOf('<footer'), html.indexOf('</footer>'))
const firstColumn = (html: string) => {
  const foot = footer(html)
  return foot.slice(foot.indexOf('<div class="stack">'), foot.indexOf('<nav'))
}
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/'/g, '&#x27;').replace(/"/g, '&quot;')
const city = { fa: 'تهران', en: 'Tehran, Iran' } as const

describe('DS-1: the footer is the one place a page gives the address', () => {
  it('shows name, "Office:" and the address, the office link, hours, number, profile line, in that order', () => {
    for (const lang of LANGS)
      for (const page of [HomePage, AboutPage]) {
        const col = firstColumn(render(page, lang))
        const t = dict(lang)
        const order = [
          `<p class="foot__name">${config.doctor.name[lang]}</p>`,
          `<p class="foot__addr"><b>${t.officeLabel}</b> ${esc(config.office.address[lang])}</p>`,
          `<p><a href="${lang === 'fa' ? '/office/' : '/en/office/'}">${places(lang).about.officeLink}</a></p>`,
          `<p>${hoursLine(config, lang)}</p>`,
          '<p><a href="tel:',
          '<p class="social small soft">',
        ].map((part) => col.indexOf(part))
        expect(order, lang).not.toContain(-1)
        expect([...order].sort((a, b) => a - b)).toEqual(order)
      }
  })

  it('has no "own site" sentence and no map-app line (cr-2-1)', () => {
    for (const lang of LANGS) {
      const html = render(HomePage, lang)
      expect(html).not.toContain(esc(config.office.own_site_line[lang]))
      expect(footer(html)).not.toMatch(/neshan|balad|google/i)
    }
  })

  it('DS-2: a page that shows a ticket has the link and no address in its footer', () => {
    for (const lang of LANGS) {
      const html = renderToStaticMarkup(
        createElement(TaskLayout, {
          ctx: ctxOf(config, lang),
          pageType: 'booking',
          alternate: '/',
          footer: 'link',
          children: null,
        }),
      )
      expect(footer(html)).not.toContain(esc(config.office.address[lang]))
      expect(footer(html)).toContain(places(lang).about.officeLink)
    }
  })
})

describe('DS-10 to DS-12: everything else names the city at most', () => {
  it('home: the address only in the footer; no street outside it (BA-1)', () => {
    for (const lang of LANGS) {
      const html = render(HomePage, lang)
      expect(main(html)).not.toMatch(STREETS)
      expect(html.split(esc(config.office.address[lang])).length - 1).toBe(1)
    }
  })

  it('DS-10: the hero gives «مطب: تهران» and the hours in Persian, one "Office:" hours line in English', () => {
    const fa = render(HomePage, 'fa')
    expect(fa).toContain('<b>مطب:</b> تهران</span>')
    expect(fa.match(/<ul class="hero__office"><li>/g)).toHaveLength(1)
    expect(fa).toContain(`<span>${hoursLine(config, 'fa')}</span>`)
    const en = render(HomePage, 'en')
    const start = en.indexOf('<ul class="hero__office">')
    const hero = en.slice(start, en.indexOf('</ul>', start))
    expect(hero.match(/<li>/g)).toHaveLength(1)
    expect(hero).toContain(`<b>Office: </b>${hoursLine(config, 'en')}</span>`)
  })

  it('DS-11: the home office strip holds a heading, days and hours, the number and one button to the office page', () => {
    for (const lang of LANGS) {
      const html = render(HomePage, lang)
      const strip = html.slice(
        html.indexOf('<section class="sec sec--tint" aria-labelledby="h-office">'),
      )
      const body = strip.slice(0, strip.indexOf('</section>'))
      expect(body).toContain('<div class="wrap office-strip">')
      expect(body).toContain(dict(lang).home.daysAndHours)
      expect(body).toContain('href="tel:')
      expect(body).toMatch(
        new RegExp(
          `<a class="btn btn--line" href="${lang === 'fa' ? '/office/' : '/en/office/'}"><svg[^]*?</svg>${places(lang).about.officeLink}</a>`,
        ),
      )
      expect(body).not.toMatch(/class="chip"|slot-photo|<img|<picture/)
      expect(body.match(/<dt>/g)).toHaveLength(2)
    }
  })

  it('DS-12: the about sentence and the visit panel name the city; the office link stays', () => {
    for (const lang of LANGS) {
      const about = main(render(AboutPage, lang))
      expect(about).not.toMatch(STREETS)
      expect(about).toContain(
        `<p>${places(lang).about.seesLine(config.office.postal.locality[lang], hoursLine(config, lang))}</p>`,
      )
      const panel = renderToStaticMarkup(createElement(VisitPanel, { ctx: ctxOf(config, lang) }))
      expect(panel).not.toMatch(STREETS)
      expect(panel).toContain(`${city[lang]}. ${hoursLine(config, lang)}.`)
    }
    expect(places('fa').about.seesLine('تهران', 'X')).toBe(
      'مطب دکتر در تهران است و X باز است. جراحی‌ها در بیمارستان انجام می‌شود.',
    )
    expect(places('en').about.seesLine('Tehran', 'X')).toBe(
      'His own office is in Tehran. It is open on X. Operations are done at hospital.',
    )
  })
})
