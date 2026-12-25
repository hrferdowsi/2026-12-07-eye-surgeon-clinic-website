// cr-8-T33: requests to the admin and patients' change requests decided, through the fetch
// handler on local D1 (R81 to R83; BA-74, BA-75; openapi.yaml /{plang}/staff/admin-requests/,
// .../filter/, .../{rid}/decide/, /{plang}/staff/change-requests/; P13, P14). Test data only:
// names marked نمونه or Sample, example.com emails, 0912 000 00xx phones.
import type { StaffAdminRequestsVM } from '@clinic/shared/core'
import { describe, expect, it } from 'vitest'
import { row, rows } from './helpers/forms.js'
import { insertPatient, portalAs } from './helpers/portal.js'
import { useLocalD1, type TestWorker } from './helpers/worker.js'

const d1 = useLocalD1()

/** The last render of a requests page (the helper's map does not name these two). */
const pageVm = (t: TestWorker, name: string): StaffAdminRequestsVM =>
  t.calls.filter((c) => c.name === name).at(-1)?.vm as StaffAdminRequestsVM
const list = (t: TestWorker) => pageVm(t, 'staffPortal.adminRequests')
const changesVm = (t: TestWorker) => pageVm(t, 'staffPortal.changeRequests')

async function office() {
  const admin = await portalAs(d1(), 'admin')
  const assistant = await portalAs(d1(), 'assistant', admin)
  const doctor = await portalAs(d1(), 'doctor', admin)
  const p = await insertPatient(admin.db, {
    number: '2700001',
    first: 'سارا',
    last: 'نمونه',
    key: 'سارانمونه',
    mobile: '+989120000061',
  })
  return { admin, assistant, doctor, p }
}

/** A patient's open detail change on `patient`, raised by `login`, as the portal writes it. */
async function detailChange(
  t: TestWorker,
  login: number,
  patient: number,
  changes: { field: string; old: string; new: string }[],
): Promise<number> {
  const made = await t.db
    .prepare(
      `INSERT INTO admin_request (kind, raised_by, patient_id, proposed, created_at)
       VALUES ('detail_change', ?1, ?2, ?3, 1797064200) RETURNING id`,
    )
    .bind(login, patient, JSON.stringify(changes))
    .first<{ id: number }>()
  return made?.id ?? 0
}

