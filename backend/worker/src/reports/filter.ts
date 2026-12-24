// What the admin's two filter forms share (openapi.yaml 1.12.0, change request admin-filters):
// a from and a to date, each three fields read as Jalali on a Persian page and Gregorian on an
// English one (P16), and the page of a filtered list.
import {
  cleanText,
  instantOf,
  normaliseDigits,
  one,
  readDate,
  type CoreLang,
  type FieldError,
  type FormBody,
  type FormValues,
} from '@clinic/shared/core'
import { addDays, seconds } from '@clinic/backend/pure'

const DATE_FIELDS = [
  'from_year',
  'from_month',
  'from_day',
  'to_year',
  'to_month',
  'to_day',
] as const

export interface DateRange {
  /** UTC seconds: from the start of `from`, before the start of the day after `to` (inclusive). */
  from: number | null
  to: number | null
}

/** The two dates, the six values as sent (to refill the form) and a field error `from` or `to`,
 *  `invalid`, for a date that is not a date. Both empty: no limit on that side. */
export function dateRange(
  body: FormBody,
  lang: CoreLang,
): { range: DateRange; values: FormValues; errors: FieldError[] } {
  const values: FormValues = {}
  for (const name of DATE_FIELDS) values[name] = cleanText(one(body, name))
  const errors: FieldError[] = []
  const [from, to] = (['from', 'to'] as const).map((side) => {
    const read = readDate(
      {
        year: one(body, `${side}_year`),
        month: one(body, `${side}_month`),
        day: one(body, `${side}_day`),
      },
      lang,
    )
    if (!read.ok && !read.empty) errors.push({ field: side, code: 'invalid' })
    if (!read.ok) return null
    return seconds(instantOf(side === 'from' ? read.date : addDays(read.date, 1)))
  })
  return { range: { from: from ?? null, to: to ?? null }, values, errors }
}

/** `page` of a filter POST: 1 to 999999; absent or anything else, page 1. */
export function pageField(body: FormBody): number {
  const text = normaliseDigits(one(body, 'page')).trim()
  return /^[1-9]\d{0,5}$/.test(text) ? Number(text) : 1
}
