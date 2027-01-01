// What the staff pages read and change on `booking` and `request` (R31 to R34, R36, R32a, R37;
// ported from backend/src/db/staff-records.ts). Every list is bounded: a day, a page of 50, or a
// find capped at FIND_LIMIT. A change that writes more than one row is one batch, each dependent
// write guarded in its own WHERE and its `changes` checked (standards 13f).
import type { HeardFrom, Lang, NameVM } from '@clinic/shared/core'
import type { D1Database, D1PreparedStatement, D1Value } from '../bindings.js'
import { freeFollowUpStatement, bookingInsert, type NewBooking } from './bookings.js'
import type { NewClosure } from './closures.js'
import { codeOf } from './phone.js'
import { recordOpen } from './live.js'
import { all, first, insertedId, uniqueColumn, type Inserted } from './run.js'

/** (cr-8-sit3-pen-01; openapi 1.11.0 P13, P14) Statements run after a write in its batch: the
 *  write's audit line, guarded by `afterChange` so a write that changed nothing leaves none. */
type After = readonly D1PreparedStatement[]

/** One write and what follows it, in one batch; the rows the write changed. */
async function changedWith(
  db: D1Database,
  write: D1PreparedStatement,
  after: After,
): Promise<number> {
  const [result] = await db.batch([write, ...after])
  return result?.meta.changes ?? 0
}

/** A booking as the staff see it: every column but the view key and the form token. */
export interface BookingRow {
  id: number
  reference: string
  starts_at: number
  ends_at: number
  status: 'booked' | 'cancelled'
  confirmed_at: number | null
  cancelled_by: 'patient' | 'staff' | null
  name: string
  phone: string
  is_child: 0 | 1
  age: number | null
  reason: string
  note: string
  heard_from: HeardFrom | null
  lang: Lang
  source: 'web' | 'staff'
  /** (cr-8, D36, D39) The calendar, the linked record and the visit state with its times. */
  doctor_id: number
  patient_id: number | null
  visit_state: 'arrived' | 'in_exam' | 'seen' | 'no_show' | null
  arrived_at: number | null
  in_exam_at: number | null
  seen_at: number | null
  patient_number_hint: string | null
  surgery_hint: 'yes' | 'no' | 'unsure' | null
  referral_name: string | null
  booked_by: number | null
  /** (Q22) The closure that marked the visit "time must change", or null. */
  closure_id: number | null
  /** (cr-11) The split name ('' on a row no cr-11 form wrote), the code and the email. */
  first_name: string
  last_name: string
  first_name_en: string
  last_name_en: string
  name_check: number
  phone_cc: string | null
  email: string | null
}

export interface RequestRow {
  id: number
  reference: string
  kind: 'call' | 'abroad'
  status: 'new' | 'called' | 'closed'
  cause: 'chosen' | 'none_free' | 'paused'
  name: string
  phone: string | null
  email: string | null
  country: string | null
  country_other: string | null
  reach_by: 'call' | 'whatsapp' | 'email'
  reason: string
  preferred_days: string
  note: string
  lang: Lang
  created_at: number
  closed_at: number | null
  booking_id: number | null
  /** (cr-11) As on BookingRow; `whom` null reads as the doctor. */
  first_name: string
  last_name: string
  first_name_en: string
  last_name_en: string
  name_check: number
  phone_cc: string | null
  whom: 'doctor' | 'optometrist' | null
}

export const REQUESTS_PER_PAGE = 50
/** Find by phone (R36): the most recent records of one number. */
export const FIND_LIMIT = 50

const BOOKING = `SELECT id, reference, starts_at, ends_at, status, confirmed_at, cancelled_by, name,
  phone, is_child, age, reason, note, heard_from, lang, source, doctor_id, patient_id, visit_state,
  arrived_at, in_exam_at, seen_at, patient_number_hint, surgery_hint, referral_name, booked_by,
  first_name, last_name, first_name_en, last_name_en, name_check, phone_cc, email, closure_id
  FROM booking`
const REQUEST = `SELECT id, reference, kind, status, cause, name, phone, email, country,
  country_other, reach_by, reason, preferred_days, note, lang, created_at, closed_at, booking_id,
  first_name, last_name, first_name_en, last_name_en, name_check, phone_cc, whom
  FROM request`

