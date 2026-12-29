// Queries on `attempt` (architecture sections 4 and 7). `subject` is never an address or a number.
// Each limit is one guarded statement (plan section 1, "Transactions"), so two isolates cannot
// both take the last place. The window keeps the Node server's `at > since` (rule 16 parity).
import type { D1Database, D1PreparedStatement } from '../bindings.js'
import { changes, first, insertedId } from './run.js'

export type AttemptKind =
  'check' | 'sign-in' | 'booking' | 'request' | 'signup' | 'add-person' | 'search'

export async function insertAttempt(
  db: D1Database,
  kind: AttemptKind,
  subject: string,
  at: number,
): Promise<void> {
  await changes(
    db,
    'INSERT INTO attempt (kind, subject, at) VALUES (?1, ?2, ?3)',
    kind,
    subject,
    at,
  )
}

/** Attempts of `kind` by `subject` after `since`. */
export async function countAttempts(
  db: D1Database,
  kind: AttemptKind,
  subject: string,
  since: number,
): Promise<number> {
  const row = await first<{ n: number }>(
    db,
    'SELECT count(*) AS n FROM attempt WHERE kind = ?1 AND subject = ?2 AND at > ?3',
    kind,
    subject,
    since,
  )
  return row?.n ?? 0
}

/** Counts one attempt only while fewer than `max` were made after `since`: true when counted. */
export async function insertAttemptBelow(
  db: D1Database,
  kind: AttemptKind,
  subject: string,
  at: number,
  since: number,
  max: number,
): Promise<boolean> {
  const n = await changes(
    db,
    `INSERT INTO attempt (kind, subject, at) SELECT ?1, ?2, ?3
     WHERE (SELECT count(*) FROM attempt WHERE kind = ?1 AND subject = ?2 AND at > ?4) < ?5`,
    kind,
    subject,
    at,
    since,
    max,
  )
  return n === 1
}

/** R27: takes a place for both subjects at once, while each has fewer than `max` attempts after
 *  `since`, in one batch. Returns the two row ids, or null when either subject is limited. */
export async function insertCheckPair(
  db: D1Database,
  client: string,
  phone: string,
  at: number,
  since: number,
  max: number,
): Promise<[number, number] | null> {
  const [a, b] = await db.batch([
    db
      .prepare(
        `INSERT INTO attempt (kind, subject, at) SELECT 'check', ?1, ?3
         WHERE (SELECT count(*) FROM attempt WHERE kind = 'check' AND subject = ?1 AND at > ?4) < ?5
           AND (SELECT count(*) FROM attempt WHERE kind = 'check' AND subject = ?2 AND at > ?4) < ?5`,
      )
      .bind(client, phone, at, since, max),
    // changes() is the previous statement's: the phone's place is taken only with the client's.
    db
      .prepare("INSERT INTO attempt (kind, subject, at) SELECT 'check', ?1, ?2 WHERE changes() = 1")
      .bind(phone, at),
  ])
  const one = a === undefined ? null : insertedId(a)
  const two = b === undefined ? null : insertedId(b)
  return one === null || two === null ? null : [one, two]
}

/** Gives back places taken by insertCheckPair (a right pair is not a wrong try). */
export async function deleteAttempts(db: D1Database, ids: readonly number[]): Promise<void> {
  await db.batch(ids.map((id) => db.prepare('DELETE FROM attempt WHERE id = ?1').bind(id)))
}

export function deleteAttemptsBefore(db: D1Database, at: number): Promise<number> {
  return changes(db, 'DELETE FROM attempt WHERE at < ?1', at)
}

/** Gives back one place, for the caller's batch (a right sign-in is not a wrong try). */
export function deleteAttemptStatement(db: D1Database, id: number): D1PreparedStatement {
  return db.prepare('DELETE FROM attempt WHERE id = ?1').bind(id)
}

/** (cr-11, Q17) Counts one plain search for the login while both its minute and its hour have
 *  room, in one statement; a refused one is not counted. False when refused. */
export async function insertSearchAttempt(
  db: D1Database,
  subject: string,
  at: number,
  perMinute: number,
  perHour: number,
): Promise<boolean> {
  const made = await changes(
    db,
    `INSERT INTO attempt (kind, subject, at) SELECT 'search', ?1, ?2
     WHERE (SELECT count(*) FROM attempt WHERE kind = 'search' AND subject = ?1
              AND at > ?2 - 60) < ?3
       AND (SELECT count(*) FROM attempt WHERE kind = 'search' AND subject = ?1
              AND at > ?2 - 3600) < ?4`,
    subject,
    at,
    perMinute,
    perHour,
  )
  return made === 1
}
