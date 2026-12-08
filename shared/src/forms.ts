// One rule set per form of openapi.yaml, each a function of the configuration. Both sides use
// these: the server to decide 422, web/ only for the limits it prints (maxlength and hints).
import type { SiteConfig } from './config.js'
import { countryCodes } from './countries.js'
import {
  Fields,
  LIMITS,
  formToken,
  many,
  one,
  type FormBody,
  type FormResult,
} from './form-fields.js'
import { cleanText, lengthOf, parsePhone, parseReference, type ParsedPhone } from './text.js'
import { isTehranDate } from './time.js'
import type { HeardFrom, Reason, Reference, TehranDate, Weekday } from './types.js'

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
  phone: ParsedPhone
  child: boolean
  age: number | null
  reason: Reason
  note: string
  heardFrom: HeardFrom | null
}

/** POST /booking/ (BookingForm). Under-age, ceilings, limits and `taken` are the diary's, not here. */
export function bookingForm(config: SiteConfig, body: FormBody): FormResult<BookingData> {
  const f = new Fields(body)
  const slot = f.slot()
  const name = f.name()
  const phone = f.phone(['mobile', 'foreign'])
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
    name: name ?? '',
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
  phone: ParsedPhone
  reason: Reason
  days: Weekday[]
  note: string
}

/** POST /request/ (RequestForm). Days that are not office days are dropped, not refused. */
export function requestForm(config: SiteConfig, body: FormBody): FormResult<RequestData> {
  const f = new Fields(body)
  const name = f.name()
  const phone = f.phone(['mobile', 'landline', 'foreign'])
  const reason = f.reason(config)
  const days = config.hours.days.filter((d) => many(body, 'days').includes(d))
  f.values.days = days
  const note = f.note()
  f.consent()
  return f.result(() => ({
    token: formToken(body),
    name: name ?? '',
    phone: phone ?? { e164: '', iranian: false, kind: 'mobile' },
    reason: reason ?? '',
    days,
    note: note ?? '',
  }))
}

export interface AbroadData {
  token: string | null
  name: string
  country: { code: string } | { other: string }
  reason: Reason
  via: 'call' | 'whatsapp' | 'email'
  phone: ParsedPhone | null
  email: string | null
  note: string
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

/** POST /abroad/request/ (AbroadForm). */
export function abroadForm(config: SiteConfig, body: FormBody): FormResult<AbroadData> {
  const f = new Fields(body)
  const ways = config.abroad.ways
  const name = f.name()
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
  let email: string | null = null
  if (ways.includes('email')) {
    const v = f.sized('email', 0, LIMITS.emailMax, via === 'email')
    if (v !== null && v !== '') email = EMAIL.test(v) ? v : f.fail('email', 'invalid')
  }
  const note = f.note()
  f.consent()
  return f.result(() => ({
    token: formToken(body),
    name: name ?? '',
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
export function checkForm(body: FormBody): FormResult<CheckData> {
  const f = new Fields(body)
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

export interface ClosureData {
  date: TehranDate
  /** Null for the whole day. */
  hours: { from: string; to: string } | null
  note: string
}

/** POST /staff/closures/ (ClosureForm). `today` is the Tehran day now, from the caller's clock. */
export function closureForm(body: FormBody, today: TehranDate): FormResult<ClosureData> {
  const f = new Fields(body)
  const dateRaw = f.digits('date')
  const date =
    dateRaw === ''
      ? f.fail('date', 'required')
      : isTehranDate(dateRaw) && dateRaw >= today
        ? dateRaw
        : f.fail('date', 'invalid')
  const span = f.choice('span', ['day', 'hours'] as const)
  let hours: ClosureData['hours'] = null
  if (span === 'hours') {
    const from = f.digits('from')
    const to = f.digits('to')
    const hhmm = /^([01]\d|2[0-3]):[0-5]\d$/
    if (from === '') f.fail('from', 'required')
    else if (!hhmm.test(from)) f.fail('from', 'invalid')
    if (to === '') f.fail('to', 'required')
    else if (!hhmm.test(to) || (hhmm.test(from) && to <= from)) f.fail('to', 'invalid')
    hours = { from, to }
  }
  const note = cleanText(one(body, 'note'))
  f.values.note = note
  if (lengthOf(note) > LIMITS.closureNoteMax) f.fail('note', 'too_long')
  return f.result(() => ({ date: date ?? '', hours, note }))
}
