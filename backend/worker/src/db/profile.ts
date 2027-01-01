// A login's whole profile and the admin's look-up of logins (cr-11-T34; openapi.yaml /profile/,
// /staff/admin/act/; R58, R99). A patient login's name and phone are those of its own (self)
// record; a record with no login is never read here as a person to find.
import {
  normaliseEmail,
  normaliseDigits,
  normalisePatientNumber,
  readLookup,
} from '@clinic/shared/core'
import type { ActRoleFilter, Role } from '@clinic/shared/core'
import type { D1Database, D1PreparedStatement, D1Value } from '../bindings.js'
import { all, first } from './run.js'
import { holdsName, loginWays, NAMED_LOGIN, type Bind, type OwnNames } from './suggest.js'
import { removedLogin, selfNameSql, type ActableLoginRow } from './staff.js'

const LIVE = 'p.deleted_at IS NULL AND p.merged_into IS NULL'
const SELF = `LEFT JOIN login_patient me ON me.login_id = l.id AND me.relationship = 'self'
  LEFT JOIN patient p ON p.id = me.patient_id AND ${LIVE}`

export interface ProfileRow {
  id: number
  sign_in: string
  email: string | null
  role: ActableLoginRow['role']
  name_fa: string
  name_en: string
  first_fa: string
  last_fa: string
  first_en: string
  last_en: string
  status: 'active' | 'disabled'
  created_at: number
  last_sign_in_at: number | null
  title: 'doctor' | 'optometrist' | null
  /** Null when the login has no live record of its own. */
  p_id: number | null
  p_first: string | null
  p_last: string | null
  p_first_en: string | null
  p_last_en: string | null
  p_mobile: string | null
  p_mobile_cc: string | null
}

export interface LinkedRow {
  id: number
  number: string
  first_name: string
  last_name: string
  first_name_en: string
  last_name_en: string
}

export async function profileOf(
  db: D1Database,
  login: number,
): Promise<{ row: ProfileRow; linked: LinkedRow[] } | null> {
  const [own, linked] = await db.batch([
    db
      .prepare(
        `SELECT l.id, l.sign_in, l.email, l.role, l.name_fa, l.name_en, l.first_fa, l.last_fa,
           l.first_en, l.last_en, l.status, l.created_at, l.last_sign_in_at, d.title,
           p.id AS p_id, p.first_name AS p_first, p.last_name AS p_last, p.first_name_en AS p_first_en,
           p.last_name_en AS p_last_en, p.mobile AS p_mobile, p.mobile_cc AS p_mobile_cc
         FROM login l LEFT JOIN doctor d ON d.login_id = l.id ${SELF}
         WHERE l.id = ?1 AND NOT ${removedLogin('l')}`,
      )
      .bind(login),
    db
      .prepare(
        `SELECT p.id, (SELECT n.number FROM issued_number n WHERE n.patient_id = p.id
             AND n.alias_since IS NULL ORDER BY n.issued_at, n.rowid LIMIT 1) AS number,
           p.first_name, p.last_name, p.first_name_en, p.last_name_en
         FROM login_patient lp JOIN patient p ON p.id = lp.patient_id
         WHERE lp.login_id = ?1 AND ${LIVE} ORDER BY lp.id`,
      )
      .bind(login),
  ])
  const row = own?.results[0] as ProfileRow | undefined
  return row === undefined ? null : { row, linked: (linked?.results ?? []) as LinkedRow[] }
}

/** (R56; bug cr-11-sit3-pen-02) A new staff login, its email also its sign-in, with a one-time
 *  password. With `calendar`, the insert itself asks that the calendar still has no login, so of
 *  several sent at once one is made. For the caller's batch. */
export function staffLoginStatement(
  db: D1Database,
  row: {
    email: string
    role: Role
    nameFa: string
    nameEn: string
    hash: string
    otpExpiresAt: number
    at: number
    by: number
    calendar: number | null
  },
): D1PreparedStatement {
  return db
    .prepare(
      `INSERT INTO login (sign_in, email, role, name_fa, name_en, password_hash, must_change,
         otp_expires_at, created_at, created_by)
       SELECT ?1, ?1, ?2, ?3, ?4, ?5, 1, ?6, ?7, ?8
       WHERE ?9 IS NULL OR EXISTS (SELECT 1 FROM doctor WHERE id = ?9 AND login_id IS NULL)`,
    )
    .bind(
      row.email,
      row.role,
      row.nameFa,
      row.nameEn,
      row.hash,
      row.otpExpiresAt,
      row.at,
      row.by,
      row.calendar,
    )
}

