// Ported from backend/test/week.test.ts (cr-7-T4): the weekly counts (R35; openapi.yaml
// /staff/week/ and /staff/week/{date}/), checked against counts made by hand here from the rows of
// the `staff` seed scenario, written into local D1 by the Node code. The test places each record
// in its week by Tehran date strings, not by the seconds range the code uses.
import { addDays, gridOf, instantAt, seconds, slotSeconds } from '@clinic/backend/pure'
import { tehranDate, type AllLang, type StaffWeekVM, type TehranDate } from '@clinic/shared/core'
import { FIXED_NOW, testConfig } from '@clinic/shared/fixtures'
import { describe, expect, it } from 'vitest'
import { configClosingAt } from '../../test/helpers/hours.js'
import { staffWeek } from '../src/diary/index.js'
import { rows } from './helpers/forms.js'
import { seedScenario } from './helpers/scenario.js'
import { staffTest, staffVm, type StaffTest } from './helpers/staff.js'
import { useLocalD1 } from './helpers/worker.js'

const d1 = useLocalD1()
const config = testConfig('sample')
const TODAY = '2026-12-12' // FIXED_NOW is a Saturday in Tehran: the current week starts today.
const EARLIER = '2026-12-05'

interface Booking {
  starts_at: number
  ends_at: number
  status: string
  cancelled_at: number | null
  is_child: number
  reason: string
  heard_from: string | null
  lang: AllLang
  source: string
  phone: string
  created_at: number
}
interface Request {
  kind: string
  cause: string
  status: string
  reason: string
  lang: AllLang
  country: string | null
  country_other: string | null
  created_at: number
}

const dayOf = (s: number): TehranDate => tehranDate(instantAt(s))
const inWeek = (start: TehranDate, s: number | null): boolean =>
  s !== null && dayOf(s) >= start && dayOf(s) <= addDays(start, 6)

async function byHand(
  s: StaffTest,
  start: TehranDate,
): Promise<Omit<StaffWeekVM, 'chrome' | 'previous' | 'next'>> {
  const allBookings = await rows<Booking>(s.db, 'SELECT * FROM booking')
  const allRequests = await rows<Request>(s.db, 'SELECT * FROM request')
  const closures = await rows<{ starts_at: number; ends_at: number }>(s.db, 'SELECT * FROM closure')
  const bookings = allBookings.filter((b) => inWeek(start, b.created_at))
  const requests = allRequests.filter((r) => inWeek(start, r.created_at))
  const tally = (keys: string[]) => {
    const out: Record<string, number> = {}
    for (const k of keys) out[k] = (out[k] ?? 0) + 1
    return out
  }
  const length = slotSeconds(config)
  let openTimes = 0
  let bookedTimes = 0
  for (let i = 0; i < 7; i += 1) {
    for (const t of gridOf(config, addDays(start, i))) {
      const holds = allBookings.some(
        (b) => b.status === 'booked' && b.starts_at < t + length && b.ends_at > t,
      )
      const closed = closures.some((c) => c.starts_at < t + length && c.ends_at > t)
      if (holds) bookedTimes += 1
      if (holds || !closed) openTimes += 1
    }
  }
  const abroad = requests.filter((r) => r.kind === 'abroad')
  const byLang: Record<AllLang, number> = {
    fa: [...bookings, ...requests].filter((x) => x.lang === 'fa').length,
    en: [...bookings, ...requests].filter((x) => x.lang === 'en').length,
    ar: [...bookings, ...requests].filter((x) => x.lang === 'ar').length,
    tg: [...bookings, ...requests].filter((x) => x.lang === 'tg').length,
  }
  const countries = [
    ...new Set(abroad.map((r) => (r.country === 'other' ? r.country_other : r.country))),
  ]
  return {
    weekStart: start,
    bookings: bookings.length,
    requests: requests.length,
    cancellations: allBookings.filter((b) => inWeek(start, b.cancelled_at)).length,
    byLang,
    byReason: tally([...bookings, ...requests].map((x) => x.reason)),
    children: bookings.filter((b) => b.is_child === 1).length,
    adults: bookings.filter((b) => b.is_child === 0).length,
    byHeardFrom: tally(
      bookings.filter((b) => b.source === 'web').map((b) => b.heard_from ?? 'none'),
    ),
    openTimes,
    bookedTimes,
    requestsNoneFree: requests.filter((r) => r.cause === 'none_free').length,
    bookingsAbroad: bookings.filter((b) => !b.phone.startsWith('+98')).length,
    requestsAbroad: countries.map((c) => {
      const of = abroad.filter((r) => (r.country === 'other' ? r.country_other : r.country) === c)
      return {
        country: c ?? '',
        total: of.length,
        answered: of.filter((r) => r.status !== 'new').length,
      }
    }),
  }
}

async function seeded(): Promise<StaffTest> {
  const s = await staffTest(d1())
  await seedScenario(s.db, config, 'staff')
  return s
}

