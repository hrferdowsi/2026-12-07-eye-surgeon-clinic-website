// The grid of bookable times (business-plan section 4 C): configured days, hours and length, the
// 2-hour and 45-day limits, all by Tehran day. Times here are UTC seconds, as the database holds.
import {
  fromSlotValue,
  instantOf,
  tehranDate,
  toInstant,
  weekdayOf,
  type Instant,
  type SiteConfig,
  type TehranDate,
} from '@clinic/shared/core'
import type { Span } from '../db/rows-types.js'

export const seconds = (instant: Instant): number => Date.parse(instant) / 1000
export const instantAt = (s: number): Instant => toInstant(new Date(s * 1000))

/** The Tehran day `n` days after `date` (Tehran has no daylight saving, so days are 24 hours). */
export function addDays(date: TehranDate, n: number): TehranDate {
  return tehranDate(instantAt(seconds(instantOf(date)) + n * 86_400 + 43_200))
}

export function slotSeconds(config: SiteConfig): number {
  return config.booking.slot_minutes * 60
}

/** Start times of the grid on `date`; none when it is not an office day. */
export function gridOf(config: SiteConfig, date: TehranDate): number[] {
  if (!config.hours.days.includes(weekdayOf(date))) return []
  const opens = fromSlotValue(`${date}T${config.hours.opens}`)
  const closes = fromSlotValue(`${date}T${config.hours.closes}`)
  if (opens === null || closes === null) return []
  const length = slotSeconds(config)
  const starts: number[] = []
  for (let t = seconds(opens); t + length <= seconds(closes); t += length) starts.push(t)
  return starts
}

export interface Window {
  today: TehranDate
  /** The last day inside the days-ahead limit. */
  lastDate: TehranDate
  /** No time starting before this can be booked (the hours-before limit; the past). */
  earliest: number
  /** [from, to): the UTC seconds from the start of today to the end of the last day. */
  from: number
  to: number
}

export function windowAt(config: SiteConfig, now: number): Window {
  const today = tehranDate(instantAt(now))
  const lastDate = addDays(today, config.booking.days_ahead)
  return {
    today,
    lastDate,
    earliest: now + config.booking.hours_before * 3600,
    from: seconds(instantOf(today)),
    to: seconds(instantOf(addDays(lastDate, 1))),
  }
}

/** Every office day of the window, in order. */
export function windowDates(w: Window): TehranDate[] {
  const dates: TehranDate[] = []
  for (let d = w.today; d <= w.lastDate; d = addDays(d, 1)) dates.push(d)
  return dates
}

export function overlaps(start: number, end: number, spans: readonly Span[]): boolean {
  return spans.some((s) => s.starts_at < end && s.ends_at > start)
}
