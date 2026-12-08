// One Tehran day as the office sees it (R31; StaffDayVM): every grid time as a booking, a free
// row or a closed row, bookings off the grid in their place, cancelled bookings after the row of
// their time. Two range queries and one existence check, whatever the day holds.
import {
  instantOf,
  toSlotValue,
  type DayRowVM,
  type SiteConfig,
  type StaffDayVM,
  type TehranDate,
} from '@clinic/shared'
import { nowSeconds, type Clock } from '../clock.js'
import { anyBookingFrom, bookingsStarting, closureRowsOverlapping, type Db } from '../db/index.js'
import { bookingRowVM } from './rows.js'
import { addDays, gridOf, instantAt, overlaps, seconds, slotSeconds, windowAt } from './grid.js'

export type StaffDay = Omit<StaffDayVM, 'chrome'>

interface Placed {
  at: number
  /** Within one time: the time's own row first, then its cancelled bookings. */
  order: 0 | 1
  id: number
  row: DayRowVM
}

export function staffDay(db: Db, config: SiteConfig, clock: Clock, date: TehranDate): StaffDay {
  const now = nowSeconds(clock)
  const w = windowAt(config, now)
  const from = seconds(instantOf(date))
  const to = seconds(instantOf(addDays(date, 1)))
  const length = slotSeconds(config)
  const grid = gridOf(config, date)
  const bookings = bookingsStarting(db, from, to)
  const booked = bookings.filter((b) => b.status === 'booked')
  const closures = closureRowsOverlapping(db, from, to)

  const placed: Placed[] = bookings.map((b) => ({
    at: b.starts_at,
    order: b.status === 'booked' ? 0 : 1,
    id: b.id,
    row: { kind: 'booking', booking: bookingRowVM(b) },
  }))
  let free = 0
  for (const t of grid) {
    // A time holding a booking is shown by that booking's row, closed or not (R33).
    if (overlaps(t, t + length, booked)) continue
    const closure = closures.find((c) => c.starts_at < t + length && c.ends_at > t)
    const startsAt = instantAt(t)
    if (closure !== undefined) {
      placed.push({
        at: t,
        order: 0,
        id: 0,
        row: {
          kind: 'closed',
          closureId: closure.id,
          startsAt,
          endsAt: instantAt(t + length),
          note: closure.note,
        },
      })
      continue
    }
    free += 1
    placed.push({
      at: t,
      order: 0,
      id: 0,
      row: {
        kind: 'free',
        slot: toSlotValue(startsAt),
        startsAt,
        // Staff may book up to the start of a time and within the days-ahead limit (R34).
        bookable: t >= now && date <= w.lastDate,
      },
    })
  }
  placed.sort((a, b) => a.at - b.at || a.order - b.order || a.id - b.id)

  const next = addDays(date, 1)
  return {
    date,
    today: w.today,
    previous: addDays(date, -1),
    next: date < w.lastDate || anyBookingFrom(db, to) ? next : null,
    officeDay: grid.length > 0 || bookings.length > 0,
    rows: placed.map((p) => p.row),
    counts: {
      booked: booked.length,
      free,
      unconfirmed: booked.filter((b) => b.confirmed_at === null).length,
    },
  }
}
