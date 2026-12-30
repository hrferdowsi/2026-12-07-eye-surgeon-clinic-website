// What the office does to the diary (R32, R34; ported from backend/src/diary/staff-book.ts): a
// booking taken by phone, through the same `isBookable` and guarded insert as a web booking, and a
// cancel that frees the time or keeps it closed. Each change that writes more than one row is one
// batch whose dependent write is guarded in its own WHERE (db/staff-records.ts). Refusals are
// values.
import { addDays, instantAt, seconds, windowAt } from '@clinic/backend/pure'
import {
  fromSlotValue,
  instantOf,
  monthsAhead,
  tehranDate,
  toSlotValue,
  type CoreLang,
  type DayVM,
  type HeardFrom,
  type MonthVM,
  type NameVM,
  type SiteConfig,
  type SurgeryHint,
  type SlotVM,
  type StaffBookingData,
  type TehranDate,
} from '@clinic/shared/core'
import type { D1Database, D1PreparedStatement } from '../bindings.js'
import {
  bookingById,
  cancelByStaffBatch,
  insertStaffBooking,
  referenceUsed,
  requestById,
  type BookingRow,
  type NewBooking,
  type RequestRow,
} from '../db/index.js'
import { isBookable } from './book.js'
import { daysOf } from './calendar.js'
import { monthChoices, monthOf } from './closures.js'
import { gridOn, mainCal, slotSecondsOf, type Cal } from './hours.js'
import { KEY_TRIES, newReference, newViewKey } from './keys.js'

/** The staff window (openapi.yaml /staff/bookings/; Q24): no hours-before limit, and up to
 *  `booking.staff_months_ahead` months. */
export function staffWindow(config: SiteConfig, now: number) {
  const w = windowAt(config, now)
  const lastDate = monthsAhead(w.today, config.booking.staff_months_ahead)
  return { ...w, earliest: now, lastDate, to: seconds(instantOf(addDays(lastDate, 1))) }
}

/** The office days of the staff window from `from` to `to` with their free grid times; a day
 *  without one is `none_free` or `closed` and has none. */
async function freeBetween(
  db: D1Database,
  config: SiteConfig,
  now: number,
  from: TehranDate,
  to: TehranDate,
  cal: Cal,
): Promise<DayVM[]> {
  const w = staffWindow(config, now)
  const start = from > w.today ? from : w.today
  const end = to < w.lastDate ? to : w.lastDate
  if (start > end) return []
  const days = await daysOf(
    db,
    config,
    {
      ...w,
      today: start,
      lastDate: end,
      from: seconds(instantOf(start)),
      to: seconds(instantOf(addDays(end, 1))),
    },
    cal,
  )
  return days.map((d) => ({ ...d, slots: d.slots.filter((s) => s.state === 'free') }))
}

const hasTime = (d: DayVM): boolean => d.slots.length > 0

/** The free times of one day (the choices after a time was taken); of doctor 1 unless another
 *  calendar is given (cr-8, R68). */
export async function staffChoices(
  db: D1Database,
  config: SiteConfig,
  now: number,
  date: TehranDate,
  cal: Cal = mainCal(config),
): Promise<DayVM[]> {
  return (await freeBetween(db, config, now, date, date, cal)).filter(hasTime)
}

/** (cr-11-T115, Q24) The month buttons of the form: the months the staff may reach, the one that
 *  holds `shown` marked. Months are those of the page's calendar. */
export function staffMonths(
  config: SiteConfig,
  now: number,
  lang: CoreLang,
  shown: TehranDate,
): MonthVM[] {
  const w = staffWindow(config, now)
  return monthChoices(lang, w.today, shown).filter((m) => m.first <= w.lastDate)
}

/** (Q24) Whether the form may show the month that holds `date`: not a past one, none beyond. */
export function staffMonthOpen(
  config: SiteConfig,
  now: number,
  lang: CoreLang,
  date: TehranDate,
): boolean {
  const w = staffWindow(config, now)
  const month = monthOf(lang, date)
  return month.last >= w.today && month.first <= w.lastDate
}

