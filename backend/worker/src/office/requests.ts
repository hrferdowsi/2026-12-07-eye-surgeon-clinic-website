// Requests to the admin and patients' change requests (cr-8-T33; R81 to R83; BA-74, BA-75;
// openapi.yaml /{plang}/staff/admin-requests/, .../filter/, .../{rid}/decide/,
// /{plang}/staff/change-requests/). Reads are bounded (P15: 50); every write is one batch whose
// later statements run only when the guarded first one changed its row.
import type { ChangeRowVM } from '@clinic/shared/core'
import type { D1Database, D1PreparedStatement, D1Value } from '../bindings.js'
import type { AdminRequestRow, PatientRow } from '../db/index.js'
import { recordOpen } from '../db/live.js'
import { loginKept } from '../db/staff.js'
import { all, first } from '../db/run.js'

/** Rows a list shows at most (P15). */
export const REQUESTS_LIMIT = 50

const COLUMNS = `id, kind, status, raised_by, acting_admin, patient_id, other_patient_id, reason,
  proposed, reply, created_at, erase`

export interface RequestFilter {
  /** '' or a kind; `erase`: the requests to delete a patient's information (R103), which
   *  `delete` then leaves out. */
  kind: string
  /** '' or open, done, declined. */
  status: string
  /** '' (anyone), a staff login's id, or `patient` (any patient's change request). */
  raisedBy: string
}

const KINDS = new Set(['general', 'archive', 'delete', 'erase', 'merge', 'detail_change'])
const STATUSES = new Set(['open', 'done', 'declined'])

/** (R103) A request to erase the record's information. Only the erasure itself marks it done. */
export const isEraseRequest = (r: AdminRequestRow): boolean => r.kind === 'delete' && r.erase === 1

/** The filter as sent, with anything unknown read as "any" (the list is never refused). */
export function filterOf(body: Readonly<Record<string, unknown>>): RequestFilter {
  const text = (name: string) => (typeof body[name] === 'string' ? body[name].trim() : '')
  const kind = text('kind')
  const status = text('status')
  const raisedBy = text('raised_by')
  return {
    kind: KINDS.has(kind) ? kind : '',
    status: STATUSES.has(status) ? status : '',
    raisedBy: raisedBy === 'patient' || /^[1-9]\d{0,14}$/.test(raisedBy) ? raisedBy : '',
  }
}

/** One request, or null (404). */
export function requestById(db: D1Database, id: number): Promise<AdminRequestRow | null> {
  return first<AdminRequestRow>(db, `SELECT ${COLUMNS} FROM admin_request WHERE id = ?1`, id)
}

/** The requests a page lists, newest first, at most 50: the session's own (`own`), every one
 *  through the admin's filter, or the open patient change requests (`changes`, oldest first). */
export function requestsFor(
  db: D1Database,
  scope: { own: number } | { filter: RequestFilter } | { changes: true },
): Promise<AdminRequestRow[]> {
  if ('changes' in scope) {
    return all<AdminRequestRow>(
      db,
      `SELECT ${COLUMNS} FROM admin_request WHERE status = 'open' AND kind = 'detail_change'
       ORDER BY created_at, id LIMIT ?1`,
      REQUESTS_LIMIT,
    )
  }
  if ('own' in scope) {
    return all<AdminRequestRow>(
      db,
      `SELECT ${COLUMNS} FROM admin_request WHERE raised_by = ?1
       ORDER BY created_at DESC, id DESC LIMIT ?2`,
      scope.own,
      REQUESTS_LIMIT,
    )
  }
  const where: string[] = []
  const values: D1Value[] = []
  const bind = (v: D1Value) => {
    values.push(v)
    return `?${String(values.length)}`
  }
  const f = scope.filter
  // (bug cr-11-sit6-functional-2-01) Both are stored as `delete`; the mark tells them apart.
  if (f.kind === 'erase' || f.kind === 'delete') {
    where.push(`kind = 'delete' AND erase = ${f.kind === 'erase' ? '1' : '0'}`)
  } else if (f.kind !== '') where.push(`kind = ${bind(f.kind)}`)
  if (f.status !== '') where.push(`status = ${bind(f.status)}`)
  if (f.raisedBy === 'patient') {
    where.push("raised_by IN (SELECT id FROM login WHERE role = 'patient')")
  } else if (f.raisedBy !== '') {
    where.push(`raised_by = ${bind(Number(f.raisedBy))}`)
  }
  const limit = bind(REQUESTS_LIMIT)
  return all<AdminRequestRow>(
    db,
    `SELECT ${COLUMNS} FROM admin_request ${where.length > 0 ? `WHERE ${where.join(' AND ')}` : ''}
     ORDER BY created_at DESC, id DESC LIMIT ${limit}`,
    ...values,
  )
}

/** Who writes: the acting login, and the admin while acting (P13). */
export interface RequestWriter {
  author: number
  actingAdmin: number | null
  at: number
}

/** R81: a new open request and its `raised` event. The event is written only when the request
 *  was. */
