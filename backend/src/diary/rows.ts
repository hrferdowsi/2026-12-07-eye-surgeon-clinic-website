// Database rows to the staff view models (contracts/shared-types.ts BookingRowVM, RequestRowVM).
import {
  splitPhone,
  type BookingRowVM,
  type RequestRowVM,
  type TehranDate,
  type Weekday,
} from '@clinic/shared/core'
import type { BookingRow, RequestRow } from '../db/rows-types.js'
import { instantAt } from './grid.js'

const WEEKDAYS: readonly Weekday[] = ['sat', 'sun', 'mon', 'tue', 'wed', 'thu', 'fri']

/** A number outside Iran marks a patient abroad, as on the ticket; no number is not abroad
 *  (bug cr-8-sit5-functional-2). */
export const isAbroad = (e164: string): boolean => e164 !== '' && !e164.startsWith('+98')

/** (cr-11, Q1, Q2) The split name, the mark on it and the code of the number, from a database
 *  that has the columns. A row written before them keeps only `name`; a number stored without a
 *  code takes it from splitPhone. */
function cr11Of(
  r: BookingRow | RequestRow,
): Pick<BookingRowVM, 'person' | 'nameCheck' | 'phoneCc'> {
  const cc = r.phone_cc === undefined ? undefined : (r.phone_cc ?? splitPhone(r.phone ?? '')?.cc)
  return {
    ...(r.first_name === undefined || r.first_name === ''
      ? {}
      : {
          person: {
            first: r.first_name,
            last: r.last_name ?? '',
            firstEn: r.first_name_en ?? '',
            lastEn: r.last_name_en ?? '',
          },
        }),
    ...(r.name_check === undefined ? {} : { nameCheck: r.name_check === 1 }),
    ...(cc === undefined ? {} : { phoneCc: cc }),
  }
}

export function bookingRowVM(b: BookingRow): BookingRowVM {
  return {
    ...cr11Of(b),
    ...(b.email === undefined || b.email === null ? {} : { email: b.email }),
    // (Q22) Who is counted: marked, booked and not arrived. The Node server reads no mark.
    ...(b.closure_id === undefined
      ? {}
      : {
          mustChange:
            b.closure_id !== null && b.status === 'booked' && (b.visit_state ?? null) === null,
        }),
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
    ...cr11Of(r),
    // (cr-11, Q5) Null reads as the doctor.
    ...(r.whom === undefined || r.kind !== 'call' ? {} : { whom: r.whom ?? 'doctor' }),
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
