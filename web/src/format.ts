// Display formatting (standards section 6): digits, phone numbers, office hours. Only web/ formats.
import {
  instantOf,
  type Lang,
  type PhoneVM,
  type SiteConfig,
  type TehranDate,
  type Weekday,
} from '@clinic/shared/core'
import { dict } from './i18n/index.js'
import { countryNamesAr } from './i18n/ar.js'
import { sortByTgName, tgCountryName, tgDay } from './locale-words.js'

const faDigits = new Intl.NumberFormat('fa-IR', { useGrouping: false })
const persian = (text: string) => text.replace(/\d/g, (d) => faDigits.format(Number(d)))
const latin = (text: string) => text

/** (R2, R41; standards 13b) The page's digits, one constant per language: Persian on Persian
 *  pages, Latin on English, Arabic and Tajik pages (manager decision 2). */
const DIGITS: Record<Lang, (text: string) => string> = {
  fa: persian,
  en: latin,
  ar: latin,
  tg: latin,
}

/** Latin digits in `text` written in the page's digits. */
export function digits(text: string, lang: Lang): string {
  return DIGITS[lang](text)
}

/** How a page writes the office number: Persian pages the national form, the others the
 *  international one (design-spec, Arabic and Tajik: "as English does"). */
const PHONE_FORM: Record<Lang, 'national' | 'international'> = {
  fa: 'national',
  en: 'international',
  ar: 'international',
  tg: 'international',
}

/** An E.164 number as people write it: Persian pages the national form ("021 2284 5812"),
 *  English, Arabic and Tajik pages the international one ("+98 21 2284 5812"). */
export function formatPhone(e164: string, lang: Lang): string {
  // (cr-4-T15) A Tajik number, always international: "+992 44 640 0102".
  const tj = /^\+992(\d{2})(\d{3})(\d{4})$/.exec(e164)
  if (tj !== null) return digits(`+992 ${tj.slice(1).join(' ')}`, lang)
  const iran = /^\+98(\d+)$/.exec(e164)
  if (iran?.[1] === undefined) return e164
  const n = iran[1]
  const groups = n.startsWith('9')
    ? [n.slice(0, 3), n.slice(3, 6), n.slice(6)]
    : [n.slice(0, 2), n.slice(2, 6), n.slice(6)]
  if (PHONE_FORM[lang] === 'international') return `+98 ${groups.join(' ')}`
  return digits(`0${groups.join(' ')}`, lang)
}

/** (bug cr-11-T31-regression-1; R20b, BA-95) A patient's number where the page has only its E.164
 *  form: "+98 912 000 0000" in every language, never the office's national form. */
export function formatPatientPhone(e164: string): string {
  return formatPhone(e164, 'en')
}

/** (cr-11-T25, Q3) A patient's number with its country code, the same on every page: "+98 912 000
 *  0000", "+968 9000 0000". Latin digits, left to right. */
export function formatPhoneWithCode({ e164, cc }: PhoneVM): string {
  const known = formatPatientPhone(e164)
  if (known !== e164 || !e164.startsWith(`+${cc}`)) return known
  const n = e164.slice(cc.length + 1)
  const size = n.length === 8 ? 4 : 3
  const groups = n.match(new RegExp(`\\d{${String(size)}}(?!\\d{1,2}$)|\\d+`, 'g')) ?? [n]
  return `+${cc} ${groups.join(' ')}`
}

export function telHref(e164: string): string {
  return `tel:${e164}`
}

const WEEK: readonly Weekday[] = ['sat', 'sun', 'mon', 'tue', 'wed', 'thu', 'fri']

/** The office days in week order, from Saturday. */
export function officeDays(config: SiteConfig): Weekday[] {
  return WEEK.filter((d) => config.hours.days.includes(d))
}

export function weekFromSaturday(): readonly Weekday[] {
  return WEEK
}

/** "a, b and c" in the page's language; Arabic joins every item with its "and" (cr-11, MK-81). */
export function joinList(items: readonly string[], lang: Lang): string {
  const t = dict(lang)
  if (items.length <= 1) return items.join('')
  if (lang === 'ar') return items.join(t.and)
  return `${items.slice(0, -1).join(t.listSep)}${t.and}${items.at(-1) ?? ''}`
}

/** An office time as the page writes it: Persian "۱۶" for 16:00, the others "16:00". */
const CLOCK: Record<Lang, (hhmm: string) => string> = {
  fa: (hhmm) => persian(hhmm.endsWith(':00') ? String(Number(hhmm.slice(0, 2))) : hhmm),
  en: latin,
  ar: latin,
  tg: latin,
}

export function clock(hhmm: string, lang: Lang): string {
  return CLOCK[lang](hhmm)
}

