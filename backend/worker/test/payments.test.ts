// cr-8-T25: payments and fee adjustments on a visit, through the fetch handler on local D1 (R79/
// BA-72, R80/BA-73, R58; openapi.yaml /{plang}/staff/bookings/{id}/payment/, .../fee/,
// /{plang}/staff/patients/{pid}/visits/; P13, P14, P17). Test data only: names marked نمونه or
// Sample, example.com emails, 0912 000 00xx phones.
import type {
  BookingRowPortalFields,
  BookingRowVM,
  StaffDayVM,
  StaffRecordVM,
  VisitWithMoneyVM,
} from '@clinic/shared/core'
import { describe, expect, it } from 'vitest'
import { feeForm, paymentForm, tomanOf } from '../src/office/payments.js'
import { row, rows } from './helpers/forms.js'
import { insertPatient, link, portalAs, vm } from './helpers/portal.js'
import { bookingRow } from './helpers/rows.js'
import { insertBooking, staffVm, tehran } from './helpers/staff.js'
import { useLocalD1, type TestWorker } from './helpers/worker.js'

const d1 = useLocalD1()

type Row = BookingRowVM & BookingRowPortalFields

let numbers = 0

/** A record and a booking of doctor 1 at `slot` linked to it, with `state` (null: not arrived). */
async function visit(
  t: TestWorker,
  slot: string,
  state: 'arrived' | 'in_exam' | 'seen' | 'no_show' | null,
  patient?: number,
): Promise<{ booking: number; patient: number }> {
  numbers += 1
  const pid =
    patient ??
    (await insertPatient(t.db, {
      number: String(2_600_000 + numbers),
      first: 'Sample',
      last: `Visit${String(numbers)}`,
      key: `samplevisit${String(numbers)}`,
    }))
  const id = await insertBooking(t.db, bookingRow(tehran(slot), { phone: '+989120000051' }))
  await t.db
    .prepare('UPDATE booking SET patient_id = ?1, visit_state = ?2, arrived_at = ?3 WHERE id = ?4')
    .bind(pid, state, state === null ? null : tehran(slot), id)
    .run()
  return { booking: id, patient: pid }
}

const countOf = async (t: TestWorker, table: 'payment' | 'entry_version' | 'fee_adjustment') =>
  (await row<{ n: number }>(t.db, `SELECT count(*) AS n FROM ${table}`))?.n

const visitsOf = (r: StaffRecordVM): VisitWithMoneyVM[] =>
  r.body.section === 'visits' ? r.body.visits : []

const dayRows = (day: StaffDayVM): Row[] =>
  day.rows.flatMap((r) => (r.kind === 'booking' ? [r.booking as Row] : []))

interface Line {
  action: string
  actor: number | null
  acting_admin: number | null
  patient_id: number | null
  fields: string
}

const lines = (t: TestWorker, actions: string[]) =>
  rows<Line>(
    t.db,
    `SELECT action, actor, acting_admin, patient_id, fields FROM audit
     WHERE action IN (${actions.map((a) => `'${a}'`).join(', ')}) ORDER BY id`,
  )

const PAID = {
  paid: 'paid',
  amount: '1,500,000',
  pay_method: 'card_machine',
  receipt: '1234',
  note: '',
}

