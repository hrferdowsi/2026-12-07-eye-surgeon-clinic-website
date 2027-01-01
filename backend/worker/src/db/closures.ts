// Queries on `closure` (architecture section 4; R33; ported from backend/src/db/closures.ts).
import type { D1Database, D1PreparedStatement } from '../bindings.js'
import type { Span } from './bookings.js'
import { all, first, insertedId } from './run.js'

export interface NewClosure {
  starts_at: number
  ends_at: number
  note: string
  created_by: number | null
  created_at: number
  /** (cr-8, R68) One doctor's closure; absent or null: the whole office, as before. */
  doctor_id?: number | null
}

/** A closure as the staff pages show it; the note is staff text only. */
export interface ClosureRow {
  id: number
  starts_at: number
  ends_at: number
  note: string
  /** (cr-8) null: the whole office. */
  doctor_id: number | null
}

export async function insertClosure(
  db: D1Database,
  row: NewClosure,
  after: readonly D1PreparedStatement[] = [],
): Promise<number> {
  const insert = db
    .prepare(
      `INSERT INTO closure (starts_at, ends_at, note, created_by, created_at, doctor_id)
       VALUES (?1, ?2, ?3, ?4, ?5, ?6)`,
    )
    .bind(
      row.starts_at,
      row.ends_at,
      row.note,
      row.created_by,
      row.created_at,
      row.doctor_id ?? null,
    )
  // (cr-8-sit3-pen-01) The audit line goes in the same batch as the closure.
  const [result] = await db.batch([insert, ...after])
  const id = result === undefined ? null : insertedId(result)
  if (id === null) throw new Error('closure: the insert wrote no row')
  return id
}

/** Closures of the whole office or of one doctor (doctor 1 unless named, cr-8 R68) overlapping
 *  [from, to), each with whose it is (MK-93). The note is not read: it never reaches a patient
 *  page. */
export function closuresOverlapping(
  db: D1Database,
  from: number,
  to: number,
  doctorId = 1,
): Promise<(Span & { doctor_id: number | null })[]> {
  return all<Span & { doctor_id: number | null }>(
    db,
    `SELECT starts_at, ends_at, doctor_id FROM closure
     WHERE (doctor_id IS NULL OR doctor_id = ?3) AND starts_at < ?2 AND ends_at > ?1
     ORDER BY starts_at`,
    from,
    to,
    doctorId,
  )
}

/** Closures of the whole office or of one doctor (doctor 1 unless named) overlapping [from, to)
 *  with their id and note: staff pages only. */
export function closureRowsOverlapping(
  db: D1Database,
  from: number,
  to: number,
  doctorId = 1,
): Promise<ClosureRow[]> {
  return all<ClosureRow>(
    db,
    `SELECT id, starts_at, ends_at, note, doctor_id FROM closure
     WHERE (doctor_id IS NULL OR doctor_id = ?3) AND starts_at < ?2 AND ends_at > ?1
     ORDER BY starts_at, id`,
    from,
    to,
    doctorId,
  )
}

/** Closures not yet over at `at`, in time order (the closures page, R33). */
export function closuresEndingAfter(db: D1Database, at: number): Promise<ClosureRow[]> {
  return all<ClosureRow>(
    db,
    'SELECT id, starts_at, ends_at, note, doctor_id FROM closure WHERE ends_at > ?1 ORDER BY starts_at, id',
    at,
  )
}

/** Reopening (R33): returns false when there was no such closure. */
export async function deleteClosure(
  db: D1Database,
  id: number,
  after: readonly D1PreparedStatement[] = [],
  before: readonly D1PreparedStatement[] = [],
): Promise<boolean> {
  const results = await db.batch([
    ...before,
    db.prepare('DELETE FROM closure WHERE id = ?1').bind(id),
    ...after,
  ])
  return results[before.length]?.meta.changes === 1
}

export interface DayClosureRow extends ClosureRow {
  created_by: number | null
  created_at: number
}

const DAY_CLOSURE = `SELECT id, starts_at, ends_at, note, doctor_id, created_by, created_at
  FROM closure`

export function closureById(db: D1Database, id: number): Promise<DayClosureRow | null> {
  return first<DayClosureRow>(db, `${DAY_CLOSURE} WHERE id = ?1`, id)
}

/** Every calendar's closures starting in [from, to). A closure lies within one Tehran day. */
export function closuresStartingStatement(
  db: D1Database,
  from: number,
  to: number,
): D1PreparedStatement {
  return db
    .prepare(`${DAY_CLOSURE} WHERE starts_at >= ?1 AND starts_at < ?2 ORDER BY starts_at, id`)
    .bind(from, to)
}

/** (cr-11-T108, Q21) A run: one closure for each day, in one statement. With `ownLogin` (a
 *  doctor), only for the calendar that login holds. (cr-11-T112, Q22; 1.27.8) Nothing is written
 *  when a booked visit stands inside whose id is not in `asked.shown`, the visits the reader was
 *  shown with the question. `asked.from` and `asked.to` bound the run's visits. */
