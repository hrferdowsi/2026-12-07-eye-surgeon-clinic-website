// Merge, archive and restore of patient records by the admin (cr-8-T34; R63, R64; BA-55, BA-56;
// architecture 3.9 "Merge"; openapi.yaml /{plang}/staff/admin/merge/..., /staff/admin/patients/
// {pid}/{op}/). A merge is one D1 batch, all or nothing: every row of the merged record moves to
// the kept one, duplicate links are dropped, its numbers are re-pointed (they become aliases that
// still find the kept record and sign in its logins), the chosen details are copied, and the
// merged record stays as an archived tombstone with `merged_into` set. Every statement is guarded
// by both records being live, so a merge that lost a race changes nothing.
import type { D1Database, D1PreparedStatement } from '../bindings.js'
import { first, type AdminRequestRow } from '../db/index.js'

export interface MergeCounts {
  visits: number
  notes: number
  messages: number
  payments: number
  links: number
}

/** What moves from `other` (R63, DS-64): one read. */
export async function mergeCounts(db: D1Database, other: number): Promise<MergeCounts> {
  const row = await first<MergeCounts>(
    db,
    `SELECT
       (SELECT count(*) FROM booking WHERE patient_id = ?1) AS visits,
       (SELECT count(*) FROM note WHERE patient_id = ?1) AS notes,
       (SELECT count(*) FROM patient_message WHERE patient_id = ?1)
         + (SELECT count(*) FROM staff_message WHERE patient_id = ?1) AS messages,
       (SELECT count(*) FROM payment WHERE booking_id IN
          (SELECT id FROM booking WHERE patient_id = ?1)) AS payments,
       (SELECT count(*) FROM login_patient WHERE patient_id = ?1) AS links`,
    other,
  )
  return row ?? { visits: 0, notes: 0, messages: 0, payments: 0, links: 0 }
}

/** Both records live (not merged) and different: the guard of every statement. A statement of
 *  another file that belongs to the merge stands before the tombstone and carries it too. */
export const mergeable = (keep: string, other: string): string =>
  `EXISTS (SELECT 1 FROM patient k WHERE k.id = ${keep} AND k.merged_into IS NULL AND k.deleted_at IS NULL)
  AND EXISTS (SELECT 1 FROM patient o WHERE o.id = ${other} AND o.merged_into IS NULL AND o.deleted_at IS NULL AND o.id <> ${keep})`
const LIVE = mergeable('?1', '?2')

const MOVES_WITH: Readonly<Record<string, readonly string[]>> = {
  mobile: ['mobile_cc'],
  landline: ['landline_cc'],
  em_tel: ['em_tel_cc'],
  em_name: ['em_first', 'em_last'],
}

/** The merge's statements, in order; `columns` are the record columns whose value is taken from
 *  `other` (each a fixed column name of COLUMN_OF, never typed by a user). The tombstone update
 *  comes last: it changes its row only when the merge happened (else 409 `merged`); put the
 *  audit lines straight after it. */
