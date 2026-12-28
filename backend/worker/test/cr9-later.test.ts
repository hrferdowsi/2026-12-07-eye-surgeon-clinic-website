// cr-9-T3 (cr-9-7): the cr-8 suggestions left for "Later" (contract 1.20.0), one describe per
// item, through the fetch handler on local D1. FIXED_NOW is 2026-12-12 12:00 Tehran. Test data
// only: names marked نمونه or Sample, 0912 000 00xx phones, example.com emails.
import type {
  AdminMergeVM,
  PortalAddPersonVM,
  PortalBookVM,
  PortalHomeVM,
  StaffAdminRequestsVM,
  StaffDayVM,
  StaffFollowUpsVM,
  StaffMessagesVM,
  StaffRecordVM,
  StaffThreadVM,
} from '@clinic/shared/core'
import { BODIES, PHONES } from '@clinic/shared/fixtures'
import { describe, expect, it } from 'vitest'
import { isPortalPath } from '../src/access.js'
import type { RouteTable } from '../src/http/routes.js'
import { count, post, row, rows } from './helpers/forms.js'
import { insertPatient, link, NOW, portalAs, vm } from './helpers/portal.js'
import { bookingRow } from './helpers/rows.js'
import { insertBooking, staffVm, tehran } from './helpers/staff.js'
import { useLocalD1, type TestWorker } from './helpers/worker.js'

const d1 = useLocalD1()

type Session = Awaited<ReturnType<typeof portalAs>>

function last(t: TestWorker, name: string): unknown {
  const found = t.calls.filter((c) => c.name === name).at(-1)
  if (found === undefined) throw new Error(`nothing rendered with ${name}`)
  return found.vm
}

let numbers = 0
async function record(t: TestWorker, first = 'سارا', lastName = 'نمونه'): Promise<number> {
  numbers += 1
  return insertPatient(t.db, {
    number: String(2_930_000 + numbers),
    first,
    last: lastName,
    key: `${first}${lastName}${String(numbers)}`,
    mobile: PHONES.mobile,
  })
}
const numberOf = async (t: TestWorker, id: number): Promise<string> =>
  (
    await row<{ number: string }>(
      t.db,
      `SELECT number FROM issued_number WHERE patient_id = ${String(id)}`,
    )
  )?.number ?? ''

async function office() {
  const admin = await portalAs(d1(), 'admin')
  const assistant = await portalAs(d1(), 'assistant', admin)
  const doctor = await portalAs(d1(), 'doctor', admin)
  const p = await record(admin)
  return { admin, assistant, doctor, p }
}

/** `SELECT count(*)` of a table, with a condition of the test's own. */
const total = async (t: TestWorker, table: string, where = '1') =>
  (await row<{ n: number }>(t.db, `SELECT count(*) AS n FROM ${table} WHERE ${where}`))?.n

const talkBody = (t: TestWorker) => {
  const body = (last(t, 'staffPortal.record') as StaffRecordVM).body
  if (body.section !== 'talk') throw new Error(`section ${body.section}`)
  return body
}

/** A request to the admin of `kind` on `patient`, raised by the assistant; its id. */
async function request(assistant: Session, kind: string, patient: number): Promise<number> {
  const res = await assistant.post('/staff/admin-requests/', {
    kind,
    patient: String(patient),
    reason: 'Sample reason',
  })
  expect(res.statusCode).toBe(303)
  return (
    (await row<{ id: number }>(assistant.db, 'SELECT max(id) AS id FROM admin_request'))?.id ?? 0
  )
}
const statusOf = async (t: TestWorker, id: number) =>
  (await row<{ status: string }>(t.db, `SELECT status FROM admin_request WHERE id = ${String(id)}`))
    ?.status
const archivedAt = async (t: TestWorker, id: number) =>
  (
    await row<{ archived_at: number | null }>(
      t.db,
      `SELECT archived_at FROM patient WHERE id = ${String(id)}`,
    )
  )?.archived_at

