// (cr-11-T1) R2b, openapi.yaml Q1: names in two parts (BA-91, BA-116), on every form that takes one.
import { describe, expect, it } from 'vitest'
import {
  abroadForm,
  addPersonForm,
  bookingForm,
  nameKey,
  newPatientForm,
  personName,
  recordForm,
  requestForm,
  signUpForm,
  staffBookingForm,
  staffEditForm,
  staffLoginForm,
} from '../src/core.js'
import { BODIES, testConfig } from '../src/fixtures/index.js'
import type { FieldError, FormBody, FormResult } from '../src/index.js'

const config = testConfig('sample')
const without = (body: Record<string, unknown>, key: string): FormBody =>
  Object.fromEntries(Object.entries(body).filter(([k]) => k !== key)) as FormBody
const booking = without(BODIES.booking, 'name')
const names = (first: string, last: string, more: Record<string, string> = {}) =>
  bookingForm(config, { ...booking, first, last, ...more })
const errorsOf = (r: FormResult<unknown>): FieldError[] => (r.ok ? [] : r.errors)

describe('personName (R2b, BA-91)', () => {
  it('R2b: accepts Persian, Arabic and Latin names and keeps the letters as typed', () => {
    for (const [first, last] of [
      ['علی\u200cرضا', 'رضایی\u200cنژاد'],
      ['Anne-Marie', "O'Brien"],
      ['José', 'García'],
      ['أم\u064aنة'.replace('\u064a', '\u06cc'), 'الطائ\u06cc'],
      ['فؤاد', 'إسماع\u06ccل'],
      ['Alisher', 'Sample'],
    ] as const) {
      const r = names(first, last)
      expect(r.ok && r.data.person, `${first} ${last}`).toEqual({
        first: first.normalize('NFC'),
        last: last.normalize('NFC'),
        firstEn: '',
        lastEn: '',
      })
    }
  })

  it('R2b: one form of a letter is stored, and vowel marks and the stretching line go', () => {
    const stored = (raw: string) => {
      const r = personName(raw)
      return r.ok ? r.value : r.code
    }
    expect(stored('عل\u064a')).toBe('عل\u06cc')
    expect(stored('محمّد')).toBe('محمد')
    expect(stored('محـــمد')).toBe('محمد')
    expect(stored('\u0643ر\u064aم\u0649')).toBe('\u06a9ر\u06ccم\u06cc')
    expect(stored('O\u2019Brien')).toBe("O'Brien")
    expect(stored('Anne\u2010Marie')).toBe('Anne-Marie')
    expect(stored('  سید   علی ')).toBe('سید علی')
    expect(stored('می\u200c \u200cرضا\u200f')).toBe('می رضا')
    expect(stored('\u0651\u0640')).toBe('required')
  })

  it('R2b: refuses each beside its field, with its own code', () => {
    const f = (code: string) => [{ field: 'first', code }]
    const l = (code: string) => [{ field: 'last', code }]
    expect(errorsOf(names('Ali2', 'Sample'))).toEqual(f('chars'))
    expect(errorsOf(names('علی!', 'نمونه'))).toEqual(f('chars'))
    expect(errorsOf(names('علی', '\u{1F600}'))).toEqual(l('chars'))
    expect(errorsOf(names('Алишер', 'Sample'))).toEqual(f('chars'))
    expect(errorsOf(names('-Ali', 'Sample'))).toEqual(f('chars'))
    expect(errorsOf(names('علی', ''))).toEqual(l('required'))
    expect(errorsOf(names('a'.repeat(41), 'Sample'))).toEqual(f('too_long'))
    expect(names('ِ'.repeat(5) + 'ع'.repeat(40), 'نمونه').ok).toBe(true)
    expect(errorsOf(names('مریم', 'Sample'))).toEqual(l('script'))
    expect(errorsOf(names('مریمSample', 'نمونه'))).toEqual(l('script'))
    // `chars` wins over `script`.
    expect(errorsOf(names('مریم2', 'Sample'))).toEqual(f('chars'))
    // Persian and Arabic letters are one script.
    expect(names('مریم', 'الطائ\u064a').ok).toBe(true)
  })

  it('R2b: what was typed goes back as typed', () => {
    const r = names(' Ali2 ', 'Sample')
    expect(r.values).toMatchObject({ first: 'Ali2', last: 'Sample' })
  })

  it('BA-92: the English spelling is optional, Latin, both or neither', () => {
    expect(names('مریم', 'نمونه', { first_en: '', last_en: '' }).ok).toBe(true)
    const r = names('مریم', 'نمونه', { first_en: 'Maryam', last_en: 'Sample' })
    expect(r.ok && r.data.person).toMatchObject({ firstEn: 'Maryam', lastEn: 'Sample' })
    expect(errorsOf(names('مریم', 'نمونه', { first_en: 'Maryam' }))).toEqual([
      { field: 'last_en', code: 'required' },
    ])
    expect(errorsOf(names('مریم', 'نمونه', { first_en: 'مریم', last_en: 'Sample' }))).toEqual([
      { field: 'first_en', code: 'chars' },
    ])
  })

  it('R2b: the same rule on every form that takes a name', () => {
    const bad = { first: 'Ali2', last: 'Sample' }
    const forms: [string, (b: FormBody) => FormResult<unknown>][] = [
      ['request', (b) => requestForm(config, { ...without(BODIES.request, 'name'), ...b })],
      ['abroad', (b) => abroadForm(config, { ...without(BODIES.abroad, 'name'), ...b })],
      ['staff booking', (b) => staffBookingForm(config, { ...booking, ...b })],
      [
        'staff edit',
        (b) => staffEditForm({ child: 'no', tel: '09120000011', ...b }, 'booking', false),
      ],
      ['sign-up', (b) => signUpForm({ tel: '09120000011', consent: 'on', ...b })],
      [
        'add a person',
        (b) =>
          addPersonForm(
            { rel: 'child', birth_year: '1400', birth_month: '1', birth_day: '1', ...b },
            'fa',
          ),
      ],
      ['record', (b) => recordForm(config, { tel: '09120000011', ...b }, 'fa')],
      ['new patient', (b) => newPatientForm(config, { tel: '09120000011', ...b }, 'fa', false)],
    ]
    for (const [name, form] of forms) {
      expect(errorsOf(form(bad)), name).toEqual([{ field: 'first', code: 'chars' }])
      expect(errorsOf(form({ first: 'أم\u064aنة', last: 'الطائ\u064a' })), name).toEqual([])
    }
  })

  it('R2b: the emergency contact is two fields, both or neither', () => {
    const base = { first: 'مریم', last: 'نمونه', tel: '09120000011' }
    const both = recordForm(config, { ...base, em_first: 'حسین', em_last: 'نمونه' }, 'fa')
    expect(both.ok && both.data).toMatchObject({
      emFirst: 'حسین',
      emLast: 'نمونه',
      emName: 'حسین نمونه',
    })
    expect(errorsOf(recordForm(config, { ...base, em_first: 'حسین', em_last: '' }, 'fa'))).toEqual([
      { field: 'em_last', code: 'required' },
    ])
    expect(recordForm(config, { ...base, em_first: '', em_last: '' }, 'fa').ok).toBe(true)
  })

  it('R56: a staff account has a Persian and an English pair, and may get a new calendar', () => {
    const base = { role: 'doctor', email: 'd@example.com', doctor: 'new' }
    const good = { first_fa: 'مریم', last_fa: 'نمونه', first_en: 'Maryam', last_en: 'Sample' }
    const r = staffLoginForm({ ...base, ...good })
    expect(r.ok && r.data).toMatchObject({
      nameFa: 'مریم نمونه',
      nameEn: 'Maryam Sample',
      names: { first: 'مریم', last: 'نمونه', firstEn: 'Maryam', lastEn: 'Sample' },
      doctor: null,
      newCalendar: true,
    })
    expect(errorsOf(staffLoginForm({ ...base, ...good, first_fa: 'Maryam', last_en: '' }))).toEqual(
      [
        { field: 'first_fa', code: 'chars' },
        { field: 'last_en', code: 'required' },
      ],
    )
  })

  it('R2b: a page from before cr-11 may still send one name, until cr-11-T63', () => {
    const r = bookingForm(config, BODIES.booking)
    expect(r.ok && [r.data.name, r.data.person]).toEqual([BODIES.booking.name, null])
  })
})