/** The name on the record a login is its own person on, '' in every part when it has none. */
export interface SelfNames {
  self_first: string
  self_last: string
  self_first_en: string
  self_last_en: string
}

const SELF_NAMES = `coalesce(p.first_name, '') AS self_first, coalesce(p.last_name, '') AS self_last,
  coalesce(p.first_name_en, '') AS self_first_en, coalesce(p.last_name_en, '') AS self_last_en`

/** (Q25) The same for one login, for the session of an admin acting as a patient. */
export async function selfNamesOf(db: D1Database, login: number): Promise<SelfNames | null> {
  return first<SelfNames>(db, `SELECT ${SELF_NAMES} FROM login l ${SELF} WHERE l.id = ?1`, login)
}

/** BA-111: at most this many rows. */
export const FOUND_LOGINS_MAX = 50

/** The logins that match `q`: all the look-up offers for it (`loginWays`, `holdsName`: a name in
 *  either script, the email, the start of a sign-in number), and a whole sign-in, patient number
 *  (any digits) or email. Kept to `role`; an empty `q` lists the role. By last name. Reads one row
 *  past `FOUND_LOGINS_MAX`, so the page can say that more match (bug cr-11-sit10-functional-1). */
export async function findLogins(
  db: D1Database,
  q: string,
  role: ActRoleFilter,
  lang: 'fa' | 'en',
): Promise<(ActableLoginRow & SelfNames)[]> {
  const lookup = readLookup(q)
  // Names are kept as typed, so their loose names are made here; there are few of them.
  const named =
    lookup?.kind !== 'name'
      ? []
      : (
          await all<OwnNames & { id: number }>(
            db,
            `SELECT l.id, l.name_fa, l.name_en, l.first_fa, l.last_fa, l.first_en, l.last_en
             FROM login l WHERE ${NAMED_LOGIN}`,
          )
        )
          .filter((r) => holdsName(r, lookup.key))
          .map((r) => r.id)
  const last =
    lang === 'en'
      ? "coalesce(nullif(p.last_name_en, ''), nullif(l.last_en, ''), nullif(p.last_name, ''), l.name_en)"
      : "coalesce(nullif(p.last_name, ''), nullif(l.last_fa, ''), l.name_fa)"
  const values: D1Value[] = []
  const bind: Bind = (value) => `?${String(values.push(value))}`
  const conditions = [`NOT ${removedLogin('l')}`]
  if (role === 'doctor' || role === 'optometrist') {
    const is = role === 'optometrist' ? 'IS' : 'IS NOT'
    conditions.push("l.role = 'doctor'", `d.title ${is} 'optometrist'`)
  } else if (role !== '') conditions.push(`l.role = ${bind(role)}`)
  if (q !== '') {
    const typed = normaliseDigits(q).trim()
    const ways = [
      `l.sign_in = ${bind(typed.toLowerCase())}`,
      `l.sign_in = ${bind(normalisePatientNumber(q))}`,
      `l.email = ${bind(normaliseEmail(q))}`,
      `l.id IN (SELECT value FROM json_each(${bind(JSON.stringify(named))}))`,
      ...(lookup === null ? [] : [loginWays(lookup, typed, bind)]),
    ]
    conditions.push(`(${ways.join(' OR ')})`)
  }
  return all<ActableLoginRow & SelfNames>(
    db,
    `SELECT l.id, l.sign_in, l.email, l.role, l.name_fa, l.name_en, l.status, l.created_at,
       l.last_sign_in_at, d.title, ${selfNameSql('l.id')} AS self_name,
       ${SELF_NAMES},
       (SELECT group_concat(n.number) FROM login_patient lp
          JOIN issued_number n ON n.patient_id = lp.patient_id WHERE lp.login_id = l.id) AS linked
     FROM login l LEFT JOIN doctor d ON d.login_id = l.id ${SELF}
     WHERE ${conditions.join(' AND ')}
     ORDER BY ${last}, l.id LIMIT ${String(FOUND_LOGINS_MAX + 1)}`,
    ...values,
  )
}
