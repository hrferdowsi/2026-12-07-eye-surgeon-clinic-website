// One Tehran day as the office sees it (R31; StaffDayVM; ported from backend/src/diary/staff-day.ts):
// every grid time as a booking, a free row or a closed row, bookings off the grid in their place,
// cancelled bookings after the row of their time. (cr-8-T18; R69; openapi
// /{plang}/staff/day/{date}/{doctor}/) Any date, past or future, for one doctor or for all:
// - one doctor: that doctor's grid, its closures and the whole office's, and its bookings;
// - all: doctor 1's grid and closures as in cr-7 (the free rows book doctor 1, as the cr-7
//   booking form does), and the bookings of every doctor, each row naming its doctor.
// Rows carry BookingRowPortalFields. A few range queries and two reads for the rows' doctors and
// records, whatever the number of rows.
import { addDays, instantAt, overlaps, seconds, windowAt } from '@clinic/backend/pure'
import {
  instantOf,
  toSlotValue,
  type CoreLang,
  type DayRowVM,
  type Role,
  type SiteConfig,
  type StaffDayVM,
  type StaffRef,
  type TehranDate,
} from '@clinic/shared/core'
import type { D1Database } from '../bindings.js'
import { bookingsStarting, closureRowsOverlapping } from '../db/index.js'
import { allCalendars, doctorRef, type DoctorCal } from './doctors.js'
import { gridOn, slotSecondsOf } from './hours.js'
import { staffWindow } from './staff-book.js'
import { portalRows } from './visits.js'

export type StaffDay = Omit<StaffDayVM, 'chrome'> & { doctor: StaffRef | null; doctors: StaffRef[] }

interface Placed {
  at: number
  /** Within one time: the time's own row first, then its cancelled bookings. */
  order: 0 | 1
  id: number
  row: DayRowVM
}

/** The day of `date` for the doctor `doctorId`, or for every doctor (`null`). Null when the doctor
 *  does not exist (404). */
export async function staffDay(
  db: D1Database,
  config: SiteConfig,
  now: number,
  date: TehranDate,
  doctorId: number | null = null,
  lang: CoreLang = 'fa',
  role: Role = 'admin',
): Promise<StaffDay | null> {
  const cals = await allCalendars(db, config)
  const shown: DoctorCal | undefined = cals.find((c) => c.doctorId === (doctorId ?? 1))
  if (shown === undefined) return null
  const w = windowAt(config, now)
  const from = seconds(instantOf(date))
  const to = seconds(instantOf(addDays(date, 1)))
  const length = slotSecondsOf(shown.hours)
  const [bookings, closures, grid] = await Promise.all([
    bookingsStarting(db, from, to, doctorId),
    closureRowsOverlapping(db, from, to, shown.doctorId),
    gridOn(db, shown, date),
  ])
  const staffLast = staffWindow(config, now).lastDate
  const rows = await portalRows(db, config, lang, bookings, role)
  // Free and closed rows are the shown calendar's; a time is taken by that calendar's bookings.
  const booked = bookings.filter((b) => b.status === 'booked')
  const bookedHere = booked.filter((b) => b.doctor_id === shown.doctorId)

  const placed: Placed[] = rows.map((row) => ({
    at: seconds(row.startsAt),
    order: row.status === 'booked' ? 0 : 1,
    id: row.id,
    row: { kind: 'booking', booking: row },
  }))
  let free = 0
  for (const t of grid) {
    // A time holding a booking is shown by that booking's row, closed or not (R33).
    if (overlaps(t, t + length, bookedHere)) continue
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
        // Staff may book up to the start of a time and within their months ahead (R34, Q24).
        bookable: t >= now && date <= staffLast,
      },
    })
  }
  placed.sort((a, b) => a.at - b.at || a.order - b.order || a.id - b.id)

  return {
    doctor: doctorId === null ? null : doctorRef(config, shown.doctor, lang),
    doctors: cals.map((c) => doctorRef(config, c.doctor, lang)),
    date,
    today: w.today,
    previous: addDays(date, -1),
    // R69: any date, past or future; the 45-day limit on `next` is gone.
    next: addDays(date, 1),
    officeDay: grid.length > 0 || bookings.length > 0,
    rows: placed.map((p) => p.row),
    counts: {
      booked: booked.length,
      free,
      unconfirmed: booked.filter((b) => b.confirmed_at === null).length,
    },
  }
}
