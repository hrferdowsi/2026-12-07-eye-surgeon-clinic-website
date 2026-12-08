// A web booking (R20, R25b, R26, R26a, R13; D4, D5, D7): steps 5 to 9 of openapi.yaml rule 16 and
// the insert, in one immediate transaction. A refusal is a value; only faults throw.
import {
  fromSlotValue,
  tehranDate,
  type BookingData,
  type Lang,
  type SiteConfig,
  type SlotVM,
} from '@clinic/shared'
import { nowSeconds, type Clock } from '../clock.js'
import {
  bookedOverlapping,
  bookingByToken,
  closuresOverlapping,
  immediate,
  insertBooking,
  upcomingForPhone,
  type Db,
  type NewBooking,
} from '../db/index.js'
import { ceilingReached, daysOf, nearestFree } from './calendar.js'
import { gridOf, instantAt, overlaps, seconds, slotSeconds, windowAt } from './grid.js'
import { newReference, newViewKey } from './keys.js'

export type BookResult =
  /** `repeat`: the same token and time came again; this is the booking it made (R25b). */
  | { kind: 'booked'; id: number; viewKey: string; repeat: boolean }
  | { kind: 'token_reused'; earlierViewKey: string }
  | { kind: 'under_age' }
  | { kind: 'paused' }
  | { kind: 'phone_limit' }
  | { kind: 'taken'; nearest: SlotVM[] }

/** True when the time starting at `start` is a free grid time inside the days-ahead limit and not
 *  before `earliest`: the web's earliest is now plus the hours-before limit, the staff's is now. */
export function isBookable(
  db: Db,
  config: SiteConfig,
  now: number,
  start: number,
  earliest = windowAt(config, now).earliest,
): boolean {
  const w = windowAt(config, now)
  const date = tehranDate(instantAt(start))
  if (start < earliest || date > w.lastDate) return false
  if (!gridOf(config, date).includes(start)) return false
  const end = start + slotSeconds(config)
  return (
    !overlaps(start, end, bookedOverlapping(db, start, end)) &&
    !overlaps(start, end, closuresOverlapping(db, start, end))
  )
}

function isStartTaken(err: unknown): boolean {
  return err instanceof Error && err.message.includes('UNIQUE constraint failed: booking.starts_at')
}

/** The one way a time is taken, by a patient or by staff (R34; criterion 6). Call inside an
 *  immediate transaction, after `isBookable`. Null when the unique index refused the time. */
export function takeTime(
  db: Db,
  config: SiteConfig,
  start: number,
  row: Omit<NewBooking, 'reference' | 'starts_at' | 'ends_at'>,
): number | null {
  try {
    return insertBooking(db, {
      ...row,
      reference: newReference(db),
      starts_at: start,
      ends_at: start + slotSeconds(config),
    })
  } catch (err) {
    // The unique index is the second guard of criterion 6; isBookable is the first.
    if (isStartTaken(err)) return null
    throw err
  }
}

export function book(
  db: Db,
  config: SiteConfig,
  clock: Clock,
  data: BookingData,
  lang: Lang,
): BookResult {
  const now = nowSeconds(clock)
  const asked = fromSlotValue(data.slot)
  const start = asked === null ? null : seconds(asked)
  const taken = (): BookResult => ({
    kind: 'taken',
    nearest: nearestFree(daysOf(db, config, windowAt(config, now)), start ?? now),
  })

  return immediate(db, (): BookResult => {
    // (5) Repeat by token: the same send again, or the same form used for another time (D5).
    if (data.token !== null) {
      const earlier = bookingByToken(db, data.token)
      if (earlier) {
        return earlier.starts_at === start
          ? { kind: 'booked', id: earlier.id, viewKey: earlier.view_key, repeat: true }
          : { kind: 'token_reused', earlierViewKey: earlier.view_key }
      }
    }
    // (6) R13.
    const minimum = config.booking.minimum_age
    if (minimum !== null && data.child && data.age !== null && data.age < minimum) {
      return { kind: 'under_age' }
    }
    // (7) R26a.
    if (ceilingReached(db, config, now)) return { kind: 'paused' }
    // (8) R26.
    if (upcomingForPhone(db, data.phone.e164, now) >= config.booking.per_number) {
      return { kind: 'phone_limit' }
    }
    // (9) The time is free now.
    if (start === null || !isBookable(db, config, now, start)) return taken()

    const viewKey = newViewKey()
    const id = takeTime(db, config, start, {
      view_key: viewKey,
      form_token: data.token,
      name: data.name,
      phone: data.phone.e164,
      is_child: data.child ? 1 : 0,
      age: data.child ? data.age : null,
      reason: data.reason,
      note: data.note,
      heard_from: data.heardFrom,
      lang,
      source: 'web',
      created_at: now,
    })
    if (id === null) return taken()
    return { kind: 'booked', id, viewKey, repeat: false }
  })
}
