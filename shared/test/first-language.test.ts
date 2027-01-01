// (cr-11-T100) R1a and R1b, openapi.yaml Q18 and Q19: the language of `/` (BA-136) and the value of
// the preferences cookie (BA-137).
import { describe, expect, it } from 'vitest'
import { prefsOf, rootLanguage } from '../src/core.js'
import { testConfig } from '../src/fixtures/index.js'

const config = testConfig('sample')
const english = {
  first_language: { ...config.first_language, elsewhere: 'english' as const },
}

/** Country, Accept-Language, then the language with `elsewhere` browser and english. */
const ROWS: [string | null, string | null, string, string][] = [
  ['IR', 'en-US', 'fa', 'fa'],
  ['AF', 'en-US', 'fa', 'fa'],
  ['IR', null, 'fa', 'fa'],
  ['TJ', 'ru-RU', 'tg', 'tg'],
  ['IQ', 'en-US', 'ar', 'ar'],
  ['MA', 'fr-FR', 'ar', 'ar'],
  ['DE', 'de-DE', 'en', 'en'],
  ['DE', 'fa-IR', 'fa', 'en'],
  ['DE', 'en-US,en;q=0.9,fa;q=0.8', 'fa', 'en'],
  ['DE', 'en,tg;q=0.5', 'tg', 'en'],
  ['DE', 'en,ar;q=0.8,fa;q=0.5', 'fa', 'en'],
  ['DE', 'en,ar;q=0.8,tg;q=0.5', 'ar', 'en'],
  ['US', null, 'en', 'en'],
  [null, null, 'en', 'en'],
  ['XX', 'ar-IQ', 'ar', 'en'],
  ['T1', 'ru-RU', 'en', 'en'],
  [null, 'ar-IQ', 'ar', 'en'],
  // q=0 is "not this one"; equal weights keep the order; a broken header is no wish.
  ['DE', 'fa;q=0,en', 'en', 'en'],
  ['DE', 'tg,ar', 'tg', 'en'],
  ['DE', 'ar;q=0.4, tg;q=0.6', 'tg', 'en'],
  ['DE', ';;,=,q=1', 'en', 'en'],
]

describe('the language of / (R1a, BA-136)', () => {
  it.each(ROWS)('BA-136: %s with %s', (country, acceptLanguage, browser, elsewhere) => {
    const from = { remembered: null, country, acceptLanguage }
    expect(rootLanguage(config)(from)).toBe(browser)
    expect(rootLanguage(english)(from)).toBe(elsewhere)
  })

  it('BA-136: a language chosen before wins over the country', () => {
    const from = { remembered: 'en' as const, country: 'IR', acceptLanguage: 'fa-IR' }
    expect(rootLanguage(config)(from)).toBe('en')
  })
})

describe('the preferences value (R1b, BA-137)', () => {
  const { read, write } = prefsOf(config)
  const none = { lang: null, country: null }

  it('writes and reads the same choice', () => {
    for (const [value, prefs] of [
      ['1.fa', { lang: 'fa', country: null }],
      ['1.en.CA', { lang: 'en', country: 'CA' }],
      ['1.-.IQ', { lang: null, country: 'IQ' }],
    ] as const) {
      expect(read(value)).toEqual(prefs)
      expect(write(prefs)).toBe(value)
    }
  })

  it('BA-137: a wrong part is ignored alone', () => {
    expect(read('1.xx.CA')).toEqual({ lang: null, country: 'CA' })
    expect(read('1.en.ZZ')).toEqual({ lang: 'en', country: null })
    expect(read('1.en.ca')).toEqual({ lang: 'en', country: null })
    for (const removed of config.abroad.removed_countries) {
      expect(read(`1.en.${removed}`)).toEqual({ lang: 'en', country: null })
    }
  })

  it('BA-137: an unknown version, a longer value or a foreign sign is no cookie', () => {
    for (const bad of [
      null,
      '',
      '2.fa',
      'fa',
      '1',
      '1.fa.CA.x',
      '1.fa.CAN',
      '1.fa;x',
      '1.فا',
      '11.fa',
    ])
      expect(read(bad), String(bad)).toEqual(none)
  })

  it('Q19: Iran and another country are never kept, and nothing left is no value', () => {
    expect(write({ lang: 'fa', country: 'IR' })).toBe('1.fa')
    expect(write({ lang: null, country: 'other' })).toBeNull()
    expect(write(none)).toBeNull()
    expect(read('1.-.IR')).toEqual(none)
  })
})
