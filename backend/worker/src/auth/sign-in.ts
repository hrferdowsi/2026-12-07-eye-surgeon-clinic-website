// Sign-in for every role (cr-8-T4; R50, R51, R54, R55; openapi.yaml sign-in POST and P14;
// architecture 3.9; standards 13g). The lockout is R30's, for every role: 5 wrong tries for one
// login from one client lock it for that client for 15 minutes; 20 in an hour from all clients
// pause it for 15 minutes. A locked login is refused even with the right password. Both limits
// are keyed by the login as typed (normalised by signInKind) and decided from `attempt` rows
// inside guarded statements (db/staff.ts), never from a `login` row: so a login that exists and
// one that does not get the same answers at every step (bug cr-8-sit1-pen-01), and the answers
// never tell whether an email and a number belong to one login. A place is taken before the
// password is checked, kept by a wrong try and given back by a right one. An unknown login costs
// one PBKDF2, as a known one does. A one-time password (must_change) signs in once and only
// before it expires (R51); typing it after that answers `expired` and counts as a wrong try.
// Every outcome but an empty field writes an audit line without the password, phone or email
// (P14, R88).
import { normaliseOneTimePassword, signInKind, type SiteConfig } from '@clinic/shared/core'
import { audit } from '../audit.js'
import type { D1Database } from '../bindings.js'
import {
  lockMarkStatement,
  loginBySignIn,
  spendOneTimePassword,
  takeSignInPlace,
  wrongSignInStatements,
  type LoginRow,
} from '../db/index.js'
import { limitWindows, SIGN_IN_PAUSE } from '../limits.js'
import { staffKey, verifyPassword } from '../password.js'

export const PAUSE_SECONDS = 15 * 60

export type SignInResult =
  /** `place` is the attempt row to give back in the caller's batch. */
  | { kind: 'ok'; login: LoginRow; place: number; oneTime: boolean }
  | { kind: 'wrong' }
  /** The typed password is the login's one-time password, past its expiry or spent (R51, A4). */
  | { kind: 'expired' }
  | { kind: 'locked' }
  /** STAFF_PASSWORD_KEY is missing or short: refused as wrong, nothing counted (fail closed). */
  | { kind: 'no_key' }

export interface SignInInput {
  /** From signInForm: cleaned, digits normalised. */
  user: string
  pass: string
  /** The keyed hashes of the limit's subject (client.ts), from one client and from all. */
  subjects(subject: string): Promise<{ perClient: string; all: string }>
}

/** The limits' subject: the sign-in as typed and normalised, whether or not a login has it. */
export function subjectOf(kind: ReturnType<typeof signInKind>): string {
  if (kind.kind === 'number') return `number:${kind.number}`
  return kind.kind === 'email' ? `email:${kind.email}` : `name:${kind.name}`
}

export async function signIn(
  db: D1Database,
  config: SiteConfig,
  now: number,
  rawKey: string | undefined,
  input: SignInInput,
): Promise<SignInResult> {
  // Without the key no password can be right; counting would only lock real logins out.
  if (staffKey(rawKey) === null) return { kind: 'no_key' }
  const kind = signInKind(input.user)
  const [login, subjects] = await Promise.all([
    loginBySignIn(db, kind),
    input.subjects(subjectOf(kind)),
  ])
  const ctx = { db, now, session: null }

  const window = limitWindows(config)['sign-in']
  const place = await takeSignInPlace(db, subjects, {
    at: now,
    since: now - window.seconds,
    max: window.max,
    pausedSince: now - PAUSE_SECONDS,
  })
  if (place === null) {
    // cr-8-sit2-pen-05: one line when the lock begins; later refused tries add none.
    await db.batch([
      lockMarkStatement(db, subjects.perClient, { at: now, since: now - window.seconds }),
      audit(ctx, 'sign_in_locked', {
        actor: login?.id ?? null,
        login: login?.id ?? null,
        afterChange: true,
      }),
    ])
    return { kind: 'locked' }
  }

  // A one-time password is compared with case, spaces and dashes ignored; a chosen one as typed.
  const oneTime = login?.must_change === 1
  const typed = oneTime ? normaliseOneTimePassword(input.pass) : input.pass
  const right = await verifyPassword(typed, login?.password_hash ?? null, rawKey)
  const usable = login !== null && right && login.status === 'active'
  let ok = usable && (!oneTime || (login.otp_expires_at ?? 0) > now)
  // R51: the one-time password is spent by this sign-in; a second one at the same time loses.
  if (ok && login !== null && oneTime) ok = await spendOneTimePassword(db, login.id, now)
  if (ok && login !== null) return { kind: 'ok', login, place, oneTime }

  await db.batch([
    // (cr-8-sit4-performance-1) The login the typed sign-in named, read above, for the lock row.
    ...wrongSignInStatements(
      db,
      subjects.all,
      { at: now, since: now - SIGN_IN_PAUSE.seconds, max: SIGN_IN_PAUSE.max },
      login?.id ?? null,
    ),
    audit(ctx, 'sign_in_wrong', { actor: login?.id ?? null, login: login?.id ?? null }),
  ])
  // openapi.yaml 1.8.1: `expired` only for the one-time password itself, past its time or spent;
  // only someone who has it can reach this, so it says nothing about an unknown login.
  return { kind: usable && oneTime ? 'expired' : 'wrong' }
}
