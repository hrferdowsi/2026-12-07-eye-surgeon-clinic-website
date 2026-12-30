// cr-7-T2: the D1 data layer. Each guard of a write refuses on its own; the reads match the Node
// server's queries; multi-row writes are one batch.
import { FIXED_NOW, PHONES } from '@clinic/shared/fixtures'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { seconds } from '@clinic/backend/pure'
import {
  bookedOverlapping,
  bookingByReference,
  bookingByToken,
  bookingByViewKey,
  cancelBookingFrom,
  deleteExpired,
  insertBookingGuarded,
  insertClosure,
  insertRequestGuarded,
  oneTimePasswordStatements,
  readable,
  referenceUsed,
  requestByToken,
  requestsPage,
  sessionByHash,
  sessionInsertStatement,
  upcomingForPhone,
  webBookingsCreated,
  type WebGuards,
} from '../src/db/index.js'
import { isLimited, pruneAttempts, recordAttempt, takeCheckPlace } from '../src/limits.js'
import { localD1, type LocalD1 } from './helpers/d1.js'
import { bookingRow, COUNTS, requestRow } from './helpers/rows.js'

const NOW = seconds(FIXED_NOW)
const START = seconds('2026-12-14T12:45:00Z')
const DAY = { from: NOW - 3600, to: NOW + 86_400 }
const open: WebGuards = { now: NOW, perNumber: 2, ceiling: { ...DAY, max: 24 } }

let d1: LocalD1
const count = async (sql: string) => (await d1.db.prepare(sql).first<{ n: number }>())?.n ?? NaN

beforeAll(async () => {
  d1 = await localD1()
})
afterAll(async () => {
  await d1.dispose()
})
beforeEach(async () => {
  await d1.reset()
})

describe('cr-7-T2: the guarded booking insert', () => {
  it('writes a booking and returns its id; the reads find it by view key, reference and token', async () => {
    const row = bookingRow(START, { form_token: 't'.repeat(20), created_at: NOW })
    const r = await insertBookingGuarded(d1.db, row, open)
    if (r.kind !== 'inserted') throw new Error(r.kind)
    expect((await bookingByViewKey(d1.db, row.view_key))?.id).toBe(r.id)
    expect(await bookingByReference(d1.db, row.reference)).toMatchObject({
      reference: row.reference,
      status: 'booked',
      phone: row.phone,
    })
    expect(await bookingByToken(d1.db, 't'.repeat(20))).toEqual({
      id: r.id,
      view_key: row.view_key,
      starts_at: START,
    })
    expect(await referenceUsed(d1.db, row.reference)).toBe(true)
    expect(await bookedOverlapping(d1.db, START, START + 900)).toEqual([
      { starts_at: START, ends_at: START + 900 },
    ])
    expect(await upcomingForPhone(d1.db, row.phone, NOW)).toBe(1)
    expect(await webBookingsCreated(d1.db, DAY.from, DAY.to)).toBe(1)
  })

  it('refuses a time inside a closure', async () => {
    await insertClosure(d1.db, {
      starts_at: START - 600,
      ends_at: START + 300,
      note: '',
      created_by: null,
      created_at: NOW,
    })
    expect((await insertBookingGuarded(d1.db, bookingRow(START), open)).kind).toBe('refused')
    // A staff booking (no web guards) is refused by the closure too.
    expect((await insertBookingGuarded(d1.db, bookingRow(START), null)).kind).toBe('refused')
  })

  it('refuses a reference a request already holds (references are unique across both)', async () => {
    const request = requestRow(NOW)
    expect((await insertRequestGuarded(d1.db, request, { ...DAY, max: 40 })).kind).toBe('inserted')
    const r = await insertBookingGuarded(
      d1.db,
      bookingRow(START, { reference: request.reference }),
      open,
    )
    expect(r.kind).toBe('refused')
    const booking = bookingRow(START + 900)
    expect((await insertBookingGuarded(d1.db, booking, open)).kind).toBe('inserted')
    const back = await insertRequestGuarded(
      d1.db,
      requestRow(NOW, { reference: booking.reference }),
      { ...DAY, max: 40 },
    )
    expect(back.kind).toBe('refused')
  })

  it('R26 and R26a: the per-number limit and the daily ceiling refuse web bookings only', async () => {
    for (const k of [1, 2]) {
      const r = await insertBookingGuarded(
        d1.db,
        bookingRow(START + k * 900, { created_at: NOW }),
        open,
      )
      expect(r.kind).toBe('inserted')
    }
    expect((await insertBookingGuarded(d1.db, bookingRow(START + 2700), open)).kind).toBe('refused')
    // Staff bookings are not limited by either rule.
    expect(
      (await insertBookingGuarded(d1.db, bookingRow(START + 3600, { source: 'staff' }), null)).kind,
    ).toBe('inserted')
    const ceiling = { ...open, perNumber: 100, ceiling: { ...DAY, max: 2 } }
    const other = bookingRow(START + 4500, { phone: PHONES.mobile2, created_at: NOW })
    expect((await insertBookingGuarded(d1.db, other, ceiling)).kind).toBe('refused')
  })

  it('a repeated form token and a repeated reference are reported as their unique column', async () => {
    const a = bookingRow(START, { form_token: 'f'.repeat(20) })
    await insertBookingGuarded(d1.db, a, open)
    const sameToken = bookingRow(START + 900, { form_token: 'f'.repeat(20) })
    expect(await insertBookingGuarded(d1.db, sameToken, open)).toEqual({
      kind: 'unique',
      column: 'form_token',
    })
    const sameRef = bookingRow(START + 1800, { reference: a.reference })
    expect(await insertBookingGuarded(d1.db, sameRef, open)).toEqual({
      kind: 'unique',
      column: 'reference',
    })
  })

  it('R27: the patient cancel holds the 2-hour rule inside the update', async () => {
    const row = bookingRow(START)
    const r = await insertBookingGuarded(d1.db, row, open)
    if (r.kind !== 'inserted') throw new Error(r.kind)
    expect(await cancelBookingFrom(d1.db, r.id, NOW, START + 1)).toBe(false)
    expect(await cancelBookingFrom(d1.db, r.id, NOW, START)).toBe(true)
    expect(await cancelBookingFrom(d1.db, r.id, NOW, START)).toBe(false)
    expect((await bookingByReference(d1.db, row.reference))?.status).toBe('cancelled')
  })
})