describe('1: merge compare (cr-8-accessibility-p1-3, cr-8-sit11-accessibility-2)', () => {
  it('an empty, malformed, unknown or deleted number is the choose step again (422) with what was typed and one error per bad field', async () => {
    const { admin, p } = await office()
    const gone = await record(admin)
    const goneNumber = await numberOf(admin, gone)
    await admin.db
      .prepare('UPDATE patient SET deleted_at = 1, archived_at = 1 WHERE id = ?1')
      .bind(gone)
      .run()
    const cases = [
      { keep: '', other: '', errors: ['required', 'required'] },
      { keep: 'abc', other: '', errors: ['invalid', 'required'] },
      { keep: await numberOf(admin, p), other: '9999999', errors: [null, 'invalid'] },
      { keep: goneNumber, other: await numberOf(admin, p), errors: ['invalid', null] },
    ]
    for (const c of cases) {
      const res = await admin.post('/en/staff/admin/merge/compare/', {
        keep: c.keep,
        other: c.other,
      })
      expect(res.statusCode, c.keep).toBe(422)
      const page = last(admin, 'admin.merge') as AdminMergeVM
      expect(page).toMatchObject({ step: 'choose', keep: null, other: null })
      expect(page.form.values).toEqual({ keep: c.keep, other: c.other })
      expect(page.form.errors).toEqual(
        (['keep', 'other'] as const).flatMap((field, i) =>
          c.errors[i] === null ? [] : [{ field, code: c.errors[i] }],
        ),
      )
    }
  })
})

describe('2: a refused thread reply (cr-8-accessibility-p1-5)', () => {
  it('a blank reply in a thread is 422 on that thread with the text and the error, not the list', async () => {
    const { assistant, doctor } = await office()
    await doctor.post('/staff/messages/', { to: 'all', text: 'Sample to all' })
    const tid = (await row<{ id: number }>(doctor.db, 'SELECT id FROM staff_message'))?.id ?? 0
    const res = await assistant.post('/staff/messages/', { thread: String(tid), text: '   ' })
    expect(res.statusCode).toBe(422)
    expect(assistant.calls.at(-1)?.name).toBe('staffPortal.thread')
    const page = last(assistant, 'staffPortal.thread') as StaffThreadVM
    expect(page.messages.map((m) => m.text)).toEqual(['Sample to all'])
    expect(page.form.values).toEqual({ text: '' })
    expect(page.form.errors).toEqual([{ field: 'text', code: 'required' }])
    expect(await total(doctor, 'staff_message')).toBe(1)
  })
})

