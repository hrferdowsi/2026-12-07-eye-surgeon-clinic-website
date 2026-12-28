import { describe, expect, it } from 'vitest'
import { paths } from '../src/routes.js'
import { ALL_LANGS } from '../src/types.js'
import {
  fromSlotValue,
  instantOf,
  isTehranDate,
  tehranDate,
  toSlotValue,
  weekdayOf,
} from '../src/time.js'
import { FIXED_NOW } from '../src/fixtures/index.js'

describe('Tehran time', () => {
  it('maps instants to Tehran slots and days at UTC+3:30', () => {
    expect(toSlotValue('2026-12-14T12:45:00Z')).toBe('2026-12-14T16:15')
    expect(fromSlotValue('2026-12-14T16:15')).toBe('2026-12-14T12:45:00Z')
    expect(tehranDate('2026-12-13T20:30:00Z')).toBe('2026-12-14')
    expect(instantOf('2026-12-14')).toBe('2026-12-13T20:30:00Z')
    expect(weekdayOf(tehranDate(FIXED_NOW))).toBe('sat')
  })
  it('refuses dates that do not exist', () => {
    expect(fromSlotValue('2026-02-30T16:00')).toBeNull()
    expect(fromSlotValue('2026-12-14T24:00')).toBeNull()
    expect(isTehranDate('2026-13-01')).toBe(false)
    expect(isTehranDate('2028-02-29')).toBe(true)
  })
})

describe('routes', () => {
  it('builds Persian paths without a prefix, its home excepted (cr-11, Q18), and English under /en', () => {
    expect(paths.home('fa')).toBe('/fa/')
    expect(paths.home('en')).toBe('/en/')
    expect(paths.topic('en', 'strabismus', 'children')).toBe('/en/strabismus/children/')
    expect(paths.staff.newBooking('2026-12-14', '16:15')).toBe(
      '/staff/bookings/new/2026-12-14/1615/',
    )
  })

  it('cr-2-T2 (BA-5): every language path builder takes the four prefixes', () => {
    const prefix = { fa: '', en: '/en', ar: '/ar', tg: '/tg' } as const
    expect(paths.home('ar')).toBe('/ar/')
    expect(paths.booking('tg')).toBe('/tg/booking/')
    for (const lang of ALL_LANGS) {
      const p = prefix[lang]
      expect(paths.home(lang)).toBe(`/${lang}/`)
      expect(paths.about(lang)).toBe(`${p}/about/`)
      expect(paths.office(lang)).toBe(`${p}/office/`)
      expect(paths.abroad(lang)).toBe(`${p}/abroad/`)
      expect(paths.privacy(lang)).toBe(`${p}/privacy/`)
      expect(paths.questions(lang)).toBe(`${p}/questions/`)
      expect(paths.articles(lang)).toBe(`${p}/articles/`)
      expect(paths.article(lang, 'a')).toBe(`${p}/articles/a/`)
      expect(paths.area(lang, 'orbit')).toBe(`${p}/orbit/`)
      expect(paths.topic(lang, 'orbit', 't')).toBe(`${p}/orbit/t/`)
      expect(paths.site(lang, '/x/')).toBe(`${p}/x/`)
      expect(paths.booking(lang)).toBe(`${p}/booking/`)
      expect(paths.bookingDone(lang, 'k')).toBe(`${p}/booking/done/k/`)
      expect(paths.visitIcs(lang, 'k')).toBe(`${p}/booking/done/k/visit.ics`)
      expect(paths.abroadRequest(lang)).toBe(`${p}/abroad/request/`)
      expect(paths.requestDone(lang, 'k')).toBe(`${p}/request/done/k/`)
      expect(paths.check(lang)).toBe(`${p}/check/`)
      expect(paths.checkCancel(lang)).toBe(`${p}/check/cancel/`)
      expect(paths.request(lang)).toBe(`${p}/request/`)
    }
  })
})
