// (cr-8, P16) Jalali (Solar Hijri) dates without a dependency (standards 13g): the arithmetic
// calendar of the 33-year cycles with the historical break years, valid for Jalali years
// 1300 to 1500 (1921 to 2122). Persian pages show and read Jalali dates; English pages read
// Gregorian ones; storage and view models hold `TehranDate` (Gregorian "YYYY-MM-DD") only.
import { normaliseDigits } from './text.js'
import { isTehranDate } from './time.js'
import type { CoreLang, TehranDate } from './types.js'

export interface DateParts {
  year: number
  month: number
  day: number
}

/** Years outside these are refused by `readDate` (a birth or surgery date never needs them). */
export const JALALI_YEARS = { min: 1300, max: 1500 } as const
export const GREGORIAN_YEARS = { min: 1921, max: 2121 } as const

const BREAKS = [
  -61, 9, 38, 199, 426, 686, 756, 818, 1111, 1181, 1210, 1635, 2060, 2097, 2192, 2262, 2324, 2394,
  2456, 3178,
] as const

const div = (a: number, b: number): number => Math.trunc(a / b)
const mod = (a: number, b: number): number => a - Math.trunc(a / b) * b

/** The Gregorian year holding 1 Farvardin of `jy`, the March day it falls on, and the leap
 *  position (0: `jy` is a leap year). */
function jalCal(jy: number): { gy: number; march: number; leap: number } {
  const gy = jy + 621
  let leapJ = -14
  let jp: number = BREAKS[0]
  let jump = 0
  for (let i = 1; i < BREAKS.length; i += 1) {
    const jm: number = BREAKS[i] ?? 0
    jump = jm - jp
    if (jy < jm) break
    leapJ += div(jump, 33) * 8 + div(mod(jump, 33), 4)
    jp = jm
  }
  let n = jy - jp
  leapJ += div(n, 33) * 8 + div(mod(n, 33) + 3, 4)
  if (mod(jump, 33) === 4 && jump - n === 4) leapJ += 1
  const leapG = div(gy, 4) - div((div(gy, 100) + 1) * 3, 4) - 150
  const march = 20 + leapJ - leapG
  if (jump - n < 6) n = n - jump + div(jump + 4, 33) * 33
  let leap = mod(mod(n + 1, 33) - 1, 4)
  if (leap === -1) leap = 4
  return { gy, march, leap }
}

/** Julian day number of a Gregorian date. */
function g2d(gy: number, gm: number, gd: number): number {
  const d =
    div((gy + div(gm - 8, 6) + 100100) * 1461, 4) +
    div(153 * mod(gm + 9, 12) + 2, 5) +
    gd -
    34840408
  return d - div(div(gy + 100100 + div(gm - 8, 6), 100) * 3, 4) + 752
}

function d2g(jdn: number): DateParts {
  let j = 4 * jdn + 139361631
  j += div(div(4 * jdn + 183187720, 146097) * 3, 4) * 4 - 3908
  const i = div(mod(j, 1461), 4) * 5 + 308
  const day = div(mod(i, 153), 5) + 1
  const month = mod(div(i, 153), 12) + 1
  const year = div(j, 1461) - 100100 + div(8 - month, 6)
  return { year, month, day }
}

function j2d(jy: number, jm: number, jd: number): number {
  const { gy, march } = jalCal(jy)
  return g2d(gy, 3, march) + (jm - 1) * 31 - div(jm, 7) * (jm - 7) + jd - 1
}

function d2j(jdn: number): DateParts {
  const gy = d2g(jdn).year
  let jy = gy - 621
  const { march, leap } = jalCal(jy)
  let k = jdn - g2d(gy, 3, march)
  if (k >= 0) {
    if (k <= 185) return { year: jy, month: 1 + div(k, 31), day: mod(k, 31) + 1 }
    k -= 186
  } else {
    jy -= 1
    k += 179
    if (leap === 1) k += 1
  }
  return { year: jy, month: 7 + div(k, 30), day: mod(k, 30) + 1 }
}

export function isJalaliLeapYear(jy: number): boolean {
  return jalCal(jy).leap === 0
}

export function jalaliMonthLength(jy: number, jm: number): number {
  if (jm <= 6) return 31
  if (jm <= 11) return 30
  return isJalaliLeapYear(jy) ? 30 : 29
}

const pad = (n: number, width: number): string => String(n).padStart(width, '0')
const toTehranDate = (p: DateParts): TehranDate =>
  `${pad(p.year, 4)}-${pad(p.month, 2)}-${pad(p.day, 2)}`

/** The Jalali day of a TehranDate (for web/ to show, and to refill a Persian date form). */
export function jalaliOf(date: TehranDate): DateParts {
  if (!isTehranDate(date)) throw new Error(`not a Tehran date: ${date}`)
  const [y, m, d] = date.split('-').map(Number) as [number, number, number]
  return d2j(g2d(y, m, d))
}

/** The TehranDate of a Jalali day; null when the day does not exist or is out of range. */
export function fromJalali(year: number, month: number, day: number): TehranDate | null {
  if (![year, month, day].every(Number.isInteger)) return null
  if (year < JALALI_YEARS.min || year > JALALI_YEARS.max) return null
  if (month < 1 || month > 12 || day < 1 || day > jalaliMonthLength(year, month)) return null
  return toTehranDate(d2g(j2d(year, month, day)))
}

/** The TehranDate of a Gregorian day; null when the day does not exist or is out of range. */
export function fromGregorian(year: number, month: number, day: number): TehranDate | null {
  if (year < GREGORIAN_YEARS.min || year > GREGORIAN_YEARS.max) return null
  const date = toTehranDate({ year, month, day })
  return isTehranDate(date) ? date : null
}

/** P16: three fields, `year`, `month`, `day` (any digit form, spaces ignored), read as Jalali on
 *  a Persian page and Gregorian on an English page. `empty`: all three empty (an optional date
 *  left blank); `invalid`: anything else that is not a real day. */
export function readDate(
  fields: { year: string; month: string; day: string },
  lang: CoreLang,
): { ok: true; date: TehranDate } | { ok: false; empty: boolean } {
  const parts = [fields.year, fields.month, fields.day].map((v) =>
    normaliseDigits(v).replace(/\s/g, ''),
  )
  if (parts.every((p) => p === '')) return { ok: false, empty: true }
  if (!parts.every((p) => /^\d{1,4}$/.test(p))) return { ok: false, empty: false }
  const [y, m, d] = parts.map(Number) as [number, number, number]
  const date = lang === 'fa' ? fromJalali(y, m, d) : fromGregorian(y, m, d)
  return date === null ? { ok: false, empty: false } : { ok: true, date }
}

/** (cr-11, Q21) One day typed in one field, `y/m/d` with any digits and `/`, `-` or `.`: a year
 *  under 1700 is Jalali, on every page. `YYYY-MM-DD`, what a date input sends, is the same rule. */
export function parseDay(value: string): TehranDate | null {
  const m = /^(\d{4})([/.-])(\d{1,2})\2(\d{1,2})$/.exec(normaliseDigits(value).trim())
  if (m === null) return null
  const [year, month, day] = [Number(m[1]), Number(m[3]), Number(m[4])]
  return year < 1700 ? fromJalali(year, month, day) : fromGregorian(year, month, day)
}
