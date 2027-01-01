// The statements that delete a patient's information (cr-11-T44; architecture 3.10 Deleting, D51;
// R103, BA-104). records/erase.ts puts them in one batch. In every one `?1` is the record. Each
// carries the same condition, so a batch whose record was erased meanwhile changes nothing, and
// the statement that marks the record comes last: until then the condition holds.
//
// A column that holds something about a person is added here and to the marker test of
// test/erase.test.ts, which fails for a text column it does not know.
import type { D1Database, D1PreparedStatement } from '../bindings.js'
import { all } from './run.js'
import { actEndLinesStatement } from './staff.js'

/** The record and every record merged into it, which keep their own copy of the details. */
export const SET = `(WITH RECURSIVE s(id) AS (VALUES (?1)
  UNION SELECT p.id FROM patient p JOIN s ON p.merged_into = s.id) SELECT id FROM s)`

/** The staff messages about those records, replies included, found by record and by thread. */
export const threadsAbout = (records: string): string =>
  `(SELECT id FROM staff_message WHERE patient_id IN ${records}
    UNION SELECT m.id FROM staff_message t JOIN staff_message m ON m.thread_id = t.id
      WHERE t.patient_id IN ${records})`

/** The record can still be erased. */
const RECORD_LIVE = `EXISTS (SELECT 1 FROM patient
  WHERE id = ?1 AND merged_into IS NULL AND deleted_at IS NULL)`
/** `erasureRow` wrote its row, in this batch: a live record has none otherwise. */
const BEGUN = `EXISTS (SELECT 1 FROM patient_erasure WHERE patient_id = ?1)`
/** The guard of every statement after the first. */
export const LIVE = `${RECORD_LIVE} AND ${BEGUN}`
/** The record is sealed, so its medical part can still be erased. */
export const SEALED = `EXISTS (SELECT 1 FROM patient WHERE id = ?1 AND sealed_at IS NOT NULL)`

/** The medical part goes: the erasure says `all` (written earlier in the batch). */
const ALL = `EXISTS (SELECT 1 FROM patient_erasure WHERE patient_id = ?1 AND scope = 'all')`

/** R103, R64, contract Q11 (g): what makes a record one the office must keep. The one place for
 *  the rule: the erasure itself, the counts its page shows (db/sealed.ts) and the refusal of the
 *  plain delete (records/merge.ts) all use it. */
export const MEDICAL = `(EXISTS (SELECT 1 FROM booking WHERE patient_id IN ${SET}
      AND (arrived_at IS NOT NULL OR visit_state IN ('arrived', 'in_exam', 'seen')))
  OR EXISTS (SELECT 1 FROM note WHERE patient_id IN ${SET})
  OR EXISTS (SELECT 1 FROM patient_message WHERE patient_id IN ${SET})
  OR EXISTS (SELECT 1 FROM staff_message WHERE patient_id IN ${SET})
  OR EXISTS (SELECT 1 FROM payment pa JOIN booking b ON b.id = pa.booking_id
    WHERE b.patient_id IN ${SET})
  OR EXISTS (SELECT 1 FROM pathway_event WHERE patient_id IN ${SET})
  OR EXISTS (SELECT 1 FROM follow_up WHERE patient_id IN ${SET}))`

/** An unlinked booking (`b`) or request (`r`) that carries a phone or email of the record. */
const sameContact = (t: 'b' | 'r'): string => `EXISTS (SELECT 1 FROM patient p WHERE p.id IN ${SET}
  AND (p.mobile = ${t}.phone OR p.landline = ${t}.phone OR p.email = ${t}.email))`
/** The unlinked bookings the admin ticked (`?2`, a JSON array of ids) that are the record's by
 *  phone or email: an id sent for anyone else's booking matches nothing. */
const TICKED_BOOKINGS = `(SELECT b.id FROM booking b WHERE b.patient_id IS NULL
  AND b.id IN (SELECT value FROM json_each(?2)) AND ${sameContact('b')})`

export interface UnlinkedRow {
  kind: 'booking' | 'request'
  id: number
  first_name: string
  last_name: string
  first_name_en: string
  last_name_en: string
  name: string
  at: number
}

/** The unlinked bookings and requests with the same phone or email, newest first: `?1` is the
 *  record. */
