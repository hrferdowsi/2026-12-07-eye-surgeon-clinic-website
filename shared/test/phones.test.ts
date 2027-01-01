// (cr-11-T99) R20b, openapi.yaml Q2: the phone field in three parts (BA-95, BA-96, BA-139, BA-140).
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import {
  bookingForm,
  callingCodeInUse,
  callingCodeOf,
  checkForm,
  countryCodes,
  DEFAULT_PHONE_RULES,
  mainCountryOf,
  phoneCountries,
  phoneReader,
  phoneRules,
  recordForm,
  splitPhone,
} from '../src/core.js'
import { BODIES, testConfig } from '../src/fixtures/index.js'

const config = testConfig('sample')
const read = phoneReader(phoneRules(config))
/** As the page with the script sends it: country and code agree, Iran was served. */
const from = (country: string, number: string) =>
  read({ country, cc: callingCodeOf(country) ?? '', number, was: 'IR' })
const e164 = (r: ReturnType<typeof read>) => (r.ok ? r.e164 : `${r.on}:${r.code}`)

describe('one number, however it is typed (BA-95, BA-96)', () => {
  it('BA-95: an Iranian mobile with or without 0, in any digits, or pasted whole', () => {
    for (const typed of [
      '9120000011',
      '09120000011',
      '۰۹۱۲۰۰۰۰۰۱۱',
      '+98 912 000 0011',
      '989120000011',
    ]) {
      const r = from('IR', typed)
      expect(e164(r), typed).toBe('+989120000011')
      expect(r.ok && splitPhone(r.e164)).toEqual({ cc: '98', number: '9120000011' })
    }
  })

  it('BA-95: 00964 sets Iraq whatever was chosen, and +39 sets Italy', () => {
    expect(from('IR', '00964 770 123 4567')).toEqual({
      ok: true,
      e164: '+9647701234567',
      cc: '964',
      country: 'IQ',
      named: true,
    })
    expect(from('IR', '+39 06 1234 5678')).toMatchObject({ e164: '+390612345678', country: 'IT' })
    expect(splitPhone('+390612345678')).toEqual({ cc: '39', number: '0612345678' })
    expect(splitPhone('+9647701234567')).toEqual({ cc: '964', number: '7701234567' })
    expect(splitPhone('+9991234567')).toBeNull()
  })

  it('BA-96: letters are refused on the number, and so is anything but digits and separators', () => {
    expect(e164(from('IR', '09a1-2'))).toBe('number:digits')
    expect(e164(from('IR', '0912/0000011'))).toBe('number:digits')
    expect(from('IR', '(0912) 000-00 11').ok).toBe(true)
    expect(e164(from('IR', ''))).toBe('number:required')
  })
})

describe('the leading 0 (BA-140)', () => {
  it.each([
    ['IQ', '0770 123 4567', '+9647701234567'],
    ['TR', '0532 123 4567', '+905321234567'],
    ['AE', '050 123 4567', '+971501234567'],
    ['TJ', '001 23 45 67', '+992001234567'],
    ['TJ', '0 93 123 4567', 'number:invalid'],
    ['TJ', '93 123 456', 'number:invalid'],
    ['IT', '06 1234 5678', '+390612345678'],
    ['IT', '333 123 4567', '+393331234567'],
    ['KW', '5000 1234', '+96550001234'],
    ['RU', '8 912 345 67 89', '+79123456789'],
    ['KZ', '8 701 234 56 78', '+77012345678'],
    ['US', '1 202 555 0123', '+12025550123'],
    ['GB', '020 7946 0958', '+442079460958'],
  ])('BA-140: %s %s is %s', (country, typed, stored) => {
    expect(e164(from(country, typed))).toBe(stored)
  })

  it('BA-140: the 0 stays for the nine configured countries and goes for every other', () => {
    const kept = config.phone.keeps_leading_zero
    expect(kept).toEqual(DEFAULT_PHONE_RULES.keepsLeadingZero)
    const codes = new Set(kept.map(callingCodeOf))
    expect(codes.size).toBe(8) // Italy and the Vatican share one
    for (const country of phoneCountries(config)) {
      const cc = callingCodeOf(country) ?? ''
      const typed = '012345678'
      if (cc === '98') continue // ten digits only
      expect(e164(from(country, typed)), country).toBe(
        codes.has(cc) ? `+${cc}${typed}` : `+${cc}${typed.slice(1)}`,
      )
    }
  })
})

