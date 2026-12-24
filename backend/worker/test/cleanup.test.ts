// Ported from backend/test/cleanup.test.ts (cr-7-T4): the R37 clean-up, run by the Worker's
// scheduled handler (the Cron Trigger) on local D1 in one batch, logging only counts.
import { readFileSync } from 'node:fs'
import { seconds } from '@clinic/backend/pure'
import { BODIES, FIXED_NOW, testConfig } from '@clinic/shared/fixtures'
import { describe, expect, it } from 'vitest'
import { monthsBefore as nodeMonthsBefore } from '../../src/jobs/cleanup.js'
import { createWorker } from '../src/app.js'
import { monthsBefore } from '../src/cleanup.js'
import { count, post, row, rows, run } from './helpers/forms.js'
import { bookingRow } from './helpers/rows.js'
import { addRequest, insertAccount, insertBooking } from './helpers/staff.js'
import { fixtureManifest, stubRenderer, testWorker, useLocalD1 } from './helpers/worker.js'

const d1 = useLocalD1()
const testApp = () => testWorker(d1())

const NOW = seconds(FIXED_NOW)
const DAY = 86_400
// 6 months (config/site.yaml retention_months) before FIXED_NOW, 2026-12-12T08:30Z.
const CUTOFF = seconds('2026-06-12T08:30:00Z')

/** The one log line the clean-up writes, parsed. */
function cleanupLine(logs: string[]): Record<string, unknown> {
  const lines = logs.filter((l) => l.includes('"msg":"cleanup"'))
  expect(lines).toHaveLength(1)
  return JSON.parse(lines[0] ?? '{}') as Record<string, unknown>
}

