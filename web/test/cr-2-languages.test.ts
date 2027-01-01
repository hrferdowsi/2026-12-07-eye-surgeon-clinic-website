// cr-2-T6: the four-language shell. Arabic and Tajik key pages built from the existing templates;
// digits, dates, the language switch, fonts, the D18 link rule and the loader's checks. Expected
// values come from the configuration and the dictionaries (standards 13a); Arabic literals live in
// test/support/ar/ (the repository scan's Persian-letter rule skips that directory).
import { cpSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { instantOf, paths, type Lang } from '@clinic/shared'
import { PRODUCT_ROOT, testConfig, writeConfig } from '@clinic/shared/fixtures'
import { beforeAll, describe, expect, it } from 'vitest'
import { buildSite, checkFonts, type BuildResult } from '../src/build/build.js'
import { BUDGETS, checkBudgets } from '../src/build/budget.js'
import { drawnText } from '../src/build/font-check.js'
import { servedFonts } from '../src/build/font-source.js'
import { portalStates } from '../src/fixtures/portal.js'
import { portalStaffStates } from '../src/fixtures/staff.js'
import { galleryStates } from '../src/fixtures/states.js'
import { ContentError, loadContent } from '../src/content/loader.js'
import { cityLine, clock, digits, formatDay, formatPhone, hoursLine } from '../src/format.js'
import { persianDate, whenLabel } from '../src/format-time.js'
import { IN_ENGLISH_AR, JALALI_MONTHS_AR } from '../src/i18n/ar.js'
import { dict } from '../src/i18n/index.js'
import { LANG_INFO } from '../src/i18n/langs.js'
import { staffFa } from '../src/i18n/staff.js'
import { IN_ENGLISH_TG, JALALI_MONTHS_TG } from '../src/i18n/tg.js'
import { THEATRE } from '../src/images/manifest.js'
import { createRenderer } from '../src/renderer.js'
import { fontPathsIn, fontsOf, PAGE_FONTS } from '../src/styles/fonts.js'
import { fixtureContent } from './support/content-fixture.js'

const tmp = () => mkdtempSync(join(tmpdir(), 'web-cr2-'))
const config = testConfig('sample')
const IN_ENGLISH: Record<'ar' | 'tg', string> = { ar: IN_ENGLISH_AR, tg: IN_ENGLISH_TG }
/** Persian yeh and keheh; Persian and Arabic-Indic digits (BA-11). */
const NOT_ON_ARABIC = /[یک۰-۹٠-٩]/u
const ARABIC_SCRIPT = /[؀-ۿ]/u

let outDir: string
let result: BuildResult
let served: Map<string, Buffer>
beforeAll(async () => {
  served = await servedFonts()
  outDir = tmp()
  result = await buildSite({
    productRoot: PRODUCT_ROOT,
    configPath: writeConfig(tmp(), 'sample'),
    outDir,
    states: false,
    contentDir: fixtureContent(join(tmp(), 'content')),
    images: () => [THEATRE],
  })
}, 300_000)
const html = (path: string) => readFileSync(join(outDir, 'public', path, 'index.html'), 'utf8')
const pagesIn = (lang: Lang) => result.manifest.pages.filter((p) => p.lang === lang)

describe('standards 13b, BA-11, MK-11: digits and dates', () => {
  const instant = '2026-12-12T12:45:00Z'
  it('Latin digits on English, Arabic and Tajik pages; Persian digits on Persian pages', () => {
    for (const lang of ['en', 'ar', 'tg'] as const) {
      expect(digits('16:30 2026', lang)).toBe('16:30 2026')
      expect(clock('16:00', lang)).toBe('16:00')
      expect(formatPhone(config.office.phone, lang)).toMatch(/^\+98 [\d ]+$/)
    }
    expect(digits('16', 'fa')).toBe('۱۶')
  })

  it('Gregorian dates in Tehran time with Latin digits; the Tehran-time label in the page language', () => {
    for (const lang of ['ar', 'tg'] as const) {
      expect(formatDay('2026-12-12', lang)).toContain('2026')
      expect(formatDay('2026-12-12', lang)).not.toMatch(NOT_ON_ARABIC)
      const when = whenLabel(instant, lang)
      expect(when).toContain('16:15')
      expect(when).toContain(dict(lang).tehranTime)
      expect(when).not.toMatch(/[۰-۹٠-٩]/u)
    }
  })

  it('DS-24 (shell part): the Persian-calendar date is available in Arabic and Tajik, Latin digits', () => {
    for (const lang of ['ar', 'tg'] as const) {
      const jalali = persianDate(instant, lang)
      expect(jalali).toContain('1405')
      expect(jalali).toContain('21')
      expect(jalali).not.toMatch(/[۰-۹٠-٩]/u)
    }
    expect(persianDate(instantOf('2026-12-12'), 'en')).toMatch(/Azar 1405$/)
  })

  it('DS-24, four-language-gaps decision 4: the ar and tg Jalali month comes from the dictionary, not ICU', () => {
    expect(JALALI_MONTHS_AR).toHaveLength(12)
    expect(JALALI_MONTHS_TG).toHaveLength(12)
    // 12 December 2026 is 21 Azar 1405; 21 March 2027 is 1 Farvardin 1406; 20 March 2027 is
    // 29 Esfand 1405 (the year's turn).
    const azar: Record<'ar' | 'tg', string> = {
      ar: 'السبت 21 آذر 1405',
      tg: 'шанбе, 21 Озар 1405',
    }
    for (const lang of ['ar', 'tg'] as const) {
      expect(persianDate(instantOf('2026-12-12'), lang)).toBe(azar[lang])
      const months = lang === 'ar' ? JALALI_MONTHS_AR : JALALI_MONTHS_TG
      expect(persianDate(instantOf('2027-03-21'), lang)).toContain(`1 ${months[0] ?? ''} 1406`)
      expect(persianDate(instantOf('2027-03-20'), lang)).toContain(`29 ${months[11] ?? ''} 1405`)
    }
  })

  it('cityLine: ar and tg give the city and country in their own language, not the English words', () => {
    const country = (lang: Lang) => new Intl.DisplayNames(lang, { type: 'region' }).of('IR') ?? ''
    for (const lang of ['ar', 'tg'] as const) {
      const line = cityLine(config, lang)
      expect(line).toContain(config.office.postal.locality[lang])
      expect(line).toContain(country(lang))
      expect(line).not.toContain('Tehran')
    }
    expect(cityLine(config, 'en')).toBe('Tehran, Iran')
  })

  it('the hours line in ar and tg uses its own words and Latin times', () => {
    for (const lang of ['ar', 'tg'] as const) {
      const line = hoursLine(config, lang)
      expect(line).toContain(config.hours.opens)
      expect(line).toContain(dict(lang).weekdays.sat)
    }
  })
})

describe('BA-5, BA-6: Arabic and Tajik key pages from the existing templates', () => {
  it('BA-5: /ar/ and /tg/ home, about, office, the areas, abroad and privacy are built with lang and dir', () => {
    for (const lang of ['ar', 'tg'] as const) {
      const expected = [
        paths.home(lang),
        paths.about(lang),
        paths.office(lang),
        paths.abroad(lang),
        paths.privacy(lang),
        ...config.areas.list.map((a) => paths.area(lang, a.id)),
      ].sort()
      expect(
        pagesIn(lang)
          .map((p) => p.path)
          .sort(),
      ).toEqual(expected)
      for (const path of expected)
        expect(html(path)).toContain(`<html lang="${lang}" dir="${LANG_INFO[lang].dir}">`)
    }
  })

  it('DS-94 (cr-10-1): on a page in Persian and English only the language control, in the strip above the header, lists those two', () => {
    for (const [path, lang] of [
      ['/strabismus/children/', 'fa'],
      ['/en/strabismus/children/', 'en'],
      ['/articles/', 'fa'],
    ] as const) {
      const page = html(path)
      const strip =
        /<nav class="langbar on-dark" aria-label="[^"]+"><div class="langbar__in">(<details class="lang"[\s\S]*?<\/details>)<a class="top__signin"[\s\S]*?<\/a><\/div><\/nav><header/.exec(
          page,
        )?.[1] ?? ''
      const links = [
        ...strip.matchAll(/<a href="[^"]+" lang="(\w+)" dir="(\w+)" hrefLang="(\w+)"[^>]*>/g),
      ]
      expect(
        links.map((m) => m[1]),
        path,
      ).toEqual(['fa', 'en'])
      for (const m of links) expect(m[3]).toBe(m[1])
      expect(strip.match(/aria-current="true"/g), path).toHaveLength(1)
      expect(strip, path).toMatch(new RegExp(`lang="${lang}"[^>]*aria-current="true"`))
    }
  })

  it('MK-16, R43: no Arabic or Tajik page links to the call request or shows the request form', () => {
    for (const lang of ['ar', 'tg'] as const)
      for (const p of pagesIn(lang)) {
        const page = html(p.path)
        expect(page, p.path).not.toContain(paths.request(lang))
        expect(page, p.path).not.toContain('#request')
        expect(page, p.path).not.toContain('data-form-region="request"')
      }
  })

  it('BA-5: the error pages exist in four languages', () => {
    for (const lang of ['ar', 'tg'] as const) {
      const file = result.manifest.errorPages[lang].notFound
      const page = readFileSync(join(outDir, file), 'utf8')
      expect(page).toContain(`<html lang="${lang}"`)
      expect(page).toContain(dict(lang).forms.errorPage.notFound)
    }
  })
})