describe('cr-8-T25: the payment and fee forms (P17)', () => {
  it('P17: toman ignores , ٬ and spaces and reads Persian digits; whole, 0 to 1 000 000 000', () => {
    expect(tomanOf('1,500,000')).toBe(1_500_000)
    expect(tomanOf('۱٬۵۰۰٬۰۰۰')).toBe(1_500_000)
    expect(tomanOf('1 500 000')).toBe(1_500_000)
    expect(tomanOf('0')).toBe(0)
    expect(tomanOf('1000000000')).toBe(1_000_000_000)
    for (const bad of ['1000000001', '-5', '1.5', 'abc', '']) expect(tomanOf(bad), bad).toBeNull()
  })

  it('R79: paid and part need an amount and a method; unpaid keeps neither; receipt 30 and note 300 at most', () => {
    expect(paymentForm({})).toMatchObject({
      ok: false,
      errors: [{ field: 'paid', code: 'required' }],
    })
    expect(paymentForm({ paid: 'part' })).toMatchObject({
      ok: false,
      errors: [
        { field: 'amount', code: 'required' },
        { field: 'pay_method', code: 'required' },
      ],
    })
    expect(paymentForm({ ...PAID, pay_method: 'cheque', amount: 'x' })).toMatchObject({
      ok: false,
      errors: [
        { field: 'amount', code: 'invalid' },
        { field: 'pay_method', code: 'invalid' },
      ],
    })
    expect(paymentForm({ paid: 'unpaid', amount: '5', pay_method: 'cash' })).toMatchObject({
      ok: true,
      data: { state: 'unpaid', amount: null, method: null },
    })
    expect(paymentForm({ ...PAID, receipt: '1'.repeat(31), note: 'ن'.repeat(301) })).toMatchObject({
      ok: false,
      errors: [
        { field: 'receipt', code: 'too_long' },
        { field: 'note', code: 'too_long' },
      ],
    })
  })

  it('R80: adjust needs one of an amount or a percentage (1 to 100), and free and adjust need a reason', () => {
    expect(feeForm({ fee: 'normal' })).toMatchObject({ ok: true, data: { kind: 'normal' } })
    expect(feeForm({ fee: 'free' })).toMatchObject({
      ok: false,
      errors: [{ field: 'why', code: 'required' }],
    })
    expect(feeForm({ fee: 'adjust', why: 'Sample' })).toMatchObject({
      ok: false,
      errors: [{ field: 'adj_amount', code: 'required' }],
    })
    expect(
      feeForm({ fee: 'adjust', adj_amount: '100', adj_percent: '10', why: 'Sample' }),
    ).toMatchObject({ ok: false, errors: [{ field: 'adj_percent', code: 'invalid' }] })
    expect(feeForm({ fee: 'adjust', adj_percent: '101', why: 'Sample' })).toMatchObject({
      ok: false,
      errors: [{ field: 'adj_percent', code: 'invalid' }],
    })
    expect(feeForm({ fee: 'adjust', adj_percent: '۳۰٪', why: 'Sample' })).toMatchObject({
      ok: true,
      data: { kind: 'adjust', amount: null, percent: 30, why: 'Sample' },
    })
    expect(feeForm({ fee: 'gift' })).toMatchObject({
      ok: false,
      errors: [{ field: 'fee', code: 'invalid' }],
    })
  })
})

