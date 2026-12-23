// Running bound statements on D1 (standards 13f, "D1 rules"): every value is bound, never written
// into the SQL text. A rule that limits a write is checked inside the write, and the caller reads
// `meta.changes`; `last_row_id` is read only when one row was written (cycle-1 probe).
import type { D1Database, D1PreparedStatement, D1Result, D1Value } from '../bindings.js'

export async function all<T>(db: D1Database, sql: string, ...values: D1Value[]): Promise<T[]> {
  return (
    await db
      .prepare(sql)
      .bind(...values)
      .all<T>()
  ).results
}

export function first<T>(db: D1Database, sql: string, ...values: D1Value[]): Promise<T | null> {
  return db
    .prepare(sql)
    .bind(...values)
    .first<T>()
}

/** Runs a write and returns how many rows it changed. */
export async function changes(db: D1Database, sql: string, ...values: D1Value[]): Promise<number> {
  return (
    await db
      .prepare(sql)
      .bind(...values)
      .run()
  ).meta.changes
}

/** The id of the row a guarded insert wrote, or null when its guard refused it. */
export function insertedId(result: D1Result): number | null {
  return result.meta.changes === 1 ? result.meta.last_row_id : null
}

/** The column a unique constraint refused, from D1's message
 *  "D1_ERROR: UNIQUE constraint failed: <table>.<column>: SQLITE_CONSTRAINT ...", or null. For an
 *  index on several columns ("booking.doctor_id, booking.starts_at", cr-8) the last one. */
export function uniqueColumn(err: unknown, table: string): string | null {
  if (!(err instanceof Error)) return null
  const m = new RegExp(`UNIQUE constraint failed: ((?:${table}\\.[a-z_]+(?:, )?)+)`).exec(
    err.message,
  )
  return (
    m?.[1]
      ?.split(', ')
      .pop()
      ?.slice(table.length + 1) ?? null
  )
}

/** The outcome of a guarded insert: written, refused by its own guard, or refused by a unique
 *  constraint (the column named). Every other error is a fault and is thrown. */
export type Inserted =
  { kind: 'inserted'; id: number } | { kind: 'refused' } | { kind: 'unique'; column: string }

export async function guardedInsert(
  db: D1Database,
  table: string,
  sql: string,
  values: D1Value[],
): Promise<Inserted> {
  return guardedRun(table, db.prepare(sql).bind(...values))
}

/** guardedInsert for a statement already bound. */
export async function guardedRun(table: string, statement: D1PreparedStatement): Promise<Inserted> {
  try {
    const id = insertedId(await statement.run())
    return id === null ? { kind: 'refused' } : { kind: 'inserted', id }
  } catch (err) {
    const column = uniqueColumn(err, table)
    if (column === null) throw err
    return { kind: 'unique', column }
  }
}
