// Dates and times of the booking pages (R2, R3, R21, R21a; standards section 6): Intl in Tehran
// time, assembled from parts so the order and words are ours and the same in every engine.
// Persian pages: the Persian calendar with Persian digits. English, Arabic and Tajik pages: the
// Gregorian calendar with Latin digits and one "Tehran time" label; their ticket also gives the
// Persian-calendar (Jalali) date in the page's language (R21a, DS-24). Nothing here reads the
// clock or does date arithmetic. (cr-7-T14, standards 13f) Tajik words come from build-time data
// (locale-words.ts), not from Intl, which has no Tajik on the Worker.
import type { DayVM, Instant, Lang, Reference } from '@clinic/shared/core'
import { instantOf } from '@clinic/shared/core'
import { DATE_LOCALE, digits } from './format.js'
import { JALALI_MONTHS_AR } from './i18n/ar.js'
import { dict } from './i18n/index.js'
import { JALALI_MONTHS_TG } from './i18n/tg.js'
import { tgParts } from './locale-words.js'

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

/** The page's date parts: Intl in Persian, English and Arabic; the build's data in Tajik. */
const PARTS: Record<Lang, (instant: Instant) => Parts> = {
  fa: (instant) => parts(instant, LOCALE.fa),
  en: (instant) => parts(instant, LOCALE.en),
  ar: (instant) => parts(instant, LOCALE.ar),
  tg: (instant) => tgParts(new Date(instant)),
}

/** "شنبه ۲۱ آذر", "Saturday 12 December". */
export function dayLabel(instant: Instant, lang: Lang): string {
  const p = PARTS[lang](instant)
  return `${p.weekday} ${p.day} ${p.month}`
}

/** (cr-11-T120, DS-162) A day under its week's heading: "شنبه ۲۱", "Saturday 12". */
export function dayOfWeek(instant: Instant, lang: Lang): string {
  const p = PARTS[lang](instant)
  return `${p.weekday} ${p.day}`
}

/** The day's own instant: its first time, or its noon when it holds none. */
export const dayStart = (day: DayVM): Instant => day.slots[0]?.startsAt ?? instantOf(day.date)

/** "۱۶:۳۰", "16:30". */
export function timeLabel(instant: Instant, lang: Lang): string {
  const p = PARTS[lang](instant)
  return `${p.hour}:${p.minute}`
}

/** A time as the chosen bar says it: "شنبه ۲۱ آذر، ساعت ۱۶:۳۰", "Saturday 12 December, 16:30". */
export function slotLabel(instant: Instant, lang: Lang): string {
  return SLOT[lang](PARTS[lang](instant))
}

/** The whole instant: "شنبه ۲۱ آذر ۱۴۰۵، ساعت ۱۶:۳۰", "Saturday 12 December 2026, 16:30 Tehran time". */
export function whenLabel(instant: Instant, lang: Lang): string {
  return WHEN[lang](PARTS[lang](instant))
}

/** (cr-2-T8, DS-24) The Jalali month names the Arabic and Tajik tickets take from their
 *  dictionaries (under the review gate), not from ICU; null where ICU's own names serve. */
const JALALI_MONTHS: Record<Lang, readonly string[] | null> = {
  fa: null,
  en: null,
  ar: JALALI_MONTHS_AR,
  tg: JALALI_MONTHS_TG,
}
/** Each language's order of the Jalali date; Tajik writes the weekday in small letters after the
 *  label's colon, as the mockup does (booking.tg.html#done). */
const JALALI: Record<Lang, (p: Pick<Parts, 'weekday' | 'day' | 'month' | 'year'>) => string> = {
  fa: (p) => `${p.weekday} ${p.day} ${p.month} ${p.year}`,
  en: (p) => `${p.weekday} ${p.day} ${p.month} ${p.year}`,
  ar: (p) => `${p.weekday} ${p.day} ${p.month} ${p.year}`,
  tg: (p) => `${p.weekday.toLocaleLowerCase('tg')}, ${p.day} ${p.month} ${p.year}`,
}
/** The Jalali day, month number and year with Latin digits, for the dictionaries' month names. */
const JALALI_NUMBERS = 'fa-IR-u-ca-persian-nu-latn'
const jalaliNumbers = new Intl.DateTimeFormat(JALALI_NUMBERS, {
  timeZone: 'Asia/Tehran',
  day: 'numeric',
  month: 'numeric',
  year: 'numeric',
})

/** R21a, DS-24: the Persian-calendar (Jalali) date in the page's words, "Saturday 21 Azar 1405",
 *  «السبت 21 آذر 1405», «шанбе, 21 Озар 1405»; the ticket shows it under the Gregorian date on
 *  non-Persian pages. */
export function persianDate(instant: Instant, lang: Lang): string {
  const names = JALALI_MONTHS[lang]
  if (names === null) return JALALI[lang](parts(instant, JALALI_LOCALE[lang]))
  const n: Record<string, string> = {}
  for (const p of jalaliNumbers.formatToParts(new Date(instant))) n[p.type] = p.value
  return JALALI[lang]({
    weekday: PARTS[lang](instant).weekday,
    day: n.day ?? '',
    month: names[Number(n.month) - 1] ?? '',
    year: n.year ?? '',
  })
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
  const a = PARTS[lang](instantOf(first.date))
  const b = PARTS[lang](instantOf(last.date))
  const to = dict(lang).rangeTo
  return a.month === b.month
    ? `${a.day} ${to} ${b.day} ${b.month}`
    : `${a.day} ${a.month} ${to} ${b.day} ${b.month}`
}

/** (cr-11-T7, R2a, DS-101) The reference in the page's digits, one run: a gap for the eye is CSS. */
export function referenceLabel(ref: Reference, lang: Lang): string {
  return digits(ref, lang)
}