describe('which code counts (Q2 a to e)', () => {
  it('BA-140: without the script, the part that differs from what was served counts', () => {
    const n = '0770 123 4567'
    expect(e164(read({ country: 'IQ', cc: '98', number: n, was: 'IR' }))).toBe('+9647701234567')
    expect(read({ country: 'IR', cc: '964', number: n, was: 'IR' })).toMatchObject({
      e164: '+9647701234567',
      country: 'IQ',
    })
    expect(e164(read({ country: 'IQ', cc: '992', number: n, was: 'IR' }))).toBe('cc:mismatch')
    expect(read({ country: 'other', cc: '49', number: '030 1234567', was: 'IR' })).toMatchObject({
      e164: '+49301234567',
      country: 'DE',
      named: true,
    })
    // Remembered Iraq, changed back to Iran with the code left.
    expect(e164(read({ country: 'IR', cc: '964', number: '09120000011', was: 'IQ' }))).toBe(
      '+989120000011',
    )
  })

  // Bug cr-11-sit7-functional-3-01: a stored code without a country, and a page that came back with
  // two parts that disagree, are served with `other`. One part put right alone never wins by itself.
  it('BA-140: served with another country, the country and the code must agree', () => {
    const was = 'other'
    const n = '0912 000 0011'
    expect(e164(read({ country: 'IR', cc: '870', number: n, was }))).toBe('cc:mismatch')
    expect(e164(read({ country: 'IR', cc: '964', number: n, was }))).toBe('cc:mismatch')
    expect(e164(read({ country: 'DE', cc: '98', number: n, was }))).toBe('cc:mismatch')
    expect(e164(read({ country: 'IR', cc: '98', number: n, was }))).toBe('+989120000011')
    expect(e164(read({ country: 'other', cc: '870', number: '772 123456', was }))).toBe(
      '+870772123456',
    )
    expect(e164(read({ number: '772 123456', was }))).toBe('cc:required')
  })

  it('BA-140: 999 and an empty code are refused on the code', () => {
    expect(e164(read({ country: 'IR', cc: '999', number: '5000 1234', was: 'IR' }))).toBe(
      'cc:invalid',
    )
    expect(e164(read({ country: 'IQ', cc: '999', number: '5000 1234', was: 'IR' }))).toBe(
      'cc:invalid',
    )
    expect(e164(read({ country: 'other', cc: '', number: '5000 1234', was: 'IR' }))).toBe(
      'cc:required',
    )
    expect(e164(read({ country: 'IR', cc: '', number: '5000 1234', was: 'IR' }))).toBe(
      'cc:required',
    )
    expect(e164(read({ country: 'XX', cc: '98', number: '5000 1234', was: 'IR' }))).toBe(
      'country:invalid',
    )
  })

  it('BA-139: +, 00 and any digits in the code are read as the code', () => {
    for (const cc of ['992', '۹۹۲', '+992', '00992', ' 992 ']) {
      expect(read({ country: 'IR', cc, number: '931234567', was: 'IR' }), cc).toMatchObject({
        e164: '+992931234567',
        country: 'TJ',
      })
    }
  })

  it('BA-139: a chosen country of a shared code stays; typing the code shows the main one', () => {
    const with1 = (country: string) => read({ country, cc: '1', number: '416 555 0123', was: 'IR' })
    expect(with1('CA')).toMatchObject({ e164: '+14165550123', cc: '1', country: 'CA' })
    expect(with1('US')).toMatchObject({ cc: '1', country: 'US' })
    expect(with1('IR')).toMatchObject({ cc: '1', country: 'US' })
    expect([mainCountryOf('1'), mainCountryOf('7'), mainCountryOf('44')]).toEqual([
      'US',
      'RU',
      'GB',
    ])
    expect(mainCountryOf('99')).toBeNull()
  })

  it('BA-140: a code in use that the list does not name is accepted as another country', () => {
    // 247 (Ascension Island) and 383 have no ISO country of their own in the list.
    for (const cc of ['247', '383']) {
      const typed = read({ country: 'other', cc, number: '5000 1234', was: 'IR' })
      expect(typed).toEqual({
        ok: true,
        e164: `+${cc}50001234`,
        cc,
        country: 'other',
        named: false,
      })
      expect(from('IR', `+${cc} 5000 1234`)).toEqual(typed)
    }
  })

  it('Q2: with Tajikistan chosen, nine digits are taken as they are', () => {
    expect(e164(read({ country: 'TJ', cc: '98', number: '001234567', was: 'IR' }))).toBe(
      '+992001234567',
    )
    expect(e164(from('TJ', '+98 912 000 0011'))).toBe('+989120000011')
  })
})

