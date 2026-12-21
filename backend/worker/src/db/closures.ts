// Queries on `closure` (architecture section 4; R33; ported from backend/src/db/closures.ts).
import type { D1Database } from '../bindings.js'
import type { Span } from './bookings.js'
import { all, changes, insertedId } from './run.js'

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

export async function insertClosure(db: D1Database, row: NewClosure): Promise<number> {
  const result = await db
    .prepare(
      `INSERT INTO closure (starts_at, ends_at, note, created_by, created_at)
       VALUES (?1, ?2, ?3, ?4, ?5)`,
    )
    .bind(row.starts_at, row.ends_at, row.note, row.created_by, row.created_at)
    .run()
  const id = insertedId(result)
  if (id === null) throw new Error('closure: the insert wrote no row')
  return id
}

/** Closures overlapping [from, to). The note is not read: it never reaches a patient page. */
export function closuresOverlapping(db: D1Database, from: number, to: number): Promise<Span[]> {
  return all<Span>(
    db,
    'SELECT starts_at, ends_at FROM closure WHERE starts_at < ?2 AND ends_at > ?1 ORDER BY starts_at',
    from,
    to,
  )
}

/** Closures overlapping [from, to) with their id and note: staff pages only. */
export function closureRowsOverlapping(
  db: D1Database,
  from: number,
  to: number,
): Promise<ClosureRow[]> {
  return all<ClosureRow>(
    db,
    `SELECT id, starts_at, ends_at, note FROM closure
     WHERE starts_at < ?2 AND ends_at > ?1 ORDER BY starts_at, id`,
    from,
    to,
  )
}

/** Closures not yet over at `at`, in time order (the closures page, R33). */
export function closuresEndingAfter(db: D1Database, at: number): Promise<ClosureRow[]> {
  return all<ClosureRow>(
    db,
    'SELECT id, starts_at, ends_at, note FROM closure WHERE ends_at > ?1 ORDER BY starts_at, id',
    at,
  )
}

/** Reopening (R33): returns false when there was no such closure. */
export async function deleteClosure(db: D1Database, id: number): Promise<boolean> {
  return (await changes(db, 'DELETE FROM closure WHERE id = ?1', id)) === 1
}
