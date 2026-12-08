// Sign-in (R30): 5 wrong tries for one account from one client lock it for that client for 15
// minutes; 20 in an hour from all clients pause the account for 15 minutes. A locked account is
// refused even with the right password. Refusals are values (standards section 7).
import { LIMITS, cleanText, lengthOf, type SiteConfig } from '@clinic/shared'
import { nowSeconds, type Clock } from '../clock.js'
import { accountByUsername, countAttempts, immediate, pauseAccount, type Db } from '../db/index.js'
import {
  SIGN_IN_PAUSE,
  accountSubject,
  isLimited,
  limitWindows,
  recordAttempt,
  signInSubject,
} from '../limits/index.js'
import { UNKNOWN_ACCOUNT_HASH, verifyPassword } from './password.js'

export const PAUSE_SECONDS = 15 * 60

export type SignInResult =
  { kind: 'ok'; accountId: number } | { kind: 'wrong' } | { kind: 'locked' }

/** The user name as the form and the command read it (rule 6). */
export const cleanUser = (raw: string): string => cleanText(raw)

export interface SignInAttempt {
  user: string
  pass: string
  /** The client's address (limits/client.ts). */
  address: string
}

export async function signIn(
  db: Db,
  config: SiteConfig,
  clock: Clock,
  key: Buffer,
  attempt: SignInAttempt,
): Promise<SignInResult> {
  const { user, pass } = attempt
  // Empty or over-long: wrong, and not counted (openapi.yaml rule 16).
  const userLength = lengthOf(user)
  const passLength = lengthOf(pass)
  if (userLength === 0 || userLength > LIMITS.userMax) return { kind: 'wrong' }
  if (passLength === 0 || passLength > LIMITS.passMax) return { kind: 'wrong' }

  const perClient = signInSubject(key, user, attempt.address)
  const now = nowSeconds(clock)
  const account = accountByUsername(db, user)
  const paused = (account?.paused_until ?? 0) > now
  if (paused || isLimited(db, clock, 'sign-in', perClient, limitWindows(config)['sign-in'])) {
    return { kind: 'locked' }
  }

  const right = await verifyPassword(pass, account?.password_hash ?? UNKNOWN_ACCOUNT_HASH)
  if (account && right) return { kind: 'ok', accountId: account.id }

  const all = accountSubject(key, user)
  immediate(db, () => {
    recordAttempt(db, clock, 'sign-in', perClient)
    recordAttempt(db, clock, 'sign-in', all)
    const lastHour = countAttempts(db, 'sign-in', all, now - SIGN_IN_PAUSE.seconds)
    if (account && lastHour >= SIGN_IN_PAUSE.max) pauseAccount(db, account.id, now + PAUSE_SECONDS)
  })
  return { kind: 'wrong' }
}
