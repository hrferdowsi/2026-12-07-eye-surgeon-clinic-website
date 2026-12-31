// What the pages of a deletion read (cr-11-T45; R103, BA-104; architecture 3.10, D51;
// openapi.yaml /{plang}/staff/admin/patients/{pid}/erase/, /staff/admin/sealed/ and
// /sealed/{pid}/). A sealed record has `deleted_at`, so every other read leaves it out: these are
// the one way to it, and only http/erase.ts, admin only, calls the sealed ones. The statements
// that delete are in db/erase.ts.
import type { D1Database } from '../bindings.js'
import {
  LOGINS_OF_ERASED,
  MEDICAL,
  OWN_OF_ERASED,
  SET,
  threadsAbout,
  unlinkedStamp,
} from './erase.js'
import { all, first } from './run.js'

export const SEALED_PER_PAGE = 50

/** The record's number: the first one issued to it. */
const NUMBER = `coalesce((SELECT n.number FROM issued_number n
  WHERE coalesce(n.first_patient_id, n.patient_id) = p.id
  ORDER BY n.alias_since IS NOT NULL, n.issued_at, n.number LIMIT 1), '')`

export interface SealedRow {
  id: number
  number: string
  first_name: string
  last_name: string
  first_name_en: string
  last_name_en: string
  father_name: string
  birth_date: string | null
  sex: 'female' | 'male' | null
  sealed_at: number
}

const SEALED = `SELECT p.id, ${NUMBER} AS number, p.first_name, p.last_name, p.first_name_en,
  p.last_name_en, p.father_name,
  p.birth_date, p.sex, p.sealed_at FROM patient p WHERE p.sealed_at IS NOT NULL`

/** One page of sealed records, newest first, and how many there are. */
export async function sealedPageOf(
  db: D1Database,
  page: number,
): Promise<{ rows: SealedRow[]; total: number }> {
  const [rows, count] = await Promise.all([
    all<SealedRow>(
      db,
      `${SEALED} ORDER BY p.sealed_at DESC, p.id DESC LIMIT ?1 OFFSET ?2`,
      SEALED_PER_PAGE,
      (page - 1) * SEALED_PER_PAGE,
    ),
    first<{ n: number }>(db, 'SELECT count(*) AS n FROM patient WHERE sealed_at IS NOT NULL'),
  ])
  return { rows, total: count?.n ?? 0 }
}

export function sealedById(db: D1Database, id: number): Promise<SealedRow | null> {
  return first<SealedRow>(db, `${SEALED} AND p.id = ?1`, id)
}

/** The number of a record whose information was deleted, or null: a second submit is 409. */
export async function erasedNumber(db: D1Database, id: number): Promise<string | null> {
  const row = await first<{ number: string }>(
    db,
    `SELECT ${NUMBER} AS number FROM patient p
     WHERE p.id = ?1 AND EXISTS (SELECT 1 FROM patient_erasure WHERE patient_id = p.id)`,
    id,
  )
  return row?.number ?? null
}

export interface EraseCounts {
  /** Visits that stay with a sealed record: every one but those the deletion cancels. */
  visits: number
  notes: number
  messages: number
  payments: number
  pathway: number
  /** (Q11 g) Check-ups and next steps, the cleared ones too. */
  followUps: number
  /** Requests that go: the other open ones to the admin and those made from the visits. */
  requests: number
  /** 1 when the record holds what the office must keep (R103), as db/erase.ts decides it. */
  medical: 0 | 1
}

const BOOKINGS = `FROM booking WHERE patient_id IN ${SET}`
/** A visit the deletion cancels, at the time `now` (a placeholder). */
const upcomingAt = (now: string): string =>
  `status = 'booked' AND visit_state IS NULL AND starts_at > ${now}`

