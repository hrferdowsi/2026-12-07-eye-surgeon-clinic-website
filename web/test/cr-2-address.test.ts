// cr-2-T4 (items cr-2-1, cr-2-4a; DS-1, DS-2, DS-10 to DS-12): the address once per page, in the
// footer, with a link to the office page under it; the hero, the home office strip, the about
// sentence and the visit panel name the city only; the "own site" sentence is gone. Expected
// values come from the configuration the page renders with (standards section 13a).
import { readdirSync, readFileSync, mkdtempSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { ALL_LANGS, paths, type Lang, type SiteConfig } from '@clinic/shared'
import { PRODUCT_ROOT, testConfig, writeConfig } from '@clinic/shared/fixtures'
import { createElement, type FunctionComponent } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { readAreas, readArticles } from '../src/build/content.js'
import type { PageContext } from '../src/components/context.js'
import { TaskLayout } from '../src/components/layout.js'
import { VisitPanel } from '../src/components/reading.js'
import { digits, hoursLine } from '../src/format.js'
import { buildSite } from '../src/build/build.js'
import { PAGE_TEXT } from '../src/build/seo.js'
import { dict } from '../src/i18n/index.js'
import { keyAlternates } from '../src/i18n/langs.js'
import { THEATRE } from '../src/images/manifest.js'
import { places } from '../src/i18n/places.js'
import { AboutPage } from '../src/pages/about.js'
import { HomePage } from '../src/pages/home.js'
import { REAL_CONTENT, sampleFixtureContent } from './support/content-fixture.js'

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
  // (cr-4, DS-1 amended, DS-36, DS-37) Each line with its icon; the office link under the address
  // in the same item; after the number the line for visitors outside Iran.
  it('shows name, "Office:" and the address with the office link, hours, number, the line for visitors outside Iran, profile line, in that order, each line with its icon', () => {
    for (const lang of LANGS)
      for (const page of [HomePage, AboutPage]) {
        const col = firstColumn(render(page, lang))
        const t = dict(lang)
        const icon = '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"'
        // cr-9-1: the postal code line sits between the address and the office link
        const code = config.office.postal.postal_code
        const postalLine =
          code === undefined
            ? ''
            : `<span class="foot__postal">${places(lang).office.postalCode(digits(code, lang))}</span><br/>`
        const order = [
          `<p class="foot__name">${config.doctor.name[lang]}</p>`,
          `<li class="foot__addr">${icon}`,
          `<b>${t.officeLabel}</b> ${esc(config.office.address[lang])}<br/>${postalLine}<a href="${lang === 'fa' ? '/office/' : '/en/office/'}">${places(lang).about.officeLink}</a></span></li>`,
          `<span>${hoursLine(config, lang)}</span>`,
          '<span><a href="tel:',
          `<li class="foot__out">`,
          `${esc(t.footer.outside.question)} <a href="${lang === 'fa' ? '/abroad/' : '/en/abroad/'}">${t.footer.outside.link}</a>`,
          '<p class="social small soft">',
        ].map((part) => col.indexOf(part))
        expect(order, lang).not.toContain(-1)
        expect([...order].sort((a, b) => a - b)).toEqual(order)
      }
  })

  it('has no map-app line (cr-2-1); the "own site" sentence: see "Retired words" below', () => {
    for (const lang of LANGS)
      expect(footer(render(HomePage, lang))).not.toMatch(/neshan|balad|google/i)
  })

  it('DS-2: a page that shows a ticket has the link and no address in its footer', () => {
    for (const lang of LANGS) {
      const html = renderToStaticMarkup(
        createElement(TaskLayout, {
          ctx: ctxOf(config, lang),
          pageType: 'booking',
          languages: keyAlternates(paths.home),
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

  it('MK-68, cr-11-T5: the title of the office page starts with the office and its doctor, as in the other languages', () => {
    expect(PAGE_TEXT.en.office('X')).toBe(
      'Office of X | Address, hours and directions, Tehran, Iran',
    )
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
      expect(panel).toContain(`${city[lang]}. ${hoursLine(config, lang, 'full stop')}.`)
    }
    expect(places('fa').about.seesLine('تهران', 'X')).toBe(
      'مطب دکتر در تهران است و X باز است. جراحی‌ها در بیمارستان انجام می‌شود.',
    )
    expect(places('en').about.seesLine('Tehran', 'X')).toBe(
      'His office is in Tehran, open on X. Operations are done in hospital.',
    )
  })
})

/** Words cr-2 retired (cr-2-1 the "own site" sentence, cr-2-2 and cr-2-4c the photograph
 *  placeholder, cr-2-3 the Tehran time-zone paragraph): standards 13b, "Retired words". */
const RETIRED_WORDS = [
  'این سایتِ مطب',
  "doctor's own site",
  'جای عکس',
  'Photograph needed',
  'نمای ساختمان از خیابان',
  'The building from the street',
  'سه ساعت و نیم جلوتر',
]
const retiredIn = (html: string) =>
  RETIRED_WORDS.filter((w) => html.replace(/&#x27;/g, "'").includes(w))

function htmlFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = join(dir, name)
    if (statSync(full).isDirectory()) return htmlFiles(full)
    return name.endsWith('.html') ? [full] : []
  })
}

describe('Retired words (cr-2-1, cr-2-2, cr-2-3; BA-4, MK-1, MK-7): searched in the built output', () => {
  it('no built page of any of the four languages holds a retired sentence', async () => {
    const outDir = mkdtempSync(join(tmpdir(), 'web-retired-'))
    const result = await buildSite({
      productRoot: PRODUCT_ROOT,
      configPath: writeConfig(mkdtempSync(join(tmpdir(), 'web-retired-config-')), 'sample'),
      outDir,
      contentDir: REAL_CONTENT,
      images: () => [THEATRE],
    })
    for (const lang of ALL_LANGS)
      expect(result.manifest.pages.filter((p) => p.lang === lang).length, lang).toBeGreaterThan(5)
    const files = htmlFiles(join(outDir, 'public'))
    const hits = files.flatMap((f) => retiredIn(readFileSync(f, 'utf8')).map((w) => `${f}: ${w}`))
    expect(hits).toEqual([])
  }, 120_000)

  it('the search can fail: it finds each retired sentence in a page that holds them', () => {
    expect(retiredIn(`<p>${RETIRED_WORDS.join(' ').replace("'", '&#x27;')}</p>`)).toEqual(
      RETIRED_WORDS,
    )
  })
})
