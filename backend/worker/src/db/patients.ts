// Queries on `patient`, `issued_number` and `login_patient` (cr-8-T10, T11; architecture 3.9
// "Patient records, numbers and links" and section 4; R59 to R62, R65, R66; D38). Every value is
// bound. A record's number is the first number issued to it; numbers re-pointed by a merge are its
// aliases. Functions named `...Statement(s)` return bound statements for the caller's batch().
import type { D1Database, D1PreparedStatement, D1Value } from '../bindings.js'
import { codeOf } from './phone.js'
import { all, first } from './run.js'
import { loginKept } from './staff.js'

export interface PatientRow {
  id: number
  number: string
  consent_at: number | null
  consent_source: 'sign_up' | 'booking' | 'first_sign_in' | 'staff_form' | null
  first_name: string
  last_name: string
  name_key: string
  /** (cr-11, Q1) The English spelling and its loose name; '' when not given. */
  first_name_en: string
  last_name_en: string
  name_key_en: string
  father_name: string
  national_code: string | null
  passport_no: string | null
  nationality: string
  birth_date: string | null
  sex: 'female' | 'male' | null
  mobile: string | null
  landline: string | null
  email: string | null
  province: string
  city: string
  address: string
  postal_code: string
  em_name: string
  /** (cr-11, Q1) The split of `em_name`; '' on a row no cr-11 form wrote. */
  em_first: string
  em_last: string
  em_rel: string
  em_tel: string | null
  insurer: string
  insurance_no: string
  supp_insurer: string
  supp_no: string
  lang: 'fa' | 'en' | 'ar' | 'tg' | null
  referral_source: string | null
  referral_name: string
  mobile_cc: string | null
  landline_cc: string | null
  em_tel_cc: string | null
  /** (cr-11) 1: names the migration split, to be checked. */
  name_check: number
  verified: number
  possible_duplicate: number
  pathway_stage: string
  archived_at: number | null
  merged_into: number | null
  /** 1 when a general note headed "allergies" is not withdrawn (PatientMarksVM.allergy). */
  allergy: number
}

/** The record's own number: the first issued to it that is not an alias (a merge re-points the
 *  other's numbers and marks them `alias_since`, change request merge-keeps-number). */
const NUMBER = `(SELECT n.number FROM issued_number n WHERE n.patient_id = p.id
  AND n.alias_since IS NULL ORDER BY n.issued_at, n.rowid LIMIT 1)`
const ALLERGY = `EXISTS (SELECT 1 FROM note a WHERE a.patient_id = p.id AND a.kind = 'general'
  AND a.heading = 'allergies' AND a.withdrawn_at IS NULL)`
const COLUMNS = `p.id, ${NUMBER} AS number, p.first_name, p.last_name, p.name_key, p.father_name,
  p.first_name_en, p.last_name_en, p.name_key_en, p.em_first, p.em_last, p.mobile_cc,
  p.landline_cc, p.em_tel_cc, p.name_check, p.national_code, p.passport_no, p.nationality, p.birth_date, p.sex, p.mobile, p.landline,
  p.email, p.province, p.city, p.address, p.postal_code, p.em_name, p.em_rel, p.em_tel, p.insurer,
  p.insurance_no, p.supp_insurer, p.supp_no, p.lang, p.referral_source, p.referral_name,
  p.verified, p.possible_duplicate, p.pathway_stage, p.archived_at, p.merged_into,
  p.consent_at, p.consent_source,
  ${ALLERGY} AS allergy`

/** The columns a record form writes (RecordForm), as stored. */
export interface PatientFields {
  first_name: string
  last_name: string
  name_key: string
  /** (cr-11, Q1) The English spelling and its loose name; '' when not given. */
  first_name_en: string
  last_name_en: string
  name_key_en: string
  father_name: string
  national_code: string | null
  passport_no: string | null
  nationality: string
  birth_date: string | null
  sex: 'female' | 'male' | null
  mobile: string | null
  landline: string | null
  email: string | null
  province: string
  city: string
  address: string
  postal_code: string
  em_name: string
  /** (cr-11, Q1) The split of `em_name`; '' on a row no cr-11 form wrote. */
  em_first: string
  em_last: string
  em_rel: string
  em_tel: string | null
  insurer: string
  insurance_no: string
  supp_insurer: string
  supp_no: string
  lang: 'fa' | 'en' | 'ar' | 'tg' | null
  referral_source: string | null
  referral_name: string
}

