// (cr-8-T14a) What every staff page of cr-1 to cr-7 reads about the page it is on: its language
// and dictionary, its dates, times and numbers (Persian calendar and digits in Persian;
// Gregorian dates and Latin digits in English), its paths (P1: under /en/ in English), whether
// the signed-in role may act (change request cr7-staff-route-actions: a doctor books, cancels,
// edits, deletes, closes and marks nothing), and the portal chrome when the backend sends it.
// The cr-7 `StaffChromeVM` still renders the Persian staff frame until the type switch.
import {
  instantOf,
  type CoreLang,
  type Instant,
  type Phone,
  type PortalChromeVM,
  type Reference,
  type SiteConfig,
  type StaffChromeVM,
  type TehranDate,
} from '@clinic/shared/core'
import { createContext, useContext } from 'react'
import { digits, formatPhone } from '../../format.js'
import { dayLabel, referenceLabel, timeLabel } from '../../format-time.js'
import { staffDict, type StaffDict } from '../../i18n/staff.js'

/** The chrome a staff page may carry: cr-7's or the portal's (cr-8-T14a). */
export type AnyStaffChrome = StaffChromeVM | PortalChromeVM
/** A cr-7 staff view model whose chrome may be either. */
export type WithChrome<T extends { chrome: StaffChromeVM }> = Omit<T, 'chrome'> & {
  chrome: AnyStaffChrome
}

export const isPortalChrome = (chrome: AnyStaffChrome): chrome is PortalChromeVM => 'me' in chrome

export interface StaffView {
  config: SiteConfig
  lang: CoreLang
  t: StaffDict
  /** The portal chrome; null on a cr-7 page. */
  portal: PortalChromeVM | null
  /** False for a doctor: no book, cancel, edit, delete, closure or call-request control. */
  acts: boolean
  n: (value: number) => string
  digits: (text: string) => string
  time: (instant: Instant) => string
  /** "شنبه ۲۱ آذر، ساعت ۱۶:۳۰", "Saturday 12 December, 16:30". */
  when: (instant: Instant) => string
  /** "شنبه ۲۱ آذر ۱۴۰۵", "Saturday 12 December 2026". */
  dayWithYear: (date: TehranDate) => string
  /** (bug cr-8-sit7-mobile-4) "۱۹ شهریور ۱۳۹۷", "10 September 2018": a birth date, no weekday. */
  date: (date: TehranDate) => string
  dayOf: (date: TehranDate) => string
  /** "۲۰ آذر", "20 December": the day a request arrived. */
  shortDay: (instant: Instant) => string
  reference: (ref: Reference) => string
  /** An Iranian number in the page's form (national with Persian digits, or international);
   *  any other as dialled, so the country code stays readable. */
  phone: (phone: Phone) => string
  country: (code: string) => string
  /** A staff path of cr-1 to cr-7 in the page's language. */
  path: (path: string) => string
}

/** Intl locale of each language's dates (the Persian calendar in Persian). */
const DATE_LOCALE: Record<CoreLang, string> = { fa: 'fa-IR-u-ca-persian', en: 'en-GB' }
const PREFIX: Record<CoreLang, string> = { fa: '', en: '/en' }

const formats = new Map<string, Intl.DateTimeFormat>()
function format(locale: string, withYear: boolean, weekday: boolean): Intl.DateTimeFormat {
  const key = `${locale}|${String(withYear)}|${String(weekday)}`
  let f = formats.get(key)
  if (f === undefined) {
    f = new Intl.DateTimeFormat(locale, {
      timeZone: 'Asia/Tehran',
      ...(weekday ? { weekday: 'long' as const } : {}),
      day: 'numeric',
      month: 'long',
      ...(withYear ? { year: 'numeric' as const } : {}),
    })
    formats.set(key, f)
  }
  return f
}

/** Weekday, day, month and year in that order in both languages (not Intl's own order). */
function dayParts(instant: Instant, lang: CoreLang, withYear: boolean, weekday: boolean): string {
  const parts = format(DATE_LOCALE[lang], withYear, weekday).formatToParts(new Date(instant))
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? ''
  return [weekday ? get('weekday') : '', get('day'), get('month'), withYear ? get('year') : '']
    .filter((x) => x !== '')
    .join(' ')
}

export function staffView(
  config: SiteConfig,
  lang: CoreLang,
  portal: PortalChromeVM | null,
): StaffView {
  const t = staffDict(lang)
  const time = (instant: Instant) => timeLabel(instant, lang)
  let regions: Intl.DisplayNames | null = null
  return {
    config,
    lang,
    t,
    portal,
    acts: portal?.me.role !== 'doctor',
    n: (value) => digits(String(value), lang),
    digits: (text) => digits(text, lang),
    time,
    when: (instant) => t.when(dayLabel(instant, lang), time(instant)),
    dayWithYear: (date) => dayParts(instantOf(date), lang, true, true),
    date: (date) => dayParts(instantOf(date), lang, true, false),
    dayOf: (date) => dayLabel(instantOf(date), lang),
    shortDay: (instant) => dayParts(instant, lang, false, false),
    reference: (ref) => referenceLabel(ref, lang),
    phone: (phone) => (phone.startsWith('+98') ? formatPhone(phone, lang) : phone),
    country: (code) => {
      if (!/^[A-Z]{2}$/.test(code)) return code
      try {
        regions ??= new Intl.DisplayNames([lang], { type: 'region' })
        return regions.of(code) ?? code
      } catch {
        return code
      }
    },
    path: (path) => `${PREFIX[lang]}${path}`,
  }
}

const StaffViewContext = createContext<StaffView | null>(null)
export const StaffViewProvider = StaffViewContext.Provider

/** The page's view. Every staff renderer wraps its page in a provider. */
export function useStaff(): StaffView {
  const view = useContext(StaffViewContext)
  if (view === null) throw new Error('a staff page renders inside StaffViewProvider')
  return view
}
