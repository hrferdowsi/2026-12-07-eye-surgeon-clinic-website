// cr-8-T39 part 2: the admin's clinic and success figures, through the fetch handler on local D1
// (R85, R97; BA-77, BA-88; openapi.yaml /{plang}/staff/admin/figures/). Each figure is checked
// against records made for it, worked out by hand. Test data only: names marked نمونه or Sample.
import type { AdminFiguresVM } from '@clinic/shared/core'
import { describe, expect, it } from 'vitest'
import { insertPatient, NOW, portalAs } from './helpers/portal.js'
import { bookingRow } from './helpers/rows.js'
import { insertBooking, tehran } from './helpers/staff.js'
import { useLocalD1, type TestWorker } from './helpers/worker.js'

const d1 = useLocalD1()

const figures = (t: TestWorker): AdminFiguresVM =>
  t.calls.filter((c) => c.name === 'admin.figures').at(-1)?.vm as AdminFiguresVM

const DECEMBER = {
  from_year: '2026',
  from_month: '12',
  from_day: '1',
  to_year: '2026',
  to_month: '12',
  to_day: '31',
}

describe('cr-8-T39 part 2: the figures (R85, R97, BA-77, BA-88)', () => {
  it('BA-77 and BA-88: for a month, every figure equals the records; a visit outside the period counts nowhere', async () => {
    const admin = await portalAs(d1(), 'admin')
    const db = admin.db
    await db
      .prepare(
        "INSERT INTO doctor (id, title, name_en, active, created_at) VALUES (2, 'optometrist', 'Sample', 1, 0)",
      )
      .run()
    const p1 = await insertPatient(db, {
      number: '2950001',
      first: 'Sample',
      last: 'One',
      key: 'so',
    })
    const p2 = await insertPatient(db, {
      number: '2950002',
      first: 'Sample',
      last: 'Two',
      key: 'st',
    })
    await db
      .prepare(
        "UPDATE patient SET referral_source = 'doctor', referral_name = 'Dr Sample' WHERE id = ?1",
      )
      .bind(p1)
      .run()
    const visit = async (
      slot: string,
      set: {
        patient?: number
        state?: string
        cancelled?: boolean
        doctor?: number
        exam?: number
      },
    ) => {
      const id = await insertBooking(db, bookingRow(tehran(slot)))
      const at = tehran(slot)
      await db
        .prepare(
          `UPDATE booking SET patient_id = ?2, visit_state = ?3, doctor_id = ?4,
             status = ?5, arrived_at = ?6, in_exam_at = ?7, seen_at = ?8 WHERE id = ?1`,
        )
        .bind(
          id,
          set.patient ?? null,
          set.state ?? null,
          set.doctor ?? 1,
          set.cancelled === true ? 'cancelled' : 'booked',
          set.exam === undefined ? null : at,
          set.exam === undefined ? null : at + set.exam * 60,
          set.state === 'seen' ? at + 1800 : null,
        )
        .run()
      return id
    }
    // p1 is on the pathway (consultation) before the first visit.
    await db
      .prepare(
        "INSERT INTO pathway_event (patient_id, stage, at, author) VALUES (?1, 'consultation', ?2, ?3)",
      )
      .bind(p1, tehran('2026-12-01T10:00'), admin.loginId)
      .run()
    const b1 = await visit('2026-12-05T16:00', { patient: p1, state: 'seen', exam: 10 })
    const b2 = await visit('2026-12-06T16:00', { patient: p2, state: 'seen', exam: 20 })
    const b3 = await visit('2026-12-07T16:00', { state: 'no_show' })
    await visit('2026-12-08T16:00', { cancelled: true })
    await visit('2026-12-09T16:00', { doctor: 2 })
    await visit('2026-11-20T16:00', { patient: p2, state: 'seen', exam: 90 })
    const pay = (b: number, state: string, amount: number, method: string, slot: string) =>
      db
        .prepare(
          `INSERT INTO payment (booking_id, state, amount, method, author, created_at)
           VALUES (?1, ?2, ?3, ?4, ?5, ?6)`,
        )
        .bind(b, state, amount, method, admin.loginId, tehran(slot))
        .run()
    await pay(b1, 'paid', 100_000, 'cash', '2026-12-05T17:00')
    await pay(b2, 'part', 50_000, 'card_machine', '2026-12-06T17:00')
    for (const [b, kind] of [
      [b2, 'free'],
      [b3, 'adjust'],
    ] as const) {
      await db
        .prepare(
          `INSERT INTO fee_adjustment (booking_id, kind, amount, reason, author, created_at)
           VALUES (?1, ?2, 0, 'Sample', ?3, ?4)`,
        )
        .bind(b, kind, admin.loginId, NOW)
        .run()
    }
    for (const [stage, slot] of [
      ['recommended', '2026-12-10T10:00'],
      ['surgery_booked', '2026-12-11T10:00'],
    ] as const) {
      await db
        .prepare(
          'INSERT INTO pathway_event (patient_id, stage, at, author) VALUES (?1, ?2, ?3, ?4)',
        )
        .bind(p1, stage, tehran(slot), admin.loginId)
        .run()
    }
    for (const [due, booking] of [
      ['2026-12-20', null],
      ['2026-12-21', b1],
      ['2027-01-05', null],
    ] as const) {
      await db
        .prepare(
          `INSERT INTO follow_up (patient_id, kind, due_on, booking_id, created_at, created_by)
           VALUES (?1, 'post_op', ?2, ?3, ?4, ?5)`,
        )
        .bind(p1, due, booking, NOW, admin.loginId)
        .run()
    }
    for (const [b, answer, comment] of [
      [b1, 'good', 'Sample thanks'],
      [b2, 'poor', ''],
    ] as const) {
      await db
        .prepare(
          'INSERT INTO satisfaction (booking_id, doctor_id, answer, comment, at) VALUES (?1, 1, ?2, ?3, ?4)',
        )
        .bind(b, answer, comment, tehran('2026-12-10T12:00'))
        .run()
    }

    expect((await admin.post('/en/staff/admin/figures/', DECEMBER)).statusCode).toBe(200)
    const vm = figures(admin)
    expect([vm.from, vm.to, vm.doctor]).toEqual(['2026-12-01', '2026-12-31', null])
    expect(vm.doctors.map((d) => d.id)).toEqual([1, 2])
    expect(vm.byStatus.map((s) => [s.doctor.id, s.booked, s.seen, s.noShow, s.cancelled])).toEqual([
      [1, 3, 2, 1, 1],
      [2, 1, 0, 0, 0],
    ])
    expect(vm.newPatients).toBe(2)
    expect(vm.paymentsByDay).toEqual([
      { date: '2026-12-05', total: 100_000, count: 1 },
      { date: '2026-12-06', total: 50_000, count: 1 },
    ])
    expect(vm.paymentsByMethod).toEqual({
      cash: 100_000,
      card_machine: 50_000,
      card_to_card: 0,
      other: 0,
    })
    expect([vm.free, vm.adjusted]).toEqual([1, 1])
    expect(vm.success).toEqual({
      seenSurgical: 1,
      seenRoutine: 1,
      reachedRecommended: 1,
      reachedBooked: 1,
      bookedBySource: [{ source: 'doctor', referrer: 'Dr Sample', count: 1 }],
      followUpsDue: 2,
      followUpsBooked: 1,
      satisfaction: { good: 1, could_be_better: 0, poor: 1 },
      comments: [
        {
          at: '2026-12-10T08:30:00Z',
          doctor: expect.objectContaining({ id: 1 }) as unknown,
          answer: 'good',
          comment: 'Sample thanks',
        },
      ],
      minutesArrivedToExam: 15,
    })

    // One doctor: only that calendar's rows.
    await admin.post('/en/staff/admin/figures/', { ...DECEMBER, doctor: '2' })
    expect(figures(admin).byStatus.map((s) => [s.doctor.id, s.booked])).toEqual([[2, 1]])
    expect(figures(admin).doctor?.id).toBe(2)
  })

  it('the GET shows the current Jalali month; more than 366 days or a date that is not one is 422; only the admin opens it', async () => {
    const admin = await portalAs(d1(), 'admin')
    const assistant = await portalAs(d1(), 'assistant', admin)
    expect((await admin.get('/staff/admin/figures/')).statusCode).toBe(200)
    // FIXED_NOW 2026-12-12 is 21 Azar 1405: Azar runs from 22 November to 21 December.
    expect([figures(admin).from, figures(admin).to]).toEqual(['2026-11-22', '2026-12-21'])
    const long = { ...DECEMBER, from_year: '2025', from_day: '30' }
    expect((await admin.post('/en/staff/admin/figures/', long)).statusCode).toBe(422)
    const year = { ...DECEMBER, from_year: '2025', from_month: '12', from_day: '31' }
    expect((await admin.post('/en/staff/admin/figures/', year)).statusCode).toBe(200)
    expect(
      (await admin.post('/en/staff/admin/figures/', { ...DECEMBER, to_month: '13' })).statusCode,
    ).toBe(422)
    expect((await assistant.get('/staff/admin/figures/')).statusCode).toBe(303)
    expect((await assistant.post('/staff/admin/figures/', DECEMBER)).statusCode).toBe(403)
  })
})