/** (Q24, BA-150) The office days of one month, the full and closed ones included: the month of
 *  `asked`. Without it, this month, or the next one when this one has no free time left. `shown` is
 *  a day of the month given. */
export async function staffMonth(
  db: D1Database,
  config: SiteConfig,
  now: number,
  lang: CoreLang,
  asked: TehranDate | null,
  cal: Cal,
): Promise<{ shown: TehranDate; choices: DayVM[] }> {
  const { today } = staffWindow(config, now)
  const shown = asked ?? today
  const month = monthOf(lang, shown)
  const choices = await freeBetween(db, config, now, month.first, month.last, cal)
  if (asked !== null || choices.some(hasTime)) return { shown, choices }
  const next = monthOf(lang, addDays(month.last, 1))
  const later = await freeBetween(db, config, now, next.first, next.last, cal)
  return later.some(hasTime) ? { shown: next.first, choices: later } : { shown, choices }
}

/** (1.17.0, change request follow-up-book-link) The first free grid time of `cal` on or after
 *  `date` and `now`, within `days` days of `date` and the staff window, or null. */
export async function firstFreeFrom(
  db: D1Database,
  config: SiteConfig,
  now: number,
  date: TehranDate,
  cal: Cal,
  days: number,
): Promise<SlotVM | null> {
  const w = staffWindow(config, now)
  const start = date > w.today ? date : w.today
  const end = addDays(start, days) < w.lastDate ? addDays(start, days) : w.lastDate
  if (start > end) return null
  const found = await daysOf(
    db,
    config,
    {
      ...w,
      today: start,
      lastDate: end,
      from: seconds(instantOf(start)),
      to: seconds(instantOf(addDays(end, 1))),
    },
    cal,
  )
  for (const d of found) {
    const free = d.slots.find((s) => s.state === 'free')
    if (free !== undefined) return free
  }
  return null
}

export type FixedSlot =
  { kind: 'none' } | { kind: 'free'; slot: SlotVM } | { kind: 'taken'; date: TehranDate }

/** GET /staff/bookings/new/{date}/{time}/: `none` (404) for a time that is not a grid time of the
 *  day, past or beyond the days-ahead limit; `taken` when it is booked or closed. */
export async function fixedSlot(
  db: D1Database,
  config: SiteConfig,
  now: number,
  date: TehranDate,
  time: string,
  cal: Cal = mainCal(config),
): Promise<FixedSlot> {
  const asked = fromSlotValue(`${date}T${time}`)
  if (asked === null) return { kind: 'none' }
  const start = seconds(asked)
  const w = staffWindow(config, now)
  if (start < now || date > w.lastDate || !(await gridOn(db, cal, date)).includes(start)) {
    return { kind: 'none' }
  }
  if (!(await isBookable(db, config, now, start, now, cal, w.lastDate))) {
    return { kind: 'taken', date }
  }
  const startsAt = instantAt(start)
  return { kind: 'free', slot: { value: toSlotValue(startsAt), startsAt, state: 'free' } }
}

/** The request's split name, when the one name a page from before cr-11 sent is still it. */
const splitOf = (r: RequestRow | null, sent: string): NameVM | null =>
  r === null || r.first_name === '' || `${r.first_name} ${r.last_name}`.trim() !== sent
    ? null
    : {
        first: r.first_name,
        last: r.last_name,
        firstEn: r.first_name_en,
        lastEn: r.last_name_en,
      }

export type StaffBookResult =
  { kind: 'booked'; id: number; date: TehranDate } | { kind: 'taken' } | { kind: 'no_request' }

/** (cr-8-T17) The staff form's cr-8 fields: the calendar, the record booked for, the triage. */
export interface StaffBookExtra {
  cal: Cal
  patientId: number | null
  surgeryHint: SurgeryHint | null
  heardFrom: HeardFrom | null
  referralName: string
  bookedBy: number
  /** (cr-8-sit3-pen-01) The audit line, written in the booking's batch. */
  after?: readonly D1PreparedStatement[]
}