async function weekVm(s: StaffTest, url: string): Promise<StaffWeekVM> {
  const res = await s.get(url)
  expect(res.statusCode, url).toBe(200)
  expect(res.headers['x-robots-tag']).toBe('noindex')
  return staffVm(s.calls, 'staff.week')
}

describe('weekly counts (B11, R35)', () => {
  it('B11 criterion 1: every count equals a count made by hand from the staff scenario, for the current and an earlier week', async () => {
    const s = await seeded()
    const counts = await weekVm(s, '/staff/week/')
    expect(counts).toEqual({
      ...(await byHand(s, TODAY)),
      chrome: counts.chrome,
      previous: EARLIER,
      next: null,
    })
    // The scenario puts records in both weeks, so neither check passes on zeros.
    expect(counts.bookings).toBeGreaterThan(0)
    expect(counts.cancellations).toBeGreaterThan(0)
    expect(counts.bookedTimes).toBeGreaterThan(0)

    for (const date of [EARLIER, '2026-12-09', '2026-12-11']) {
      const earlier = await weekVm(s, `/staff/week/${date}/`)
      expect(earlier, date).toEqual({
        ...(await byHand(s, EARLIER)),
        // (cr-8-T18) The chrome names the page's own other-language path (P1).
        chrome: { ...counts.chrome, otherLangPath: `/en/staff/week/${date}/` },
        previous: '2026-11-28',
        next: TODAY,
      })
      expect(earlier.bookings).toBeGreaterThan(0)
      expect(earlier.requests).toBeGreaterThan(0)
    }
    // Any day of the current week gives the current week.
    const friday = await weekVm(s, '/staff/week/2026-12-18/')
    expect(friday.weekStart).toBe(TODAY)
    expect(friday.next).toBeNull()
  })

  it('B11 criterion 2: staff bookings count as bookings but not in byHeardFrom; requests from abroad by country with how many are no longer new', async () => {
    const s = await seeded()
    const current = await weekVm(s, '/staff/week/')
    const staffMade = (
      await rows<{ created_at: number }>(
        s.db,
        "SELECT created_at FROM booking WHERE source = 'staff'",
      )
    ).filter((b) => inWeek(TODAY, b.created_at)).length
    expect(staffMade).toBeGreaterThan(0)
    const heard = Object.values(current.byHeardFrom).reduce((a, n) => a + n, 0)
    expect(heard).toBe(current.bookings - staffMade)
    expect(current.byHeardFrom).toEqual({ search: 1 })
    expect(current.requestsAbroad).toEqual([{ country: 'OM', total: 1, answered: 0 }])

    const earlier = await weekVm(s, `/staff/week/${EARLIER}/`)
    expect(earlier.requestsAbroad).toEqual([{ country: 'Sample Land', total: 1, answered: 1 }])
    expect(earlier.requestsNoneFree).toBe(1)
    // The earlier week holds a staff booking too, and web bookings that did not say: `none`.
    expect(earlier.byHeardFrom.none).toBe(earlier.bookings - 1)
  })

  it('B11 criterion 3: a week after the current one answers 404; next is null on the current week; a bad date is 404 and other methods 405', async () => {
    const s = await seeded()
    expect((await weekVm(s, '/staff/week/')).next).toBeNull()
    for (const url of ['/staff/week/2026-12-19/', '/staff/week/2027-03-01/']) {
      const res = await s.get(url)
      expect(res.statusCode, url).toBe(404)
      expect(res.headers['x-robots-tag']).toBe('noindex')
    }
    for (const url of ['/staff/week/2026-13-01/', '/staff/week/۲۰۲۶-۱۲-۱۲/', '/staff/week/x/']) {
      expect((await s.get(url)).statusCode, url).toBe(404)
    }
    const put = await s.app.inject({
      method: 'PUT',
      url: '/staff/week/2026-12-12/',
      headers: s.headers,
    })
    expect(put.statusCode).toBe(405)
    expect(put.headers.allow).toBe('GET, HEAD')
  })

  it('B11: without a session the week answers 303 to sign-in', async () => {
    const s = await seeded()
    const res = await s.app.inject({ url: '/staff/week/' })
    expect(res.statusCode).toBe(303)
    expect(res.headers.location).toBe('/sign-in/')
  })
})

describe('weekly counts and the closing time (R20a, R35)', () => {
  it('R20a: with closing at 19:30 a full week with nothing closed counts 42 open times', async () => {
    const s = await staffTest(d1())
    const late = configClosingAt('19:30')
    const week = await staffWeek(s.db, late, seconds(FIXED_NOW), TODAY)
    // Three office days (hours.days) of 14 times each.
    expect(late.hours.days).toHaveLength(3)
    expect(week?.openTimes).toBe(42)
    expect(week?.bookedTimes).toBe(0)
  })
})