const unlinkedSql = (): string => {
  const names = 'first_name, last_name, first_name_en, last_name_en, name'
  // The bookings and requests are found by the record's phones and emails, not by reading every one.
  const phones = `(SELECT mobile FROM patient WHERE id IN ${SET}
    UNION SELECT landline FROM patient WHERE id IN ${SET})`
  const emails = `(SELECT email FROM patient WHERE id IN ${SET})`
  return `SELECT 'booking' AS kind, b.id AS id, ${names}, starts_at AS at FROM booking b
       WHERE b.id IN (SELECT id FROM booking WHERE phone IN ${phones}
           UNION SELECT id FROM booking WHERE email IN ${emails})
         AND +b.patient_id IS NULL AND b.phone <> ''
     UNION ALL
     SELECT 'request', r.id, ${names}, created_at FROM request r
       WHERE r.id IN (SELECT id FROM request WHERE phone IN ${phones}
           UNION SELECT id FROM request WHERE email IN ${emails})
         AND (r.booking_id IS NULL OR EXISTS
           (SELECT 1 FROM booking u WHERE u.id = r.booking_id AND u.patient_id IS NULL))
     ORDER BY at DESC, id DESC LIMIT 100`
}

/** What the erase page offers to tick (a phone can belong to a relative). */
export function unlinkedRows(db: D1Database, patient: number): Promise<UnlinkedRow[]> {
  return all<UnlinkedRow>(db, unlinkedSql(), patient)
}

/** The unlinked rows as one JSON text, for the stamp of what the page listed (db/sealed.ts). */
export const unlinkedStamp = (): string =>
  `(SELECT json_group_array(kind || ':' || id) FROM (${unlinkedSql()}))`

export interface Erasure {
  patient: number
  askedBy: 'phone' | 'desk' | 'portal'
  at: number
  author: number
}

/** What the admin's page listed, as the database held it when the page's answer was checked:
 *  `sql` is an expression of the record (`?1`) and the time (`?3`), `value` what it gave. */
export interface Stamp {
  sql: string
  value: string
}

/** The first statement: the record of the erasure. The medical part is kept (`sealed`) when the
 *  record holds any and `mayDelete`, the configuration's switch, is off. With `stamp`, nothing is
 *  written, so the whole batch writes nothing, once what the page listed has changed. */
export function erasureRow(
  db: D1Database,
  e: Erasure,
  mayDelete: boolean,
  stamp: Stamp | null = null,
): D1PreparedStatement {
  const values = [e.patient, e.askedBy, e.at, e.author, mayDelete ? 1 : 0]
  return db
    .prepare(
      `INSERT INTO patient_erasure (patient_id, scope, asked_by, at, author)
       SELECT ?1, CASE WHEN ?5 = 0 AND ${MEDICAL} THEN 'sealed' ELSE 'all' END, ?2, ?3, ?4
       WHERE ${RECORD_LIVE}${stamp === null ? '' : ` AND ${stamp.sql} = ?6`}`,
    )
    .bind(...values, ...(stamp === null ? [] : [stamp.value]))
}

/** The record is still there to be erased. */
export async function isErasable(db: D1Database, patient: number): Promise<boolean> {
  return (await all<{ ok: number }>(db, `SELECT ${RECORD_LIVE} AS ok`, patient))[0]?.ok === 1
}

/** What a booking says about a person, and the upcoming visit cancelled. `?3` is now. A past
 *  visit's note stays with a sealed record; `note` says whether this one loses it. */
const bookingSet = (note: string): string => `name = '', first_name = '', last_name = '',
  first_name_en = '', last_name_en = '', name_check = 0, phone = '', phone_cc = NULL,
  email = NULL, patient_number_hint = NULL, referral_name = NULL,
  note = CASE WHEN ${note} OR (status = 'booked' AND visit_state IS NULL AND starts_at > ?3)
    THEN '' ELSE note END,
  cancelled_by = CASE WHEN status = 'booked' AND visit_state IS NULL AND starts_at > ?3
    THEN 'staff' ELSE cancelled_by END,
  cancelled_at = CASE WHEN status = 'booked' AND visit_state IS NULL AND starts_at > ?3
    THEN ?3 ELSE cancelled_at END,
  status = CASE WHEN status = 'booked' AND visit_state IS NULL AND starts_at > ?3
    THEN 'cancelled' ELSE status END`

