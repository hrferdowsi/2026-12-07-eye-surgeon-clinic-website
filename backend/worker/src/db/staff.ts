// Queries on `staff_account` and `session` (architecture sections 4 and 7; R30; ported from
// backend/src/db/staff.ts). The routes that use them are cr-7-T4.
import type { D1Database } from '../bindings.js'
import { changes, first, insertedId } from './run.js'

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

/** A new password also lifts a pause and ends every session of the account (R30), in one batch. */
export async function setPassword(db: D1Database, id: number, hash: string): Promise<void> {
  await db.batch([
    db
      .prepare('UPDATE staff_account SET password_hash = ?2, paused_until = NULL WHERE id = ?1')
      .bind(id, hash),
    db.prepare('DELETE FROM session WHERE account_id = ?1').bind(id),
  ])
}

export async function pauseAccount(db: D1Database, id: number, until: number): Promise<void> {
  await changes(db, 'UPDATE staff_account SET paused_until = ?2 WHERE id = ?1', id, until)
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

export async function deleteSessionsOf(db: D1Database, accountId: number): Promise<void> {
  await changes(db, 'DELETE FROM session WHERE account_id = ?1', accountId)
}