describe('3 and 4: a request on archive and restore (cr-8-sit11-pen-01, -functional-2)', () => {
  const op = (t: Session, pid: number, name: string, more: Record<string, string> = {}) =>
    t.post(`/staff/admin/patients/${String(pid)}/${name}/`, {
      sure: 'yes',
      reason: 'Sample reason',
      ...more,
    })

  it('restore with a request is 422 and writes nothing: a live record’s open archive request stays open', async () => {
    const { admin, assistant, p } = await office()
    const req = await request(assistant, 'archive', p)
    const res = await op(admin, p, 'restore', { request: String(req) })
    expect(res.statusCode).toBe(422)
    const body = (last(admin, 'staffPortal.record') as StaffRecordVM).body
    expect(body.section === 'details' ? body.form.errors : []).toEqual([
      { field: 'request', code: 'invalid' },
    ])
    expect(body.section === 'details' ? body.form.values : {}).toMatchObject({
      op: 'restore',
      reason: 'Sample reason',
      request: String(req),
    })
    expect(await statusOf(admin, req)).toBe('open')
    expect(await total(admin, 'record_action')).toBe(0)
  })

  it('a restore never closes an archive request: citing one on an archived record changes nothing; without it, it stays open', async () => {
    const { admin, assistant, p } = await office()
    const req = await request(assistant, 'archive', p)
    expect((await op(admin, p, 'archive')).statusCode).toBe(303)
    expect((await op(admin, p, 'restore', { request: String(req) })).statusCode).toBe(422)
    expect(await archivedAt(admin, p)).toBe(NOW)
    expect((await op(admin, p, 'restore')).statusCode).toBe(303)
    expect(await statusOf(admin, req)).toBe('open')
  })

  it('a 409 writes nothing at all, the cited request included (an archive of an archived record in the same second)', async () => {
    const { admin, assistant, p } = await office()
    const req = await request(assistant, 'archive', p)
    expect((await op(admin, p, 'archive')).statusCode).toBe(303)
    const before = await total(admin, 'admin_request_event')
    expect((await op(admin, p, 'archive', { request: String(req) })).statusCode).toBe(409)
    expect(await statusOf(admin, req)).toBe('open')
    expect(await total(admin, 'admin_request_event')).toBe(before)
  })

  it('archive and delete still mark their own request done, with its event', async () => {
    const { admin, assistant, p } = await office()
    const other = await record(admin)
    const a = await request(assistant, 'archive', p)
    const del = await request(assistant, 'delete', other)
    expect((await op(admin, p, 'archive', { request: String(a) })).statusCode).toBe(303)
    expect((await op(admin, other, 'delete', { request: String(del) })).statusCode).toBe(303)
    expect([await statusOf(admin, a), await statusOf(admin, del)]).toEqual(['done', 'done'])
    expect(await total(admin, 'admin_request_event', "action = 'done'")).toBe(2)
  })
})

describe('5: the method check comes first (cr-8-functional-p1-02)', () => {
  it('on every portal route PUT, DELETE, OPTIONS, PATCH and a POST it does not take answer 405 with Allow, signed out and as any role, and nothing else happens', async () => {
    const held: { table: RouteTable | null } = { table: null }
    const { staffWorker } = await import('./helpers/staff.js')
    const t = await staffWorker(d1(), {
      extend: (routes) => {
        held.table = routes
      },
    })
    const people = [
      await portalAs(d1(), 'assistant', t),
      await portalAs(d1(), 'doctor', t),
      await portalAs(d1(), 'admin', t),
      await portalAs(d1(), 'patient', t),
    ]
    const table = held.table
    if (table === null) throw new Error('no route table')
    const patterns = [...new Set(table.list().map((r) => r.pattern))].filter((p) =>
      isPortalPath(p.replace(/:[a-z]+/g, '1')),
    )
    for (const path of ['/en/portal/', '/en/staff/', '/en/password/']) {
      expect(patterns).toContain(path)
    }
    const callers = [{}, ...people.map((s) => s.headers)]
    for (const pattern of patterns) {
      const url = pattern.replace(/:[a-z]+/g, '1')
      const takes = table.takes(url)
      const methods = ['PUT', 'DELETE', 'OPTIONS', 'PATCH']
      if (!takes.includes('POST')) methods.push('POST')
      for (const method of methods) {
        for (const headers of callers) {
          const res = await t.app.inject({ method, url, headers })
          expect(res.statusCode, `${method} ${url}`).toBe(405)
          expect(res.headers.allow, `${method} ${url}`).toBe(
            takes.includes('GET')
              ? takes.includes('POST')
                ? 'GET, HEAD, POST'
                : 'GET, HEAD'
              : 'POST',
          )
          expect(res.headers['cache-control']).toBe('no-store')
        }
      }
    }
  }, 120_000)
})

