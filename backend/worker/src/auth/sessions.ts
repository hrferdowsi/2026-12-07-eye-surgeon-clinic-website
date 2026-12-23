// Sessions for every role (R55; openapi.yaml P5; architecture 3.9 and section 7; standards 11.5,
// 13f and 13g): 256 random bits in the cookie, only their SHA-256 stored, a CSRF value per
// session. Idle limit by role (patient 30 minutes, staff 2 hours); every session ends 12 hours
// after sign-in. A disabled login's sessions end too (R56).
import type { Role } from '@clinic/shared/core'
import { randomBytes, sameBytes, toBase64Url } from '../bytes.js'
import { deleteSession, sessionByHash, sessionInsertStatement, touchSession } from '../db/index.js'
import type { D1Database, D1PreparedStatement } from '../bindings.js'

export const PATIENT_IDLE_SECONDS = 30 * 60
export const STAFF_IDLE_SECONDS = 2 * 3600
export const MAX_SECONDS = 12 * 3600

export const idleSecondsOf = (role: Role): number =>
  role === 'patient' ? PATIENT_IDLE_SECONDS : STAFF_IDLE_SECONDS

export interface PortalSession {
  id: number
  loginId: number
  role: Role
  signIn: string
  email: string | null
  nameFa: string
  nameEn: string
  csrf: string
  mustChange: boolean
  createdAt: number
  /** The login the admin acts as (R58, cr-8-T16); null when not acting. */
  actingAs: number | null
}

export type SessionLookup =
  | { kind: 'none' }
  /** A cookie was sent but names no live session: unknown, idle, past 12 hours or disabled. */
  | { kind: 'ended' }
  | { kind: 'ok'; session: PortalSession }

/** SHA-256 of the cookie value, in hex. */
export async function tokenHash(token: string): Promise<string> {
  const digest = new Uint8Array(
    await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token)),
  )
  return Array.from(digest, (b) => b.toString(16).padStart(2, '0')).join('')
}

/** A new session for the caller's batch: the cookie value (never stored) and the insert. */
export async function newSession(
  db: D1Database,
  now: number,
  loginId: number,
): Promise<{ token: string; statement: D1PreparedStatement }> {
  const token = toBase64Url(randomBytes(32))
  const statement = sessionInsertStatement(db, {
    hash: await tokenHash(token),
    login: loginId,
    csrf: toBase64Url(randomBytes(32)),
    at: now,
  })
  return { token, statement }
}

/** The session a cookie value names; a live one is marked seen now (the idle clock restarts). */
export async function sessionOf(
  db: D1Database,
  now: number,
  token: string | null,
): Promise<SessionLookup> {
  if (token === null || token === '') return { kind: 'none' }
  const row = await sessionByHash(db, await tokenHash(token))
  if (row === null) return { kind: 'ended' }
  const idle = row.last_seen_at + idleSecondsOf(row.role) <= now
  const old = row.created_at + MAX_SECONDS <= now
  if (idle || old || row.status !== 'active') {
    await deleteSession(db, row.id)
    return { kind: 'ended' }
  }
  await touchSession(db, row.id, now)
  return {
    kind: 'ok',
    session: {
      id: row.id,
      loginId: row.account_id,
      role: row.role,
      signIn: row.sign_in,
      email: row.email,
      nameFa: row.name_fa,
      nameEn: row.name_en,
      csrf: row.csrf,
      mustChange: row.must_change === 1,
      createdAt: row.created_at,
      actingAs: row.acting_as,
    },
  }
}

/** The session's CSRF value against the one sent, in constant time over equal lengths. */
export function sameText(a: string, b: string): boolean {
  const encode = (s: string) => new TextEncoder().encode(s)
  return sameBytes(encode(a), encode(b))
}