export const FIELD_COLUMNS = [
  'first_name',
  'last_name',
  'name_key',
  'first_name_en',
  'last_name_en',
  'name_key_en',
  'father_name',
  'national_code',
  'passport_no',
  'nationality',
  'birth_date',
  'sex',
  'mobile',
  'landline',
  'email',
  'province',
  'city',
  'address',
  'postal_code',
  'em_name',
  'em_first',
  'em_last',
  'em_rel',
  'em_tel',
  'insurer',
  'insurance_no',
  'supp_insurer',
  'supp_no',
  'lang',
  'referral_source',
  'referral_name',
] as const satisfies readonly (keyof PatientFields)[]

export interface NewPatientRow extends PatientFields {
  verified: 0 | 1
  possible_duplicate: 0 | 1
  consent_at: number | null
  consent_by: number | null
  /** (cr-11, Q8) Where the agreement was given; absent with `consent_at` null. */
  consent_source?: 'sign_up' | 'booking' | 'first_sign_in' | null
  created_at: number
  created_by: number | null
  acting_admin: number | null
}

/** (cr-11, Q2) The code beside each of the record's numbers, written in the same statement. */
const CODE_COLUMNS = ['mobile_cc', 'landline_cc', 'em_tel_cc'] as const
const codes = (f: PatientFields): (string | null)[] => [f.mobile, f.landline, f.em_tel].map(codeOf)

/** The insert of a record and of its number, for one batch: `RETURNING id`, then the number
 *  issued to `last_insert_rowid()`. A number already issued fails the batch on the primary key of
 *  `issued_number`, and the caller tries another (architecture 3.9). */
export function newPatientStatements(
  db: D1Database,
  row: NewPatientRow,
  number: string,
): D1PreparedStatement[] {
  const columns = [
    ...FIELD_COLUMNS,
    'verified',
    'possible_duplicate',
    'consent_at',
    'consent_by',
    'created_at',
    'created_by',
    'acting_admin',
  ] as const
  const names = [...columns, 'consent_source', ...CODE_COLUMNS]
  const marks = names.map((_, i) => `?${String(i + 1)}`).join(', ')
  const values: D1Value[] = [
    ...columns.map((c) => row[c]),
    row.consent_source ?? null,
    ...codes(row),
  ]
  return [
    db.prepare(`INSERT INTO patient (${names.join(', ')}) VALUES (${marks})`).bind(...values),
    db
      .prepare(
        `INSERT INTO issued_number (number, patient_id, issued_at)
         VALUES (?1, last_insert_rowid(), ?2)`,
      )
      .bind(number, row.created_at),
  ]
}

export function patientById(db: D1Database, id: number): Promise<PatientRow | null> {
  // (change request admin-delete-tombstone) A deleted record is not found (404).
  return first<PatientRow>(
    db,
    `SELECT ${COLUMNS} FROM patient p WHERE p.id = ?1 AND p.deleted_at IS NULL`,
    id,
  )
}

export async function patientIdByNumber(db: D1Database, number: string): Promise<number | null> {
  const row = await first<{ id: number }>(
    db,
    `SELECT n.patient_id AS id FROM issued_number n JOIN patient p ON p.id = n.patient_id
     WHERE n.number = ?1 AND p.deleted_at IS NULL`,
    number,
  )
  return row?.id ?? null
}

/** The other numbers that point at the record (aliases after a merge, R63). */
export async function aliasesOf(db: D1Database, id: number, own: string): Promise<string[]> {
  const rows = await all<{ number: string }>(
    db,
    'SELECT number FROM issued_number WHERE patient_id = ?1 AND number <> ?2 ORDER BY issued_at',
    id,
    own,
  )
  return rows.map((r) => r.number)
}

export interface Likeness {
  mobile: string | null
  landline: string | null
  email: string | null
  nationalCode: string | null
  passport: string | null
  nameKey: string
  /** (cr-11) '' when no English spelling was given. */
  nameKeyEn: string
}

/** R61: every record (archived ones too, merged ones not) with the same mobile, landline, email,
 *  national code, passport or name key; each by an indexed equality. At most 50. */
export function similarPatients(
  db: D1Database,
  like: Likeness,
): Promise<
  (PatientRow & {
    m_tel: number
    m_landline: number
    m_email: number
    m_nid: number
    m_passport: number
    m_name: number
  })[]
