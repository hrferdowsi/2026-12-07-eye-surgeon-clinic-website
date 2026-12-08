// Closed days and times (R33): closing never cancels; the bookings inside a closure are listed with
// it until each is cancelled by hand; reopening frees the times. Two queries for the whole list.
import {
  fromSlotValue,
  instantOf,
  tehranDate,
  type ClosureData,
  type ClosureVM,
  type SiteConfig,
  type TehranDate,
} from '@clinic/shared'
import { nowSeconds, type Clock } from '../clock.js'
import {
  bookedRowsOverlapping,
  closuresEndingAfter,
  deleteClosure,
  immediate,
  insertClosure,
  type Db,
} from '../db/index.js'
import { addDays, gridOf, instantAt, seconds, windowAt, windowDates } from './grid.js'
import { bookingRowVM } from './rows.js'

/** Closures from today on, each with the booked bookings inside it. */
export function closureList(db: Db, config: SiteConfig, clock: Clock): ClosureVM[] {
  const { from } = windowAt(config, nowSeconds(clock))
  const closures = closuresEndingAfter(db, from)
  if (closures.length === 0) return []
  const first = Math.min(...closures.map((c) => c.starts_at))
  const last = Math.max(...closures.map((c) => c.ends_at))
  const booked = bookedRowsOverlapping(db, first, last)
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
        .map(bookingRowVM),
    }
  })
}

/** The office days the form offers: today to the last day of the days-ahead limit. */
export function officeDays(config: SiteConfig, clock: Clock): TehranDate[] {
  return windowDates(windowAt(config, nowSeconds(clock))).filter(
    (d) => gridOf(config, d).length > 0,
  )
}

/** POST /staff/closures/: the whole Tehran day, or `from` to `to` of that day. */
export function closeSpan(db: Db, clock: Clock, data: ClosureData, accountId: number): number {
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
  return immediate(db, () =>
    insertClosure(db, {
      ...span,
      note: data.note,
      created_by: accountId,
      created_at: nowSeconds(clock),
    }),
  )
}

/** Reopening deletes the closure; false when there was none. */
export function reopen(db: Db, id: number): boolean {
  return immediate(db, () => deleteClosure(db, id))
}
