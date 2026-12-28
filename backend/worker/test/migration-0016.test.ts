// Migration 0016 on local D1 (cr-11-T43; R103, D51, D37): a database at 0015 with one entry of
// every kind, edited once, then the migration. Test data only.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import type { D1Database, D1Value } from '../src/bindings.js'
import { MIGRATIONS, localD1, statementsOf, type LocalD1 } from './helpers/d1.js'
import { rows } from './helpers/forms.js'

const statements = statementsOf(readFileSync(join(MIGRATIONS, '0016_erasure.sql'), 'utf8'))

let d1: LocalD1
let db: D1Database

const run = (sql: string, ...values: D1Value[]) =>
  db
    .prepare(sql)
    .bind(...values)
    .run()

const triggers = () =>
  rows<{ name: string; sql: string }>(
    db,
    "SELECT name, sql FROM sqlite_master WHERE type = 'trigger' AND tbl_name = 'audit' ORDER BY name",
  )

/** The erased record is 1; record 2 is another one, never erased. */
const ENTRIES = [
  ['note', 10],
  ['patient_message', 20],
  ['staff_message', 30],
  // A reply carries no record of its own: the first message of its conversation does.
  ['staff_message', 31],
  ['payment', 40],
] as const

let auditBefore: { name: string; sql: string }[]

beforeAll(async () => {
  d1 = await localD1({ upTo: '0015_names_phones_email.sql' })
  db = d1.db
  await run(`INSERT INTO login (id, sign_in, role, name_fa, name_en, password_hash, created_at)
             VALUES (1, 'sample', 'admin', 'Sample', 'Sample', 'x', 0)`)
  for (const id of [1, 2]) {
    await run(
      `INSERT INTO patient (id, first_name, last_name, name_key, created_at)
       VALUES (?1, 'Sample', 'Person', 'sampleperson', 0)`,
      id,
    )
  }
  await run(`INSERT INTO booking (id, reference, view_key, starts_at, ends_at, name, phone,
               is_child, reason, lang, source, created_at, patient_id, doctor_id)
             VALUES (50, '70000001', 'view-1', 900, 1800, 'Sample Person', '+989120000001', 0,
               'other', 'fa', 'web', 0, 1, 1)`)
  await run(`INSERT INTO note (id, patient_id, kind, text, author, created_at)
             VALUES (10, 1, 'general', 'Sample', 1, 0)`)
  await run(`INSERT INTO patient_message (id, patient_id, author, text, created_at)
             VALUES (20, 1, 1, 'Sample', 0)`)
  await run(`INSERT INTO staff_message (id, patient_id, sender, text, created_at)
             VALUES (30, 1, 1, 'Sample', 0)`)
  await run(`INSERT INTO staff_message (id, thread_id, sender, text, created_at)
             VALUES (31, 30, 1, 'Sample', 1)`)
  await run(`INSERT INTO payment (id, booking_id, state, author, created_at)
             VALUES (40, 50, 'paid', 1, 0)`)
  for (const [type, id] of ENTRIES) {
    await run(
      `INSERT INTO entry_version (entry_type, entry_id, version, text, edited_at, editor)
       VALUES (?1, ?2, 1, 'Sample', 1, 1)`,
      type,
      id,
    )
  }
  await run(`INSERT INTO admin_request (kind, raised_by, patient_id, created_at)
             VALUES ('delete', 1, 1, 0)`)
  auditBefore = await triggers()
  await db.batch(statements.map((s) => db.prepare(s)))
})

afterAll(async () => {
  await d1.dispose()
})

const remove = (type: string, id: number) =>
  run('DELETE FROM entry_version WHERE entry_type = ?1 AND entry_id = ?2', type, id)
const erase = (patient: number, scope: string) =>
  run(
    `INSERT INTO patient_erasure (patient_id, scope, asked_by, at, author)
     VALUES (?1, ?2, 'desk', 5, 1)`,
    patient,
    scope,
  )

beforeEach(async () => {
  await run('DELETE FROM patient_erasure')
})

describe('cr-11-T43: earlier versions (D37, D51)', () => {
  it('refuses every delete with no erasure, with another record erased and with sealed', async () => {
    for (const prepare of [
      () => Promise.resolve(),
      () => erase(2, 'all'),
      () => erase(1, 'sealed'),
    ]) {
      await run('DELETE FROM patient_erasure')
      await prepare()
      for (const [type, id] of ENTRIES) {
        await expect(remove(type, id), `${type} ${String(id)}`).rejects.toThrow(/append-only/)
      }
    }
    // An entry that is not there belongs to no erased record.
    await run(`INSERT INTO entry_version (entry_type, entry_id, version, text, edited_at, editor)
               VALUES ('note', 999, 1, 'Sample', 1, 1)`)
    await run('DELETE FROM patient_erasure')
    await erase(1, 'all')
    await expect(remove('note', 999)).rejects.toThrow(/append-only/)
  })

  it('still refuses every update, also of an erased record', async () => {
    await erase(1, 'all')
    for (const [type, id] of ENTRIES) {
      await expect(
        run(
          "UPDATE entry_version SET text = '' WHERE entry_type = ?1 AND entry_id = ?2",
          type,
          id,
        ),
      ).rejects.toThrow(/append-only/)
    }
  })

  it('allows the delete for a record erased with scope all, every kind of entry', async () => {
    await erase(1, 'all')
    for (const [type, id] of ENTRIES) await remove(type, id)
    expect(await rows(db, 'SELECT id FROM entry_version WHERE entry_id <> 999')).toEqual([])
  })

  it('the audit triggers are unchanged', async () => {
    expect(auditBefore.length).toBeGreaterThan(0)
    expect(await triggers()).toEqual(auditBefore)
  })
})

describe('cr-11-T43: columns and notices', () => {
  it('stored rows keep their values, with no sealing and no request to delete data', async () => {
    expect(await rows(db, 'SELECT id, sealed_at FROM patient')).toEqual([
      { id: 1, sealed_at: null },
      { id: 2, sealed_at: null },
    ])
    expect(await rows(db, 'SELECT erase FROM admin_request')).toEqual([{ erase: 0 }])
    await expect(run('UPDATE admin_request SET erase = 2')).rejects.toThrow()
    await expect(erase(1, 'some')).rejects.toThrow()
  })
})