describe('6: the talk section is paged (D43, cr-8-performance-p1-1, DS-92, BA-90)', () => {
  async function long() {
    const o = await office()
    const patient = await portalAs(d1(), 'patient', o.admin)
    await link(o.admin.db, patient.loginId, o.p)
    // 120 lines; line 1 is a staff question, the only reply is the newest line.
    await o.admin.db.batch(
      Array.from({ length: 120 }, (_, i) =>
        o.admin.db
          .prepare(
            `INSERT INTO patient_message (patient_id, author, is_question, text, created_at)
             VALUES (?1, ?2, ?3, ?4, ?5)`,
          )
          .bind(
            o.p,
            i === 119 ? patient.loginId : o.doctor.loginId,
            i === 0 ? 1 : 0,
            `Sample line ${String(i + 1)}`,
            NOW - 1000 + Math.floor(i / 2),
          ),
      ),
    )
    return { ...o, patient, url: `/staff/patients/${String(o.p)}/talk/` }
  }

  it('the newest 50 with `earlier`; the earlier pages reach every line once; HEAD as GET, POST 405, another record’s line 404, a patient no access', async () => {
    const { admin, doctor, patient, url } = await long()
    await doctor.get(url)
    let body = talkBody(doctor)
    expect(body.messages).toHaveLength(50)
    expect(body.older).toBe(false)
    expect(body.earlier).toBe(body.messages[0]?.id)
    const seen = body.messages.map((m) => m.text)
    await admin.db.prepare('UPDATE patient_message SET staff_read_at = NULL').run()
    while (body.earlier != null) {
      const res = await doctor.get(`${url}before/${String(body.earlier)}/`)
      expect(res.statusCode).toBe(200)
      body = talkBody(doctor)
      expect(body.older).toBe(true)
      expect(body.messages.length).toBeLessThanOrEqual(50)
      seen.unshift(...body.messages.map((m) => m.text))
    }
    expect(seen).toEqual(Array.from({ length: 120 }, (_, i) => `Sample line ${String(i + 1)}`))
    // The reply on the newest page answers the question on the oldest one; nothing marked read.
    expect(body.messages[0]).toMatchObject({ isQuestion: true, answered: true })
    expect(await total(admin, 'patient_message', 'staff_read_at IS NOT NULL')).toBe(0)

    const before = `${url}before/${String(seen.length)}/`
    const head = await doctor.app.inject({ method: 'HEAD', url: before, headers: doctor.headers })
    expect([head.statusCode, head.body]).toEqual([200, ''])
    const posted = await doctor.post(before, { text: 'Sample' })
    expect([posted.statusCode, posted.headers.allow]).toEqual([405, 'GET, HEAD'])

    const other = await record(admin)
    const line = talkBody(doctor).messages[0]?.id ?? 0
    expect(
      (await doctor.get(`/staff/patients/${String(other)}/talk/before/${String(line)}/`))
        .statusCode,
    ).toBe(404)
    expect((await doctor.get(`${url}before/999999/`)).statusCode).toBe(404)

    const rendered = patient.calls.length
    const refused = await patient.get(before)
    expect([refused.statusCode, refused.headers.location]).toEqual([303, '/portal/'])
    expect(patient.calls.length).toBe(rendered)
  })

  it('a refused edit of an older line shows it with its form', async () => {
    const { doctor, url } = await long()
    const line = (
      await row<{ id: number }>(
        doctor.db,
        "SELECT id FROM patient_message WHERE text = 'Sample line 3'",
      )
    )?.id
    const res = await doctor.post(`/staff/talk/${String(line)}/edit/`, { text: '  ' })
    expect(res.statusCode).toBe(422)
    expect(talkBody(doctor).messages.map((m) => m.id)).toContain(line)
    expect(url).toContain('/talk/')
  })
})

