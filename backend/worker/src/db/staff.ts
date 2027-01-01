// Queries on `login`, `session` and `staff_notice` (architecture 3.9 and section 4, migration 0003;
// R50 to R55; ported from cr-7's staff_account queries). The R55 limits are guarded statements, as
// the check limit is (db/attempts.ts): the lock and the pause are decided inside the writes.
// Functions named `...Statement` return a bound statement for the caller's batch().
import type { AnyCr11Notice, PortalNotice, Role } from '@clinic/shared/core'
import type { D1Database, D1PreparedStatement, D1Value } from '../bindings.js'
import { recordOpen } from './live.js'
import { all, changes, first, insertedId } from './run.js'
import { nameFor } from '@clinic/shared/core'

export type Notice = 'corrected' | 'deleted' | PortalNotice | AnyCr11Notice

export interface LoginRow {
  id: number
  sign_in: string
  email: string | null
  role: Role
  name_fa: string
  name_en: string
  password_hash: string
  must_change: number
  otp_expires_at: number | null
  status: 'active' | 'disabled'
  paused_until: number | null
}

/** Contract Q11 (e) (bug cr-11-sit4-functional-06): a login a deletion removed. Its row stays
 *  for the messages that point to it (db/erase.ts empties it), and it is in no list, count,
 *  look-up or export and has no address. As SQL on `login` (the table or its alias), and on a row
 *  read. A staff login is never one: its sign-in is an email, which may begin with any word. */
export const removedLogin = (login: string): string =>
  `(${login}.role = 'patient' AND ${login}.sign_in GLOB 'erased-*')`
export const isRemovedLogin = (login: { role: string; sign_in: string }): boolean =>
  login.role === 'patient' && login.sign_in.startsWith('erased-')

/** (contract 1.27.11, Q11 d; bug cr-11-sit4-pen-01) SQL: true while the login `id` (a column, a
 *  parameter or a subquery from this code, never a value) is not removed. Every write that names
 *  a login carries it in its own statement. */
export const loginKept = (id: string): string =>
  `EXISTS (SELECT 1 FROM login kl WHERE kl.id = ${id} AND NOT ${removedLogin('kl')})`

const LOGIN_COLUMNS = `id, sign_in, email, role, name_fa, name_en, password_hash, must_change,
  otp_expires_at, status, paused_until`

/** The login a sign-in names (R50): a number is the sign-in itself, an email is matched in lower
 *  case, a cr-7 user name without regard to case. */
export function loginBySignIn(
  db: D1Database,
  by:
    | { kind: 'number'; number: string }
    | { kind: 'email'; email: string }
    | { kind: 'name'; name: string },
): Promise<LoginRow | null> {
  if (by.kind === 'email') {
    return first<LoginRow>(db, `SELECT ${LOGIN_COLUMNS} FROM login WHERE email = ?1`, by.email)
  }
  if (by.kind === 'number') {
    return first<LoginRow>(db, `SELECT ${LOGIN_COLUMNS} FROM login WHERE sign_in = ?1`, by.number)
  }
  return first<LoginRow>(
    db,
    `SELECT ${LOGIN_COLUMNS} FROM login WHERE lower(sign_in) = ?1 ORDER BY id LIMIT 1`,
    by.name,
  )
}

export function loginById(db: D1Database, id: number): Promise<LoginRow | null> {
  return first<LoginRow>(db, `SELECT ${LOGIN_COLUMNS} FROM login WHERE id = ?1`, id)
}

/** A doctor login's title (R57: it changes the name shown only), or null. */
export async function doctorTitle(
  db: D1Database,
  loginId: number,
): Promise<'doctor' | 'optometrist' | null> {
  const row = await first<{ title: 'doctor' | 'optometrist' }>(
    db,
    'SELECT title FROM doctor WHERE login_id = ?1',
    loginId,
  )
  return row?.title ?? null
}

/** The subject of a pause row (R55): `all`'s keyed hash, marked, in `attempt`. */
const pauseOf = (all: string): string => `pause|${all}`

/** R55, before the password is checked: takes one place for the login as typed from this client
 *  (`perClient`) while it has fewer than `max` wrong tries after `since`, and no pause row for the
 *  login as typed from all clients (`all`) was written after `pausedSince`. Returns the place's
 *  id, or null when locked (nothing counted). The pause is decided from `attempt` rows, never from
 *  a `login` row, so a typed login that exists and one that does not are paused alike (bug
 *  cr-8-sit1-pen-01). One statement, so concurrent tries cannot pass the limit together. */
