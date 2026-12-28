// One rule set per form of openapi.yaml, each a function of the configuration. Both sides use
// these: the server to decide 422, web/ only for the limits it prints (maxlength and hints).
import type { SiteConfig } from './config.js'
import { countryCodes } from './countries.js'
import type { NameVM, Whom } from './cr11-types.js'
import {
  Fields,
  LIMITS,
  formToken,
  many,
  one,
  type FormBody,
  type FormResult,
} from './form-fields.js'
import { phoneRules } from './phones.js'
import { parsePhone, parseReference, type ParsedPhone } from './text.js'
import type { HeardFrom, Reason, Reference, Weekday } from './types.js'

export { closureForm, openingForm, type ClosureData, type OpeningData } from './days-forms.js'
export {
  LIMITS,
  formToken,
  many,
  one,
  trapFilled,
  type FormBody,
  type FormResult,
} from './form-fields.js'

const HEARD_FROM: readonly HeardFrom[] = [
  'acquaintance',
  'doctor',
  'search',
  'hospital',
  'booking-site',
  'instagram',
  'map',
  'other',
]

export interface BookingData {
  token: string | null
  slot: string
  name: string
  /** (cr-11, Q1) Null for a page from before cr-11, which sends one `name`. */
  person: NameVM | null
  phone: ParsedPhone
  /** (cr-11, Q4) */
  email: string | null
  child: boolean
  age: number | null
  reason: Reason
  note: string
  heardFrom: HeardFrom | null
}

/** POST /booking/ (BookingForm). Under-age, ceilings, limits and `taken` are the diary's, not here. */
export function bookingForm(config: SiteConfig, body: FormBody): FormResult<BookingData> {
  const f = new Fields(body, phoneRules(config))
  const slot = f.slot()
  const who = f.person()
  const phone = f.phone(['mobile', 'foreign'])
  const email = f.email()
  const child = f.child()
  const reason = f.reason(config)
  const note = f.note()
  const source = one(body, 'source')
  const heardFrom = HEARD_FROM.find((h) => h === source) ?? null
  if (heardFrom) f.values.source = heardFrom
  f.consent()
  return f.result(() => ({
    token: formToken(body),
    slot: slot ?? '',
    name: who?.name ?? '',
    person: who?.person ?? null,
    email: email ?? null,
    phone: phone ?? { e164: '', iranian: false, kind: 'mobile' },
    child: child?.child ?? false,
    age: child?.age ?? null,
    reason: reason ?? '',
    note: note ?? '',
    heardFrom,
  }))
}

export interface RequestData {
  token: string | null
  name: string
  person: NameVM | null
  phone: ParsedPhone
  email: string | null
  /** (cr-11, R23) With `optometrist` the reason is `routine`. */
  whom: Whom
  reason: Reason
  days: Weekday[]
  note: string
}

/** POST /request/ (RequestForm). Days that are not office days are dropped, not refused. */
export function requestForm(config: SiteConfig, body: FormBody): FormResult<RequestData> {
  const f = new Fields(body, phoneRules(config))
  const who = f.person()
  const phone = f.phone(['mobile', 'landline', 'foreign'])
  const email = f.email()
  const whom: Whom = one(body, 'whom') === 'optometrist' ? 'optometrist' : 'doctor'
  if (f.sent('whom')) f.values.whom = whom
  const reason = whom === 'optometrist' ? 'routine' : f.reason(config)
  const days = config.hours.days.filter((d) => many(body, 'days').includes(d))
  f.values.days = days
  const note = f.note()
  f.consent()
  return f.result(() => ({
    token: formToken(body),
    name: who?.name ?? '',
    person: who?.person ?? null,
    email: email ?? null,
    whom,
    phone: phone ?? { e164: '', iranian: false, kind: 'mobile' },
    reason: reason ?? '',
    days,
    note: note ?? '',
  }))
}

export interface AbroadData {
  token: string | null
  name: string
  person: NameVM | null
  country: { code: string } | { other: string }
  reason: Reason
  via: 'call' | 'whatsapp' | 'email'
  phone: ParsedPhone | null
  email: string | null
  note: string
}

/** POST /abroad/request/ (AbroadForm). */
export function abroadForm(config: SiteConfig, body: FormBody): FormResult<AbroadData> {
  const f = new Fields(body, phoneRules(config))
  const ways = config.abroad.ways
  const who = f.person()
  const code = f.choice('country', [...countryCodes(config), 'other'])
  const other =
    code === 'other'
      ? f.sized('country_other', LIMITS.countryOtherMin, LIMITS.countryOtherMax, true)
      : null
  const reason = f.reason(config)
  const [onlyWay] = ways
  const via =
    ways.length === 1 && one(body, 'via') === '' && onlyWay ? onlyWay : f.choice('via', ways)
  const phone = f.phone(['mobile', 'foreign'], via !== 'email')
  const email = ways.includes('email') ? (f.email(via === 'email') ?? null) : null
  const note = f.note()
  f.consent()
  return f.result(() => ({
    token: formToken(body),
    name: who?.name ?? '',
    person: who?.person ?? null,
    country: code === 'other' ? { other: other ?? '' } : { code: code ?? '' },
    reason: reason ?? '',
    via: via ?? 'call',
    phone: phone ?? null,
    email,
    note: note ?? '',
  }))
}

export interface CheckData {
  ref: Reference
  phone: ParsedPhone
  /** POST /check/cancel/ only: `confirm=yes` was sent. */
  confirm: boolean
}

/** POST /check/ and /check/cancel/ (CheckForm, CancelForm). */
export function checkForm(body: FormBody, config?: SiteConfig): FormResult<CheckData> {
  const f = new Fields(body, config && phoneRules(config))
  const raw = f.text('ref')
  const ref =
    raw === '' ? f.fail('ref', 'required') : (parseReference(raw) ?? f.fail('ref', 'invalid'))
  const phone = f.phone(['mobile', 'landline', 'foreign'])
  return f.result(() => ({
    ref: ref ?? '',
    phone: phone ?? { e164: '', iranian: false, kind: 'mobile' },
    confirm: one(body, 'confirm') === 'yes',
  }))
}

export type FindQuery = { kind: 'ref'; ref: Reference } | { kind: 'phone'; phone: ParsedPhone }

/** POST /staff/find/: an 8-digit reference or a phone number, any digit form. */
export function findForm(body: FormBody): FormResult<FindQuery> {
  const f = new Fields(body)
  const q = f.sized('q', 1, LIMITS.findMax, true)
  let query: FindQuery | null = null
  if (q !== null) {
    const ref = parseReference(q)
    const phone = parsePhone(q)
    if (ref !== null) query = { kind: 'ref', ref }
    else if (phone !== null) query = { kind: 'phone', phone }
    else f.fail('q', 'invalid')
  }
  return f.result(() => query ?? { kind: 'ref', ref: '' })
}