describe('the tables', () => {
  it('BA-139: the list is the abroad form with a code, the eleven first', () => {
    const list = phoneCountries(config)
    expect(list.slice(0, 11)).toEqual(config.phone.countries)
    expect(new Set(list).size).toBe(list.length)
    expect(list.every((c) => countryCodes(config).includes(c))).toBe(true)
    for (const removed of config.abroad.removed_countries) {
      expect(list).not.toContain(removed)
      expect(callingCodeOf(removed)).toBeNull()
    }
    expect(countryCodes(config).filter((c) => !list.includes(c))).toEqual([
      'AQ',
      'BV',
      'GS',
      'HM',
      'PN',
      'TF',
      'UM',
    ])
  })

  it('BA-140: every code of the list is in use, and 999 is not', () => {
    for (const c of phoneCountries(config))
      expect(callingCodeInUse(callingCodeOf(c) ?? ''), c).toBe(true)
    expect(callingCodeInUse('999')).toBe(false)
  })

  it('no code in use begins with another, so splitPhone has one answer', () => {
    const codes = Array.from({ length: 999 }, (_, i) => String(i + 1)).filter(callingCodeInUse)
    expect(codes.length).toBeGreaterThan(200)
    for (const a of codes) for (const b of codes) expect(a !== b && b.startsWith(a)).toBe(false)
  })

  it('BA-140: the table a browser script may import does not reach the server table', () => {
    const src = join(dirname(fileURLToPath(import.meta.url)), '..', 'src')
    const seen = new Set<string>()
    const walk = (file: string) => {
      if (seen.has(file)) return
      seen.add(file)
      const text = readFileSync(join(src, file), 'utf8')
      for (const m of text.matchAll(/^import (?!type)[^'"]*?from\s+'\.\/([^']+)\.js'/gm))
        walk(`${m[1] ?? ''}.ts`)
    }
    walk('calling-codes.ts')
    expect([...seen].sort()).toEqual(['calling-codes.ts', 'countries.ts'])
  })
})

describe('the phone field of a form', () => {
  const parts = (country: string, cc: string, tel: string) =>
    bookingForm(config, {
      ...BODIES.booking,
      tel,
      tel_country: country,
      tel_cc: cc,
      tel_was: 'IR',
    })

  it('names the part that was refused and gives all four back as sent', () => {
    const r = parts('IQ', '992', '0770 123 4567')
    expect(r.ok ? [] : r.errors).toEqual([{ field: 'tel_cc', code: 'mismatch' }])
    expect(r.values).toMatchObject({
      tel: '0770 123 4567',
      tel_country: 'IQ',
      tel_cc: '992',
      tel_was: 'IR',
    })
    const letters = parts('IR', '98', '09a1-2')
    expect(letters.ok ? [] : letters.errors).toEqual([{ field: 'tel', code: 'digits' }])
    const good = parts('IQ', '964', '0770 123 4567')
    expect(good.ok && good.data.phone).toEqual({
      e164: '+9647701234567',
      iranian: false,
      kind: 'foreign',
    })
  })

  it('BA-95: 0812 is no Iranian mobile; a landline is refused where a mobile is asked', () => {
    const r = parts('IR', '98', '0812 123 4567')
    expect(r.ok ? [] : r.errors).toEqual([{ field: 'tel', code: 'invalid' }])
  })

  it('a page from before cr-11 keeps its one error code', () => {
    const r = bookingForm(config, { ...BODIES.booking, tel: 'abc' })
    expect(r.ok ? [] : r.errors).toEqual([{ field: 'tel', code: 'invalid' }])
  })

  // Bug cr-11-sit6-functional-3-03 (R20b): the landline field offers every country.
  it.each([
    ['DE', '49', '030 1234567', '+49301234567'],
    ['IR', '98', '021 0000 0011', '+982100000011'],
    ['IR', '98', '0912 000 0011', null],
  ])('a landline of %s (+%s): %s', (country, cc, number, stored) => {
    const r = recordForm(
      config,
      {
        first: 'Sample',
        last: 'Adult',
        tel: '09120000011',
        landline_country: country,
        landline_cc: cc,
        landline_was: country,
        landline: number,
      },
      'en',
    )
    expect(r.ok ? r.data.landline?.e164 : r.errors).toEqual(
      stored ?? [{ field: 'landline', code: 'invalid' }],
    )
  })

  it.each([
    ['1405', '9', '21', true],
    ['1405', '9', '22', false],
  ])('BA-166: a birth date of %s/%s/%s on 1405/9/21', (year, month, day, ok) => {
    const body = { first: 'Sample', last: 'Adult', tel: '09120000011' }
    const birth = { birth_year: year, birth_month: month, birth_day: day }
    const r = recordForm(config, { ...body, ...birth }, 'fa', '2026-12-12')
    expect(r.ok || r.errors).toEqual(ok || [{ field: 'birth', code: 'invalid' }])
  })

  it('every phone field has its own parts, and /check/ compares E.164', () => {
    const r = recordForm(
      config,
      {
        first: 'Sample',
        last: 'Adult',
        tel_country: 'OM',
        tel_cc: '968',
        tel_was: 'IR',
        tel: '9000 0011',
        landline: '2100000011',
        em_tel_country: 'TJ',
        em_tel_cc: '992',
        em_tel_was: 'IR',
        em_tel: '900000011',
      },
      'en',
    )
    expect(r.ok && [r.data.tel?.e164, r.data.landline?.e164, r.data.emTel?.e164]).toEqual([
      '+96890000011',
      '+982100000011',
      '+992900000011',
    ])
    const check = checkForm({
      ref: '12345678',
      tel: '9000 0011',
      tel_country: 'OM',
      tel_cc: '968',
      tel_was: 'IR',
    })
    expect(check.ok && check.data.phone.e164).toBe('+96890000011')
  })
})