describe('the loose name (BA-116)', () => {
  it('one person written the Persian or the Arabic way has one key', () => {
    expect(nameKey('أم\u064aنة الطائ\u064a')).toBe(nameKey('امینه الطایی'))
    expect(nameKey('فؤاد')).toBe(nameKey('فواد'))
    expect(nameKey('إسماع\u064aل')).toBe(nameKey('اسماعیل'))
    expect(nameKey('آرش')).toBe(nameKey('ارش'))
  })
})

describe('email and whom to see (Q4, R20c, R23)', () => {
  it('Q4: the email is optional and has two errors of its own', () => {
    const mail = (email: string) => names('مریم', 'نمونه', { email })
    expect(mail('').ok).toBe(true)
    const r = mail(' Sample@Example.com ')
    expect(r.ok && r.data.email).toBe('sample@example.com')
    expect(errorsOf(mail('sample@'))).toEqual([{ field: 'email', code: 'invalid' }])
    expect(errorsOf(mail(`${'a'.repeat(250)}@example.com`))).toEqual([
      { field: 'email', code: 'too_long' },
    ])
  })

  it('R23: a request to the optometrist has the reason routine, whatever was sent', () => {
    const r = requestForm(config, { ...BODIES.request, whom: 'optometrist', reason: 'nonsense' })
    expect(r.ok && [r.data.whom, r.data.reason]).toEqual(['optometrist', 'routine'])
    const d = requestForm(config, { ...BODIES.request, whom: 'someone' })
    expect(d.ok && [d.data.whom, d.data.reason]).toEqual(['doctor', 'eyelids'])
  })
})
