// (cr-11-T87, cr-11-80; R11, BA-153) How many years in medicine the about page and its description
// say: the build's year less the configured year less one, rounded down to a multiple of five (45
// in 2026, 50 from 2030). The configured year itself is written on no page, so only the figure
// leaves this file.
import { tehranDate, toInstant, type Lang, type SiteConfig } from '@clinic/shared/core'
import { now } from '../clock.js'
import { digits } from '../format.js'

/** The figure in the page's digits. */
export function yearsInMedicine(config: SiteConfig, lang: Lang): string {
  const year = Number(tehranDate(toInstant(now())).slice(0, 4))
  const years = Math.floor((year - config.doctor.medicine_since - 1) / 5) * 5
  return digits(String(years), lang)
}
