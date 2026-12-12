// Dates and times of the booking pages (R2, R3, R21, R21a; standards section 6): Intl in Tehran
// time, assembled from parts so the order and words are ours and the same in every engine.
// Persian pages: the Persian calendar with Persian digits. English, Arabic and Tajik pages: the
// Gregorian calendar with Latin digits and one "Tehran time" label; their ticket also gives the
// Persian-calendar (Jalali) date in the page's language (R21a, DS-24). Nothing here reads the
// clock or does date arithmetic.
import type { DayVM, Instant, Lang, Reference } from '@clinic/shared'
import { instantOf } from '@clinic/shared'
import { DATE_LOCALE, digits } from './format.js'
import { dict } from './i18n/index.js'

type Part = 'weekday' | 'day' | 'month' | 'year' | 'hour' | 'minute'

const LOCALE: Record<Lang, string> = DATE_LOCALE
/** The Persian calendar in the page's language (the ticket's second date, R21a, DS-24). */
const JALALI_LOCALE: Record<Lang, string> = {
  fa: 'fa-IR-u-ca-persian',
  en: 'en-GB-u-ca-persian',
  ar: 'ar-u-ca-persian-nu-latn',
  tg: 'tg-u-ca-persian-nu-latn',
}

type Parts = Record<Part, string>
/** Each language's own order and words (standards 13b: a Record, not a two-way branch). */
const SLOT: Record<Lang, (p: Parts) => string> = {
  fa: (p) => `${p.weekday} ${p.day} ${p.month}، ساعت ${p.hour}:${p.minute}`,
  en: (p) => `${p.weekday} ${p.day} ${p.month}, ${p.hour}:${p.minute}`,
  ar: (p) => `${p.weekday} ${p.day} ${p.month}، ${p.hour}:${p.minute}`,
  tg: (p) => `${p.weekday}, ${p.day} ${p.month}, ${p.hour}:${p.minute}`,
}
const WHEN: Record<Lang, (p: Parts) => string> = {
  fa: (p) => `${p.weekday} ${p.day} ${p.month} ${p.year}، ساعت ${p.hour}:${p.minute}`,
  en: (p) =>
    `${p.weekday} ${p.day} ${p.month} ${p.year}, ${p.hour}:${p.minute} ${dict('en').tehranTime}`,
  ar: (p) =>
    `${p.weekday} ${p.day} ${p.month} ${p.year}، ${p.hour}:${p.minute} ${dict('ar').tehranTime}`,
  tg: (p) =>
    `${p.weekday}, ${p.day} ${p.month} ${p.year}, ${p.hour}:${p.minute} ${dict('tg').tehranTime}`,
}
const formats = new Map<string, Intl.DateTimeFormat>()

function parts(instant: Instant, locale: string): Record<Part, string> {
  let f = formats.get(locale)
  if (f === undefined) {
    f = new Intl.DateTimeFormat(locale, {
      timeZone: 'Asia/Tehran',
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    })
    formats.set(locale, f)
  }
  const out: Record<Part, string> = {
    weekday: '',
    day: '',
    month: '',
    year: '',
    hour: '',
    minute: '',
  }
  for (const p of f.formatToParts(new Date(instant)))
    if (p.type in out) out[p.type as Part] = p.value
  return out
}

/** "شنبه ۲۱ آذر", "Saturday 12 December". */
export function dayLabel(instant: Instant, lang: Lang): string {
  const p = parts(instant, LOCALE[lang])
  return `${p.weekday} ${p.day} ${p.month}`
}

/** "۱۶:۳۰", "16:30". */
export function timeLabel(instant: Instant, lang: Lang): string {
  const p = parts(instant, LOCALE[lang])
  return `${p.hour}:${p.minute}`
}

/** A time as the chosen bar says it: "شنبه ۲۱ آذر، ساعت ۱۶:۳۰", "Saturday 12 December, 16:30". */
export function slotLabel(instant: Instant, lang: Lang): string {
  return SLOT[lang](parts(instant, LOCALE[lang]))
}

/** The whole instant: "شنبه ۲۱ آذر ۱۴۰۵، ساعت ۱۶:۳۰", "Saturday 12 December 2026, 16:30 Tehran time". */
export function whenLabel(instant: Instant, lang: Lang): string {
  return WHEN[lang](parts(instant, LOCALE[lang]))
}

/** R21a, DS-24: the Persian-calendar (Jalali) date in the page's words, "Saturday 21 Azar 1405",
 *  «السبت 21 آذر 1405»; the ticket shows it under the Gregorian date on non-Persian pages. */
export function persianDate(instant: Instant, lang: Lang): string {
  const p = parts(instant, JALALI_LOCALE[lang])
  return `${p.weekday} ${p.day} ${p.month} ${p.year}`
}

/** R21a: the Persian-calendar date in English words, "Saturday 21 Azar 1405". */
export function persianDateEn(instant: Instant): string {
  return persianDate(instant, 'en')
}

/** A week's range: "۲۱ تا ۲۵ آذر", "12 to 16 December"; across months both are named. */
export function weekRange(days: readonly DayVM[], lang: Lang): string {
  const first = days[0]
  const last = days[days.length - 1]
  if (first === undefined || last === undefined) return ''
  const a = parts(instantOf(first.date), LOCALE[lang])
  const b = parts(instantOf(last.date), LOCALE[lang])
  const to = dict(lang).rangeTo
  return a.month === b.month
    ? `${a.day} ${to} ${b.day} ${b.month}`
    : `${a.day} ${a.month} ${to} ${b.day} ${b.month}`
}

/** R22: the reference grouped 4+4 in the page's digits. */
export function referenceLabel(ref: Reference, lang: Lang): string {
  return digits(`${ref.slice(0, 4)} ${ref.slice(4)}`, lang)
}
