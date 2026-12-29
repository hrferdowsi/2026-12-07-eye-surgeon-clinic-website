// cr-8-sit3-pen-01: every staff write on a booking, closure, doctor's hours or request writes one
// audit line in its batch, so a write made while acting names both the acted-as login and the
// admin (R58, BA-48; openapi.yaml 1.11.0 P13, P14). Through the fetch handler on local D1. Test
// data only: names marked نمونه or Sample, 0912 000 00xx phones.
import { NAMES } from '@clinic/shared/fixtures'
import { describe, expect, it } from 'vitest'
import { row, rows } from './helpers/forms.js'
import { portalAs } from './helpers/portal.js'
import { addRequest } from './helpers/staff.js'
import { useLocalD1, type TestWorker } from './helpers/worker.js'

const d1 = useLocalD1()

/** The Saturday after FIXED_NOW: an office day of doctor 1. */
const SATURDAY = '2026-12-19'

const booking = (time: string) => ({
  slot: `${SATURDAY}T${time}`,
  name: NAMES.fa,
  tel: '0912 000 0011',
  child: 'no',
  reason: 'eyelids',
  doctor: '1',
})

async function addDoctor(t: TestWorker): Promise<number> {
  const made = await t.db
    .prepare(
      `INSERT INTO doctor (title, name_fa, name_en, active, created_at)
       VALUES ('doctor', 'Sample نمونه', 'Sample', 1, 0) RETURNING id`,
    )
    .first<{ id: number }>()
  if (made === null) throw new Error('doctor not stored')
  return made.id
}

const newest = async (t: TestWorker, table: 'booking' | 'closure'): Promise<number> => {
  const found = await row<{ id: number }>(t.db, `SELECT max(id) AS id FROM ${table}`)
  if (found === null) throw new Error(`no ${table}`)
  return found.id
}

interface Line {
  action: string
  actor: number | null
  acting_admin: number | null
  fields: string
}

const linesAfter = (t: TestWorker, id: number) =>
  rows<Line>(
    t.db,
    `SELECT action, actor, acting_admin, fields FROM audit WHERE id > ${String(id)} ORDER BY id`,
  )

const lastAuditId = async (t: TestWorker): Promise<number> =>
  (await row<{ id: number | null }>(t.db, 'SELECT max(id) AS id FROM audit'))?.id ?? 0

