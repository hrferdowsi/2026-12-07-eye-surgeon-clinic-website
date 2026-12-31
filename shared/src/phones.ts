// (cr-11, openapi.yaml Q2 a to e, R20b, BA-139, BA-140, D61) One phone field in three parts:
// country, calling code and number, with the hidden country the page was served with. The only
// place that decides which code counts. Server only, by its import of calling-codes-server.ts.
import { callingCodeInUse, splitPhone } from './calling-codes-server.js'
import { callingCodeOf, mainCountryOf } from './calling-codes.js'
import type { SiteConfig } from './config.js'
import { normaliseDigits } from './text.js'
import type { PhoneResult, ReadPhone } from './cr11-types.js'

export const OTHER_COUNTRY = 'other'
const HOME = 'IR'

export interface PhoneRules {
  /** `phone.keeps_leading_zero`, as countries. */
  keepsLeadingZero: readonly string[]
  /** `abroad.removed_countries`: never named. */
  removed: readonly string[]
}

/** The rules of a form that is read without the configuration (`checkForm`): the same values as
 *  config/site.yaml, which phones.test.ts compares. */
export const DEFAULT_PHONE_RULES: PhoneRules = {
  keepsLeadingZero: ['TJ', 'IT', 'VA', 'SM', 'CI', 'BJ', 'CG', 'GA', 'BF'],
  removed: [],
}

export function phoneRules(config: SiteConfig): PhoneRules {
  return {
    keepsLeadingZero: config.phone.keeps_leading_zero,
    removed: config.abroad.removed_countries,
  }
}

/** Spaces, brackets, hyphens and the invisible marks a paste brings; a hyphen of any width. */
const SEPARATORS = /[\s()[\]\-\u2010-\u2015\u200B-\u200F\u202A-\u202E\u2060-\u2069]/g

/** The digits of the number without its code: what each country drops, then its length. */
function nationalOf(cc: string, digits: string, rules: PhoneRules): string | null {
  let n = digits
  if (cc === '992') return /^\d{9}$/.test(n) ? n : null
  if ((cc === '7' && /^8\d{10}$/.test(n)) || (cc === '1' && /^1\d{10}$/.test(n))) n = n.slice(1)
  const keeps = rules.keepsLeadingZero.some((c) => callingCodeOf(c) === cc)
  if (!keeps) n = n.replace(/^0/, '')
  if (cc === '98') {
    // The code typed again without its plus, as some phones copy a contact (R20b).
    if (/^98[1-9]\d{9}$/.test(n)) n = n.slice(2)
    return /^[1-9]\d{9}$/.test(n) ? n : null
  }
  return n.length >= 4 && n.length <= 14 ? n : null
}

/** Q2. An empty number is `required` on `number`: a caller whose field is optional asks first. */
export function phoneReader(rules: PhoneRules): ReadPhone {
  const named = (country: string): string | null =>
    callingCodeOf(country) !== null && !rules.removed.includes(country) ? country : null

  const done = (cc: string, digits: string, chosen: string): PhoneResult => {
    const national = nationalOf(cc, digits, rules)
    const e164 = `+${cc}${national ?? ''}`
    if (national === null || !/^\+[1-9]\d{7,14}$/.test(e164))
      return { ok: false, on: 'number', code: 'invalid' }
    const main = mainCountryOf(cc)
    const country = callingCodeOf(chosen) === cc ? chosen : main === null ? null : named(main)
    return { ok: true, e164, cc, country: country ?? OTHER_COUNTRY, named: country !== null }
  }

  return (sent) => {
    // (1.27.15) `other` names no country, so nothing says which part was changed: the two must agree.
    const was = sent.was === OTHER_COUNTRY ? OTHER_COUNTRY : (named(sent.was ?? '') ?? HOME)
    const wasCode = callingCodeOf(was)
    const country = sent.country ?? was
    const other = country === OTHER_COUNTRY
    const countryCode = other ? null : callingCodeOf(named(country) ?? '')
    const cc = normaliseDigits(sent.cc ?? wasCode ?? '')
      .replace(SEPARATORS, '')
      .replace(/^(?:\+|00)/, '')

    const typed = normaliseDigits(sent.number).replace(SEPARATORS, '')
    if (typed === '') return { ok: false, on: 'number', code: 'required' }
    if (!/^\+?\d+$/.test(typed)) return { ok: false, on: 'number', code: 'digits' }

    // a. An international number brings its own code; nine Tajik digits are taken as they are.
    const tajik = (country === 'TJ' || cc === '992') && /^\d{9}$/.test(typed)
    if (!tajik && /^(?:\+|00)/.test(typed)) {
      const parts = splitPhone(`+${typed.replace(/^(?:\+|00)/, '')}`)
      if (parts === null) return { ok: false, on: 'number', code: 'invalid' }
      return done(parts.cc, parts.number, named(country) ?? '')
    }

    if (!other && countryCode === null) {
      return { ok: false, on: 'country', code: country === '' ? 'required' : 'invalid' }
    }
    if (cc === '') return { ok: false, on: 'cc', code: 'required' }
    // d. Only the country was changed: its code, whatever still stands in the code field.
    if (countryCode !== null && cc !== countryCode && cc === wasCode && country !== was)
      return done(countryCode, typed, country)
    if (!/^\d{1,4}$/.test(cc) || !callingCodeInUse(cc))
      return { ok: false, on: 'cc', code: 'invalid' }
    // b. another country; c. the code is the country's; d. only the code was changed.
    if (other || cc === countryCode || country === was) return done(cc, typed, country)
    return { ok: false, on: 'cc', code: 'mismatch' }
  }
}
