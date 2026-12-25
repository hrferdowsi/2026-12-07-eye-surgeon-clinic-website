// Bug cr-8-sit8-performance-1 (architecture sections 2 and 8, "a few indexed D1 queries"): the
// staff messages page reads close to one index entry per thread, not the whole table per thread.
// The shape of the performance tester's seed (test/work/cr-8-sit8-performance/seed8.mjs): 3,000
// threads, 9,000 replies, one long thread, older messages read. Test data only.
import { beforeAll, describe, expect, it } from 'vitest'
import type { D1Database } from '../src/bindings.js'
import { chromeCounts } from '../src/db/staff.js'
import { MESSAGES_MAX, threadsFor, type Reader } from '../src/notes/messages.js'
import { rows } from './helpers/forms.js'
import { insertAccount } from './helpers/staff.js'
import { useLocalD1 } from './helpers/worker.js'

const d1 = useLocalD1()
const NOW = 1_800_000_000
const seq = (n: number) =>
  `WITH RECURSIVE q(i) AS (SELECT 0 UNION ALL SELECT i + 1 FROM q WHERE i < ${String(n - 1)})`

/** `db`, recording the rows each `all()` read (D1 meta.rows_read). */
function counting(db: D1Database, read: number[]): D1Database {
  return {
    ...db,
    batch: db.batch.bind(db),
    prepare(sql: string) {
      const bindWith = (...values: (string | number | null)[]) => {
        const stmt = db.prepare(sql).bind(...values)
        return {
          ...stmt,
          async all<T>() {
            const result = await stmt.all<T>()
            read.push((result.meta as { rows_read?: number }).rows_read ?? NaN)
            return result
          },
          async first<T>() {
            const result = await stmt.all<T>()
            read.push((result.meta as { rows_read?: number }).rows_read ?? NaN)
            return result.results[0] ?? null
          },
        }
      }
      return { ...db.prepare(sql), bind: bindWith }
    },
  }
}

interface Msg {
  id: number
  thread_id: number | null
  sender: number
  addressee: number | null
  created_at: number
}

/** The threads `rd` may read, latest activity first, worked out from every message in JS. */
function expected(all: Msg[], rd: Reader): number[] {
  const last = new Map<number, number>()
  for (const m of all) {
    const t = m.thread_id ?? m.id
    last.set(t, Math.max(last.get(t) ?? 0, m.created_at))
  }
  return all
    .filter((r) => r.thread_id === null)
    .filter(
      (r) => rd.admin || r.sender === rd.login || r.addressee === rd.login || r.addressee === null,
    )
    .sort((a, b) => (last.get(b.id) ?? 0) - (last.get(a.id) ?? 0) || b.id - a.id)
    .slice(0, MESSAGES_MAX)
    .map((r) => r.id)
}