describe('cr-8-T25: payments on a visit (R79, BA-72)', () => {
  it('BA-72: an assistant records paid 1,500,000 toman, card machine, receipt 1234 on a checked-in visit; it shows on the row and to the doctor; a correction keeps the earlier version; both are audited; a visit not checked in is 409', async () => {
    const assistant = await portalAs(d1(), 'assistant')
    const doctor = await portalAs(d1(), 'doctor', assistant)
    const v = await visit(assistant, '2026-12-12T16:00', 'arrived')

    const saved = await assistant.post(`/staff/bookings/${String(v.booking)}/payment/`, PAID)
    expect(saved.statusCode).toBe(303)
    expect(saved.headers.location).toBe(`/staff/patients/${String(v.patient)}/visits/`)
    expect(await row(assistant.db, 'SELECT state, amount, method, receipt FROM payment')).toEqual({
      state: 'paid',
      amount: 1_500_000,
      method: 'card_machine',
      receipt: '1234',
    })

    // The doctor sees it on the day's row and in the record's visits section, without the form.
    await doctor.get('/staff/day/2026-12-12/')
    const onRow = dayRows(staffVm(doctor.calls, 'staff.day')).find((r) => r.id === v.booking)
    expect(onRow?.payment).toEqual({ state: 'paid', amount: 1_500_000 })
    expect((await doctor.get(`/staff/patients/${String(v.patient)}/visits/`)).statusCode).toBe(200)
    const record = vm(doctor.calls, 'staffPortal.record')
    expect(record.sections).toContain('visits')
    const [seen] = visitsOf(record)
    expect(seen?.payment).toMatchObject({
      state: 'paid',
      amount: 1_500_000,
      method: 'card_machine',
      receipt: '1234',
      corrected: false,
      by: { login: { id: assistant.loginId, role: 'assistant' }, actingAdmin: null },
    })
    expect(seen?.can).toEqual({ payment: false, fee: true, state: true })

    // A correction: the earlier version is kept, the row is the latest.
    const corrected = await assistant.post(`/staff/bookings/${String(v.booking)}/payment/`, {
      ...PAID,
      amount: '1,400,000',
    })
    expect(corrected.statusCode).toBe(303)
    expect(await row(assistant.db, 'SELECT amount, edited_at FROM payment')).toMatchObject({
      amount: 1_400_000,
    })
    const versions = await rows<{
      entry_type: string
      version: number
      text: string
      editor: number
    }>(assistant.db, 'SELECT entry_type, version, text, editor FROM entry_version')
    expect(versions).toHaveLength(1)
    expect(versions[0]).toMatchObject({
      entry_type: 'payment',
      version: 1,
      editor: assistant.loginId,
    })
    expect(JSON.parse(versions[0]?.text ?? '{}')).toMatchObject({
      state: 'paid',
      amount: 1_500_000,
      method: 'card_machine',
      receipt: '1234',
      author: assistant.loginId,
    })
    await assistant.get(`/staff/patients/${String(v.patient)}/visits/`)
    expect(visitsOf(vm(assistant.calls, 'staffPortal.record'))[0]?.payment).toMatchObject({
      amount: 1_400_000,
      corrected: true,
    })
    expect(visitsOf(vm(assistant.calls, 'staffPortal.record'))[0]?.can.payment).toBe(true)

    const who = { actor: assistant.loginId, acting_admin: null, patient_id: v.patient }
    expect(await lines(assistant, ['payment_record', 'payment_correct'])).toEqual([
      { action: 'payment_record', ...who, fields: 'state,amount,method,receipt,note' },
      { action: 'payment_correct', ...who, fields: 'amount' },
    ])

    // Not checked in (booked but not arrived; a no-show; no record): 409, nothing written.
    const booked = await visit(assistant, '2026-12-12T16:15', null)
    const noShow = await visit(assistant, '2026-12-12T16:30', 'no_show')
    const unlinked = await insertBooking(
      assistant.db,
      bookingRow(tehran('2026-12-12T16:45'), { phone: '+989120000052' }),
    )
    for (const id of [booked.booking, noShow.booking]) {
      const res = await assistant.post(`/staff/bookings/${String(id)}/payment/`, PAID)
      expect(res.statusCode, String(id)).toBe(409)
      // (1.13.0, change request payment-not-checked-in) The visits section names the problem.
      const page = vm(assistant.calls, 'staffPortal.record')
      expect(page.body.section).toBe('visits')
      expect(page.body.form.problem).toBe('not_checked_in')
    }
    // With no record: the booking's day with `not_linked`.
    const noRecord = await assistant.post(`/staff/bookings/${String(unlinked)}/payment/`, PAID)
    expect(noRecord.statusCode).toBe(409)
    expect(staffVm(assistant.calls, 'staff.day').problem).toBe('not_linked')
    expect(await countOf(assistant, 'payment')).toBe(1)
    expect(await countOf(assistant, 'entry_version')).toBe(1)
    expect((await assistant.post('/staff/bookings/999999/payment/', PAID)).statusCode).toBe(404)

    // Field errors: the visits section again, values refilled, nothing written.
    const bad = await assistant.post(`/staff/bookings/${String(v.booking)}/payment/`, {
      paid: 'paid',
      amount: '',
    })
    expect(bad.statusCode).toBe(422)
    const again = vm(assistant.calls, 'staffPortal.record')
    expect(again.body.section).toBe('visits')
    expect(again.body.form.errors).toEqual([
      { field: 'amount', code: 'required' },
      { field: 'pay_method', code: 'required' },
    ])
    expect(await row(assistant.db, 'SELECT amount FROM payment')).toEqual({ amount: 1_400_000 })
  })

  it('R79, P13: a doctor gets 403 recording a payment and nothing is written; the portal’s pages hold no payment', async () => {
    const doctor = await portalAs(d1(), 'doctor')
    const assistant = await portalAs(d1(), 'assistant', doctor)
    const patient = await portalAs(d1(), 'patient', doctor)
    const v = await visit(doctor, '2026-12-11T16:00', 'seen')
    await link(doctor.db, patient.loginId, v.patient)

    const refused = await doctor.post(`/staff/bookings/${String(v.booking)}/payment/`, PAID)
    expect(refused.statusCode).toBe(403)
    expect(await countOf(doctor, 'payment')).toBe(0)

    expect(
      (await assistant.post(`/staff/bookings/${String(v.booking)}/payment/`, PAID)).statusCode,
    ).toBe(303)
    expect((await patient.get('/portal/visits/')).statusCode).toBe(200)
    const visits = vm(patient.calls, 'portal.visits')
    expect(visits.past.map((p) => p.bookingId)).toEqual([v.booking])
    expect((await patient.get('/portal/')).statusCode).toBe(200)
    for (const model of [visits, vm(patient.calls, 'portal.home')]) {
      const json = JSON.stringify(model)
      expect(json).not.toMatch(/payment|1500000|card_machine|receipt/i)
    }
  })

  it('R58, P13: acting as the assistant, the admin records and corrects a payment: the row, the version and both audit lines name the assistant and the admin', async () => {
    const admin = await portalAs(d1(), 'admin')
    const assistant = await portalAs(d1(), 'assistant', admin)
    const v = await visit(admin, '2026-12-12T17:00', 'in_exam')
    expect(
      (
        await admin.post('/staff/admin/act/', {
          login: String(assistant.loginId),
          reason: 'Checking the payments desk',
        })
      ).statusCode,
    ).toBe(303)
    await admin.post(`/staff/bookings/${String(v.booking)}/payment/`, PAID)
    await admin.post(`/staff/bookings/${String(v.booking)}/payment/`, {
      ...PAID,
      paid: 'part',
      amount: '500000',
      pay_method: 'cash',
    })
    expect(await row(admin.db, 'SELECT author, acting_admin, state FROM payment')).toEqual({
      author: assistant.loginId,
      acting_admin: admin.loginId,
      state: 'part',
    })
    expect(await row(admin.db, 'SELECT editor, acting_admin FROM entry_version')).toEqual({
      editor: assistant.loginId,
      acting_admin: admin.loginId,
    })
    const who = { actor: assistant.loginId, acting_admin: admin.loginId, patient_id: v.patient }
    expect(await lines(admin, ['payment_record', 'payment_correct'])).toEqual([
      { action: 'payment_record', ...who, fields: 'state,amount,method,receipt,note' },
      { action: 'payment_correct', ...who, fields: 'state,amount,method' },
    ])
  })
})