describe('cr-8-sit3-pen-01: staff writes on the calendar and requests are audited (R58, P13, P14)', () => {
  it('R58/P14: acting as the assistant, create, edit, confirm, cancel and delete a booking, close and reopen, set hours and mark a request: one line each, actor the assistant and acting_admin the admin; a repeat that changes nothing writes none', async () => {
    const admin = await portalAs(d1(), 'admin')
    const assistant = await portalAs(d1(), 'assistant', admin)
    const doctor = await addDoctor(admin)
    const request = await addRequest(admin.db)
    const act = await admin.post(`/staff/admin/act/${String(assistant.loginId)}/`, {
      reason: 'Checking what the desk writes',
    })
    expect(act.statusCode).toBe(303)
    const start = await lastAuditId(admin)

    expect((await admin.post('/staff/bookings/', booking('16:00'))).statusCode).toBe(303)
    const first = await newest(admin, 'booking')
    const edited = await admin.post(`/staff/bookings/${String(first)}/edit/`, {
      name: 'Sample Edited',
      tel: '0912 000 0012',
      child: 'no',
      note: '',
    })
    expect(edited.statusCode).toBe(303)
    expect((await admin.post(`/staff/bookings/${String(first)}/confirm/`)).statusCode).toBe(303)
    expect(
      (await admin.post(`/staff/bookings/${String(first)}/cancel/`, { free: 'open' })).statusCode,
    ).toBe(303)
    expect((await admin.post('/staff/bookings/', booking('16:15'))).statusCode).toBe(303)
    const second = await newest(admin, 'booking')
    expect((await admin.post(`/staff/bookings/${String(second)}/delete/`)).statusCode).toBe(303)
    const closed = await admin.post('/staff/closures/', {
      date: '2026-12-21',
      span: 'day',
      note: 'Sample closure',
    })
    expect(closed.statusCode).toBe(303)
    const closure = await newest(admin, 'closure')
    expect((await admin.post(`/staff/closures/${String(closure)}/reopen/`)).statusCode).toBe(303)
    const hours = await admin.post(`/staff/doctors/${String(doctor)}/hours/`, {
      sat_opens: '16:00',
      sat_closes: '17:00',
      slot_minutes: '15',
    })
    expect(hours.statusCode).toBe(303)
    expect((await admin.post(`/staff/requests/${String(request)}/called/`)).statusCode).toBe(303)

    const who = { actor: assistant.loginId, acting_admin: admin.loginId }
    expect(await linesAfter(admin, start)).toEqual([
      { action: 'booking_create', ...who, fields: '' },
      { action: 'booking_edit', ...who, fields: 'name,phone,is_child,age,note' },
      { action: 'booking_confirm', ...who, fields: 'confirmed_at' },
      { action: 'booking_cancel', ...who, fields: 'status' },
      { action: 'booking_create', ...who, fields: '' },
      { action: 'booking_delete', ...who, fields: '' },
      { action: 'closure_create', ...who, fields: 'day=2026-12-21,office' },
      { action: 'closure_reopen', ...who, fields: 'day=2026-12-21,office' },
      {
        action: 'hours_set',
        ...who,
        fields: `hours,slot_minutes,doctor=${String(doctor)},sat=16:00-17:00,slot_minutes=15`,
      },
      { action: 'request_mark', ...who, fields: 'status' },
    ])

    // Repeats that change nothing leave no line: a second confirm, cancel, mark and reopen.
    const before = await lastAuditId(admin)
    await admin.post(`/staff/bookings/${String(first)}/confirm/`)
    await admin.post(`/staff/bookings/${String(first)}/cancel/`, { free: 'open' })
    await admin.post(`/staff/requests/${String(request)}/called/`)
    expect((await admin.post(`/staff/closures/${String(closure)}/reopen/`)).statusCode).toBe(404)
    expect(await linesAfter(admin, before)).toEqual([])
  })

  it('P14: a cancel that keeps the time closed writes the cancel and the closure lines; the request closed twice is one line; signed in as the assistant itself acting_admin is null', async () => {
    const assistant = await portalAs(d1(), 'assistant')
    const request = await addRequest(assistant.db)
    expect((await assistant.post('/staff/bookings/', booking('17:00'))).statusCode).toBe(303)
    const id = await newest(assistant, 'booking')
    const start = await lastAuditId(assistant)
    const cancelled = await assistant.post(`/staff/bookings/${String(id)}/cancel/`, {
      free: 'closed',
    })
    expect(cancelled.statusCode).toBe(303)
    await assistant.post(`/staff/requests/${String(request)}/closed/`)
    await assistant.post(`/staff/requests/${String(request)}/closed/`)
    const who = { actor: assistant.loginId, acting_admin: null }
    expect(await linesAfter(assistant, start)).toEqual([
      { action: 'booking_cancel', ...who, fields: 'status' },
      { action: 'closure_create', ...who, fields: 'day=2026-12-19,hours=17:00-17:15,doctor=1' },
      { action: 'request_mark', ...who, fields: 'status' },
    ])
  })

  it('P14 (1.12.0): acting as the assistant, correcting a request writes request_edit with the field names only and deleting it writes request_delete; both name the assistant and the admin', async () => {
    const admin = await portalAs(d1(), 'admin')
    const assistant = await portalAs(d1(), 'assistant', admin)
    const request = await addRequest(admin.db)
    const act = await admin.post(`/staff/admin/act/${String(assistant.loginId)}/`, {
      reason: 'Checking the request list',
    })
    expect(act.statusCode).toBe(303)
    const start = await lastAuditId(admin)
    const edited = await admin.post(`/staff/requests/${String(request)}/edit/`, {
      name: 'Sample Corrected',
      tel: '0912 000 0013',
      note: 'Sample note',
    })
    expect(edited.statusCode).toBe(303)
    expect((await admin.post(`/staff/requests/${String(request)}/delete/`)).statusCode).toBe(303)
    // A second delete finds nothing and writes nothing.
    expect((await admin.post(`/staff/requests/${String(request)}/delete/`)).statusCode).toBe(404)

    const who = { actor: assistant.loginId, acting_admin: admin.loginId }
    const lines = await linesAfter(admin, start)
    expect(lines).toEqual([
      { action: 'request_edit', ...who, fields: 'name,phone,note' },
      { action: 'request_delete', ...who, fields: '' },
    ])
    expect(JSON.stringify(lines)).not.toContain('Sample')
    expect(JSON.stringify(lines)).not.toContain('0013')
  })
})
