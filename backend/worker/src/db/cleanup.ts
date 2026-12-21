// The clean-up deletes (R37; architecture section 4; ported from backend/src/db/cleanup.ts), as
// one batch: all or none. Counts only; never a row's content.
import type { D1Database } from '../bindings.js'

export interface CleanupCounts {
  bookings: number
  requests: number
  attempts: number
  sessions: number
}

/** Bookings that ended before `bookingCutoff`; requests closed before `requestCutoff`, or never
 *  closed and arrived before it (manager decision, 2026-12-08); attempts before `attemptCutoff`;
 *  sessions last seen at or before `idleCutoff`. */
export async function deleteExpired(
  db: D1Database,
  cutoffs: { booking: number; request: number; attempt: number; idle: number },
): Promise<CleanupCounts> {
  const [requests, bookings, attempts, sessions] = await db.batch([
    db
      .prepare(
        `DELETE FROM request
         WHERE (closed_at IS NOT NULL AND closed_at < ?1) OR (closed_at IS NULL AND created_at < ?1)`,
      )
      .bind(cutoffs.request),
    db.prepare('DELETE FROM booking WHERE ends_at < ?1').bind(cutoffs.booking),
    db.prepare('DELETE FROM attempt WHERE at < ?1').bind(cutoffs.attempt),
    db.prepare('DELETE FROM session WHERE last_seen_at <= ?1').bind(cutoffs.idle),
  ])
  return {
    bookings: bookings?.meta.changes ?? 0,
    requests: requests?.meta.changes ?? 0,
    attempts: attempts?.meta.changes ?? 0,
    sessions: sessions?.meta.changes ?? 0,
  }
}
