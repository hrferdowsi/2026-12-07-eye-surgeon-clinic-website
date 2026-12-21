// (cr-7-T14; standards 13f, "Locale data") The Tajik words the renderer used to take from Intl at
// render time: weekday and Gregorian month names, the order of a day's date, country names and
// the order of the country list. The Worker's runtime has no ICU data for `tg` (Intl falls back to
// en-US there), so the static build computes them in Node, which has full ICU, and writes them
// into web-render.json; createRendererFrom installs them, and the Node server and the Worker
// render from the same data. Where nothing is installed (the static build, tests that call a
// formatter directly, an older web-render.json) they are computed from Intl here, once, by the
// same function the build uses. Persian, English and Arabic stay on Intl. This file loads no
// `node:` module.
import { COUNTRY_CODES } from '@clinic/shared/core'

/** The Tajik dates' locale (format.ts DATE_LOCALE.tg). */
export const TG_DATE_LOCALE = 'tg-u-ca-gregory-nu-latn'

export interface TgWords {
  /** Long weekday names as a full date gives them, Sunday first (Date#getUTCDay order). */
  weekdays: string[]
  /** Long Gregorian month names as a full date gives them, January first. */
  months: string[]
  /** A day's date (format.ts formatDay) with `{day}`, `{month}` and `{year}` for its parts. */
  dayPattern: string
  /** Region names by ISO 3166 code: every code the abroad form may offer, and the office's. */
  countries: Record<string, string>
  /** `COUNTRY_CODES` in the order of their Tajik names (Intl.Collator('tg')). */
  countryOrder: string[]
}

/** The words from this runtime's Intl. Right only where Intl has Tajik data: Node at build time
 *  (assertTajikIcu), or Node rendering with nothing installed. `extraCodes` adds region codes
 *  outside COUNTRY_CODES (the office's country). */
export function tgWordsFromIntl(extraCodes: readonly string[] = []): TgWords {
  // Weekdays and months as the full date (format-time.ts) gives them: read with its options.
  const full = new Intl.DateTimeFormat(TG_DATE_LOCALE, {
    timeZone: 'UTC',
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  })
  const partOf = (date: Date, type: Intl.DateTimeFormatPartTypes) =>
    full.formatToParts(date).find((p) => p.type === type)?.value ?? ''
  // 2026-01-04 is a Sunday.
  const weekdays = [0, 1, 2, 3, 4, 5, 6].map((d) =>
    partOf(new Date(Date.UTC(2026, 0, 4 + d, 12)), 'weekday'),
  )
  const day = new Intl.DateTimeFormat(TG_DATE_LOCALE, {
    timeZone: 'UTC',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  })
  const months: string[] = []
  for (let m = 0; m < 12; m++) {
    const date = new Date(Date.UTC(2026, m, 15, 12))
    const name = partOf(date, 'month')
    const dayName = day.formatToParts(date).find((p) => p.type === 'month')?.value ?? ''
    // formatDay reads the month from the same table: refuse a locale where the two differ.
    if (name !== dayName)
      throw new Error(`tg month ${String(m + 1)}: "${name}" and "${dayName}" differ`)
    months.push(name)
  }
  const dayPattern = day
    .formatToParts(new Date(Date.UTC(2026, 0, 15, 12)))
    .map((p) =>
      p.type === 'day' || p.type === 'month' || p.type === 'year' ? `{${p.type}}` : p.value,
    )
    .join('')
  const regions = new Intl.DisplayNames(['tg'], { type: 'region' })
  const codes = [...new Set([...COUNTRY_CODES, ...extraCodes])]
  const countries = Object.fromEntries(codes.map((code) => [code, regions.of(code) ?? code]))
  const collator = new Intl.Collator('tg')
  const countryOrder = [...COUNTRY_CODES].sort((a, b) =>
    collator.compare(countries[a] ?? a, countries[b] ?? b),
  )
  return { weekdays, months, dayPattern, countries, countryOrder }
}

/** The build refuses to write English for Tajik: Intl here must really have Tajik dates and
 *  names. (Collation is not checked: ICU has no Tajik tailoring, so even Node's
 *  Intl.Collator('tg') resolves to the default locale and sorts in the root order.) */
export function assertTajikIcu(): void {
  const resolved = [
    new Intl.DateTimeFormat(TG_DATE_LOCALE).resolvedOptions().locale,
    new Intl.DisplayNames(['tg'], { type: 'region' }).resolvedOptions().locale,
  ]
  if (!resolved.every((l) => l === 'tg' || l.startsWith('tg-')))
    throw new Error(`this Node has no ICU data for Tajik (resolved ${resolved.join(', ')})`)
}

let installed: TgWords | undefined

/** createRendererFrom installs the words of its web-render.json. */
export function installTgWords(words: TgWords | undefined): void {
  if (words !== undefined) installed = words
}

/** The installed words, or (nothing installed) this runtime's Intl words, computed once. */
export function tgWords(): TgWords {
  installed ??= tgWordsFromIntl()
  return installed
}

/** Gregorian day, month (1-12), year, hour and minute in Tehran with Latin digits, from en-US,
 *  which every runtime has; their forms are the Tajik ones (day and year numeric, hour and minute
 *  two digits, 0-23), which the tests compare with Node's Tajik Intl. */
const numbers = new Intl.DateTimeFormat('en-US-u-ca-gregory-nu-latn', {
  timeZone: 'Asia/Tehran',
  day: 'numeric',
  month: 'numeric',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
})

export interface TgParts {
  weekday: string
  day: string
  month: string
  year: string
  hour: string
  minute: string
}

/** An instant's parts in Tajik words, Tehran time: what Intl.DateTimeFormat(TG_DATE_LOCALE)
 *  gives with full ICU. */
export function tgParts(date: Date): TgParts {
  const n: Record<string, string> = {}
  for (const p of numbers.formatToParts(date)) n[p.type] = p.value
  const year = Number(n.year)
  const month = Number(n.month)
  const words = tgWords()
  return {
    weekday: words.weekdays[new Date(Date.UTC(year, month - 1, Number(n.day))).getUTCDay()] ?? '',
    day: n.day ?? '',
    month: words.months[month - 1] ?? '',
    year: n.year ?? '',
    hour: n.hour ?? '',
    minute: n.minute ?? '',
  }
}

/** A Tehran day as format.ts formatDay writes it on Tajik pages: "16 Декабр 2026". */
export function tgDay(date: Date): string {
  const p = tgParts(date)
  return tgWords()
    .dayPattern.replace('{day}', p.day)
    .replace('{month}', p.month)
    .replace('{year}', p.year)
}

/** A region's Tajik name; the code itself where the data has none, as Intl.DisplayNames does. */
export function tgCountryName(code: string): string {
  return tgWords().countries[code] ?? code
}

/** Codes in the order of their Tajik names; a code outside the data goes last, in given order. */
export function sortByTgName(codes: readonly string[]): string[] {
  const rank = new Map(tgWords().countryOrder.map((code, i) => [code, i]))
  const at = (code: string) => rank.get(code) ?? Number.MAX_SAFE_INTEGER
  return [...codes].sort((a, b) => at(a) - at(b))
}