export function insertRunStatement(
  db: D1Database,
  spans: readonly Span[],
  row: Pick<NewClosure, 'note' | 'created_by' | 'created_at'> & { doctor_id: number | null },
  ownLogin: number | null,
  asked: { from: number; to: number; shown: readonly number[] },
): D1PreparedStatement {
  return db
    .prepare(
      `INSERT INTO closure (starts_at, ends_at, note, created_by, created_at, doctor_id)
       SELECT json_extract(j.value, '$.starts_at'), json_extract(j.value, '$.ends_at'),
         ?2, ?3, ?4, ?5 FROM json_each(?1) j
       WHERE (?6 IS NULL OR EXISTS (SELECT 1 FROM doctor WHERE id = ?5 AND login_id = ?6))
         AND NOT EXISTS (SELECT 1 FROM booking b
           WHERE b.status = 'booked' AND b.starts_at >= ?7 AND b.starts_at < ?8
             AND (?5 IS NULL OR b.doctor_id = ?5)
             AND b.id NOT IN (SELECT value FROM json_each(?9))
             AND EXISTS (SELECT 1 FROM json_each(?1) k
               WHERE b.starts_at < json_extract(k.value, '$.ends_at')
                 AND b.ends_at > json_extract(k.value, '$.starts_at')))`,
    )
    .bind(
      JSON.stringify(spans),
      row.note,
      row.created_by,
      row.created_at,
      row.doctor_id,
      ownLogin,
      asked.from,
      asked.to,
      JSON.stringify(asked.shown),
    )
}

/** The closures that lie over `booking`'s time. A closure lies within one Tehran day, so the
 *  lower bound lets closure_starts seek. */
const OVER_BOOKING = `c.starts_at >= booking.starts_at - 86400 AND c.starts_at < booking.ends_at
  AND c.ends_at > booking.starts_at`

/** (cr-11-T112, Q22) "These visits cannot take place": every booked visit not yet arrived inside
 *  the run just written (the same author, moment and calendar) is marked with the closure of its
 *  day. For the batch of insertRunStatement, so a visit booked meanwhile is among them. `from` is
 *  the earliest a visit reaching into the run can start, `to` the end of the run. */
export function markVisitsStatement(
  db: D1Database,
  run: { created_at: number; created_by: number | null; doctor_id: number | null },
  from: number,
  to: number,
): D1PreparedStatement {
  return db
    .prepare(
      `UPDATE booking SET closure_id = (SELECT c.id FROM closure c WHERE ${OVER_BOOKING}
         AND c.created_at = ?1 AND c.created_by IS ?2 AND c.doctor_id IS ?3
         ORDER BY c.starts_at, c.id LIMIT 1)
       WHERE status = 'booked' AND visit_state IS NULL AND closure_id IS NULL
         AND starts_at >= ?4 AND starts_at < ?5 AND (?3 IS NULL OR doctor_id = ?3)`,
    )
    .bind(run.created_at, run.created_by, run.doctor_id, from, to)
}

/** (cr-11-T112, Q22) The marks of a closure that is about to go pass to another one over the same
 *  visit, of the office or of its doctor; with none, the mark goes. For one batch, before the
 *  delete. */
export function passMarksStatement(db: D1Database, closureId: number): D1PreparedStatement {
  return db
    .prepare(
      `UPDATE booking SET closure_id = (SELECT c.id FROM closure c WHERE ${OVER_BOOKING}
         AND c.id <> ?1 AND (c.doctor_id IS NULL OR c.doctor_id = booking.doctor_id)
         ORDER BY c.starts_at, c.id LIMIT 1)
       WHERE closure_id = ?1`,
    )
    .bind(closureId)
}

/** A mark counts while the visit is booked and the patient has not arrived. */
const MARKED = `closure_id IS NOT NULL AND status = 'booked' AND visit_state IS NULL`

export interface MarkRow {
  id: number
  closure_id: number
}

/** Every marked visit, read on booking_closure. */
export const marksStatement = (db: D1Database): D1PreparedStatement =>
  db.prepare(`SELECT id, closure_id FROM booking WHERE ${MARKED}`)

/** How many marked visits start at or after `from`, and the start of the first. The marks are few:
 *  named, so that the planner does not walk every booking to come on booking_starts instead. */
export async function marksFrom(
  db: D1Database,
  from: number,
): Promise<{ n: number; first: number | null }> {
  const row = await first<{ n: number; first: number | null }>(
    db,
    `SELECT count(*) AS n, min(starts_at) AS first FROM booking INDEXED BY booking_closure
     WHERE ${MARKED} AND starts_at >= ?1`,
    from,
  )
  return row ?? { n: 0, first: null }
}

/** (cr-11-T112) Whether this booking's time must change. */
export async function bookingMustChange(db: D1Database, id: number): Promise<boolean> {
  const row = await first<{ found: number }>(
    db,
    `SELECT EXISTS (SELECT 1 FROM booking WHERE id = ?1 AND ${MARKED}) AS found`,
    id,
  )
  return row?.found === 1
}
