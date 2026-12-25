// (cr-8-T1) The portal's shared rules: Jalali dates (P16), the national code (R60), the loose
// name (R61), patient numbers (P17), the cr-8 forms, the portal paths and the portal scenario.
import { describe, expect, it } from 'vitest'
import {
  addPersonForm,
  changeRequestForm,
  feeForm,
  fromJalali,
  hoursForm,
  hoursTime,
  isJalaliLeapYear,
  jalaliOf,
  mergeForm,
  nameKey,
  nationalCodeValid,
  newPatientForm,
  normaliseEmail,
  normalisePatientNumber,
  parseToman,
  passwordForm,
  pathwayForm,
  patientSearchForm,
  paymentForm,
  portalBookForm,
  portalPaths,
  readDate,
  recordForm,
  signInForm,
  signInKind,
  signUpForm,
  staffLoginForm,
  LIMITS,
} from '../src/core.js'
import {
  NATIONAL_CODES,
  PATIENT_NUMBERS,
  PORTAL_EMAILS,
  PORTAL_NAMES,
  portalScenario,
  testConfig,
} from '../src/fixtures/index.js'

const config = testConfig()

describe('P16 Jalali dates', () => {
  it('converts known days both ways', () => {
    expect(fromJalali(1403, 1, 1)).toBe('2024-03-20')
    expect(fromJalali(1404, 1, 1)).toBe('2025-03-21')
    expect(fromJalali(1405, 10, 1)).toBe('2026-12-22')
    expect(jalaliOf('2026-12-12')).toEqual({ year: 1405, month: 9, day: 21 })
  })

  it('1403 is a leap year: 1403-12-30 exists; 1402-12-30 and 1404-12-30 do not', () => {
    expect(isJalaliLeapYear(1403)).toBe(true)
    expect(fromJalali(1403, 12, 30)).toBe('2025-03-20')
    expect(fromJalali(1402, 12, 30)).toBeNull()
    expect(fromJalali(1404, 12, 30)).toBeNull()
    expect(fromJalali(1403, 7, 31)).toBeNull()
    expect(fromJalali(1403, 13, 1)).toBeNull()
  })

  it('agrees with Intl for every day of 1395 to 1410', () => {
    const fmt = new Intl.DateTimeFormat('en-u-ca-persian-nu-latn', {
      timeZone: 'UTC',
      year: 'numeric',
      month: 'numeric',
      day: 'numeric',
    })
    const start = Date.UTC(2016, 2, 20)
    for (let ms = start; ms < Date.UTC(2032, 2, 20); ms += 86_400_000) {
      const iso = new Date(ms).toISOString().slice(0, 10)
      const parts = Object.fromEntries(fmt.formatToParts(ms).map((p) => [p.type, p.value]))
      const expected = {
        year: Number(parts.year),
        month: Number(parts.month),
        day: Number(parts.day),
      }
      expect(jalaliOf(iso)).toEqual(expected)
      expect(fromJalali(expected.year, expected.month, expected.day)).toBe(iso)
    }
  })

  it('readDate reads Jalali on Persian pages and Gregorian on English ones, in any digits', () => {
    expect(readDate({ year: '۱۴۰۳', month: '۱۲', day: '۳۰' }, 'fa')).toEqual({
      ok: true,
      date: '2025-03-20',
    })
    expect(readDate({ year: '2025', month: '3', day: '20' }, 'en')).toEqual({
      ok: true,
      date: '2025-03-20',
    })
    expect(readDate({ year: '2025', month: '2', day: '30' }, 'en')).toEqual({
      ok: false,
      empty: false,
    })
    expect(readDate({ year: '1402', month: '12', day: '30' }, 'fa')).toEqual({
      ok: false,
      empty: false,
    })
    expect(readDate({ year: '', month: '', day: '' }, 'fa')).toEqual({ ok: false, empty: true })
    expect(readDate({ year: '1403', month: '', day: '1' }, 'fa')).toEqual({
      ok: false,
      empty: false,
    })
  })
})