describe('cr-8-T25: free visits and adjustments (R80, BA-73)', () => {
  it('BA-73: a doctor marks one visit free and another 30% with a reason; the assistant sees both on the rows and in the visits section, and gets 403 setting them', async () => {
    const doctor = await portalAs(d1(), 'doctor')
    const assistant = await portalAs(d1(), 'assistant', doctor)
    const patient = await insertPatient(doctor.db, {
      number: '2650001',
      first: 'Sample',
      last: 'Fee',
      key: 'samplefee',
    })
    const free = await visit(doctor, '2026-12-13T16:00', null, patient)
    const adjusted = await visit(doctor, '2026-12-13T16:15', null, patient)

    const one = await doctor.post(`/staff/bookings/${String(free.booking)}/fee/`, {
      fee: 'free',
      why: 'Sample colleague',
    })
    expect(one.statusCode).toBe(303)
    expect(one.headers.location).toBe(`/staff/patients/${String(patient)}/visits/`)
    const two = await doctor.post(`/en/staff/bookings/${String(adjusted.booking)}/fee/`, {
      fee: 'adjust',
      adj_percent: '30',
      why: "Colleague's family (sample)",
    })
    expect(two.statusCode).toBe(303)
    expect(two.headers.location).toBe(`/en/staff/patients/${String(patient)}/visits/`)

    await assistant.get('/staff/day/2026-12-13/')
    const day = dayRows(staffVm(assistant.calls, 'staff.day'))
    // (1.15.0, change request row-fee-reason) The row carries the reason and who set it.
    const by = { login: { id: doctor.loginId, role: 'doctor' }, actingAdmin: null }
    expect(day.find((r) => r.id === free.booking)?.fee).toMatchObject({
      kind: 'free',
      amount: null,
      percent: null,
      why: 'Sample colleague',
      by,
    })
    expect(day.find((r) => r.id === adjusted.booking)?.fee).toMatchObject({
      kind: 'adjust',
      amount: null,
      percent: 30,
      why: "Colleague's family (sample)",
      by,
    })
    await assistant.get(`/staff/patients/${String(patient)}/visits/`)
    const visits = visitsOf(vm(assistant.calls, 'staffPortal.record'))
    expect(visits.map((x) => x.fee?.kind)).toEqual(['adjust', 'free'])
    expect(visits[0]?.fee).toMatchObject({
      percent: 30,
      why: "Colleague's family (sample)",
      by: { login: { id: doctor.loginId, role: 'doctor' } },
    })
    expect(visits.map((x) => x.can.fee)).toEqual([false, false])

    const before = await rows(assistant.db, 'SELECT * FROM fee_adjustment ORDER BY id')
    const refused = await assistant.post(`/staff/bookings/${String(free.booking)}/fee/`, {
      fee: 'normal',
    })
    expect(refused.statusCode).toBe(403)
    expect(await rows(assistant.db, 'SELECT * FROM fee_adjustment ORDER BY id')).toEqual(before)

    // The normal fee again clears it; a second clear changes nothing and writes no line.
    expect(
      (await doctor.post(`/staff/bookings/${String(free.booking)}/fee/`, { fee: 'normal' }))
        .statusCode,
    ).toBe(303)
    await doctor.post(`/staff/bookings/${String(free.booking)}/fee/`, { fee: 'normal' })
    expect(await countOf(doctor, 'fee_adjustment')).toBe(1)
    const who = { actor: doctor.loginId, acting_admin: null, patient_id: patient }
    expect(await lines(doctor, ['fee_set', 'fee_clear'])).toEqual([
      { action: 'fee_set', ...who, fields: 'kind,amount,percent,why' },
      { action: 'fee_set', ...who, fields: 'kind,amount,percent,why' },
      { action: 'fee_clear', ...who, fields: '' },
    ])

    // Field errors (422, nothing changed) and a cancelled booking (409).
    expect(
      (await doctor.post(`/staff/bookings/${String(adjusted.booking)}/fee/`, { fee: 'adjust' }))
        .statusCode,
    ).toBe(422)
    await doctor.db
      .prepare("UPDATE booking SET status = 'cancelled' WHERE id = ?1")
      .bind(free.booking)
      .run()
    expect(
      (
        await doctor.post(`/staff/bookings/${String(free.booking)}/fee/`, {
          fee: 'free',
          why: 'Sample',
        })
      ).statusCode,
    ).toBe(409)
    expect(await countOf(doctor, 'fee_adjustment')).toBe(1)
  })
})

