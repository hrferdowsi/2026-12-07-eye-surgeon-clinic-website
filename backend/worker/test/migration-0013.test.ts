// Migration 0013 on local D1 (cr-8-T44, bug cr-8-sit11-functional-4; BA-55): numbers moved by an
// earlier merge get the record they were issued to, from the merged record's own audit line; a
// record's own number and an alias that never moved stay null. Test data only.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { D1Database } from '../src/bindings.js'
import { MIGRATIONS, localD1, statementsOf, type LocalD1 } from './helpers/d1.js'
import { rows } from './helpers/forms.js'

let d1: LocalD1
let db: D1Database

beforeAll(async () => {
  d1 = await localD1({ upTo: '0012_badge_counts.sql' })
  db = d1.db
  // 811 merged into 812 at 500 (as merge.ts wrote it before 0013); 813 has an older alias.
  await db.batch([
    db.prepare(
      `INSERT INTO patient (id, first_name, last_name, name_key, created_at, merged_into, archived_at)
       VALUES (812, 'Sample', 'Kept', 'samplekept', 0, NULL, NULL),
              (811, 'Sample', 'Merged', 'samplemerged', 0, 812, 500),
              (813, 'Sample', 'Other', 'sampleother', 0, NULL, NULL)`,
    ),
    db.prepare(
      `INSERT INTO issued_number (number, patient_id, issued_at, alias_since)
       VALUES ('3900021', 812, 10, NULL), ('3900027', 812, 5, 500),
              ('3900031', 813, 10, NULL), ('3900032', 813, 20, 20)`,
    ),
    db.prepare(
      `INSERT INTO audit (at, actor, action, patient_id, fields)
       VALUES (500, 1, 'patient_merge', 812, 'tel'), (500, 1, 'patient_merge', 811, '')`,
    ),
  ])
  const sql = readFileSync(join(MIGRATIONS, '0013_number_first_record.sql'), 'utf8')
  await db.batch(statementsOf(sql).map((s) => db.prepare(s)))
})

afterAll(async () => {
  await d1.dispose()
})

describe('migration 0013', () => {
  it('cr-8-sit11-functional-4: a number moved by an earlier merge names its first record; others stay null', async () => {
    expect(
      await rows(
        db,
        'SELECT number, patient_id, first_patient_id FROM issued_number ORDER BY number',
      ),
    ).toEqual([
      { number: '3900021', patient_id: 812, first_patient_id: null },
      { number: '3900027', patient_id: 812, first_patient_id: 811 },
      { number: '3900031', patient_id: 813, first_patient_id: null },
      { number: '3900032', patient_id: 813, first_patient_id: null },
    ])
  })

  it("the audit view reads a line's number through the new index", async () => {
    const plan = (
      await db
        .prepare(
          `EXPLAIN QUERY PLAN SELECT n.number FROM issued_number n
           WHERE coalesce(n.first_patient_id, n.patient_id) = 811`,
        )
        .all<{ detail: string }>()
    ).results.map((r) => r.detail)
    expect(plan.join('\n')).toContain('issued_number_first')
  })
})
