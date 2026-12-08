// Staff sessions (R30; architecture section 7; standards section 11 item 5): 256 random bits in
// the cookie, only their hash stored, a CSRF value per session, ended after 8 idle hours.
import { createHash, randomBytes } from 'node:crypto'
import { nowSeconds, type Clock } from '../clock.js'
import { deleteSession, insertSession, sessionByHash, touchSession, type Db } from '../db/index.js'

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

const hashOf = (token: string): string => createHash('sha256').update(token).digest('hex')

/** A new session; returns the cookie value, which is never stored. */
export function startSession(db: Db, clock: Clock, accountId: number): string {
  const token = randomBytes(32).toString('base64url')
  insertSession(db, {
    hash: hashOf(token),
    account: accountId,
    csrf: randomBytes(32).toString('base64url'),
    at: nowSeconds(clock),
  })
  return token
}

/** The session a cookie value names; a live one is marked seen now. */
export function sessionOf(db: Db, clock: Clock, token: string | undefined): SessionLookup {
  if (token === undefined || token === '') return { kind: 'none' }
  const row = sessionByHash(db, hashOf(token))
  if (row === undefined) return { kind: 'ended' }
  const now = nowSeconds(clock)
  if (row.last_seen_at + IDLE_SECONDS <= now) {
    deleteSession(db, row.id)
    return { kind: 'ended' }
  }
  touchSession(db, row.id, now)
  return {
    kind: 'ok',
    session: { id: row.id, accountId: row.account_id, username: row.username, csrf: row.csrf },
  }
}

export function endSession(db: Db, id: number): void {
  deleteSession(db, id)
}
