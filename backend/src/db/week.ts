// Queries for the weekly counts (R35; openapi.yaml /staff/week/). Ranges are [from, to) in UTC
// seconds. Bookings use `booking_created` (source, created_at) through the IN list; requests use
// `request_created`. Cancellations have no index on `cancelled_at`: at under 10 bookings a day,
// kept for the retention period, the scan is a few thousand rows once per staff page view.
import type { AllLang, HeardFrom } from '@clinic/shared'
import type { Db } from './open.js'
import { perConnection } from './statements.js'

export interface WeekBooking {
  source: 'web' | 'staff'
  is_child: 0 | 1
  reason: string
  /** Checked against the fixed list when the booking was made (shared forms.ts). */
  heard_from: HeardFrom | null
  lang: AllLang
  phone: string
}

export interface WeekRequest {
  kind: 'call' | 'abroad'
  cause: 'chosen' | 'none_free' | 'paused'
  status: 'new' | 'called' | 'closed'
  reason: string
  lang: AllLang
  country: string | null
  country_other: string | null
}

type Range = { from: number; to: number }

const queries = perConnection((db: Db) => ({
  bookingsMade: db.prepare<Range, WeekBooking>(
    `SELECT source, is_child, reason, heard_from, lang, phone FROM booking
     WHERE source IN ('web', 'staff') AND created_at >= @from AND created_at < @to`,
  ),
  cancelled: db.prepare<Range, { n: number }>(
    `SELECT count(*) AS n FROM booking
     WHERE status = 'cancelled' AND cancelled_at >= @from AND cancelled_at < @to`,
  ),
  requestsMade: db.prepare<Range, WeekRequest>(
    `SELECT kind, cause, status, reason, lang, country, country_other FROM request
     WHERE created_at >= @from AND created_at < @to`,
  ),
}))

export function bookingsMadeBetween(db: Db, from: number, to: number): WeekBooking[] {
  return queries(db).bookingsMade.all({ from, to })
}

export function cancellationsBetween(db: Db, from: number, to: number): number {
  return queries(db).cancelled.get({ from, to })?.n ?? 0
}

export function requestsMadeBetween(db: Db, from: number, to: number): WeekRequest[] {
  return queries(db).requestsMade.all({ from, to })
}
