// Bugs cr-8-sit9-performance-1 and -2 (architecture section 8, "a few indexed D1 queries"), at the
// performance tester's volumes (test/work/cr-8-sit9-performance/seed9.mjs, seed8.mjs): the
// follow-ups list reads close to the 50 rows it shows (migration 0011), and the portal home's
// waiting-questions count reads the record's messages about once, not once per question. Each
// test prints D1's meta.rows_read before and after the change. Test data only.
import { beforeAll, describe, expect, it } from 'vitest'
import type { D1Database } from '../src/bindings.js'
import { homeExtras } from '../src/db/portal.js'
import { followUpsDue } from '../src/diary/pathway.js'
import { insertAccount } from './helpers/staff.js'
import { useLocalD1 } from './helpers/worker.js'

const d1 = useLocalD1()
const seq = (n: number) =>
  `WITH RECURSIVE q(i) AS (SELECT 0 UNION ALL SELECT i + 1 FROM q WHERE i < ${String(n - 1)})`

/** `db`, recording the rows each read statement read (D1 meta.rows_read). */
function counting(db: D1Database, read: number[]): D1Database {
  return {
    ...db,
    batch: db.batch.bind(db),
    prepare(sql: string) {
      const bindWith = (...values: (string | number | null)[]) => {
        const stmt = db.prepare(sql).bind(...values)
        const all = async <T>() => {
          const result = await stmt.all<T>()
          read.push((result.meta as { rows_read?: number }).rows_read ?? NaN)
          return result
        }
        return {
          ...stmt,
          all,
          async first<T>() {
            return (await all<T>()).results[0] ?? null
          },
        }
      }
      return { ...db.prepare(sql), bind: bindWith }
    },
  }
}

const plan = async (db: D1Database, sql: string): Promise<string> =>
  (await db.prepare(`EXPLAIN QUERY PLAN ${sql}`).all<{ detail: string }>()).results
    .map((r) => r.detail)
    .join('\n')

describe('bug cr-8-sit9-performance-1: the follow-ups list at 8,000 follow-ups (migration 0011)', () => {
  let db: D1Database
  const today = '2026-12-12'
  const until = '2026-12-26'

  beforeAll(async () => {
    db = d1().db
    const doctor = await insertAccount(db, 'doctor-s9@example.com', undefined, { role: 'doctor' })
    await db.batch([
      db
        .prepare(
          `${seq(2000)} INSERT INTO patient (id, first_name, last_name, name_key, created_at)
           SELECT 50000 + i, 'Sample', 'Volume' || i, 'samplevolume' || i, 0 FROM q`,
        )
        .bind(),
      // 8,000 follow-ups over 400 days around today; about half cleared.
      db
        .prepare(
          `${seq(8000)} INSERT INTO follow_up (patient_id, kind, due_on, created_at, created_by,
             cleared_at)
           SELECT 50000 + i % 2000, 'post_op', date('2026-06-01', '+' || (i % 400) || ' days'), 0,
             ?1, CASE WHEN i % 100 < 49 THEN 1 ELSE NULL END FROM q`,
        )
        .bind(doctor),
    ])
    const open = await db
      .prepare('SELECT count(*) AS n FROM follow_up WHERE cleared_at IS NULL')
      .first<{ n: number }>()
    expect(open?.n).toBe(4080)
  })

  it('the plan uses follow_up_open_due and reads about the rows shown; the same 50 rows as without it', async () => {
    const sqlOf = await plan(
      db,
      `SELECT f.id FROM follow_up f JOIN patient p ON p.id = f.patient_id
       WHERE f.cleared_at IS NULL AND f.due_on <= '${until}'
         AND (+f.booking_id IS NULL OR f.due_on >= '${today}')
         AND p.archived_at IS NULL AND p.merged_into IS NULL AND p.deleted_at IS NULL
       ORDER BY f.due_on, f.id LIMIT 50`,
    )
    expect(sqlOf).toContain('follow_up_open_due')
    expect(sqlOf).not.toContain('TEMP B-TREE')

    const after: number[] = []
    const got = await followUpsDue(counting(db, after), today, until)
    // Before: the query as it was, without the index.
    await db.prepare('DROP INDEX follow_up_open_due').run()
    const before: number[] = []
    const oldSql = `SELECT f.id FROM follow_up f JOIN patient p ON p.id = f.patient_id
       WHERE f.cleared_at IS NULL AND f.due_on <= ?2
         AND (f.booking_id IS NULL OR f.due_on >= ?1)
         AND p.archived_at IS NULL AND p.merged_into IS NULL AND p.deleted_at IS NULL
       ORDER BY f.due_on, f.id LIMIT 50`
    const old = await counting(db, before).prepare(oldSql).bind(today, until).all<{ id: number }>()
    await db
      .prepare('CREATE INDEX follow_up_open_due ON follow_up (due_on, id) WHERE cleared_at IS NULL')
      .run()
    expect(got).toHaveLength(50)
    expect(got.map((f) => f.id)).toEqual(old.results.map((f) => f.id))
    console.log(
      `followUpsDue: rows_read ${String(before[0])} before, ${String(after[0])} after, for ${String(got.length)} rows`,
    )
    expect(after[0]).toBeLessThan(200)
    expect(before[0]).toBeGreaterThan(after[0] ?? 0)
  })
})

