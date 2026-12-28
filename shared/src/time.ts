// Tehran helpers (standards section 6). Tehran is UTC+3:30 with no daylight saving.
// Nothing here reads the clock: every function maps a given value.
import type { Instant, SlotValue, TehranDate, Weekday } from './types.js'

const OFFSET_MS = 210 * 60_000
const SLOT = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/
const DATE = /^(\d{4})-(\d{2})-(\d{2})$/
const WEEKDAYS: readonly Weekday[] = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat']

/** A Date as the contract's instant: UTC, seconds, no milliseconds. */
export function toInstant(date: Date): Instant {
  return date.toISOString().replace(/\.\d{3}Z$/, 'Z')
}

function tehranParts(instant: Instant): string {
  return new Date(new Date(instant).getTime() + OFFSET_MS).toISOString()
}

/** The `slot` value of the time starting at `instant`, e.g. "2026-12-14T16:00". */
export function toSlotValue(instant: Instant): SlotValue {
  return tehranParts(instant).slice(0, 16)
}

/** The Tehran calendar day holding `instant`. */
export function tehranDate(instant: Instant): TehranDate {
  return tehranParts(instant).slice(0, 10)
}

function realUtc(y: number, m: number, d: number, h: number, min: number): number | null {
  const ms = Date.UTC(y, m - 1, d, h, min)
  const back = new Date(ms)
  const same =
    back.getUTCFullYear() === y &&
    back.getUTCMonth() === m - 1 &&
    back.getUTCDate() === d &&
    back.getUTCHours() === h &&
    back.getUTCMinutes() === min
  return same ? ms - OFFSET_MS : null
}

/** The instant a `slot` value starts at; null when it is malformed or not a real date and time. */
export function fromSlotValue(value: string): Instant | null {
  const m = SLOT.exec(value)
  if (!m) return null
  const [y, mo, d, h, mi] = m.slice(1).map(Number) as [number, number, number, number, number]
  const ms = realUtc(y, mo, d, h, mi)
  return ms === null ? null : toInstant(new Date(ms))
}

/** True when `value` is a real Gregorian day written "YYYY-MM-DD". */
export function isTehranDate(value: string): boolean {
  const m = DATE.exec(value)
  if (!m) return false
  const [y, mo, d] = m.slice(1).map(Number) as [number, number, number]
  return realUtc(y, mo, d, 0, 0) !== null
}

/** The instant a Tehran day starts, so web/ can format a TehranDate with Intl. */
export function instantOf(date: TehranDate): Instant {
  const start = fromSlotValue(`${date}T00:00`)
  if (start === null) throw new Error(`not a Tehran date: ${date}`)
  return start
}

/** The weekday of a Tehran day. */
export function weekdayOf(date: TehranDate): Weekday {
  const day = new Date(`${date}T12:00:00Z`).getUTCDay()
  const name = WEEKDAYS[day]
  if (name === undefined) throw new Error(`not a Tehran date: ${date}`)
  return name
}

/** (cr-11, Q21) The day `months` months after a day; the month's last day when it has no such day. */
export function monthsAhead(date: TehranDate, months: number): TehranDate {
  const [y, m, d] = date.split('-').map(Number) as [number, number, number]
  const lastDay = new Date(Date.UTC(y, m + months, 0)).getUTCDate()
  return new Date(Date.UTC(y, m - 1 + months, Math.min(d, lastDay))).toISOString().slice(0, 10)
}
