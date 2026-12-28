// A web booking (R20, R25b, R26, R26a, R13; D4, D5, D7): steps 5 to 9 of openapi.yaml rule 16
// and the insert, in the Node server's order (ported from backend/src/diary/book.ts). D1 has no
// interactive transaction, so the reads choose the answer and the insert checks steps 7 to 9 again
// inside itself (db/bookings.ts); when it refuses, one read names the refusal. A refusal is a
// value; only faults throw.
import { instantAt, overlaps, seconds, windowAt } from '@clinic/backend/pure'
import {
  fromSlotValue,
  tehranDate,
  type BookingCr8Data,
  type BookingData,
  type Lang,
  type SiteConfig,
  type SlotVM,
} from '@clinic/shared/core'
import type { D1Database } from '../bindings.js'
import {
  bookedOverlapping,
  bookingByToken,
  closuresOverlapping,
  insertBookingGuarded,
  referenceUsed,
  switchesOff,
  upcomingForPhone,
  type NewBooking,
  type TokenBooking,
  type WebGuards,
} from '../db/index.js'
import { ceilingReached, dayOf, daysOf, nearestFree } from './calendar.js'
import { gridOn, mainCal, slotSecondsOf, type Cal } from './hours.js'
import { KEY_TRIES, newReference, newViewKey } from './keys.js'

export type BookResult =
  /** `repeat`: the same token and time came again; this is the booking it made (R25b). */
  | { kind: 'booked'; id: number; viewKey: string; repeat: boolean }
  | { kind: 'token_reused'; earlierViewKey: string }
  | { kind: 'under_age' }
  | { kind: 'paused' }
  | { kind: 'phone_limit' }
  | { kind: 'taken'; nearest: SlotVM[] }
  /** (cr-11, Q20) The public form was turned off before the insert. */
  | { kind: 'switched_off' }

/** True when the time starting at `start` is a free grid time of the calendar (doctor 1 unless
 *  given, cr-8 R68) not after `lastDate` (the days-ahead limit unless given) and not before
 *  `earliest`: the web's earliest is
 *  now plus the hours-before limit, the staff's is now. */
export async function isBookable(
  db: D1Database,
  config: SiteConfig,
  now: number,
  start: number,
  earliest = windowAt(config, now).earliest,
  cal: Cal = mainCal(config),
  /** (cr-11, Q24) The staff may go further than the web. */
  lastDate = windowAt(config, now).lastDate,
): Promise<boolean> {
  const date = tehranDate(instantAt(start))
  if (start < earliest || date > lastDate) return false
  if (!(await gridOn(db, cal, date)).includes(start)) return false
  const end = start + slotSecondsOf(cal.hours)
  const [booked, closed] = await Promise.all([
    bookedOverlapping(db, start, end, cal.doctorId),
    closuresOverlapping(db, start, end, cal.doctorId),
  ])
  return !overlaps(start, end, booked) && !overlaps(start, end, closed)
}

/** Step 5: the same token again is the same booking, or the form used for another time (D5). */
function repeatOf(earlier: TokenBooking, start: number | null): BookResult {
  return earlier.starts_at === start
    ? { kind: 'booked', id: earlier.id, viewKey: earlier.view_key, repeat: true }
    : { kind: 'token_reused', earlierViewKey: earlier.view_key }
}

/** (cr-8-T17) The public form's cr-8 fields and the calendar the page books into. */
export interface BookExtra {
  cal: Cal
  cr8: Omit<BookingCr8Data, 'calendar'>
}

export async function book(
  db: D1Database,
  config: SiteConfig,
  now: number,
  data: BookingData,
  lang: Lang,
  extra: BookExtra = {
    cal: mainCal(config),
    cr8: { patientNumberHint: null, surgeryHint: null, referralName: '' },
  },
): Promise<BookResult> {
  const { cal, cr8 } = extra
  const asked = fromSlotValue(data.slot)
  const start = asked === null ? null : seconds(asked)
  const taken = async (): Promise<BookResult> => ({
    kind: 'taken',
    nearest: nearestFree(await daysOf(db, config, windowAt(config, now), cal), start ?? now),
  })
  const phoneLimited = async () =>
    (await upcomingForPhone(db, data.phone.e164, now)) >= config.booking.per_number

  // (5) Repeat by token.
  if (data.token !== null) {
    const earlier = await bookingByToken(db, data.token)
    if (earlier) return repeatOf(earlier, start)
  }
  // (6) R13.
  const minimum = config.booking.minimum_age
  if (minimum !== null && data.child && data.age !== null && data.age < minimum) {
    return { kind: 'under_age' }
  }
  // (7) R26a.
  if (await ceilingReached(db, config, now)) return { kind: 'paused' }
  // (8) R26.
  if (await phoneLimited()) return { kind: 'phone_limit' }
  // (9) The time is free now.
  if (start === null || !(await isBookable(db, config, now, start, undefined, cal))) return taken()

  const guards: WebGuards = {
    now,
    perNumber: config.booking.per_number,
    ceiling: { ...dayOf(config, now), max: config.booking.daily_booking_ceiling },
  }
  for (let i = 0; i < KEY_TRIES; i++) {
    const row: NewBooking = {
      reference: newReference(),
      view_key: newViewKey(),
      form_token: data.token,
      starts_at: start,
      ends_at: start + slotSecondsOf(cal.hours),
      name: data.name,
      person: data.person,
      phone: data.phone.e164,
      email: data.email,
      is_child: data.child ? 1 : 0,
      age: data.child ? data.age : null,
      reason: data.reason,
      note: data.note,
      heard_from: data.heardFrom,
      lang,
      source: 'web',
      created_at: now,
      doctor_id: cal.doctorId,
      // R71: a hint only; R92: the referrer's name only with "another doctor sent me".
      patient_number_hint: cr8.patientNumberHint,
      surgery_hint: cr8.surgeryHint,
      referral_name: data.heardFrom === 'doctor' ? cr8.referralName : null,
      booked_by: null,
    }
    const result = await insertBookingGuarded(db, row, guards)
    if (result.kind === 'inserted') {
      return { kind: 'booked', id: result.id, viewKey: row.view_key, repeat: false }
    }
    if (result.kind === 'unique') {
      // The same form sent twice at once: the other send made the booking (R25b).
      if (result.column === 'form_token' && data.token !== null) {
        const earlier = await bookingByToken(db, data.token)
        if (earlier) return repeatOf(earlier, start)
      }
      // Criterion 6: the unique index is the last guard.
      if (result.column === 'starts_at') return taken()
      if (result.column === 'reference' || result.column === 'view_key') continue
      throw new Error(`booking: unique constraint on ${result.column}`)
    }
    // Refused by its own guard: in rule order, the first that holds now is the answer.
    if ((await switchesOff(db))['booking.public'].includes(lang)) return { kind: 'switched_off' }
    if (await referenceUsed(db, row.reference)) continue
    if (await ceilingReached(db, config, now)) return { kind: 'paused' }
    if (await phoneLimited()) return { kind: 'phone_limit' }
    return taken()
  }
  throw new Error('booking: no unused reference')
}
