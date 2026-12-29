// Booking in the portal for one or several linked people (cr-8-T24; R67, R72, R91, R26, R20a,
// R33; BA-59, BA-65; openapi.yaml /{plang}/portal/book/, /confirm/; architecture 3.9 "Calendars
// and visits"). The reason routes to a doctor (R91: `routine` to the optometrist's calendar when
// it has hours, else the office phone; every other reason to doctor 1). Each person gets their
// own visit at their own time; with two or more, the nearest runs of adjacent free times of one
// doctor are offered first. The confirm writes every visit in one guarded insert: all or none.
// Refusals are values; only faults throw.
import { instantAt, seconds, windowAt } from '@clinic/backend/pure'
import {
  fromSlotValue,
  tehranDate,
  type DayVM,
  type Instant,
  type Lang,
  type Reason,
  type SiteConfig,
  type SlotValue,
  type SurgeryHint,
} from '@clinic/shared/core'
import type { D1Database, D1PreparedStatement } from '../bindings.js'
import {
  bookingByToken,
  portalBookingsInsert,
  referenceUsed,
  selfPhone,
  switchesOff,
  upcomingForPatients,
  webBookingsCreated,
  type PatientRow,
  type PortalBookingRow,
} from '../db/index.js'
import { uniqueColumn } from '../db/run.js'
import { isBookable } from './book.js'
import { dayOf, daysOf } from './calendar.js'
import { calendarOf, routineCalendar, type DoctorCal } from './doctors.js'
import { slotSecondsOf } from './hours.js'
import { KEY_TRIES, newReference, newViewKey } from './keys.js'
import { bookNextFollowUpStatement } from './pathway.js'

/** R91: the calendar a reason books, or null (routine with no optometrist hours: phone). */
export async function routedCalendar(
  db: D1Database,
  config: SiteConfig,
  reason: Reason,
  now: number,
): Promise<DoctorCal | null> {
  if (reason === 'routine') return routineCalendar(db, config, now)
  const main = await calendarOf(db, config, 1)
  if (main === null) throw new Error('doctor 1 is missing')
  return main
}

/** The calendar's days in the web's window (the 2-hour rule and the days-ahead limit, R20a). */
export function portalDays(
  db: D1Database,
  config: SiteConfig,
  now: number,
  cal: DoctorCal,
): Promise<DayVM[]> {
  return daysOf(db, config, windowAt(config, now), cal)
}

/** BA-59: runs of `count` adjacent free times of one calendar, nearest first (at most `max`). */
export function adjacentRuns(
  days: readonly DayVM[],
  cal: DoctorCal,
  count: number,
  max = 3,
): { slots: SlotValue[]; startsAt: Instant }[] {
  const length = slotSecondsOf(cal.hours)
  const runs: { slots: SlotValue[]; startsAt: Instant }[] = []
  for (const day of days) {
    const free = day.slots.filter((s) => s.state === 'free')
    const starts = free.map((s) => seconds(s.startsAt))
    for (let i = 0; i + count <= free.length && runs.length < max; i += 1) {
      let adjacent = true
      for (let k = 1; k < count; k += 1) {
        if (starts[i + k] !== (starts[i] ?? 0) + k * length) adjacent = false
      }
      const first = free[i]
      if (adjacent && first !== undefined) {
        runs.push({ slots: free.slice(i, i + count).map((s) => s.value), startsAt: first.startsAt })
      }
    }
    if (runs.length >= max) break
  }
  return runs
}

export type PortalBookResult =
  | { kind: 'booked'; ids: number[] }
  | { kind: 'taken' }
  | { kind: 'phone_limit'; patientId: number }
  | { kind: 'token_reused' }
  /** (cr-11, Q20) Booking in the portal was turned off before the insert. */
  | { kind: 'switched_off' }
  /** (bug cr-8-sit5-pen-01, R26a) The daily web-booking ceiling: each person is one booking. */
  | { kind: 'paused' }

export interface PortalBookInput {
  login: number
  /** The people, in the form's order, each already found among the login's linked records. */
  people: readonly PatientRow[]
  slots: readonly string[]
  reason: Reason
  surgeryHint: SurgeryHint | null
  token: string | null
  lang: Lang
  cal: DoctorCal
  /** Statements written after the insert in its batch (the audit lines). */
  after: (count: number) => D1PreparedStatement[]
}

/** Whole years between a Gregorian `YYYY-MM-DD` birth date and the Tehran day of `now`. */
function ageOf(birth: string | null, now: number): number | null {
  if (birth === null) return null
  const today = tehranDate(instantAt(now))
  const years = Number(today.slice(0, 4)) - Number(birth.slice(0, 4))
  return today.slice(5) < birth.slice(5) ? years - 1 : years
}

