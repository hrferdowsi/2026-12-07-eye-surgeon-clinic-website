// Sign-in for every role (cr-8-T4; R50, R51, R54, R55; openapi.yaml sign-in POST and P14;
// architecture 3.9; standards 13g). The lockout is R30's, now keyed by login for every role:
// 5 wrong tries for one login from one client lock it for that client for 15 minutes; 20 in an
// hour from all clients pause it for 15 minutes. A locked login is refused even with the right
// password. Both limits are decided inside guarded statements (db/staff.ts): a place is taken
// before the password is checked, kept by a wrong try and given back by a right one. An unknown
// login is limited by the name typed and costs one PBKDF2, as a known one does. A one-time
// password (must_change) signs in once and only before it expires (R51). Every outcome but an
// empty field writes an audit line without the password, phone or email (P14, R88).
import { normaliseOneTimePassword, signInKind, type SiteConfig } from '@clinic/shared/core'
import { audit } from '../audit.js'
import type { D1Database } from '../bindings.js'
import {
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

/** The limit's subject: the login when one is named, else the sign-in as normalised. */
function subjectOf(login: LoginRow | null, kind: ReturnType<typeof signInKind>): string {
  if (login !== null) return `login:${String(login.id)}`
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
  const login = await loginBySignIn(db, kind)
  const subjects = await input.subjects(subjectOf(login, kind))
  const ctx = { db, now, session: null }

  const window = limitWindows(config)['sign-in']
  const place = await takeSignInPlace(
    db,
    subjects.perClient,
    login?.id ?? null,
    now,
    now - window.seconds,
    window.max,
  )
  if (place === null) {
    await audit(ctx, 'sign_in_locked', { actor: login?.id ?? null, login: login?.id ?? null }).run()
    return { kind: 'locked' }
  }

  // A one-time password is compared with case, spaces and dashes ignored; a chosen one as typed.
  const oneTime = login?.must_change === 1
  const typed = oneTime ? normaliseOneTimePassword(input.pass) : input.pass
  const right = await verifyPassword(typed, login?.password_hash ?? null, rawKey)
  let ok =
    login !== null &&
    right &&
    login.status === 'active' &&
    (!oneTime || (login.otp_expires_at ?? 0) > now)
  // R51: the one-time password is spent by this sign-in; a second one at the same time loses.
  if (ok && login !== null && oneTime) ok = await spendOneTimePassword(db, login.id, now)
  if (ok && login !== null) return { kind: 'ok', login, place, oneTime }

  await db.batch([
    ...wrongSignInStatements(db, subjects.all, login?.id ?? null, {
      at: now,
      since: now - SIGN_IN_PAUSE.seconds,
      max: SIGN_IN_PAUSE.max,
      until: now + PAUSE_SECONDS,
    }),
    audit(ctx, 'sign_in_wrong', { actor: login?.id ?? null, login: login?.id ?? null }),
  ])
  return { kind: 'wrong' }
}