describe('change request figures-form (contract 1.17.0): filter and errors', () => {
  it('the GET and a 200 carry the period shown as the form’s fields; a 422 the fields as sent and the errors', async () => {
    const admin = await portalAs(d1(), 'admin')
    await admin.get('/staff/admin/figures/')
    // 21 Azar 1405: Azar 1405 is shown, in Jalali fields on the Persian page.
    expect(figures(admin).filter).toEqual({
      doctor: '',
      from_year: '1405',
      from_month: '9',
      from_day: '1',
      to_year: '1405',
      to_month: '9',
      to_day: '30',
    })
    expect(figures(admin).errors).toEqual([])
    await admin.get('/en/staff/admin/figures/')
    expect(figures(admin).filter).toMatchObject({
      from_year: '2026',
      from_month: '11',
      from_day: '22',
    })

    expect((await admin.post('/en/staff/admin/figures/', DECEMBER)).statusCode).toBe(200)
    expect(figures(admin).filter).toEqual({ ...DECEMBER, doctor: '' })
    expect(figures(admin).errors).toEqual([])

    const cases: [Record<string, string>, { field: string; code: string }[]][] = [
      [
        { ...DECEMBER, from_year: '', from_month: '', from_day: '' },
        [{ field: 'from', code: 'required' }],
      ],
      [{ ...DECEMBER, to_month: '13' }, [{ field: 'to', code: 'invalid' }]],
      [{ ...DECEMBER, to_month: '11', to_day: '1' }, [{ field: 'to', code: 'invalid' }]],
      [{ ...DECEMBER, from_year: '2025', from_day: '30' }, [{ field: 'to', code: 'invalid' }]],
    ]
    for (const [sent, errors] of cases) {
      const res = await admin.post('/en/staff/admin/figures/', { ...sent, doctor: '7' })
      expect(res.statusCode).toBe(422)
      expect(figures(admin).filter).toEqual({ ...sent, doctor: '7' })
      expect(figures(admin).errors).toEqual(errors)
      // The current month's figures, as before.
      expect([figures(admin).from, figures(admin).to]).toEqual(['2026-11-22', '2026-12-21'])
    }
  })
})