export function mergeStatements(
  db: D1Database,
  keep: number,
  other: number,
  columns: readonly string[],
  at: number,
  /** (cr-11) The kept record's loose names after the pick. */
  keys: { name_key: string; name_key_en: string } | null = null,
): D1PreparedStatement[] {
  // Only the statements that use ?3 bind it (D1 refuses a value bound to no parameter).
  const s = (sql: string) =>
    sql.includes('?3') ? db.prepare(sql).bind(keep, other, at) : db.prepare(sql).bind(keep, other)
  // (cr-11) A number moves with its code, the emergency contact's name with its split.
  const moved = columns.flatMap((c) => [c, ...(MOVES_WITH[c] ?? [])])
  const picks = moved.map((c) => `${c} = (SELECT o.${c} FROM patient o WHERE o.id = ?2)`)
  const names = keys === null ? [] : ['name_key = ?3', 'name_key_en = ?4']
  const update = `UPDATE patient SET ${[...picks, ...names].join(', ')} WHERE id = ?1 AND ${LIVE}`
  return [
    ...(picks.length === 0
      ? []
      : [
          keys === null
            ? s(update)
            : db.prepare(update).bind(keep, other, keys.name_key, keys.name_key_en),
        ]),
    s(`UPDATE booking SET patient_id = ?1 WHERE patient_id = ?2 AND ${LIVE}`),
    s(`UPDATE note SET patient_id = ?1 WHERE patient_id = ?2 AND ${LIVE}`),
    s(`UPDATE patient_message SET patient_id = ?1 WHERE patient_id = ?2 AND ${LIVE}`),
    s(`UPDATE staff_message SET patient_id = ?1 WHERE patient_id = ?2 AND ${LIVE}`),
    s(`UPDATE pathway_event SET patient_id = ?1 WHERE patient_id = ?2 AND ${LIVE}`),
    s(`UPDATE follow_up SET patient_id = ?1 WHERE patient_id = ?2 AND ${LIVE}`),
    s(`UPDATE admin_request SET patient_id = ?1 WHERE patient_id = ?2 AND ${LIVE}`),
    s(`UPDATE admin_request SET other_patient_id = ?1 WHERE other_patient_id = ?2 AND ${LIVE}`),
    // Links: a login linked to both keeps its link to the kept record. When the kept record has a
    // `self` link, the merged record's `self` login moves as `other` (contract 1.27.10): a record
    // never has two. Then the rest move.
    s(`DELETE FROM login_patient WHERE patient_id = ?2 AND login_id IN
         (SELECT login_id FROM login_patient WHERE patient_id = ?1) AND ${LIVE}`),
    s(`UPDATE login_patient SET relationship = 'other'
       WHERE patient_id = ?2 AND relationship = 'self' AND EXISTS (SELECT 1 FROM login_patient
         WHERE patient_id = ?1 AND relationship = 'self') AND ${LIVE}`),
    s(`UPDATE login_patient SET patient_id = ?1 WHERE patient_id = ?2 AND ${LIVE}`),
    // (change request merge-keeps-number) The moved numbers become aliases, so the kept
    // record's own number stays its own even when the merged record is the older one.
    // (Migration 0013, bug cr-8-sit11-functional-4) Each keeps the record it was first issued
    // to, for the audit view (the right-hand side reads the row before this update).
    s(`UPDATE issued_number SET patient_id = ?1, alias_since = coalesce(alias_since, ?3),
         first_patient_id = coalesce(first_patient_id, patient_id)
       WHERE patient_id = ?2 AND ${LIVE}`),
    s(`UPDATE session SET current_patient = ?1 WHERE current_patient = ?2 AND ${LIVE}`),
    // The kept record's stage is the later of the two records' last stage change.
    s(`UPDATE patient SET pathway_stage = coalesce((SELECT e.stage FROM pathway_event e
         WHERE e.patient_id = ?1 ORDER BY e.at DESC, e.id DESC LIMIT 1), pathway_stage)
       WHERE id = ?1 AND ${LIVE}`),
    // (cr-11, Q8) An agreement is carried, date, source and recorder together, only to a record
    // that has none. Each SET reads the row as it was before this update.
    s(`UPDATE patient SET (consent_at, consent_source, consent_by) =
         (SELECT o.consent_at, o.consent_source, o.consent_by FROM patient o WHERE o.id = ?2)
       WHERE id = ?1 AND consent_at IS NULL AND ${LIVE}`),
    // Last: the tombstone. After it the guard is false, so nothing above can run twice.
    s(`UPDATE patient SET merged_into = ?1, archived_at = coalesce(archived_at, ?3)
       WHERE id = ?2 AND ${LIVE}`),
  ]
}

/** R64: archive (hidden from default search and from booking, everything kept) or restore; a
 *  guarded update that changes nothing when the record is already so (409 `already`). */
export function archiveStatement(
  db: D1Database,
  id: number,
  op: 'archive' | 'restore',
  at: number,
): D1PreparedStatement {
  return op === 'archive'
    ? db
        .prepare(
          `UPDATE patient SET archived_at = ?2 WHERE id = ?1 AND merged_into IS NULL AND deleted_at IS NULL
             AND archived_at IS NULL`,
        )
        .bind(id, at)
    : db
        .prepare(
          `UPDATE patient SET archived_at = NULL WHERE id = ?1 AND merged_into IS NULL AND deleted_at IS NULL
             AND archived_at IS NOT NULL`,
        )
        .bind(id)
}