> {
  return all(
    db,
    `SELECT ${COLUMNS},
       (p.mobile = ?1) AS m_tel, (p.landline = ?2) AS m_landline, (p.email = ?3) AS m_email,
       (p.national_code = ?4) AS m_nid, (p.passport_no = ?5) AS m_passport,
       (p.name_key IN (?6, ?7) OR p.name_key_en IN (?6, ?7)) AS m_name
     FROM patient p
     WHERE p.merged_into IS NULL AND p.deleted_at IS NULL AND (p.mobile = ?1 OR p.landline = ?2 OR p.email = ?3
       OR p.national_code = ?4 OR p.passport_no = ?5 OR p.name_key IN (?6, ?7)
       OR p.name_key_en IN (?6, ?7))
     ORDER BY p.id DESC LIMIT 50`,
    like.mobile,
    like.landline,
    like.email,
    like.nationalCode,
    like.passport,
    like.nameKey,
    // An empty English name matches nothing.
    like.nameKeyEn === '' ? null : like.nameKeyEn,
  )
}

export type PatientLookup =
  | { by: 'number'; number: string }
  | { by: 'nid'; nid: string }
  | { by: 'phone'; e164: string }
  | { by: 'email'; email: string }
  | { by: 'passport'; passport: string }
  | { by: 'name'; key: string }

/** R62: records for a staff search, newest first, at most `limit` (51, so the page can say there
 *  are more). Archived ones only when `archived`; merged ones never (their numbers find the kept
 *  record). A name is a substring of `name_key`. */
export function searchPatients(
  db: D1Database,
  q: PatientLookup,
  archived: boolean,
  limit: number,
): Promise<PatientRow[]> {
  const where: Record<PatientLookup['by'], string> = {
    number: 'p.id = (SELECT patient_id FROM issued_number WHERE number = ?1)',
    nid: 'p.national_code = ?1',
    phone: '(p.mobile = ?1 OR p.landline = ?1)',
    email: 'p.email = ?1',
    passport: 'p.passport_no = ?1',
    name: '(instr(p.name_key, ?1) > 0 OR instr(p.name_key_en, ?1) > 0)',
  }
  const value =
    q.by === 'number'
      ? q.number
      : q.by === 'nid'
        ? q.nid
        : q.by === 'phone'
          ? q.e164
          : q.by === 'email'
            ? q.email
            : q.by === 'passport'
              ? q.passport
              : q.key
  return all<PatientRow>(
    db,
    `SELECT ${COLUMNS} FROM patient p
     WHERE ${where[q.by]} AND p.merged_into IS NULL AND p.deleted_at IS NULL AND (?2 = 1 OR p.archived_at IS NULL)
     ORDER BY p.id DESC LIMIT ?3`,
    value,
    archived ? 1 : 0,
    limit,
  )
}

/** R60: the record's details as a form saves them. One statement; 0 when it is gone or merged. */
export function updatePatientStatement(
  db: D1Database,
  id: number,
  fields: PatientFields,
): D1PreparedStatement {
  const sets = [...FIELD_COLUMNS, ...CODE_COLUMNS]
    .map((c, i) => `${c} = ?${String(i + 2)}`)
    .join(', ')
  // (cr-11) A saved form clears "check the name".
  return db
    .prepare(
      `UPDATE patient SET ${sets}, name_check = 0
       WHERE id = ?1 AND merged_into IS NULL AND deleted_at IS NULL`,
    )
    .bind(id, ...FIELD_COLUMNS.map((c) => fields[c]), ...codes(fields))
}

/** R52, BA-52: verified, and the possible-duplicate mark cleared. */
export function verifyPatientStatement(db: D1Database, id: number): D1PreparedStatement {
  return db
    .prepare(
      `UPDATE patient SET verified = 1, possible_duplicate = 0
       WHERE id = ?1 AND merged_into IS NULL AND deleted_at IS NULL`,
    )
    .bind(id)
}

// ---------- Links (R65, R66) ----------

export interface LinkRow {
  login_id: number
  sign_in: string
  email: string | null
  role: string
  status: 'active' | 'disabled'
  must_change: number
  relationship: string
}

/** The logins linked to a record, oldest link first. */
export function linksOfPatient(db: D1Database, patientId: number): Promise<LinkRow[]> {
  return all<LinkRow>(
    db,
    `SELECT l.id AS login_id, l.sign_in, l.email, l.role, l.status, l.must_change, lp.relationship
     FROM login_patient lp JOIN login l ON l.id = lp.login_id
     WHERE lp.patient_id = ?1 ORDER BY lp.id`,
    patientId,
  )
}

// ---------- Writes beside a deletion (contract 1.27.11, Q11 d; bug cr-11-sit4-pen-01) ----------

