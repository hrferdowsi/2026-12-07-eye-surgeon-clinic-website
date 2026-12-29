// cr-11-T45: deleting a patient's information, the sealed records and the requests that ask for a
// deletion, through the fetch handler on local D1 (R103, BA-104; openapi.yaml
// /{plang}/staff/admin/patients/{pid}/erase/, /staff/admin/sealed/, /{plang}/portal/erase/ and the
// `erase` mark of /{plang}/staff/admin-requests/). The batch itself is erase.test.ts. Test data
// only: names marked Sample, example.com emails, 0912 000 00xx phones.
import type {
  AdminEraseVM,
  AdminSealedRecordVM,
  AdminSealedVM,
  PortalDetailsVM,
  StaffAdminRequestsVM,
} from '@clinic/shared/core'
import { describe, expect, it } from 'vitest'
import { row, rows } from './helpers/forms.js'
import { insertPatient, link, NOW, portalAs } from './helpers/portal.js'
import { staffWorker } from './helpers/staff.js'
import { useLocalD1, type Rendered, type TestWorker } from './helpers/worker.js'

const d1 = useLocalD1()

const PHONE = '+989120000041'
const DAY = 86_400
const NUMBER = '3800001'

const model = <T>(calls: Rendered[], name: string): T => {
  const found = calls.filter((c) => c.name === name).at(-1)
  if (found === undefined) throw new Error(`nothing rendered with ${name}`)
  return found.vm as T
}

const insert = async (t: TestWorker, sql: string, ...values: (string | number | null)[]) => {
  const made = await t.db
    .prepare(sql)
    .bind(...values)
    .run()
  return made.meta.last_row_id
}

let visits = 0
const visit = (t: TestWorker, patient: number | null, at: number, state: string | null) => {
  visits += 1
  const tag = String(visits).padStart(18, '0')
  return insert(
    t,
    `INSERT INTO booking (reference, view_key, starts_at, ends_at, name, first_name, last_name,
       phone, is_child, reason, lang, source, created_at, patient_id, visit_state, arrived_at, doctor_id)
     VALUES (?1, ?2, ?3, ?3 + 900, 'Sample Erase', 'Sample', 'Erase', ?4, 0, 'other', 'fa', 'web',
       ?5, ?6, ?7, ?8, 1)`,
    String(10_000_000 + visits),
    `view-${tag}`,
    at,
    PHONE,
    NOW,
    patient,
    state,
    state === null ? null : at,
  )
}

/** A record with a past seen visit, an upcoming one, a note, its own login, and a relative's
 *  unlinked booking with the same phone. */
async function seed() {
  const admin = await portalAs(d1(), 'admin')
  const patient = await insertPatient(admin.db, {
    number: NUMBER,
    first: 'Sample',
    last: 'Erase',
    key: 'sampleerase',
    mobile: PHONE,
    email: 'erase.sample@example.com',
  })
  const person = await portalAs(d1(), 'patient', admin)
  await link(admin.db, person.loginId, patient)
  const past = await visit(admin, patient, NOW - 3 * DAY, 'seen')
  const upcoming = await visit(admin, patient, NOW + 3 * DAY, null)
  const relative = await visit(admin, null, NOW + 4 * DAY, null)
  await insert(
    admin,
    `INSERT INTO note (patient_id, kind, text, author, created_at)
     VALUES (?1, 'general', 'Sample note', ?2, ?3)`,
    patient,
    admin.loginId,
    NOW,
  )
  return { admin, person, patient, past, upcoming, relative }
}

const erasePath = (pid: number) => `/staff/admin/patients/${String(pid)}/erase/`
const sealedPath = (pid: number) => `/staff/admin/sealed/${String(pid)}/`
const FULL = { asked_by: 'desk', checked: 'yes', patient_no: NUMBER }
const marked = (t: TestWorker, patient: number) =>
  row<{ deleted_at: number | null; sealed_at: number | null }>(
    t.db,
    `SELECT deleted_at, sealed_at FROM patient WHERE id = ${String(patient)}`,
  )
const linesOf = async (t: TestWorker, action: string) =>
  (await rows(t.db, `SELECT * FROM audit WHERE action = '${action}'`)).length

