// Migration 0004 on local D1 (change request act-reason-audit; cr-8-sit2-performance-1,
// cr-8-sit3-performance-2, cr-8-sit3-performance-1, cr-8-sit3-functional-3; R58, R88, D37;
// architecture 3.9 and section 8). The acting reason is kept, append-only, with its act_start
// line; the similar-patient and phone searches and a record's change requests are index lookups;
// the act page reads the 50 logins it shows before their numbers. Test data only.
import { afterEach, describe, expect, it } from 'vitest'
import type { D1Database } from '../src/bindings.js'
import { actableLogins, actableSql } from '../src/db/index.js'
import { localD1, type LocalD1 } from './helpers/d1.js'
import { row, rows } from './helpers/forms.js'
import { portalAs, vm } from './helpers/portal.js'
import { useLocalD1 } from './helpers/worker.js'

const shared = useLocalD1()

let open: LocalD1[] = []
afterEach(async () => {
  for (const d1 of open) await d1.dispose()
  open = []
})

async function fresh(): Promise<D1Database> {
  const d1 = await localD1()
  open.push(d1)
  return d1.db
}

/** The plan's detail lines for `sql`. */
async function plan(db: D1Database, sql: string, ...values: (string | number)[]): Promise<string> {
  const lines = await db
    .prepare(`EXPLAIN QUERY PLAN ${sql}`)
    .bind(...values)
    .all<{ detail: string }>()
  return lines.results.map((l) => l.detail).join('\n')
}

describe('migration 0004: act_reason and two indexes', () => {
  it('D37: act_reason exists with its two triggers; an UPDATE or DELETE is aborted; a reason under 5 or over 200 code points is refused; audit is not altered', async () => {
    const db = await fresh()
    expect(
      (
        await rows<{ name: string }>(
          db,
          "SELECT name FROM sqlite_master WHERE type = 'trigger' AND tbl_name = 'act_reason' ORDER BY name",
        )
      ).map((r) => r.name),
    ).toEqual(['act_reason_no_delete', 'act_reason_no_update'])
    await db.prepare("INSERT INTO audit (at, action) VALUES (1, 'act_start')").run()
    await db.prepare("INSERT INTO act_reason (audit_id, reason) VALUES (1, 'Sample reason')").run()
    await expect(db.prepare("UPDATE act_reason SET reason = 'other text'").run()).rejects.toThrow(
      /act_reason is append-only/,
    )
    await expect(db.prepare('DELETE FROM act_reason').run()).rejects.toThrow(
      /act_reason is append-only/,
    )
    await db.prepare("INSERT INTO audit (at, action) VALUES (2, 'act_start')").run()
    for (const reason of ['abcd', 'x'.repeat(201)]) {
      await expect(
        db.prepare('INSERT INTO act_reason (audit_id, reason) VALUES (2, ?1)').bind(reason).run(),
      ).rejects.toThrow(/CHECK/)
    }
    // 200 Persian letters are 200 code points: accepted.
    await db
      .prepare('INSERT INTO act_reason (audit_id, reason) VALUES (2, ?1)')
      .bind('ن'.repeat(200))
      .run()
    // No line of audit to point to: refused by the foreign key.
    await expect(
      db.prepare("INSERT INTO act_reason (audit_id, reason) VALUES (99, 'Sample reason')").run(),
    ).rejects.toThrow(/FOREIGN KEY/)
    const columns = await rows<{ name: string }>(db, 'PRAGMA table_info(audit)')
    expect(columns.map((c) => c.name)).toEqual([
      'id',
      'at',
      'actor',
      'acting_admin',
      'action',
      'patient_id',
      'target_login',
      'fields',
    ])
  })

  it('cr-8-sit2-performance-1, cr-8-sit3-performance-2: the phone match and a record’s change requests use indexes, not a scan', async () => {
    const db = await fresh()
    const phone = await plan(
      db,
      'SELECT id FROM patient p WHERE p.mobile = ?1 OR p.landline = ?1',
      '+982100000001',
    )
    expect(phone).toContain('patient_landline')
    expect(phone).not.toMatch(/SCAN p\b/)
    const requests = await plan(
      db,
      "SELECT id FROM admin_request WHERE patient_id = ?1 AND kind = 'detail_change' ORDER BY created_at DESC",
      1,
    )
    expect(requests).toContain('admin_request_patient')
    expect(requests).not.toMatch(/SCAN admin_request\b/)
  })
})

