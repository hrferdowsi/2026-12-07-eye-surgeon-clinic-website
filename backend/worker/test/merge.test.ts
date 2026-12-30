// cr-8-T34: merge, archive and restore by the admin, through the fetch handler on local D1 (R63,
// R64; BA-55, BA-56; architecture 3.9 "Merge"; openapi.yaml /{plang}/staff/admin/merge/...,
// /{plang}/staff/admin/patients/{pid}/{op}/). Test data only: names marked نمونه or Sample,
// example.com emails, 0912 000 00xx phones.
import type { AdminMergeVM, PortalHomeVM, StaffRecordVM } from '@clinic/shared/core'
import { describe, expect, it } from 'vitest'
import {
  deleteStatements,
  isEraseAsked,
  mergeStatements,
  requestDoneStatements,
} from '../src/records/merge.js'
import { row, rows } from './helpers/forms.js'
import { insertPatient, link, NOW, portalAs } from './helpers/portal.js'
import { bookingRow } from './helpers/rows.js'
import { insertAccount, signedIn, tehran, insertBooking } from './helpers/staff.js'
import { testWorker, useLocalD1, type TestWorker } from './helpers/worker.js'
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
    ).toBe(422)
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

  it('contract 1.27.10: of two `self` logins the kept record’s stays; the merged one’s is `other`', async () => {
    const admin = await portalAs(d1(), 'admin')
    const { keep, other, keepNo, otherNo } = await twoRecords(admin)
    const account = async (signIn: string, record: number) => {
      const id = await insertAccount(admin.db, signIn, PORTAL_HASH, { role: 'patient' })
      await link(admin.db, id, record)
      return id
    }
    const kept = await account(keepNo, keep)
    const moved = await account(otherNo, other)
    const form = { keep: String(keep), other: String(other), sure: 'yes' }
    expect((await admin.post('/staff/admin/merge/confirm/', form)).statusCode).toBe(303)
    expect(
      await rows(
        admin.db,
        'SELECT login_id, patient_id, relationship FROM login_patient ORDER BY login_id',
      ),
    ).toEqual([
      { login_id: kept, patient_id: keep, relationship: 'self' },
      { login_id: moved, patient_id: keep, relationship: 'other' },
    ])
    // The merged record's number still signs its login in, and opens the kept record.
    const x = await signedIn(admin, otherNo, PORTAL_PASS)
    await x.get('/portal/')
    expect((last(x, 'portal.home') as PortalHomeVM).open?.id).toBe(keep)
  })

  it('a `self` login stays `self` when the kept record has none', async () => {
    const admin = await portalAs(d1(), 'admin')
    const { keep, other, otherNo } = await twoRecords(admin)
    const login = await insertAccount(admin.db, otherNo, PORTAL_HASH, { role: 'patient' })
    await link(admin.db, login, other)
    // The kept record has a link, but not a `self` one.
    const parent = await insertAccount(admin.db, 'sample@example.com', PORTAL_HASH, {
      role: 'patient',
    })
    await link(admin.db, parent, keep, 'mother')
    const form = { keep: String(keep), other: String(other), sure: 'yes' }
    expect((await admin.post('/staff/admin/merge/confirm/', form)).statusCode).toBe(303)
    expect(
      await row(
        admin.db,
        `SELECT patient_id, relationship FROM login_patient WHERE login_id = ${String(login)}`,
      ),
    ).toEqual({ patient_id: keep, relationship: 'self' })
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
    // (cr-11-T80, Q16) The form again: an archived record is nobody to book for.
    expect(staffBooking.statusCode).toBe(422)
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

describe('cr-8-T34 (change request merge-keeps-number): the kept record keeps its number', () => {
  it('merging an older record into a newer one: the kept number is still the kept record’s own, the older one is an alias that finds it', async () => {
    const admin = await portalAs(d1(), 'admin')
    const { keep, other, keepNo, otherNo } = await twoRecords(admin)
    // The record to be merged away was given its number first.
    await admin.db
      .prepare('UPDATE issued_number SET issued_at = ?1 WHERE number = ?2')
      .bind(NOW - 86_400, otherNo)
      .run()
    const done = await admin.post('/staff/admin/merge/confirm/', {
      keep: String(keep),
      other: String(other),
      sure: 'yes',
    })
    expect(done.statusCode).toBe(303)
    expect((await admin.get(`/staff/patients/${String(keep)}/details/`)).statusCode).toBe(200)
    const vm = last(admin, 'staffPortal.record') as StaffRecordVM
    expect(vm.patient.number).toBe(keepNo)
    expect(vm.patient.mergedNumbers).toEqual([otherNo])
    expect(
      await rows(
        admin.db,
        `SELECT number, alias_since IS NOT NULL AS alias FROM issued_number
         WHERE patient_id = ${String(keep)} ORDER BY number`,
      ),
    ).toEqual([
      { number: keepNo, alias: 0 },
      { number: otherNo, alias: 1 },
    ])
  })
})

describe('cr-8-T34: delete (R64, BA-56; change request admin-delete-tombstone)', () => {
  it('BA-56: delete on a record with a checked-in visit, note, message or payment is 409 not_empty on the details form; nothing changes', async () => {
    const admin = await portalAs(d1(), 'admin')
    const assistant = await portalAs(d1(), 'assistant', admin)
    const { keep: p } = await twoRecords(admin)
    await history(admin, p, assistant.loginId, '2026-12-08T16:00')
    const url = `/staff/admin/patients/${String(p)}/delete/`
    expect((await assistant.post(url, { sure: 'yes', reason: 'Sample' })).statusCode).toBe(403)
    expect((await admin.post(url, {})).statusCode).toBe(422)
    const refused = await admin.post(url, { sure: 'yes', reason: 'Sample mistake' })
    expect(refused.statusCode).toBe(409)
    const vm = last(admin, 'staffPortal.record') as StaffRecordVM
    expect(vm.body.section === 'details' && vm.body.form.problem).toBe('not_empty')
    expect(
      await row(admin.db, `SELECT deleted_at, first_name FROM patient WHERE id = ${String(p)}`),
    ).toEqual({ deleted_at: null, first_name: 'سارا' })
    expect(await rows(admin.db, 'SELECT id FROM record_action')).toEqual([])
  })

  it('an empty record is erased in place: personal columns emptied, links removed, a never-checked-in booking unlinked and kept, the request done, the reason in record_action; its number stays issued; it is 404 and leaves search', async () => {
    const admin = await portalAs(d1(), 'admin')
    const assistant = await portalAs(d1(), 'assistant', admin)
    const patient = await portalAs(d1(), 'patient', admin)
    const { keep: p, keepNo } = await twoRecords(admin)
    await link(admin.db, patient.loginId, p)
    // cr-11-T3 (standards 13h, Deletion): a marker in every personal column of migration 0015.
    await admin.db
      .prepare(
        `UPDATE patient SET first_name_en = 'Marker', last_name_en = 'Marker', name_key_en = 'marker',
           name_check = 1, mobile = '+989120000011', mobile_cc = '98', landline = '+982100000012',
           landline_cc = '98', em_first = 'Marker', em_last = 'Marker', em_tel = '+96890000011',
           em_tel_cc = '968', consent_source = 'staff_form', last_message_at = 1
         WHERE id = ?1`,
      )
      .bind(p)
      .run()
    const b = await insertBooking(admin.db, bookingRow(tehran('2026-12-20T16:00')))
    await admin.db.prepare('UPDATE booking SET patient_id = ?1 WHERE id = ?2').bind(p, b).run()
    const req = await admin.db
      .prepare(
        `INSERT INTO admin_request (kind, raised_by, patient_id, reason, created_at)
         VALUES ('delete', ?1, ?2, 'Sample', ?3) RETURNING id`,
      )
      .bind(assistant.loginId, p, NOW)
      .first<{ id: number }>()
    const rid = String(req?.id)
    const done = await admin.post(`/staff/admin/patients/${String(p)}/delete/`, {
      sure: 'yes',
      reason: 'Sample made by mistake',
      request: rid,
    })
    expect(done.statusCode).toBe(303)
    expect(done.headers.location).toBe('/staff/admin/')
    expect(
      await row(
        admin.db,
        `SELECT first_name, last_name, name_key, mobile, email, deleted_at IS NOT NULL AS deleted,
           archived_at IS NOT NULL AS archived FROM patient WHERE id = ${String(p)}`,
      ),
    ).toEqual({
      first_name: '',
      last_name: '',
      name_key: '',
      mobile: null,
      email: null,
      deleted: 1,
      archived: 1,
    })
    expect(
      await row(
        admin.db,
        `SELECT first_name_en, last_name_en, name_key_en, name_check, mobile_cc, landline_cc,
           em_first, em_last, em_tel_cc, consent_source, last_message_at
         FROM patient WHERE id = ${String(p)}`,
      ),
    ).toEqual({
      first_name_en: '',
      last_name_en: '',
      name_key_en: '',
      name_check: 0,
      mobile_cc: null,
      landline_cc: null,
      em_first: '',
      em_last: '',
      em_tel_cc: null,
      consent_source: null,
      last_message_at: null,
    })
    expect(
      await rows(admin.db, `SELECT id FROM login_patient WHERE patient_id = ${String(p)}`),
    ).toEqual([])
    expect(
      await row(admin.db, `SELECT patient_id, status FROM booking WHERE id = ${String(b)}`),
    ).toEqual({ patient_id: null, status: 'booked' })
    expect(await row(admin.db, `SELECT status FROM admin_request WHERE id = ${rid}`)).toEqual({
      status: 'done',
    })
    expect(
      await rows(
        admin.db,
        'SELECT patient_id, action, reason, author, acting_admin FROM record_action',
      ),
    ).toEqual([
      {
        patient_id: p,
        action: 'delete',
        reason: 'Sample made by mistake',
        author: admin.loginId,
        acting_admin: null,
      },
    ])
    expect(
      await row(admin.db, "SELECT count(*) AS n FROM audit WHERE action = 'patient_delete'"),
    ).toEqual({ n: 1 })
    expect(
      await row(admin.db, `SELECT patient_id FROM issued_number WHERE number = '${keepNo}'`),
    ).toEqual({ patient_id: p })
    expect((await assistant.get(`/staff/patients/${String(p)}/details/`)).statusCode).toBe(404)
    expect((await admin.post(`/staff/admin/patients/${String(p)}/restore/`, {})).statusCode).toBe(
      404,
    )
    await assistant.post('/staff/find/', { q: keepNo, archived: 'on' })
    expect((assistant.calls.at(-1)?.vm as { patients: unknown[] }).patients).toEqual([])
  })

  it('archive and restore keep their reason in record_action; a second archive is 409 already on the details form', async () => {
    const admin = await portalAs(d1(), 'admin')
    const { keep: p } = await twoRecords(admin)
    const base = `/staff/admin/patients/${String(p)}`
    const archive = (reason: string) => admin.post(`${base}/archive/`, { sure: 'yes', reason })
    expect((await archive('Sample duplicate')).statusCode).toBe(303)
    expect((await archive('Again')).statusCode).toBe(409)
    const vm = last(admin, 'staffPortal.record') as StaffRecordVM
    expect(vm.body.section === 'details' && vm.body.form.problem).toBe('already')
    expect((await admin.post(`${base}/restore/`, { reason: 'Sample back' })).statusCode).toBe(303)
    expect((await admin.post(`${base}/restore/`, {})).statusCode).toBe(409)
    expect(await rows(admin.db, 'SELECT action, reason FROM record_action ORDER BY id')).toEqual([
      { action: 'archive', reason: 'Sample duplicate' },
      { action: 'restore', reason: 'Sample back' },
    ])
  })
})

describe('bug cr-8-sit9-pen-01: `request` must be the request this action answers', () => {
  async function request(
    t: TestWorker,
    kind: string,
    raisedBy: number,
    patient: number | null,
    other: number | null = null,
  ): Promise<number> {
    const made = await t.db
      .prepare(
        `INSERT INTO admin_request (kind, raised_by, patient_id, other_patient_id, reason, created_at)
         VALUES (?1, ?2, ?3, ?4, 'Sample', ?5) RETURNING id`,
      )
      .bind(kind, raisedBy, patient, other, NOW)
      .first<{ id: number }>()
    return made?.id ?? 0
  }
  const statusOf = async (t: TestWorker, id: number) =>
    (
      await row<{ status: string }>(
        t.db,
        `SELECT status FROM admin_request WHERE id = ${String(id)}`,
      )
    )?.status

  it('archive, restore and delete with a general request, a patient’s change request or a request about another record: 422 { request, invalid }, nothing written', async () => {
    const admin = await portalAs(d1(), 'admin')
    const assistant = await portalAs(d1(), 'assistant', admin)
    const patient = await portalAs(d1(), 'patient', admin)
    const { keep: p, other } = await twoRecords(admin)
    await link(admin.db, patient.loginId, other)
    const general = await request(admin, 'general', assistant.loginId, null)
    const change = await request(admin, 'detail_change', patient.loginId, other)
    const elsewhere = await request(admin, 'archive', assistant.loginId, other)
    const deleteP = await request(admin, 'delete', assistant.loginId, p)
    const before = await rows(admin.db, 'SELECT * FROM patient ORDER BY id')
    for (const op of ['archive', 'delete'] as const) {
      for (const id of [general, change, elsewhere, op === 'archive' ? deleteP : 999_999]) {
        const res = await admin.post(`/staff/admin/patients/${String(p)}/${op}/`, {
          sure: 'yes',
          reason: 'Sample',
          request: String(id),
        })
        expect(res.statusCode, `${op} ${String(id)}`).toBe(422)
        const vm = last(admin, 'staffPortal.record') as StaffRecordVM
        expect(vm.body.section === 'details' && vm.body.form.errors).toEqual([
          { field: 'request', code: 'invalid' },
        ])
      }
    }
    // Restore: archive the record first (no request), then try with the wrong ones.
    await admin.post(`/staff/admin/patients/${String(p)}/archive/`, {
      sure: 'yes',
      reason: 'Sample',
    })
    for (const id of [general, change, elsewhere, deleteP]) {
      const res = await admin.post(`/staff/admin/patients/${String(p)}/restore/`, {
        request: String(id),
      })
      expect(res.statusCode, `restore ${String(id)}`).toBe(422)
    }
    for (const id of [general, change, elsewhere, deleteP])
      expect(await statusOf(admin, id)).toBe('open')
    expect(await rows(admin.db, 'SELECT id FROM admin_request_event')).toEqual([])
    expect(await rows(admin.db, 'SELECT action FROM record_action ORDER BY id')).toEqual([
      { action: 'archive' },
    ])
    expect((await rows<{ id: number }>(admin.db, 'SELECT * FROM patient ORDER BY id')).length).toBe(
      before.length,
    )
  })

  it('merge with a request that is not a merge of these two records: 422 { request, invalid }, nothing merged; the right one is done', async () => {
    const admin = await portalAs(d1(), 'admin')
    const doctor = await portalAs(d1(), 'doctor', admin)
    const { keep, other } = await twoRecords(admin)
    const { keep: third } = await twoRecords(admin)
    const general = await request(admin, 'general', doctor.loginId, null)
    const archive = await request(admin, 'archive', doctor.loginId, other)
    const wrongPair = await request(admin, 'merge', doctor.loginId, keep, third)
    for (const id of [general, archive, wrongPair]) {
      const res = await admin.post('/staff/admin/merge/confirm/', {
        keep: String(keep),
        other: String(other),
        sure: 'yes',
        request: String(id),
      })
      expect(res.statusCode, String(id)).toBe(422)
      expect((last(admin, 'admin.merge') as AdminMergeVM).form.errors).toEqual([
        { field: 'request', code: 'invalid' },
      ])
      expect(await statusOf(admin, id)).toBe('open')
    }
    expect(
      await row(admin.db, `SELECT merged_into FROM patient WHERE id = ${String(other)}`),
    ).toEqual({ merged_into: null })
    // The merge request of the two records, named in the other order: done with the merge.
    const right = await request(admin, 'merge', doctor.loginId, other, keep)
    const done = await admin.post('/staff/admin/merge/confirm/', {
      keep: String(keep),
      other: String(other),
      sure: 'yes',
      request: String(right),
    })
    expect(done.statusCode).toBe(303)
    expect(await statusOf(admin, right)).toBe('done')
  })

  it('requestDoneStatements alone leaves a request of another kind or record open (the guard in SQL)', async () => {
    const admin = await portalAs(d1(), 'admin')
    const { keep: p, other } = await twoRecords(admin)
    await admin.db.prepare('UPDATE patient SET archived_at = ?1 WHERE id = ?2').bind(NOW, p).run()
    const general = await request(admin, 'general', admin.loginId, p)
    const elsewhere = await request(admin, 'archive', admin.loginId, other)
    const w = { at: NOW, author: admin.loginId, actingAdmin: null }
    for (const id of [general, elsewhere]) {
      await admin.db.batch(requestDoneStatements(admin.db, id, w, { archived: { id: p, at: NOW } }))
      expect(await statusOf(admin, id)).toBe('open')
    }
    const right = await request(admin, 'archive', admin.loginId, p)
    await admin.db.batch(
      requestDoneStatements(admin.db, right, w, { archived: { id: p, at: NOW } }),
    )
    expect(await statusOf(admin, right)).toBe('done')
  })
})

describe('cr-11-T24: a merge carries the agreement (Q8)', () => {
  const agree = (t: TestWorker, id: number, at: number, source: string) =>
    t.db
      .prepare('UPDATE patient SET consent_at = ?2, consent_source = ?3 WHERE id = ?1')
      .bind(id, at, source)
      .run()
  const agreement = (t: TestWorker, id: number) =>
    row(t.db, `SELECT consent_at, consent_source FROM patient WHERE id = ${String(id)}`)

  it('the kept record with none takes the other’s date and source together', async () => {
    for (const [keepIs, otherIs] of [
      ['keep', 'other'],
      ['other', 'keep'],
    ] as const) {
      const t = await testWorker(d1())
      const made = await twoRecords(t)
      const keep = made[keepIs]
      const other = made[otherIs]
      await agree(t, other, NOW - 100, 'sign_up')
      await t.db.batch(mergeStatements(t.db, keep, other, [], NOW))
      expect(await agreement(t, keep)).toEqual({ consent_at: NOW - 100, consent_source: 'sign_up' })
    }
  })

  it('an agreement already on the kept record is not changed, whatever the other has', async () => {
    const t = await testWorker(d1())
    const { keep, other } = await twoRecords(t)
    await agree(t, keep, NOW - 200, 'booking')
    await agree(t, other, NOW - 100, 'sign_up')
    await t.db.batch(mergeStatements(t.db, keep, other, [], NOW))
    expect(await agreement(t, keep)).toEqual({ consent_at: NOW - 200, consent_source: 'booking' })
  })
})

describe('cr-11-T165: an erase request is never answered by the record’s delete (R64, R103)', () => {
  async function asked() {
    const admin = await portalAs(d1(), 'admin')
    const { keep: p, other } = await twoRecords(admin)
    const ask = async (patient: number, erase: 0 | 1) =>
      (
        await admin.db
          .prepare(
            `INSERT INTO admin_request (kind, raised_by, patient_id, reason, created_at, erase)
             VALUES ('delete', ?1, ?2, '', ?3, ?4) RETURNING id`,
          )
          .bind(admin.loginId, patient, NOW, erase)
          .first<{ id: number }>()
      )?.id ?? 0
    const post = (patient: number, request?: number) =>
      admin.post(`/staff/admin/patients/${String(patient)}/delete/`, {
        sure: 'yes',
        reason: 'Sample',
        ...(request === undefined ? {} : { request: String(request) }),
      })
    const state = async () => ({
      patients: await rows(admin.db, 'SELECT first_name, deleted_at FROM patient ORDER BY id'),
      requests: await rows(admin.db, 'SELECT status FROM admin_request ORDER BY id'),
      written: await rows(
        admin.db,
        `SELECT action FROM audit WHERE action = 'patient_delete'
         UNION ALL SELECT action FROM record_action
         UNION ALL SELECT action FROM admin_request_event`,
      ),
    })
    return { admin, p, other, ask, post, state }
  }

  it('422 `request` `invalid` and nothing written: the erase request cited, not cited, or another one cited', async () => {
    const { admin, p, ask, post, state } = await asked()
    const erase = await ask(p, 1)
    const plain = await ask(p, 0)
    const before = await state()
    for (const cited of [erase, undefined, plain]) {
      const res = await post(p, cited)
      expect(res.statusCode, String(cited)).toBe(422)
      const vm = last(admin, 'staffPortal.record') as StaffRecordVM
      expect(vm.body.section === 'details' && vm.body.form.errors).toEqual([
        { field: 'request', code: 'invalid' },
      ])
      expect(vm.body.section === 'details' && vm.body.form.values).toMatchObject({ op: 'delete' })
    }
    expect(await state()).toEqual(before)
  })

  it('a request with `erase` 1 is refused even when it is no longer open on the record', async () => {
    const { p, other, ask, post, state } = await asked()
    const elsewhere = await ask(other, 1)
    const before = await state()
    expect((await post(p, elsewhere)).statusCode).toBe(422)
    expect(await state()).toEqual(before)
  })

  it('the guard stands in the statements too: a request that arrives after the check', async () => {
    const { admin, p, ask, state } = await asked()
    const erase = await ask(p, 1)
    expect(await isEraseAsked(admin.db, p)).toBe(true)
    const before = await state()
    const [head] = await admin.db.batch([
      ...deleteStatements(admin.db, p, NOW),
      ...requestDoneStatements(
        admin.db,
        erase,
        { at: NOW, author: admin.loginId, actingAdmin: null },
        { deleted: { id: p, at: NOW } },
      ),
    ])
    expect(head?.meta.changes).toBe(0)
    expect(await state()).toEqual(before)
    // Even on a record that is already deleted, the erase request is not marked done.
    await admin.db.prepare('UPDATE patient SET deleted_at = ?1 WHERE id = ?2').bind(NOW, p).run()
    await admin.db.batch(
      requestDoneStatements(
        admin.db,
        erase,
        { at: NOW, author: admin.loginId, actingAdmin: null },
        { deleted: { id: p, at: NOW } },
      ),
    )
    expect((await state()).requests).toEqual([{ status: 'open' }])
  })

  it('once the erase request is declined, the delete goes through', async () => {
    const { admin, p, ask, post } = await asked()
    const erase = await ask(p, 1)
    await admin.db
      .prepare("UPDATE admin_request SET status = 'declined' WHERE id = ?1")
      .bind(erase)
      .run()
    expect((await post(p)).statusCode).toBe(303)
  })
})
