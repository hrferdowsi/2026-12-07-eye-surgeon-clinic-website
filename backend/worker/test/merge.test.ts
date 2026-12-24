// cr-8-T34: merge, archive and restore by the admin, through the fetch handler on local D1 (R63,
// R64; BA-55, BA-56; architecture 3.9 "Merge"; openapi.yaml /{plang}/staff/admin/merge/...,
// /{plang}/staff/admin/patients/{pid}/{op}/). Test data only: names marked نمونه or Sample,
// example.com emails, 0912 000 00xx phones.
import type { AdminMergeVM, PortalHomeVM, StaffRecordVM } from '@clinic/shared/core'
import { describe, expect, it } from 'vitest'
import { mergeStatements } from '../src/records/merge.js'
import { row, rows } from './helpers/forms.js'
import { insertPatient, link, NOW, portalAs } from './helpers/portal.js'
import { bookingRow } from './helpers/rows.js'
import { insertAccount, signedIn, tehran, insertBooking } from './helpers/staff.js'
import { useLocalD1, type TestWorker } from './helpers/worker.js'
import { PORTAL_HASH, PORTAL_PASS } from './helpers/portal.js'

const d1 = useLocalD1()

function last(t: TestWorker, name: string): unknown {
  const found = t.calls.filter((c) => c.name === name).at(-1)
  if (found === undefined) throw new Error(`nothing rendered with ${name}`)
  return found.vm
}

let numbers = 0
async function twoRecords(t: TestWorker) {
  numbers += 2
  const keepNo = String(2_730_000 + numbers)
  const otherNo = String(2_730_001 + numbers)
  const keep = await insertPatient(t.db, {
    number: keepNo,
    first: 'سارا',
    last: 'نمونه',
    key: 'سارانمونه',
    mobile: '+989120000021',
  })
  const other = await insertPatient(t.db, {
    number: otherNo,
    first: 'سارة',
    last: 'نمونه',
    key: 'سارةنمونه',
    mobile: '+989120000022',
  })
  return { keep, other, keepNo, otherNo }
}

/** A visit of `patient` with a payment, a note and a conversation message. */
async function history(t: TestWorker, patient: number, author: number, slot: string) {
  const b = await insertBooking(t.db, bookingRow(tehran(slot)))
  await t.db
    .prepare(
      "UPDATE booking SET patient_id = ?1, visit_state = 'seen', arrived_at = ?2 WHERE id = ?3",
    )
    .bind(patient, NOW, b)
    .run()
  await t.db
    .prepare(
      `INSERT INTO payment (booking_id, state, amount, method, author, created_at)
       VALUES (?1, 'paid', 100000, 'cash', ?2, ?3)`,
    )
    .bind(b, author, NOW)
    .run()
  await t.db
    .prepare(
      `INSERT INTO note (patient_id, kind, heading, text, author, created_at)
       VALUES (?1, 'general', 'visit', 'Sample note', ?2, ?3)`,
    )
    .bind(patient, author, NOW)
    .run()
  await t.db
    .prepare(
      'INSERT INTO patient_message (patient_id, author, text, created_at) VALUES (?1, ?2, ?3, ?4)',
    )
    .bind(patient, author, 'Sample message', NOW)
    .run()
  return b
}

