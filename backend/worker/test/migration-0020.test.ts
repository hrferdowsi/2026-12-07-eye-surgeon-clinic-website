// Migration 0020 on local D1 (cr-11-T164): a database at 0019 with threads, then the migration.
// Every row stays, and each thread's first message holds its latest time. Test data only.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { D1Database } from '../src/bindings.js'
import { MIGRATIONS, localD1, statementsOf, type LocalD1 } from './helpers/d1.js'
import { rows } from './helpers/forms.js'

const statements = statementsOf(readFileSync(join(MIGRATIONS, '0020_page_costs.sql'), 'utf8'))

let d1: LocalD1
let db: D1Database

const message = (id: number, thread: number | null, at: number) =>
  db
    .prepare(
      `INSERT INTO staff_message (id, thread_id, sender, text, created_at)
       VALUES (?1, ?2, 1, 'Sample', ?3)`,
    )
    .bind(id, thread, at)
    .run()

const latest = () =>
  rows<{ id: number; last_at: number | null }>(
    db,
    'SELECT id, last_at FROM staff_message ORDER BY id',
  )

const EVERY = `SELECT id, thread_id, patient_id, sender, addressee, text, created_at
  FROM staff_message ORDER BY id`
let before: unknown[]

beforeAll(async () => {
  d1 = await localD1({ upTo: '0019_notice_record.sql' })
  db = d1.db
  await db
    .prepare(
      `INSERT INTO login (id, sign_in, role, name_fa, name_en, password_hash, created_at)
       VALUES (1, 'sample', 'admin', 'Sample', 'Sample', 'x', 0)`,
    )
    .run()
  await message(1, null, 100)
  await message(2, 1, 300)
  await message(3, 1, 200)
  await message(4, null, 150)
  before = await rows(db, EVERY)
  await db.batch(statements.map((s) => db.prepare(s)))
})

afterAll(async () => {
  await d1.dispose()
})

describe('cr-11-T164: migration 0020', () => {
  it('keeps every row and fills the latest time of each thread', async () => {
    expect(await rows(db, EVERY)).toEqual(before)
    expect(await latest()).toEqual([
      { id: 1, last_at: 300 },
      { id: 2, last_at: null },
      { id: 3, last_at: null },
      { id: 4, last_at: 150 },
    ])
  })

  it('a new thread and a reply move it; an older line does not', async () => {
    await message(5, null, 400)
    await message(6, 4, 500)
    await message(7, 4, 50)
    expect((await latest()).filter((r) => r.last_at !== null)).toEqual([
      { id: 1, last_at: 300 },
      { id: 4, last_at: 500 },
      { id: 5, last_at: 400 },
    ])
  })
})
