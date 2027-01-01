// Sessions for every role (R55; openapi.yaml P5; architecture 3.9 and section 7; standards 11.5,
// 13f and 13g): 256 random bits in the cookie, only their SHA-256 stored, a CSRF value per
// session. Idle limit by role (patient 30 minutes, staff 2 hours); every session ends 12 hours
// after sign-in. A disabled login's sessions end too (R56).
import { nameFor, type Role } from '@clinic/shared/core'
import { randomBytes, sameBytes, toBase64Url } from '../bytes.js'
import {
  endSessionsStatements,
  selfNamesOf,
  sessionByHash,
  sessionInsertStatement,
  touchSession,
} from '../db/index.js'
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
  /** The login the admin acts as (R58, cr-8-T16); null when not acting. While acting, `role`,
   *  `signIn`, `email`, `nameFa` and `nameEn` are the acted-as login's (every permission and
   *  query uses it, P13) and `loginId` stays the admin's (written as `acting_admin`). */
  actingAs: number | null
  /** (cr-8-T16) While acting: when it started (UTC seconds) and the admin's names; else null. */
  actingSince: number | null
  admin: { signIn: string; nameFa: string; nameEn: string } | null
}

/** P13: acting ends 30 minutes after it started, checked on every request. */
export const ACT_SECONDS = 30 * 60

export type SessionLookup =
  | { kind: 'none' }
  /** A cookie was sent but names no live session: unknown, idle, past 12 hours or disabled. */
  | { kind: 'ended' }
  /** `endedAct`: the login the session was acting as when its 30 minutes are over, or that
   *  login was disabled meanwhile; `session` is then the admin's own, and the guard ends the act
   *  (P13). Null otherwise. */
  | { kind: 'ok'; session: PortalSession; endedAct: number | null }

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
    // With the `act_end` line, when this was an admin still acting (BA-111).
    await db.batch(endSessionsStatements(db, now, 'id = ?1', row.id))
    return { kind: 'ended' }
  }
  await touchSession(db, row.id, now)
  const own: PortalSession = {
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
    actingAs: null,
    actingSince: null,
    admin: null,
  }
  if (row.acting_as === null) return { kind: 'ok', session: own, endedAct: null }
  // R58, P13: only an admin acts, never as an admin, for at most 30 minutes.
  const live =
    row.role === 'admin' &&
    row.acting_since !== null &&
    row.acting_since + ACT_SECONDS > now &&
    row.a_status === 'active' &&
    row.a_role !== null &&
    row.a_role !== 'admin'
  if (!live || row.a_role === null) return { kind: 'ok', session: own, endedAct: row.acting_as }
  // (Q25, BA-167) On an English page the record's name is its English spelling, when it has both
  // parts. Read only while an admin acts as a patient with no English name on the login.
  const self =
    row.a_role === 'patient' && (row.a_name_en ?? '') === ''
      ? await selfNamesOf(db, row.acting_as)
      : null
  const spelled =
    self === null
      ? ''
      : nameFor('en', {
          first: self.self_first,
          last: self.self_last,
          firstEn: self.self_first_en,
          lastEn: self.self_last_en,
        })
  return {
    kind: 'ok',
    endedAct: null,
    session: {
      ...own,
      role: row.a_role,
      signIn: row.a_sign_in ?? '',
      email: row.a_email,
      // (cr-8-sit4-functional-2, R58) The banner names the person: the login's own name, else
      // the name on its own record (signIn stays the last fallback, in portalChrome).
      nameFa: (row.a_name_fa ?? '') || row.a_self_name,
      nameEn: (row.a_name_en ?? '') || spelled || row.a_self_name,
      actingAs: row.acting_as,
      actingSince: row.acting_since,
      admin: { signIn: row.sign_in, nameFa: row.name_fa, nameEn: row.name_en },
    },
  }
}

/** The session's CSRF value against the one sent, in constant time over equal lengths. */
export function sameText(a: string, b: string): boolean {
  const encode = (s: string) => new TextEncoder().encode(s)
  return sameBytes(encode(a), encode(b))
}
