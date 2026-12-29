// (cr-11, openapi.yaml Q18, R1a, BA-136, D56) The language of `/`: the one remembered, else the
// country's, else the browser's, else English. Pure: the Worker reads the request.
import type { SiteConfig } from './config.js'
import type { RootLanguage } from './cr11-types.js'
import type { Lang } from './types.js'

/** The primary languages of an Accept-Language header, most wanted first; `q=0` does not count. */
function wanted(header: string): string[] {
  return header
    .split(',')
    .map((entry, at) => {
      const [tag = '', ...params] = entry.split(';').map((s) => s.trim())
      const q = params.map((p) => /^q=([01](?:\.\d{0,3})?)$/i.exec(p)?.[1]).find((v) => v)
      return {
        lang: tag.split('-')[0]?.toLowerCase() ?? '',
        q: q === undefined ? 1 : Number(q),
        at,
      }
    })
    .filter((e) => e.lang !== '' && e.q > 0)
    .sort((a, b) => b.q - a.q || a.at - b.at)
    .map((e) => e.lang)
}

/** `country` is Cloudflare's: `XX`, `T1`, none and any country in no list go to the browser. */
export function rootLanguage(config: Pick<SiteConfig, 'first_language'>): RootLanguage {
  const { countries, elsewhere } = config.first_language
  return ({ remembered, country, acceptLanguage }): Lang => {
    if (remembered !== null) return remembered
    for (const lang of ['fa', 'tg', 'ar'] as const) {
      if (country !== null && countries[lang].includes(country)) return lang
    }
    if (elsewhere === 'browser') {
      const langs = wanted(acceptLanguage ?? '')
      if (langs.includes('fa')) return 'fa'
      const first = langs.find((l) => l === 'tg' || l === 'ar')
      if (first === 'tg' || first === 'ar') return first
    }
    return 'en'
  }
}
