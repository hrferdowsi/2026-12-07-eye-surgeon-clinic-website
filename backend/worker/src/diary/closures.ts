// Closed days and times (R33; ported from backend/src/diary/closures.ts): closing never cancels;
// the bookings inside a closure are listed with it until each is cancelled by hand; reopening
// frees the times. Two queries for the whole list.
import {
  addDays,
  bookingRowVM,
  gridOf,
  instantAt,
  seconds,
  windowAt,
  windowDates,
} from '@clinic/backend/pure'
import {
  fromSlotValue,
  instantOf,
  tehranDate,
  type ClosureData,
  type ClosureVM,
  type SiteConfig,
  type StaffRef,
  type TehranDate,
} from '@clinic/shared/core'
import type { D1Database, D1PreparedStatement } from '../bindings.js'
import {
  bookedRowsOverlapping,
  closuresEndingAfter,
  deleteClosure,
  insertClosure,
} from '../db/index.js'

/** Closures from today on, each with the booked bookings inside it: (cr-8, R68) of every doctor
 *  for a closure of the whole office, of its doctor for a doctor's closure. `doctorOf` names a
 *  closure's doctor. */
export async function closureList(
  db: D1Database,
  config: SiteConfig,
  now: number,
  doctorOf: (id: number) => StaffRef | null = () => null,
): Promise<ClosureVM[]> {
  const { from } = windowAt(config, now)
  const closures = await closuresEndingAfter(db, from)
  if (closures.length === 0) return []
  const first = Math.min(...closures.map((c) => c.starts_at))
  const last = Math.max(...closures.map((c) => c.ends_at))
  const booked = await bookedRowsOverlapping(db, first, last)
  return closures.map((c) => {
    const dayStart = seconds(instantOf(tehranDate(instantAt(c.starts_at))))
    return {
      id: c.id,
      startsAt: instantAt(c.starts_at),
      endsAt: instantAt(c.ends_at),
      wholeDay: c.starts_at === dayStart && c.ends_at === dayStart + 86_400,
      note: c.note,
      bookings: booked
        .filter((b) => b.starts_at < c.ends_at && b.ends_at > c.starts_at)
        .filter((b) => c.doctor_id === null || b.doctor_id === c.doctor_id)
        .map(bookingRowVM),
      doctor: c.doctor_id === null ? null : doctorOf(c.doctor_id),
    }
  })
}

/** The office days the form offers: today to the last day of the days-ahead limit. */
export function officeDays(config: SiteConfig, now: number): TehranDate[] {
  return windowDates(windowAt(config, now)).filter((d) => gridOf(config, d).length > 0)
}

/** POST /staff/closures/: the whole Tehran day, or `from` to `to` of that day. */
export function closeSpan(
  db: D1Database,
  now: number,
  data: ClosureData,
  accountId: number,
  doctorId: number | null = null,
  after: readonly D1PreparedStatement[] = [],
): Promise<number> {
  const dayStart = seconds(instantOf(data.date))
  const at = (hhmm: string) => {
    const instant = fromSlotValue(`${data.date}T${hhmm}`)
    if (instant === null) throw new Error('closure time checked by closureForm')
    return seconds(instant)
  }
  const span =
    data.hours === null
      ? { starts_at: dayStart, ends_at: seconds(instantOf(addDays(data.date, 1))) }
      : { starts_at: at(data.hours.from), ends_at: at(data.hours.to) }
  return insertClosure(
    db,
    {
      ...span,
      note: data.note,
      created_by: accountId,
      created_at: now,
      doctor_id: doctorId,
    },
    after,
  )
}

/** Reopening deletes the closure; false when there was none. */
export function reopen(
  db: D1Database,
  id: number,
  after: readonly D1PreparedStatement[] = [],
): Promise<boolean> {
  return deleteClosure(db, id, after)
}
