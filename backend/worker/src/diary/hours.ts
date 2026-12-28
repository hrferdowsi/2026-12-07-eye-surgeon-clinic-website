// A calendar's weekly hours (cr-8-T17; architecture 3.9 "Calendars and visits", D39; R68). Doctor
// 1 keeps the configured office hours of R20a; any other doctor has the `doctor_hours` rows an
// assistant or admin set, and none until then. Free times are computed per doctor by the same
// grid rule as the cr-7 diary (`gridOf`): for doctor 1 `gridFor` gives exactly its times.
import { seconds } from '@clinic/backend/pure'
import {
  fromSlotValue,
  weekdayOf,
  type SiteConfig,
  type TehranDate,
  type Weekday,
} from '@clinic/shared/core'
import type { D1Database } from '../bindings.js'
import { openingsOf, type Openings } from '../db/openings.js'

export interface Span {
  day: Weekday
  opens: string
  closes: string
}

export interface Hours {
  spans: Span[]
  slotMinutes: number
}

/** (cr-11, Q21) One day's start times, its opening read: for a check of a single day. */
export async function gridOn(db: D1Database, cal: Cal, date: TehranDate): Promise<number[]> {
  return gridFor(cal.hours, date, await openingsOf(db, cal.doctorId, date, date))
}

/** One calendar: a doctor row and its hours. */
export interface Cal {
  doctorId: number
  hours: Hours
}

/** D39: doctor 1's hours are the configured office hours (R20a). */
export function mainHours(config: SiteConfig): Hours {
  return {
    spans: config.hours.days.map((day) => ({
      day,
      opens: config.hours.opens,
      closes: config.hours.closes,
    })),
    slotMinutes: config.booking.slot_minutes,
  }
}

export const mainCal = (config: SiteConfig): Cal => ({ doctorId: 1, hours: mainHours(config) })

export const slotSecondsOf = (hours: Hours): number => hours.slotMinutes * 60

/** Start times of `date`, in order; none when the doctor does not work that day. (cr-11, Q21) The
 *  hours of a day are its opening when it has one, else the weekly hours, never both. */
export function gridFor(hours: Hours, date: TehranDate, openings?: Openings): number[] {
  const day = weekdayOf(date)
  const length = slotSecondsOf(hours)
  const starts: number[] = []
  const opened = openings?.get(date)
  for (const span of opened ? [opened] : hours.spans.filter((s) => s.day === day)) {
    const opens = fromSlotValue(`${date}T${span.opens}`)
    const closes = fromSlotValue(`${date}T${span.closes}`)
    if (opens === null || closes === null) continue
    for (let t = seconds(opens); t + length <= seconds(closes); t += length) starts.push(t)
  }
  return starts.sort((a, b) => a - b)
}
