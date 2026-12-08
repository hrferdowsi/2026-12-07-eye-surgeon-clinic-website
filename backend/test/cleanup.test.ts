// B12: the clean-up (R37) and its daily timer.
import { BODIES, FIXED_NOW, testConfig } from '@clinic/shared/fixtures'
import { describe, expect, it } from 'vitest'
import { fixedClock } from '../src/clock.js'
import { insertAttempt, insertBooking, openDatabase, closeDatabase } from '../src/db/index.js'
import { seconds } from '../src/diary/index.js'
import { cleanup, monthsBefore } from '../src/jobs/index.js'
import { testApp } from './helpers/app.js'
import { child, runCommand } from './helpers/children.js'
import { count, post } from './helpers/forms.js'
import { FIXTURE_OUT } from './helpers/fixture-out.js'
import { bookingRow } from './helpers/rows.js'
import { addRequest } from './helpers/staff-data.js'
import { tempDbPath } from './helpers/tmp.js'

const NOW = seconds(FIXED_NOW)
const DAY = 86_400
// 6 months (config/site.yaml retention_months) before FIXED_NOW, 2026-12-12T08:30Z.
const CUTOFF = seconds('2026-06-12T08:30:00Z')

describe('cleanup (R37)', () => {
  it('counts calendar months back, keeping the day or taking the last of a shorter month', () => {
    expect(monthsBefore(NOW, 6)).toBe(CUTOFF)
    expect(monthsBefore(seconds('2026-08-31T00:00:00Z'), 6)).toBe(seconds('2026-02-28T00:00:00Z'))
    expect(monthsBefore(seconds('2027-01-15T00:00:00Z'), 1)).toBe(seconds('2026-12-15T00:00:00Z'))
  })

  it('R37: a booking one day past the period is gone and one a day inside it stays; a deleted booking no longer answers on /check/', async () => {
    const t = await testApp()
    const old = bookingRow(CUTOFF - DAY - 900, { reference: '31000001' })
    const kept = bookingRow(CUTOFF + DAY - 900, { reference: '31000002' })
    insertBooking(t.db, old)
    insertBooking(t.db, kept)
    const check = (ref: string) => post(t.app, '/check/', { ...BODIES.check, ref })
    expect((await check('31000001')).statusCode).toBe(200)

    const n = cleanup(t.db, testConfig(), fixedClock(Date.parse(FIXED_NOW)))
    expect(n.bookings).toBe(1)
    expect(t.db.prepare('SELECT reference FROM booking').all()).toEqual([{ reference: '31000002' }])
    expect((await check('31000001')).statusCode).toBe(404)
    expect((await check('31000002')).statusCode).toBe(200)
  })

  it('R37: requests go 6 months after closing, or after arrival when never closed; attempts and idle sessions go too', () => {
    const db = openDatabase(tempDbPath())
    const closedOld = addRequest(db, { created_at: CUTOFF - 90 * DAY })
    const closedRecent = addRequest(db, { created_at: CUTOFF - 90 * DAY })
    addRequest(db, { created_at: CUTOFF - DAY })
    const calledOld = addRequest(db, { created_at: CUTOFF - DAY })
    const newRecent = addRequest(db, { created_at: CUTOFF + DAY })
    const close = db.prepare("UPDATE request SET status = 'closed', closed_at = ? WHERE id = ?")
    close.run(CUTOFF - DAY, closedOld)
    close.run(CUTOFF + DAY, closedRecent)
    db.prepare("UPDATE request SET status = 'called' WHERE id = ?").run(calledOld)
    insertAttempt(db, 'check', 'old', NOW - 2 * DAY)
    insertAttempt(db, 'check', 'recent', NOW - 60)
    const account = db
      .prepare(
        "INSERT INTO staff_account (username, password_hash, created_at) VALUES ('a', 'x', 0)",
      )
      .run().lastInsertRowid
    const session = db.prepare(
      'INSERT INTO session (token_hash, account_id, csrf, created_at, last_seen_at) VALUES (?, ?, ?, ?, ?)',
    )
    session.run('h1', account, 'c', 0, NOW - 9 * 3600)
    session.run('h2', account, 'c', 0, NOW - 3600)

    expect(cleanup(db, testConfig(), fixedClock(Date.parse(FIXED_NOW)))).toEqual({
      requests: 3,
      bookings: 0,
      attempts: 1,
      sessions: 1,
    })
    expect(db.prepare('SELECT id FROM request ORDER BY id').all()).toEqual([
      { id: closedRecent },
      { id: newRecent },
    ])
    expect(db.prepare('SELECT subject FROM attempt').all()).toEqual([{ subject: 'recent' }])
    expect(db.prepare('SELECT token_hash FROM session').all()).toEqual([{ token_hash: 'h2' }])
    closeDatabase(db)
  })

  it('R37: a request made into a booking loses only its link when the booking goes', () => {
    const db = openDatabase(tempDbPath())
    const booking = insertBooking(db, bookingRow(CUTOFF - DAY - 900))
    const id = addRequest(db, { created_at: CUTOFF - DAY - 900 })
    db.prepare(
      "UPDATE request SET status = 'closed', closed_at = ?, booking_id = ? WHERE id = ?",
    ).run(CUTOFF + DAY, booking, id)
    cleanup(db, testConfig(), fixedClock(Date.parse(FIXED_NOW)))
    expect(count(db, 'booking')).toBe(0)
    expect(db.prepare('SELECT booking_id FROM request').get()).toEqual({ booking_id: null })
    closeDatabase(db)
  })

  it('R37: the command runs the same clean-up and prints counts only', async () => {
    const path = tempDbPath()
    const db = openDatabase(path)
    insertBooking(db, bookingRow(CUTOFF - DAY - 900))
    closeDatabase(db)
    const env = { NODE_ENV: 'test', OUT_DIR: FIXTURE_OUT, DATABASE_PATH: path, FAKE_NOW: FIXED_NOW }
    const ran = await runCommand('../../dist/commands/cleanup.js', [], env)
    expect(ran.code, ran.err).toBe(0)
    expect(ran.out).toBe('cleanup: deleted 1 bookings, 0 requests, 0 attempts, 0 sessions\n')
    const refused = await runCommand('../../dist/commands/cleanup.js', [], {
      ...env,
      NODE_ENV: 'production',
    })
    expect(refused.code).toBe(1)
    expect(refused.err).toBe('cleanup: FAKE_NOW: refused in production\n')
  })

  it('standards 11.3: the daily timer does not keep the process alive (process test)', async () => {
    const started = performance.now()
    const proc = child('daily.mjs', [])
    expect(await proc.line()).toBe('scheduled')
    expect(await proc.exit).toBe(0)
    expect(performance.now() - started).toBeLessThan(5_000)
  })
})