describe('R60 national code and postal code', () => {
  it('accepts a valid check digit and refuses a wrong one', () => {
    expect(nationalCodeValid(NATIONAL_CODES.valid)).toBe(true)
    expect(nationalCodeValid(NATIONAL_CODES.valid2)).toBe(true)
    expect(nationalCodeValid('۰۰۱۲۳۴۵۶۷۹')).toBe(true)
    expect(nationalCodeValid(NATIONAL_CODES.wrongCheck)).toBe(false)
    expect(nationalCodeValid(NATIONAL_CODES.allSame)).toBe(false)
    expect(nationalCodeValid('123456789')).toBe(false)
  })

  it('a change request does not need a mobile number or an email (bug cr-8-sit7-functional-3); the record form does', () => {
    const child = { first: 'a', last: 'b', city: 'Shiraz' }
    expect(changeRequestForm(config, child, 'fa').ok).toBe(true)
    const r = recordForm(config, child, 'fa')
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.errors).toContainEqual({ field: 'tel', code: 'required' })
    const bad = changeRequestForm(config, { ...child, tel: '12' }, 'fa')
    expect(bad.ok).toBe(false)
  })

  it('the record form says `checksum` for a wrong check digit and `invalid` for a 9-digit postal code', () => {
    const r = recordForm(
      config,
      {
        first: 'a',
        last: 'b',
        tel: '09120000011',
        nid: NATIONAL_CODES.wrongCheck,
        postal: '123456789',
      },
      'fa',
    )
    expect(r.ok).toBe(false)
    if (!r.ok) {
      expect(r.errors).toContainEqual({ field: 'nid', code: 'checksum' })
      expect(r.errors).toContainEqual({ field: 'postal', code: 'invalid' })
    }
    const ok = recordForm(
      config,
      {
        first: 'a',
        last: 'b',
        tel: '09120000011',
        nid: NATIONAL_CODES.valid,
        postal: '۱۲۳۴۵۶۷۸۹۰',
      },
      'fa',
    )
    expect(ok.ok && ok.data.postal).toBe('1234567890')
  })

  it('needs a mobile or an email', () => {
    const r = recordForm(config, { first: 'a', last: 'b' }, 'en')
    expect(!r.ok && r.errors.map((e) => e.field)).toEqual(['tel', 'email'])
  })
})

describe('R61 nameKey', () => {
  it('joins half-space, Arabic and Persian yeh and kaf, and case', () => {
    const key = (n: { first: string; last: string }) => nameKey(`${n.first} ${n.last}`)
    expect(key(PORTAL_NAMES.motherLoose)).toBe(key(PORTAL_NAMES.mother))
    expect(key(PORTAL_NAMES.wardArabicLetters)).toBe(key(PORTAL_NAMES.ward))
    expect(key(PORTAL_NAMES.adultUpper)).toBe(key(PORTAL_NAMES.adult))
    expect(nameKey('نمونه‌زاده')).toBe('نمونهزاده')
    // BA-53's own example and bug cr-8-sit2-functional-1: yeh with hamza.
    expect(nameKey('عل\u064A رضائی')).toBe(nameKey('علی رضایی'))
    expect(nameKey('کاشائی')).toBe(nameKey('کاشایی'))
  })
})

