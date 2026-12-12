import { describe, expect, it } from 'vitest'
import { cleanText, normaliseDigits, parsePhone, parseReference } from '../src/text.js'
import { PHONES } from '../src/fixtures/index.js'

describe('phones and digits', () => {
  it('R24: one E.164 value for an Iranian mobile in any digit form', () => {
    for (const form of PHONES.mobileForms) {
      expect(parsePhone(form)).toEqual({ e164: PHONES.mobile, iranian: true, kind: 'mobile' })
    }
    expect(parsePhone('00989120000011')?.e164).toBe(PHONES.mobile)
  })

  it('R24: a number abroad is accepted as not Iranian', () => {
    expect(parsePhone('+96890000011')).toEqual({
      e164: '+96890000011',
      iranian: false,
      kind: 'foreign',
    })
    expect(parsePhone('+968 9000 0011')?.kind).toBe('foreign')
  })

  it('R24 (cr-2): a leading 00 is +, for every country, in any digits (BA-17)', () => {
    const e164 = '+9647701234567'
    for (const form of [
      '00964 770 123 4567',
      '+9647701234567',
      '٠٠٩٦٤٧٧٠١٢٣٤٥٦٧',
      '۰۰۹۶۴۷۷۰۱۲۳۴۵۶۷',
    ]) {
      expect(parsePhone(form)).toEqual({ e164, iranian: false, kind: 'foreign' })
    }
    expect(parsePhone('00968 9123 4567')?.e164).toBe('+96891234567')
    expect(parsePhone('00992 93 123 4567')?.e164).toBe('+992931234567')
    expect(parsePhone('0098 21 2284 5812')).toEqual({
      e164: '+982122845812',
      iranian: true,
      kind: 'landline',
    })
    for (const bad of ['00', '000964770', '0012345']) expect(parsePhone(bad)).toBeNull()
  })

  it('R24: a Tehran landline is a landline; malformed numbers are refused', () => {
    expect(parsePhone(PHONES.landlineLocal)).toEqual({
      e164: PHONES.landline,
      iranian: true,
      kind: 'landline',
    })
    for (const bad of [
      '',
      '0912',
      '+98912000001',
      '+9891200000111',
      '9120000011',
      '+1234567',
      'abc',
    ]) {
      expect(parsePhone(bad)).toBeNull()
    }
  })

  it('D7: a reference is 8 digits not starting with 0, any digit form', () => {
    expect(parseReference('۱۲۳۴ ۵۶۷۸')).toBe('12345678')
    expect(parseReference('1234-5678')).toBe('12345678')
    expect(parseReference('01234567')).toBeNull()
    expect(parseReference('1234567')).toBeNull()
  })

  it('normalises Persian and Arabic-Indic digits', () => {
    expect(normaliseDigits('۰۱۲۳۴۵۶۷۸۹ ٠١٢٣٤٥٦٧٨٩')).toBe('0123456789 0123456789')
  })
})

describe('text cleaning (rule 6)', () => {
  it('trims, applies NFC and removes control characters', () => {
    expect(cleanText('  e\u0301\u0007 \u2028x ')).toBe('\u00e9 x')
  })
  it('keeps line breaks only when asked, as \\n', () => {
    expect(cleanText('a\r\nb\u0085c', true)).toBe('a\nbc')
    expect(cleanText('a\r\nb')).toBe('ab')
  })
})