describe('BA-11, MK-11: the letters and digits of every built Arabic and Tajik page', () => {
  it('every Arabic page: no U+06CC, U+06A9, Persian or Arabic-Indic digit in the text it draws', () => {
    for (const p of pagesIn('ar')) {
      const text = drawnText(html(p.path), 'ar')
      expect(text.length).toBeGreaterThan(200)
      expect(NOT_ON_ARABIC.exec(text), p.path).toBeNull()
    }
  })

  it('every Tajik page: Cyrillic or Latin letters and Latin digits only', () => {
    for (const p of pagesIn('tg')) {
      const text = drawnText(html(p.path), 'tg')
      expect(ARABIC_SCRIPT.exec(text), p.path).toBeNull()
      const digitsUsed = text.match(/\p{Nd}/gu) ?? []
      expect(
        digitsUsed.filter((d) => !/[0-9]/.test(d)),
        p.path,
      ).toEqual([])
      expect(text).toMatch(/[ғӣқӯҳҷ]/u)
    }
  })

  it('the check can fail: it finds the Persian letters and digits in a seeded Arabic page', () => {
    const seeded = '<html lang="ar"><body><p>ی ک ۱ ١</p><p lang="fa">فارسی</p></body></html>'
    expect(drawnText(seeded, 'ar').match(new RegExp(NOT_ON_ARABIC, 'gu'))).toHaveLength(4)
  })
})