/** The admin request this acts on, marked done with its event, only when the change it asked for
 *  is in place (`merged`: the other record now points at the kept one; `archived`: the record's
 *  archived_at is `at`; `deleted`: its deleted_at is `at`). Two statements, after the change.
 *  (1.20.0, bug cr-8-sit11-pen-01) With `guarded`, the statement right before them must have
 *  written its row, so a change that lost (409) marks nothing done. */
export function requestDoneStatements(
  db: D1Database,
  requestId: number,
  w: { at: number; author: number; actingAdmin: number | null },
  done:
    | { merged: { id: number; into: number } }
    | { archived: { id: number; at: number } }
    | { deleted: { id: number; at: number } },
  guarded = false,
): D1PreparedStatement[] {
  const [check, a, b] =
    'merged' in done
      ? ['merged_into = ?5', done.merged.id, done.merged.into]
      : 'deleted' in done
        ? ['deleted_at = ?5', done.deleted.id, done.deleted.at]
        : ['archived_at = ?5', done.archived.id, done.archived.at]
  // (bug cr-8-sit9-pen-01) Only a request that asked for this action on this record. After the
  // merge's own statements a merge request of the two records names the kept one twice.
  const asked =
    'merged' in done
      ? `kind = 'merge' AND patient_id = ?5 AND other_patient_id = ?5`
      : 'deleted' in done
        ? `kind = 'delete' AND erase = 0 AND patient_id = ?4`
        : `kind = 'archive' AND patient_id = ?4`
  return [
    db
      .prepare(
        `UPDATE admin_request SET status = 'done', decided_at = ?2, decided_by = ?3
         WHERE id = ?1 AND status = 'open' AND ${asked}
           AND EXISTS (SELECT 1 FROM patient WHERE id = ?4 AND ${check})
           ${guarded ? 'AND changes() = 1' : ''}`,
      )
      .bind(requestId, w.at, w.author, a, b),
    db
      .prepare(
        `INSERT INTO admin_request_event (request_id, action, author, acting_admin, at)
         SELECT ?1, 'done', ?2, ?3, ?4 WHERE changes() = 1`,
      )
      .bind(requestId, w.author, w.actingAdmin, w.at),
  ]
}

/** (Bug cr-8-sit9-pen-01) True when `req` is an open request that asked for this action on
 *  these records: archive an `archive` request, delete a `delete` request, both for the record;
 *  merge a `merge` request naming the two records in either order. (1.20.0, bug
 *  cr-8-sit11-pen-01) No request asks for a restore. */
export function requestAnswers(
  req: AdminRequestRow | null,
  action:
    | { merge: { keep: number; other: number } }
    | { op: 'archive' | 'restore' | 'delete'; id: number },
): boolean {
  if (req?.status !== 'open') return false
  // (1.27.9, R103) A patient's erase request is answered on the erase page only.
  if ('op' in action && action.op === 'delete' && req.erase === 1) return false
  if ('merge' in action) {
    const { keep, other } = action.merge
    return (
      req.kind === 'merge' &&
      ((req.patient_id === keep && req.other_patient_id === other) ||
        (req.patient_id === other && req.other_patient_id === keep))
    )
  }
  return action.op !== 'restore' && req.kind === action.op && req.patient_id === action.id
}

/** The admin's reason for an archive, restore or delete (R64; change request
 *  admin-delete-tombstone), written only when the guarded statement right before it changed its
 *  row. Put it straight after that statement. */
export function recordActionStatement(
  db: D1Database,
  id: number,
  action: 'archive' | 'restore' | 'delete',
  reason: string,
  w: { at: number; author: number; actingAdmin: number | null },
): D1PreparedStatement {
  return db
    .prepare(
      `INSERT INTO record_action (patient_id, action, reason, at, author, acting_admin)
       SELECT ?1, ?2, ?3, ?4, ?5, ?6 WHERE changes() = 1`,
    )
    .bind(id, action, reason, w.at, w.author, w.actingAdmin)
}

/** Nothing refers to the record that delete must keep: no checked-in visit, note, message or
 *  payment (R64, BA-56). Binds ?1, the record. */