/** The unlinked rows the admin ticked. Before the record's phone and email go. */
export function tickedStatements(
  db: D1Database,
  patient: number,
  at: number,
  bookings: readonly number[],
  requests: readonly number[],
): D1PreparedStatement[] {
  const ids = JSON.stringify(bookings)
  return [
    db
      .prepare(
        `DELETE FROM request AS r WHERE ${LIVE} AND (r.booking_id IN ${TICKED_BOOKINGS}
           OR (r.id IN (SELECT value FROM json_each(?3)) AND ${sameContact('r')}
             AND (r.booking_id IS NULL OR r.booking_id IN
               (SELECT id FROM booking WHERE patient_id IS NULL))))`,
      )
      .bind(patient, ids, JSON.stringify(requests)),
    db
      .prepare(
        `UPDATE satisfaction SET comment = '' WHERE ${LIVE} AND booking_id IN ${TICKED_BOOKINGS}`,
      )
      .bind(patient, ids),
    db
      .prepare(`UPDATE booking SET ${bookingSet('1')} WHERE ${LIVE} AND id IN ${TICKED_BOOKINGS}`)
      .bind(patient, ids, at),
  ]
}

/** The medical part (scope `all`): earlier versions first, while their entries still name the
 *  record (the trigger of migration 0016 asks them), then the entries. Visits and payments stay
 *  as rows with no person, so totals do not change. `guard` is LIVE or SEALED. */
export function medicalStatements(
  db: D1Database,
  patient: number,
  guard: string,
): D1PreparedStatement[] {
  const where = `${guard} AND ${ALL}`
  const threads = threadsAbout(SET)
  const visits = `(SELECT id FROM booking WHERE patient_id IN ${SET})`
  const versions = (type: string, ids: string): string =>
    `DELETE FROM entry_version WHERE entry_type = '${type}' AND entry_id IN ${ids} AND ${where}`
  return [
    versions('note', `(SELECT id FROM note WHERE patient_id IN ${SET})`),
    versions('patient_message', `(SELECT id FROM patient_message WHERE patient_id IN ${SET})`),
    versions('staff_message', threads),
    versions('payment', `(SELECT id FROM payment WHERE booking_id IN ${visits})`),
    `DELETE FROM message_read WHERE message_id IN ${threads} AND ${where}`,
    `DELETE FROM staff_unread WHERE message_id IN ${threads} AND ${where}`,
    // Replies before the messages they answer.
    `DELETE FROM staff_message WHERE thread_id IS NOT NULL AND id IN ${threads} AND ${where}`,
    `DELETE FROM staff_message WHERE patient_id IN ${SET} AND ${where}`,
    `DELETE FROM patient_message WHERE patient_id IN ${SET} AND ${where}`,
    `DELETE FROM note WHERE patient_id IN ${SET} AND ${where}`,
    `DELETE FROM pathway_event WHERE patient_id IN ${SET} AND ${where}`,
    // (Q11 g) Check-ups and the next step, with the doctor's words, are part of the pathway.
    `DELETE FROM follow_up WHERE patient_id IN ${SET} AND ${where}`,
    `UPDATE payment SET receipt = '', note = '' WHERE booking_id IN ${visits} AND ${where}`,
    `UPDATE fee_adjustment SET reason = '' WHERE booking_id IN ${visits} AND ${where}`,
    `UPDATE booking SET note = '', age = NULL WHERE patient_id IN ${SET} AND ${where}`,
  ].map((sql) => db.prepare(sql).bind(patient))
}

/** A login's email and own names, emptied. */
const NO_EMAIL_OR_NAMES = `email = NULL, name_fa = '', name_en = '', first_fa = '', last_fa = '',
  first_en = '', last_en = '', name_check = 0`

/** (Q11 f, 1.27.14, bug cr-11-sit7-pen-01) The patient logins that sign in with a number issued to
 *  the record or to one merged into it: made for it, so theirs even with the link taken off. */
const NUMBERED = `SELECT n.id FROM login n WHERE +n.role = 'patient' AND n.sign_in IN
  (SELECT number FROM issued_number WHERE patient_id IN ${SET})`

