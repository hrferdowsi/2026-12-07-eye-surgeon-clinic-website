// Migration 0009 on local D1 (cr-8-T34; change requests admin-delete-tombstone and
// merge-keeps-number; bugs cr-8-sit8-performance-3 and cr-8-sit3-performance-1). Existing
// staff-written conversation lines become read by staff; numbers that are already aliases are
// marked so; the unread replies and the admin's request list are read from their indexes. Test
// data only.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { D1Database } from '../src/bindings.js'
import { MIGRATIONS, localD1, statementsOf, type LocalD1 } from './helpers/d1.js'
import { rows } from './helpers/forms.js'

let d1: LocalD1
let db: D1Database

beforeAll(async () => {
  d1 = await localD1({ upTo: '0008_thread_latest.sql' })
  db = d1.db
  await db.batch([
    db.prepare(
      `INSERT INTO login (id, sign_in, password_hash, created_at, role, name_fa, name_en)
       VALUES (901, 'assistant9@example.com', 'x', 0, 'assistant', '', ''),
              (902, '3900001', 'x', 0, 'patient', '', '')`,
    ),
    db.prepare(
      `INSERT INTO patient (id, first_name, last_name, name_key, created_at)
       VALUES (801, 'Sample', 'One', 'sampleone', 0)`,
    ),
    db.prepare(
      `INSERT INTO issued_number (number, patient_id, issued_at)
       VALUES ('3900011', 801, 10), ('3900012', 801, 20)`,
    ),
    db.prepare(
      `INSERT INTO patient_message (id, patient_id, author, text, created_at)
       VALUES (701, 801, 901, 'Sample staff line', 5), (702, 801, 902, 'Sample reply', 6)`,
    ),
  ])
  const sql = readFileSync(join(MIGRATIONS, '0009_records.sql'), 'utf8')
  await db.batch(statementsOf(sql).map((s) => db.prepare(s)))
})

afterAll(async () => {
  await d1.dispose()
})

const plan = async (sql: string): Promise<string> =>
  (await db.prepare(`EXPLAIN QUERY PLAN ${sql}`).all<{ detail: string }>()).results
    .map((r) => r.detail)
    .join('\n')

describe('migration 0009', () => {
  it('a staff-written line is read by staff; a patient’s reply stays unread', async () => {
    expect(await rows(db, 'SELECT id, staff_read_at FROM patient_message ORDER BY id')).toEqual([
      { id: 701, staff_read_at: 5 },
      { id: 702, staff_read_at: null },
    ])
  })

  it('merge-keeps-number: of a record’s numbers, all but the first issued are aliases', async () => {
    expect(await rows(db, 'SELECT number, alias_since FROM issued_number ORDER BY number')).toEqual(
      [
        { number: '3900011', alias_since: null },
        { number: '3900012', alias_since: 20 },
      ],
    )
  })

  it('cr-8-sit8-performance-3: the unread replies and the admin’s request list are read from their indexes', async () => {
    expect(
      await plan(
        `SELECT id FROM patient_message WHERE staff_read_at IS NULL AND withdrawn_at IS NULL
         ORDER BY created_at, id LIMIT 50`,
      ),
    ).toContain('patient_message_unread')
    expect(
      await plan('SELECT id FROM admin_request ORDER BY created_at DESC, id DESC LIMIT 50'),
    ).toContain('admin_request_created')
  })

  it('the new columns and table exist', async () => {
    expect(
      await rows(db, "SELECT name FROM pragma_table_info('patient') WHERE name = 'deleted_at'"),
    ).toEqual([{ name: 'deleted_at' }])
    expect(
      await rows(
        db,
        "SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'record_action'",
      ),
    ).toEqual([{ name: 'record_action' }])
  })
})