/** SQL: true while the record `id` (a column, a parameter or a subquery from this code, never a
 *  value) is live: not deleted and not merged away. */
export const patientLive = (id: string): string =>
  `EXISTS (SELECT 1 FROM patient lr WHERE lr.id = ${id} AND lr.merged_into IS NULL
    AND lr.deleted_at IS NULL)`

/** Whether the record is live now: what a route asks after a write wrote nothing (then 404). */
export async function isLiveRecord(db: D1Database, id: number): Promise<boolean> {
  const row = await first<{ n: number }>(db, `SELECT ${patientLive('?1')} AS n`, id)
  return row?.n === 1
}

/** A statement that fails, and so undoes its whole batch, unless `condition` is true when it
 *  runs: for a batch of which no part may be stored (a new record with its number, login, link and
 *  history lines). It writes nothing when the condition holds. */
export function mustHold(
  db: D1Database,
  condition: string,
  ...values: D1Value[]
): D1PreparedStatement {
  return db
    .prepare(
      `INSERT INTO attempt (kind, subject, at) SELECT NULL, NULL, NULL WHERE NOT (${condition})`,
    )
    .bind(...values)
}

/** True for the error of a `mustHold` statement. */
export const wasNotHeld = (err: unknown): boolean =>
  err instanceof Error && err.message.includes('NOT NULL constraint failed: attempt.')

/** A link of a login to a record, for the caller's batch. The login is an id, or a sign-in made
 *  earlier in the same batch; the record is an id, or a number issued earlier in the batch.
 *  It writes only while the record is live and the login is not removed (bug cr-11-sit4-pen-01). */
export function linkStatement(
  db: D1Database,
  link: {
    login: number | { signIn: string }
    patient: number | { number: string }
    relationship: string
    at: number
    by: number | null
    actingAdmin: number | null
    /** (bug cr-11-sit2-pen-01) Written only while the pair is not linked and, for `self`, neither
     *  the login nor the record has a self link: two requests at once make one link, and the other
     *  changes no row (`meta.changes`). */
    onlyIfFree?: boolean
    /** Written only when the statement before it in the batch wrote its row. */
    afterChange?: boolean
  },
): D1PreparedStatement {
  const login = typeof link.login === 'number' ? '?1' : '(SELECT id FROM login WHERE sign_in = ?1)'
  const patient =
    typeof link.patient === 'number'
      ? '?2'
      : '(SELECT patient_id FROM issued_number WHERE number = ?2)'
  const guards = [
    patientLive(patient),
    loginKept(login),
    ...(link.onlyIfFree === true
      ? [
          `NOT EXISTS (SELECT 1 FROM login_patient WHERE login_id = ${login}
             AND (patient_id = ${patient} OR (?3 = 'self' AND relationship = 'self')))`,
          `NOT EXISTS (SELECT 1 FROM login_patient WHERE ?3 = 'self' AND patient_id = ${patient}
             AND relationship = 'self')`,
        ]
      : []),
    ...(link.afterChange === true ? ['changes() = 1'] : []),
  ]
  return db
    .prepare(
      `INSERT INTO login_patient (login_id, patient_id, relationship, created_at, created_by, acting_admin)
       SELECT ${login}, ${patient}, ?3, ?4, ?5, ?6 WHERE ${guards.join(' AND ')}`,
    )
    .bind(
      typeof link.login === 'number' ? link.login : link.login.signIn,
      typeof link.patient === 'number' ? link.patient : link.patient.number,
      link.relationship,
      link.at,
      link.by,
      link.actingAdmin,
    )
}

/** Whether the record already has a login with a self link (R66: own_login only without one). */
export async function hasSelfLink(db: D1Database, patientId: number): Promise<boolean> {
  const row = await first<{ n: number }>(
    db,
    "SELECT count(*) AS n FROM login_patient WHERE patient_id = ?1 AND relationship = 'self'",
    patientId,
  )
  return (row?.n ?? 0) > 0
}

/** (cr-11-T4, Q13) The email of the record's own (`self`) login, and whether another login holds
 *  the record's address; null when the record has no own login. */
export function ownLoginEmail(
  db: D1Database,
  patientId: number,
  recordEmail: string,
): Promise<{ email: string | null; held: number } | null> {
  return first(
    db,
    `SELECT l.email, EXISTS (SELECT 1 FROM login o WHERE o.email = ?2 AND o.id <> l.id) AS held
     FROM login_patient lp JOIN login l ON l.id = lp.login_id
     WHERE lp.patient_id = ?1 AND lp.relationship = 'self' ORDER BY lp.id LIMIT 1`,
    patientId,
    recordEmail,
  )
}