export function raiseStatements(
  db: D1Database,
  r: {
    kind: 'general' | 'archive' | 'delete' | 'merge'
    patient: number | null
    otherPatient: number | null
    reason: string
    /** (cr-11-T45, R103) With kind `delete`: the patient asked for their information to be
     *  deleted. `onlyOne`: not stored while such a request on the record is open. */
    erase?: boolean
    onlyOne?: boolean
  },
  w: RequestWriter,
): D1PreparedStatement[] {
  return [
    db
      .prepare(
        `INSERT INTO admin_request (kind, raised_by, acting_admin, patient_id, other_patient_id,
           reason, created_at, erase)
         SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8
         WHERE (?9 = 0 OR NOT EXISTS (SELECT 1 FROM admin_request
             WHERE patient_id = ?4 AND status = 'open' AND kind = 'delete' AND erase = 1))
           AND ${recordOpen('?4')} AND ${recordOpen('?5')} AND ${loginKept('?2')}`,
      )
      .bind(
        r.kind,
        w.author,
        w.actingAdmin,
        r.patient,
        r.otherPatient,
        r.reason,
        w.at,
        r.erase === true ? 1 : 0,
        r.onlyOne === true ? 1 : 0,
      ),
    db
      .prepare(
        `INSERT INTO admin_request_event (request_id, action, author, acting_admin, at)
         SELECT last_insert_rowid(), 'raised', ?1, ?2, ?3 WHERE changes() = 1`,
      )
      .bind(w.author, w.actingAdmin, w.at),
  ]
}

/** A detail change's rows (R82), as the portal writes them: `[{field, old, new}]`. */
export function changeRowsOf(proposed: string): ChangeRowVM[] {
  try {
    const parsed: unknown = JSON.parse(proposed)
    return Array.isArray(parsed) ? (parsed as ChangeRowVM[]) : []
  } catch {
    return []
  }
}

/** Columns that hold null for "nothing"; the others hold ''. */
const NULLABLE = new Set<string>([
  'national_code',
  'passport_no',
  'birth_date',
  'sex',
  'mobile',
  'landline',
  'email',
  'em_tel',
])

/** A detail change to apply: each column with its old and new value as the request shows them. */
export interface Apply {
  patient: number
  changes: { column: keyof PatientRow; old: string; new: string }[]
  /** (cr-11) Columns that follow from the changes (name keys, codes, the split): set in the
   *  same statement, not compared and not listed. */
  derived: { column: keyof PatientRow; value: string | number | null }[]
}

/** True when every old value of the change still matches the record (else 409 stale). */
export function stillMatches(p: PatientRow, a: Apply): boolean {
  return a.changes.every((c) => {
    const value = p[c.column]
    return (value === null ? '' : String(value)) === c.old
  })
}

/** (R60; contract 1.16.0, bug cr-8-sit8-functional-2) True when the record has a mobile number
 *  or an email now and would have neither with `next` (the values after the change). A record
 *  that never had either (added with "add a person", R65) is not held to the rule. */
export function losesLastContact(
  now: { mobile: string | null; email: string | null },
  next: { mobile: string; email: string },
): boolean {
  const had = (now.mobile ?? '') !== '' || (now.email ?? '') !== ''
  return had && next.mobile === '' && next.email === ''
}

/** R81, R82: `head` is the decision and its event; `apply`, for a done detail change, the
 *  record's new values. The decision is guarded by status `open` and, for a detail change, by
 *  every old value still on the record; the event and the values are written only when it
 *  changed its row. Put the audit line right after `head`, then `apply`. */
export function decideStatements(
  db: D1Database,
  id: number,
  d: { decision: 'done' | 'declined'; reply: string },
  w: RequestWriter,
  apply: Apply | null,
): { head: D1PreparedStatement[]; apply: D1PreparedStatement | null } {
  const guardValues: D1Value[] = []
  const guard = (apply?.changes ?? []).map((c) => {
    guardValues.push(c.old)
    return `coalesce(p.${c.column}, '') = ?${String(5 + guardValues.length)}`
  })
  const matches =
    apply === null
      ? ''
      : `AND EXISTS (SELECT 1 FROM patient p WHERE p.id = patient_id AND p.merged_into IS NULL AND p.deleted_at IS NULL
           ${guard.map((g) => `AND ${g}`).join(' ')})`
  const head = [
    db
      .prepare(
        `UPDATE admin_request SET status = ?2, reply = ?3, decided_at = ?4, decided_by = ?5
         WHERE id = ?1 AND status = 'open' AND ${recordOpen('patient_id')}
           AND ${recordOpen('other_patient_id')} ${matches}`,
      )
      .bind(id, d.decision, d.reply, w.at, w.author, ...guardValues),
    db
      .prepare(
        `INSERT INTO admin_request_event (request_id, action, author, acting_admin, at)
         SELECT ?1, ?2, ?3, ?4, ?5 WHERE changes() = 1`,
      )
      .bind(id, d.decision, w.author, w.actingAdmin, w.at),
  ]
  // (bug cr-8-sit8-pen-01) Nothing to apply: the request is only marked done, never with an
  // `UPDATE patient SET` of no columns.
  if (apply === null || d.decision !== 'done') return { head, apply: null }
  if (apply.changes.length === 0) return { head, apply: null }
  {
    const values: D1Value[] = [apply.patient, id, w.at, w.author]
    const sets = apply.changes.map((c) => {
      values.push(c.new)
      const at = `?${String(values.length)}`
      return `${c.column} = ${NULLABLE.has(c.column) ? `nullif(${at}, '')` : at}`
    })
    for (const d of apply.derived) {
      values.push(d.value)
      sets.push(`${d.column} = ?${String(values.length)}`)
    }
    const write = db
      .prepare(
        `UPDATE patient SET ${sets.join(', ')} WHERE id = ?1 AND merged_into IS NULL AND deleted_at IS NULL
         AND EXISTS (SELECT 1 FROM admin_request WHERE id = ?2 AND status = 'done'
           AND decided_at = ?3 AND decided_by = ?4)`,
      )
      .bind(...values)
    return { head, apply: write }
  }
}