describe('cr-8-T34: merge (R63, BA-55)', () => {
  it('BA-55: merging X into Y moves visits, notes, messages, payments and links; X’s number finds Y and signs X’s login into Y; the compare shows the counts; the audit names both; an assistant gets 403', async () => {
    const admin = await portalAs(d1(), 'admin')
    const assistant = await portalAs(d1(), 'assistant', admin)
    const { keep, other, keepNo, otherNo } = await twoRecords(admin)
    const visit = await history(admin, other, assistant.loginId, '2026-12-05T16:00')
    await history(admin, keep, assistant.loginId, '2026-12-06T16:00')
    // A login whose sign-in is X's number, linked to X as self.
    const xLogin = await insertAccount(admin.db, otherNo, PORTAL_HASH, { role: 'patient' })
    await link(admin.db, xLogin, other)

    // P8: a GET of an admin page goes home, a POST is 403.
    expect((await assistant.get('/staff/admin/merge/')).statusCode).toBe(303)
    expect(
      (await assistant.post('/staff/admin/merge/compare/', { keep: keepNo, other: otherNo }))
        .statusCode,
    ).toBe(403)

    expect((await admin.get('/staff/admin/merge/')).statusCode).toBe(200)
    expect((last(admin, 'admin.merge') as AdminMergeVM).step).toBe('choose')
    expect(
      (await admin.post('/staff/admin/merge/compare/', { keep: keepNo, other: '9999999' }))
        .statusCode,
    ).toBe(404)
    expect(
      (await admin.post('/staff/admin/merge/compare/', { keep: keepNo, other: keepNo })).statusCode,
    ).toBe(409)
    expect((last(admin, 'admin.merge') as AdminMergeVM).form.problem).toBe('same')

    expect(
      (await admin.post('/staff/admin/merge/compare/', { keep: keepNo, other: otherNo }))
        .statusCode,
    ).toBe(200)
    const compare = last(admin, 'admin.merge') as AdminMergeVM
    expect(compare.step).toBe('compare')
    expect(compare.differing).toEqual(['first', 'tel'])
    expect(compare.moves).toEqual({ visits: 1, notes: 1, messages: 1, payments: 1, links: 1 })

    const form = { keep: String(keep), other: String(other), pick_tel: 'other' }
    expect((await admin.post('/staff/admin/merge/confirm/', form)).statusCode).toBe(422)
    const done = await admin.post('/staff/admin/merge/confirm/', { ...form, sure: 'yes' })
    expect(done.statusCode).toBe(303)
    expect(done.headers.location).toBe(`/staff/patients/${String(keep)}/`)

    for (const table of ['note', 'patient_message']) {
      expect(
        await row(
          admin.db,
          `SELECT count(*) AS n FROM ${table} WHERE patient_id = ${String(keep)}`,
        ),
      ).toEqual({ n: 2 })
    }
    expect(
      await row(admin.db, `SELECT patient_id FROM booking WHERE id = ${String(visit)}`),
    ).toEqual({ patient_id: keep })
    expect(
      await row(
        admin.db,
        `SELECT first_name, mobile, archived_at IS NOT NULL AS a FROM patient
        WHERE id = ${String(keep)}`,
      ),
    ).toEqual({ first_name: 'سارا', mobile: '+989120000022', a: 0 })
    expect(
      await row(
        admin.db,
        `SELECT merged_into, archived_at IS NOT NULL AS a FROM patient
        WHERE id = ${String(other)}`,
      ),
    ).toEqual({ merged_into: keep, a: 1 })
    expect(
      await rows(
        admin.db,
        `SELECT patient_id FROM issued_number WHERE number IN ('${keepNo}', '${otherNo}')`,
      ),
    ).toEqual([{ patient_id: keep }, { patient_id: keep }])
    expect(
      await rows(
        admin.db,
        "SELECT patient_id, fields FROM audit WHERE action = 'patient_merge' ORDER BY id",
      ),
    ).toEqual([
      { patient_id: keep, fields: 'tel' },
      { patient_id: other, fields: '' },
    ])

    // X's number finds Y; X's old record path goes to Y; the record shows the alias.
    await assistant.post('/staff/find/', { q: otherNo })
    const found = assistant.calls.at(-1)?.vm as { patients: { id: number }[] }
    expect(found.patients.map((p) => p.id)).toEqual([keep])
    await assistant.get(`/staff/patients/${String(keep)}/details/`)
    expect((last(assistant, 'staffPortal.record') as StaffRecordVM).patient.mergedNumbers).toEqual([
      otherNo,
    ])
    // The login that signed in with X's number now opens Y.
    const x = await signedIn(admin, otherNo, PORTAL_PASS)
    await x.get('/portal/')
    expect((last(x, 'portal.home') as PortalHomeVM).open?.id).toBe(keep)

    // The merged record cannot be merged again.
    expect(
      (await admin.post('/staff/admin/merge/confirm/', { ...form, sure: 'yes' })).statusCode,
    ).toBe(409)
  })

  it('a merge interrupted by a failing statement leaves both records unchanged (one batch)', async () => {
    const admin = await portalAs(d1(), 'admin')
    const { keep, other } = await twoRecords(admin)
    await history(admin, other, admin.loginId, '2026-12-07T16:00')
    const before = await rows(admin.db, 'SELECT id, patient_id FROM booking ORDER BY id')
    const statements = mergeStatements(admin.db, keep, other, ['mobile'], NOW)
    await expect(
      admin.db.batch([...statements, admin.db.prepare('INSERT INTO no_such_table VALUES (1)')]),
    ).rejects.toThrow()
    expect(await rows(admin.db, 'SELECT id, patient_id FROM booking ORDER BY id')).toEqual(before)
    expect(
      await row(admin.db, `SELECT merged_into, mobile FROM patient WHERE id = ${String(other)}`),
    ).toEqual({ merged_into: null, mobile: '+989120000022' })
    expect(await row(admin.db, `SELECT mobile FROM patient WHERE id = ${String(keep)}`)).toEqual({
      mobile: '+989120000021',
    })
  })
})

