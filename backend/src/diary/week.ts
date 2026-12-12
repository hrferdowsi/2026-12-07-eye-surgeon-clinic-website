// One week, Saturday to Friday by Tehran day, counted from the records (R35; StaffWeekVM;
// openapi.yaml /staff/week/). Four range queries whatever the week holds.
// Which records each split covers (the contract names the fields only; see the cycle 4 report):
// - byLang and byReason: bookings and requests made in the week (both carry them).
// - children and adults: bookings only (a request has no child field).
// - byHeardFrom: web bookings only; a web booking that did not say is `none` (B11 criterion 2).
// - openTimes: grid times starting in the week that are not closed, or that hold a booking (the
//   day list shows such a time as the booking, R33), so bookedTimes never exceeds openTimes.
import {
  ALL_LANGS,
  instantOf,
  weekdayOf,
  type AllLang,
  type SiteConfig,
  type StaffWeekVM,
  type TehranDate,
} from '@clinic/shared'
import { nowSeconds, type Clock } from '../clock.js'
import {
  bookedOverlapping,
  bookingsMadeBetween,
  cancellationsBetween,
  closuresOverlapping,
  requestsMadeBetween,
  type Db,
} from '../db/index.js'
import { addDays, gridOf, overlaps, seconds, slotSeconds, windowAt } from './grid.js'
import { isAbroad } from './rows.js'

export type StaffWeek = Omit<StaffWeekVM, 'chrome'>

const ORDER = ['sat', 'sun', 'mon', 'tue', 'wed', 'thu', 'fri']

/** The Saturday that starts the week holding `date`. */
export function weekStartOf(date: TehranDate): TehranDate {
  return addDays(date, -ORDER.indexOf(weekdayOf(date)))
}

const add = <K extends string>(into: Partial<Record<K, number>>, key: K): void => {
  into[key] = (into[key] ?? 0) + 1
}

/** The counts of the week holding `date`; null for a week after the current one. */
export function staffWeek(
  db: Db,
  config: SiteConfig,
  clock: Clock,
  date: TehranDate,
): StaffWeek | null {
  const current = weekStartOf(windowAt(config, nowSeconds(clock)).today)
  const weekStart = weekStartOf(date)
  if (weekStart > current) return null
  const end = addDays(weekStart, 7)
  const from = seconds(instantOf(weekStart))
  const to = seconds(instantOf(end))

  const bookings = bookingsMadeBetween(db, from, to)
  const requests = requestsMadeBetween(db, from, to)
  const byLang = Object.fromEntries(ALL_LANGS.map((l) => [l, 0])) as Record<AllLang, number>
  const byReason: StaffWeekVM['byReason'] = {}
  const byHeardFrom: StaffWeekVM['byHeardFrom'] = {}
  let children = 0
  for (const b of bookings) {
    byLang[b.lang] += 1
    add(byReason, b.reason)
    if (b.is_child === 1) children += 1
    if (b.source === 'web') add(byHeardFrom, b.heard_from ?? 'none')
  }
  const abroad = new Map<string, { country: string; total: number; answered: number }>()
  for (const r of requests) {
    byLang[r.lang] += 1
    add(byReason, r.reason)
    if (r.kind !== 'abroad') continue
    // A code, or the text typed under "another country" (web names a code in Persian).
    const country = r.country === 'other' ? (r.country_other ?? '') : (r.country ?? '')
    const entry = abroad.get(country) ?? { country, total: 0, answered: 0 }
    entry.total += 1
    if (r.status !== 'new') entry.answered += 1
    abroad.set(country, entry)
  }

  const length = slotSeconds(config)
  const booked = bookedOverlapping(db, from, to)
  const closed = closuresOverlapping(db, from, to)
  let openTimes = 0
  let bookedTimes = 0
  for (let d = weekStart; d < end; d = addDays(d, 1)) {
    for (const t of gridOf(config, d)) {
      const holds = overlaps(t, t + length, booked)
      if (holds) bookedTimes += 1
      if (holds || !overlaps(t, t + length, closed)) openTimes += 1
    }
  }

  return {
    weekStart,
    previous: addDays(weekStart, -7),
    next: weekStart < current ? end : null,
    bookings: bookings.length,
    requests: requests.length,
    cancellations: cancellationsBetween(db, from, to),
    byLang,
    byReason,
    children,
    adults: bookings.length - children,
    byHeardFrom,
    openTimes,
    bookedTimes,
    requestsNoneFree: requests.filter((r) => r.cause === 'none_free').length,
    bookingsAbroad: bookings.filter((b) => isAbroad(b.phone)).length,
    requestsAbroad: [...abroad.values()].sort(
      (a, b) => b.total - a.total || (a.country < b.country ? -1 : 1),
    ),
  }
}
