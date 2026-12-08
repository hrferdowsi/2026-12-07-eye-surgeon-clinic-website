// Attempt limits backed by the `attempt` table, so they survive a restart (D8). Windows: R26 and
// openapi.yaml rule 14 (booking and request forms, per client), R27 (check wrong tries), R30
// (sign-in wrong tries). Subjects are keyed hashes or account ids (client.ts).
import type { SiteConfig } from '@clinic/shared'
import { nowSeconds, type Clock } from '../clock.js'
import {
  countAttempts,
  deleteAttemptsBefore,
  immediate,
  insertAttempt,
  type AttemptKind,
  type Db,
} from '../db/index.js'

export interface LimitWindow {
  /** Attempts allowed inside the window; the next one is refused. */
  max: number
  seconds: number
}

/** The window of each kind. Booking and request: per client; check: per client and per phone;
 *  sign-in: per account from one client (R30). */
export function limitWindows(config: SiteConfig): Record<AttemptKind, LimitWindow> {
  const perClient = { max: config.booking.per_client_hour, seconds: 3600 }
  return {
    booking: perClient,
    request: perClient,
    check: { max: 5, seconds: 15 * 60 },
    'sign-in': { max: 5, seconds: 15 * 60 },
  }
}

/** R30: an account is paused after this many wrong tries from all clients. */
export const SIGN_IN_PAUSE: LimitWindow = { max: 20, seconds: 3600 }

/** Rows are kept a day, the longest window (architecture section 4). */
export const KEEP_SECONDS = 86_400

/** True when `subject` has used up `window` for `kind`. */
export function isLimited(
  db: Db,
  clock: Clock,
  kind: AttemptKind,
  subject: string,
  window: LimitWindow,
): boolean {
  const now = nowSeconds(clock)
  return countAttempts(db, kind, subject, now - window.seconds) >= window.max
}

/** Counts one attempt (a wrong try, for check and sign-in). */
export function recordAttempt(db: Db, clock: Clock, kind: AttemptKind, subject: string): void {
  insertAttempt(db, kind, subject, nowSeconds(clock))
}

/** Per-client limit of a form (rule 16 step 2): counts the attempt and returns true when it is
 *  inside the window; a refused attempt is not counted. One transaction, so two processes
 *  cannot both take the last place. */
export function takeAttempt(
  db: Db,
  clock: Clock,
  kind: AttemptKind,
  subject: string,
  window: LimitWindow,
): boolean {
  return immediate(db, () => {
    if (isLimited(db, clock, kind, subject, window)) return false
    recordAttempt(db, clock, kind, subject)
    return true
  })
}

/** The clean-up (R37): attempts older than a day are deleted. Returns how many. */
export function pruneAttempts(db: Db, clock: Clock): number {
  return deleteAttemptsBefore(db, nowSeconds(clock) - KEEP_SECONDS)
}