describe('cr-8-T34: archive and restore (R64, BA-56)', () => {
  it('BA-56: an archived record leaves default search and cannot be booked by staff or in the portal; restore brings it back intact; 422 without sure or reason; 409 already; an assistant gets 403', async () => {
    const admin = await portalAs(d1(), 'admin')
    const assistant = await portalAs(d1(), 'assistant', admin)
    const patient = await portalAs(d1(), 'patient', admin)
    const { keep: p, keepNo } = await twoRecords(admin)
    await history(admin, p, assistant.loginId, '2026-12-08T16:00')
    await link(admin.db, patient.loginId, p)
    const url = `/staff/admin/patients/${String(p)}/archive/`

    expect((await assistant.post(url, { sure: 'yes', reason: 'Sample' })).statusCode).toBe(403)
    expect((await admin.post(url, {})).statusCode).toBe(422)
    expect((last(admin, 'staffPortal.record') as StaffRecordVM).body.form.errors).toEqual([
      { field: 'sure', code: 'required' },
      { field: 'reason', code: 'required' },
    ])
    const archived = await admin.post(url, { sure: 'yes', reason: 'Sample duplicate' })
    expect(archived.statusCode).toBe(303)
    expect(archived.headers.location).toBe(`/staff/patients/${String(p)}/`)
    expect((await admin.post(url, { sure: 'yes', reason: 'Again' })).statusCode).toBe(409)
    expect(
      await row(admin.db, "SELECT count(*) AS n FROM audit WHERE action = 'patient_archive'"),
    ).toEqual({ n: 1 })

    await assistant.post('/staff/find/', { q: keepNo })
    expect((assistant.calls.at(-1)?.vm as { patients: unknown[] }).patients).toEqual([])
    await assistant.post('/staff/find/', { q: keepNo, archived: 'on' })
    expect((assistant.calls.at(-1)?.vm as { patients: unknown[] }).patients).toHaveLength(1)
    const staffBooking = await assistant.post('/staff/bookings/', {
      slot: '2026-12-19T16:00',
      child: 'no',
      reason: 'eyelids',
      doctor: '1',
      patient: String(p),
    })
    expect(staffBooking.statusCode).toBe(404)
    await patient.get('/portal/')
    expect((last(patient, 'portal.home') as PortalHomeVM).allArchived).toBe(true)
    expect(
      (await patient.post('/portal/book/', { who: String(p), reason: 'eyelids' })).statusCode,
    ).toBe(404)

    const restore = `/staff/admin/patients/${String(p)}/restore/`
    expect((await admin.post(restore, {})).statusCode).toBe(303)
    expect((await admin.post(restore, {})).statusCode).toBe(409)
    await assistant.post('/staff/find/', { q: keepNo })
    expect((assistant.calls.at(-1)?.vm as { patients: unknown[] }).patients).toHaveLength(1)
    for (const table of ['note', 'patient_message', 'booking']) {
      expect(
        await row(admin.db, `SELECT count(*) AS n FROM ${table} WHERE patient_id = ${String(p)}`),
      ).toEqual({ n: 1 })
    }
  })

  it('the request it acts on is marked done in the same batch', async () => {
    const admin = await portalAs(d1(), 'admin')
    const assistant = await portalAs(d1(), 'assistant', admin)
    const { keep: p } = await twoRecords(admin)
    const req = await admin.db
      .prepare(
        `INSERT INTO admin_request (kind, raised_by, patient_id, proposed, created_at)
         VALUES ('archive', ?1, ?2, '', ?3) RETURNING id`,
      )
      .bind(assistant.loginId, p, NOW)
      .first<{ id: number }>()
    const id = req?.id ?? 0
    await admin.post(`/staff/admin/patients/${String(p)}/archive/`, {
      sure: 'yes',
      reason: 'Sample',
      request: String(id),
    })
    expect(
      await row(admin.db, `SELECT status FROM admin_request WHERE id = ${String(id)}`),
    ).toEqual({
      status: 'done',
    })
    expect(
      await rows(
        admin.db,
        `SELECT action FROM admin_request_event WHERE request_id = ${String(id)}`,
      ),
    ).toEqual([{ action: 'done' }])
  })
})