describe('BA-12, DS-8: fonts', () => {
  it('Arabic pages use the Persian file and the Latin file for digits; Tajik pages the Noto Sans files', () => {
    expect(PAGE_FONTS.ar).toEqual(['vazirmatn-nl.woff2', 'atkinson-hyperlegible-next.woff2'])
    expect(PAGE_FONTS.tg.every((f) => f.startsWith('noto-sans-'))).toBe(true)
    for (const lang of ['fa', 'en', 'ar'] as const)
      expect(PAGE_FONTS[lang].some((f) => f.startsWith('noto-sans-'))).toBe(false)
  })

  it('no Persian, English or Arabic page names the Tajik files beyond their unicode-range @font-face rules', () => {
    for (const lang of ['fa', 'en', 'ar'] as const)
      for (const p of pagesIn(lang)) {
        const page = html(p.path)
        expect(page, p.path).not.toMatch(/rel="preload"[^>]*noto-sans/)
      }
    const css = result.css.public
    for (const m of css.matchAll(/([^{}]*)\{[^}]*font-family:[^;}]*["']Noto Sans["']/g)) {
      const selector = (m[1] ?? '').trim()
      expect(selector, selector).toMatch(/^(@font-face|html\[lang='tg'\] body)$/)
    }
    for (const m of css.matchAll(/@font-face\{font-family:"Noto Sans"[^}]*\}/g))
      expect(m[0]).toContain('unicode-range:')
  })

  it('cr-11-c18-tech-lead-1: a page preloads every font file of its language, the main one first, and no other: built pages and those the server renders', () => {
    const count = { fa: 1, en: 1, ar: 2, tg: 3 } as const
    const renderer = createRenderer(outDir)
    const error = { status: 404 } as const
    for (const lang of ['fa', 'en', 'ar', 'tg'] as const) {
      const files = PAGE_FONTS[lang].map((name) => result.manifest.assets[name])
      expect(files, lang).toHaveLength(count[lang])
      const built = pagesIn(lang)
      expect(built.length, lang).toBeGreaterThan(0)
      for (const [name, page] of [
        ...built.map((p) => [p.path, html(p.path)] as const),
        [`${lang} error page`, renderer.error(error, lang)] as const,
      ]) {
        const links = [...page.matchAll(/<link rel="preload" as="font"[^>]*>/g)].map((m) => m[0])
        expect(
          links.map((l) => /href="([^"]+)"/.exec(l)?.[1]),
          name,
        ).toEqual(files)
        for (const link of links) expect(link, name).toContain('crossorigin="anonymous"')
      }
    }
  })

  it('cr-11-c18-tech-lead-1: the paths come from the stylesheet; a file it does not name is not made up', () => {
    const css = result.css.public
    expect(fontPathsIn(css, 'tg')).toEqual(PAGE_FONTS.tg.map((n) => result.manifest.assets[n]))
    expect(fontPathsIn('@font-face{src:url("/assets/noto-sans-latin.0a.woff2")}', 'tg')).toEqual([
      '/assets/noto-sans-latin.0a.woff2',
    ])
    expect(fontPathsIn('', 'ar')).toEqual([])
  })

  it('every character a page draws is in a font file assigned to it (the build checks it)', () => {
    expect(() => {
      checkFonts(
        result.manifest.pages.map((p) => ({ ...p, html: html(p.path) })),
        served,
      )
    }).not.toThrow()
  })

  it('the font check can fail: a character no assigned font draws stops the build, named', () => {
    const page = (lang: Lang, text: string) => ({
      path: `/${lang}/x/`,
      lang,
      html: `<html lang="${lang}"><body><p>${text}</p></body></html>`,
    })
    expect(() => {
      checkFonts([page('tg', 'Салом 漢')], served)
    }).toThrow(/\/tg\/x\/: 漢 \(U\+6F22\)/)
    expect(() => {
      checkFonts([page('ar', '漢')], served)
    }).toThrow(/U\+6F22/)
    expect(() => {
      checkFonts([page('ar', 'abc 123')], served)
    }).not.toThrow()
  })

  // (cr-11-T6) The trimmed files. The measured bytes are in build/cr-11/cycle-1-frontend-developer.md;
  // the limits are standards 13h's.
  it('cr-11-T6, standards 13h: the font bytes of a page in each language are within the limits', () => {
    for (const lang of ['fa', 'en', 'ar', 'tg'] as const) {
      const bytes = fontsOf(lang).reduce((n, f) => n + (served.get(f.name)?.length ?? Infinity), 0)
      expect(bytes, lang).toBeLessThanOrEqual(BUDGETS.fonts[lang])
      expect(bytes, lang).toBeGreaterThan(10_000)
      for (const w of result.weights.filter((x) => x.lang === lang)) expect(w.fonts).toBe(bytes)
    }
    expect(result.report).toMatch(/fonts +\d+\.\d kB/)
  })

  it('cr-11-T6: fonts over their limit fail the build, naming the page', () => {
    const over = checkBudgets(result.weights, {
      ...BUDGETS,
      fonts: { ...BUDGETS.fonts, tg: 10_000 },
    })
    expect(over.length).toBeGreaterThan(0)
    for (const line of over) expect(line).toMatch(/^\/tg\/.*: fonts \d+ B over 10000 B$/)
  })

  it('cr-11-T6: a letter missing from the Persian or the English file fails the build too; Latin on a Persian page is the system font by design', () => {
    const page = (lang: Lang, text: string) => ({
      path: `/${lang}/x/`,
      lang,
      html: `<html lang="${lang}"><body><p>${text}</p></body></html>`,
    })
    const check = (lang: Lang, text: string) => () => {
      checkFonts([page(lang, text)], served)
    }
    expect(check('fa', 'گچ پژ ۱۲۳ «آ» (ئ) ١٢ LASIK © 2026')).not.toThrow()
    expect(check('fa', 'ٹ')).toThrow(/U\+0679/)
    expect(check('en', 'Café 12:30 – “x”')).not.toThrow()
    expect(check('en', 'ص')).toThrow(/U\+0635/)
    for (const lang of ['fa', 'en', 'tg'] as const)
      expect(check(lang, '漢'), lang).toThrow(/U\+6F22/)
  })

  it('cr-11-T6: the pages the server draws (every gallery state) hold no character their fonts lost', () => {
    const renderer = createRenderer(outDir)
    const pages = (['fa', 'en'] as const).flatMap((lang) => [
      ...[...galleryStates(config), ...portalStates()].map((s) => ({
        path: `${lang}/${s.id}`,
        lang,
        html: s.render(renderer, lang),
      })),
      ...portalStaffStates(config, lang).map((s) => ({
        path: `${lang}/${s.id}`,
        lang,
        html: s.render(renderer),
      })),
    ])
    expect(pages.length).toBeGreaterThan(200)
    // A person's name typed in Persian is drawn by the system font on an English page.
    for (const p of pages)
      if (p.lang === 'en') p.html = p.html.replace(/\p{Script_Extensions=Arabic}/gu, '')
    expect(() => {
      checkFonts(pages, served)
    }).not.toThrow()
  })

  it("cr-11-T6: no font face replaces the text that is drawn (cr-11-T178), each holds the weights 400 to 800 and is the site's own file", () => {
    for (const css of [result.css.public, result.css.staff, result.css.portal]) {
      const own = [...css.matchAll(/@font-face\{[^}]*src:url[^}]*\}/g)].map((m) => m[0])
      expect(own).toHaveLength(5)
      for (const face of own) {
        expect(face).toContain('font-display:optional')
        expect(face).toContain('font-weight:400 800')
        expect(face).toMatch(/src:url\("\/assets\//)
      }
    }
  })
})