const EMPTY = `NOT EXISTS (SELECT 1 FROM booking WHERE patient_id = ?1
      AND (arrived_at IS NOT NULL OR visit_state IN ('arrived', 'in_exam', 'seen')))
  AND NOT EXISTS (SELECT 1 FROM note WHERE patient_id = ?1)
  AND NOT EXISTS (SELECT 1 FROM patient_message WHERE patient_id = ?1)
  AND NOT EXISTS (SELECT 1 FROM staff_message WHERE patient_id = ?1)
  AND NOT EXISTS (SELECT 1 FROM payment pa JOIN booking b ON b.id = pa.booking_id
    WHERE b.patient_id = ?1)`

/** (1.27.9, R103) The patient has asked for this record's information to be deleted and the
 *  request is open: the record's delete (R64) is not the answer to it. Binds ?1, the record. */
const ERASE_ASKED = `EXISTS (SELECT 1 FROM admin_request
  WHERE patient_id = ?1 AND status = 'open' AND kind = 'delete' AND erase = 1)`

/** True while an erase request of the record is open (then delete is 422). */
export async function isEraseAsked(db: D1Database, id: number): Promise<boolean> {
  return (await first<{ ok: number }>(db, `SELECT (${ERASE_ASKED}) AS ok`, id))?.ok === 1
}

/** True when the record may be deleted (else 409 `not_empty`). */
export async function isEmptyRecord(db: D1Database, id: number): Promise<boolean> {
  return (await first<{ ok: number }>(db, `SELECT (${EMPTY}) AS ok`, id))?.ok === 1
}

/** (Change request admin-delete-tombstone; contract 1.16.0) Delete erases the record in place:
 *  one guarded statement empties every personal column and sets `deleted_at` and `archived_at`,
 *  only when the record is live, empty and has no open erase request. The statements after it run only when it did: its
 *  links are removed, its bookings (never checked in, by the guard) are unlinked and kept (R37),
 *  no session keeps it open, and its pathway events and follow-ups are deleted. Its numbers stay issued and point at the erased row. Put the
 *  reason (recordActionStatement) straight after the first statement. */
export function deleteStatements(db: D1Database, id: number, at: number): D1PreparedStatement[] {
  const done = `EXISTS (SELECT 1 FROM patient WHERE id = ?1 AND deleted_at = ?2)`
  const s = (sql: string) => db.prepare(sql).bind(id, at)
  return [
    s(`UPDATE patient SET first_name = '', last_name = '', name_key = '', father_name = '',
         national_code = NULL, passport_no = NULL, nationality = '', birth_date = NULL, sex = NULL,
         mobile = NULL, landline = NULL, email = NULL, province = '', city = '', address = '',
         postal_code = '', em_name = '', em_rel = '', em_tel = NULL, insurer = '',
         insurance_no = '', supp_insurer = '', supp_no = '', lang = NULL, referral_source = NULL,
         referral_name = '', consent_at = NULL, consent_by = NULL, verified = 0,
         possible_duplicate = 0, pathway_stage = 'none', first_name_en = '', last_name_en = '',
         name_key_en = '', name_check = 0, mobile_cc = NULL, landline_cc = NULL, em_first = '',
         em_last = '', em_tel_cc = NULL, consent_source = NULL, last_message_at = NULL, deleted_at = ?2, archived_at = coalesce(archived_at, ?2)
       WHERE id = ?1 AND merged_into IS NULL AND deleted_at IS NULL AND ${EMPTY}
         AND NOT ${ERASE_ASKED}`),
    s(`DELETE FROM login_patient WHERE patient_id = ?1 AND ${done}`),
    s(`UPDATE booking SET patient_id = NULL WHERE patient_id = ?1 AND ${done}`),
    s(`UPDATE session SET current_patient = NULL WHERE current_patient = ?1 AND ${done}`),
    // (1.18.0, bug cr-8-sit10-pen-01) R64 "for good": its pathway and follow-ups, free text included.
    s(`DELETE FROM follow_up WHERE patient_id = ?1 AND ${done}`),
    s(`DELETE FROM pathway_event WHERE patient_id = ?1 AND ${done}`),
  ]
}