export async function takeSignInPlace(
  db: D1Database,
  subjects: { perClient: string; all: string },
  window: { at: number; since: number; max: number; pausedSince: number },
): Promise<number | null> {
  const result = await db
    .prepare(
      `INSERT INTO attempt (kind, subject, at) SELECT 'sign-in', ?1, ?3
       WHERE (SELECT count(*) FROM attempt WHERE kind = 'sign-in' AND subject = ?1 AND at > ?4) < ?5
         AND NOT EXISTS (SELECT 1 FROM attempt
           WHERE kind = 'sign-in' AND subject = ?2 AND at > ?6)`,
    )
    .bind(
      subjects.perClient,
      pauseOf(subjects.all),
      window.at,
      window.since,
      window.max,
      window.pausedSince,
    )
    .run()
  return insertedId(result)
}

/** (cr-8-sit2-pen-05) A refused sign-in marks the lock it met, once per client and window: the
 *  insert changes a row only on the first refusal, so the caller's `sign_in_locked` audit line
 *  (afterChange) is written when a lock begins, not on every refused request. */
export function lockMarkStatement(
  db: D1Database,
  perClient: string,
  window: { at: number; since: number },
): D1PreparedStatement {
  return db
    .prepare(
      `INSERT INTO attempt (kind, subject, at) SELECT 'sign-in', ?1, ?2
       WHERE NOT EXISTS (SELECT 1 FROM attempt WHERE kind = 'sign-in' AND subject = ?1 AND at > ?3)`,
    )
    .bind(`locked|${perClient}`, window.at, window.since)
}

/** (cr-8-sit4-performance-1) The subject of a lock row: the id of the login a pause row's typed
 *  sign-in named, so the users table reads who is locked with no hashing. Ids sort between
 *  `lock|` and `lock}`, so the read is a range on the index attempt_subject. */
export const LOCK_PREFIX = 'lock|'
const lockOf = (loginId: number): string => `${LOCK_PREFIX}${String(loginId)}`

/** R55, after a wrong password: count it for the login as typed from all clients (`all`) and,
 *  when that makes `max` after `since`, write a pause row (takeSignInPlace reads it). For the
 *  caller's batch, beside its audit line. The same for a login that exists and one that does not.
 *  (cr-8-sit4-performance-1) When the typed sign-in is a login's (`loginId`, already read by the
 *  caller), a lock row with its id is written under the same condition; nothing reads it to
 *  decide a sign-in, so every answer stays the same whether or not the login exists. */
export function wrongSignInStatements(
  db: D1Database,
  all: string,
  window: { at: number; since: number; max: number },
  loginId: number | null,
): D1PreparedStatement[] {
  const whenPaused = `WHERE (SELECT count(*) FROM attempt
           WHERE kind = 'sign-in' AND subject = ?1 AND at > ?4) >= ?5`
  return [
    db
      .prepare("INSERT INTO attempt (kind, subject, at) VALUES ('sign-in', ?1, ?2)")
      .bind(all, window.at),
    db
      .prepare(`INSERT INTO attempt (kind, subject, at) SELECT 'sign-in', ?2, ?3 ${whenPaused}`)
      .bind(all, pauseOf(all), window.at, window.since, window.max),
    ...(loginId === null
      ? []
      : [
          db
            .prepare(
              `INSERT INTO attempt (kind, subject, at) SELECT 'sign-in', ?2, ?3 ${whenPaused}`,
            )
            .bind(all, lockOf(loginId), window.at, window.since, window.max),
        ]),
  ]
}

/** R51: a one-time password signs in once. Spends it (the expiry becomes now) only while it is
 *  still valid; false when another sign-in spent it first or it has expired. */
export async function spendOneTimePassword(
  db: D1Database,
  loginId: number,
  now: number,
): Promise<boolean> {
  const n = await changes(
    db,
    `UPDATE login SET otp_expires_at = ?2
     WHERE id = ?1 AND must_change = 1 AND otp_expires_at > ?2`,
    loginId,
    now,
  )
  return n === 1
}

export function signedInStatement(
  db: D1Database,
  loginId: number,
  now: number,
): D1PreparedStatement {
  return db
    .prepare(`UPDATE login SET last_sign_in_at = ?2 WHERE id = ?1 AND ${loginKept('?1')}`)
    .bind(loginId, now)
}

