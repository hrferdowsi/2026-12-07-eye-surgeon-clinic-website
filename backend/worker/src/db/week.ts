// Queries for the weekly counts (R35; openapi.yaml /staff/week/; ported from
// backend/src/db/week.ts). Ranges are [from, to) in UTC seconds.
import type { AllLang, HeardFrom } from '@clinic/shared/core'
import type { D1Database } from '../bindings.js'
import { all, first } from './run.js'

export interface WeekBooking {
  source: 'web' | 'staff'
  is_child: 0 | 1
  reason: string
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

export function bookingsMadeBetween(
  db: D1Database,
  from: number,
  to: number,
): Promise<WeekBooking[]> {
  return all<WeekBooking>(
    db,
    `SELECT source, is_child, reason, heard_from, lang, phone FROM booking
     WHERE source IN ('web', 'staff') AND created_at >= ?1 AND created_at < ?2`,
    from,
    to,
  )
}

export async function cancellationsBetween(
  db: D1Database,
  from: number,
  to: number,
): Promise<number> {
  const row = await first<{ n: number }>(
    db,
    `SELECT count(*) AS n FROM booking
     WHERE status = 'cancelled' AND cancelled_at >= ?1 AND cancelled_at < ?2`,
    from,
    to,
  )
  return row?.n ?? 0
}

export function requestsMadeBetween(
  db: D1Database,
  from: number,
  to: number,
): Promise<WeekRequest[]> {
  return all<WeekRequest>(
    db,
    `SELECT kind, cause, status, reason, lang, country, country_other FROM request
     WHERE created_at >= ?1 AND created_at < ?2`,
    from,
    to,
  )
}