describe('7: a new record at the desk ends on the day list (cr-8-audience-1-p1-4)', () => {
  it('303 to the booking’s day, `checked_in` on the day, `linked` on another', async () => {
    const { assistant } = await office()
    for (const [i, [slot, notice]] of (
      [
        ['2026-12-12T16:00', 'checked_in'],
        ['2026-12-14T16:00', 'linked'],
      ] as const
    ).entries()) {
      const id = await insertBooking(assistant.db, bookingRow(tehran(slot)))
      const res = await assistant.post(`/staff/bookings/${String(id)}/new-patient/`, {
        first: 'Sample',
        last: ['Desk', 'Counter'][i] ?? '',
        email: `desk${String(i)}@example.com`,
        consent: 'on',
        anyway: 'yes',
      })
      expect(res.statusCode).toBe(303)
      expect(res.headers.location).toBe(`/staff/day/${slot.slice(0, 10)}/`)
      expect(
        await row(assistant.db, 'SELECT notice FROM staff_notice ORDER BY rowid DESC LIMIT 1'),
      ).toEqual({ notice })
    }
  })
})

describe('8: the admin requests count is the admin’s (cr-8-audience-1-p1-6)', () => {
  it('an assistant’s own open request counts for the admin, not for the assistant', async () => {
    const { admin, assistant, p } = await office()
    await request(assistant, 'archive', p)
    const counted = async (t: Session) => {
      await t.get('/staff/admin-requests/')
      return (last(t, 'staffPortal.adminRequests') as StaffAdminRequestsVM).chrome.counts
        ?.adminRequests
    }
    expect([await counted(assistant), await counted(admin)]).toEqual([0, 1])
  })
})

/** A patient login with a self record, operated `date` (which proposes the follow-ups). */
async function operated(o: Awaited<ReturnType<typeof office>>, date = '2026-12-12') {
  const [year = '', month = '', day = ''] = date.split('-')
  const res = await o.doctor.post(`/en/staff/patients/${String(o.p)}/path/`, {
    stage: 'operated',
    year,
    month,
    day,
  })
  expect(res.statusCode).toBe(303)
  const patient = await portalAs(d1(), 'patient', o.admin)
  await link(o.admin.db, patient.loginId, o.p)
  return patient
}

async function freeSlot(patient: Session, p: number, nth = 0): Promise<string> {
  const step = await patient.post('/portal/book/', { who: [String(p)], reason: 'post-op' })
  expect(step.statusCode).toBe(200)
  const free = vm(patient.calls, 'portal.book')
    .weeks.flatMap((w: PortalBookVM['weeks'][number]) => w.days)
    .flatMap((d) => d.slots)
    .filter((s) => s.state === 'free')
  return free[nth]?.value ?? ''
}

async function bookOnline(patient: Session, p: number, nth = 0) {
  return patient.post('/portal/book/confirm/', {
    who: [String(p)],
    reason: 'post-op',
    slot: [await freeSlot(patient, p, nth)],
    form_token: `cr9-later-token-${String(numbers)}-${String((numbers += 1))}`,
  })
}

const followUps = (t: TestWorker, p: number) =>
  rows<{ due_on: string; booking_id: number | null }>(
    t.db,
    `SELECT due_on, booking_id FROM follow_up WHERE patient_id = ${String(p)} ORDER BY due_on`,
  )