describe('BA-10, MK-10, D18: links on Arabic and Tajik pages', () => {
  it('every link that leaves the page language goes to /en/ with hreflang="en" and words naming English; none to a Persian page', () => {
    for (const lang of ['ar', 'tg'] as const) {
      let english = 0
      for (const p of pagesIn(lang)) {
        // The language control (DS-94) is the one place a page links to its other languages.
        const page = html(p.path)
          .replace(/<details class="lang"[\s\S]*?<\/details>/, '')
          // (cr-10-8) the "EN" tag is for the eye; the link's name says it in words
          .replace(/<span class="top__en"[^>]*>EN<\/span>/, '')
        for (const m of page.matchAll(/<a ([^>]*)>([\s\S]*?)<\/a>/g)) {
          const attrs = m[1] ?? ''
          const href = /href="([^"]*)"/.exec(attrs)?.[1] ?? ''
          if (/^(tel:|https:|#)/.test(href)) continue
          if (href.startsWith(`/${lang}/`)) continue
          expect(href, `${p.path}: ${href}`).toMatch(/^\/en\//)
          expect(attrs, `${p.path}: ${href}`).toContain('hrefLang="en"')
          expect(m[2]?.replace(/<[^>]*>/g, '').trim(), href).toMatch(
            new RegExp(`${IN_ENGLISH[lang].replace(/[()]/g, '\\$&')}$`),
          )
          english++
        }
      }
      expect(english, lang).toBeGreaterThan(0)
    }
  })
})

describe('contract cr-2, "Content files": the loader reads ar/ and tg/', () => {
  const withFile = (rel: string, text: string) => {
    const dir = fixtureContent(join(tmp(), 'content'))
    mkdirSync(join(dir, rel, '..'), { recursive: true })
    writeFileSync(join(dir, rel), text)
    return dir
  }
  const problemsOf = (dir: string) => {
    try {
      loadContent(dir, config)
      return ''
    } catch (e) {
      if (e instanceof ContentError) return e.message
      throw e
    }
  }
  const page = (body: string) => `---\ntitle: x\ndescription: x\nheading: x\n---\n\n${body}\n`

  it('BA-5: a topic, article or questions file under ar/ or tg/ fails the build', () => {
    for (const rel of [
      'ar/topics/strabismus/children.md',
      'tg/articles/sample.md',
      'tg/pages/questions.md',
    ])
      expect(problemsOf(withFile(rel, page('x'))), rel).toContain(`${rel}: not a key page`)
  })

  it('a missing key-page file in ar/ or tg/ fails the build', () => {
    const dir = fixtureContent(join(tmp(), 'content'))
    rmSync(join(dir, 'tg', 'pages', 'privacy.md'))
    expect(problemsOf(dir)).toContain('tg/pages/privacy.md: missing (key page)')
  })

  it('D18: a link to an English-only page without the words "(in English)" fails; one to no page fails', () => {
    const fixtures = readFileSync(
      join(fixtureContent(join(tmp(), 'c')), 'tg', 'pages', 'abroad.md'),
      'utf8',
    )
    const bare = fixtures.replace(`(${IN_ENGLISH_TG.slice(1, -1)})`, '')
    const dir = withFile('tg/pages/abroad.md', bare)
    expect(problemsOf(dir)).toContain('leads to the English page; its text must end with')
    const nowhere = withFile('tg/pages/abroad.md', `${fixtures}\n[x](/no-such-page/)\n`)
    expect(problemsOf(nowhere)).toContain('link "/no-such-page/": no such page on the site')
  })

  it('BA-11: Persian yeh or keheh in an Arabic file fails the build', () => {
    const dir = fixtureContent(join(tmp(), 'content'))
    const file = join(dir, 'ar', 'pages', 'privacy.md')
    writeFileSync(file, `${readFileSync(file, 'utf8')}\nکی\n`)
    expect(problemsOf(dir)).toContain('ar/pages/privacy.md: line')
  })

  it('the real content set loads in four languages', () => {
    const dir = join(tmp(), 'real')
    cpSync(join(PRODUCT_ROOT, 'content'), dir, { recursive: true })
    const content = loadContent(dir, config)
    expect(content.ar.areas).toHaveLength(config.areas.list.length)
    expect(content.tg.pages.abroad).toBeDefined()
    expect(content.ar.topics).toEqual([])
  })
})

describe('BA-5 (staff side): the office sees the two new languages by name', () => {
  it('«عربی» and «تاجیکی» on the staff pages', () => {
    expect(staffFa.row.langs.ar).toBe('عربی')
    expect(staffFa.row.langs.tg).toBe('تاجیکی')
    expect(staffFa.week.langLine({ fa: '۱', en: '۲', ar: '۳', tg: '۴' }, '۵', '۶')).toContain(
      'عربی ۳، تاجیکی ۴',
    )
  })
})
