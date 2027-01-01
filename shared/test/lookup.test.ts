// (cr-11-T75) R106, openapi.yaml Q15 and Q16: what the look-up reads (BA-124), the underline, and
// the form that takes a chosen person.
import { describe, expect, it } from 'vitest'
import { matchRange, nameKey, pickSent, portalPaths, readLookup } from '../src/core.js'

/** The person of BA-124, in the database's shape. */
const HER = {
  number: '1234567',
  phone: '+989120000011',
  nid: '0012345679',
  passport: 'A12345678',
  email: 'sample@example.com',
  keys: [nameKey('أم\u064aنة الطائ\u064a'), nameKey('Amina Sample')],
}
/** The ways a typed text finds her, as the server's query would. */
function finds(typed: string): string[] {
  const q = readLookup(typed)
  if (q === null) return []
  if (q.kind === 'email') return q.email === HER.email ? ['email'] : []
  if (q.kind === 'name') {
    return [
      ...(HER.keys.some((k) => k.includes(q.key)) ? ['name'] : []),
      ...(q.passport === HER.passport ? ['passport'] : []),
    ]
  }
  return [
    ...(q.numberStart !== null && HER.number.startsWith(q.numberStart) ? ['number'] : []),
    ...(q.phoneEnd !== null && HER.phone.endsWith(q.phoneEnd) ? ['phone end'] : []),
    ...(q.phoneStarts.some((s) => HER.phone.startsWith(s)) ? ['phone start'] : []),
    ...(q.nid === HER.nid ? ['nid'] : []),
  ]
}

describe('what is typed (BA-124)', () => {
  it.each([
    ['ا', []],
    ['A', []],
    ['123', []],
    ['۱۲۳', []],
    ['', []],
    ['امی', ['name']],
    ['Amina', ['name']],
    ['1234', ['number']],
    ['0011', ['phone end']],
    ['۰۰۱۱', ['phone end']],
    ['0912000', ['phone start']],
    ['+98 912 000', ['phone start']],
    ['+989', []],
    ['+9891', ['phone start']],
    ['+98 91-2', ['phone start']],
    ['+۹۸۹۱۲۰', ['phone start']],
    ['+9893', []],
    ['0098912000', ['phone start']],
    ['9120000', ['phone start']],
    ['0912', []],
    ['001234567', []],
    ['0012345679', ['nid']],
    ['a12345678', ['passport']],
    ['Sample@Example.com', ['email']],
    ['sample@', []],
  ])('BA-124: %s finds her by %j', (typed, ways) => {
    expect(finds(typed)).toEqual(ways)
  })

  it('Q15: a text over 80 characters asks nothing', () => {
    expect(readLookup('ا'.repeat(81))).toBeNull()
  })
})

describe('matchRange (design decision 32)', () => {
  const part = (name: string, typed: string) => {
    const r = matchRange(name, typed)
    return r === null ? null : name.slice(r.start, r.end)
  }

  it('underlines the letters typed, in the letters shown', () => {
    expect(part('حسین کریمی', 'کر')).toBe('کر')
    expect(part('رضایی', 'رضا\u064a\u064a')).toBe('رضایی')
    expect(part('أم\u064aنة الطائ\u064a', 'امینه')).toBe('أم\u064aنة')
    expect(part('حسین کریمی', 'حسینک')).toBe('حسین ک')
    expect(part('José García', 'garc')).toBe('Garc')
    expect(part('حسین کریمی', 'علی')).toBeNull()
    expect(part('حسین کریمی', ' ')).toBeNull()
  })

  it('takes the start of a word before the middle of one', () => {
    expect(matchRange('Hana Ana', 'ana')).toEqual({ start: 5, end: 8 })
  })

  it('never splits a letter from its mark', () => {
    expect(part('مُحَمَّد', 'مح')).toBe('مُحَ')
    expect(part('محـــمد', 'مح')).toBe('محـــ')
  })
})

describe('a form that takes a chosen person (Q16)', () => {
  it('BA-125: text typed and nobody chosen is `choose`; find and clear check nothing', () => {
    expect(pickSent({ patient: '', patient_q: 'امی' }, 'patient').error).toBe('choose')
    expect(pickSent({ patient: '12', patient_q: 'امی' }, 'patient')).toEqual({
      value: '12',
      q: 'امی',
      act: null,
      error: null,
    })
    expect(pickSent({ patient_q: 'امی', find: 'patient' }, 'patient')).toMatchObject({
      act: 'find',
      error: null,
    })
    expect(pickSent({ keep: '3', clear: 'keep' }, 'keep').act).toBe('clear')
    // A button of the other field of the same form is not this one's.
    expect(pickSent({ keep: '3', find: 'other' }, 'keep').act).toBeNull()
    expect(pickSent({}, 'login')).toEqual({ value: '', q: '', act: null, error: null })
  })
})

describe('paths', () => {
  it('Q15, Q16: the look-up and its two pages, in both languages', () => {
    expect(portalPaths.staff.suggest('fa', 'patients')).toBe('/staff/suggest/patients/')
    expect(portalPaths.staff.suggest('en', 'users')).toBe('/en/staff/suggest/users/')
    expect(portalPaths.staff.linkLogin('fa', 7)).toBe('/staff/patients/7/links/new/')
    expect(portalPaths.staff.newMessage('en')).toBe('/en/staff/messages/new/')
  })
})
