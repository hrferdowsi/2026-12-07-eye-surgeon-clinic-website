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
import { audit, type AuditCtx } from '../audit.js'
import type { D1Database, D1PreparedStatement } from '../bindings.js'
import {
  newLoginStatement,
  oneTimePasswordStatements,
  patientLoginBy,
  type LoginRow,
} from '../db/index.js'
import { generateOneTimePassword, hashPassword } from '../password.js'
import { linkableVisit } from './email.js'
import { mergeable } from './merge.js'

/** R51: a one-time password is valid 7 days. */
export const OTP_SECONDS = 7 * 86_400

export interface OneTime {
  /** When it was issued (UTC seconds). */
  issuedAt: number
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
  return { password, hash, issuedAt: now, expires, expiresAt: toInstant(new Date(expires * 1000)) }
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
    unlessSelfLinked?: number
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
  return oneTimePasswordStatements(db, loginId, otp.hash, otp.expires, otp.issuedAt)
}

/** (cr-11-T4, bug cr-11-25; openapi.yaml Q13 a and d, R104) A login and a record joined by a
 *  `self` link: the side without an email takes the other's; two different ones stay. The login
 *  takes none that another login holds (tested inside the write). One audit line for a change, by
 *  field name. For the batch of the link, after linkStatement; never for another relationship.
 *  (cr-11-T69) With `visit`, they meet because that booking is being linked to the record: these
 *  stand before the link statement and write only while the link can still be made. */
export function selfLinkEmailStatements(
  ctx: AuditCtx,
  loginId: number,
  patient: number | { number: string },
  visit: number | null = null,
  /** (cr-11-T113) The record the visit is linked to now, when the link is being changed. */
  from: number | null = null,
  /** (cr-11-arch-7) They meet because this record is being merged into `patient` (an id): these
   *  stand before the merge's tombstone and write only while the merge can still happen. Not
   *  with `visit`. */
  merging: number | null = null,
): D1PreparedStatement[] {
  const record =
    typeof patient === 'number' ? '?2' : '(SELECT patient_id FROM issued_number WHERE number = ?2)'
  const recordEmail = `(SELECT email FROM patient WHERE id = ${record})`
  const key = typeof patient === 'number' ? patient : patient.number
  // Only while the `self` link stands: a batch that lost its race writes nothing here.
  const linked = `EXISTS (SELECT 1 FROM login_patient WHERE login_id = ?1
    AND patient_id = ${record} AND relationship = 'self')${
      visit === null ? '' : ` AND ${linkableVisit(record, from !== null)}`
    }${merging === null ? '' : ` AND ${mergeable(record, '?3')}`}`
  const bound = [
    loginId,
    key,
    ...(visit === null ? [] : [visit, ...(from === null ? [] : [from])]),
    ...(merging === null ? [] : [merging]),
  ]
  const line = () =>
    audit(ctx, 'patient_edit', { patient, login: loginId, fields: ['email'], afterChange: true })
  return [
    ctx.db
      .prepare(
        `UPDATE patient SET email = (SELECT email FROM login WHERE id = ?1)
         WHERE id = ${record} AND coalesce(email, '') = ''
           AND (SELECT email FROM login WHERE id = ?1) IS NOT NULL AND ${linked}`,
      )
      .bind(...bound),
    line(),
    ctx.db
      .prepare(
        `UPDATE login SET email = ${recordEmail}
         WHERE id = ?1 AND email IS NULL AND coalesce(${recordEmail}, '') <> ''
           AND NOT EXISTS (SELECT 1 FROM login WHERE email = ${recordEmail}) AND ${linked}`,
      )
      .bind(...bound),
    line(),
  ]
}

/** R65: the patient login a staff member typed, by sign-in number (any digits) or email. */
export function patientLoginByTyped(db: D1Database, typed: string): Promise<LoginRow | null> {
  const number = normalisePatientNumber(typed)
  if (number !== null) return patientLoginBy(db, { number })
  const email = normaliseEmail(typed)
  return email === null ? Promise.resolve(null) : patientLoginBy(db, { email })
}
