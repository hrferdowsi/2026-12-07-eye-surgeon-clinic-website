// The clean-up deletes (R37; architecture section 4): records past the retention period.
import type { Db } from './open.js'
import { perConnection } from './statements.js'

const queries = perConnection((db: Db) => ({
  bookings: db.prepare<[number]>('DELETE FROM booking WHERE ends_at < ?'),
  // Closed: counted from closing; never closed: from arrival (manager decision, 2026-12-08).
  requests: db.prepare<{ cutoff: number }>(
    `DELETE FROM request
     WHERE (closed_at IS NOT NULL AND closed_at < @cutoff)
        OR (closed_at IS NULL AND created_at < @cutoff)`,
  ),
}))

/** Bookings that ended before `cutoff`; returns how many. */
export function deleteBookingsEndedBefore(db: Db, cutoff: number): number {
  return queries(db).bookings.run(cutoff).changes
}

/** Requests closed before `cutoff`, or never closed and arrived before it; returns how many. */
export function deleteRequestsBefore(db: Db, cutoff: number): number {
  return queries(db).requests.run({ cutoff }).changes
}