describe('cr-8-T33: requests to the admin (R81, R83, BA-74)', () => {
  it('BA-74: the assistant asks to archive; a doctor may raise only general (403); the admin filters by kind, declining needs a reply (422), marks it done; the assistant sees done with the history; deciding again is 409', async () => {
    const { admin, assistant, doctor, p } = await office()
    const asked = await assistant.post('/staff/admin-requests/', {
      kind: 'archive',
      patient: String(p),
      reason: 'Sample duplicate record',
    })
    expect(asked.statusCode).toBe(303)
    expect(asked.headers.location).toBe('/staff/admin-requests/')

    const refused = await doctor.post('/staff/admin-requests/', {
      kind: 'archive',
      patient: String(p),
      reason: 'x',
    })
    expect(refused.statusCode).toBe(403)
    expect(
      (
        await doctor.post('/staff/admin-requests/', {
          kind: 'general',
          reason: 'Sample room light',
        })
      ).statusCode,
    ).toBe(303)
    expect((await doctor.get('/staff/admin-requests/')).statusCode).toBe(200)
    expect(list(doctor).items.map((i) => [i.kind, i.status, i.can.decide])).toEqual([
      ['general', 'open', false],
    ])
    expect(list(doctor).chrome.notice).toBe('request_sent')
    // Unknown record: 404; a missing reason: 422.
    expect(
      (
        await assistant.post('/staff/admin-requests/', {
          kind: 'delete',
          patient: '999999',
          reason: 'x',
        })
      ).statusCode,
    ).toBe(404)
    expect(
      (await assistant.post('/staff/admin-requests/', { kind: 'general', reason: '' })).statusCode,
    ).toBe(422)

    // The admin sees every request; the filter keeps the archive one only.
    await admin.get('/staff/admin-requests/')
    expect(list(admin).items).toHaveLength(2)
    expect(
      (await admin.post('/staff/admin-requests/filter/', { kind: 'archive', status: 'open' }))
        .statusCode,
    ).toBe(200)
    const filtered = list(admin)
    expect(filtered.filter).toEqual({ kind: 'archive', status: 'open', raisedBy: '' })
    expect(filtered.items.map((i) => [i.kind, i.patient?.id, i.can.decide])).toEqual([
      ['archive', p, true],
    ])
    const rid = filtered.items[0]?.id ?? 0
    await admin.post('/staff/admin-requests/filter/', { raised_by: String(doctor.loginId) })
    expect(list(admin).items.map((i) => i.kind)).toEqual(['general'])

    // The assistant cannot decide an archive request (403).
    expect(
      (await assistant.post(`/staff/admin-requests/${String(rid)}/decide/`, { decision: 'done' }))
        .statusCode,
    ).toBe(403)
    const noReply = await admin.post(`/staff/admin-requests/${String(rid)}/decide/`, {
      decision: 'declined',
    })
    expect(noReply.statusCode).toBe(422)
    expect(list(admin).form.errors).toEqual([{ field: 'reply', code: 'required' }])
    const done = await admin.post(`/staff/admin-requests/${String(rid)}/decide/`, {
      decision: 'done',
    })
    expect(done.statusCode).toBe(303)
    const again = await admin.post(`/staff/admin-requests/${String(rid)}/decide/`, {
      decision: 'declined',
      reply: 'Sample',
    })
    expect(again.statusCode).toBe(409)
    expect(list(admin).form.problem).toBe('closed')

    await assistant.get('/staff/admin-requests/')
    const mine = list(assistant).items.find((i) => i.id === rid)
    expect(mine?.status).toBe('done')
    expect(mine?.history.map((h) => [h.event, h.by.login.id])).toEqual([
      ['raised', assistant.loginId],
      ['done', admin.loginId],
    ])
    expect(
      await rows(
        admin.db,
        "SELECT action, actor, patient_id, fields FROM audit WHERE action LIKE 'admin_request_%' ORDER BY id",
      ),
    ).toEqual([
      { action: 'admin_request_raise', actor: assistant.loginId, patient_id: p, fields: 'archive' },
      { action: 'admin_request_raise', actor: doctor.loginId, patient_id: null, fields: 'general' },
      { action: 'admin_request_decide', actor: admin.loginId, patient_id: p, fields: 'done' },
    ])
  })

  it('bug cr-8-sit8-functional-4: a merge request naming the same record (its own number or an alias) is 422 on other_patient and stores nothing', async () => {
    const { admin, assistant, p } = await office()
    await admin.db
      .prepare('INSERT INTO issued_number (number, patient_id, issued_at) VALUES (?1, ?2, 1)')
      .bind('2700099', p)
      .run()
    for (const number of ['2700001', '2700099']) {
      const res = await assistant.post('/staff/admin-requests/', {
        kind: 'merge',
        patient: String(p),
        other_patient: number,
        reason: 'Sample self',
      })
      expect(res.statusCode).toBe(422)
      expect(list(assistant).form.errors).toEqual([{ field: 'other_patient', code: 'invalid' }])
    }
    expect(await rows(admin.db, 'SELECT id FROM admin_request')).toEqual([])
  })

  it('bug cr-8-sit8-functional-3 (R81, R83): the header counts requests as the role sees them: a doctor their own, the assistant their own and the change requests, the admin every open one', async () => {
    const { admin, assistant, doctor, p } = await office()
    const patientLogin = await portalAs(d1(), 'patient', admin)
    await detailChange(admin, patientLogin.loginId, p, [{ field: 'city', old: '', new: 'Sample' }])
    for (const t of [assistant, assistant, doctor]) {
      expect(
        (await t.post('/staff/admin-requests/', { kind: 'general', reason: 'Sample' })).statusCode,
      ).toBe(303)
    }
    const counts = async (t: typeof admin) => {
      await t.get('/staff/admin-requests/')
      const c = list(t).chrome.counts
      return [c?.changeRequests, c?.adminRequests]
    }
    // (1.20.0, bug cr-8-audience-1-p1-6) `adminRequests` is the admin's only.
    expect(await counts(doctor)).toEqual([0, 0])
    expect(await counts(assistant)).toEqual([1, 0])
    expect(await counts(admin)).toEqual([1, 3])
  })

  it('a doctor cannot open the change requests (P8: a GET goes home); an unknown request is 404', async () => {
    const { admin, doctor } = await office()
    const denied = await doctor.get('/staff/change-requests/')
    expect(denied.statusCode).toBe(303)
    expect(doctor.calls.some((c) => c.name === 'staffPortal.changeRequests')).toBe(false)
    expect(
      (await admin.post('/staff/admin-requests/999/decide/', { decision: 'done' })).statusCode,
    ).toBe(404)
  })
})