/** Every login a deletion touches: those linked to the record and those made for it. */
export const LOGINS_OF_ERASED = `(SELECT login_id FROM login_patient WHERE patient_id IN ${SET}
  UNION ${NUMBERED})`

/** The logins that lose everything: patient logins of this record that open no other. */
const ONLY_THIS = `(SELECT l.id FROM login l WHERE +l.role = 'patient' AND l.id IN ${LOGINS_OF_ERASED}
    AND NOT EXISTS (SELECT 1 FROM login_patient o WHERE o.login_id = l.id
      AND o.patient_id NOT IN ${SET}))`

/** R103, BA-104, contract Q11 (f) (bug cr-11-sit4-functional-07): the logins whose own record is
 *  this one, by a `self` link or by their sign-in number. One that is kept, for it opens another
 *  record too, held the deleted person's email and names all the same: they go, and its sign-in
 *  number, password and other links stay. A login linked in any other way loses the link only. The
 *  one place for the rule.
 *
 *  (1.27.17, bug cr-11-sit9-pen-02) Not a login found by its number alone that is by now the
 *  `self` login of another living record, when its email is that record's, or it has none: that
 *  email is that person's (Q13). Any other email may be the deleted person's, so it goes. */
export const OWN_OF_ERASED = `(SELECT lp.login_id FROM login_patient lp JOIN login l ON l.id = lp.login_id
  WHERE l.role = 'patient' AND lp.relationship = 'self' AND lp.patient_id IN ${SET}
  UNION ${NUMBERED} AND NOT EXISTS (SELECT 1 FROM login_patient o JOIN patient b ON b.id = o.patient_id
    WHERE o.login_id = n.id AND o.relationship = 'self' AND o.patient_id NOT IN ${SET}
      AND b.deleted_at IS NULL AND b.merged_into IS NULL
      AND (n.email IS NULL OR n.email = b.email)))`

/** Everything that goes whatever the record holds, but the patient rows themselves. */
export function alwaysStatements(db: D1Database, e: Erasure): D1PreparedStatement[] {
  const { patient, at, author } = e
  const one = (sql: string): D1PreparedStatement => db.prepare(sql).bind(patient)
  const visits = `(SELECT id FROM booking WHERE patient_id IN ${SET})`
  const open = `status = 'open' AND (patient_id IN ${SET} OR other_patient_id IN ${SET})`
  // Every open request to erase this record is answered by this (contract 1.27.8); no other
  // request about an erased record can still be carried out.
  const answered = `CASE WHEN kind = 'delete' AND erase = 1 AND patient_id IN ${SET} THEN 'done'
    ELSE 'declined' END`
  return [
    one(`DELETE FROM request WHERE booking_id IN ${visits} AND ${LIVE}`),
    one(`UPDATE satisfaction SET comment = '' WHERE booking_id IN ${visits} AND ${LIVE}`),
    // A check-up booked on a visit this cancels is no longer booked, as with a staff cancel. Before
    // the bookings change.
    db
      .prepare(
        `UPDATE follow_up SET booking_id = NULL WHERE patient_id IN ${SET} AND ${LIVE}
           AND booking_id IN (SELECT id FROM booking WHERE patient_id IN ${SET}
             AND status = 'booked' AND visit_state IS NULL AND starts_at > ?2)`,
      )
      .bind(patient, at),
    one(`UPDATE record_action SET reason = '' WHERE patient_id IN ${SET} AND ${LIVE}`),
    db
      .prepare(
        // No acting admin: deleting is refused while acting (Q10).
        `INSERT INTO admin_request_event (request_id, action, author, at)
         SELECT id, ${answered}, ?2, ?3 FROM admin_request WHERE ${open} AND ${LIVE}`,
      )
      .bind(patient, author, at),
    db
      .prepare(
        `UPDATE admin_request SET status = ${answered}, decided_by = ?2, decided_at = ?3
         WHERE ${open} AND ${LIVE}`,
      )
      .bind(patient, author, at),
    one(`UPDATE admin_request SET reason = '', proposed = '', reply = ''
      WHERE (patient_id IN ${SET} OR other_patient_id IN ${SET}) AND ${LIVE}`),
    // A login of this record only: its sessions end (and any acting as it), and it keeps
    // nothing that names anyone. The row stays, because messages point to it.
    one(`DELETE FROM session WHERE account_id IN ${ONLY_THIS} AND ${LIVE}`),
    actEndLinesStatement(db, at, `acting_as IN ${ONLY_THIS} AND ${LIVE}`, patient),
    one(`UPDATE session SET acting_as = NULL, acting_reason = NULL, acting_since = NULL,
      current_patient = NULL WHERE acting_as IN ${ONLY_THIS} AND ${LIVE}`),
    one(`UPDATE login SET sign_in = 'erased-' || lower(hex(randomblob(16))), password_hash = '',
        ${NO_EMAIL_OR_NAMES}, status = 'disabled', must_change = 0,
        otp_expires_at = NULL, paused_until = NULL
      WHERE id IN ${ONLY_THIS} AND ${LIVE}`),
    // Before the links go.
    one(`UPDATE login SET ${NO_EMAIL_OR_NAMES} WHERE id IN ${OWN_OF_ERASED} AND ${LIVE}`),
    one(`UPDATE session SET current_patient = NULL WHERE current_patient IN ${SET} AND ${LIVE}`),
    one(`DELETE FROM login_patient WHERE patient_id IN ${SET} AND ${LIVE}`),
    db
      .prepare(`UPDATE booking SET ${bookingSet('0')} WHERE patient_id IN ${SET} AND ${LIVE}`)
      .bind(patient, author, at),
  ]
}

