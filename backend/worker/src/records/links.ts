// Logins and records (cr-8-T11; architecture 3.9 "Login and record are separate"; R51, R54, R65,
// R66; answer 13). A login and a record are joined by `login_patient` with a relationship; one
// `self` link per login (a partial unique index). A new login made here holds a one-time password
// (R51: 10 characters, 7 days, must_change), hashed like any password; the password itself is
// returned once, for the once-only page (P12), and never stored or logged.
import {
  normaliseEmail,
  normaliseOneTimePassword,
  normalisePatientNumber,
  toInstant,
  type Instant,
  type Role,
} from '@clinic/shared/core'
import type { D1Database, D1PreparedStatement } from '../bindings.js'
import {
  newLoginStatement,
  oneTimePasswordStatements,
  patientLoginBy,
  type LoginRow,
} from '../db/index.js'
import { generateOneTimePassword, hashPassword } from '../password.js'

/** R51: a one-time password is valid 7 days. */
export const OTP_SECONDS = 7 * 86_400

export interface OneTime {
  /** As shown once (DS-57); never stored. */
  password: string
  hash: string
  expires: number
  expiresAt: Instant
}

/** A new one-time password and its stored form. */
export async function newOneTime(now: number, rawKey: string | undefined): Promise<OneTime> {
  const password = generateOneTimePassword()
  const hash = await hashPassword(normaliseOneTimePassword(password), rawKey)
  const expires = now + OTP_SECONDS
  return { password, hash, expires, expiresAt: toInstant(new Date(expires * 1000)) }
}

/** The insert of a new login holding `otp`, for the caller's batch. */
export function newLoginWithOtp(
  db: D1Database,
  otp: OneTime,
  row: {
    signIn: string
    email: string | null
    role: Role
    nameFa: string
    nameEn: string
    at: number
    by: number | null
    emailIfFree?: boolean
  },
): D1PreparedStatement {
  return newLoginStatement(db, { ...row, hash: otp.hash, otpExpiresAt: otp.expires })
}

/** R54: a staff-issued one-time password for an existing login; every session of it ends in the
 *  same batch. */
export function reissueStatements(
  db: D1Database,
  loginId: number,
  otp: OneTime,
): D1PreparedStatement[] {
  return oneTimePasswordStatements(db, loginId, otp.hash, otp.expires)
}

/** R65: the patient login a staff member typed, by sign-in number (any digits) or email. */
export function patientLoginByTyped(db: D1Database, typed: string): Promise<LoginRow | null> {
  const number = normalisePatientNumber(typed)
  if (number !== null) return patientLoginBy(db, { number })
  const email = normaliseEmail(typed)
  return email === null ? Promise.resolve(null) : patientLoginBy(db, { email })
}
