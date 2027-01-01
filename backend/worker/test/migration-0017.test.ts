// Migration 0017 on local D1 (cr-11-T103; D58, D59): a database at 0016 with a closure and visits,
// then the migration. Test data only.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { AnyCr11Notice, PortalNotice } from '@clinic/shared'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { D1Database, D1Value } from '../src/bindings.js'
import { MIGRATIONS, localD1, statementsOf, type LocalD1 } from './helpers/d1.js'
import { rows } from './helpers/forms.js'

const statements = statementsOf(
  readFileSync(join(MIGRATIONS, '0017_switches_openings.sql'), 'utf8'),
)

/** The words of @clinic/shared: the type check fails when one is missing here or does not exist. */
const WORDS: Record<PortalNotice | AnyCr11Notice, true> = {
  password_changed: true,
  cancelled: true,
  sent: true,
  change_sent: true,
  person_added: true,
  booked: true,
  thanks: true,
  checked_in: true,
  state_set: true,
  payment_saved: true,
  fee_saved: true,
  saved: true,
  verified: true,
  linked: true,
  unlinked: true,
  request_sent: true,
  decided: true,
  merged: true,
  archived: true,
  restored: true,
  deleted: true,
  act_ended: true,
  login_disabled: true,
  login_enabled: true,
  hours_saved: true,
  account_linked: true,
  erase_asked: true,
  erased: true,
  email_set: true,
  email_added: true,
  email_record_only: true,
  day_closed: true,
  day_opened: true,
  day_reopened: true,
  opening_removed: true,
  visit_moved: true,
  visit_unlinked: true,
  visit_relinked: true,
  switches_saved: true,
}

let d1: LocalD1
let db: D1Database

const run = (sql: string, ...values: D1Value[]) =>
  db
    .prepare(sql)
    .bind(...values)
    .run()

const visit = (id: number) =>
  run(
    `INSERT INTO booking (id, reference, view_key, starts_at, ends_at, name, phone, is_child,
       reason, lang, source, created_at, doctor_id)
     VALUES (?1, ?2, ?3, ?4, ?4 + 900, 'Sample', '+989120000001', 0, 'other', 'fa', 'web', 0, 1)`,
    id,
    String(70_000_000 + id),
    `view-${String(id)}`,
    id * 1000,
  )

beforeAll(async () => {
  d1 = await localD1({ upTo: '0016_erasure.sql' })
  db = d1.db
  await run(`INSERT INTO login (id, sign_in, role, name_fa, name_en, password_hash, created_at)
             VALUES (1, 'sample', 'admin', 'Sample', 'Sample', 'x', 0)`)
  await run(`INSERT INTO session (id, token_hash, account_id, csrf, created_at, last_seen_at)
             VALUES (1, 'hash', 1, 'csrf', 0, 0)`)
  await run('INSERT INTO closure (id, starts_at, ends_at, created_at) VALUES (5, 0, 100000, 0)')
  for (const id of [1, 2, 3]) await visit(id)
  await db.batch(statements.map((s) => db.prepare(s)))
})

afterAll(async () => {
  await d1.dispose()
})

const notice = (word: string, booking: number | null = null) =>
  run(
    `INSERT OR REPLACE INTO staff_notice (session_id, notice, booking_id) VALUES (1, ?1, ?2)`,
    word,
    booking,
  )

describe('cr-11-T103: notices', () => {
  it('every notice word of @clinic/shared can be saved, and no other', async () => {
    for (const word of Object.keys(WORDS)) await notice(word)
    await expect(notice('no_such_word')).rejects.toThrow()
  })

  it('a visit with an unread notice can be deleted: the notice stays without it', async () => {
    await notice('visit_moved', 3)
    await run('DELETE FROM booking WHERE id = 3')
    expect(await rows(db, 'SELECT notice, booking_id FROM staff_notice')).toEqual([
      { notice: 'visit_moved', booking_id: null },
    ])
  })
})

describe('cr-11-T103: the mark on a visit', () => {
  it('deleting a closure clears closure_id and leaves the visit as it was', async () => {
    const read = () => rows<Record<string, unknown>>(db, 'SELECT * FROM booking WHERE id = 1')
    const [before] = await read()
    expect(before?.closure_id).toBeNull()
    await run('UPDATE booking SET closure_id = 5 WHERE id = 1')
    await run('DELETE FROM closure WHERE id = 5')
    expect((await read())[0]).toEqual(before)
  })
})

describe('cr-11-T103: switches and openings', () => {
  it('both are empty; one row for each service, place and language, one opening a day', async () => {
    expect(await rows(db, 'SELECT * FROM site_switch')).toEqual([])
    const off = () =>
      run(
        `INSERT INTO site_switch (feature, place, lang, is_on, changed_at, changed_by)
         VALUES ('call', 'public', 'fa', 0, 1, 1)`,
      )
    await off()
    await expect(off()).rejects.toThrow(/UNIQUE/)
    const open = (opens: string, closes: string) =>
      run(
        `INSERT INTO opening (doctor_id, date, opens, closes, created_by, created_at)
         VALUES (1, '2026-12-29', ?1, ?2, 1, 0)`,
        opens,
        closes,
      )
    await expect(open('12:00', '10:00')).rejects.toThrow()
    await open('10:00', '12:00')
    await expect(open('14:00', '15:00')).rejects.toThrow(/UNIQUE/)
  })

  it('the grid, the month and the marks are read through an index', async () => {
    const queries = [
      // The grid of one day.
      `SELECT opens, closes FROM opening WHERE doctor_id = 1 AND date = '2026-12-29'`,
      `SELECT starts_at FROM booking WHERE doctor_id = 1 AND status = 'booked' AND starts_at >= 0 AND starts_at < 9`,
      // The month of one calendar.
      `SELECT date, opens, closes FROM opening WHERE doctor_id = 1 AND date >= '2026-12-01' AND date < '2027-01-01'`,
      `SELECT starts_at, ends_at FROM closure WHERE starts_at >= 0 AND starts_at < 9`,
      // The marks, and what deleting a closure looks for.
      `SELECT count(*) FROM booking WHERE closure_id IS NOT NULL AND status = 'booked'`,
      `SELECT id FROM booking WHERE closure_id = 5`,
      // (T15) The similar step's loose names, in either spelling.
      `SELECT id FROM patient WHERE name_key IN ('a', 'b') OR name_key_en IN ('a', 'b')`,
    ]
    for (const sql of queries) {
      const plan = await rows<{ detail: string }>(db, `EXPLAIN QUERY PLAN ${sql}`)
      const steps = plan.map((p) => p.detail).filter((d) => /^(SCAN|SEARCH)/.test(d))
      expect(steps.length, sql).toBeGreaterThan(0)
      for (const step of steps) expect(step, sql).toMatch(/USING (COVERING )?INDEX/)
    }
  })
})
