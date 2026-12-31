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
import { postErase } from './helpers/erase.js'
import { row, rows } from './helpers/forms.js'
import { insertPatient, link, NOW, portalAs } from './helpers/portal.js'
import { staffWorker } from './helpers/staff.js'
import { useLocalD1, type Rendered, type TestWorker } from './helpers/worker.js'

const d1 = useLocalD1()

const PHONE = '+989120000041'
const DAY = 86_400
const NUMBER = '3800001'

const model = (calls: Rendered[], name: string): unknown => {
  const found = calls.filter((c) => c.name === name).at(-1)
  if (found === undefined) throw new Error(`nothing rendered with ${name}`)
  return found.vm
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
    const view = model(admin.calls, 'admin.erase') as AdminEraseVM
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
      const answer = await postErase(admin, erasePath(patient), {
        ...body,
        also: `booking:${String(relative)}`,
      })
      expect(answer.statusCode, field).toBe(422)
      expect((model(admin.calls, 'admin.erase') as AdminEraseVM).form.errors).toEqual([
        { field, code },
      ])
    }
    // A row the page did not list.
    const other = await postErase(admin, erasePath(patient), { ...FULL, also: 'booking:999999' })
    expect(other.statusCode).toBe(404)
    expect(await marked(admin, patient)).toEqual({ deleted_at: null, sealed_at: null })
    expect(await linesOf(admin, 'patient_erase')).toBe(0)
  })

  it('BA-104: deletes and seals in one go, says so once, and a second submit is 409; the history tells how it was asked', async () => {
    const { admin, patient, relative } = await seed()
    const done = await postErase(admin, erasePath(patient), {
      ...FULL,
      patient_no: '۳۸۰۰۰۰۱',
      also: `booking:${String(relative)}`,
    })
    expect(done.statusCode).toBe(303)
    expect(done.headers.location).toBe('/staff/admin/')
    expect(await marked(admin, patient)).toEqual({ deleted_at: NOW, sealed_at: NOW })
    await admin.get('/staff/admin/')
    expect(model(admin.calls, 'admin.home')).toMatchObject({ chrome: { notice: 'erased' } })

    const again = await postErase(admin, erasePath(patient), FULL)
    expect(again.statusCode).toBe(409)
    expect(model(admin.calls, 'admin.erase') as AdminEraseVM).toMatchObject({
      patient: { number: NUMBER, first: '', last: '' },
      form: { problem: 'already' },
    })
    expect((await admin.get(erasePath(patient))).statusCode).toBe(404)
    expect((await admin.get(`/staff/patients/${String(patient)}/details/`)).statusCode).toBe(404)

    // How it was asked is kept with the deletion.
    expect(await rows(admin.db, 'SELECT asked_by FROM patient_erasure')).toEqual([
      { asked_by: 'desk' },
    ])
  })
})