describe('bug cr-8-sit9-performance-2: the portal home at 300 messages on one record', () => {
  let db: D1Database
  const record = 60001

  /** homeExtras' questions count as it was before the fix. */
  const OLD = `SELECT (SELECT count(*) FROM patient_message q WHERE q.patient_id = p.id
      AND q.is_question = 1 AND q.withdrawn_at IS NULL
      AND NOT EXISTS (SELECT 1 FROM patient_message r JOIN login l ON l.id = r.author
        WHERE r.patient_id = p.id AND l.role = 'patient' AND r.id > q.id)) AS questions
    FROM patient p WHERE p.id = ?1`

  beforeAll(async () => {
    db = d1().db
    const doctor = await insertAccount(db, 'doctor-s9b@example.com', undefined, { role: 'doctor' })
    const patient = await insertAccount(db, '3990001', undefined, { role: 'patient' })
    await db.batch([
      db
        .prepare(
          `INSERT INTO patient (id, first_name, last_name, name_key, created_at)
           VALUES (?1, 'Sample', 'Talk', 'sampletalk', 0)`,
        )
        .bind(record),
      // 300 messages: a staff question, then the patient's reply, 150 times; then 3 questions.
      db
        .prepare(
          `${seq(300)} INSERT INTO patient_message (id, patient_id, author, is_question, text,
             created_at)
           SELECT 70000 + i, ?1, CASE i % 2 WHEN 0 THEN ?2 ELSE ?3 END,
             CASE i % 2 WHEN 0 THEN 1 ELSE 0 END, 'Sample line', 1000 + i FROM q`,
        )
        .bind(record, doctor, patient),
      db
        .prepare(
          `${seq(3)} INSERT INTO patient_message (id, patient_id, author, is_question, text,
             created_at)
           SELECT 70500 + i, ?1, ?2, 1, 'Sample question', 2000 + i FROM q`,
        )
        .bind(record, doctor),
    ])
  })

  it('the same count of waiting questions, reading the record’s messages about once', async () => {
    const before: number[] = []
    const old = await counting(db, before).prepare(OLD).bind(record).first<{ questions: number }>()
    const after: number[] = []
    const now = await homeExtras(counting(db, after), record, 0, '2026-12-12')
    expect(old?.questions).toBe(3)
    expect(now?.questions).toBe(3)
    console.log(
      `homeExtras questions: rows_read ${String(before[0])} before (count only), ${String(after[0])} after (whole homeExtras)`,
    )
    expect(after[0]).toBeLessThan(2_000)
    expect(before[0]).toBeGreaterThan(after[0] ?? 0)
  })
})
