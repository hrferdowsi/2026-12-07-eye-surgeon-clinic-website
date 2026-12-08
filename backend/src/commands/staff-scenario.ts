// The seed scenario `staff` (B14; W11 and B11 use it): bookings and requests of every kind and
// status, a closure holding a booking, records made this week and the week before. Every row is
// derived from the clock, so a run on a fixed FAKE_NOW is repeatable. Names and numbers come from
// the shared fixtures; the numbers of the fixture form bodies are left out.
import { createHash } from 'node:crypto'
import { instantOf, weekdayOf, type SiteConfig, type TehranDate } from '@clinic/shared'
import { NAMES, PHONES } from '@clinic/shared/fixtures'
import { nowSeconds, type Clock } from '../clock.js'
import {
  cancelBooking,
  closeRequestWithBooking,
  confirmBooking,
  insertBooking,
  insertClosure,
  insertRequest,
  markRequestCalled,
  markRequestClosed,
  type Db,
  type NewBooking,
  type NewRequest,
} from '../db/index.js'
import { addDays, gridOf, seconds, slotSeconds, windowAt, windowDates } from '../diary/index.js'
import type { Written } from './scenarios.js'

const ORDER = ['sat', 'sun', 'mon', 'tue', 'wed', 'thu', 'fri']

const keyOf = (label: string) =>
  createHash('sha256').update(`seed|staff|${label}`).digest('base64url').slice(0, 22)

/** Writes the rows; the caller has emptied the diary inside the same transaction. */
export function writeStaffDiary(db: Db, config: SiteConfig, clock: Clock): Written {
  const now = nowSeconds(clock)
  const w = windowAt(config, now)
  const length = slotSeconds(config)
  const weekStart: TehranDate = addDays(w.today, -ORDER.indexOf(weekdayOf(w.today)))
  const madeToday = Math.max(w.from, now - 3600)
  // Wednesday 10:00 of the week before: inside the earlier week whatever today is.
  const madeEarlier = seconds(instantOf(addDays(weekStart, -3))) + 10 * 3600
  const futureDays = windowDates(w).filter((d) => gridOf(config, d).some((t) => t >= now))
  const future = futureDays.flatMap((d) => gridOf(config, d).filter((t) => t >= now))
  const past: number[] = []
  for (let d = addDays(weekStart, -7); d < w.today; d = addDays(d, 1)) {
    past.push(...gridOf(config, d))
  }
  const held = gridOf(config, futureDays[3] ?? w.lastDate)
  const closedDay = futureDays[5] ?? w.lastDate

  let b = 0
  const booking = (start: number | undefined, over: Partial<NewBooking>): number => {
    if (start === undefined) throw new Error('the window holds too few times for the scenario')
    b += 1
    return insertBooking(db, {
      reference: String(30_000_000 + b),
      view_key: keyOf(`booking|${String(b)}`),
      form_token: null,
      starts_at: start,
      ends_at: start + length,
      name: NAMES.fa2,
      phone: PHONES.mobile2,
      is_child: 0,
      age: null,
      reason: 'strabismus',
      note: '',
      heard_from: null,
      lang: 'fa',
      source: 'web',
      created_at: madeEarlier,
      ...over,
    })
  }
  const confirmed = (id: number) => confirmBooking(db, id, madeToday)
  const cancel = (id: number, by: 'patient' | 'staff') => cancelBooking(db, id, by, madeToday)

  // Upcoming.
  booking(future[0], {
    name: NAMES.fa,
    phone: PHONES.mobile3,
    is_child: 1,
    age: 6,
    heard_from: 'search',
    created_at: madeToday,
  })
  confirmed(
    booking(future[1], { name: NAMES.en2, phone: PHONES.foreign2, lang: 'en', reason: 'orbit' }),
  )
  const byPhone = booking(future[2], {
    phone: PHONES.landline,
    source: 'staff',
    reason: 'eyelids',
    note: 'seed',
    created_at: madeToday,
  })
  confirmed(byPhone)
  cancel(booking(future[3], { reason: 'tear-ducts' }), 'patient')
  const keptClosed = future[4]
  cancel(booking(keptClosed, { reason: 'other' }), 'staff')
  booking(held[0], { name: NAMES.fa, phone: PHONES.mobile3, is_child: 1, age: 9 })
  // The weeks before: kept, cancelled, taken by phone.
  booking(past[0], { created_at: madeEarlier - 3 * 86_400 })
  cancel(booking(past[1], { name: NAMES.en2, phone: PHONES.foreign2, lang: 'en' }), 'patient')
  booking(past.at(-1), { phone: PHONES.landline, source: 'staff', reason: 'orbit' })

  const closure = (starts: number | undefined, ends: number | undefined) => {
    if (starts === undefined || ends === undefined) throw new Error('no time for the closure')
    insertClosure(db, {
      starts_at: starts,
      ends_at: ends,
      note: '',
      created_by: null,
      created_at: madeEarlier,
    })
  }
  closure(keptClosed, keptClosed === undefined ? undefined : keptClosed + length)
  closure(held[0], held[1] === undefined ? undefined : held[1] + length)
  closure(seconds(instantOf(closedDay)), seconds(instantOf(addDays(closedDay, 1))))

  const requests: Omit<NewRequest, 'reference' | 'view_key'>[] = [
    { ...call, phone: PHONES.mobile3, created_at: madeToday },
    { ...call, name: NAMES.fa, cause: 'none_free', reason: 'strabismus', created_at: madeEarlier },
    {
      ...call,
      phone: PHONES.landline,
      cause: 'paused',
      preferred_days: '',
      created_at: madeEarlier,
    },
    { ...call, phone: PHONES.landline, reason: 'orbit', created_at: madeToday },
    { ...abroad, country: 'OM', created_at: madeToday },
    { ...abroad, country: 'other', country_other: 'Sample Land', created_at: madeEarlier },
  ]
  const ids = requests.map((r, i) =>
    insertRequest(db, {
      ...r,
      reference: String(40_000_000 + i),
      view_key: keyOf(`request|${String(i)}`),
    }),
  )
  const [, , called = 0, madeIntoBooking = 0, , answered = 0] = ids
  markRequestCalled(db, called)
  closeRequestWithBooking(db, madeIntoBooking, byPhone, madeToday)
  markRequestClosed(db, answered, madeToday)
  return { bookings: b, requests: requests.length, closures: 3 }
}

const call: Omit<NewRequest, 'reference' | 'view_key' | 'created_at'> = {
  form_token: null,
  kind: 'call',
  cause: 'chosen',
  name: NAMES.fa2,
  phone: PHONES.mobile2,
  email: null,
  country: null,
  country_other: null,
  reach_by: 'call',
  reason: 'eyelids',
  preferred_days: 'sat,wed',
  note: '',
  lang: 'fa',
}

const abroad: Omit<NewRequest, 'reference' | 'view_key' | 'created_at'> = {
  ...call,
  kind: 'abroad',
  name: NAMES.en2,
  phone: PHONES.foreign2,
  reason: 'tear-ducts',
  preferred_days: '',
  lang: 'en',
}
