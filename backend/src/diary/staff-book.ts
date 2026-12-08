// What the office does to the diary (R32, R34): a booking taken by phone, through the same
// `isBookable` and `takeTime` as a web booking, and a cancel that frees the time or keeps it closed.
// Refusals are values; each change is one immediate transaction.
import {
  fromSlotValue,
  instantOf,
  tehranDate,
  toSlotValue,
  type DayVM,
  type SiteConfig,
  type SlotVM,
  type StaffBookingData,
  type TehranDate,
} from '@clinic/shared'
import { nowSeconds, type Clock } from '../clock.js'
import {
  bookingById,
  cancelBooking,
  closeRequestWithBooking,
  immediate,
  insertClosure,
  requestById,
  type BookingRow,
  type Db,
} from '../db/index.js'
import { isBookable, takeTime } from './book.js'
import { daysOf } from './calendar.js'
import { addDays, gridOf, instantAt, seconds, windowAt } from './grid.js'
import { newViewKey } from './keys.js'

/** The staff window: the web's, without the hours-before limit (openapi.yaml /staff/bookings/). */
function staffWindow(config: SiteConfig, now: number) {
  return { ...windowAt(config, now), earliest: now }
}

/** Free grid times for the staff, by day: every day of the window, or only `date`. */
export function staffChoices(
  db: Db,
  config: SiteConfig,
  clock: Clock,
  date: TehranDate | null = null,
): DayVM[] {
  const w = staffWindow(config, nowSeconds(clock))
  const days =
    date === null
      ? daysOf(db, config, w)
      : daysOf(db, config, {
          ...w,
          today: date,
          lastDate: date,
          from: seconds(instantOf(date)),
          to: seconds(instantOf(addDays(date, 1))),
        })
  return days
    .map((d) => ({ ...d, slots: d.slots.filter((s) => s.state === 'free') }))
    .filter((d) => d.slots.length > 0)
}

export type FixedSlot =
  { kind: 'none' } | { kind: 'free'; slot: SlotVM } | { kind: 'taken'; date: TehranDate }

/** GET /staff/bookings/new/{date}/{time}/: `none` (404) for a time that is not a grid time of the
 *  day, past or beyond the days-ahead limit; `taken` when it is booked or closed. */
export function fixedSlot(
  db: Db,
  config: SiteConfig,
  clock: Clock,
  date: TehranDate,
  time: string,
): FixedSlot {
  const now = nowSeconds(clock)
  const asked = fromSlotValue(`${date}T${time}`)
  if (asked === null) return { kind: 'none' }
  const start = seconds(asked)
  const w = staffWindow(config, now)
  if (start < now || date > w.lastDate || !gridOf(config, date).includes(start)) {
    return { kind: 'none' }
  }
  if (!isBookable(db, config, now, start, now)) return { kind: 'taken', date }
  const startsAt = instantAt(start)
  return { kind: 'free', slot: { value: toSlotValue(startsAt), startsAt, state: 'free' } }
}

export type StaffBookResult =
  { kind: 'booked'; id: number; date: TehranDate } | { kind: 'taken' } | { kind: 'no_request' }

/** POST /staff/bookings/ (R34): no 2-hour rule, per-number limit, ceiling, minimum age or
 *  agreement; from a request, the request is closed and points to the booking in the same
 *  transaction. */
export function staffBook(
  db: Db,
  config: SiteConfig,
  clock: Clock,
  data: StaffBookingData,
): StaffBookResult {
  const now = nowSeconds(clock)
  const asked = fromSlotValue(data.slot)
  const start = asked === null ? null : seconds(asked)
  return immediate(db, (): StaffBookResult => {
    const request = data.requestId === null ? null : requestById(db, data.requestId)
    if (request === undefined) return { kind: 'no_request' }
    if (start === null || !isBookable(db, config, now, start, now)) return { kind: 'taken' }
    const id = takeTime(db, config, start, {
      view_key: newViewKey(),
      form_token: null,
      name: data.name,
      phone: data.phone.e164,
      is_child: data.child ? 1 : 0,
      age: data.child ? data.age : null,
      reason: data.reason,
      note: data.note,
      heard_from: null,
      // The language the patient wrote the request in; Persian for a call to the office.
      lang: request?.lang ?? 'fa',
      source: 'staff',
      created_at: now,
    })
    if (id === null) return { kind: 'taken' }
    if (request !== null) closeRequestWithBooking(db, request.id, id, now)
    return { kind: 'booked', id, date: tehranDate(instantAt(start)) }
  })
}

export type StaffCancelResult =
  | { kind: 'cancelled'; booking: BookingRow }
  | { kind: 'already'; booking: BookingRow }
  | { kind: 'none' }

/** R32: `free=open` makes the time bookable again; `closed` writes a closure over the booking's
 *  span in the same transaction. Cancelling a cancelled booking changes nothing. */
export function cancelByStaff(
  db: Db,
  clock: Clock,
  id: number,
  keepClosed: boolean,
  accountId: number,
): StaffCancelResult {
  const now = nowSeconds(clock)
  return immediate(db, (): StaffCancelResult => {
    const booking = bookingById(db, id)
    if (booking === undefined) return { kind: 'none' }
    if (!cancelBooking(db, id, 'staff', now)) return { kind: 'already', booking }
    if (keepClosed) {
      insertClosure(db, {
        starts_at: booking.starts_at,
        ends_at: booking.ends_at,
        note: '',
        created_by: accountId,
        created_at: now,
      })
    }
    return { kind: 'cancelled', booking }
  })
}