/** R53: the new hash, must_change cleared, the one-time password and a pause lifted. */
export function setPasswordStatement(
  db: D1Database,
  loginId: number,
  hash: string,
): D1PreparedStatement {
  return db
    .prepare(
      `UPDATE login SET password_hash = ?2, must_change = 0, otp_expires_at = NULL,
       paused_until = NULL WHERE id = ?1 AND NOT ${removedLogin('login')}`,
    )
    .bind(loginId, hash)
}

/** R51 and R54: a new one-time password, valid until `expires`, which ends every session of the
 *  login in the same batch. The first statement is the login's write: it changes no row for a
 *  removed login (Q11 d). */
export function oneTimePasswordStatements(
  db: D1Database,
  loginId: number,
  hash: string,
  expires: number,
  at: number,
): D1PreparedStatement[] {
  return [
    db
      .prepare(
        `UPDATE login SET password_hash = ?2, must_change = 1, otp_expires_at = ?3,
         paused_until = NULL WHERE id = ?1 AND NOT ${removedLogin('login')}`,
      )
      .bind(loginId, hash, expires),
    ...endSessionsStatements(db, at, 'account_id = ?1', loginId),
  ]
}

/** (cr-8-T11, T12) A new login, for the caller's batch. Patient logins sign in with their number
 *  (`signIn`), staff with their email (also their sign-in). */
export function newLoginStatement(
  db: D1Database,
  row: {
    signIn: string
    email: string | null
    role: Role
    nameFa: string
    nameEn: string
    hash: string
    otpExpiresAt: number | null
    at: number
    by: number | null
    /** (cr-8-sit3-functional-2, R50) The email is stored only when no other login holds it
     *  (checked inside the insert); else the login gets none. */
    emailIfFree?: boolean
    /** (bug cr-11-sit2-pen-01) Not made when the sign-in is taken or this record already has a
     *  self link (checked inside the insert), so no login is left without its link, nor when the
     *  record is no longer live (bug cr-11-sit4-pen-01). */
    unlessSelfLinked?: number
  },
): D1PreparedStatement {
  const email =
    row.emailIfFree === true
      ? '(SELECT ?2 WHERE NOT EXISTS (SELECT 1 FROM login WHERE email = ?2))'
      : '?2'
  const values = `?1, ${email}, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10`
  const guarded = row.unlessSelfLinked !== undefined
  return db
    .prepare(
      `INSERT INTO login (sign_in, email, role, name_fa, name_en, password_hash, must_change,
         otp_expires_at, created_at, created_by)
       ${
         guarded
           ? `SELECT ${values} WHERE NOT EXISTS (SELECT 1 FROM login WHERE sign_in = ?1)
                AND NOT EXISTS (SELECT 1 FROM login_patient WHERE patient_id = ?11
                  AND relationship = 'self')
                AND EXISTS (SELECT 1 FROM patient WHERE id = ?11 AND merged_into IS NULL
                  AND deleted_at IS NULL)`
           : `VALUES (${values})`
       }`,
    )
    .bind(
      row.signIn,
      row.email,
      row.role,
      row.nameFa,
      row.nameEn,
      row.hash,
      row.otpExpiresAt === null ? 0 : 1,
      row.otpExpiresAt,
      row.at,
      row.by,
      ...(row.unlessSelfLinked === undefined ? [] : [row.unlessSelfLinked]),
    )
}

/** R65: a patient login by its sign-in number or its email (lower case); null for any other. */
export function patientLoginBy(
  db: D1Database,
  by: { number: string } | { email: string },
): Promise<LoginRow | null> {
  return 'number' in by
    ? first<LoginRow>(
        db,
        `SELECT ${LOGIN_COLUMNS} FROM login WHERE sign_in = ?1 AND role = 'patient'`,
        by.number,
      )
    : first<LoginRow>(
        db,
        `SELECT ${LOGIN_COLUMNS} FROM login WHERE email = ?1 AND role = 'patient'`,
        by.email,
      )
}

/** P12: takes a once-only form's token; false when it was taken before (the answer is then
 *  409 `token_reused`, no password shown). Kept a day, as every `attempt` row. */
export async function takeFormToken(db: D1Database, token: string, at: number): Promise<boolean> {
  const n = await changes(
    db,
    `INSERT INTO attempt (kind, subject, at) SELECT 'otp', ?1, ?2
     WHERE NOT EXISTS (SELECT 1 FROM attempt WHERE kind = 'otp' AND subject = ?1)`,
    `form|${token}`,
    at,
  )
  return n === 1
}