describe('cr-11-T45: the page of a deletion (R103, BA-104)', () => {
  it('BA-104: shows what goes and what stays, the visit it cancels, the login, and the unlinked rows with the same phone', async () => {
    const { admin, person, patient, upcoming, relative } = await seed()
    expect((await admin.get(erasePath(patient))).statusCode).toBe(200)
    const view = model<AdminEraseVM>(admin.calls, 'admin.erase')
    expect(view).toMatchObject({
      patient: { id: patient, number: NUMBER },
      scope: 'sealed',
      goes: {
        fields: ['tel', 'email'],
        requests: 0,
        logins: [{ signIn: person.signIn, deleted: true }],
      },
      stays: { visits: 1, notes: 1, messages: 0, payments: 0, pathway: 0 },
      request: null,
      form: { errors: [], problem: null },
    })
    expect(view.goes.upcoming.map((v) => v.bookingId)).toEqual([upcoming])
    expect(view.also.map((r) => r.value)).toEqual([`booking:${String(relative)}`])
  })

  it('R103: the way it was asked, the identity tick and the record’s own number are each required; nothing changes without them', async () => {
    const { admin, patient, relative } = await seed()
    for (const [body, field, code] of [
      [{ checked: 'yes', patient_no: NUMBER }, 'asked_by', 'required'],
      [{ ...FULL, asked_by: 'letter' }, 'asked_by', 'required'],
      [{ asked_by: 'desk', patient_no: NUMBER }, 'checked', 'required'],
      [{ asked_by: 'desk', checked: 'yes' }, 'patient_no', 'required'],
      [{ ...FULL, patient_no: '3800002' }, 'patient_no', 'invalid'],
      [{ ...FULL, request: '999' }, 'request', 'invalid'],
    ] as const) {
      const answer = await admin.post(erasePath(patient), {
        ...body,
        also: `booking:${String(relative)}`,
      })
      expect(answer.statusCode, field).toBe(422)
      expect(model<AdminEraseVM>(admin.calls, 'admin.erase').form.errors).toEqual([{ field, code }])
    }
    // A row the page did not list.
    const other = await admin.post(erasePath(patient), { ...FULL, also: 'booking:999999' })
    expect(other.statusCode).toBe(404)
    expect(await marked(admin, patient)).toEqual({ deleted_at: null, sealed_at: null })
    expect(await linesOf(admin, 'patient_erase')).toBe(0)
  })

  it('BA-104: deletes and seals in one go, says so once, and a second submit is 409; the history tells how it was asked', async () => {
    const { admin, patient, relative } = await seed()
    const done = await admin.post(erasePath(patient), {
      ...FULL,
      patient_no: '۳۸۰۰۰۰۱',
      also: `booking:${String(relative)}`,
    })
    expect(done.statusCode).toBe(303)
    expect(done.headers.location).toBe('/staff/admin/')
    expect(await marked(admin, patient)).toEqual({ deleted_at: NOW, sealed_at: NOW })
    await admin.get('/staff/admin/')
    expect(model<{ chrome: { notice: string } }>(admin.calls, 'admin.home').chrome.notice).toBe(
      'erased',
    )

    const again = await admin.post(erasePath(patient), FULL)
    expect(again.statusCode).toBe(409)
    expect(model<AdminEraseVM>(admin.calls, 'admin.erase')).toMatchObject({
      patient: { number: NUMBER, first: '', last: '' },
      form: { problem: 'already' },
    })
    expect((await admin.get(erasePath(patient))).statusCode).toBe(404)
    expect((await admin.get(`/staff/patients/${String(patient)}/details/`)).statusCode).toBe(404)

    await admin.get('/staff/admin/audit/')
    const lines = model<{ rows: { action: string; fields: string[] }[] }>(
      admin.calls,
      'admin.audit',
    )
    expect(lines.rows.filter((l) => l.action === 'patient_erase').map((l) => l.fields)).toEqual([
      ['asked_by=desk'],
    ])
  })
})

