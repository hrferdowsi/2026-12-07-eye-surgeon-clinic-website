// Staff sessions on the Worker (R30; architecture section 7; standards 11.5 and 13f; ported from
// backend/src/auth/sessions.ts): 256 random bits in the cookie, only their SHA-256 stored, a CSRF
// value per session, ended after 8 idle hours.
import { randomBytes, sameBytes, toBase64Url } from '../bytes.js'
import { deleteSession, insertSession, sessionByHash, touchSession } from '../db/index.js'
import type { D1Database } from '../bindings.js'

export const IDLE_SECONDS = 8 * 3600

export interface StaffSession {
  id: number
  accountId: number
  username: string
  csrf: string
}

export type SessionLookup =
  | { kind: 'none' }
  /** A cookie was sent but names no live session: unknown, or idle too long (design F8). */
  | { kind: 'ended' }
  | { kind: 'ok'; session: StaffSession }

/** SHA-256 of the cookie value, in hex, as the Node server stores it. */
export async function tokenHash(token: string): Promise<string> {
  const digest = new Uint8Array(
    await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token)),
  )
  return Array.from(digest, (b) => b.toString(16).padStart(2, '0')).join('')
}

/** A new session; returns the cookie value, which is never stored. */
export async function startSession(
  db: D1Database,
  now: number,
  accountId: number,
): Promise<string> {
  const token = toBase64Url(randomBytes(32))
  await insertSession(db, {
    hash: await tokenHash(token),
    account: accountId,
    csrf: toBase64Url(randomBytes(32)),
    at: now,
  })
  return token
}

/** The session a cookie value names; a live one is marked seen now. */
export async function sessionOf(
  db: D1Database,
  now: number,
  token: string | null,
): Promise<SessionLookup> {
  if (token === null || token === '') return { kind: 'none' }
  const row = await sessionByHash(db, await tokenHash(token))
  if (row === null) return { kind: 'ended' }
  if (row.last_seen_at + IDLE_SECONDS <= now) {
    await deleteSession(db, row.id)
    return { kind: 'ended' }
  }
  await touchSession(db, row.id, now)
  return {
    kind: 'ok',
    session: { id: row.id, accountId: row.account_id, username: row.username, csrf: row.csrf },
  }
}

export function endSession(db: D1Database, id: number): Promise<void> {
  return deleteSession(db, id)
}

/** The session's CSRF value against the one sent, in constant time over equal lengths. */
export function sameText(a: string, b: string): boolean {
  const encode = (s: string) => new TextEncoder().encode(s)
  return sameBytes(encode(a), encode(b))
}
