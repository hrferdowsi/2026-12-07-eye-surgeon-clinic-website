// Queries on `staff_account` and `session` (architecture sections 4 and 7; R30).
import type { Db } from './open.js'
import { perConnection } from './statements.js'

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

const queries = perConnection((db: Db) => ({
  insertAccount: db.prepare<{ username: string; hash: string; at: number }>(
    `INSERT INTO staff_account (username, password_hash, created_at) VALUES (@username, @hash, @at)`,
  ),
  account: db.prepare<[string], Account>(
    'SELECT id, username, password_hash, paused_until FROM staff_account WHERE username = ?',
  ),
  setPassword: db.prepare<{ id: number; hash: string }>(
    'UPDATE staff_account SET password_hash = @hash, paused_until = NULL WHERE id = @id',
  ),
  pause: db.prepare<{ id: number; until: number }>(
    'UPDATE staff_account SET paused_until = @until WHERE id = @id',
  ),
  insertSession: db.prepare<{ hash: string; account: number; csrf: string; at: number }>(
    `INSERT INTO session (token_hash, account_id, csrf, created_at, last_seen_at)
     VALUES (@hash, @account, @csrf, @at, @at)`,
  ),
  session: db.prepare<[string], SessionRow>(
    `SELECT s.id, s.account_id, a.username, s.csrf, s.last_seen_at
     FROM session s JOIN staff_account a ON a.id = s.account_id WHERE s.token_hash = ?`,
  ),
  touch: db.prepare<{ id: number; at: number }>(
    'UPDATE session SET last_seen_at = @at WHERE id = @id',
  ),
  deleteSession: db.prepare<[number]>('DELETE FROM session WHERE id = ?'),
  deleteSessionsOf: db.prepare<[number]>('DELETE FROM session WHERE account_id = ?'),
  deleteIdle: db.prepare<[number]>('DELETE FROM session WHERE last_seen_at <= ?'),
}))

export function insertAccount(db: Db, username: string, hash: string, at: number): number {
  return Number(queries(db).insertAccount.run({ username, hash, at }).lastInsertRowid)
}

export function accountByUsername(db: Db, username: string): Account | undefined {
  return queries(db).account.get(username)
}

/** A new password also lifts a pause (R30). */
export function setPassword(db: Db, id: number, hash: string): void {
  queries(db).setPassword.run({ id, hash })
}

export function pauseAccount(db: Db, id: number, until: number): void {
  queries(db).pause.run({ id, until })
}

export function insertSession(
  db: Db,
  row: { hash: string; account: number; csrf: string; at: number },
): number {
  return Number(queries(db).insertSession.run(row).lastInsertRowid)
}

export function sessionByHash(db: Db, hash: string): SessionRow | undefined {
  return queries(db).session.get(hash)
}

export function touchSession(db: Db, id: number, at: number): void {
  queries(db).touch.run({ id, at })
}

export function deleteSession(db: Db, id: number): void {
  queries(db).deleteSession.run(id)
}

export function deleteSessionsOf(db: Db, accountId: number): void {
  queries(db).deleteSessionsOf.run(accountId)
}

/** Sessions last seen at or before `at`; returns how many. */
export function deleteIdleSessions(db: Db, at: number): number {
  return queries(db).deleteIdle.run(at).changes
}
