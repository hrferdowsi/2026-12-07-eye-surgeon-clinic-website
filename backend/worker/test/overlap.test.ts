// Bug cr-8-sit5-performance-1 (architecture section 8, "a few indexed D1 queries"): the free-time
// check reads only the bookings near the asked time, not the doctor's whole history, and still
// finds a visit of the longest slot (120 minutes) that overlaps. Test data only.
import { describe, expect, it } from 'vitest'
import type { D1Database } from '../src/bindings.js'
import { bookedOverlapping, bookingInsert, MAX_VISIT_SECONDS } from '../src/db/index.js'
import { bookingRow } from './helpers/rows.js'
import { insertBooking } from './helpers/staff.js'
import { testWorker, useLocalD1 } from './helpers/worker.js'

const d1 = useLocalD1()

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
        }
      }
      return { ...db.prepare(sql), bind: bindWith }
    },
  }
}

describe('bug cr-8-sit5-performance-1: bookedOverlapping reads the window only', () => {
  it('40 past visits are not read to check one time; a 120-minute visit that overlaps is still found', async () => {
    const t = await testWorker(d1())
    const at = 1_800_000_000
    for (let i = 1; i <= 40; i += 1) {
      await insertBooking(t.db, bookingRow(at - i * 86_400, { reference: String(40_000_000 + i) }))
    }
    const long = await insertBooking(t.db, {
      ...bookingRow(at - MAX_VISIT_SECONDS + 60, { reference: '40000099' }),
      ends_at: at + 60,
    })
    expect(long).toBeGreaterThan(0)
    const read: number[] = []
    const found = await bookedOverlapping(counting(t.db, read), at, at + 900)
    expect(found).toEqual([{ starts_at: at - MAX_VISIT_SECONDS + 60, ends_at: at + 60 }])
    expect(read[0]).toBeLessThan(5)
  })
})

describe('bug cr-8-sit8-performance-2: bookingInsert reads the window only', () => {
  it('200 past visits of the doctor are not read to insert one; an overlapping 120-minute visit still refuses it', async () => {
    const t = await testWorker(d1())
    const at = 1_900_000_000
    await t.db
      .prepare(
        `WITH RECURSIVE q(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM q WHERE i < 200)
         INSERT INTO booking (reference, view_key, starts_at, ends_at, name, phone, is_child,
           reason, lang, source, created_at, doctor_id)
         SELECT CAST(41000000 + i AS TEXT), 'k' || i, ?1 - i * 86400, ?1 - i * 86400 + 900,
           'Sample', '+989120000011', 0, 'strabismus', 'fa', 'staff', ?1 - 400 * 86400, 1 FROM q`,
      )
      .bind(at)
      .run()
    const fresh = bookingInsert(t.db, bookingRow(at, { reference: '41999998' }), null)
    const done = await fresh.run()
    expect(done.meta.changes).toBe(1)
    expect((done.meta as { rows_read?: number }).rows_read ?? NaN).toBeLessThan(50)

    await insertBooking(t.db, {
      ...bookingRow(at + 86_400 - MAX_VISIT_SECONDS + 60, { reference: '41999997' }),
      ends_at: at + 86_400 + 60,
    })
    const refused = await bookingInsert(
      t.db,
      bookingRow(at + 86_400, { reference: '41999996' }),
      null,
    ).run()
    expect(refused.meta.changes).toBe(0)
  })
})