/** POST /portal/book/confirm/: the checks in the contract's order, then the one insert. */
export async function portalBook(
  db: D1Database,
  config: SiteConfig,
  now: number,
  input: PortalBookInput,
): Promise<PortalBookResult> {
  const perRecord = config.booking.per_number
  const limited = async (): Promise<PortalBookResult | null> => {
    const counts = await upcomingForPatients(
      db,
      input.people.map((p) => p.id),
      now,
    )
    const over = counts.find((c) => c.n >= perRecord)
    return over === undefined ? null : { kind: 'phone_limit', patientId: over.patient_id }
  }
  if (input.token !== null && (await bookingByToken(db, input.token)) !== null) {
    return { kind: 'token_reused' }
  }
  // (bug cr-8-sit5-pen-01, R72 with R26a) Portal bookings count toward the daily ceiling, so
  // they obey it too, one per person.
  const ceiling = { ...dayOf(config, now), max: config.booking.daily_booking_ceiling }
  const overCeiling = async () =>
    (await webBookingsCreated(db, ceiling.from, ceiling.to)) + input.people.length > ceiling.max
  if (await overCeiling()) return { kind: 'paused' }
  const early = await limited()
  if (early !== null) return early
  const starts = input.slots.map((s) => {
    const asked = fromSlotValue(s)
    return asked === null ? null : seconds(asked)
  })
  for (const start of starts) {
    if (start === null || !(await isBookable(db, config, now, start, undefined, input.cal))) {
      return { kind: 'taken' }
    }
  }
  const length = slotSecondsOf(input.cal.hours)
  // (bug cr-8-sit5-functional-2, R31, R32) The person's mobile, else their landline, else the
  // phone of the login's own record, so the office can reach the family; else empty.
  const needsFallback = input.people.some((p) => (p.mobile ?? p.landline) === null)
  const fallback = needsFallback ? await selfPhone(db, input.login) : ''
  for (let i = 0; i < KEY_TRIES; i += 1) {
    const rows: PortalBookingRow[] = input.people.map((p, k) => {
      const start = starts[k] ?? 0
      const age = ageOf(p.birth_date, now)
      return {
        reference: newReference(),
        view_key: newViewKey(),
        starts_at: start,
        ends_at: start + length,
        name: `${p.first_name} ${p.last_name}`.trim(),
        person: {
          first: p.first_name,
          last: p.last_name,
          firstEn: p.first_name_en,
          lastEn: p.last_name_en,
        },
        phone: p.mobile ?? p.landline ?? fallback,
        is_child: age !== null && age < 18 ? 1 : 0,
        age: age !== null && age < 18 ? age : null,
        patient_id: p.id,
      }
    })
    let made: number
    try {
      const [inserted] = await db.batch([
        portalBookingsInsert(
          db,
          {
            form_token: input.token,
            reason: input.reason,
            surgery_hint: input.surgeryHint,
            lang: input.lang,
            created_at: now,
            doctor_id: input.cal.doctorId,
            booked_by: input.login,
            perRecord,
            now,
            ceiling,
          },
          rows,
        ),
        ...input.after(rows.length),
        // R94 (1.20.0): a check-up booking takes the person's open follow-up.
        ...(input.reason === 'post-op'
          ? rows.map((r) => bookNextFollowUpStatement(db, r.patient_id, r.view_key))
          : []),
      ])
      made = inserted?.meta.changes ?? 0
    } catch (err) {
      const column = uniqueColumn(err, 'booking')
      if (column === null) throw err
      if (column === 'form_token') return { kind: 'token_reused' }
      if (column === 'reference' || column === 'view_key') continue
      // Criterion 6: the per-doctor unique index is the last guard.
      return { kind: 'taken' }
    }
    if (made === rows.length) {
      const ids = await Promise.all(rows.map((r) => idOfView(db, r.view_key)))
      return { kind: 'booked', ids }
    }
    // Refused by its own guard (all or none): name the first rule that holds now.
    if ((await switchesOff(db))['booking.portal'].includes(input.lang)) {
      return { kind: 'switched_off' }
    }
    if ((await Promise.all(rows.map((r) => referenceUsed(db, r.reference)))).some(Boolean)) continue
    if (await overCeiling()) return { kind: 'paused' }
    const late = await limited()
    if (late !== null) return late
    return { kind: 'taken' }
  }
  throw new Error('booking: no unused reference')
}

async function idOfView(db: D1Database, viewKey: string): Promise<number> {
  const found = await db
    .prepare('SELECT id FROM booking WHERE view_key = ?1')
    .bind(viewKey)
    .first<{ id: number }>()
  if (found === null) throw new Error('booking: made but not found')
  return found.id
}
