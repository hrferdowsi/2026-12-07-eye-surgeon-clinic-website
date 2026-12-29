// Configured values written as tokens in content (contracts/content-and-config.md section 1,
// Body; R17): the text can never disagree with the configuration. An unset (class 3) value is
// null, and the paragraph or list item holding it is left out (prune.ts).
import type { Lang, SiteConfig } from '@clinic/shared/core'
import { digits, formatPhone, formatPhoneIntl, hoursLine } from '../format.js'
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
  // (cr-4-T15, R15b; contract "Content tokens (cr-4)") His practice in Dushanbe.
  'dushanbe_place',
  'dushanbe_address',
  'dushanbe_phone',
  'dushanbe_days',
] as const

export type TokenName = (typeof TOKEN_NAMES)[number]

/** A phone with `international` is always written in international form (the Dushanbe place's
 *  number, R15b): on Persian pages in Persian digits, never the national form. */
export type TokenValue =
  { kind: 'text'; text: string } | { kind: 'phone'; e164: string; international?: true }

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
    case 'dushanbe_place':
      return config.dushanbe.place === null ? null : text(config.dushanbe.place[lang])
    case 'dushanbe_address':
      return text(config.dushanbe.address[lang])
    case 'dushanbe_phone':
      return { kind: 'phone', e164: config.dushanbe.phone, international: true }
    case 'dushanbe_days':
      return config.dushanbe.days === null ? null : text(config.dushanbe.days[lang])
  }
}

/** A phone token as the page writes it. `formatPhone` already gives the international form on
 *  English, Arabic and Tajik pages. */
export function shownPhone(
  value: TokenValue & { kind: 'phone' },
  lang: Lang,
  international = false,
): string {
  return international || value.international === true
    ? formatPhoneIntl(value.e164, lang)
    : formatPhone(value.e164, lang)
}