describe('change request visits-form-booking (contract 1.17.0): form.values.booking', () => {
  it('the 422 of /payment/ and /fee/ and the 409 not_checked_in carry the path’s booking id as a string', async () => {
    const admin = await portalAs(d1(), 'admin')
    const first = await visit(admin, '2026-12-12T16:00', 'seen')
    const second = await visit(admin, '2026-12-12T16:30', 'arrived', first.patient)
    const later = await visit(admin, '2026-12-14T16:00', null, first.patient)

    const pay = await admin.post(`/staff/bookings/${String(second.booking)}/payment/`, {
      paid: 'paid',
    })
    expect(pay.statusCode).toBe(422)
    let form = (() => {
      const b = vm(admin.calls, 'staffPortal.record').body
      return b.section === 'visits' ? b.form : null
    })()
    expect(form?.values).toMatchObject({ paid: 'paid', booking: String(second.booking) })
    expect(form?.errors.map((e) => e.field)).toEqual(['amount', 'pay_method'])

    const fee = await admin.post(`/staff/bookings/${String(later.booking)}/fee/`, { fee: 'free' })
    expect(fee.statusCode).toBe(422)
    form = (() => {
      const b = vm(admin.calls, 'staffPortal.record').body
      return b.section === 'visits' ? b.form : null
    })()
    expect(form?.values).toMatchObject({ fee: 'free', booking: String(later.booking) })
    expect(form?.errors).toEqual([{ field: 'why', code: 'required' }])

    const early = await admin.post(`/staff/bookings/${String(later.booking)}/payment/`, PAID)
    expect(early.statusCode).toBe(409)
    form = (() => {
      const b = vm(admin.calls, 'staffPortal.record').body
      return b.section === 'visits' ? b.form : null
    })()
    expect(form?.problem).toBe('not_checked_in')
    expect(form?.values).toEqual({ booking: String(later.booking) })
    expect(await countOf(admin, 'payment')).toBe(0)
  })
})
