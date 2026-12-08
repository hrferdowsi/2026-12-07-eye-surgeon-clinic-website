import { existsSync } from 'node:fs'
import { FIXED_NOW, NAMES, PHONES, testConfig } from '@clinic/shared/fixtures'
import { describe, expect, it } from 'vitest'
import { fixedClock } from '../src/clock.js'
import { closeDatabase, openDatabase, type Db } from '../src/db/index.js'
import { calendar } from '../src/diary/index.js'
import { writeScenario } from '../src/commands/scenarios.js'
import { runCommand } from './helpers/children.js'
import { FIXTURE_OUT } from './helpers/fixture-out.js'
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
    expect(calendar(db, config, CLOCK).mode).toBe('times')

    const busy = writeScenario(db, config, CLOCK, 'busy')
    expect(busy).toMatchObject({ requests: 2, closures: 1 })
    const cal = calendar(db, config, CLOCK)
    const slots = cal.weeks.flatMap((w) => w.days).flatMap((d) => d.slots)
    expect(cal.mode).toBe('times')
    expect(slots.filter((s) => s.state === 'taken').length).toBeGreaterThan(0)
    expect(slots.filter((s) => s.state === 'free').length).toBeGreaterThan(busy.bookings)
    expect(cal.weeks.flatMap((w) => w.days).filter((d) => d.state === 'closed')).toHaveLength(1)

    const full = writeScenario(db, config, CLOCK, 'full')
    expect(full.bookings).toBe(240)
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