describe('P17 patient numbers, emails, money', () => {
  it('reads a patient number in Persian digits and grouped', () => {
    expect(normalisePatientNumber(PATIENT_NUMBERS.motherPersian)).toBe(PATIENT_NUMBERS.mother)
    expect(normalisePatientNumber('0200001')).toBeNull()
    expect(normalisePatientNumber('20000111')).toBeNull()
  })

  it('emails ignore case; money ignores separators', () => {
    expect(normaliseEmail(PORTAL_EMAILS.motherUpper)).toBe(PORTAL_EMAILS.mother)
    expect(normaliseEmail('not an email')).toBeNull()
    expect(parseToman('۱٬۵۰۰٬۰۰۰')).toBe(1_500_000)
    expect(parseToman('1,000,000,001')).toBeNull()
  })

  it('signInKind tells a number, an email and a cr-7 user name apart', () => {
    expect(signInKind('۲۰۰۰۰۱۱')).toEqual({ kind: 'number', number: '2000011' })
    expect(signInKind(PORTAL_EMAILS.motherUpper)).toEqual({
      kind: 'email',
      email: PORTAL_EMAILS.mother,
    })
    expect(signInKind('Reception')).toEqual({ kind: 'name', name: 'reception' })
  })
})

describe('cr-8 forms', () => {
  it('sign-in: empty or over-long is null (401 wrong, not counted)', () => {
    expect(signInForm({ user: '', pass: 'x' })).toBeNull()
    expect(signInForm({ user: 'a', pass: 'x'.repeat(LIMITS.passMax + 1) })).toBeNull()
    expect(signInForm({ user: ' 2000011 ', pass: 'secret' })).toEqual({
      user: '2000011',
      pass: 'secret',
    })
  })

  it('sign-up: tel or email, consent required', () => {
    const r = signUpForm({ first: 'a', last: 'b' })
    expect(!r.ok && r.errors).toEqual([
      { field: 'tel', code: 'required' },
      { field: 'email', code: 'required' },
      { field: 'consent', code: 'required' },
    ])
    expect(signUpForm({ first: 'a', last: 'b', email: 'A@example.com', consent: 'on' }).ok).toBe(
      true,
    )
  })

  it('R53: 7 refused and 8 accepted for a patient; 11 and 12 for staff; mismatch; weak; P4', () => {
    const run = (role: 'patient' | 'admin', pw: string, again = pw) =>
      passwordForm(
        { current: 'old', new: pw, again },
        { role, mustChange: false, avoid: ['2000011'] },
      )
    expect(run('patient', '1234567').ok).toBe(false)
    expect(run('patient', '12345678').ok).toBe(true)
    expect(run('admin', '12345678901').ok).toBe(false)
    expect(run('admin', '123456789012').ok).toBe(true)
    const mismatch = run('patient', 'abcdefgh', 'abcdefgx')
    expect(!mismatch.ok && mismatch.errors).toEqual([{ field: 'again', code: 'mismatch' }])
    const weak = passwordForm(
      { new: '2000011', again: '2000011' },
      { role: 'patient', mustChange: true, avoid: ['2000011'] },
    )
    expect(!weak.ok && weak.errors).toEqual([{ field: 'new', code: 'too_short' }])
    const weak2 = passwordForm(
      { new: 'Mother@Example.com', again: 'Mother@Example.com' },
      { role: 'patient', mustChange: true, avoid: [PORTAL_EMAILS.mother] },
    )
    expect(!weak2.ok && weak2.errors).toEqual([{ field: 'new', code: 'weak' }])
    expect(Object.keys(mismatch.values)).toEqual([])
  })

  it('new patient: consent required (decision 7); guardian needs a sign-in and a relationship', () => {
    const r = newPatientForm(
      config,
      { first: 'a', last: 'b', tel: '09120000011', login: 'guardian' },
      'fa',
    )
    expect(!r.ok && r.errors.map((e) => e.field)).toEqual(['consent', 'guardian', 'rel'])
  })

  it('add a person: a real birth date is required', () => {
    const r = addPersonForm(
      {
        first: 'a',
        last: 'b',
        rel: 'child',
        birth_year: '1402',
        birth_month: '12',
        birth_day: '30',
      },
      'fa',
    )
    expect(!r.ok && r.errors).toEqual([{ field: 'birth', code: 'invalid' }])
  })

  it('portal booking: who repeated, at most four, one slot per person', () => {
    const r = portalBookForm(
      config,
      { who: ['3', '3', '4'], reason: 'routine', slot: ['2026-12-14T16:00'] },
      'time',
    )
    expect(!r.ok && r.errors).toEqual([{ field: 'slot', code: 'invalid' }])
    const ok = portalBookForm(config, { who: ['3', '4'], reason: 'post-op' }, 'who')
    expect(ok.ok && ok.data.who).toEqual([3, 4])
  })

  it('payment, fee, pathway, hours, staff login and merge', () => {
    expect(paymentForm({ paid: 'paid' }).ok).toBe(false)
    expect(paymentForm({ paid: 'unpaid' }).ok).toBe(true)
    expect(feeForm({ fee: 'adjust', adj_percent: '101', why: 'x' }).ok).toBe(false)
    expect(feeForm({ fee: 'free' }).ok).toBe(false)
    expect(pathwayForm(config, { stage: 'surgery_booked', place: 'negah' }, 'fa').ok).toBe(false)
    expect(
      pathwayForm(
        config,
        { stage: 'surgery_booked', place: 'other', year: '1405', month: '10', day: '1' },
        'fa',
      ).ok,
    ).toBe(true)
    expect(hoursForm({ sat_opens: '16:00', sat_closes: '20:00', slot_minutes: '15' }).ok).toBe(true)
    expect(hoursForm({ sat_opens: '16:00', slot_minutes: '25' }).ok).toBe(false)
    const login = staffLoginForm({
      role: 'doctor',
      name_fa: 'الف',
      name_en: 'A',
      email: 'D@Example.com',
    })
    expect(login.ok && login.data).toMatchObject({ title: 'doctor', email: 'd@example.com' })
    const merge = mergeForm({ keep: '1', other: '2', sure: 'yes', pick_tel: 'other' }, [
      'tel',
      'email',
    ])
    expect(merge.ok && merge.data.picks).toEqual({ tel: 'other', email: 'keep' })
  })

  it('R62 search reads q in the contract order', () => {
    const kind = (q: string) => {
      const r = patientSearchForm({ q })
      return r.ok ? r.data.query.kind : 'error'
    }
    expect(kind('۲۰۰ ۰۰۱۱')).toBe('number')
    expect(kind('12345678')).toBe('ref')
    expect(kind(NATIONAL_CODES.valid)).toBe('nid')
    expect(kind('0912 000 0011')).toBe('phone')
    expect(kind(PORTAL_EMAILS.mother)).toBe('email')
    expect(kind('A12345678')).toBe('passport')
    expect(kind('\u0645\u0631\u064A\u0645')).toBe('name')
  })
})