/** "Saturday, Monday and Wednesday, 16:00 to 19:00, Tehran time" (R4). (cr-11, MK-81) Tajik writes
 *  the names of days small; the line begins with a capital only where it follows a full stop. */
export function hoursLine(config: SiteConfig, lang: Lang, after?: 'full stop'): string {
  const t = dict(lang)
  const days = joinList(
    officeDays(config).map((d) => t.weekdays[d]),
    lang,
  )
  const line = t.hoursLine(days, clock(config.hours.opens, lang), clock(config.hours.closes, lang))
  return after === undefined ? line : line.charAt(0).toUpperCase() + line.slice(1)
}

/** cr-2-4a (R4, DS-10, DS-12): where the office is, without a street. The configured city;
 *  on English, Arabic and Tajik pages followed by the country's name in the page's language
 *  ("Tehran, Iran", «Теҳрон, Эрон»). */
const CITY_LINE: Record<Lang, (city: string, country: string) => string> = {
  fa: (city) => city,
  en: (city, country) => `${city}, ${countryName(country, 'en')}`,
  ar: (city, country) => `${city}، ${countryName(country, 'ar')}`,
  tg: (city, country) => `${city}, ${countryName(country, 'tg')}`,
}

/** One of each per language: a page with two country lists asks for some 460 names. */
const regionNames = new Map<Lang, Intl.DisplayNames>()

function intlCountryName(code: string, lang: Lang): string {
  const names = regionNames.get(lang) ?? new Intl.DisplayNames(lang, { type: 'region' })
  regionNames.set(lang, names)
  return names.of(code) ?? code
}

/** (cr-7-T14, standards 13f) A region's name: Intl in Persian, English and Arabic; the build's
 *  data in Tajik, which the Worker's Intl lacks. */
const COUNTRY_NAME: Record<Lang, (code: string) => string> = {
  fa: (code) => intlCountryName(code, 'fa'),
  en: (code) => intlCountryName(code, 'en'),
  ar: (code) => countryNamesAr[code] ?? intlCountryName(code, 'ar'),
  tg: tgCountryName,
}

export function countryName(code: string, lang: Lang): string {
  return COUNTRY_NAME[lang](code)
}

/** Country codes in the order of the names shown (the Worker has no Tajik order of its own). */
export function sortCountries(codes: readonly string[], lang: Lang): string[] {
  if (lang === 'tg') return sortByTgName(codes)
  const { compare } = new Intl.Collator(lang)
  return codes
    .map((code) => ({ code, name: countryName(code, lang) }))
    .sort((a, b) => compare(a.name, b.name))
    .map((c) => c.code)
}

export function cityLine(config: SiteConfig, lang: Lang): string {
  const { locality, country } = config.office.postal
  return CITY_LINE[lang](locality[lang], country)
}

/** A configured map-link template with the office's coordinates filled in. */
export function mapLink(template: string, config: SiteConfig): string {
  const { lat, lng } = config.office.coordinates
  return template.replace('{lat}', lat.toFixed(6)).replace('{lng}', lng.toFixed(6))
}

/** (standards 13b) The `Intl` locale of each page's dates: the Persian calendar on Persian
 *  pages; Gregorian with Latin digits on English, Arabic and Tajik pages. Always Tehran time. */
export const DATE_LOCALE: Record<Lang, string> = {
  fa: 'fa-IR-u-ca-persian',
  en: 'en-GB',
  ar: 'ar-u-ca-gregory-nu-latn',
  tg: 'tg-u-ca-gregory-nu-latn',
}

const dayFormat = (locale: string) =>
  new Intl.DateTimeFormat(locale, {
    timeZone: 'Asia/Tehran',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  })
const faDay = dayFormat(DATE_LOCALE.fa)
const enDay = dayFormat(DATE_LOCALE.en)
const arDay = dayFormat(DATE_LOCALE.ar)
/** (cr-7-T14) Tajik from the build's data (locale-words.ts), the others from Intl. */
const DATE_FORMATS: Record<Lang, (date: Date) => string> = {
  fa: (date) => faDay.format(date),
  en: (date) => enDay.format(date),
  ar: (date) => arDay.format(date),
  tg: tgDay,
}

/** A Tehran day in the page's calendar: "۱۶ آذر ۱۴۰۵", "7 December 2026" (R21). */
export function formatDay(date: TehranDate, lang: Lang): string {
  return DATE_FORMATS[lang](new Date(instantOf(date)))
}

/** An office number in international form in the page's digits (R15: the abroad page). */
export function formatPhoneIntl(e164: string, lang: Lang): string {
  return digits(formatPhone(e164, 'en'), lang)
}
