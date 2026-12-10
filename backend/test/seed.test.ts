import { existsSync } from 'node:fs'
import { FIXED_NOW, NAMES, PHONES, testConfig } from '@clinic/shared/fixtures'
import { describe, expect, it } from 'vitest'
import { fixedClock } from '../src/clock.js'
import { closeDatabase, openDatabase, type Db } from '../src/db/index.js'
import { calendar, freeSlots, seconds } from '../src/diary/index.js'
import { writeScenario } from '../src/commands/scenarios.js'
import { testApp } from './helpers/app.js'
import { runCommand } from './helpers/children.js'
import { FIXTURE_OUT } from './helpers/fixture-out.js'
import { dayTimes } from './helpers/hours.js'
import { logText } from './helpers/logs.js'
import { tempDbPath } from './helpers/tmp.js'

const SEED = '../../dist/commands/seed.js'
const CLOCK = fixedClock(Date.parse(FIXED_NOW))
const env = (dbPath: string, over: NodeJS.ProcessEnv = {}): NodeJS.ProcessEnv => ({
  NODE_ENV: 'test',
  OUT_DIR: FIXTURE_OUT,
  DATABASE_PATH: dbPath,
  FAKE_NOW: '',
  CLIENT_HASH_KEY: '',
  TRUSTED_PROXY: '',
  ...over,
})

function dump(db: Db): unknown {
  return {
    booking: db.prepare('SELECT * FROM booking ORDER BY id').all(),
    request: db.prepare('SELECT * FROM request ORDER BY id').all(),
    closure: db.prepare('SELECT * FROM closure ORDER BY id').all(),
  }
}

function readDb<T>(path: string, read: (db: Db) => T): T {
  const db = openDatabase(path)
  try {
    return read(db)
  } finally {
    closeDatabase(db)
  }
}

describe('seed: scenarios (B13)', () => {
  it('B13: each scenario produces its rows on FIXED_NOW, and running it twice gives the same result', async () => {
    const path = tempDbPath()
    for (const scenario of ['empty', 'busy', 'full']) {
      const first = await runCommand(SEED, [scenario], env(path))
      expect(first.code, first.err).toBe(0)
      expect(first.out).toMatch(new RegExp(`^seed ${scenario}: \\d+ bookings`))
      const once = readDb(path, dump)
      expect((await runCommand(SEED, [scenario], env(path))).code).toBe(0)
      expect(readDb(path, dump), scenario).toEqual(once)
    }
  })

  it('B13: empty has no rows; busy has free and taken times and a closed day; full leaves request_first with none_free', () => {
    const config = testConfig('sample')
    const db = openDatabase(tempDbPath())
    expect(writeScenario(db, config, CLOCK, 'empty')).toEqual({
      bookings: 0,
      requests: 0,
      closures: 0,
    })
    const empty = calendar(db, config, CLOCK)
    expect(empty.mode).toBe('times')
    // Every time of every office day in the window is free: days times the grid of one day.
    const openDays = empty.weeks.flatMap((w) => w.days)
    const everyTime = openDays.length * dayTimes(config).length
    expect(freeSlots(openDays)).toHaveLength(everyTime)

    const busy = writeScenario(db, config, CLOCK, 'busy')
    expect(busy).toMatchObject({ requests: 2, closures: 1 })
    const cal = calendar(db, config, CLOCK)
    const slots = cal.weeks.flatMap((w) => w.days).flatMap((d) => d.slots)
    expect(cal.mode).toBe('times')
    expect(slots.filter((s) => s.state === 'taken').length).toBeGreaterThan(0)
    expect(slots.filter((s) => s.state === 'free').length).toBeGreaterThan(busy.bookings)
    expect(cal.weeks.flatMap((w) => w.days).filter((d) => d.state === 'closed')).toHaveLength(1)

    const full = writeScenario(db, config, CLOCK, 'full')
    expect(full.bookings).toBe(everyTime)
    expect(calendar(db, config, CLOCK)).toMatchObject({
      mode: 'request_first',
      requestFirstCause: 'none_free',
      nextFree: null,
    })
    closeDatabase(db)
  })

  it('B13: names and numbers are the fixtures only, and the fixture form bodies stay free to post', () => {
    const db = openDatabase(tempDbPath())
    writeScenario(db, testConfig('sample'), CLOCK, 'busy')
    const people = db
      .prepare<[], { name: string; phone: string | null }>(
        'SELECT name, phone FROM booking UNION SELECT name, phone FROM request',
      )
      .all()
    const names: string[] = Object.values(NAMES)
    const phones: string[] = Object.values(PHONES).filter((p) => typeof p === 'string')
    for (const p of people) {
      expect(names).toContain(p.name)
      expect(phones).toContain(p.phone)
      expect([PHONES.mobile, PHONES.foreign, PHONES.landline]).not.toContain(p.phone)
    }
    closeDatabase(db)
  })

  it('B13, standards 11.7: in production the command exits non-zero and writes nothing', async () => {
    const fresh = tempDbPath()
    const refused = await runCommand(SEED, ['busy'], env(fresh, { NODE_ENV: 'production' }))
    expect(refused.code).toBe(1)
    expect(refused.err).toContain('production')
    expect(existsSync(fresh)).toBe(false)

    const path = tempDbPath()
    expect((await runCommand(SEED, ['busy'], env(path))).code).toBe(0)
    const before = readDb(path, dump)
    expect((await runCommand(SEED, ['empty'], env(path, { NODE_ENV: 'production' }))).code).toBe(1)
    expect(readDb(path, dump)).toEqual(before)
  })

  it('an unknown scenario is refused', async () => {
    const path = tempDbPath()
    const ran = await runCommand(SEED, ['crowded'], env(path))
    expect(ran.code).toBe(1)
    expect(ran.err).toContain('empty, busy, full')
    expect(existsSync(path)).toBe(false)
  })
})