describe('bug cr-8-sit11-regression-1 (cr-8-regression-p1-1, cr-8-accessibility-p1-1, cr-8-mobile-p1-3; BA-74, BA-75, WCAG 3.3.1): a refused decision names its request', () => {
  it('cr-8-sit11-regression-1: a decline without a reason is 422 with form.values.request, the reply error, the request still open, on both pages; the 409s carry it too; a decline with a reason still works', async () => {
    const { admin, assistant, p } = await office()
    const patientLogin = await portalAs(d1(), 'patient', admin)
    const status = async (id: number) =>
      row(admin.db, `SELECT status FROM admin_request WHERE id = ${String(id)}`)

    // The assistant on /staff/change-requests/ (detail_change).
    const change = await detailChange(admin, patientLogin.loginId, p, [
      { field: 'landline', old: '', new: '+982100000001' },
    ])
    const noReason = await assistant.post(`/staff/admin-requests/${String(change)}/decide/`, {
      decision: 'declined',
      reply: '',
    })
    expect(noReason.statusCode).toBe(422)
    expect(changesVm(assistant).form.values).toMatchObject({
      request: String(change),
      decision: 'declined',
    })
    expect(changesVm(assistant).form.errors).toEqual([{ field: 'reply', code: 'required' }])
    expect(changesVm(assistant).items.map((i) => i.id)).toContain(change)
    expect(await status(change)).toEqual({ status: 'open' })
    // A decline with a reason still works.
    const declined = await assistant.post(`/staff/admin-requests/${String(change)}/decide/`, {
      decision: 'declined',
      reply: 'Sample: please phone the office',
    })
    expect(declined.statusCode).toBe(303)
    expect(await status(change)).toEqual({ status: 'declined' })
    // Deciding it again: 409 closed, with the request and the reply as typed.
    const closed = await assistant.post(`/staff/admin-requests/${String(change)}/decide/`, {
      decision: 'declined',
      reply: 'Sample again',
    })
    expect(closed.statusCode).toBe(409)
    expect(changesVm(assistant).form).toMatchObject({
      problem: 'closed',
      values: { request: String(change), decision: 'declined', reply: 'Sample again' },
    })

    // The admin on /staff/admin-requests/ (another kind).
    expect(
      (
        await assistant.post('/staff/admin-requests/', {
          kind: 'archive',
          patient: String(p),
          reason: 'Sample duplicate record',
        })
      ).statusCode,
    ).toBe(303)
    const archive =
      (await row<{ id: number }>(admin.db, "SELECT id FROM admin_request WHERE kind = 'archive'"))
        ?.id ?? 0
    const notDone = await admin.post(`/en/staff/admin-requests/${String(archive)}/decide/`, {
      decision: 'declined',
    })
    expect(notDone.statusCode).toBe(422)
    expect(list(admin).form.values).toMatchObject({
      request: String(archive),
      decision: 'declined',
    })
    expect(list(admin).form.errors).toEqual([{ field: 'reply', code: 'required' }])
    expect(await status(archive)).toEqual({ status: 'open' })
  })
})