describe('9: a portal check-up booking books the follow-up (cr-8-audience-2-p1-2; R94, R95)', () => {
  it('books the earliest open follow-up; the list says booked, the home moves on; each way of cancelling frees it', async () => {
    const o = await office()
    const patient = await operated(o)
    expect((await bookOnline(patient, o.p)).statusCode).toBe(303)
    const booking = (await row<{ id: number }>(o.admin.db, 'SELECT id FROM booking'))?.id ?? 0
    const after = await followUps(o.admin, o.p)
    expect(after.map((f) => f.booking_id)).toEqual([booking, null, null, null])

    await o.assistant.get('/staff/follow-ups/')
    const listed = (last(o.assistant, 'staffPortal.followUps') as StaffFollowUpsVM).items
    expect(listed[0]?.booking?.id).toBe(booking)
    await patient.get('/portal/')
    expect(vm(patient.calls, 'portal.home').nextStep?.dueOn).toBe(after[1]?.due_on)

    // The patient's cancel.
    expect(
      (await patient.post('/portal/visits/cancel/', { booking: String(booking), confirm: 'yes' }))
        .statusCode,
    ).toBe(303)
    expect((await followUps(o.admin, o.p))[0]?.booking_id).toBeNull()

    // The office's cancel.
    expect((await bookOnline(patient, o.p, 1)).statusCode).toBe(303)
    const second = (await followUps(o.admin, o.p))[0]?.booking_id
    expect(second).not.toBeNull()
    expect(
      (await o.assistant.post(`/staff/bookings/${String(second)}/cancel/`, { free: 'open' }))
        .statusCode,
    ).toBe(303)
    expect((await followUps(o.admin, o.p))[0]?.booking_id).toBeNull()

    // The public check page's cancel (reference and phone).
    expect((await bookOnline(patient, o.p, 2)).statusCode).toBe(303)
    const made = await row<{ reference: string }>(
      o.admin.db,
      "SELECT reference FROM booking WHERE status = 'booked'",
    )
    const cancelled = await post(patient.app, '/check/cancel/', {
      ref: made?.reference ?? '',
      tel: PHONES.mobile,
      confirm: 'yes',
    })
    expect(cancelled.statusCode).toBe(200)
    expect((await followUps(o.admin, o.p))[0]?.booking_id).toBeNull()
  })
})

describe('10: a patient author is a person’s name (cr-8-audience-2-p1-5; DS-74)', () => {
  it('the self record’s name, else the record the line is on; never the sign-in number', async () => {
    const o = await office()
    const self = await portalAs(d1(), 'patient', o.admin)
    await link(o.admin.db, self.loginId, await record(o.admin, 'مادر', 'نمونه'))
    await link(o.admin.db, self.loginId, o.p, 'child')
    const guardian = await portalAs(d1(), 'patient', o.admin)
    await link(o.admin.db, guardian.loginId, o.p, 'guardian')
    for (const [who, text] of [
      [self, 'Sample one'],
      [guardian, 'Sample two'],
    ] as const) {
      await who.post('/portal/switch/', { patient: String(o.p), back: 'record' })
      expect((await who.post('/portal/record/reply/', { text })).statusCode).toBe(303)
    }
    const names = ['مادر نمونه', 'سارا نمونه']
    const named = (list: readonly { author: { login: { name: string } } }[]) =>
      list.map((m) => m.author.login.name)
    await o.doctor.get('/staff/messages/')
    expect(
      named((last(o.doctor, 'staffPortal.messages') as StaffMessagesVM).patientReplies),
    ).toEqual(names)
    await o.doctor.get(`/staff/patients/${String(o.p)}/talk/`)
    expect(named(talkBody(o.doctor).messages)).toEqual(names)
    await self.get('/portal/record/')
    expect(named((last(self, 'portal.record') as { messages: [] }).messages)).toEqual(names)
  })
})

describe('11: a checked-in visit is past everywhere (cr-8-audience-1-p2-3; R26, R67, R86)', () => {
  it('is not the home’s next visit and does not count in the two-upcoming limit', async () => {
    const o = await office()
    const patient = await portalAs(d1(), 'patient', o.admin)
    await link(o.admin.db, patient.loginId, o.p)
    const at = async (slot: string, state: string | null) => {
      const id = await insertBooking(o.admin.db, bookingRow(tehran(slot)))
      await o.admin.db
        .prepare('UPDATE booking SET patient_id = ?1, visit_state = ?2 WHERE id = ?3')
        .bind(o.p, state, id)
        .run()
      return id
    }
    await at('2026-12-12T16:00', 'arrived')
    const next = await at('2026-12-21T16:00', null)
    await patient.get('/portal/')
    expect(vm(patient.calls, 'portal.home').next?.bookingId).toBe(next)
    expect((await bookOnline(patient, o.p)).statusCode).toBe(303)
    expect((await bookOnline(patient, o.p, 1)).statusCode).toBe(409)
  })
})