describe('cr-11-T45: sealed records (R103, BA-104)', () => {
  it('BA-104: the list and the record open for the admin, each opening audited, with visits and notes and no contact detail', async () => {
    const { admin, patient, past, upcoming } = await seed()
    expect((await admin.get(sealedPath(patient))).statusCode).toBe(404)
    expect((await postErase(admin, erasePath(patient), FULL)).statusCode).toBe(303)

    expect((await admin.get('/staff/admin/sealed/')).statusCode).toBe(200)
    expect(model(admin.calls, 'admin.sealed') as AdminSealedVM).toMatchObject({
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
    const view = model(admin.calls, 'admin.sealedRecord') as AdminSealedRecordVM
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
    expect((await postErase(admin, erasePath(patient), FULL)).statusCode).toBe(303)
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
    expect((model(later.calls, 'admin.sealedRecord') as AdminSealedRecordVM).form.errors).toEqual([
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
    for (const body of [{}, { sure: 'no' }, { sure: '' }] as Record<string, string>[]) {
      expect((await person.post('/portal/erase/', body)).statusCode).toBe(422)
      expect(model(person.calls, 'portal.details') as PortalDetailsVM).toMatchObject({
        eraseWaiting: false,
        eraseDeclined: null,
      })
    }
    expect(await requests(admin)).toEqual([])
    expect(await rows(admin.db, 'SELECT id FROM admin_request_event')).toEqual([])
    expect(await linesOf(admin, 'admin_request_raise')).toBe(0)
    await person.get('/portal/details/')
    expect((model(person.calls, 'portal.details') as PortalDetailsVM).eraseWaiting).toBe(false)

    const asked = await person.post('/portal/erase/', { sure: 'yes' })
    expect(asked.statusCode).toBe(303)
    expect(asked.headers.location).toBe('/portal/details/')
    await person.get('/portal/details/')
    expect(model(person.calls, 'portal.details') as PortalDetailsVM).toMatchObject({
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
    const request = (model(admin.calls, 'admin.erase') as AdminEraseVM).request
    expect(request).toMatchObject({ kind: 'delete', erase: true })
    const done = await postErase(admin, erasePath(patient), {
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
    const items = (model(admin.calls, 'staffPortal.adminRequests') as StaffAdminRequestsVM).items
    expect(items.map((r) => [r.kind, r.erase]).sort()).toEqual([
      ['archive', false],
      ['delete', true],
    ])
  })
})

/** A record with a request to erase it from the patient and a second one from an assistant, both
 *  open. */
async function twoRequests() {
  const s = await seed()
  const assistant = await portalAs(d1(), 'assistant', s.admin)
  expect((await s.person.post('/portal/erase/', { sure: 'yes' })).statusCode).toBe(303)
  const raised = await assistant.post('/staff/admin-requests/', {
    kind: 'delete',
    patient: String(s.patient),
    erase: 'on',
    reason: 'Sample reason',
  })
  expect(raised.statusCode).toBe(303)
  const ids = (
    await rows(s.admin.db, 'SELECT id FROM admin_request WHERE erase = 1 ORDER BY id')
  ).map((r) => (r as { id: number }).id)
  const [first = 0, second = 0] = ids
  const doctor = await portalAs(d1(), 'doctor', s.admin)
  return { ...s, assistant, doctor, first, second }
}

const decidePath = (rid: number) => `/staff/admin-requests/${String(rid)}/decide/`
const everything = async (t: TestWorker) =>
  JSON.stringify(
    await Promise.all(
      ['patient', 'booking', 'admin_request', 'admin_request_event', 'patient_erasure'].map(
        (name) => rows(t.db, `SELECT * FROM ${name}`),
      ),
    ),
  )
const statuses = async (t: TestWorker) =>
  (await rows(t.db, 'SELECT status FROM admin_request ORDER BY id')).map(
    (r) => (r as { status: string }).status,
  )

describe('cr-11-T45: what answers a request to erase (R103; contract 1.27.8)', () => {
  it('done on the request list is refused for each open one, and nothing changes', async () => {
    const { admin, first, second } = await twoRequests()
    const before = await everything(admin)
    for (const rid of [first, second]) {
      const answer = await admin.post(decidePath(rid), { decision: 'done', reply: 'Sample reply' })
      expect(answer.statusCode).toBe(422)
      expect(
        (model(admin.calls, 'staffPortal.adminRequests') as StaffAdminRequestsVM).form,
      ).toEqual(
        expect.objectContaining({
          errors: [{ field: 'decision', code: 'invalid' }],
          values: { decision: 'done', reply: 'Sample reply', request: String(rid) },
        }),
      )
    }
    expect(await everything(admin)).toBe(before)
    expect(await linesOf(admin, 'admin_request_decide')).toBe(0)
  })

  it('a doctor and an assistant may neither decide such a request nor erase the record', async () => {
    const { admin, assistant, doctor, patient, first } = await twoRequests()
    const before = await everything(admin)
    for (const who of [assistant, doctor]) {
      for (const decision of ['done', 'declined']) {
        const answer = await who.post(decidePath(first), { decision, reply: 'Sample reply' })
        expect(answer.statusCode).toBe(403)
      }
      expect((await who.post(erasePath(patient), { ...FULL })).statusCode).toBe(403)
      expect((await who.post('/portal/erase/', { sure: 'yes' })).statusCode).toBe(403)
    }
    // A doctor raises no request to delete at all.
    const raised = await doctor.post('/staff/admin-requests/', {
      kind: 'delete',
      patient: String(patient),
      erase: 'on',
      reason: 'Sample reason',
    })
    expect(raised.statusCode).toBe(403)
    expect(await everything(admin)).toBe(before)
  })

  it('the patient sees the last declined request with its reason, and only while none is open', async () => {
    const { admin, person, first, second } = await twoRequests()
    const details = async () => {
      await person.get('/portal/details/')
      return model(person.calls, 'portal.details') as PortalDetailsVM
    }
    const decline = async (rid: number, reply: string) => {
      const answer = await admin.post(decidePath(rid), { decision: 'declined', reply })
      expect(answer.statusCode).toBe(303)
    }
    await decline(first, 'Sample first reason')
    // The second one is still open: the patient is told that the office has it.
    expect(await details()).toMatchObject({ eraseWaiting: true, eraseDeclined: null })
    await decline(second, 'Sample second reason')
    expect(await details()).toMatchObject({
      eraseWaiting: false,
      eraseDeclined: { at: expect.any(String) as string, reply: 'Sample second reason' },
    })
    // A new request takes its place.
    expect((await person.post('/portal/erase/', { sure: 'yes' })).statusCode).toBe(303)
    expect(await details()).toMatchObject({ eraseWaiting: true, eraseDeclined: null })
  })

  it('erasing the record marks every open request to erase it done, whichever one is cited, and no other', async () => {
    const { admin, patient, second } = await twoRequests()
    const other = await insertPatient(admin.db, {
      number: '3800009',
      first: 'Sample',
      last: 'Other',
      key: 'sampleother',
    })
    // A plain delete request for this record, and an erase request for another one.
    for (const [kind, id, erase] of [
      ['delete', patient, ''],
      ['delete', other, 'on'],
    ] as const) {
      await admin.post('/staff/admin-requests/', {
        kind,
        patient: String(id),
        erase,
        reason: 'Sample reason',
      })
    }
    expect(await statuses(admin)).toEqual(['open', 'open', 'open', 'open'])
    const done = await postErase(admin, erasePath(patient), { ...FULL, request: String(second) })
    expect(done.statusCode).toBe(303)
    expect(await statuses(admin)).toEqual(['done', 'done', 'declined', 'open'])
    expect(
      await rows(
        admin.db,
        "SELECT action FROM admin_request_event WHERE action <> 'raised' ORDER BY request_id",
      ),
    ).toEqual([{ action: 'done' }, { action: 'done' }, { action: 'declined' }])
  })

  it('a cited request that is closed or about another record is refused, and nothing changes', async () => {
    const { admin, patient, first } = await twoRequests()
    await admin.post(decidePath(first), { decision: 'declined', reply: 'Sample reason' })
    const before = await everything(admin)
    const answer = await postErase(admin, erasePath(patient), { ...FULL, request: String(first) })
    expect(answer.statusCode).toBe(422)
    expect((model(admin.calls, 'admin.erase') as AdminEraseVM).form.errors).toEqual([
      { field: 'request', code: 'invalid' },
    ])
    expect(await everything(admin)).toBe(before)
  })
})

describe('cr-11-T45: one rule for a medical record (R103)', () => {
  const note = `INSERT INTO note (patient_id, kind, text, author, created_at)
     VALUES (?1, 'general', 'Sample note', ?2, ?3)`
  const message = `INSERT INTO patient_message (patient_id, author, text, created_at)
     VALUES (?1, ?2, 'Sample message', ?3)`

  const stage = `INSERT INTO pathway_event (patient_id, stage, author, at)
     VALUES (?1, 'consultation', ?2, ?3)`
  const checkUp = `INSERT INTO follow_up (patient_id, kind, due_on, created_by, created_at)
     VALUES (?1, 'requested', '2027-03-15', ?2, ?3)`

  it('the page and the erasure agree for a record with nothing medical and with each medical part', async () => {
    const admin = await portalAs(d1(), 'admin')
    const parts: [string, string, ((id: number) => Promise<unknown>) | null][] = [
      ['nothing', 'all', null],
      ['a visit not attended', 'all', (id) => visit(admin, id, NOW - DAY, null)],
      ['an attended visit', 'sealed', (id) => visit(admin, id, NOW - 2 * DAY, 'seen')],
      ['a note', 'sealed', (id) => insert(admin, note, id, admin.loginId, NOW)],
      ['a message', 'sealed', (id) => insert(admin, message, id, admin.loginId, NOW)],
      ['a stage of the pathway', 'sealed', (id) => insert(admin, stage, id, admin.loginId, NOW)],
      ['a check-up', 'sealed', (id) => insert(admin, checkUp, id, admin.loginId, NOW)],
    ]
    for (const [index, [what, scope, add]] of parts.entries()) {
      const number = String(3_810_000 + index)
      const id = await insertPatient(admin.db, {
        number,
        first: 'Sample',
        last: 'Rule',
        key: 'samplerule',
      })
      await add?.(id)
      await admin.get(erasePath(id))
      expect((model(admin.calls, 'admin.erase') as AdminEraseVM).scope, what).toBe(scope)
      const done = await postErase(admin, erasePath(id), { ...FULL, patient_no: number })
      expect(done.statusCode, what).toBe(303)
      expect(
        await row(admin.db, `SELECT scope FROM patient_erasure WHERE patient_id = ${String(id)}`),
        what,
      ).toEqual({ scope })
    }
  })
})