describe('cr-11-T45: sealed records (R103, BA-104)', () => {
  it('BA-104: the list and the record open for the admin, each opening audited, with visits and notes and no contact detail', async () => {
    const { admin, patient, past, upcoming } = await seed()
    expect((await admin.get(sealedPath(patient))).statusCode).toBe(404)
    expect((await admin.post(erasePath(patient), FULL)).statusCode).toBe(303)

    expect((await admin.get('/staff/admin/sealed/')).statusCode).toBe(200)
    expect(model<AdminSealedVM>(admin.calls, 'admin.sealed')).toMatchObject({
      page: 1,
      pages: 1,
      rows: [{ id: patient, number: NUMBER, first: 'Sample', last: 'Erase' }],
    })
    expect((await admin.get('/staff/admin/sealed/page/2/')).statusCode).toBe(404)
    expect(await linesOf(admin, 'sealed_open')).toBe(0)

    for (const n of [1, 2]) {
      expect((await admin.get(sealedPath(patient))).statusCode).toBe(200)
      expect(await linesOf(admin, 'sealed_open')).toBe(n)
    }
    const view = model<AdminSealedRecordVM>(admin.calls, 'admin.sealedRecord')
    expect(view).toMatchObject({
      person: { id: patient, number: NUMBER },
      mayDelete: false,
      notes: [{ text: 'Sample note', can: { edit: false, withdraw: false, share: false } }],
    })
    expect(view.visits.map((v) => v.booking.id).sort()).toEqual([past, upcoming].sort())
    expect(view.visits.every((v) => !v.can.payment && !v.can.fee && !v.can.state)).toBe(true)
    const shown = JSON.stringify({ ...view, chrome: null })
    expect(shown).not.toContain(PHONE)
    expect(shown).not.toContain('erase.sample@example.com')
  })

  it('R103: the medical part is refused while the switch is off, and goes when it is on', async () => {
    const { admin, patient } = await seed()
    expect((await admin.post(erasePath(patient), FULL)).statusCode).toBe(303)
    const body = { sure: 'yes', patient_no: NUMBER }
    expect((await admin.post(sealedPath(patient), body)).statusCode).toBe(403)
    expect(await rows(admin.db, 'SELECT id FROM note')).toHaveLength(1)

    const on = await staffWorker(d1(), {
      keepDb: true,
      configure: (c) => ({
        ...c,
        portal: { ...c.portal, medical_records_may_be_deleted: true },
      }),
    })
    const later = await portalAs(d1(), 'admin', on)
    const refused = await later.post(sealedPath(patient), { patient_no: '3800002' })
    expect(refused.statusCode).toBe(422)
    expect(model<AdminSealedRecordVM>(later.calls, 'admin.sealedRecord').form.errors).toEqual([
      { field: 'sure', code: 'required' },
      { field: 'patient_no', code: 'invalid' },
    ])
    const done = await later.post(sealedPath(patient), body)
    expect(done.statusCode).toBe(303)
    expect(done.headers.location).toBe('/staff/admin/sealed/')
    expect(await rows(later.db, 'SELECT id FROM note')).toHaveLength(0)
    expect((await later.get(sealedPath(patient))).statusCode).toBe(404)
  })
})

describe('cr-11-T45: the requests that ask for a deletion (R103, R81)', () => {
  const requests = (t: TestWorker) =>
    rows(t.db, 'SELECT kind, erase, status, patient_id FROM admin_request ORDER BY id')

  it('a patient asks for the open record: one request, nothing deleted, one open at a time; the admin’s deletion answers it', async () => {
    const { admin, person, patient } = await seed()
    expect((await person.post('/portal/erase/', {})).statusCode).toBe(422)
    expect(await requests(admin)).toEqual([])
    await person.get('/portal/details/')
    expect(model<PortalDetailsVM>(person.calls, 'portal.details').eraseWaiting).toBe(false)

    const asked = await person.post('/portal/erase/', { sure: 'yes' })
    expect(asked.statusCode).toBe(303)
    expect(asked.headers.location).toBe('/portal/details/')
    await person.get('/portal/details/')
    expect(model<PortalDetailsVM>(person.calls, 'portal.details')).toMatchObject({
      eraseWaiting: true,
      chrome: { notice: 'erase_asked' },
    })
    expect((await person.post('/portal/erase/', { sure: 'yes' })).statusCode).toBe(409)
    expect(await requests(admin)).toEqual([
      { kind: 'delete', erase: 1, status: 'open', patient_id: patient },
    ])
    expect((await marked(admin, patient))?.deleted_at).toBeNull()
    expect((await person.get('/portal/erase/')).headers.location).toBe('/portal/details/')

    await admin.get(erasePath(patient))
    const request = model<AdminEraseVM>(admin.calls, 'admin.erase').request
    expect(request).toMatchObject({ kind: 'delete', erase: true })
    const done = await admin.post(erasePath(patient), {
      ...FULL,
      asked_by: 'portal',
      request: String(request?.id),
    })
    expect(done.statusCode).toBe(303)
    expect((await requests(admin)).map((r) => (r as { status: string }).status)).toEqual(['done'])
  })

  it('an assistant marks a delete request; the mark counts with no other kind', async () => {
    const { admin, patient } = await seed()
    const assistant = await portalAs(d1(), 'assistant', admin)
    for (const kind of ['delete', 'archive']) {
      const answer = await assistant.post('/staff/admin-requests/', {
        kind,
        patient: String(patient),
        erase: 'on',
        reason: 'Sample reason',
      })
      expect(answer.statusCode).toBe(303)
    }
    expect(await requests(admin)).toEqual([
      { kind: 'delete', erase: 1, status: 'open', patient_id: patient },
      { kind: 'archive', erase: 0, status: 'open', patient_id: patient },
    ])
    await admin.get('/staff/admin-requests/')
    const items = model<StaffAdminRequestsVM>(admin.calls, 'staffPortal.adminRequests').items
    expect(items.map((r) => [r.kind, r.erase]).sort()).toEqual([
      ['archive', false],
      ['delete', true],
    ])
  })
})