describe('12: a refused raise form names the record (cr-8-audience-1-p2-2)', () => {
  it('422 with `subject` when `patient` names a record', async () => {
    const { assistant, p } = await office()
    const res = await assistant.post('/staff/admin-requests/', {
      kind: 'delete',
      patient: String(p),
    })
    expect(res.statusCode).toBe(422)
    expect(
      (last(assistant, 'staffPortal.adminRequests') as StaffAdminRequestsVM).subject,
    ).toMatchObject({ id: p, number: await numberOf(assistant, p), first: 'سارا' })
  })
})

describe('13: a staff booking says so (cr-8-accessibility-p3-1)', () => {
  it('both booking paths set the one-shot notice `booked`, which the day page’s chrome carries', async () => {
    const { assistant } = await office()
    for (const [prefix, slot] of [
      ['', '2026-12-14T16:00'],
      ['/en', '2026-12-14T16:15'],
    ] as const) {
      const res = await assistant.post(`${prefix}/staff/bookings/`, {
        ...BODIES.booking,
        slot,
      })
      expect(res.statusCode).toBe(303)
      await assistant.get(String(res.headers.location))
      const chrome = staffVm(assistant.calls, 'staff.day').chrome as StaffDayVM['chrome'] & {
        notice?: string | null
      }
      expect(chrome.notice).toBe('booked')
    }
  })
})

describe('14: follow-up intervals and the waiting question (DS-89, DS-90, BA-70, BA-85, BA-89)', () => {
  it('interval and operatedOn on the pathway section and the list; a requested one has neither; a date fitting none is null', async () => {
    const o = await office()
    await operated(o)
    await o.doctor.post(`/en/staff/patients/${String(o.p)}/path/next-step/`, {
      op: 'set',
      year: '2026',
      month: '12',
      day: '15',
    })
    const shown = async () => {
      await o.doctor.get(`/staff/patients/${String(o.p)}/path/`)
      const body = (last(o.doctor, 'staffPortal.record') as StaffRecordVM).body
      return body.section === 'path'
        ? body.followUps.map((f) => [f.kind, f.interval, f.operatedOn])
        : []
    }
    const op = '2026-12-12'
    expect(await shown()).toEqual([
      ['post_op', 'day_1', op],
      ['requested', null, null],
      ['post_op', 'week_1', op],
      ['post_op', 'month_1', op],
      ['post_op', 'month_3', op],
    ])
    await o.assistant.get('/staff/follow-ups/')
    expect(
      (last(o.assistant, 'staffPortal.followUps') as StaffFollowUpsVM).items.map((i) => i.interval),
    ).toEqual(['day_1', null, 'week_1'])
    await o.admin.db
      .prepare("UPDATE follow_up SET due_on = '2026-12-16' WHERE due_on = '2026-12-13'")
      .run()
    expect((await shown()).at(1)).toEqual(['post_op', null, op])
  })

  it('two logins of one record: the count on every patient page and the oldest question; after one replies the other sees none; another record shows neither', async () => {
    const o = await office()
    const mother = await portalAs(d1(), 'patient', o.admin)
    const father = await portalAs(d1(), 'patient', o.admin)
    await link(o.admin.db, mother.loginId, o.p, 'mother')
    await link(o.admin.db, father.loginId, o.p, 'father')
    const sibling = await record(o.admin, 'علی')
    await link(o.admin.db, father.loginId, sibling, 'father')
    for (const [who, text] of [
      [o.doctor, 'Sample first question'],
      [o.assistant, 'Sample second question'],
    ] as const) {
      await who.post(`/staff/patients/${String(o.p)}/talk/`, { text, question: 'yes' })
    }
    const home = async (t: Session) => {
      await t.get('/portal/')
      return vm(t.calls, 'portal.home')
    }
    const first: PortalHomeVM = await home(father)
    expect(first.questionsWaiting).toBe(2)
    expect(first.chrome.questionsWaiting).toBe(2)
    expect(first.question).toMatchObject({
      text: 'Sample first question',
      author: { role: 'doctor', id: o.doctor.loginId },
    })
    await father.get('/portal/visits/')
    expect(vm(father.calls, 'portal.visits').chrome.questionsWaiting).toBe(2)

    await father.post('/portal/switch/', { patient: String(sibling) })
    const other = await home(father)
    expect([other.questionsWaiting, other.chrome.questionsWaiting, other.question]).toEqual([
      0,
      0,
      null,
    ])

    expect((await mother.post('/portal/record/reply/', { text: 'Sample answer' })).statusCode).toBe(
      303,
    )
    await father.post('/portal/switch/', { patient: String(o.p) })
    const done = await home(father)
    expect([done.questionsWaiting, done.chrome.questionsWaiting, done.question]).toEqual([
      0,
      0,
      null,
    ])
    const lines = await rows<{ fields: string }>(o.admin.db, 'SELECT * FROM audit')
    expect(JSON.stringify(lines)).not.toContain('Sample first question')
  })
})

