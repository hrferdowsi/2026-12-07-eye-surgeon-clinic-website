// cr-11-T17: the phone field as the build and the renderer write it (R20b; BA-139, BA-140, DS-158;
// standards 13h budgets; content/messages.md, "The phone field in three parts").
import { mkdtempSync, readFileSync, readdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { brotliCompressSync, constants } from 'node:zlib'
import {
  callingCodeInUse,
  callingCodeOf,
  countryCodes,
  phoneCountries,
  type Lang,
} from '@clinic/shared'
import { PRODUCT_ROOT, testConfig, writeConfig } from '@clinic/shared/fixtures'
import { beforeAll, describe, expect, it } from 'vitest'
import { buildSite } from '../src/build/build.js'
import { galleryStates } from '../src/fixtures/states.js'
import { countryName } from '../src/format.js'
import { dict } from '../src/i18n/index.js'
import { THEATRE } from '../src/images/manifest.js'
import { createRenderer } from '../src/renderer.js'
import { fixtureContent } from './support/content-fixture.js'

const LANGS = ['fa', 'en', 'ar', 'tg'] as const
const config = testConfig('sample')
const pages = new Map<string, string>()
let outDir = ''

beforeAll(async () => {
  const tmp = () => mkdtempSync(join(tmpdir(), 'web-phone-'))
  outDir = tmp()
  await buildSite({
    productRoot: PRODUCT_ROOT,
    configPath: writeConfig(tmp(), 'sample'),
    outDir,
    contentDir: fixtureContent(join(tmp(), 'content')),
    images: () => [THEATRE],
  })
  const renderer = createRenderer(outDir)
  for (const s of galleryStates(config))
    for (const lang of LANGS)
      if (s.coreOnly !== true || lang === 'fa' || lang === 'en')
        pages.set(`${lang}/${s.id}`, s.render(renderer, lang))
})

const abroad = (lang: Lang) =>
  readFileSync(join(outDir, 'public', lang === 'fa' ? '' : lang, 'abroad', 'index.html'), 'utf8')
const list = (html: string, name: string) =>
  new RegExp(`<select[^>]*name="${name}".*?</select>`, 's').exec(html)?.[0] ?? ''
const codes = (select: string) =>
  [...select.matchAll(/<option value="([A-Z]{2})"/g)].map((m) => m[1] ?? '')
const br = (s: string) =>
  brotliCompressSync(s, { params: { [constants.BROTLI_PARAM_QUALITY]: 11 } }).length

describe('cr-11-T17: the list of countries', () => {
  it('BA-139: the eleven of the configuration first, every country of the abroad form with a code after them by name, "another country" last', () => {
    for (const lang of LANGS) {
      const select = list(abroad(lang), 'tel_country')
      const got = codes(select)
      const first = config.phone.countries
      expect(got.slice(0, first.length)).toEqual(first)
      expect([...got].sort()).toEqual([...phoneCountries(config)].sort())
      const rest = got.slice(first.length).map((c) => countryName(c, lang))
      const order = new Intl.Collator(lang)
      expect([...rest].sort((a, b) => order.compare(a, b))).toEqual(rest)
      expect(select).toMatch(
        new RegExp(`<option value="other">${dict(lang).forms.phone.other}</option></select>$`),
      )
      for (const c of got)
        expect(select).toContain(`<option value="${c}" data-cc="${callingCodeOf(c) ?? ''}"`)
    }
  })

  it('the removed country is in no list, and its name and code are on no built page of the four languages', () => {
    const removed = config.abroad.removed_countries
    expect(removed.length).toBeGreaterThan(0)
    const files = readdirSync(join(outDir, 'public'), { recursive: true, encoding: 'utf8' })
    const html = files.filter((f) => f.endsWith('.html'))
    expect(html.length).toBeGreaterThan(20)
    const texts = [
      ...html.map((f) => [f, readFileSync(join(outDir, 'public', f), 'utf8')] as const),
      ...pages,
    ]
    for (const code of removed)
      for (const [f, text] of texts) {
        expect(text, f).not.toContain(`value="${code}"`)
        for (const lang of LANGS)
          expect(text.includes(countryName(code, lang)), `${f}: ${lang}`).toBe(false)
      }
    // Every code the page carries belongs to a country of the list; none is left as a bare number.
    for (const lang of LANGS)
      for (const m of abroad(lang).matchAll(/data-cc="(\d+)"/g))
        expect(phoneCountries(config).map(callingCodeOf)).toContain(m[1])
  })

  it('manager’s decision 31: the four short Arabic names in both lists and the line, their long forms nowhere', () => {
    const html = abroad('ar')
    const long = new Intl.DisplayNames('ar', { type: 'region' })
    for (const [code, short] of [
      ['SA', 'السعود\u064aة'],
      ['AE', 'الإمارات'],
      ['HK', 'هونغ \u0643ونغ'],
      ['MO', 'ما\u0643او'],
    ] as const) {
      for (const name of ['country', 'tel_country'])
        expect(list(html, name), `${name} ${code}`).toMatch(
          new RegExp(`<option value="${code}"[^>]*>${short}</option>`),
        )
      expect(html).not.toContain(`>${long.of(code) ?? code}<`)
    }
  })

  it('standards 13h: the list adds at most 4 kB (Brotli) and its second use at most 0.3 kB', () => {
    const cost: Record<string, [number, number]> = {}
    for (const lang of LANGS) {
      const html = abroad(lang)
      const one = html.replace(list(html, 'tel_country'), '')
      const none = one.replace(list(html, 'country'), '')
      cost[lang] = [br(one) - br(none), br(html) - br(one)]
      expect(cost[lang][0], lang).toBeLessThanOrEqual(4_000)
      expect(cost[lang][1], lang).toBeLessThanOrEqual(300)
    }
  })
})

describe('cr-11-T17: the field on every form', () => {
  const FIELDS = [
    ['booking', 'b', LANGS],
    ['request-invalid', 'r', ['fa', 'en']],
    ['check', 'c', LANGS],
  ] as const
  it('Q2, BA-139: country, code, number and the served country, opening with Iran and 98, each with its own label; the line names both', () => {
    for (const [id, prefix, langs] of FIELDS)
      for (const lang of langs) {
        const whole = pages.get(`${lang}/${id}`) ?? ''
        const at = whole.indexOf(`id="${prefix}-tel_country"`)
        const html = whole.slice(
          whole.lastIndexOf('<fieldset', at),
          whole.indexOf('</fieldset>', at),
        )
        const t = dict(lang).forms.phone
        expect(html, `${lang} ${id}`).toContain('<input type="hidden" name="tel_was" value="IR"/>')
        for (const [field, label] of [
          ['tel_country', t.labels[0]],
          ['tel_cc', t.labels[1]],
          ['tel', t.labels[2]],
        ] as const)
          expect(html).toContain(`for="${prefix}-${field}">${label}</label>`)
        expect(html).toMatch(/name="tel_cc"[^>]*value="98"/)
        expect(html).toMatch(/<option value="IR"[^>]*selected=""/)
        expect(html).toContain(
          `<span>${countryName('IR', lang)}${t.sep}<bdi dir="ltr">+98</bdi></span>`,
        )
      }
  })

  it('BA-140: each refusal stands beside its own part in four languages, with what was sent kept; the office number is a link beside the field', () => {
    for (const lang of LANGS) {
      const t = dict(lang).forms.phone.errors
      for (const [id, field, code, sent] of [
        ['phone-unknown', 'tel_cc', 'invalid', ['999', 'other']],
        ['phone-mismatch', 'tel_cc', 'mismatch', ['992', 'IQ']],
        ['phone-digits', 'tel', 'digits', ['98', 'IR']],
      ] as const) {
        const html = pages.get(`${lang}/${id}`) ?? ''
        const line = new RegExp(`<p class="error" id="b-${field}-e">(.*?)</p>`, 's').exec(html)?.[1]
        const words = t[field]?.[code] ?? 'none'
        const [before = '', after] = words.split('{phone}')
        expect(line, `${lang} ${id}`).toContain(before)
        expect(html).not.toContain('{phone}')
        if (after !== undefined) expect(line).toContain(`<a href="tel:${config.office.phone}">`)
        expect(html).toMatch(
          new RegExp(
            `id="b-${field}"[^>]*aria-invalid="true"[^>]*aria-describedby="[^"]*b-${field}-e"`,
          ),
        )
        expect(html).toMatch(new RegExp(`name="tel_cc"[^>]*value="${sent[0]}"`))
        expect(html).toMatch(new RegExp(`<option value="${sent[1]}"[^>]*selected=""`))
      }
      // The line never says a country with the code of another.
      expect(pages.get(`${lang}/phone-mismatch`)).toMatch(/id="b-tel-s" role="status"><\/p>/)
      expect(pages.get(`${lang}/phone-unknown`)).toContain(
        `${dict(lang).forms.phone.other}${dict(lang).forms.phone.sep}<bdi dir="ltr">+999</bdi>`,
      )
    }
  })

  it('the cancel form of a booking sends the number on in the parts it came in', () => {
    // `pair` of the fixtures was sent by a page from before cr-11: the number alone goes on alone.
    const html = pages.get('en/check-result') ?? ''
    expect(html).toMatch(/action="\/en\/check\/cancel\/"[\s\S]*type="hidden" name="tel" value=/)
    expect(html).not.toMatch(/type="hidden" name="tel_cc"/)
  })

  it('every country the site offers has a code in use, so no choice of the list can be refused', () => {
    for (const c of phoneCountries(config))
      expect(callingCodeInUse(callingCodeOf(c) ?? '')).toBe(true)
    expect(countryCodes(config).length).toBeGreaterThan(200)
  })
})
