// (cr-11-71, R11, BA-153) The one figure of the about page: "more than {years} years" in medicine,
// from `doctor.medicine_since`. The start year itself is written nowhere.
import type { SiteConfig } from './config.js'
import type { Lang } from './types.js'

/** The build's year less the start year less one, rounded down to a multiple of five. */
export function yearsInMedicine(config: SiteConfig, buildYear: number): number {
  const years = buildYear - config.doctor.medicine_since - 1
  return Math.floor(years / 5) * 5
}

const PERSIAN_ZERO = 0x06f0

/** `text` with every `{years}` replaced by the figure, in Persian digits on Persian pages. */
export function withYears(text: string, config: SiteConfig, lang: Lang, buildYear: number): string {
  const latin = String(yearsInMedicine(config, buildYear))
  const figure =
    lang === 'fa'
      ? latin.replace(/\d/g, (d) => String.fromCharCode(PERSIAN_ZERO + Number(d)))
      : latin
  return text.replaceAll('{years}', figure)
}
