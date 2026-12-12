// cr-2-T3 (architecture D20): migration 002 widens the stored languages to four.
import { copyFileSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { ALL_LANGS, tehranDate } from '@clinic/shared'
import { FIXED_NOW, testConfig } from '@clinic/shared/fixtures'
import { describe, expect, it } from 'vitest'
import { fixedClock } from '../src/clock.js'
import {
  MIGRATIONS_DIR,
  closeDatabase,
  insertBooking,
  insertRequest,
  openDatabase,
  type Db,
} from '../src/db/index.js'
import { staffWeek } from '../src/diary/index.js'
import { instantAt } from '../src/diary/index.js'
import { bookingRow } from './helpers/rows.js'
import { tempDbPath, tempDir } from './helpers/tmp.js'

const AT = Date.UTC(2026, 11, 14, 12, 45) / 1000
const INDEXES_001 = [
  'attempt_at',
  'attempt_subject',
  'booking_created',
  'booking_ends',
  'booking_one_per_time',
  'booking_phone',
  'booking_starts',
  'closure_starts',
  'request_created',
  'request_email',
  'request_phone',
  'request_status',
  'session_account',
  'session_last_seen',
]

const requestRow = (over: Record<string, unknown> = {}) => ({
  reference: '20000001',
  view_key: 'request-view-key-0000001',
  form_token: null,
  kind: 'call' as const,
  cause: 'chosen' as const,
  name: 'Test Name',
  phone: '+989120000011',
  email: null,
  country: null,
  country_other: null,
  reach_by: 'call' as const,
  reason: 'orbit',
  preferred_days: '',
  note: '',
  lang: 'fa' as const,
  created_at: AT - 86_400,
  ...over,
})

/** A database at version 1, made from 001 alone. */
function versionOne(): { db: Db; path: string } {
  const dir = join(tempDir(), 'migrations')
  mkdirSync(dir)
  copyFileSync(join(MIGRATIONS_DIR, '001-initial.sql'), join(dir, '001-initial.sql'))
  const path = tempDbPath()
  return { db: openDatabase(path, dir), path }
}

describe('migration 002: four stored languages', () => {
  it('R31, D20: keeps a booking and the request linked to it, then takes ar and tg but not xx', () => {
    const { db, path } = versionOne()
    expect(db.pragma('user_version', { simple: true })).toBe(1)
    const bookingId = insertBooking(db, bookingRow(AT, { lang: 'en', note: 'kept' }))
    insertRequest(db, requestRow({ lang: 'en' }))
    db.prepare('UPDATE request SET booking_id = ?').run(bookingId)
    const before = {
      booking: db.prepare('SELECT * FROM booking').all(),
      request: db.prepare('SELECT * FROM request').all(),
    }
    expect(() => insertBooking(db, bookingRow(AT + 900, { lang: 'ar' }))).toThrow(/CHECK/)
    closeDatabase(db)

    const after = openDatabase(path)
    expect(after.pragma('user_version', { simple: true })).toBe(2)
    expect(after.pragma('foreign_keys', { simple: true })).toBe(1)
    expect(after.prepare('SELECT * FROM booking').all()).toEqual(before.booking)
    expect(after.prepare('SELECT * FROM request').all()).toEqual(before.request)
    expect(after.pragma('foreign_key_check')).toEqual([])
    insertBooking(after, bookingRow(AT + 900, { lang: 'ar' }))
    insertBooking(after, bookingRow(AT + 1800, { lang: 'tg' }))
    insertRequest(
      after,
      requestRow({ reference: '20000002', view_key: 'k'.repeat(24), lang: 'ar' }),
    )
    insertRequest(
      after,
      requestRow({ reference: '20000003', view_key: 'j'.repeat(24), lang: 'tg' }),
    )
    expect(() => insertBooking(after, bookingRow(AT + 2700, { lang: 'xx' as 'fa' }))).toThrow(
      /CHECK/,
    )
    expect(() =>
      insertRequest(
        after,
        requestRow({ reference: '20000004', view_key: 'h'.repeat(24), lang: 'xx' }),
      ),
    ).toThrow(/CHECK/)
    // The link still behaves: deleting the booking empties booking_id.
    after.prepare('DELETE FROM booking WHERE id = ?').run(bookingId)
    expect(
      after
        .prepare<[], { booking_id: number | null }>(
          "SELECT booking_id FROM request WHERE reference = '20000001'",
        )
        .get()?.booking_id,
    ).toBeNull()
    closeDatabase(after)
  })

  it('keeps the unique index on booked times and every other index of 001', () => {
    const db = openDatabase(tempDbPath())
    const rows = db
      .prepare<[], { name: string; sql: string }>(
        "SELECT name, sql FROM sqlite_master WHERE type = 'index' AND sql IS NOT NULL ORDER BY name",
      )
      .all()
    expect(rows.map((r) => r.name)).toEqual(INDEXES_001)
    const unique = rows.find((r) => r.name === 'booking_one_per_time')?.sql ?? ''
    expect(unique).toMatch(/UNIQUE INDEX .*\(starts_at\) WHERE status = 'booked'/)
    insertBooking(db, bookingRow(AT))
    expect(() => insertBooking(db, bookingRow(AT))).toThrow(/UNIQUE/)
    closeDatabase(db)
  })

  it('BA-18, R35: the weekly count has fa, en, ar and tg, one each, and zeros when none', () => {
    const db = openDatabase(tempDbPath())
    const config = testConfig('sample')
    const clock = fixedClock(Date.parse(FIXED_NOW))
    const day = tehranDate(instantAt(Date.parse(FIXED_NOW) / 1000))
    const empty = staffWeek(db, config, clock, day)
    expect(empty?.byLang).toEqual({ fa: 0, en: 0, ar: 0, tg: 0 })
    ALL_LANGS.forEach((lang, i) => {
      insertBooking(
        db,
        bookingRow(AT + i * 900, { lang, created_at: Date.parse(FIXED_NOW) / 1000 - 60 }),
      )
    })
    expect(staffWeek(db, config, clock, day)?.byLang).toEqual({ fa: 1, en: 1, ar: 1, tg: 1 })
    closeDatabase(db)
  })
})