describe('portal paths', () => {
  it('Persian at the root, English under /en (P1)', () => {
    expect(portalPaths.signIn('fa')).toBe('/sign-in/')
    expect(portalPaths.signIn('en')).toBe('/en/sign-in/')
    expect(portalPaths.staff.section('en', 12, 'care')).toBe('/en/staff/patients/12/care/')
    expect(portalPaths.staff.requests('en')).toBe('/en/staff/requests/')
    expect(portalPaths.staff.requests('fa')).toBe('/staff/requests/')
    expect(portalPaths.staff.newBooking('fa', '2026-12-14', '16:15', 2)).toBe(
      '/staff/bookings/new/2026-12-14/1615/2/',
    )
    expect(portalPaths.admin.patient('fa', 3, 'archive')).toBe('/staff/admin/patients/3/archive/')
  })
})

describe('portalScenario', () => {
  const s = portalScenario

  it('covers every role and title, a mother with a son and a guardian-only login', () => {
    expect(new Set(s.logins.map((l) => l.role))).toEqual(
      new Set(['admin', 'doctor', 'assistant', 'patient']),
    )
    expect(new Set(s.logins.filter((l) => l.role === 'doctor').map((l) => l.title))).toEqual(
      new Set(['doctor', 'optometrist']),
    )
    expect(s.links.filter((l) => l.login === 'mother').map((l) => l.relationship)).toEqual([
      'self',
      'mother',
    ])
    const guardianLinks = s.links.filter((l) => l.login === 'guardian')
    expect(guardianLinks.map((l) => l.relationship)).toEqual(['guardian'])
  })

  it('covers every visit status, request kind and pathway stage', () => {
    expect(new Set(s.bookings.map((b) => b.status))).toEqual(
      new Set(['booked', 'arrived', 'in_exam', 'seen', 'no_show', 'cancelled']),
    )
    expect(new Set(s.requests.map((r) => r.kind))).toEqual(
      new Set(['general', 'archive', 'delete', 'merge', 'detail_change']),
    )
    expect(new Set(s.pathway.map((p) => p.stage))).toEqual(
      new Set([
        'none',
        'consultation',
        'recommended',
        'surgery_booked',
        'operated',
        'follow_up_done',
      ]),
    )
  })

  it('uses only test identities', () => {
    for (const l of s.logins) if (l.email) expect(l.email.endsWith('@example.com')).toBe(true)
    for (const p of s.patients) {
      expect(normalisePatientNumber(p.number)).toBe(p.number)
      if (p.nid) expect(nationalCodeValid(p.nid)).toBe(true)
    }
  })
})

