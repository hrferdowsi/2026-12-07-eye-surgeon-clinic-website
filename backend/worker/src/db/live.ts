// Q11 (contract 1.27.10; R103, BA-104): the seal holds for whatever starts from something else
// than the record (a message, a note, a version, a request, a visit). This is the one check, used
// in reads and, in the statement itself, in every write.
import type { D1Database } from '../bindings.js'
import { first } from './run.js'

/** SQL: true while `column` names no deleted record (a null names none). `column` is written into
 *  the query: a column or parameter name from this code, never a value. */
export const recordOpen = (column: string): string =>
  `NOT EXISTS (SELECT 1 FROM patient sp WHERE sp.id = ${column} AND sp.deleted_at IS NOT NULL)`

/** True when any of the records is deleted. */
export async function anyDeleted(
  db: D1Database,
  ids: readonly (number | null)[],
): Promise<boolean> {
  const row = await first<{ n: number }>(
    db,
    `SELECT count(*) AS n FROM patient
     WHERE id IN (SELECT value FROM json_each(?1)) AND deleted_at IS NOT NULL`,
    JSON.stringify(ids),
  )
  return (row?.n ?? 0) > 0
}
