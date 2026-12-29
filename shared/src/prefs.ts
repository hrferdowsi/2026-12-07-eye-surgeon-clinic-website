// (cr-11, openapi.yaml Q19, R1b, BA-137, D57) The value of `__Host-prefs`: `1.<lang>[.<country>]`,
// `-` for no language. Only what the visitor chose; never a date or a number. The cookie's name,
// attributes and header are the Worker's.
import { phoneCountries } from './calling-codes.js'
import type { SiteConfig } from './config.js'
import type { ReadPrefs, WritePrefs } from './cr11-types.js'
import { ALL_LANGS } from './types.js'

const VERSION = '1'

/** The reader and the writer for the countries of the phone field. Iran, the default, and `other`
 *  are never kept. */
export function prefsOf(config: SiteConfig): { read: ReadPrefs; write: WritePrefs } {
  const known = new Set(phoneCountries(config).filter((c) => c !== 'IR'))
  const countryOf = (value: string | null | undefined): string | null =>
    value != null && known.has(value) ? value : null
  return {
    read: (cookie) => {
      const m = /^([A-Za-z0-9]{1,2})\.([a-z-]{1,2})(?:\.([A-Za-z]{1,2}))?$/.exec(cookie ?? '')
      if (m?.[1] !== VERSION) return { lang: null, country: null }
      return { lang: ALL_LANGS.find((l) => l === m[2]) ?? null, country: countryOf(m[3]) }
    },
    write: (prefs) => {
      const country = countryOf(prefs.country)
      if (prefs.lang === null && country === null) return null
      return [VERSION, prefs.lang ?? '-', ...(country === null ? [] : [country])].join('.')
    },
  }
}