describe('cr-7-T2: requests, attempts, sessions and the clean-up', () => {
  it('D12: the request insert holds the daily ceiling; the token finds the request', async () => {
    const first = requestRow(NOW, { form_token: 'r'.repeat(20) })
    expect((await insertRequestGuarded(d1.db, first, { ...DAY, max: 1 })).kind).toBe('inserted')
    expect((await insertRequestGuarded(d1.db, requestRow(NOW), { ...DAY, max: 1 })).kind).toBe(
      'refused',
    )
    expect((await requestByToken(d1.db, 'r'.repeat(20)))?.view_key).toBe(first.view_key)
    expect(
      await insertRequestGuarded(d1.db, requestRow(NOW, { form_token: 'r'.repeat(20) }), {
        ...DAY,
        max: 9,
      }),
    ).toEqual({ kind: 'unique', column: 'form_token' })
    expect((await requestsPage(d1.db, 1)).map((r) => r.reference)).toEqual([first.reference])
  })

  it('R27: a right pair gives its places back; a wrong one keeps them; at 5 the client is limited', async () => {
    const window = { max: 5, seconds: 900 }
    const right = await takeCheckPlace(d1.db, NOW, 'client', 'phone', window)
    await right?.release()
    expect(await count(COUNTS.attempt)).toBe(0)
    for (let i = 0; i < 5; i++) {
      expect(
        await takeCheckPlace(d1.db, NOW, 'client', `phone-${String(i)}`, window),
      ).not.toBeNull()
    }
    expect(await takeCheckPlace(d1.db, NOW, 'client', 'phone-x', window)).toBeNull()
    expect(await isLimited(d1.db, NOW, 'check', 'client', window)).toBe(true)
    // The window keeps the Node server's `at > since`: 15 minutes later the tries are outside it.
    expect(await isLimited(d1.db, NOW + 900, 'check', 'client', window)).toBe(false)
  })

  it('R51: a one-time password issued ends every session of the login, in one batch', async () => {
    await d1.db
      .prepare("INSERT INTO login (id, sign_in, password_hash, created_at) VALUES (1, 'a', 'x', 0)")
      .run()
    await sessionInsertStatement(d1.db, { hash: 'h1', login: 1, csrf: 'c', at: NOW }).run()
    await sessionInsertStatement(d1.db, { hash: 'h2', login: 1, csrf: 'c', at: NOW }).run()
    expect((await sessionByHash(d1.db, 'h1'))?.sign_in).toBe('a')
    await d1.db.batch(oneTimePasswordStatements(d1.db, 1, 'y', NOW + 7 * 86_400, NOW))
    expect(await count(COUNTS.session)).toBe(0)
    expect(
      await d1.db.prepare('SELECT must_change, otp_expires_at FROM login WHERE id = 1').first(),
    ).toEqual({ must_change: 1, otp_expires_at: NOW + 7 * 86_400 })
  })

  it('R37: the clean-up deletes in one batch and returns only counts', async () => {
    await insertBookingGuarded(d1.db, bookingRow(NOW - 10 * 86_400), null)
    await insertBookingGuarded(d1.db, bookingRow(START), null)
    await recordAttempt(d1.db, NOW - 86_401, 'booking', 'old')
    await recordAttempt(d1.db, NOW - 3600, 'booking', 'recent')
    const counts = await deleteExpired(d1.db, {
      booking: NOW - 86_400,
      request: NOW - 86_400,
      attempt: NOW - 86_400,
      staffIdle: NOW - 2 * 3600,
      patientIdle: NOW - 1800,
      started: NOW - 12 * 3600,
      now: NOW,
    })
    expect(counts).toEqual({ bookings: 1, requests: 0, attempts: 1, sessions: 0 })
    expect(await pruneAttempts(d1.db, NOW)).toBe(0)
    expect(await count(COUNTS.allBookings)).toBe(1)
  })

  it('/healthz reads the database', async () => {
    expect(await readable(d1.db)).toBe(true)
  })
})