/** The records a patient login may open (its links), not archived, oldest link first (DS-65). */
export function patientsOfLogin(
  db: D1Database,
  loginId: number,
): Promise<(PatientRow & { relationship: string })[]> {
  return all(
    db,
    `SELECT ${COLUMNS}, lp.relationship FROM login_patient lp JOIN patient p ON p.id = lp.patient_id
     WHERE lp.login_id = ?1 AND p.archived_at IS NULL AND p.merged_into IS NULL AND p.deleted_at IS NULL ORDER BY lp.id`,
    loginId,
  )
}

/** R65: a link removed (R66: the other logins keep theirs). */
export function unlinkStatement(
  db: D1Database,
  loginId: number,
  patientId: number,
): D1PreparedStatement {
  return db
    .prepare('DELETE FROM login_patient WHERE login_id = ?1 AND patient_id = ?2')
    .bind(loginId, patientId)
}

// ---------- The portal's open record (session.current_patient, R86) ----------

export async function currentPatientOf(db: D1Database, sessionId: number): Promise<number | null> {
  const row = await first<{ p: number | null }>(
    db,
    'SELECT current_patient AS p FROM session WHERE id = ?1',
    sessionId,
  )
  return row?.p ?? null
}

export function setCurrentPatientStatement(
  db: D1Database,
  sessionId: number,
  patientId: number,
): D1PreparedStatement {
  return db
    .prepare(`UPDATE session SET current_patient = ?2 WHERE id = ?1 AND ${patientLive('?2')}`)
    .bind(sessionId, patientId)
}

export interface NextVisitRow {
  id: number
  starts_at: number
  ends_at: number
  reason: string
  doctor_id: number
  title: 'doctor' | 'optometrist'
  name_fa: string
  name_en: string
  /** (cr-11-T112, Q22) 1: its time must change. */
  must_change: 0 | 1
}

/** The record's next booked visit after `now`, with its calendar (PortalHomeVM.next). */
export function nextVisitOf(
  db: D1Database,
  patientId: number,
  now: number,
): Promise<NextVisitRow | null> {
  return first<NextVisitRow>(
    db,
    `SELECT b.id, b.starts_at, b.ends_at, b.reason, b.doctor_id, d.title, d.name_fa, d.name_en,
       b.closure_id IS NOT NULL AS must_change
     FROM booking b JOIN doctor d ON d.id = b.doctor_id
     WHERE b.patient_id = ?1 AND b.status = 'booked' AND b.visit_state IS NULL AND b.starts_at > ?2
     ORDER BY b.starts_at LIMIT 1`,
    patientId,
    now,
  )
}

/** (cr-8-T18, R69) The records of a day's bookings, one read; merged ones are left out. */
export function patientsByIds(db: D1Database, ids: readonly number[]): Promise<PatientRow[]> {
  if (ids.length === 0) return Promise.resolve([])
  return all<PatientRow>(
    db,
    `SELECT ${COLUMNS} FROM patient p WHERE p.id IN (SELECT value FROM json_each(?1)) AND p.merged_into IS NULL AND p.deleted_at IS NULL`,
    JSON.stringify(ids),
  )
}

/** (cr-8-T18, R70, BA-62) Likely records for a booking at check-in: the same phone first, then the
 *  same loose name, then the typed patient-number hint; records not merged and not deleted (an
 *  archived one is listed, marked), each by an indexed equality, at most 50. */
export function likelyPatients(
  db: D1Database,
  like: { phone: string; nameKey: string; hint: string | null },
): Promise<(PatientRow & { m_tel: number; m_name: number; m_hint: number })[]> {
  return all(
    db,
    `SELECT ${COLUMNS}, (p.mobile = ?1 OR p.landline = ?1) AS m_tel, 
       (p.name_key = ?2 OR p.name_key_en = ?2) AS m_name,
       coalesce(p.id = (SELECT patient_id FROM issued_number WHERE number = ?3), 0) AS m_hint
     FROM patient p
     WHERE p.merged_into IS NULL AND p.deleted_at IS NULL AND (p.mobile = ?1 OR p.landline = ?1
       OR p.name_key = ?2 OR p.name_key_en = ?2 OR p.id = (SELECT patient_id FROM issued_number WHERE number = ?3))
     ORDER BY m_tel DESC, m_name DESC, p.id DESC LIMIT 50`,
    like.phone,
    like.nameKey,
    like.hint,
  )
}

