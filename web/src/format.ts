// Display formatting (standards section 6): digits, phone numbers, office hours. Only web/ formats.
import {
  instantOf,
  type Lang,
  type SiteConfig,
  type TehranDate,
  type Weekday,
} from '@clinic/shared'
import { dict } from './i18n/index.js'

const faDigits = new Intl.NumberFormat('fa-IR', { useGrouping: false })

/** Latin digits in `text` written in the page's digits (R2): Persian on Persian pages. */
export function digits(text: string, lang: Lang): string {
  if (lang === 'en') return text
  return text.replace(/\d/g, (d) => faDigits.format(Number(d)))
}

/** An E.164 number as people write it: Persian pages the national form ("021 2284 5812"),
 *  English pages the international one ("+98 21 2284 5812"). */
export function formatPhone(e164: string, lang: Lang): string {
  const iran = /^\+98(\d+)$/.exec(e164)
  if (iran?.[1] === undefined) return e164
  const n = iran[1]
  const groups = n.startsWith('9')
    ? [n.slice(0, 3), n.slice(3, 6), n.slice(6)]
    : [n.slice(0, 2), n.slice(2, 6), n.slice(6)]
  if (lang === 'en') return `+98 ${groups.join(' ')}`
  return digits(`0${groups.join(' ')}`, 'fa')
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

/** "a, b and c" in the page's language. */
export function joinList(items: readonly string[], lang: Lang): string {
  const t = dict(lang)
  if (items.length <= 1) return items.join('')
  return `${items.slice(0, -1).join(t.listSep)}${t.and}${items.at(-1) ?? ''}`
}

export function clock(hhmm: string, lang: Lang): string {
  if (lang === 'en') return hhmm
  return digits(hhmm.endsWith(':00') ? String(Number(hhmm.slice(0, 2))) : hhmm, 'fa')
}

/** "Saturday, Monday and Wednesday, 16:00 to 19:00, Tehran time" (R4). */
export function hoursLine(config: SiteConfig, lang: Lang): string {
  const t = dict(lang)
  const days = joinList(
    officeDays(config).map((d) => t.weekdays[d]),
    lang,
  )
  return t.hoursLine(days, clock(config.hours.opens, lang), clock(config.hours.closes, lang))
}

/** cr-2-4a (R4, DS-10, DS-12): where the office is, without a street. The configured city;
 *  on English pages followed by the country's name ("Tehran, Iran"). */
export function cityLine(config: SiteConfig, lang: Lang): string {
  const { locality, country } = config.office.postal
  if (lang === 'fa') return locality.fa
  const name = new Intl.DisplayNames('en', { type: 'region' }).of(country) ?? country
  return `${locality.en}, ${name}`
}

/** A configured map-link template with the office's coordinates filled in. */
export function mapLink(template: string, config: SiteConfig): string {
  const { lat, lng } = config.office.coordinates
  return template.replace('{lat}', lat.toFixed(6)).replace('{lng}', lng.toFixed(6))
}

const DATE_FORMATS: Record<Lang, Intl.DateTimeFormat> = {
  fa: new Intl.DateTimeFormat('fa-IR-u-ca-persian', {
    timeZone: 'Asia/Tehran',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }),
  en: new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Tehran',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }),
}

/** A Tehran day in the page's calendar: "۱۶ آذر ۱۴۰۵", "7 December 2026" (R21). */
export function formatDay(date: TehranDate, lang: Lang): string {
  return DATE_FORMATS[lang].format(new Date(instantOf(date)))
}

/** An office number in international form in the page's digits (R15: the abroad page). */
export function formatPhoneIntl(e164: string, lang: Lang): string {
  return digits(formatPhone(e164, 'en'), lang)
}