export function bookingById(db: D1Database, id: number): Promise<BookingRow | null> {
  // (Q11) A visit of a deleted record has no address of its own: every route by id is 404.
  return first<BookingRow>(db, `${BOOKING} WHERE id = ?1 AND ${recordOpen('patient_id')}`, id)
}

/** (cr-8-T25) A record's bookings, newest first, at most 50 (P15): its visits section. */
export function bookingsOfPatient(db: D1Database, patientId: number): Promise<BookingRow[]> {
  return all<BookingRow>(
    db,
    `${BOOKING} WHERE patient_id = ?1 ORDER BY starts_at DESC, id DESC LIMIT 50`,
    patientId,
  )
}

export function bookingRowByReference(
  db: D1Database,
  reference: string,
): Promise<BookingRow | null> {
  // (Q11) A search never finds a visit of a deleted record.
  return first<BookingRow>(
    db,
    `${BOOKING} WHERE reference = ?1 AND ${recordOpen('patient_id')}`,
    reference,
  )
}

export function bookingsByPhone(db: D1Database, phone: string): Promise<BookingRow[]> {
  return all<BookingRow>(
    db,
    `${BOOKING} WHERE phone = ?1 ORDER BY starts_at DESC LIMIT ?2`,
    phone,
    FIND_LIMIT,
  )
}

/** Bookings of every status starting in [from, to), in time order: of one doctor (doctor 1
 *  unless named), or of every doctor with `null` (cr-8, R69). */
export function bookingsStarting(
  db: D1Database,
  from: number,
  to: number,
  doctorId: number | null = 1,
): Promise<BookingRow[]> {
  return all<BookingRow>(
    db,
    `${BOOKING} WHERE starts_at >= ?1 AND starts_at < ?2 AND (?3 IS NULL OR doctor_id = ?3)
     ORDER BY starts_at, id`,
    from,
    to,
    doctorId,
  )
}

/** Booked bookings overlapping [from, to), with their details (the closures page). */
export function bookedRowsOverlapping(
  db: D1Database,
  from: number,
  to: number,
): Promise<BookingRow[]> {
  return all<BookingRow>(
    db,
    `${BOOKING} WHERE status = 'booked' AND starts_at < ?2 AND ends_at > ?1 ORDER BY starts_at`,
    from,
    to,
  )
}

export async function anyBookingFrom(db: D1Database, at: number): Promise<boolean> {
  const row = await first<{ found: number }>(
    db,
    'SELECT EXISTS (SELECT 1 FROM booking WHERE starts_at >= ?1) AS found',
    at,
  )
  return row?.found === 1
}

/** R32: confirmed once, for every account. Returns false when it already was. */
export async function confirmBooking(
  db: D1Database,
  id: number,
  at: number,
  after: After = [],
): Promise<boolean> {
  const write = db
    .prepare(
      `UPDATE booking SET confirmed_at = ?2
       WHERE id = ?1 AND confirmed_at IS NULL AND ${recordOpen('patient_id')}`,
    )
    .bind(id, at)
  return (await changedWith(db, write, after)) === 1
}

/** R34, a booking taken by the office, in one batch when it comes from a request: the guarded
 *  insert (no web limits; also refused when the request is gone), then the request closed and
 *  pointing to the new booking, guarded by the insert having written its row. */
export async function insertStaffBooking(
  db: D1Database,
  row: NewBooking,
  requestId: number | null,
  after: After = [],
): Promise<Inserted> {
  const statements = [bookingInsert(db, row, null, requestId)]
  if (requestId !== null) {
    statements.push(
      db
        .prepare(
          `UPDATE request SET status = 'closed', closed_at = coalesce(closed_at, ?2),
             booking_id = (SELECT id FROM booking WHERE view_key = ?3)
           WHERE id = ?1 AND changes() = 1`,
        )
        .bind(requestId, row.created_at, row.view_key),
    )
  }
  let results
  try {
    results = await db.batch([...statements, ...after])
  } catch (err) {
    const column = uniqueColumn(err, 'booking')
    if (column === null) throw err
    return { kind: 'unique', column }
  }
  const [made, closed] = results
  const id = made === undefined ? null : insertedId(made)
  if (id === null) return { kind: 'refused' }
  if (requestId !== null && closed?.meta.changes !== 1) {
    throw new Error('request: the booking was made but the request was not closed')
  }
  return { kind: 'inserted', id }
}

