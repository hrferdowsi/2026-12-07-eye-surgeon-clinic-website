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

const queries = perConnection((db: Db) => ({
  insert: db.prepare<NewClosure>(
    `INSERT INTO closure (starts_at, ends_at, note, created_by, created_at)
     VALUES (@starts_at, @ends_at, @note, @created_by, @created_at)`,
  ),
  overlapping: db.prepare<{ from: number; to: number }, Span>(
    `SELECT starts_at, ends_at FROM closure
     WHERE starts_at < @to AND ends_at > @from ORDER BY starts_at`,
  ),
}))

export function insertClosure(db: Db, row: NewClosure): number {
  return Number(queries(db).insert.run(row).lastInsertRowid)
}

/** Closures overlapping [from, to). The note is not read: it never reaches a patient page. */
export function closuresOverlapping(db: Db, from: number, to: number): Span[] {
  return queries(db).overlapping.all({ from, to })
}