describe('cleanup (R37)', () => {
  it('counts calendar months back, keeping the day or taking the last of a shorter month, as the Node server does', () => {
    expect(monthsBefore(NOW, 6)).toBe(CUTOFF)
    expect(monthsBefore(seconds('2026-08-31T00:00:00Z'), 6)).toBe(seconds('2026-02-28T00:00:00Z'))
    expect(monthsBefore(seconds('2027-01-15T00:00:00Z'), 1)).toBe(seconds('2026-12-15T00:00:00Z'))
    for (let day = 0; day < 800; day += 7) {
      for (const months of [1, 6, 12, 18]) {
        const at = seconds('2025-01-31T20:30:00Z') + day * DAY
        expect(monthsBefore(at, months), `${String(at)} ${String(months)}`).toBe(
          nodeMonthsBefore(at, months),
        )
      }
    }
  })

  it('R37: a booking one day past the period is gone and one a day inside it stays; a deleted booking no longer answers on /check/', async () => {
    const t = await testApp()
    await insertBooking(t.db, bookingRow(CUTOFF - DAY - 900, { reference: '31000001' }))
    await insertBooking(t.db, bookingRow(CUTOFF + DAY - 900, { reference: '31000002' }))
    const check = (ref: string) => post(t.app, '/check/', { ...BODIES.check, ref })
    expect((await check('31000001')).statusCode).toBe(200)

    await t.scheduled()
    expect(cleanupLine(t.logs)).toMatchObject({ bookings: 1 })
    expect(await rows(t.db, 'SELECT reference FROM booking')).toEqual([{ reference: '31000002' }])
    expect((await check('31000001')).statusCode).toBe(404)
    expect((await check('31000002')).statusCode).toBe(200)
  })

  it('R37: requests go 6 months after closing, or after arrival when never closed; attempts and idle sessions go too; the log holds the counts only', async () => {
    const t = await testApp()
    const closedOld = await addRequest(t.db, { created_at: CUTOFF - 90 * DAY })
    const closedRecent = await addRequest(t.db, { created_at: CUTOFF - 90 * DAY })
    await addRequest(t.db, { created_at: CUTOFF - DAY })
    const calledOld = await addRequest(t.db, { created_at: CUTOFF - DAY })
    const newRecent = await addRequest(t.db, { created_at: CUTOFF + DAY })
    const close = (at: number, id: number) =>
      run(
        t.db,
        `UPDATE request SET status = 'closed', closed_at = ${String(at)} WHERE id = ${String(id)}`,
      )
    await close(CUTOFF - DAY, closedOld)
    await close(CUTOFF + DAY, closedRecent)
    await run(t.db, `UPDATE request SET status = 'called' WHERE id = ${String(calledOld)}`)
    await run(
      t.db,
      `INSERT INTO attempt (kind, subject, at) VALUES ('check', 'old', ${String(NOW - 2 * DAY)}),
         ('check', 'recent', ${String(NOW - 60)})`,
    )
    const account = await insertAccount(t.db, 'a', 'x')
    await run(
      t.db,
      `INSERT INTO session (token_hash, account_id, csrf, created_at, last_seen_at) VALUES
         ('h1', ${String(account)}, 'c', ${String(NOW - 10 * 3600)}, ${String(NOW - 9 * 3600)}),
         ('h2', ${String(account)}, 'c', ${String(NOW - 3600)}, ${String(NOW - 3600)})`,
    )

    await t.scheduled()
    const line = cleanupLine(t.logs)
    expect(line).toMatchObject({ requests: 3, bookings: 0, attempts: 1, sessions: 1 })
    // Counts only: the line's own fields and nothing from a row.
    expect(Object.keys(line).sort()).toEqual(
      ['attempts', 'bookings', 'level', 'msg', 'reqId', 'requests', 'sessions'].sort(),
    )
    expect(await rows(t.db, 'SELECT id FROM request ORDER BY id')).toEqual([
      { id: closedRecent },
      { id: newRecent },
    ])
    expect(await rows(t.db, 'SELECT subject FROM attempt')).toEqual([{ subject: 'recent' }])
    expect(await rows(t.db, 'SELECT token_hash FROM session')).toEqual([{ token_hash: 'h2' }])
  })

  it('R37 (bug cr-8-sit6-regression-4): an old booking with a fee mark is deleted, and the rest of the clean-up still runs', async () => {
    const t = await testApp()
    const old = await insertBooking(t.db, bookingRow(CUTOFF - DAY - 900, { reference: '31000011' }))
    await insertBooking(t.db, bookingRow(CUTOFF + DAY - 900, { reference: '31000012' }))
    const account = await insertAccount(t.db, 'a', 'x')
    await run(
      t.db,
      `INSERT INTO fee_adjustment (booking_id, kind, reason, author, created_at)
       VALUES (${String(old)}, 'free', 'x', ${String(account)}, ${String(NOW)})`,
    )
    await run(
      t.db,
      `INSERT INTO attempt (kind, subject, at) VALUES ('check', 'old', ${String(NOW - 2 * DAY)})`,
    )
    await t.scheduled()
    expect(cleanupLine(t.logs)).toMatchObject({ bookings: 1, attempts: 1 })
    expect(await rows(t.db, 'SELECT reference FROM booking')).toEqual([{ reference: '31000012' }])
    expect(await count(t.db, 'fee_adjustment')).toBe(0)
    expect(await count(t.db, 'attempt')).toBe(0)
  })

  it('R37: a request made into a booking loses only its link when the booking goes', async () => {
    const t = await testApp()
    const booking = await insertBooking(t.db, bookingRow(CUTOFF - DAY - 900))
    const id = await addRequest(t.db, { created_at: CUTOFF - DAY - 900 })
    await run(
      t.db,
      `UPDATE request SET status = 'closed', closed_at = ${String(CUTOFF + DAY)},
         booking_id = ${String(booking)} WHERE id = ${String(id)}`,
    )
    await t.scheduled()
    expect(await count(t.db, 'booking')).toBe(0)
    expect(await row(t.db, 'SELECT booking_id FROM request')).toEqual({ booking_id: null })
  })

  it('R37: an idle session goes with its notice; a live one keeps it', async () => {
    const t = await testApp()
    const account = await insertAccount(t.db, 'a', 'x')
    await run(
      t.db,
      `INSERT INTO session (id, token_hash, account_id, csrf, created_at, last_seen_at) VALUES
         (1, 'h1', ${String(account)}, 'c', ${String(NOW - 10 * 3600)}, ${String(NOW - 9 * 3600)}),
         (2, 'h2', ${String(account)}, 'c', ${String(NOW - 3600)}, ${String(NOW - 3600)})`,
    )
    await run(
      t.db,
      "INSERT INTO staff_notice (session_id, notice) VALUES (1, 'deleted'), (2, 'corrected')",
    )
    await t.scheduled()
    expect(await rows(t.db, 'SELECT session_id, notice FROM staff_notice')).toEqual([
      { session_id: 2, notice: 'corrected' },
    ])
  })

  it('R55 (cr-8): the clean-up ends sessions past their role idle limit or 12 hours old', async () => {
    const t = await testApp()
    const staff = await insertAccount(t.db, 'a', 'x')
    const patient = await insertAccount(t.db, '1234567', 'x', { role: 'patient' })
    const at = (s: number) => String(NOW - s)
    await run(
      t.db,
      `INSERT INTO session (token_hash, account_id, csrf, created_at, last_seen_at) VALUES
         ('staff-119m', ${String(staff)}, 'c', ${at(3 * 3600)}, ${at(119 * 60)}),
         ('staff-120m', ${String(staff)}, 'c', ${at(3 * 3600)}, ${at(120 * 60)}),
         ('staff-12h', ${String(staff)}, 'c', ${at(12 * 3600)}, ${at(60)}),
         ('patient-29m', ${String(patient)}, 'c', ${at(3600)}, ${at(29 * 60)}),
         ('patient-30m', ${String(patient)}, 'c', ${at(3600)}, ${at(30 * 60)})`,
    )
    await t.scheduled()
    expect(await rows(t.db, 'SELECT token_hash FROM session ORDER BY token_hash')).toEqual([
      { token_hash: 'patient-29m' },
      { token_hash: 'staff-119m' },
    ])
  })

  it('R37: in production FAKE_NOW is refused: the run fails, is logged, and deletes nothing', async () => {
    const t = await testWorker(d1(), { production: true, env: { FAKE_NOW: FIXED_NOW } })
    await insertBooking(t.db, bookingRow(CUTOFF - DAY - 900))
    // The test Worker has its own clock; the real entry (index.ts) has none and reads FAKE_NOW.
    const logs: string[] = []
    const real = createWorker({
      renderer: stubRenderer([]),
      config: testConfig('sample'),
      manifest: fixtureManifest(),
      sink: (line) => logs.push(line),
    })
    await expect(real.scheduled({}, t.env)).rejects.toThrow('FAKE_NOW: refused in production')
    expect(logs.filter((l) => l.includes('"msg":"cleanup failed"'))).toHaveLength(1)
    expect(await count(t.db, 'booking')).toBe(1)
  })

  it('the Cron Trigger is the one in wrangler.toml: 20:30 UTC, 00:00 in Tehran (plan section 1)', () => {
    const toml = readFileSync(new URL('../../../wrangler.toml', import.meta.url), 'utf8')
    expect(toml).toMatch(/\[triggers\]\s*\ncrons = \["30 20 \* \* \*"\]/)
  })

  it('R37 (cr-8-T12, R64): the clean-up deletes an old unlinked booking and keeps an old linked one (a visit)', async () => {
    const t = await testApp()
    const old = CUTOFF - DAY - 900
    await insertBooking(t.db, bookingRow(old, { reference: '32000001' }))
    const linked = await insertBooking(t.db, bookingRow(old + 1800, { reference: '32000002' }))
    const patient = await t.db
      .prepare(
        "INSERT INTO patient (first_name, last_name, name_key, created_at) VALUES ('Sample', 'Visit', 'samplevisit', ?1) RETURNING id",
      )
      .bind(NOW)
      .first<{ id: number }>()
    await t.db
      .prepare('UPDATE booking SET patient_id = ?1 WHERE id = ?2')
      .bind(patient?.id ?? 0, linked)
      .run()
    await t.scheduled()
    expect(cleanupLine(t.logs)).toMatchObject({ bookings: 1 })
    expect(await rows(t.db, 'SELECT reference FROM booking')).toEqual([{ reference: '32000002' }])
  })
})