/** Q7: the names of the person behind a login, in both scripts: the login's own (staff) and its
 *  self record's. */
export async function ownNames(db: D1Database, loginId: number): Promise<string[]> {
  const row = await first<Record<string, string | null>>(
    db,
    `SELECT l.name_fa, l.name_en, p.first_name, p.last_name, p.first_name_en, p.last_name_en
     FROM login l
     LEFT JOIN login_patient lp ON lp.login_id = l.id AND lp.relationship = 'self'
     LEFT JOIN patient p ON p.id = lp.patient_id AND p.deleted_at IS NULL
     WHERE l.id = ?1`,
    loginId,
  )
  return Object.values(row ?? {}).filter((v): v is string => v !== null && v !== '')
}

export async function selfRecordWithoutAgreement(
  db: D1Database,
  loginId: number,
): Promise<boolean> {
  const row = await first<{ id: number }>(
    db,
    `SELECT p.id FROM login_patient lp JOIN patient p ON p.id = lp.patient_id
     WHERE lp.login_id = ?1 AND lp.relationship = 'self' AND p.consent_at IS NULL
       AND p.deleted_at IS NULL`,
    loginId,
  )
  return row !== null
}

/** Q8: the tick at the first sign-in, on the self record that has none. */
export function firstSignInAgreementStatement(
  db: D1Database,
  loginId: number,
  at: number,
): D1PreparedStatement {
  return db
    .prepare(
      `UPDATE patient SET consent_at = ?2, consent_by = NULL, consent_source = 'first_sign_in'
       WHERE consent_at IS NULL AND deleted_at IS NULL AND id IN
         (SELECT patient_id FROM login_patient WHERE login_id = ?1 AND relationship = 'self')`,
    )
    .bind(loginId, at)
}

/** What a booking is matched by (Q23): its phone, its name in either script, the typed number. */
export interface MatchSought {
  booking: number
  phone: string | null
  name: string | null
  nameEn: string | null
  hint: string | null
}

export interface MatchHit {
  booking: number
  id: number
  number: string
  first_name: string
  last_name: string
  first_name_en: string
  last_name_en: string
  birth_date: string | null
  verified: number
  possible_duplicate: number
  archived_at: number | null
  m_number: number
  m_tel: number
  m_name: number
}

const SOUGHT = (key: string) => `json_extract(value, '$.${key}')`

/** (cr-11-T109, R70a) Every record that agrees with one of these bookings on something, in one
 *  statement whatever their number: each branch is an indexed equality (CROSS JOIN keeps the
 *  bookings on the outside). Merged and deleted (so also sealed) records are never read. A null
 *  matches nothing. */
export function matchHits(db: D1Database, sought: readonly MatchSought[]): Promise<MatchHit[]> {
  // D1 takes at most five terms in a compound SELECT: the two scripts of a name are one IN.
  const branch = (how: number, on: string) =>
    `SELECT s.booking, p.id, ${String(how)} AS how FROM s CROSS JOIN patient p ON ${on}`
  return all<MatchHit>(
    db,
    `WITH s AS (SELECT ${SOUGHT('booking')} AS booking, ${SOUGHT('phone')} AS phone,
         ${SOUGHT('name')} AS name, ${SOUGHT('nameEn')} AS name_en, ${SOUGHT('hint')} AS hint
       FROM json_each(?1)),
     hit AS (
       ${branch(2, 'p.mobile = s.phone')}
       UNION ALL ${branch(2, 'p.landline = s.phone')}
       UNION ALL ${branch(3, 'p.name_key IN (s.name, s.name_en)')}
       UNION ALL ${branch(3, 'p.name_key_en IN (s.name, s.name_en)')}
       UNION ALL SELECT s.booking, n.patient_id, 1 FROM s
         CROSS JOIN issued_number n ON n.number = s.hint)
     SELECT hit.booking, p.id, ${NUMBER} AS number, p.first_name, p.last_name, p.first_name_en,
       p.last_name_en, p.birth_date, p.verified, p.possible_duplicate, p.archived_at,
       max(hit.how = 1) AS m_number, max(hit.how = 2) AS m_tel, max(hit.how = 3) AS m_name
     FROM hit CROSS JOIN patient p ON p.id = hit.id
     WHERE p.merged_into IS NULL AND p.deleted_at IS NULL
     GROUP BY hit.booking, p.id`,
    JSON.stringify(sought),
  )
}
