// Database rows to the staff view models (contracts/shared-types.ts BookingRowVM, RequestRowVM).
import type { BookingRowVM, RequestRowVM, TehranDate, Weekday } from '@clinic/shared/core'
import type { BookingRow, RequestRow } from '../db/rows-types.js'
import { instantAt } from './grid.js'

const WEEKDAYS: readonly Weekday[] = ['sat', 'sun', 'mon', 'tue', 'wed', 'thu', 'fri']

/** A number outside Iran marks a patient abroad, as on the ticket; no number is not abroad
 *  (bug cr-8-sit5-functional-2). */
export const isAbroad = (e164: string): boolean => e164 !== '' && !e164.startsWith('+98')

export function bookingRowVM(b: BookingRow): BookingRowVM {
  return {
    id: b.id,
    reference: b.reference,
    startsAt: instantAt(b.starts_at),
    endsAt: instantAt(b.ends_at),
    status: b.status,
    confirmed: b.confirmed_at !== null,
    cancelledBy: b.cancelled_by,
    name: b.name,
    phone: b.phone,
    abroad: isAbroad(b.phone),
    child: b.is_child === 1,
    age: b.age,
    reason: b.reason,
    note: b.note,
    lang: b.lang,
    source: b.source,
    heardFrom: b.heard_from,
  }
}

function countryOf(r: RequestRow): RequestRowVM['country'] {
  if (r.country === null) return null
  if (r.country === 'other') return { other: r.country_other ?? '' }
  return { code: r.country }
}

export function requestRowVM(r: RequestRow, promiseDay: TehranDate | null): RequestRowVM {
  return {
    id: r.id,
    reference: r.reference,
    kind: r.kind,
    status: r.status,
    cause: r.cause,
    name: r.name,
    phone: r.phone,
    email: r.email,
    country: countryOf(r),
    via: r.reach_by,
    reason: r.reason,
    preferredDays: WEEKDAYS.filter((d) => r.preferred_days.split(',').includes(d)),
    note: r.note,
    lang: r.lang,
    abroad: r.kind === 'abroad',
    createdAt: instantAt(r.created_at),
    promiseDay,
    bookingId: r.booking_id,
  }
}