describe('cr-8-sit3-functional-3 and act-reason-audit: the acting reason (R58)', () => {
  it('R58: 200 code points start acting and the reason is kept with the act_start line; 201 is too_long (422) and writes nothing', async () => {
    const admin = await portalAs(shared(), 'admin')
    const assistant = await portalAs(shared(), 'assistant', admin)
    const long = await admin.post('/staff/admin/act/', {
      login: String(assistant.loginId),
      reason: 'ر'.repeat(201),
    })
    expect(long.statusCode).toBe(422)
    expect(vm(admin.calls, 'admin.act').form.errors).toEqual([
      { field: 'reason', code: 'too_long' },
    ])
    expect(await rows(admin.db, 'SELECT * FROM act_reason')).toEqual([])

    const reason = `Sample ${'ر'.repeat(193)}`
    expect(Array.from(reason)).toHaveLength(200)
    const started = await admin.post('/staff/admin/act/', {
      login: String(assistant.loginId),
      reason,
    })
    expect(started.statusCode).toBe(303)
    expect(
      await row(
        admin.db,
        'SELECT a.action, a.actor, r.reason FROM act_reason r JOIN audit a ON a.id = r.audit_id',
      ),
    ).toEqual({ action: 'act_start', actor: admin.loginId, reason })
  })

  it('cr-8-sit3-performance-1: the act page’s query links numbers only for the logins it shows, in the page’s order', async () => {
    const admin = await portalAs(shared(), 'admin')
    const db = admin.db
    // 80 patient logins, each linked to a record with a number; one staff login.
    await db.batch(
      Array.from({ length: 80 }, (_, i) => {
        const n = String(4_100_000 + i)
        return db
          .prepare(
            `INSERT INTO login (sign_in, role, name_fa, name_en, password_hash, created_at,
               last_sign_in_at) VALUES (?1, 'patient', '', '', 'x', 0, ?2)`,
          )
          .bind(n, i)
      }),
    )
    await db.batch(
      Array.from({ length: 80 }, (_, i) =>
        db
          .prepare(
            `INSERT INTO patient (first_name, last_name, name_key, created_at)
             VALUES ('Sample', 'Many', ?1, 0)`,
          )
          .bind(`samplemany${String(i)}`),
      ),
    )
    await db
      .prepare(
        `INSERT INTO issued_number (number, patient_id, issued_at)
       SELECT CAST(4100000 + rowid - (SELECT min(rowid) FROM patient) AS TEXT), id, 0 FROM patient`,
      )
      .run()
    await db
      .prepare(
        `INSERT INTO login_patient (login_id, patient_id, relationship, created_at)
       SELECT l.id, n.patient_id, 'self', 0 FROM login l JOIN issued_number n ON n.number = l.sign_in`,
      )
      .run()
    await portalAs(shared(), 'doctor', admin)
    const staff =
      (
        await row<{ n: number }>(
          db,
          "SELECT count(*) AS n FROM login WHERE role NOT IN ('admin', 'patient') AND status = 'active'",
        )
      )?.n ?? 0
    expect(staff).toBeGreaterThan(0)

    const got = await actableLogins(db, 50)
    expect(got).toHaveLength(50)
    // Staff first, then patients by their last sign-in, newest first.
    expect(got.slice(0, staff).every((r) => r.role !== 'patient')).toBe(true)
    expect(got.slice(staff).map((r) => r.linked)).toEqual(
      Array.from({ length: 50 - staff }, (_, i) => String(4_100_079 - i)),
    )
    // The numbers are looked up only for the 50 chosen: the correlated lookup runs over the
    // materialised `chosen` rows, after the limit. (Bug cr-8-sit3-performance-1, migration 0009)
    // The patients are read in order from login_actable, with no sort of every login.
    const steps = (await plan(db, actableSql('patient'), 50)).split('\n')
    expect(steps[0]).toBe('MATERIALIZE chosen')
    expect(steps.some((l) => l.includes('USING INDEX login_actable'))).toBe(true)
    expect(steps.filter((l) => l.includes('TEMP B-TREE')).length).toBeLessThan(2)
    expect(steps).toContain('SCAN c')
    expect(steps.indexOf('SCAN c')).toBeLessThan(
      steps.findIndex((l) => l.startsWith('CORRELATED SCALAR SUBQUERY')),
    )
  })
})
