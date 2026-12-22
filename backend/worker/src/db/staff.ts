// Queries on `staff_account`, `session` and `staff_notice` (architecture sections 4 and 7; R30;
// ported from backend/src/db/staff.ts). The R30 limits are guarded statements, as the check
// limit is (db/attempts.ts): the lock and the pause are decided inside the writes.
import type { D1Database } from '../bindings.js'
import { all, changes, first, insertedId } from './run.js'

export type Notice = 'corrected' | 'deleted'

export interface Account {
  id: number
  username: string
  password_hash: string
  paused_until: number | null
}

export interface SessionRow {
  id: number
  account_id: number
  username: string
  csrf: string
  last_seen_at: number
}

export function accountByUsername(db: D1Database, username: string): Promise<Account | null> {
  return first<Account>(
    db,
    'SELECT id, username, password_hash, paused_until FROM staff_account WHERE username = ?1',
    username,
  )
}

/** A new password also lifts a pause and ends every session of the account (R30), in one batch.
 *  scripts/staff-sql.mjs writes the same two statements for `wrangler d1 execute`. */
export async function setPassword(db: D1Database, id: number, hash: string): Promise<void> {
  await db.batch([
    db
      .prepare('UPDATE staff_account SET password_hash = ?2, paused_until = NULL WHERE id = ?1')
      .bind(id, hash),
    db.prepare('DELETE FROM session WHERE account_id = ?1').bind(id),
  ])
}

/** R30, before the password is checked: takes one place for this account from this client
 *  (`subject`) while it has fewer than `max` wrong tries after `since` and the account named
 *  `username` is not paused at `at`. Returns the place's id, or null when locked (nothing counted).
 *  One statement, so concurrent tries cannot pass the limit together. */
export async function takeSignInPlace(
  db: D1Database,
  subject: string,
  username: string,
  at: number,
  since: number,
  max: number,
): Promise<number | null> {
  const result = await db
    .prepare(
      `INSERT INTO attempt (kind, subject, at) SELECT 'sign-in', ?1, ?3
       WHERE (SELECT count(*) FROM attempt WHERE kind = 'sign-in' AND subject = ?1 AND at > ?4) < ?5
         AND NOT EXISTS (SELECT 1 FROM staff_account WHERE username = ?2 AND paused_until > ?3)`,
    )
    .bind(subject, username, at, since, max)
    .run()
  return insertedId(result)
}

/** R30, after a wrong password: counts it for the account from all clients (`subject`) and, in the
 *  same batch, pauses the account until `until` when that makes `max` after `since`. The pause is
 *  decided inside its update; an unknown user name pauses nothing. */
export async function recordWrongSignIn(
  db: D1Database,
  subject: string,
  username: string,
  window: { at: number; since: number; max: number; until: number },
): Promise<void> {
  await db.batch([
    db
      .prepare("INSERT INTO attempt (kind, subject, at) VALUES ('sign-in', ?1, ?2)")
      .bind(subject, window.at),
    db
      .prepare(
        `UPDATE staff_account SET paused_until = ?2 WHERE username = ?1
         AND (SELECT count(*) FROM attempt WHERE kind = 'sign-in' AND subject = ?3 AND at > ?4) >= ?5`,
      )
      .bind(username, window.until, subject, window.since, window.max),
  ])
}

export async function insertSession(
  db: D1Database,
  row: { hash: string; account: number; csrf: string; at: number },
): Promise<number> {
  const result = await db
    .prepare(
      `INSERT INTO session (token_hash, account_id, csrf, created_at, last_seen_at)
       VALUES (?1, ?2, ?3, ?4, ?4)`,
    )
    .bind(row.hash, row.account, row.csrf, row.at)
    .run()
  const id = insertedId(result)
  if (id === null) throw new Error('session: the insert wrote no row')
  return id
}

export function sessionByHash(db: D1Database, hash: string): Promise<SessionRow | null> {
  return first<SessionRow>(
    db,
    `SELECT s.id, s.account_id, a.username, s.csrf, s.last_seen_at
     FROM session s JOIN staff_account a ON a.id = s.account_id WHERE s.token_hash = ?1`,
    hash,
  )
}

export async function touchSession(db: D1Database, id: number, at: number): Promise<void> {
  await changes(db, 'UPDATE session SET last_seen_at = ?2 WHERE id = ?1', id, at)
}

export async function deleteSession(db: D1Database, id: number): Promise<void> {
  await changes(db, 'DELETE FROM session WHERE id = ?1', id)
}

/** Holds `notice` for the session's next staff page; a later one replaces it. */
export async function saveNotice(db: D1Database, sessionId: number, notice: Notice): Promise<void> {
  await changes(
    db,
    `INSERT INTO staff_notice (session_id, notice) VALUES (?1, ?2)
     ON CONFLICT (session_id) DO UPDATE SET notice = excluded.notice`,
    sessionId,
    notice,
  )
}

/** Takes the session's notice and clears it in one statement, or null when there is none. */
export async function takeNotice(db: D1Database, sessionId: number): Promise<Notice | null> {
  const rows = await all<{ notice: Notice }>(
    db,
    'DELETE FROM staff_notice WHERE session_id = ?1 RETURNING notice',
    sessionId,
  )
  return rows[0]?.notice ?? null
}