describe('cr-8-T33: patients’ change requests decided (R82, BA-75)', () => {
  it('BA-75: the assistant sees old and new side by side and approves; the record changes in the same batch; a stale one is 409 and changes nothing; a declined one keeps the reason for the patient', async () => {
    const { admin, assistant, p } = await office()
    const patientLogin = await portalAs(d1(), 'patient', admin)
    const rid = await detailChange(admin, patientLogin.loginId, p, [
      { field: 'first', old: 'سارا', new: 'سارہ' },
      { field: 'tel', old: '+989120000061', new: '+989120000062' },
      { field: 'email', old: '', new: 'sample@example.com' },
    ])
    expect((await assistant.get('/staff/change-requests/')).statusCode).toBe(200)
    const page = changesVm(assistant)
    expect(page.items.map((i) => [i.id, i.can.decide, i.rows.length])).toEqual([[rid, true, 3]])
    expect(page.items[0]?.rows[1]).toEqual({
      field: 'tel',
      old: '+989120000061',
      new: '+989120000062',
    })

    const ok = await assistant.post(`/staff/admin-requests/${String(rid)}/decide/`, {
      decision: 'done',
    })
    expect(ok.statusCode).toBe(303)
    expect(ok.headers.location).toBe('/staff/change-requests/')
    expect(
      await row(
        admin.db,
        `SELECT first_name, name_key, mobile, email FROM patient WHERE id = ${String(p)}`,
      ),
    ).toEqual({
      first_name: 'سارہ',
      name_key: expect.any(String) as unknown,
      mobile: '+989120000062',
      email: 'sample@example.com',
    })
    expect(
      (
        await row<{ name_key: string }>(
          admin.db,
          `SELECT name_key FROM patient WHERE id = ${String(p)}`,
        )
      )?.name_key,
    ).not.toBe('سارانمونه')
    expect(
      await row(
        admin.db,
        "SELECT fields FROM audit WHERE action = 'admin_request_decide' ORDER BY id DESC LIMIT 1",
      ),
    ).toEqual({ fields: 'done,first_name,mobile,email' })

    // Stale: the old value no longer matches the record. 409, nothing changes.
    const stale = await detailChange(admin, patientLogin.loginId, p, [
      { field: 'tel', old: '+989120000061', new: '+989120000063' },
    ])
    const refused = await admin.post(`/staff/admin-requests/${String(stale)}/decide/`, {
      decision: 'done',
    })
    expect(refused.statusCode).toBe(409)
    expect(changesVm(admin).form.problem).toBe('stale')
    expect(await row(admin.db, `SELECT mobile FROM patient WHERE id = ${String(p)}`)).toEqual({
      mobile: '+989120000062',
    })
    expect(
      await row(admin.db, `SELECT status FROM admin_request WHERE id = ${String(stale)}`),
    ).toEqual({ status: 'open' })

    // Declined with a reason: kept for the patient's details page.
    const declined = await assistant.post(`/staff/admin-requests/${String(stale)}/decide/`, {
      decision: 'declined',
      reply: 'Please phone the office',
    })
    expect(declined.statusCode).toBe(303)
    expect(
      await row(admin.db, `SELECT status, reply FROM admin_request WHERE id = ${String(stale)}`),
    ).toEqual({ status: 'declined', reply: 'Please phone the office' })
  })

  it('bug cr-8-sit8-functional-2 (R60): approving a change that would leave the record with neither a mobile number nor an email is 409 stale and changes nothing', async () => {
    const { admin, assistant, p } = await office()
    const patientLogin = await portalAs(d1(), 'patient', admin)
    // Sent while the record also had an email; the office cleared the email meanwhile.
    await admin.db
      .prepare("UPDATE patient SET email = 'sample@example.com' WHERE id = ?1")
      .bind(p)
      .run()
    const rid = await detailChange(admin, patientLogin.loginId, p, [
      { field: 'tel', old: '+989120000061', new: '' },
    ])
    await admin.db.prepare('UPDATE patient SET email = NULL WHERE id = ?1').bind(p).run()
    const refused = await assistant.post(`/staff/admin-requests/${String(rid)}/decide/`, {
      decision: 'done',
    })
    expect(refused.statusCode).toBe(409)
    expect(changesVm(assistant).form.problem).toBe('stale')
    expect(await row(admin.db, `SELECT mobile FROM patient WHERE id = ${String(p)}`)).toEqual({
      mobile: '+989120000061',
    })
    expect(
      await row(admin.db, `SELECT status FROM admin_request WHERE id = ${String(rid)}`),
    ).toEqual({ status: 'open' })
  })

  it('bug cr-8-sit8-pen-01: approving a change whose rows map to no column marks it done (303) and changes nothing, never a 500', async () => {
    const { admin, assistant, p } = await office()
    const patientLogin = await portalAs(d1(), 'patient', admin)
    for (const proposed of [[], [{ field: 'number', old: '', new: '2999999' }]]) {
      const rid = await detailChange(admin, patientLogin.loginId, p, proposed)
      const ok = await assistant.post(`/staff/admin-requests/${String(rid)}/decide/`, {
        decision: 'done',
      })
      expect(ok.statusCode).toBe(303)
      expect(
        await row(admin.db, `SELECT status FROM admin_request WHERE id = ${String(rid)}`),
      ).toEqual({ status: 'done' })
    }
    const empty = await admin.db
      .prepare(
        "INSERT INTO admin_request (kind, raised_by, patient_id, created_at) VALUES ('detail_change', ?1, ?2, 1797064200) RETURNING id",
      )
      .bind(patientLogin.loginId, p)
      .first<{ id: number }>()
    expect(
      (
        await assistant.post(`/staff/admin-requests/${String(empty?.id)}/decide/`, {
          decision: 'done',
        })
      ).statusCode,
    ).toBe(303)
    expect(await row(admin.db, `SELECT mobile FROM patient WHERE id = ${String(p)}`)).toEqual({
      mobile: '+989120000061',
    })
  })

  it('P13: a decision while acting as the assistant records both logins', async () => {
    const { admin, assistant, p } = await office()
    const patientLogin = await portalAs(d1(), 'patient', admin)
    const rid = await detailChange(admin, patientLogin.loginId, p, [
      { field: 'city', old: '', new: 'Sample city' },
    ])
    const started = await admin.post('/staff/admin/act/', {
      login: String(assistant.loginId),
      reason: 'Checking the change requests',
    })
    expect(started.statusCode).toBe(303)
    expect(
      (await admin.post(`/staff/admin-requests/${String(rid)}/decide/`, { decision: 'done' }))
        .statusCode,
    ).toBe(303)
    expect(
      await row(
        admin.db,
        "SELECT actor, acting_admin FROM audit WHERE action = 'admin_request_decide'",
      ),
    ).toEqual({ actor: assistant.loginId, acting_admin: admin.loginId })
    expect(
      await row(
        admin.db,
        `SELECT author, acting_admin FROM admin_request_event WHERE request_id = ${String(rid)} AND action = 'done'`,
      ),
    ).toEqual({ author: assistant.loginId, acting_admin: admin.loginId })
  })
})
