// The patient scenarios of the seed command (B13; W10 uses them): written straight through the db
// module, so the per-number limit and the daily ceilings do not stop them. Every name and number
// comes from the shared fixtures; references and view keys are derived, so a run is repeatable.
import { createHash } from 'node:crypto'
import type { SiteConfig } from '@clinic/shared'
import { NAMES, PHONES } from '@clinic/shared/fixtures'
import { nowSeconds, type Clock } from '../clock.js'
import {
  clearDiary,
  immediate,
  insertBooking,
  insertClosure,
  insertRequest,
  type Db,
  type NewRequest,
} from '../db/index.js'
import { gridOf, slotSeconds, windowAt, windowDates } from '../diary/index.js'
import { writeStaffDiary } from './staff-scenario.js'

export const SCENARIOS = ['empty', 'busy', 'full', 'staff'] as const
export type Scenario = (typeof SCENARIOS)[number]

export const isScenario = (value: string): value is Scenario =>
  (SCENARIOS as readonly string[]).includes(value)

export interface Written {
  bookings: number
  requests: number
  closures: number
}

// The numbers of the fixture form bodies (PHONES.mobile, PHONES.foreign, PHONES.landline for a
// request) are left out of the bookings, so a test that posts those bodies is not refused or
// answered as a repeat because of the scenario.
const PEOPLE = [
  { name: NAMES.fa2, phone: PHONES.mobile2, lang: 'fa' },
  { name: NAMES.en2, phone: PHONES.foreign2, lang: 'en' },
  { name: NAMES.fa, phone: PHONES.mobile3, lang: 'fa' },
] as const
const REASONS = ['strabismus', 'eyelids', 'tear-ducts', 'orbit', 'other'] as const

const person = (i: number) => PEOPLE[i % PEOPLE.length] ?? PEOPLE[0]
const viewKey = (label: string, i: number) =>
  createHash('sha256')
    .update(`seed|${label}|${String(i)}`)
    .digest('base64url')
    .slice(0, 22)

/** Replaces the diary with `scenario` at the clock's now. Staff accounts are left alone. */
export function writeScenario(
  db: Db,
  config: SiteConfig,
  clock: Clock,
  scenario: Scenario,
): Written {
  const now = nowSeconds(clock)
  const w = windowAt(config, now)
  // Made yesterday, so today's ceilings (R26a, D12) stay untouched.
  const madeAt = w.from - 86_400
  const length = slotSeconds(config)
  const times = windowDates(w).flatMap((d) => gridOf(config, d).filter((t) => t >= now))
  const officeDays = windowDates(w).filter((d) => gridOf(config, d).length > 0)

  return immediate(db, (): Written => {
    clearDiary(db)
    if (scenario === 'empty') return { bookings: 0, requests: 0, closures: 0 }
    if (scenario === 'staff') return writeStaffDiary(db, config, clock)

    // busy: every third time taken, one office day closed, three requests; full: every time taken.
    const closedDay = scenario === 'busy' ? officeDays[2] : undefined
    const closedGrid = closedDay === undefined ? [] : gridOf(config, closedDay)
    const booked = times.filter(
      (t, i) => (scenario === 'full' || i % 3 === 0) && !closedGrid.includes(t),
    )
    booked.forEach((start, i) => {
      const p = person(i)
      insertBooking(db, {
        reference: String(10_000_000 + i),
        view_key: viewKey(`${scenario}|booking`, i),
        form_token: null,
        starts_at: start,
        ends_at: start + length,
        name: p.name,
        phone: p.phone,
        is_child: i % 2 === 0 ? 1 : 0,
        age: i % 2 === 0 ? 4 + (i % 10) : null,
        reason: REASONS[i % REASONS.length] ?? 'other',
        note: '',
        heard_from: null,
        lang: p.lang,
        source: i % 4 === 3 ? 'staff' : 'web',
        created_at: madeAt,
      })
    })

    let closures = 0
    const [first] = closedGrid
    const last = closedGrid.at(-1)
    if (first !== undefined && last !== undefined) {
      insertClosure(db, {
        starts_at: first,
        ends_at: last + length,
        note: '',
        created_by: null,
        created_at: madeAt,
      })
      closures = 1
    }

    const requests: Omit<NewRequest, 'reference' | 'view_key'>[] = [
      {
        form_token: null,
        kind: 'call',
        cause: scenario === 'full' ? 'none_free' : 'chosen',
        name: NAMES.fa,
        phone: PHONES.mobile3,
        email: null,
        country: null,
        country_other: null,
        reach_by: 'call',
        reason: 'eyelids',
        preferred_days: config.hours.days.slice(0, 2).join(','),
        note: '',
        lang: 'fa',
        created_at: madeAt,
      },
      {
        form_token: null,
        kind: 'abroad',
        cause: 'chosen',
        name: NAMES.en2,
        phone: PHONES.foreign2,
        email: null,
        country: 'OM',
        country_other: null,
        reach_by: 'call',
        reason: 'tear-ducts',
        preferred_days: '',
        note: '',
        lang: 'en',
        created_at: madeAt,
      },
    ]
    requests.forEach((r, i) => {
      insertRequest(db, {
        ...r,
        reference: String(20_000_000 + i),
        view_key: viewKey(`${scenario}|request`, i),
      })
    })
    return { bookings: booked.length, requests: requests.length, closures }
  })
}