/** Whether a once-only form's token was taken before (read only: a similar-patient step keeps the
 *  token for the "create anyway" that follows). */
export async function formTokenTaken(db: D1Database, token: string): Promise<boolean> {
  const row = await first<{ n: number }>(
    db,
    "SELECT count(*) AS n FROM attempt WHERE kind = 'otp' AND subject = ?1",
    `form|${token}`,
  )
  return (row?.n ?? 0) > 0
}

// ---------- Sessions ----------

export interface SessionRow {
  id: number
  account_id: number
  csrf: string
  created_at: number
  last_seen_at: number
  role: Role
  sign_in: string
  email: string | null
  name_fa: string
  name_en: string
  must_change: number
  status: 'active' | 'disabled'
  acting_as: number | null
  /** (cr-8-T16) While acting: when it started, and the acted-as login's columns (null otherwise). */
  acting_since: number | null
  a_role: Role | null
  a_sign_in: string | null
  a_email: string | null
  a_name_fa: string | null
  a_name_en: string | null
  a_status: 'active' | 'disabled' | null
  /** (cr-8-sit4-functional-2) While acting: the name on the acted-as login's own record, or ''. */
  a_self_name: string
}

/** (cr-11-arch-3, Q11 d) No session for a login removed meanwhile: nothing is written. */
export function sessionInsertStatement(
  db: D1Database,
  row: { hash: string; login: number; csrf: string; at: number },
): D1PreparedStatement {
  return db
    .prepare(
      `INSERT INTO session (token_hash, account_id, csrf, created_at, last_seen_at)
       SELECT ?1, ?2, ?3, ?4, ?4 WHERE ${loginKept('?2')}`,
    )
    .bind(row.hash, row.login, row.csrf, row.at)
}

export async function sessionByHash(db: D1Database, hash: string): Promise<SessionRow | null> {
  const row = await first<SessionRow & { self_first_en: string; self_last_en: string }>(
    db,
    `SELECT s.id, s.account_id, s.csrf, s.created_at, s.last_seen_at, s.acting_as, s.acting_since,
       l.role, l.sign_in, l.email, l.name_fa, l.name_en, l.must_change, l.status,
       a.role AS a_role, a.sign_in AS a_sign_in, a.email AS a_email, a.name_fa AS a_name_fa,
       a.name_en AS a_name_en, a.status AS a_status, ${selfNameSql('s.acting_as')} AS a_self_name,
       ${selfSpellingSql('s.acting_as')}
     FROM session s JOIN login l ON l.id = s.account_id
       LEFT JOIN login a ON a.id = s.acting_as
     WHERE s.token_hash = ?1`,
    hash,
  )
  if (row === null) return null
  if (row.acting_as === null) return row
  // (cr-11-T175, Q25) While acting, an English page names the person by their spelling.
  const spelled = selfNameFor('en', { ...row, self_name: row.a_self_name })
  return { ...row, a_name_en: (row.a_name_en ?? '') || spelled }
}

/** (cr-8-T16; R58, D41) The admin's session starts acting as `login`, with the reason: only when
 *  it is not acting already and `login` is an active login that is not an admin's. */
export function actStartStatement(
  db: D1Database,
  sessionId: number,
  login: number,
  reason: string,
  at: number,
): D1PreparedStatement {
  return db
    .prepare(
      `UPDATE session SET acting_as = ?2, acting_reason = ?3, acting_since = ?4
       WHERE id = ?1 AND acting_as IS NULL
         AND EXISTS (SELECT 1 FROM login WHERE id = ?2 AND role <> 'admin' AND status = 'active')`,
    )
    .bind(sessionId, login, reason, at)
}

/** (cr-8-T16) The act of the session ends; changes nothing when it is not acting. */
export function actEndStatement(db: D1Database, sessionId: number): D1PreparedStatement {
  return db
    .prepare(
      `UPDATE session SET acting_as = NULL, acting_reason = NULL, acting_since = NULL
       WHERE id = ?1 AND acting_as IS NOT NULL`,
    )
    .bind(sessionId)
}

export interface ActableLoginRow {
  id: number
  sign_in: string
  email: string | null
  role: Role
  name_fa: string
  name_en: string
  status: 'active' | 'disabled'
  created_at: number
  last_sign_in_at: number | null
  title: 'doctor' | 'optometrist' | null
  /** The patient numbers linked to the login, comma-separated, or null. */
  linked: string | null
  /** (cr-8-sit4-functional-2) The name on its own record, or ''. */
  self_name: string
}

