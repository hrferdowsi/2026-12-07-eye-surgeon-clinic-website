// The clean-up (R37; architecture sections 4 and 7; ported from backend/src/jobs/cleanup.ts), run by
// the Cron Trigger: bookings `retention_months` after their end, requests that long after closing
// (or after arrival when never closed), attempts older than a day and sessions idle past their
// role's limit or older than 12 hours (R55), in one batch (db/cleanup.ts). Counts only.
import type { SiteConfig } from '@clinic/shared/core'
import { MAX_SECONDS, PATIENT_IDLE_SECONDS, STAFF_IDLE_SECONDS } from './auth/sessions.js'
import type { D1Database } from './bindings.js'
import { deleteExpired, type CleanupCounts } from './db/index.js'
import { KEEP_SECONDS } from './limits.js'

/** The instant `months` calendar months before `at` (UTC seconds); the day is kept, or the last
 *  day of a shorter month. The Node server's monthsBefore; a test compares the two. */
export function monthsBefore(at: number, months: number): number {
  const d = new Date(at * 1000)
  const day = d.getUTCDate()
  d.setUTCDate(1)
  d.setUTCMonth(d.getUTCMonth() - months)
  const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate()
  d.setUTCDate(Math.min(day, last))
  return Math.floor(d.getTime() / 1000)
}

export function cleanup(db: D1Database, config: SiteConfig, now: number): Promise<CleanupCounts> {
  const cutoff = monthsBefore(now, config.booking.retention_months)
  return deleteExpired(db, {
    booking: cutoff,
    request: cutoff,
    attempt: now - KEEP_SECONDS,
    staffIdle: now - STAFF_IDLE_SECONDS,
    patientIdle: now - PATIENT_IDLE_SECONDS,
    started: now - MAX_SECONDS,
    now,
  })
}
