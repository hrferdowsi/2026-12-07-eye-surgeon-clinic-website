// Attempt limits backed by the `attempt` table (D8; ported from backend/src/limits/attempts.ts).
// Windows: R26 and rule 14 (booking and request forms, per client), R27 (check wrong tries), R30
// (sign-in wrong tries). Each limit is checked inside its insert, so concurrent requests on other
// isolates cannot pass it together (plan section 1, "Transactions", item 2).
import { SEARCH_LIMIT, type SiteConfig } from '@clinic/shared/core'
import type { D1Database } from './bindings.js'
import {
  countAttempts,
  deleteAttempts,
  deleteAttemptsBefore,
  insertAttempt,
  insertAttemptBelow,
  insertCheckPair,
  insertSearchAttempt,
  type AttemptKind,
} from './db/index.js'

export interface LimitWindow {
  /** Attempts allowed inside the window; the next one is refused. */
  max: number
  seconds: number
}

/** The window of each kind, as on the Node server. */
export function limitWindows(config: SiteConfig): Record<AttemptKind, LimitWindow> {
  const perClient = { max: config.booking.per_client_hour, seconds: 3600 }
  return {
    booking: perClient,
    request: perClient,
    check: { max: 5, seconds: 15 * 60 },
    'sign-in': { max: 5, seconds: 15 * 60 },
    // (cr-8-T12, R52) Sign-up: "limits as R26", per client per hour.
    signup: perClient,
    // (1.14.0, bug cr-8-sit5-pen-01) Adding a person in the portal: the booking form's allowance.
    'add-person': perClient,
    // (cr-11, Q17) The plain searches, per login: the hour; `takeSearch` holds the minute too.
    search: { max: SEARCH_LIMIT.perHour, seconds: 3600 },
  }
}

/** R30: an account is paused after this many wrong tries from all clients. */
export const SIGN_IN_PAUSE: LimitWindow = { max: 20, seconds: 3600 }

/** Rows are kept a day, the longest window (architecture section 4). */
export const KEEP_SECONDS = 86_400

/** True when `subject` has used up `window` for `kind` at `now` (UTC seconds). */
export async function isLimited(
  db: D1Database,
  now: number,
  kind: AttemptKind,
  subject: string,
  window: LimitWindow,
): Promise<boolean> {
  return (await countAttempts(db, kind, subject, now - window.seconds)) >= window.max
}

/** Counts one attempt (a wrong sign-in). */
export function recordAttempt(
  db: D1Database,
  now: number,
  kind: AttemptKind,
  subject: string,
): Promise<void> {
  return insertAttempt(db, kind, subject, now)
}

/** Per-client limit of a form (rule 16 step 2): counts the attempt and returns true when it is
 *  inside the window; a refused attempt is not counted. One guarded statement. */
export function takeAttempt(
  db: D1Database,
  now: number,
  kind: AttemptKind,
  subject: string,
  window: LimitWindow,
): Promise<boolean> {
  return insertAttemptBelow(db, kind, subject, now, now - window.seconds, window.max)
}

/** (cr-11, Q17) One plain search of the signed-in login: counts it and returns true when both
 *  the minute and the hour have room. */
export function takeSearch(db: D1Database, now: number, login: number): Promise<boolean> {
  const { perMinute, perHour } = SEARCH_LIMIT
  return insertSearchAttempt(db, String(login), now, perMinute, perHour)
}

/** A check or cancel (R27), whose wrong tries are limited per client and per phone number. */
export interface CheckPlace {
  /** The try was a right pair: it is not a wrong try, so the places are given back. */
  release(): Promise<void>
}

/** R27: before the pair is looked up, takes one place for the client and one for the number at
 *  once, while both are under the limit. Null when either is limited (429). A wrong pair keeps
 *  them (each counts as a wrong try, as on the Node server); a right pair gives them back. */
export async function takeCheckPlace(
  db: D1Database,
  now: number,
  client: string,
  phone: string,
  window: LimitWindow,
): Promise<CheckPlace | null> {
  const ids = await insertCheckPair(db, client, phone, now, now - window.seconds, window.max)
  return ids === null ? null : { release: () => deleteAttempts(db, ids) }
}

/** The clean-up (R37): attempts older than a day are deleted. Returns how many. */
export function pruneAttempts(db: D1Database, now: number): Promise<number> {
  return deleteAttemptsBefore(db, now - KEEP_SECONDS)
}