/** (cr-8-sit4-functional-2, R84, R58) The name on a login's own (self-linked) record, '' when it
 *  has none (a staff login, or a guardian-only login). `login` is the SQL of the login's id. Read
 *  through the unique index login_patient_one_self. */
const selfSql = (login: string, value: string): string =>
  `coalesce((SELECT ${value} FROM login_patient lp
     JOIN patient p ON p.id = lp.patient_id
     WHERE lp.login_id = ${login} AND lp.relationship = 'self'), '')`
export const selfNameSql = (login: string): string =>
  selfSql(login, "trim(p.first_name || ' ' || p.last_name)")
/** (bug cr-11-sit11-functional-1, R2b) That record's English spelling as one text, to search. */
export const selfSpellingNameSql = (login: string): string =>
  selfSql(login, "trim(p.first_name_en || ' ' || p.last_name_en)")
/** (cr-11-T175, Q25) The two parts of that record's English spelling, as two columns. */
export const selfSpellingSql = (login: string): string =>
  `${selfSql(login, 'p.first_name_en')} AS self_first_en,
     ${selfSql(login, 'p.last_name_en')} AS self_last_en`

/** (cr-11-T175, Q25) The self record's name in the page's language, '' without one. */
export const selfNameFor = (
  lang: 'fa' | 'en',
  r: { self_name: string; self_first_en?: string; self_last_en?: string },
): string =>
  nameFor(lang, { first: r.self_name, last: '', firstEn: r.self_first_en, lastEn: r.self_last_en })

/** A login's display name (tech lead's decision, cr-8 cycle 10): its own name in the page's
 *  language, else the name on its own record, else its sign-in. */
export function displayName(
  r: {
    name_fa: string
    name_en: string
    self_name: string
    self_first_en?: string
    self_last_en?: string
    sign_in: string
  },
  lang: 'fa' | 'en',
): string {
  return (lang === 'fa' ? r.name_fa : r.name_en) || selfNameFor(lang, r) || r.sign_in
}

export async function touchSession(db: D1Database, id: number, at: number): Promise<void> {
  await changes(db, 'UPDATE session SET last_seen_at = ?2 WHERE id = ?1', id, at)
}

/** (bug cr-11-sit1-pen-01; BA-111, R58) The `act_end` line of every session under `where` that is
 *  still acting, in the name of the admin whose session it is. For the batch that ends those acts,
 *  before the statement that does. `where` is SQL written in this code, never input; its `?1`
 *  onwards take `values`. */
export function actEndLinesStatement(
  db: D1Database,
  at: number,
  where: string,
  ...values: D1Value[]
): D1PreparedStatement {
  return db
    .prepare(
      `INSERT INTO audit (at, actor, acting_admin, action, patient_id, target_login, fields)
       SELECT ?${String(values.length + 1)}, account_id, NULL, 'act_end', NULL, acting_as, ''
       FROM session WHERE acting_as IS NOT NULL AND (${where})`,
    )
    .bind(...values, at)
}

/** Every delete of a session goes through here: the lines of the acts that end with them, then the
 *  delete, under one condition. For the caller's batch. */
export function endSessionsStatements(
  db: D1Database,
  at: number,
  where: string,
  ...values: D1Value[]
): [D1PreparedStatement, D1PreparedStatement] {
  return [
    actEndLinesStatement(db, at, where, ...values),
    db.prepare(`DELETE FROM session WHERE ${where}`).bind(...values),
  ]
}

// ---------- The one-shot notice ----------

/** Holds `notice` for the session's next page; a later one replaces it. */
export function noticeStatement(
  db: D1Database,
  sessionId: number,
  notice: Notice,
  /** (cr-11-T116) The visit the notice speaks of (`visit_moved`, `visit_relinked`). */
  bookingId: number | null = null,
  /** (cr-11-T152) The record staff are asked to check (`StaffDayVM.checkEmail`). */
  patientId: number | null = null,
): D1PreparedStatement {
  return db
    .prepare(
      // Only while the session stands: a deletion beside this request may have ended it, and the
      // notice must not turn the answer into a 500 (Q11 d).
      `INSERT INTO staff_notice (session_id, notice, booking_id, patient_id)
       SELECT ?1, ?2, ?3, ?4 WHERE EXISTS (SELECT 1 FROM session WHERE id = ?1)
       ON CONFLICT (session_id) DO UPDATE SET notice = excluded.notice,
         booking_id = excluded.booking_id, patient_id = excluded.patient_id`,
    )
    .bind(sessionId, notice, bookingId, patientId)
}