/** R32, the office's cancel in one batch: the booking (this id and reference, still booked) is
 *  cancelled, and with `closure` the time is closed, guarded by the cancel having changed its row.
 *  False when nothing was cancelled (already cancelled, or gone). */
export async function cancelByStaffBatch(
  db: D1Database,
  booking: { id: number; reference: string },
  at: number,
  closure: NewClosure | null,
  after: After = [],
): Promise<boolean> {
  const statements = [
    db
      .prepare(
        `UPDATE booking SET status = 'cancelled', cancelled_by = 'staff', cancelled_at = ?3
         WHERE id = ?1 AND reference = ?2 AND status = 'booked' AND ${recordOpen('patient_id')}`,
      )
      .bind(booking.id, booking.reference, at),
  ]
  if (closure !== null) {
    statements.push(
      db
        .prepare(
          // (cr-8) The time stays closed for the booking's doctor only (R68).
          `INSERT INTO closure (starts_at, ends_at, note, created_by, created_at, doctor_id)
           SELECT ?1, ?2, ?3, ?4, ?5, (SELECT doctor_id FROM booking WHERE id = ?6)
           WHERE changes() = 1`,
        )
        .bind(
          closure.starts_at,
          closure.ends_at,
          closure.note,
          closure.created_by,
          closure.created_at,
          booking.id,
        ),
    )
  }
  // Last: `after` counts on the statements before it (changes()).
  const [cancelled, closed] = await db.batch([
    ...statements,
    ...after,
    freeFollowUpStatement(db, booking.id),
  ])
  if (cancelled?.meta.changes !== 1) return false
  if (closure !== null && closed?.meta.changes !== 1) {
    throw new Error('closure: the booking was cancelled but its time was not closed')
  }
  return true
}

/** (cr-11, Q1) The split of the edited name, at ?from to ?from+3, and the mark "check the name"
 *  cleared. A page from before cr-11 sends one name (values null): the split stands while that
 *  name (?2) still says it, and is emptied otherwise. The row's values are the ones before. */
const splitSet = (from: number): string =>
  ['first_name', 'last_name', 'first_name_en', 'last_name_en']
    .map(
      (c, i) =>
        `${c} = coalesce(?${String(from + i)},
          CASE WHEN trim(first_name || ' ' || last_name) = ?2 THEN ${c} ELSE '' END)`,
    )
    .concat('name_check = 0')
    .join(', ')
const splitValues = (p: NameVM | null): (string | null)[] =>
  p === null ? [null, null, null, null] : [p.first, p.last, p.firstEn, p.lastEn]

export async function editBooking(
  db: D1Database,
  id: number,
  details: {
    name: string
    person: NameVM | null
    phone: string
    is_child: 0 | 1
    age: number | null
    note: string
  },
  after: After = [],
): Promise<boolean> {
  const write = db
    .prepare(
      `UPDATE booking SET name = ?2, phone = ?3, is_child = ?4, age = ?5, note = ?6,
         phone_cc = ?7, ${splitSet(8)}
       WHERE id = ?1 AND ${recordOpen('patient_id')}`,
    )
    .bind(
      id,
      details.name,
      details.phone,
      details.is_child,
      details.age,
      details.note,
      codeOf(details.phone),
      ...splitValues(details.person),
    )
  return (await changedWith(db, write, after)) === 1
}

/** R37: the row and the patient's details at once. A request made into it keeps no link.
 *  (cr-8, R64) A booking linked to a record is a visit and is never deleted: the delete is
 *  guarded, and false then. */
export async function deleteBooking(
  db: D1Database,
  id: number,
  after: After = [],
): Promise<boolean> {
  const unlinked = 'SELECT id FROM booking WHERE id = ?1 AND patient_id IS NULL'
  const results = await db.batch([
    ...bookingDependents(db, unlinked, id),
    db.prepare('DELETE FROM booking WHERE id = ?1 AND patient_id IS NULL').bind(id),
    ...after,
  ])
  return (results[BOOKING_DEPENDENTS]?.meta.changes ?? 0) === 1
}

/** How many statements `bookingDependents` gives. */
export const BOOKING_DEPENDENTS = 4

/** (bug cr-8-sit6-regression-4, R37) The rows that reference the bookings `select` names
 *  (`select` is a SELECT of booking ids taking `bind`), removed or unlinked so that deleting
 *  those bookings does not fail its foreign keys. Run them in the same batch, before the
 *  booking. A follow-up belongs to a record, so it stays and loses only the booking. */
