// W3: the shared layout and the home page, rendered from the fixtures' configurations.
import type { Lang, SiteConfig } from '@clinic/shared'
import { testConfig, type ConfigVariant } from '@clinic/shared/fixtures'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { readAreas, readArticles } from '../src/build/content.js'
import type { PageContext } from '../src/components/context.js'
import { formatPhone, telHref } from '../src/format.js'
import { LANG_INFO } from '../src/i18n/langs.js'
import { HomePage } from '../src/pages/home.js'
import { sampleFixtureContent } from './support/content-fixture.js'

const content = sampleFixtureContent()

function render(variant: ConfigVariant | SiteConfig, lang: Lang): string {
  const config = typeof variant === 'string' ? testConfig(variant) : variant
  const ctx: PageContext = {
    config,
    lang,
    areas: readAreas(content, config, lang),
    articles: readArticles(content, config, lang),
    images: new Map(),
  }
  return renderToStaticMarkup(createElement(HomePage, { ctx }))
}

const sections = (html: string) =>
  [...html.matchAll(/aria-labelledby="(h-[a-z]+)"/g)].map((m) => m[1])

describe('home page and layout', () => {
  it('M1, R12a: the hero names every configured area from the content files, in the configured order', () => {
    const config = testConfig('sample')
    for (const lang of ['fa', 'en'] as const) {
      const areas = readAreas(content, config, lang)
      expect(areas.map((a) => a.id)).toEqual(config.areas.list.map((a) => a.id))
      expect(render('sample', lang)).toContain(
        `<p class="hero__areas">${areas.map((a) => a.name).join(' · ')}</p>`,
      )
    }
  })

  it('R4, cr-1-8: call controls carry the one office number as digits, Persian digits on the Persian page', () => {
    const { phone } = testConfig('sample').office
    for (const lang of ['fa', 'en'] as const) {
      const html = render('sample', lang)
      expect(html).toContain(`href="${telHref(phone)}"`)
      expect(html).toContain(`<bdi>${formatPhone(phone, lang)}</bdi>`)
      expect(new Set([...html.matchAll(/href="tel:([^"]+)"/g)].map((m) => m[1]))).toEqual(
        new Set([phone]),
      )
    }
  })

  it('R10: on the English page the abroad box follows the areas; on the Persian page it is last', () => {
    expect(sections(render('sample', 'en'))).toEqual([
      'h-areas',
      'h-abroad',
      'h-book',
      'h-doc',
      'h-office',
      'h-read',
    ])
    expect(sections(render('sample', 'fa'))).toEqual([
      'h-areas',
      'h-book',
      'h-doc',
      'h-office',
      'h-read',
      'h-abroad',
    ])
  })

  it('M5: an unset value renders nothing; set, it appears', () => {
    const config = testConfig('sample')
    const unset = render({ ...config, doctor: { ...config.doctor, fellowship_line: null } }, 'en')
    expect(unset).not.toContain('hero__fellow')
    expect(render('sample', 'en')).not.toContain('licence')
    for (const variant of ['sample', 'filled'] as const) {
      const line = testConfig(variant).doctor.fellowship_line
      if (line !== null)
        expect(render(variant, 'en')).toContain(
          `<p class="hero__fellow">${line.en.replace(/&/g, '&amp;')}</p>`,
        )
    }
  })

  it('R7: the filled licence box is the first thing on the sheet, as a band', () => {
    const html = render('filled', 'fa')
    expect(html).toContain('<main id="main" class="licence-first">')
    expect(html).toMatch(
      /<div class="sheet"><aside class="wrap licence-slot" aria-label="پروانهٔ تبلیغات"><div class="licence-band">/,
    )
  })

  it('architecture section 3.5: no inline style or event attribute; the leaves and iris use classes', () => {
    const html = render('sample', 'fa')
    expect(html).not.toMatch(/\s(?:style|on[a-z]+)=/)
    expect(html).toContain('class="leaf c1 i0"')
    expect(html).toContain('<g class="mv">')
  })

  it('R6: the identity switches remove the sprig, strings and mark', () => {
    const config = testConfig('sample')
    const off = {
      ...config,
      identity: { ...config.identity, sprig: false, strings: false, eye_mark: false },
    }
    const ctx: PageContext = {
      config: off,
      lang: 'fa',
      areas: readAreas(content, off, 'fa'),
      articles: [],
      images: new Map(),
    }
    const html = renderToStaticMarkup(createElement(HomePage, { ctx }))
    expect(html).not.toContain('class="branch"')
    expect(html).not.toContain('class="strings"')
    expect(html).not.toContain('class="mark"')
    expect(html).not.toContain('h-read')
  })

  it('design "Header": the menu is a native details element with the areas, three pages and two more', () => {
    const html = render('sample', 'fa')
    const panel = /<nav class="menu__panel"[^>]*><ul>([\s\S]*?)<\/ul>/.exec(html)?.[1] ?? ''
    expect(panel.match(/<li/g)).toHaveLength(testConfig('sample').areas.list.length + 5)
    expect(html).toContain('<details class="menu"><summary>')
    expect(html).not.toMatch(/class="lang( sys)?"/)
  })

  it('DS-3: a four-language page has the switch: a disclosure with the globe, the name, and four links in fixed order', () => {
    for (const lang of ['fa', 'en', 'ar', 'tg'] as const) {
      const html = render('sample', lang)
      const sw = /<details class="langs">([\s\S]*?)<\/details>/.exec(html)?.[1] ?? ''
      expect(sw, lang).toContain('<svg class="icon"')
      const links = [...sw.matchAll(/<a href="([^"]*)" lang="(\w+)" dir="(\w+)" hrefLang="(\w+)"/g)]
      expect(
        links.map((m) => m[2]),
        lang,
      ).toEqual(['fa', 'en', 'ar', 'tg'])
      expect(links.map((m) => m[1])).toEqual(['/', '/en/', '/ar/', '/tg/'])
      for (const m of links) expect(m[4]).toBe(m[2])
      expect(links.map((m) => m[3])).toEqual(['rtl', 'ltr', 'rtl', 'ltr'])
      expect(sw.match(/aria-current="true"/g)).toHaveLength(1)
      expect(sw).toMatch(new RegExp(`lang="${lang}"[^>]*aria-current="true"`))
    }
    for (const lang of ['ar', 'tg'] as const)
      expect(render('sample', lang)).toContain(
        `<span class="vh">${LANG_INFO[lang].languageWord}: </span><span class="langs__name">${LANG_INFO[lang].name}</span>`,
      )
    expect(render('sample', 'tg')).toContain(
      '<span class="vh">Забон: </span><span class="langs__name">Тоҷикӣ</span>',
    )
  })
})
