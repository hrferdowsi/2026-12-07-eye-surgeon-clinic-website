// The staff forms that carry a patient's details (openapi.yaml StaffBookingForm, StaffEditForm).
// No consent tick and any Iranian number, a landline included (R34).
import type { SiteConfig } from './config.js'
import type { NameVM } from './cr11-types.js'
import { Fields, one, type FormBody, type FormResult } from './form-fields.js'
import { phoneRules } from './phones.js'
import type { ParsedPhone } from './text.js'
import type { Reason } from './types.js'

export interface StaffBookingData {
  slot: string
  name: string
  /** (cr-11, Q1) Null for a page from before cr-11, and with a record chosen. */
  person: NameVM | null
  phone: ParsedPhone
  child: boolean
  age: number | null
  reason: Reason
  note: string
  requestId: number | null
}

/** `recordChosen` (cr-11, Q16): the visit takes the record's name and phone, so those sent beside
 *  it are not read; `name` and `phone.e164` are then '' and the server fills them. */
export function staffBookingForm(
  config: SiteConfig,
  body: FormBody,
  recordChosen = false,
): FormResult<StaffBookingData> {
  const f = new Fields(body, phoneRules(config))
  const slot = f.slot()
  const who = recordChosen ? null : f.person()
  const phone = recordChosen ? null : f.phone(['mobile', 'landline', 'foreign'])
  const child = f.child()
  const reason = f.reason(config)
  const note = f.note()
  const id = one(body, 'request_id')
  const requestId = /^[1-9]\d{0,15}$/.test(id) ? Number(id) : null
  return f.result(() => ({
    slot: slot ?? '',
    name: who?.name ?? '',
    person: who?.person ?? null,
    phone: phone ?? { e164: '', iranian: false, kind: 'mobile' },
    child: child?.child ?? false,
    age: child?.age ?? null,
    reason: reason ?? '',
    note: note ?? '',
    requestId,
  }))
}

export interface StaffEditData {
  name: string
  person: NameVM | null
  /** Null only for a request that keeps an email and was sent with an empty phone. */
  phone: ParsedPhone | null
  /** Bookings only; null for a request. */
  child: { child: boolean; age: number | null } | null
  note: string
}

/** `target`: what is edited; `hasEmail`: the request has an email, so the phone may be empty. */
export function staffEditForm(
  body: FormBody,
  target: 'booking' | 'request',
  hasEmail: boolean,
  config?: SiteConfig,
): FormResult<StaffEditData> {
  const f = new Fields(body, config && phoneRules(config))
  const who = f.person()
  const phone = f.phone(['mobile', 'landline', 'foreign'], !(target === 'request' && hasEmail))
  const child = target === 'booking' ? f.child() : null
  const note = f.note()
  return f.result(() => ({
    name: who?.name ?? '',
    person: who?.person ?? null,
    phone: phone ?? null,
    child,
    note: note ?? '',
  }))
}