describe('portal configuration', () => {
  it('has the defaults of content-and-config.md', () => {
    expect(config.portal.test_notice).toBe(true)
    expect(config.portal.routing.routine).toBe('optometrist')
    expect(config.portal.provinces).toHaveLength(31)
    expect(config.portal.note_headings.map((h) => h.key)).toContain('allergies')
    expect(config.portal.satisfaction_days).toBe(14)
    expect(config.portal.follow_up_days).toEqual([1, 7, 30, 90])
    expect(config.portal.urgent_line.fa).toContain('{phone}')
    expect(LIMITS.portalBodyBytes).toBe(65_536)
  })
})

describe('hoursForm (1.14.0: bugs cr-8-sit5-accessibility-1, -regression-3, -mobile-2)', () => {
  it('reads a time typed with a number pad, a dot or Persian digits', () => {
    expect(hoursTime('16:00')).toBe('16:00')
    expect(hoursTime('1600')).toBe('16:00')
    expect(hoursTime('930')).toBe('09:30')
    expect(hoursTime('9:30')).toBe('09:30')
    expect(hoursTime('۱۶۰۰')).toBe('16:00')
    expect(hoursTime('16.30')).toBe('16:30')
    expect(hoursTime('25:99')).toBeNull()
    expect(hoursTime('2460')).toBeNull()
    expect(hoursTime('x')).toBeNull()
  })

  it('saves hours typed without a colon', () => {
    const r = hoursForm({ sat_opens: '1600', sat_closes: '۱۹۰۰', slot_minutes: '15' })
    expect(r.ok && r.data).toEqual({
      hours: [{ day: 'sat', opens: '16:00', closes: '19:00' }],
      slotMinutes: 15,
    })
  })

  it('refills every field as typed and names the field in error', () => {
    const r = hoursForm({
      sat_opens: '25:99',
      sat_closes: '19:00',
      sun_opens: '16:00',
      mon_opens: '18:00',
      mon_closes: '17:00',
      slot_minutes: 'x',
    })
    expect(r.ok).toBe(false)
    if (r.ok) return
    expect(r.values).toMatchObject({
      sat_opens: '25:99',
      sat_closes: '19:00',
      sun_opens: '16:00',
      sun_closes: '',
      mon_opens: '18:00',
      mon_closes: '17:00',
      slot_minutes: 'x',
    })
    expect(r.errors).toEqual([
      { field: 'sat_opens', code: 'invalid' },
      { field: 'sun_closes', code: 'required' },
      { field: 'mon_closes', code: 'invalid' },
      { field: 'slot_minutes', code: 'invalid' },
    ])
  })
})