export function bookingDependents(
  db: D1Database,
  select: string,
  ...bind: D1Value[]
): D1PreparedStatement[] {
  return [
    db.prepare(`DELETE FROM fee_adjustment WHERE booking_id IN (${select})`).bind(...bind),
    db.prepare(`DELETE FROM payment WHERE booking_id IN (${select})`).bind(...bind),
    db.prepare(`DELETE FROM satisfaction WHERE booking_id IN (${select})`).bind(...bind),
    db
      .prepare(`UPDATE follow_up SET booking_id = NULL WHERE booking_id IN (${select})`)
      .bind(...bind),
  ]
}

export function requestById(db: D1Database, id: number): Promise<RequestRow | null> {
  return first<RequestRow>(db, `${REQUEST} WHERE id = ?1`, id)
}

export function requestRowByReference(
  db: D1Database,
  reference: string,
): Promise<RequestRow | null> {
  return first<RequestRow>(db, `${REQUEST} WHERE reference = ?1`, reference)
}

export function requestsByPhone(db: D1Database, phone: string): Promise<RequestRow[]> {
  return all<RequestRow>(
    db,
    `${REQUEST} WHERE phone = ?1 ORDER BY created_at DESC LIMIT ?2`,
    phone,
    FIND_LIMIT,
  )
}

/** Page `page` (from 1) of the request list: new by arrival, oldest first; then called, newest
 *  first; then closed, most recently closed first (openapi.yaml /staff/requests/page/{n}/). */
export function requestsPage(db: D1Database, page: number): Promise<RequestRow[]> {
  return all<RequestRow>(
    db,
    `${REQUEST}
     ORDER BY CASE status WHEN 'new' THEN 0 WHEN 'called' THEN 1 ELSE 2 END,
       CASE status WHEN 'new' THEN created_at ELSE -coalesce(closed_at, created_at) END, id
     LIMIT ?1 OFFSET ?2`,
    REQUESTS_PER_PAGE,
    (page - 1) * REQUESTS_PER_PAGE,
  )
}

export async function requestCount(db: D1Database): Promise<number> {
  return (await first<{ n: number }>(db, 'SELECT count(*) AS n FROM request'))?.n ?? 0
}

export async function newRequestCount(db: D1Database): Promise<number> {
  const row = await first<{ n: number }>(
    db,
    "SELECT count(*) AS n FROM request WHERE status = 'new'",
  )
  return row?.n ?? 0
}

/** `called` only from `new`: a closed request stays closed. False when no row changed: a repeat,
 *  or the request is gone. */
export async function markRequestCalled(
  db: D1Database,
  id: number,
  after: After = [],
): Promise<boolean> {
  const write = db
    .prepare("UPDATE request SET status = 'called' WHERE id = ?1 AND status = 'new'")
    .bind(id)
  return (await changedWith(db, write, after)) === 1
}

/** `closed_at` is set once and kept on a repeat; a repeat changes no row (cr-8-sit3-pen-01: so
 *  it writes no audit line either). */
export async function markRequestClosed(
  db: D1Database,
  id: number,
  at: number,
  after: After = [],
): Promise<boolean> {
  const write = db
    .prepare(
      `UPDATE request SET status = 'closed', closed_at = coalesce(closed_at, ?2)
       WHERE id = ?1 AND status <> 'closed'`,
    )
    .bind(id, at)
  return (await changedWith(db, write, after)) === 1
}

/** (1.12.0 P14) `after`: the audit line, written in the same batch only when the row changed.
 *  False when the request is gone. */
export async function editRequest(
  db: D1Database,
  id: number,
  details: { name: string; person: NameVM | null; phone: string | null; note: string },
  after: After = [],
): Promise<boolean> {
  const write = db
    .prepare(
      `UPDATE request SET name = ?2, phone = ?3, note = ?4, phone_cc = ?5, ${splitSet(6)}
       WHERE id = ?1`,
    )
    .bind(
      id,
      details.name,
      details.phone,
      details.note,
      codeOf(details.phone),
      ...splitValues(details.person),
    )
  return (await changedWith(db, write, after)) === 1
}

export async function deleteRequest(
  db: D1Database,
  id: number,
  after: After = [],
): Promise<boolean> {
  const write = db.prepare('DELETE FROM request WHERE id = ?1').bind(id)
  return (await changedWith(db, write, after)) === 1
}
