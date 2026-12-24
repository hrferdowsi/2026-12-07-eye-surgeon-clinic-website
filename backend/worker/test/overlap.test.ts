// Bug cr-8-sit5-performance-1 (architecture section 8, "a few indexed D1 queries"): the free-time
// check reads only the bookings near the asked time, not the doctor's whole history, and still
// finds a visit of the longest slot (120 minutes) that overlaps. Test data only.
import { describe, expect, it } from 'vitest'
import type { D1Database } from '../src/bindings.js'
import { bookedOverlapping, MAX_VISIT_SECONDS } from '../src/db/index.js'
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
  } as unknown as D1Database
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