export interface VisitNotice {
  notice: 'visit_moved' | 'visit_relinked' | 'visit_unlinked'
  booking: number | null
  patient: number | null
}

/** (cr-11-T116, T152) Takes a waiting notice about a visit, with what it names, in one statement;
 *  only the day list shows them. Null when there is none. */
export async function takeVisitNotice(
  db: D1Database,
  sessionId: number,
): Promise<VisitNotice | null> {
  const rows = await all<VisitNotice>(
    db,
    `DELETE FROM staff_notice WHERE session_id = ?1
       AND notice IN ('visit_moved', 'visit_relinked', 'visit_unlinked')
     RETURNING notice, booking_id AS booking, patient_id AS patient`,
    sessionId,
  )
  return rows[0] ?? null
}

export async function saveNotice(db: D1Database, sessionId: number, notice: Notice): Promise<void> {
  await noticeStatement(db, sessionId, notice).run()
}

/** Takes the session's notice, when it is one of `kinds`, and clears it in one statement; null
 *  when there is none (another kind stays for the page that shows it). */
export async function takeNotice<K extends Notice>(
  db: D1Database,
  sessionId: number,
  kinds: readonly K[],
): Promise<K | null> {
  const rows = await all<{ notice: Notice }>(
    db,
    `DELETE FROM staff_notice WHERE session_id = ?1
     AND notice IN (SELECT value FROM json_each(?2)) RETURNING notice`,
    sessionId,
    JSON.stringify(kinds),
  )
  const notice = rows[0]?.notice ?? null
  return notice !== null && (kinds as readonly Notice[]).includes(notice) ? (notice as K) : null
}

// ---------- The chrome's counts (PortalChromeVM.counts, DS-76) ----------

export interface ChromeCounts {
  unread: number
  changeRequests: number
  adminRequests: number
  followUpsDue: number
  /** (cr-8-T12, decision on portal-account-states item 3) Call requests no one has acted on. */
  callRequests: number
}

/** Staff messages to the login (or to all staff) not read by it plus (cr-8-T31, R77) patients'
 *  replies no staff member has read (index patient_message_unread, migration 0006), open change
 *  requests, open other requests, follow-ups due by `today` with no booking, and new call
 *  requests. One read. (Bug cr-8-sit10-performance-1, migration 0012) Each count reads about the
 *  rows it counts: the login's `staff_unread` rows; the partial index of unread patients' replies
 *  (a staff line is read when written, so only patients' replies wait); `follow_up_badge`.
 *  (Bug cr-8-sit8-functional-3; portal-account-states decision 3, R81, R83) Requests as `role` may see them: the admin every open one; the assistant change requests only.
 *  (1.20.0, bug cr-8-audience-1-p1-6) `adminRequests` is the admin's only, 0 for other roles. */
export async function chromeCounts(
  db: D1Database,
  loginId: number,
  today: string,
  role: string,
): Promise<ChromeCounts> {
  const row = await first<ChromeCounts>(
    db,
    `SELECT
       (SELECT count(*) FROM staff_unread u JOIN staff_message m ON m.id = u.message_id
          WHERE u.login_id = ?1 AND m.withdrawn_at IS NULL AND ${recordOpen('m.patient_id')}
       ) + (SELECT count(*) FROM patient_message pm WHERE pm.staff_read_at IS NULL
          AND pm.withdrawn_at IS NULL AND ${recordOpen('pm.patient_id')}) AS unread,
       (SELECT count(*) FROM admin_request WHERE status = 'open' AND kind = 'detail_change'
          AND ?3 IN ('admin', 'assistant')) AS changeRequests,
       (SELECT count(*) FROM admin_request WHERE status = 'open' AND kind <> 'detail_change'
          AND ?3 = 'admin') AS adminRequests,
       (SELECT count(*) FROM follow_up INDEXED BY follow_up_badge WHERE booking_id IS NULL
          AND cleared_at IS NULL AND due_on <= ?2
          AND ${recordOpen('follow_up.patient_id')}) AS followUpsDue,
       (SELECT count(*) FROM request WHERE status = 'new') AS callRequests`,
    loginId,
    today,
    role,
  )
  return row ?? { unread: 0, changeRequests: 0, adminRequests: 0, followUpsDue: 0, callRequests: 0 }
}
