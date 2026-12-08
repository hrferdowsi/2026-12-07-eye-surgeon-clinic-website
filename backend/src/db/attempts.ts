// Queries on `attempt` (architecture section 4 and 7). `subject` is never an address or a number.
import type { Db } from './open.js'
import { perConnection } from './statements.js'

export type AttemptKind = 'check' | 'sign-in' | 'booking' | 'request'

const queries = perConnection((db: Db) => ({
  insert: db.prepare<{ kind: AttemptKind; subject: string; at: number }>(
    'INSERT INTO attempt (kind, subject, at) VALUES (@kind, @subject, @at)',
  ),
  count: db.prepare<{ kind: AttemptKind; subject: string; since: number }, { n: number }>(
    'SELECT count(*) AS n FROM attempt WHERE kind = @kind AND subject = @subject AND at > @since',
  ),
  deleteBefore: db.prepare<[number]>('DELETE FROM attempt WHERE at < ?'),
}))

export function insertAttempt(db: Db, kind: AttemptKind, subject: string, at: number): void {
  queries(db).insert.run({ kind, subject, at })
}

/** Attempts of `kind` by `subject` after `since`. */
export function countAttempts(db: Db, kind: AttemptKind, subject: string, since: number): number {
  return queries(db).count.get({ kind, subject, since })?.n ?? 0
}

export function deleteAttemptsBefore(db: Db, at: number): number {
  return queries(db).deleteBefore.run(at).changes
}
