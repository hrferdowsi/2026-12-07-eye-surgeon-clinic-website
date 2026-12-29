// The clean-up deletes (R37; architecture section 4; ported from backend/src/db/cleanup.ts), as
// one batch: all or none. Counts only; never a row's content.
import type { D1Database } from '../bindings.js'
import { endSessionsStatements } from './staff.js'
import { BOOKING_DEPENDENTS, bookingDependents } from './staff-records.js'

export interface CleanupCounts {
  bookings: number
  requests: number
  attempts: number
  sessions: number
}

/** Bookings not linked to a record (cr-8) that ended before `bookingCutoff`; requests closed before `requestCutoff`, or never
 *  closed and arrived before it (manager decision, 2026-12-08); attempts before `attemptCutoff`;
 *  sessions last seen at or before their role's idle cutoff, or started at or before `started`
 *  (R55: 2 hours idle for staff, 30 minutes for patients, 12 hours in all). */
export async function deleteExpired(
  db: D1Database,
  cutoffs: {
    booking: number
    request: number
    attempt: number
    staffIdle: number
    patientIdle: number
    started: number
    /** When the clean-up runs: the time of the `act_end` lines of the sessions it ends. */
    now: number
  },
): Promise<CleanupCounts> {
  const expired = 'SELECT id FROM booking WHERE ends_at < ?1 AND patient_id IS NULL'
  const results = await db.batch([
    // (bug cr-8-sit6-regression-4) What references an expired booking goes first, in the
    // same batch, or one fee mark would stop the whole clean-up.
    ...bookingDependents(db, expired, cutoffs.booking),
    db
      .prepare(
        `DELETE FROM request
         WHERE (closed_at IS NOT NULL AND closed_at < ?1) OR (closed_at IS NULL AND created_at < ?1)`,
      )
      .bind(cutoffs.request),
    // (cr-8-T12, R37 as changed, R64) A booking linked to a record is a visit and is kept.
    db
      .prepare('DELETE FROM booking WHERE ends_at < ?1 AND patient_id IS NULL')
      .bind(cutoffs.booking),
    db.prepare('DELETE FROM attempt WHERE at < ?1').bind(cutoffs.attempt),
    ...endSessionsStatements(
      db,
      cutoffs.now,
      `last_seen_at <= ?1 OR created_at <= ?3
       OR (last_seen_at <= ?2 AND account_id IN (SELECT id FROM login WHERE role = 'patient'))`,
      cutoffs.staffIdle,
      cutoffs.patientIdle,
      cutoffs.started,
    ),
  ])
  const [requests, bookings, attempts, , sessions] = results.slice(BOOKING_DEPENDENTS)
  return {
    bookings: bookings?.meta.changes ?? 0,
    requests: requests?.meta.changes ?? 0,
    attempts: attempts?.meta.changes ?? 0,
    sessions: sessions?.meta.changes ?? 0,
  }
}
