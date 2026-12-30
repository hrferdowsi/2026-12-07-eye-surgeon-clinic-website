// Free times for the booking page (BookingPageVM weeks, nextFree, mode; R25d, R26a) and the
// nearest free times for state 04 (ported from backend/src/diary/calendar.ts). Two range queries,
// whatever the number of days. (cr-8-T17, R68) Per calendar: doctor 1 with the configured hours
// unless another is given.
import {
  addDays,
  instantAt,
  overlaps,
  seconds,
  windowAt,
  windowDates,
  type Window,
} from '@clinic/backend/pure'
import {
  toSlotValue,
  weekdayOf,
  type BookingPageVM,
  type DayVM,
  type SiteConfig,
  type SlotVM,
  type TehranDate,
  type WeekVM,
} from '@clinic/shared/core'
import type { D1Database } from '../bindings.js'
import {
  bookedOverlapping,
  closuresOverlapping,
  openingsOf,
  webBookingsCreated,
} from '../db/index.js'
import { gridFor, mainCal, slotSecondsOf, type Cal } from './hours.js'

export type Calendar = Pick<BookingPageVM, 'mode' | 'requestFirstCause' | 'nextFree' | 'weeks'>

function slotVM(start: number, free: boolean): SlotVM {
  const startsAt = instantAt(start)
  return { value: toSlotValue(startsAt), startsAt, state: free ? 'free' : 'taken' }
}

/** The days of the window as DayVM, office days with a time still ahead only. */
export async function daysOf(
  db: D1Database,
  config: SiteConfig,
  w: Window,
  cal: Cal = mainCal(config),
): Promise<DayVM[]> {
  const [booked, closed, openings] = await Promise.all([
    bookedOverlapping(db, w.from, w.to, cal.doctorId),
    closuresOverlapping(db, w.from, w.to, cal.doctorId),
    openingsOf(db, cal.doctorId, w.today, w.lastDate),
  ])
  const length = slotSecondsOf(cal.hours)
  const days: DayVM[] = []
  for (const date of windowDates(w)) {
    const grid = gridFor(cal.hours, date, openings)
    const ahead = grid.filter((t) => t >= w.earliest)
    if (ahead.length === 0) continue
    if (grid.every((t) => overlaps(t, t + length, closed))) {
      // MK-93: the office's closure says more than the doctor's, so it is named when both stand.
      const office = closed.some(
        (c) => c.doctor_id === null && grid.some((t) => overlaps(t, t + length, [c])),
      )
      days.push({ date, state: 'closed', closedBy: office ? 'office' : 'doctor', slots: [] })
      continue
    }
    const slots = ahead.map((t) =>
      slotVM(t, !overlaps(t, t + length, booked) && !overlaps(t, t + length, closed)),
    )
    days.push({ date, state: slots.some((s) => s.state === 'free') ? 'open' : 'none_free', slots })
  }
  return days
}

/** Saturday of the week holding `date`. */
function weekStart(date: TehranDate): TehranDate {
  const order = ['sat', 'sun', 'mon', 'tue', 'wed', 'thu', 'fri']
  return addDays(date, -order.indexOf(weekdayOf(date)))
}

export function weeksOf(days: DayVM[]): WeekVM[] {
  const weeks: WeekVM[] = []
  let current: TehranDate | null = null
  for (const day of days) {
    const start = weekStart(day.date)
    if (start !== current || weeks.length === 0) {
      weeks.push({ days: [] })
      current = start
    }
    weeks[weeks.length - 1]?.days.push(day)
  }
  return weeks
}

export const freeSlots = (days: DayVM[]): SlotVM[] =>
  days.flatMap((d) => d.slots.filter((s) => s.state === 'free'))

/** The Tehran day holding `now`, as [from, to) in UTC seconds. */
export function dayOf(config: SiteConfig, now: number): { from: number; to: number } {
  const { from } = windowAt(config, now)
  // A Tehran day is always 24 hours (no daylight saving).
  return { from, to: from + 86_400 }
}

/** R26a: web bookings made today (Tehran) have reached the configured ceiling. */
export async function ceilingReached(
  db: D1Database,
  config: SiteConfig,
  now: number,
): Promise<boolean> {
  const { from, to } = dayOf(config, now)
  return (await webBookingsCreated(db, from, to)) >= config.booking.daily_booking_ceiling
}

export async function calendar(
  db: D1Database,
  config: SiteConfig,
  now: number,
  cal: Cal = mainCal(config),
): Promise<Calendar> {
  const [days, paused] = await Promise.all([
    daysOf(db, config, windowAt(config, now), cal),
    ceilingReached(db, config, now),
  ])
  const nextFree = freeSlots(days)[0] ?? null
  const cause = paused ? 'paused' : nextFree === null ? 'none_free' : null
  return {
    mode: cause === null ? 'times' : 'request_first',
    requestFirstCause: cause,
    nextFree,
    weeks: weeksOf(days),
  }
}

/** State 04: up to `count` free times nearest to `start`, by distance, the earlier on a tie. */
export function nearestFree(days: DayVM[], start: number, count = 3): SlotVM[] {
  return freeSlots(days)
    .map((slot) => ({ slot, distance: Math.abs(seconds(slot.startsAt) - start) }))
    .sort((a, b) => a.distance - b.distance || seconds(a.slot.startsAt) - seconds(b.slot.startsAt))
    .slice(0, count)
    .map((n) => n.slot)
}