/** EraseCounts, one expression each; `now` is the placeholder of the time. */
const countsSql = (now: string): Record<keyof EraseCounts, string> => ({
  visits: `(SELECT count(*) ${BOOKINGS}
    AND (visit_state IS NOT NULL OR (status = 'booked' AND starts_at <= ${now})))`,
  notes: `(SELECT count(*) FROM note WHERE patient_id IN ${SET})`,
  messages: `((SELECT count(*) FROM patient_message WHERE patient_id IN ${SET})
    + (SELECT count(*) FROM ${threadsAbout(SET)}))`,
  payments: `(SELECT count(*) FROM payment pa JOIN booking b ON b.id = pa.booking_id
    WHERE b.patient_id IN ${SET})`,
  pathway: `(SELECT count(*) FROM pathway_event WHERE patient_id IN ${SET})`,
  followUps: `(SELECT count(*) FROM follow_up WHERE patient_id IN ${SET})`,
  requests: `((SELECT count(*) FROM admin_request WHERE status = 'open'
      AND NOT (kind = 'delete' AND erase = 1)
      AND (patient_id IN ${SET} OR other_patient_id IN ${SET}))
    + (SELECT count(*) FROM request WHERE booking_id IN (SELECT id ${BOOKINGS})))`,
  medical: MEDICAL,
})

export async function eraseCounts(
  db: D1Database,
  patient: number,
  now: number,
): Promise<EraseCounts> {
  const columns = Object.entries(countsSql('?2')).map(([name, sql]) => `${sql} AS ${name}`)
  const row = await first<EraseCounts>(db, `SELECT ${columns.join(', ')}`, patient, now)
  if (row === null) throw new Error('eraseCounts: no row')
  return row
}

/** (1.27.11, bug cr-11-sit4-pen-04) Everything the erase page lists, as one expression of the
 *  record (`?1`) and the time (`?3`, as db/erase.ts's first statement binds it): the counts, which
 *  details are filled (`columns`, fixed column names), the visits it cancels, the links of its
 *  logins and the unlinked rows. It gives another text once any of them has changed. */
export function eraseStampSql(columns: readonly string[]): string {
  const filled = columns.map((c) => `coalesce(${c} <> '', 0)`)
  const list = (value: string, from: string): string =>
    `(SELECT json_group_array(v) FROM (SELECT ${value} AS v ${from} ORDER BY v))`
  return `json_array(${[
    ...Object.values(countsSql('?3')),
    `(SELECT json_array(${filled.join(', ')}) FROM patient WHERE id = ?1)`,
    list('id', `${BOOKINGS} AND ${upcomingAt('?3')}`),
    list('id', `FROM login WHERE +role = 'patient' AND id IN ${LOGINS_OF_ERASED}`),
    // (bug cr-11-sit9-pen-02) Whose email goes turns on emails, which the links do not show.
    list('id', `FROM login WHERE +role = 'patient' AND id IN ${OWN_OF_ERASED}`),
    list(
      "login_id || ':' || patient_id || ':' || relationship",
      `FROM login_patient WHERE login_id IN ${LOGINS_OF_ERASED}`,
    ),
    unlinkedStamp(),
  ].join(', ')})`
}

export async function eraseStamp(
  db: D1Database,
  sql: string,
  patient: number,
  now: number,
): Promise<string> {
  // `?2` is named by no part of the expression: the positions are those of the batch's statement.
  const row = await first<{ stamp: string }>(db, `SELECT ${sql} AS stamp`, patient, null, now)
  if (row === null) throw new Error('eraseStamp: no row')
  return row.stamp
}

export interface UpcomingRow {
  id: number
  starts_at: number
  doctor_id: number
  name: string
  first_name: string
  last_name: string
  first_name_en: string
  last_name_en: string
}

/** The visits the deletion cancels, soonest first. */
export function upcomingOfErased(
  db: D1Database,
  patient: number,
  now: number,
): Promise<UpcomingRow[]> {
  return all<UpcomingRow>(
    db,
    `SELECT id, starts_at, doctor_id, name, first_name, last_name, first_name_en, last_name_en
     ${BOOKINGS} AND ${upcomingAt('?2')} ORDER BY starts_at, id LIMIT 50`,
    patient,
    now,
  )
}