describe('bug cr-8-sit8-performance-1: threadsFor at 3,000 threads', () => {
  let db: D1Database
  let admin: Reader
  let assistant: Reader
  let messages: Msg[]

  beforeAll(async () => {
    db = d1().db
    const adminId = await insertAccount(db, 'admin-v@example.com', undefined, { role: 'admin' })
    const staff: number[] = []
    for (const role of ['assistant', 'doctor', 'doctor', 'doctor'] as const) {
      staff.push(
        await insertAccount(db, `${role}${String(staff.length)}-v@example.com`, undefined, {
          role,
        }),
      )
    }
    const s = staff[0] ?? 0
    expect(staff).toEqual([s, s + 1, s + 2, s + 3])
    await db.batch([
      db
        .prepare(
          `${seq(3000)} INSERT INTO staff_message (id, sender, addressee, text, created_at)
         SELECT 100000 + i, ?1 + i % 4, CASE i % 3 WHEN 0 THEN NULL ELSE ?1 + (i + 1) % 4 END,
           'Sample message ' || i, ?2 - (3000 - i) * 10000 FROM q`,
        )
        .bind(s, NOW),
      db
        .prepare(
          `${seq(9000)} INSERT INTO staff_message (id, thread_id, sender, addressee, text, created_at)
         SELECT 110000 + i, r.id, CASE WHEN r.addressee IS NULL THEN ?1 + i % 4 ELSE r.sender END,
           r.addressee, 'Sample reply', r.created_at + 60 + i % 500
         FROM q JOIN staff_message r ON r.id = 100000 + i % 3000`,
        )
        .bind(s),
      db
        .prepare(
          `${seq(49)} INSERT INTO staff_message (id, thread_id, sender, addressee, text, created_at)
         SELECT 120000 + i, 102999, ?1 + i % 4, NULL, 'Sample long', ?2 - 1000 + i FROM q`,
        )
        .bind(s, NOW),
      db
        .prepare(
          `INSERT INTO message_read (message_id, login_id, read_at)
         SELECT m.id, l.id, ?1 FROM staff_message m, login l WHERE m.created_at < ?1 - 86400 * 3`,
        )
        .bind(NOW),
      // What migration 0012 writes for the messages already there (bug cr-8-sit10-performance-1).
      db.prepare(
        `INSERT OR IGNORE INTO staff_unread (login_id, message_id)
         SELECT l.id, m.id FROM staff_message m
         JOIN login l ON l.id = m.addressee OR (m.addressee IS NULL AND l.role <> 'patient')
         WHERE l.id <> m.sender AND NOT EXISTS (SELECT 1 FROM message_read r
           WHERE r.message_id = m.id AND r.login_id = l.id)`,
      ),
    ])
    admin = { login: adminId, admin: true }
    assistant = { login: s, admin: false }
    messages = await rows<Msg>(
      db,
      'SELECT id, thread_id, sender, addressee, created_at FROM staff_message',
    )
    expect(messages).toHaveLength(12_049)
  })

  for (const who of ['assistant', 'admin'] as const) {
    it(`${who}: the same 50 threads in the same order, reading a few thousand rows, not millions`, async () => {
      const rd = who === 'admin' ? admin : assistant
      const read: number[] = []
      const got = await threadsFor(counting(db, read), rd)
      expect(got.map((r) => r.id)).toEqual(expected(messages, rd))
      expect(got[0]?.id).toBe(102999)
      expect(got[0]?.unread).toBe(1)
      console.log(`threadsFor ${who}: rows_read ${String(read[0])} for ${String(got.length)} rows`)
      expect(read[0]).toBeLessThan(15_000)
    })
  }

  // Bug cr-8-sit10-performance-1: the header counts read about the rows they count, and the
  // staff count is the one the earlier rule gave.
  for (const who of ['assistant', 'admin'] as const) {
    it(`cr-8-sit10-performance-1 ${who}: chromeCounts reads rows in proportion to the badges`, async () => {
      const rd = who === 'admin' ? admin : assistant
      const old = await rows<{ n: number }>(
        db,
        `SELECT count(*) AS n FROM staff_message m WHERE m.withdrawn_at IS NULL
           AND m.sender <> ${String(rd.login)}
           AND (m.addressee = ${String(rd.login)} OR m.addressee IS NULL)
           AND NOT EXISTS (SELECT 1 FROM message_read r WHERE r.message_id = m.id
             AND r.login_id = ${String(rd.login)})`,
      )
      const read: number[] = []
      const counts = await chromeCounts(counting(db, read), rd.login, '2027-01-01', who)
      expect(counts.unread).toBe(old[0]?.n)
      expect(counts.unread).toBeGreaterThan(0)
      console.log(
        `chromeCounts ${who}: rows_read ${String(read[0])}, unread ${String(counts.unread)}`,
      )
      // Before: every message to the login or to all staff (about 8 000 here).
      expect(read[0]).toBeLessThan(4 * counts.unread + 100)
    })
  }
})
