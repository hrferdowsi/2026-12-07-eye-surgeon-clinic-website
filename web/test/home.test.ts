// W3: the shared layout and the home page, rendered from the fixtures' configurations.
import type { Lang, SiteConfig } from '@clinic/shared'
import { testConfig, type ConfigVariant } from '@clinic/shared/fixtures'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { readAreas, readArticles } from '../src/build/content.js'
import type { PageContext } from '../src/components/context.js'
import { formatPhone, telHref } from '../src/format.js'
import { dict } from '../src/i18n/index.js'
import { LANG_INFO } from '../src/i18n/langs.js'
import { AboutPage } from '../src/pages/about.js'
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
      expect(html).toContain(`<bdi dir="ltr">${formatPhone(phone, lang)}</bdi>`)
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
      identity: { ...config.identity, sprig: false, strings: false, mark: false },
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
    // (cr-10-6) The strings, with the personal note, are on the about page only.
    const about = (c: SiteConfig) =>
      renderToStaticMarkup(createElement(AboutPage, { ctx: { ...ctx, config: c } }))
    expect(about(config)).toContain('class="strings"')
    expect(about(off)).not.toContain('class="strings"')
    expect(html).not.toContain('class="mark"')
    expect(html).not.toContain('h-read')
  })

  it('design "Header" (cr-4, DS-34): the menu is a native details element with the site’s pages and the area groups', () => {
    const html = render('sample', 'fa')
    expect(html).toContain('<details class="menu" name="top"><summary>')
    // (cr-11-T86) the site's own pages once; the areas twice, one copy shown at each width
    expect(html.match(/<ul class="msite" /g)).toHaveLength(1)
    expect(html.match(/<li class="mgroup">/g)).toHaveLength(
      2 * testConfig('sample').areas.list.length,
    )
    // (cr-10, DS-94) the home page has no strip: its language control is in the header's row.
    expect(html).not.toContain('class="langbar')
  })

  // MK-5: each language's own name in its own script.
  const NAMES: Record<string, string> = {
    fa: 'فارسی',
    en: 'English',
    ar: 'العربية',
    tg: 'Тоҷикӣ',
  }
  // The names each page's served fonts cannot draw (Vazirmatn: Arabic script; Atkinson: Latin;
  // Noto Sans: Latin and Cyrillic; the Arabic page has Vazirmatn and Atkinson).
  const SYS: Record<'fa' | 'en' | 'ar' | 'tg', string[]> = {
    fa: ['en', 'tg'],
    en: ['fa', 'ar', 'tg'],
    ar: ['tg'],
    tg: ['fa', 'ar'],
  }
  it('DS-94 (cr-10-1): the home page has one language control in the header row: the current name on its button, the four languages as plain links in its panel', () => {
    for (const lang of ['fa', 'en', 'ar', 'tg'] as const) {
      const html = render('sample', lang)
      const header = /<header[^>]*>([\s\S]*?)<\/header>/.exec(html)?.[1] ?? ''
      expect(html.match(/<details class="lang"/g), lang).toHaveLength(1)
      const [, button = '', list = ''] =
        /<details class="lang" name="top"><summary>([\s\S]*?)<\/summary><ul class="lang__panel on-light">([\s\S]*?)<\/ul><\/details>/.exec(
          header,
        ) ?? []
      expect(button.replace(/<[^>]*>/g, ''), lang).toBe(
        `${LANG_INFO[lang].languageWord}: ${NAMES[lang] ?? ''}`,
      )
      const links = [
        ...list.matchAll(
          /<a href="([^"]*)" lang="(\w+)" dir="(\w+)" hrefLang="(\w+)"([^>]*)>([^<]*)(?:<svg[\s\S]*?<\/svg>)?<\/a>/g,
        ),
      ]
      expect(
        links.map((m) => m[2]),
        lang,
      ).toEqual(['fa', 'en', 'ar', 'tg'])
      expect(links.map((m) => m[1])).toEqual(['/fa/', '/en/', '/ar/', '/tg/'])
      for (const m of links) expect(m[4]).toBe(m[2])
      expect(links.map((m) => m[3])).toEqual(['rtl', 'ltr', 'rtl', 'ltr'])
      expect(links.map((m) => m[6])).toEqual(['fa', 'en', 'ar', 'tg'].map((l) => NAMES[l]))
      expect(list.match(/aria-current="true"/g)).toHaveLength(1)
      // The tick beside the current one, and a name the page's own fonts cannot draw in the system
      // font (F9, DS-8, BA-12).
      expect(list.match(/<svg/g)).toHaveLength(1)
      for (const m of links)
        expect(m[5], `${lang}: ${m[2] ?? ''}`).toBe(
          m[2] === lang
            ? ' aria-current="true"'
            : SYS[lang].includes(m[2] ?? '')
              ? ' class="sys"'
              : '',
        )
    }
  })

  it('DS-97 (cr-10-8): the header links to the patients\u2019 sign-in; Arabic and Tajik to the English page, saying so', () => {
    for (const lang of ['fa', 'en', 'ar', 'tg'] as const) {
      const header = /<header[^>]*>([\s\S]*?)<\/header>/.exec(render('sample', lang))?.[1] ?? ''
      const [, attrs = '', inner = ''] =
        /<a class="top__signin"([^>]*)>([\s\S]*?)<\/a>/.exec(header) ?? []
      const english = lang === 'ar' || lang === 'tg'
      expect(attrs, lang).toBe(
        english
          ? ' href="/en/sign-in/" hrefLang="en"'
          : ` href="${lang === 'fa' ? '' : '/en'}/sign-in/"`,
      )
      const named = inner.replace(/<span class="top__en"[^>]*aria-hidden="true">EN<\/span>/, '')
      expect(named.replace(/<[^>]*>/g, ''), lang).toBe(dict(lang).nav.signIn)
      expect(named !== inner, lang).toBe(english)
    }
  })

  // The retired words are not pinned in the source by their own text: the sentences are read here.
  it('MK-51, cr-10-3 to cr-10-6: the new heading; no privacy line, caption or personal note on the home page, and the note on the about page in four languages', () => {
    const config = testConfig('sample')
    const HEADING: Record<Lang, string> = {
      fa: 'زمینه‌های تخصصی',
      en: 'Areas of practice',
      ar: 'مجالات الاختصاص',
      tg: 'Соҳаҳои табобат',
    }
    for (const lang of ['fa', 'en', 'ar', 'tg'] as const) {
      const html = render('sample', lang)
      expect(html).toContain(`id="h-areas">${HEADING[lang]}</h2>`)
      for (const old of [
        'What the doctor treats',
        'آنچه دکتر درمان',
        'Духтур чиро табобат',
        'What you write is used only',
        'آنچه می‌نویسید فقط',
        'Он чи менависед',
        '<figcaption',
        'class="strings"',
        'class="note"',
        config.doctor.personal_note[lang],
      ])
        expect(html, `${lang}: ${old}`).not.toContain(old)
      const about = renderToStaticMarkup(
        createElement(AboutPage, {
          ctx: {
            config,
            lang,
            areas: readAreas(content, config, lang),
            articles: [],
            images: new Map(),
          },
        }),
      )
      expect(about, lang).toContain(`<p>${config.doctor.personal_note[lang]}</p>`)
    }
  })
})