/** The details that are never kept. */
const CONTACT = `national_code = NULL, passport_no = NULL, nationality = '', mobile = NULL,
  mobile_cc = NULL, landline = NULL, landline_cc = NULL, email = NULL, province = '', city = '',
  address = '', postal_code = '', em_name = '', em_first = '', em_last = '', em_rel = '',
  em_tel = NULL, em_tel_cc = NULL, insurer = '', insurance_no = '', supp_insurer = '',
  supp_no = '', lang = NULL, referral_source = NULL, referral_name = '', possible_duplicate = 0`
/** Who the person was: kept only by a sealed record. */
export const IDENTITY = `first_name = '', last_name = '', name_key = '', first_name_en = '',
  last_name_en = '', name_key_en = '', name_check = 0, father_name = '', birth_date = NULL,
  sex = NULL, consent_at = NULL, consent_by = NULL, consent_source = NULL, verified = 0,
  pathway_stage = 'none', last_message_at = NULL`

/** The patient rows. The last of the result marks the record, so it must be the last statement
 *  that carries LIVE; `changes` 1 means the batch erased it. It asks for BEGUN too: a batch whose
 *  first statement wrote nothing marks nothing. */
export function patientStatements(
  db: D1Database,
  patient: number,
  at: number,
): [D1PreparedStatement, D1PreparedStatement, D1PreparedStatement] {
  return [
    db
      .prepare(
        `UPDATE patient SET ${CONTACT}, ${IDENTITY}
         WHERE id IN ${SET} AND id <> ?1 AND ${LIVE}`,
      )
      .bind(patient),
    db.prepare(`UPDATE patient SET ${IDENTITY} WHERE id = ?1 AND ${ALL} AND ${LIVE}`).bind(patient),
    db
      .prepare(
        `UPDATE patient SET ${CONTACT}, deleted_at = ?2, archived_at = coalesce(archived_at, ?2),
           sealed_at = CASE WHEN ${ALL} THEN NULL ELSE ?2 END
         WHERE id = ?1 AND merged_into IS NULL AND deleted_at IS NULL AND ${BEGUN}`,
      )
      .bind(patient, at),
  ]
}

/** A sealed record's erasure becomes `all`; first of the batch that deletes its medical part. */
export function widenErasure(db: D1Database, patient: number): D1PreparedStatement {
  return db
    .prepare(`UPDATE patient_erasure SET scope = 'all' WHERE patient_id = ?1 AND ${SEALED}`)
    .bind(patient)
}

/** The last statement of that batch: the sealed record loses who it was. */
export function unsealStatement(db: D1Database, patient: number): D1PreparedStatement {
  return db
    .prepare(
      `UPDATE patient SET ${IDENTITY}, sealed_at = NULL WHERE id = ?1 AND sealed_at IS NOT NULL`,
    )
    .bind(patient)
}
