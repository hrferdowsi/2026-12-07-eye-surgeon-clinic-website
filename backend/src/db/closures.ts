// Queries on `closure` (architecture section 4; R33). Times are UTC seconds.
import type { Span } from './bookings.js'
import type { Db } from './open.js'
import { perConnection } from './statements.js'

export interface NewClosure {
  starts_at: number
  ends_at: number
  note: string
  created_by: number | null
  created_at: number
}

/** A closure as the staff pages show it; the note is staff text only. */
export interface ClosureRow {
  id: number
  starts_at: number
  ends_at: number
  note: string
}

const queries = perConnection((db: Db) => ({
  insert: db.prepare<NewClosure>(
    `INSERT INTO closure (starts_at, ends_at, note, created_by, created_at)
     VALUES (@starts_at, @ends_at, @note, @created_by, @created_at)`,
  ),
  overlapping: db.prepare<{ from: number; to: number }, Span>(
    `SELECT starts_at, ends_at FROM closure
     WHERE starts_at < @to AND ends_at > @from ORDER BY starts_at`,
  ),
  rowsOverlapping: db.prepare<{ from: number; to: number }, ClosureRow>(
    `SELECT id, starts_at, ends_at, note FROM closure
     WHERE starts_at < @to AND ends_at > @from ORDER BY starts_at, id`,
  ),
  endingAfter: db.prepare<[number], ClosureRow>(
    'SELECT id, starts_at, ends_at, note FROM closure WHERE ends_at > ? ORDER BY starts_at, id',
  ),
  remove: db.prepare<[number]>('DELETE FROM closure WHERE id = ?'),
}))

export function insertClosure(db: Db, row: NewClosure): number {
  return Number(queries(db).insert.run(row).lastInsertRowid)
}

/** Closures overlapping [from, to). The note is not read: it never reaches a patient page. */
export function closuresOverlapping(db: Db, from: number, to: number): Span[] {
  return queries(db).overlapping.all({ from, to })
}

/** Closures overlapping [from, to) with their id and note: staff pages only. */
export function closureRowsOverlapping(db: Db, from: number, to: number): ClosureRow[] {
  return queries(db).rowsOverlapping.all({ from, to })
}

/** Closures not yet over at `at`, in time order (the closures page, R33). */
export function closuresEndingAfter(db: Db, at: number): ClosureRow[] {
  return queries(db).endingAfter.all(at)
}

/** Reopening (R33): returns false when there was no such closure. */
export function deleteClosure(db: Db, id: number): boolean {
  return queries(db).remove.run(id).changes === 1
}