describe('seed: the staff scenario (B14)', () => {
  const run = (path: string) => runCommand(SEED, ['staff'], env(path, { FAKE_NOW: FIXED_NOW }))
  const passwordOf = (out: string) => /^staff account office, password (\S+)$/m.exec(out)?.[1]

  it('B14: on a fixed FAKE_NOW the scenario writes its rows, and running it twice gives the same rows', async () => {
    const path = tempDbPath()
    const first = await run(path)
    expect(first.code, first.err).toBe(0)
    expect(first.out).toMatch(/^seed staff: 9 bookings, 6 requests, 3 closures\n/)
    const once = readDb(path, dump)
    const second = await run(path)
    expect(second.code).toBe(0)
    expect(readDb(path, dump)).toEqual(once)
    expect(passwordOf(second.out)).not.toBe(passwordOf(first.out))
    expect(readDb(path, (db) => db.prepare('SELECT username FROM staff_account').all())).toEqual([
      { username: 'office' },
    ])
  })

  it('B14: bookings and requests of every kind and status, a closure holding a booking, this week and the week before', () => {
    const config = testConfig('sample')
    const db = openDatabase(tempDbPath())
    expect(writeScenario(db, config, CLOCK, 'staff')).toEqual({
      bookings: 9,
      requests: 6,
      closures: 3,
    })
    const kinds = (sql: string) =>
      db
        .prepare<[], { k: string }>(sql)
        .all()
        .map((r) => r.k)
    expect(
      kinds(
        "SELECT DISTINCT status || '/' || coalesce(cancelled_by, '-') || '/' || source || '/' || (confirmed_at IS NOT NULL) || '/' || lang AS k FROM booking ORDER BY k",
      ),
    ).toEqual(
      expect.arrayContaining([
        'booked/-/web/0/fa',
        'booked/-/web/1/en',
        'booked/-/staff/1/fa',
        'cancelled/patient/web/0/fa',
        'cancelled/staff/web/0/fa',
      ]),
    )
    expect(kinds("SELECT DISTINCT kind || '/' || status AS k FROM request ORDER BY k")).toEqual([
      'abroad/closed',
      'abroad/new',
      'call/called',
      'call/closed',
      'call/new',
    ])
    expect(kinds('SELECT DISTINCT cause AS k FROM request ORDER BY k')).toEqual([
      'chosen',
      'none_free',
      'paused',
    ])
    expect(
      db
        .prepare(
          `SELECT count(*) AS n FROM closure c JOIN booking b
           ON b.status = 'booked' AND b.starts_at < c.ends_at AND b.ends_at > c.starts_at`,
        )
        .get(),
    ).toEqual({ n: 1 })
    expect(
      db.prepare('SELECT count(*) AS n FROM request WHERE booking_id IS NOT NULL').get(),
    ).toEqual({ n: 1 })
    // FIXED_NOW is Saturday 12 December: this week starts today; the week before on the 5th.
    const weekStart = seconds('2026-12-11T20:30:00Z')
    for (const table of ['booking', 'request']) {
      const made = db
        .prepare<[], { at: number }>(
          table === 'booking'
            ? 'SELECT created_at AS at FROM booking'
            : 'SELECT created_at AS at FROM request',
        )
        .all()
        .map((r) => r.at)
      expect(
        made.some((at) => at >= weekStart),
        table,
      ).toBe(true)
      expect(
        made.some((at) => at < weekStart && at >= weekStart - 7 * 86_400),
        table,
      ).toBe(true)
    }
    expect(
      db.prepare('SELECT count(*) AS n FROM booking WHERE starts_at < ?').get(seconds(FIXED_NOW)),
    ).toEqual({ n: 3 })
    closeDatabase(db)
  })

  it('B14: the password is printed once to standard output, stored only as a hash, and signs in', async () => {
    const path = tempDbPath()
    const ran = await run(path)
    const password = passwordOf(ran.out) ?? ''
    expect(password.length).toBeGreaterThanOrEqual(12)
    expect(ran.out.split(password)).toHaveLength(2)
    expect(ran.err).toBe('')
    const hashes = readDb(path, (db) => db.prepare('SELECT password_hash FROM staff_account').all())
    expect(JSON.stringify(hashes)).not.toContain(password)

    const t = await testApp(undefined, { db: openDatabase(path) })
    const res = await t.app.inject({
      method: 'POST',
      url: '/staff/sign-in/',
      headers: {
        host: 'clinic.test',
        origin: 'https://clinic.test',
        'content-type': 'application/x-www-form-urlencoded',
      },
      payload: new URLSearchParams({ user: 'office', pass: password }).toString(),
    })
    expect(res.statusCode).toBe(303)
    expect(res.headers.location).toBe('/staff/day/')
    expect(logText(t.logs)).not.toContain(password)
  })
})