/** The patient logins linked to the record or made for it (LOGINS_OF_ERASED); `other` 1 when they
 *  keep another record, `own` 1 when the record is the login's own (Q11 f). */
export function loginsOfErased(
  db: D1Database,
  patient: number,
): Promise<{ id: number; sign_in: string; other: 0 | 1; own: 0 | 1 }[]> {
  return all<{ id: number; sign_in: string; other: 0 | 1; own: 0 | 1 }>(
    db,
    // `+l.role`: the few logins are read by id, not every patient login by role.
    `SELECT l.id, l.sign_in, EXISTS (SELECT 1 FROM login_patient o WHERE o.login_id = l.id
       AND o.patient_id NOT IN ${SET}) AS other, l.id IN ${OWN_OF_ERASED} AS own
     FROM login l WHERE +l.role = 'patient' AND l.id IN ${LOGINS_OF_ERASED}
     ORDER BY l.id LIMIT 50`,
    patient,
  )
}

/** The open request to delete this record's information (R103: one at a time), or null. */
export async function openEraseRequest(db: D1Database, patient: number): Promise<number | null> {
  const row = await first<{ id: number }>(
    db,
    `SELECT id FROM admin_request WHERE patient_id = ?1 AND status = 'open'
       AND kind = 'delete' AND erase = 1 ORDER BY id LIMIT 1`,
    patient,
  )
  return row?.id ?? null
}

/** What the patient's details page says about their requests to erase the record (R103):
 *  `waiting` while any is open, else the last one declined, with the office's reason. */
export async function eraseStateOf(
  db: D1Database,
  patient: number,
): Promise<{ waiting: boolean; declined: { at: number; reply: string } | null }> {
  const row = await first<{ status: string; reply: string; at: number }>(
    db,
    `SELECT status, reply, coalesce(decided_at, created_at) AS at FROM admin_request
     WHERE patient_id = ?1 AND kind = 'delete' AND erase = 1
     ORDER BY status = 'open' DESC, at DESC, id DESC LIMIT 1`,
    patient,
  )
  return {
    waiting: row?.status === 'open',
    declined: row?.status === 'declined' ? { at: row.at, reply: row.reply } : null,
  }
}

export interface SealedStaffMessageRow {
  id: number
  thread_id: number | null
  sender: number
  acting_admin: number | null
  addressee: number | null
  text: string
  created_at: number
  edited_at: number | null
  withdrawn_at: number | null
}

/** The staff messages about a sealed record, replies included, oldest first (at most 200). */
export function sealedStaffMessages(
  db: D1Database,
  patient: number,
): Promise<SealedStaffMessageRow[]> {
  return all<SealedStaffMessageRow>(
    db,
    `SELECT id, thread_id, sender, acting_admin, addressee, text, created_at, edited_at,
       withdrawn_at
     FROM staff_message WHERE id IN ${threadsAbout('(?1)')}
     ORDER BY created_at, id LIMIT 200`,
    patient,
  )
}

export interface SealedFollowUpRow {
  due_on: string
  kind: 'post_op' | 'requested'
  note: string
  cleared: 0 | 1
  /** The operation a post-op check-up counts from, as diary/pathway.ts reads it for the tab. */
  operated_on: string | null
}

/** (Q11 g) A sealed record's check-ups and next steps, the cleared ones too, by date (at most
 *  200). The one read of them: they are in no due list, count or patient's page. */
export function sealedFollowUps(db: D1Database, patient: number): Promise<SealedFollowUpRow[]> {
  return all<SealedFollowUpRow>(
    db,
    `SELECT f.due_on, f.kind, f.note, f.cleared_at IS NOT NULL AS cleared,
       CASE WHEN f.kind = 'post_op' THEN (SELECT e.surgery_date FROM pathway_event e
         WHERE e.patient_id = f.patient_id AND e.stage = 'operated' AND e.at <= f.created_at
         ORDER BY e.at DESC, e.id DESC LIMIT 1) END AS operated_on
     FROM follow_up f WHERE f.patient_id = ?1 ORDER BY f.due_on, f.id LIMIT 200`,
    patient,
  )
}
