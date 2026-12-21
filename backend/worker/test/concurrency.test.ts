// cr-7-T2: each rule that limits a write is checked inside the write (plan section 1,
// "Transactions"; standards 13f), so concurrent requests cannot pass it together on D1, which
// has no interactive transaction. Every case sends its writes at once with Promise.all.
import { FIXED_NOW, PHONES } from '@clinic/shared/fixtures'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { seconds } from '@clinic/backend/pure'
import type { D1Database } from '../src/bindings.js'
import { insertBookingGuarded, insertRequestGuarded, type WebGuards } from '../src/db/index.js'
import { takeAttempt, takeCheckPlace } from '../src/limits.js'
import { localD1, type LocalD1 } from './helpers/d1.js'
import { bookingRow, COUNTS, requestRow } from './helpers/rows.js'

const NOW = seconds(FIXED_NOW)
const START = seconds('2026-12-14T12:45:00Z')
const DAY = { from: NOW - 3600, to: NOW + 86_400 }
const open: WebGuards = { now: NOW, perNumber: 1000, ceiling: { ...DAY, max: 1000 } }

let d1: LocalD1
const count = async (db: D1Database, sql: string) =>
  (await db.prepare(sql).first<{ n: number }>())?.n ?? NaN

beforeAll(async () => {
  d1 = await localD1()
})
afterAll(async () => {
  await d1.dispose()
})
beforeEach(async () => {
  await d1.reset()
})

const phone = (i: number) => `+98912000${String(1000 + i)}`

describe('cr-7-T2: concurrent writes on local D1', () => {
  it('criterion 6: 20 concurrent bookings for one time give exactly 1 booked', async () => {
    const results = await Promise.all(
      Array.from({ length: 20 }, (_, i) =>
        insertBookingGuarded(d1.db, bookingRow(START, { phone: phone(i), created_at: NOW }), open),
      ),
    )
    expect(results.filter((r) => r.kind === 'inserted')).toHaveLength(1)
    expect(results.every((r) => r.kind !== 'unique' || r.column === 'starts_at')).toBe(true)
    expect(await count(d1.db, COUNTS.booking)).toBe(1)
  })

  it('criterion 6: 20 concurrent bookings at overlapping but different starts give exactly 1', async () => {
    // Starts five minutes apart with 15-minute times: the unique index alone would allow three.
    const results = await Promise.all(
      Array.from({ length: 20 }, (_, i) =>
        insertBookingGuarded(
          d1.db,
          bookingRow(START + (i % 3) * 300, { phone: phone(i), created_at: NOW }),
          open,
        ),
      ),
    )
    expect(results.filter((r) => r.kind === 'inserted')).toHaveLength(1)
    expect(await count(d1.db, COUNTS.booking)).toBe(1)
  })

  it('R26: 10 concurrent bookings of one number at different times, at most 2 upcoming, give 2', async () => {
    const guards = { ...open, perNumber: 2 }
    const results = await Promise.all(
      Array.from({ length: 10 }, (_, i) =>
        insertBookingGuarded(
          d1.db,
          bookingRow(START + i * 900, { phone: PHONES.mobile, created_at: NOW }),
          guards,
        ),
      ),
    )
    expect(results.filter((r) => r.kind === 'inserted')).toHaveLength(2)
  })

  it('R26a: 10 concurrent web bookings at different times, ceiling 4, give 4', async () => {
    const guards = { ...open, ceiling: { ...DAY, max: 4 } }
    const results = await Promise.all(
      Array.from({ length: 10 }, (_, i) =>
        insertBookingGuarded(
          d1.db,
          bookingRow(START + i * 900, { phone: phone(i), created_at: NOW }),
          guards,
        ),
      ),
    )
    expect(results.filter((r) => r.kind === 'inserted')).toHaveLength(4)
  })

  it('D12: 10 concurrent requests, ceiling 3, give 3', async () => {
    const results = await Promise.all(
      Array.from({ length: 10 }, () =>
        insertRequestGuarded(d1.db, requestRow(NOW), { ...DAY, max: 3 }),
      ),
    )
    expect(results.filter((r) => r.kind === 'inserted')).toHaveLength(3)
    expect(await count(d1.db, COUNTS.request)).toBe(3)
  })

  it('rule 14: 10 concurrent takeAttempt at max 5 give exactly 5', async () => {
    const window = { max: 5, seconds: 3600 }
    const taken = await Promise.all(
      Array.from({ length: 10 }, () => takeAttempt(d1.db, NOW, 'booking', 'subject-a', window)),
    )
    expect(taken.filter(Boolean)).toHaveLength(5)
    expect(await count(d1.db, COUNTS.attempt)).toBe(5)
  })

  it('R27: 10 concurrent check tries for one number from 10 clients, at max 5, take 5 places', async () => {
    const window = { max: 5, seconds: 900 }
    const places = await Promise.all(
      Array.from({ length: 10 }, (_, i) =>
        takeCheckPlace(d1.db, NOW, `client-${String(i)}`, 'phone-a', window),
      ),
    )
    expect(places.filter((p) => p !== null)).toHaveLength(5)
    // Two rows per place: the client's and the number's, never one without the other.
    expect(await count(d1.db, COUNTS.attempt)).toBe(10)
  })
})
