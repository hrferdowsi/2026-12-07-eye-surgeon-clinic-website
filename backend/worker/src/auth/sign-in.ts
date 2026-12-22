// Sign-in on the Worker (R30; standards 13f; ported from backend/src/auth/sign-in.ts): 5 wrong
// tries for one account from one client lock it for that client for 15 minutes; 20 in an hour from
// all clients pause the account for 15 minutes. A locked account is refused even with the right
// password. Both limits are decided inside guarded statements (db/staff.ts), as the check limit
// is: a place is taken before the password is checked, kept by a wrong try and given back by a
// right one. Refusals are values (standards section 7).
import { LIMITS, cleanText, lengthOf, type SiteConfig } from '@clinic/shared/core'
import type { D1Database } from '../bindings.js'
import {
  deleteAttempts,
  recordWrongSignIn,
  takeSignInPlace,
  accountByUsername,
} from '../db/index.js'
import { limitWindows, SIGN_IN_PAUSE } from '../limits.js'
import { staffKey, verifyPassword } from '../password.js'

export const PAUSE_SECONDS = 15 * 60

export type SignInResult =
  | { kind: 'ok'; accountId: number }
  | { kind: 'wrong' }
  | { kind: 'locked' }
  /** STAFF_PASSWORD_KEY is missing or short: refused as wrong, nothing counted (fail closed). */
  | { kind: 'no_key' }

/** The user name as the form and staff:sql read it (rule 6). */
export const cleanUser = (raw: string): string => cleanText(raw)

export interface SignInAttempt {
  user: string
  pass: string
  /** The keyed hash of this account from this client (client.ts signInSubject). */
  perClient: string
  /** The keyed hash of this account from all clients (client.ts accountSubject). */
  all: string
}

export async function signIn(
  db: D1Database,
  config: SiteConfig,
  now: number,
  rawKey: string | undefined,
  attempt: SignInAttempt,
): Promise<SignInResult> {
  const { user, pass } = attempt
  // Empty or over-long: wrong, and not counted (openapi.yaml rule 16).
  const userLength = lengthOf(user)
  const passLength = lengthOf(pass)
  if (userLength === 0 || userLength > LIMITS.userMax) return { kind: 'wrong' }
  if (passLength === 0 || passLength > LIMITS.passMax) return { kind: 'wrong' }
  // Without the key no password can be right; counting would only lock real accounts out.
  if (staffKey(rawKey) === null) return { kind: 'no_key' }

  const window = limitWindows(config)['sign-in']
  const place = await takeSignInPlace(
    db,
    attempt.perClient,
    user,
    now,
    now - window.seconds,
    window.max,
  )
  if (place === null) return { kind: 'locked' }

  const account = await accountByUsername(db, user)
  const right = await verifyPassword(pass, account?.password_hash ?? null, rawKey)
  if (account !== null && right) {
    // A right password is not a wrong try: the place is given back.
    await deleteAttempts(db, [place])
    return { kind: 'ok', accountId: account.id }
  }
  await recordWrongSignIn(db, attempt.all, user, {
    at: now,
    since: now - SIGN_IN_PAUSE.seconds,
    max: SIGN_IN_PAUSE.max,
    until: now + PAUSE_SECONDS,
  })
  return { kind: 'wrong' }
}
