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
 *  [from, to). The note is not read: it never reaches a patient page. */
export function closuresOverlapping(
  db: D1Database,
  from: number,
  to: number,
  doctorId = 1,
): Promise<Span[]> {
  return all<Span>(
    db,
    `SELECT starts_at, ends_at FROM closure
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
): Promise<boolean> {
  const [result] = await db.batch([
    db.prepare('DELETE FROM closure WHERE id = ?1').bind(id),
    ...after,
  ])
  return result?.meta.changes === 1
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
 *  doctor), only for the calendar that login holds. */
export function insertRunStatement(
  db: D1Database,
  spans: readonly Span[],
  row: Pick<NewClosure, 'note' | 'created_by' | 'created_at'> & { doctor_id: number | null },
  ownLogin: number | null,
): D1PreparedStatement {
  return db
    .prepare(
      `INSERT INTO closure (starts_at, ends_at, note, created_by, created_at, doctor_id)
       SELECT json_extract(j.value, '$.starts_at'), json_extract(j.value, '$.ends_at'),
         ?2, ?3, ?4, ?5 FROM json_each(?1) j
       WHERE ?6 IS NULL OR EXISTS (SELECT 1 FROM doctor WHERE id = ?5 AND login_id = ?6)`,
    )
    .bind(JSON.stringify(spans), row.note, row.created_by, row.created_at, row.doctor_id, ownLogin)
}
