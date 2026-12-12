// Configured values written as tokens in content (contracts/content-and-config.md section 1,
// Body; R17): the text can never disagree with the configuration. An unset (class 3) value is
// null, and the paragraph or list item holding it is left out (prune.ts).
import type { Lang, SiteConfig } from '@clinic/shared'
import { digits, hoursLine } from '../format.js'
import { dict } from '../i18n/index.js'
import { coreLang } from '../i18n/langs.js'

export const TOKEN_NAMES = [
  'retention_months',
  'office_phone',
  'office_hours',
  'request_promise',
  'abroad_answer',
  'minimum_age',
  'visit_fee',
  'insurers',
  'maintainer',
] as const

export type TokenName = (typeof TOKEN_NAMES)[number]

export type TokenValue = { kind: 'text'; text: string } | { kind: 'phone'; e164: string }

const text = (value: string): TokenValue => ({ kind: 'text', text: value })

/** The value a token stands for on a page in `lang`; null when the configuration leaves it unset. */
export function tokenValue(name: TokenName, config: SiteConfig, lang: Lang): TokenValue | null {
  switch (name) {
    case 'retention_months':
      return text(digits(String(config.booking.retention_months), lang))
    case 'minimum_age':
      return config.booking.minimum_age === null
        ? null
        : text(digits(String(config.booking.minimum_age), lang))
    case 'office_phone':
      return { kind: 'phone', e164: config.office.phone }
    case 'office_hours':
      return text(hoursLine(config, lang))
    case 'request_promise':
      // Persian and English only (contract cr-2: the call request is not offered in ar or tg).
      return text(config.booking.request_promise[coreLang(lang)])
    case 'abroad_answer':
      return text(config.booking.abroad_answer[lang])
    case 'visit_fee':
      return config.office.visit_fee === null ? null : text(config.office.visit_fee[lang])
    case 'maintainer':
      return config.office.maintainer === null ? null : text(config.office.maintainer[lang])
    case 'insurers':
      return config.office.insurers === null
        ? null
        : text(config.office.insurers.map((i) => i[lang]).join(dict(lang).listSep))
  }
}