/** POST /staff/bookings/ (R34): no 2-hour rule, per-number limit, ceiling, minimum age or
 *  agreement; from a request, the request is closed and points to the booking in the same batch. */
export async function staffBook(
  db: D1Database,
  config: SiteConfig,
  now: number,
  data: StaffBookingData,
  extra: StaffBookExtra | null = null,
): Promise<StaffBookResult> {
  const cal = extra?.cal ?? mainCal(config)
  const asked = fromSlotValue(data.slot)
  const start = asked === null ? null : seconds(asked)
  const request = data.requestId === null ? null : await requestById(db, data.requestId)
  if (data.requestId !== null && request === null) return { kind: 'no_request' }
  const { lastDate } = staffWindow(config, now)
  if (start === null || !(await isBookable(db, config, now, start, now, cal, lastDate))) {
    return { kind: 'taken' }
  }

  for (let i = 0; i < KEY_TRIES; i++) {
    const row: NewBooking = {
      reference: newReference(),
      view_key: newViewKey(),
      form_token: null,
      starts_at: start,
      ends_at: start + slotSecondsOf(cal.hours),
      name: data.name,
      // (cr-11) From a request, a page from before cr-11 that left the name as it was still
      // carries its split; the form has no email field, so the request's goes with the visit.
      person: data.person ?? splitOf(request, data.name),
      phone: data.phone.e164,
      email: request?.email ?? null,
      is_child: data.child ? 1 : 0,
      age: data.child ? data.age : null,
      reason: data.reason,
      note: data.note,
      heard_from: extra?.heardFrom ?? null,
      // The language the patient wrote the request in; Persian for a call to the office.
      lang: request?.lang ?? 'fa',
      source: 'staff',
      created_at: now,
      doctor_id: cal.doctorId,
      patient_id: extra?.patientId ?? null,
      surgery_hint: extra?.surgeryHint ?? null,
      referral_name: extra?.heardFrom === 'doctor' ? extra.referralName : null,
      booked_by: extra?.bookedBy ?? null,
    }
    const result = await insertStaffBooking(db, row, data.requestId, extra?.after ?? [])
    if (result.kind === 'inserted') {
      return { kind: 'booked', id: result.id, date: tehranDate(instantAt(start)) }
    }
    if (result.kind === 'unique') {
      // Criterion 6: the unique index is the last guard.
      if (result.column === 'starts_at') return { kind: 'taken' }
      if (result.column === 'reference' || result.column === 'view_key') continue
      throw new Error(`booking: unique constraint on ${result.column}`)
    }
    // Refused by its own guard: the reference, the request gone meanwhile, or the time.
    if (await referenceUsed(db, row.reference)) continue
    if (data.requestId !== null && (await requestById(db, data.requestId)) === null) {
      return { kind: 'no_request' }
    }
    return { kind: 'taken' }
  }
  throw new Error('booking: no unused reference')
}

export type StaffCancelResult =
  | { kind: 'cancelled'; booking: BookingRow }
  | { kind: 'already'; booking: BookingRow }
  | { kind: 'none' }

/** R32: `free=open` makes the time bookable again; `closed` writes a closure over the booking's
 *  span in the same batch. Cancelling a cancelled booking changes nothing. */
export async function cancelByStaff(
  db: D1Database,
  now: number,
  id: number,
  keepClosed: boolean,
  accountId: number,
  after: readonly D1PreparedStatement[] = [],
): Promise<StaffCancelResult> {
  const booking = await bookingById(db, id)
  if (booking === null) return { kind: 'none' }
  const closure = keepClosed
    ? {
        starts_at: booking.starts_at,
        ends_at: booking.ends_at,
        note: '',
        created_by: accountId,
        created_at: now,
      }
    : null
  if (!(await cancelByStaffBatch(db, booking, now, closure, after))) {
    return (await bookingById(db, id)) === null ? { kind: 'none' } : { kind: 'already', booking }
  }
  return { kind: 'cancelled', booking }
}
