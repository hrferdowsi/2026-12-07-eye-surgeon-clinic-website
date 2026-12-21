// Rows for the Worker's data-layer tests, as backend/test/helpers/rows.ts makes them.
import { NAMES, PHONES } from '@clinic/shared/fixtures'
import type { NewBooking, NewRequest } from '../../src/db/index.js'

let n = 0

/** A web booking row with unique reference and view key; times in UTC seconds. */
export function bookingRow(startsAt: number, over: Partial<NewBooking> = {}): NewBooking {
  n += 1
  return {
    reference: String(10_000_000 + n),
    view_key: `view-key-${String(n).padStart(13, '0')}`,
    form_token: null,
    starts_at: startsAt,
    ends_at: startsAt + 15 * 60,
    name: NAMES.fa,
    phone: PHONES.mobile,
    is_child: 0,
    age: null,
    reason: 'strabismus',
    note: '',
    heard_from: null,
    lang: 'fa',
    source: 'web',
    created_at: startsAt - 86_400,
    ...over,
  }
}

/** A call request row with unique reference and view key. */
export function requestRow(createdAt: number, over: Partial<NewRequest> = {}): NewRequest {
  n += 1
  return {
    reference: String(20_000_000 + n),
    view_key: `req-key-${String(n).padStart(14, '0')}`,
    form_token: null,
    kind: 'call',
    cause: 'chosen',
    name: NAMES.fa,
    phone: PHONES.landline,
    email: null,
    country: null,
    country_other: null,
    reach_by: 'call',
    reason: 'strabismus',
    preferred_days: '',
    note: '',
    lang: 'fa',
    created_at: createdAt,
    ...over,
  }
}

/** Counts rows of a table in a test (the table name is one of these constants). */
export const COUNTS = {
  booking: "SELECT count(*) AS n FROM booking WHERE status = 'booked'",
  allBookings: 'SELECT count(*) AS n FROM booking',
  request: 'SELECT count(*) AS n FROM request',
  attempt: 'SELECT count(*) AS n FROM attempt',
  session: 'SELECT count(*) AS n FROM session',
} as const