describe('15: add a person without a relationship (cr-8-audience-2-p2-1; DS-88, BA-57)', () => {
  it('422 with the error on `rel`; the typed name and birth date stay; no record is made', async () => {
    const o = await office()
    const patient = await portalAs(d1(), 'patient', o.admin)
    const records = await count(o.admin.db, 'patient')
    const sent = {
      first: 'Sample',
      last: 'Parent',
      birth_year: '1342',
      birth_month: '5',
      birth_day: '10',
    }
    const res = await patient.post('/portal/people/new/', sent)
    expect(res.statusCode).toBe(422)
    const page: PortalAddPersonVM = vm(patient.calls, 'portal.addPerson')
    expect(page.form.errors).toEqual([{ field: 'rel', code: 'required' }])
    expect(page.form.values).toMatchObject(sent)
    expect(await count(o.admin.db, 'patient')).toBe(records)
  })
})

describe('notice and date left for the web (cr-8-audience-2-p1-3, DS-90)', () => {
  it('linking a login in the links section says `account_linked`, not the check-in `linked`', async () => {
    const o = await office()
    const patient = await portalAs(d1(), 'patient', o.admin)
    const signIn = (
      await row<{ sign_in: string }>(
        o.admin.db,
        `SELECT sign_in FROM login WHERE id = ${String(patient.loginId)}`,
      )
    )?.sign_in
    const url = `/staff/patients/${String(o.p)}/links/`
    const res = await o.assistant.post(url, { op: 'add', login: signIn ?? '', rel: 'child' })
    expect(res.statusCode).toBe(303)
    await o.assistant.get(url)
    expect(
      (last(o.assistant, 'staffPortal.record') as StaffRecordVM).chrome as { notice?: unknown },
    ).toMatchObject({ notice: 'account_linked' })
  })

  it('the follow-up list carries today’s Tehran date, the next day after Tehran midnight', async () => {
    const o = await office()
    const today = async () => {
      await o.assistant.get('/staff/follow-ups/')
      return (last(o.assistant, 'staffPortal.followUps') as StaffFollowUpsVM).today
    }
    expect(await today()).toBe('2026-12-12')
    // 20:45 UTC is 00:15 in Tehran.
    const later = Date.parse('2026-12-12T20:45:00Z')
    o.assistant.setNow(later)
    // The session of the morning has been idle too long by then: a new one.
    const evening = await portalAs(d1(), 'assistant', o.admin)
    evening.setNow(later)
    expect((await evening.get('/staff/follow-ups/')).statusCode).toBe(200)
    expect((last(evening, 'staffPortal.followUps') as StaffFollowUpsVM).today).toBe('2026-12-13')
  })
})
