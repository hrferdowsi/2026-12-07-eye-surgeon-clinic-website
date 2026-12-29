// cr-8-T32: the surgical pathway, follow-ups due and the next step, through the fetch handler on
// local D1 (R93 to R95; BA-84 to BA-86; openapi.yaml /{plang}/staff/patients/{pid}/path/,
// .../path/next-step/, /{plang}/staff/follow-ups/). FIXED_NOW is 2026-12-12 12:00 Tehran. Test
// data only: names marked نمونه or Sample, 0912 000 00xx phones.
import type {
  PortalHomeVM,
  StaffBookingFormVM,
  StaffFollowUpsVM,
  StaffRecordVM,
} from '@clinic/shared/core'
import { PHONES } from '@clinic/shared/fixtures'
import { describe, expect, it } from 'vitest'
import { row, rows } from './helpers/forms.js'
import { insertPatient, link, portalAs } from './helpers/portal.js'
import { useLocalD1, type TestWorker } from './helpers/worker.js'

const d1 = useLocalD1()

function last(t: TestWorker, name: string): unknown {
  const found = t.calls.filter((c) => c.name === name).at(-1)
  if (found === undefined) throw new Error(`nothing rendered with ${name}`)
  return found.vm
}

const pathOf = (t: TestWorker) => {
  const body = (last(t, 'staffPortal.record') as StaffRecordVM).body
  if (body.section !== 'path') throw new Error(`section ${body.section}`)
  return body
}

let numbers = 0
async function office() {
  const doctor = await portalAs(d1(), 'doctor')
  const assistant = await portalAs(d1(), 'assistant', doctor)
  numbers += 1
  const p = await insertPatient(doctor.db, {
    number: String(2_720_000 + numbers),
    first: 'سارا',
    last: 'نمونه',
    key: 'سارانمونه',
    mobile: PHONES.mobile,
  })
  return { doctor, assistant, p }
}

/** English date fields (Gregorian on an English page, P16). */
const on = (date: string) => {
  const [year = '', month = '', day = ''] = date.split('-')
  return { year, month, day }
}

describe('cr-8-T32: the surgical pathway (R93, BA-84)', () => {
  it('BA-84: a doctor moves a record through every stage; surgery_booked needs a date and a configured place; each change is dated; an assistant gets 403 setting it and sees the stage', async () => {
    const { doctor, assistant, p } = await office()
    const url = `/en/staff/patients/${String(p)}/path/`

    expect((await doctor.post(url, { stage: 'surgery_booked' })).statusCode).toBe(422)
    expect(pathOf(doctor).form.errors).toEqual(
      expect.arrayContaining([
        { field: 'day', code: 'required' },
        { field: 'place', code: 'required' },
      ]),
    )
    expect(
      (await doctor.post(url, { stage: 'surgery_booked', ...on('2026-12-20'), place: 'nowhere' }))
        .statusCode,
    ).toBe(422)
    expect(pathOf(doctor).form.errors).toEqual([{ field: 'place', code: 'invalid' }])
    expect((await doctor.post(url, { stage: 'operated' })).statusCode).toBe(422)
    expect((await doctor.post(url, { stage: 'nonsense' })).statusCode).toBe(422)

    const steps: Record<string, string>[] = [
      { stage: 'consultation' },
      { stage: 'recommended' },
      { stage: 'surgery_booked', ...on('2026-12-20'), place: 'negah', procedure: 'Sample lid' },
      { stage: 'operated', ...on('2026-12-20') },
      { stage: 'follow_up_done' },
      { stage: 'none' },
    ]
    for (const [i, step] of steps.entries()) {
      doctor.setNow(Date.parse('2026-12-12T08:30:00Z') + i * 60_000)
      const r = await doctor.post(url, step)
      expect(r.statusCode, step.stage).toBe(303)
      expect(r.headers.location).toBe(url)
    }
    doctor.setNow(Date.parse('2026-12-12T08:30:00Z'))
    expect(
      await rows(
        doctor.db,
        `SELECT stage, surgery_date, place_key, procedure, author FROM pathway_event
         WHERE patient_id = ${String(p)} ORDER BY id`,
      ),
    ).toEqual([
      {
        stage: 'consultation',
        surgery_date: null,
        place_key: null,
        procedure: '',
        author: doctor.loginId,
      },
      {
        stage: 'recommended',
        surgery_date: null,
        place_key: null,
        procedure: '',
        author: doctor.loginId,
      },
      {
        stage: 'surgery_booked',
        surgery_date: '2026-12-20',
        place_key: 'negah',
        procedure: 'Sample lid',
        author: doctor.loginId,
      },
      {
        stage: 'operated',
        surgery_date: '2026-12-20',
        place_key: null,
        procedure: '',
        author: doctor.loginId,
      },
      {
        stage: 'follow_up_done',
        surgery_date: null,
        place_key: null,
        procedure: '',
        author: doctor.loginId,
      },
      { stage: 'none', surgery_date: null, place_key: null, procedure: '', author: doctor.loginId },
    ])
    expect(
      await rows(
        doctor.db,
        `SELECT count(DISTINCT at) AS n FROM pathway_event WHERE patient_id = ${String(p)}`,
      ),
    ).toEqual([{ n: 6 }])
    expect(
      await row(doctor.db, "SELECT count(*) AS n FROM audit WHERE action = 'pathway_set'"),
    ).toEqual({ n: 6 })

    // The assistant: 403 setting, and sees the stage and its history.
    const before = await rows(doctor.db, 'SELECT id FROM pathway_event')
    expect((await assistant.post(url, { stage: 'consultation' })).statusCode).toBe(403)
    expect(await rows(doctor.db, 'SELECT id FROM pathway_event')).toEqual(before)
    doctor.setNow(Date.parse('2026-12-12T08:45:00Z'))
    await doctor.post(url, { stage: 'recommended' })
    expect((await assistant.get(url)).statusCode).toBe(200)
    const seen = pathOf(assistant)
    expect(seen.canSet).toBe(false)
    expect(seen.events[0]).toMatchObject({
      stage: 'recommended',
      by: { login: { id: doctor.loginId, role: 'doctor' } },
    })
    expect(seen.hospitals).toEqual(['negah'])
    expect((last(assistant, 'staffPortal.record') as StaffRecordVM).patient.stage).toBe(
      'recommended',
    )
  })
})

describe('cr-8-T32: follow-ups after surgery (R94, BA-85)', () => {
  it('BA-85: operated today proposes follow-ups at 1, 7, 30 and 90 days; the list shows the first two with phone and no booking; booking one marks it booked', async () => {
    const { doctor, assistant, p } = await office()
    const url = `/en/staff/patients/${String(p)}/path/`
    expect((await doctor.post(url, { stage: 'operated', ...on('2026-12-12') })).statusCode).toBe(
      303,
    )
    expect(
      await rows(
        doctor.db,
        `SELECT kind, due_on, booking_id FROM follow_up WHERE patient_id = ${String(p)} ORDER BY due_on`,
      ),
    ).toEqual([
      { kind: 'post_op', due_on: '2026-12-13', booking_id: null },
      { kind: 'post_op', due_on: '2026-12-19', booking_id: null },
      { kind: 'post_op', due_on: '2027-01-11', booking_id: null },
      { kind: 'post_op', due_on: '2027-03-12', booking_id: null },
    ])
    await doctor.get(url)
    expect(pathOf(doctor).followUps.map((f) => f.dueOn)).toEqual([
      '2026-12-13',
      '2026-12-19',
      '2027-01-11',
      '2027-03-12',
    ])

    expect((await assistant.get('/en/staff/follow-ups/')).statusCode).toBe(200)
    const list = last(assistant, 'staffPortal.followUps') as StaffFollowUpsVM
    expect(list.items.map((i) => [i.dueOn, i.booking, i.patient.id, i.patient.tel])).toEqual([
      ['2026-12-13', null, p, PHONES.mobile],
      ['2026-12-19', null, p, PHONES.mobile],
    ])
    expect(list.chrome.counts?.followUpsDue).toBe(0)

    // Booking the second through the staff booking form (hidden follow_up and patient).
    const second = list.items[1]?.id ?? 0
    const booked = await assistant.post('/staff/bookings/', {
      slot: '2026-12-19T16:00',
      child: 'no',
      reason: 'post-op',
      doctor: '1',
      patient: String(p),
      follow_up: String(second),
    })
    expect(booked.statusCode).toBe(303)
    const b = await row<{ id: number }>(doctor.db, 'SELECT max(id) AS id FROM booking')
    expect(
      await row(doctor.db, `SELECT booking_id FROM follow_up WHERE id = ${String(second)}`),
    ).toEqual({
      booking_id: b?.id,
    })
    await assistant.get('/en/staff/follow-ups/')
    expect(
      (last(assistant, 'staffPortal.followUps') as StaffFollowUpsVM).items.map((i) => [
        i.dueOn,
        i.booking?.id ?? null,
      ]),
    ).toEqual([
      ['2026-12-13', null],
      ['2026-12-19', b?.id],
    ])
    // A follow-up of another record, or one already booked: 404, nothing booked.
    const count = await row(doctor.db, 'SELECT count(*) AS n FROM booking')
    const again = await assistant.post('/staff/bookings/', {
      slot: '2026-12-19T16:30',
      child: 'no',
      reason: 'post-op',
      doctor: '1',
      patient: String(p),
      follow_up: String(second),
    })
    expect(again.statusCode).toBe(404)
    expect(await row(doctor.db, 'SELECT count(*) AS n FROM booking')).toEqual(count)

    // Overdue ones count in the chrome (due by today, no booking); a booked one does not.
    await doctor.db
      .prepare("UPDATE follow_up SET due_on = '2026-12-11' WHERE patient_id = ?1")
      .bind(p)
      .run()
    await assistant.get('/en/staff/follow-ups/')
    const overdue = last(assistant, 'staffPortal.followUps') as StaffFollowUpsVM
    expect(overdue.chrome.counts?.followUpsDue).toBe(3)
    expect(overdue.items.map((i) => i.booking?.id ?? null)).toEqual([null, null, null])
  })
})

describe('cr-8-T32: the next step (R95, BA-86)', () => {
  it('BA-86 data: surgery_booked gives the date, place and stage in nextStep; at none no stage line; the doctor’s next check-up shows with its note, then clears', async () => {
    const { doctor, assistant, p } = await office()
    const patient = await portalAs(d1(), 'patient', doctor)
    await link(doctor.db, patient.loginId, p)
    const url = `/en/staff/patients/${String(p)}/path/`

    await patient.get('/portal/')
    expect((last(patient, 'portal.home') as PortalHomeVM).nextStep).toBeNull()

    await doctor.post(url, { stage: 'surgery_booked', ...on('2026-12-20'), place: 'negah' })
    await patient.get('/portal/')
    expect((last(patient, 'portal.home') as PortalHomeVM).nextStep).toEqual({
      dueOn: null,
      note: '',
      stage: 'surgery_booked',
      surgery: { date: '2026-12-20', place: 'negah' },
    })

    await doctor.post(url, { stage: 'none' })
    const next = `/en/staff/patients/${String(p)}/path/next-step/`
    expect((await doctor.post(next, { op: 'set' })).statusCode).toBe(422)
    expect(pathOf(doctor).form.errors).toEqual([{ field: 'day', code: 'required' }])
    expect(
      (await doctor.post(next, { op: 'set', ...on('2027-01-05'), note: 'ب'.repeat(301) }))
        .statusCode,
    ).toBe(422)
    expect((await assistant.post(next, { op: 'set', ...on('2027-01-05') })).statusCode).toBe(403)
    expect(
      (
        await doctor.post(next, {
          op: 'set',
          ...on('2027-01-05'),
          note: 'Sample: bring your glasses',
        })
      ).statusCode,
    ).toBe(303)
    // Set again: the earlier one is replaced.
    await doctor.post(next, { op: 'set', ...on('2027-01-06'), note: 'Sample: bring your glasses' })
    await patient.get('/portal/')
    expect((last(patient, 'portal.home') as PortalHomeVM).nextStep).toEqual({
      dueOn: '2027-01-06',
      note: 'Sample: bring your glasses',
      stage: 'none',
      surgery: null,
    })
    expect(await rows(doctor.db, 'SELECT due_on FROM follow_up WHERE cleared_at IS NULL')).toEqual([
      { due_on: '2027-01-06' },
    ])

    expect((await doctor.post(next, { op: 'clear' })).statusCode).toBe(303)
    await patient.get('/portal/')
    expect((last(patient, 'portal.home') as PortalHomeVM).nextStep).toBeNull()
    expect(
      await row(
        doctor.db,
        "SELECT fields FROM audit WHERE action = 'pathway_set' ORDER BY id DESC LIMIT 1",
      ),
    ).toEqual({ fields: 'next_step' })
  })
})

describe("bug cr-8-audience-2-p1-1 (R95, DS-85): the patient's next step", () => {
  it("cr-8-audience-2-p1-1: after an operation two days ago (first automatic check-up already past), the doctor's next step in 15 days shows with its line; with no requested row and only past dates, no due date", async () => {
    const { doctor, p } = await office()
    const patient = await portalAs(d1(), 'patient', doctor)
    await link(doctor.db, patient.loginId, p)
    const url = `/en/staff/patients/${String(p)}/path/`
    const home = async () => {
      await patient.get('/portal/')
      return (last(patient, 'portal.home') as PortalHomeVM).nextStep
    }

    // FIXED_NOW is 2026-12-12 (Tehran); operated on 2026-12-10: the 1-day one (12-11) is past.
    expect((await doctor.post(url, { stage: 'operated', ...on('2026-12-10') })).statusCode).toBe(
      303,
    )
    expect(
      await rows(
        doctor.db,
        `SELECT due_on FROM follow_up WHERE patient_id = ${String(p)} ORDER BY due_on`,
      ),
    ).toEqual([
      { due_on: '2026-12-11' },
      { due_on: '2026-12-17' },
      { due_on: '2027-01-09' },
      { due_on: '2027-03-10' },
    ])
    // Without the doctor's next step: the earliest automatic one still ahead, never the past one.
    expect((await home())?.dueOn).toBe('2026-12-17')

    const line = 'نمونه: بخیه‌ها را می‌بینیم. قطره را طبق دستور ادامه دهید.'
    const next = `/en/staff/patients/${String(p)}/path/next-step/`
    expect(
      (await doctor.post(next, { op: 'set', ...on('2026-12-27'), note: line })).statusCode,
    ).toBe(303)
    expect(await home()).toEqual({
      dueOn: '2026-12-27',
      note: line,
      stage: 'operated',
      surgery: null,
    })

    // No requested row and every open date past: no due date (the stage still shows).
    expect((await doctor.post(next, { op: 'clear' })).statusCode).toBe(303)
    await doctor.db
      .prepare("UPDATE follow_up SET due_on = '2026-12-11' WHERE patient_id = ?1")
      .bind(p)
      .run()
    expect(await home()).toEqual({ dueOn: null, note: '', stage: 'operated', surgery: null })
  })
})

describe('change request follow-up-book-link (contract 1.17.0): GET /{plang}/staff/follow-ups/{fid}/book/', () => {
  async function followUp(
    t: TestWorker,
    p: number,
    due: string,
    kind: 'post_op' | 'requested' = 'post_op',
  ): Promise<number> {
    const made = await t.db
      .prepare(
        `INSERT INTO follow_up (patient_id, kind, due_on, created_at, created_by)
         VALUES (?1, ?2, ?3, 0, (SELECT min(id) FROM login)) RETURNING id`,
      )
      .bind(p, kind, due)
      .first<{ id: number }>()
    return made?.id ?? 0
  }
  const formOf = (t: TestWorker) => last(t, 'staff.bookingForm') as StaffBookingFormVM

  it('opens the booking form at the first free time on or after the due date with the follow-up and record filled in; its POST marks the follow-up booked', async () => {
    const { doctor, assistant, p } = await office()
    // FIXED_NOW is Saturday 12 December 12:00; the office works Saturday, Monday and Wednesday.
    const fid = await followUp(doctor, p, '2026-12-13')
    const res = await assistant.get(`/en/staff/follow-ups/${String(fid)}/book/`)
    expect(res.statusCode).toBe(200)
    const vm = formOf(assistant)
    expect(vm.fixedSlot?.value).toBe('2026-12-14T16:00')
    expect(vm.doctor?.id).toBe(1)
    expect(vm.patient?.id).toBe(p)
    expect(vm.form.values).toEqual({
      slot: '2026-12-14T16:00',
      doctor: '1',
      first: 'سارا',
      last: 'نمونه',
      first_en: '',
      last_en: '',
      follow_up: String(fid),
      patient: String(p),
      name: 'سارا نمونه',
      tel: PHONES.mobile,
      reason: 'post-op',
    })
    expect(
      await rows(doctor.db, `SELECT action, patient_id FROM audit WHERE action = 'open'`),
    ).toEqual([{ action: 'open', patient_id: p }])
    const head = await assistant.app.inject({
      method: 'HEAD',
      url: `/staff/follow-ups/${String(fid)}/book/`,
      headers: assistant.headers,
    })
    expect(head.statusCode).toBe(200)

    // The usual POST with what the form carries (and the child question answered).
    const booked = await assistant.post('/staff/bookings/', {
      ...(vm.form.values as Record<string, string>),
      child: 'no',
    })
    expect(booked.statusCode).toBe(303)
    const b = await row<{ id: number; patient_id: number }>(
      doctor.db,
      'SELECT id, patient_id FROM booking ORDER BY id DESC LIMIT 1',
    )
    expect(b?.patient_id).toBe(p)
    expect(
      await row(doctor.db, `SELECT booking_id FROM follow_up WHERE id = ${String(fid)}`),
    ).toEqual({
      booking_id: b?.id,
    })
    // Booked now: 404.
    expect((await assistant.get(`/staff/follow-ups/${String(fid)}/book/`)).statusCode).toBe(404)
  })

  it('an overdue follow-up looks from now; a `requested` one leaves the reason empty', async () => {
    const { doctor, assistant, p } = await office()
    const fid = await followUp(doctor, p, '2026-12-01', 'requested')
    expect((await assistant.get(`/staff/follow-ups/${String(fid)}/book/`)).statusCode).toBe(200)
    expect(formOf(assistant).fixedSlot?.value).toBe('2026-12-12T16:00')
    expect(formOf(assistant).form.values.reason).toBe('')
  })

  it('no free time within 45 days: 303 to the day list at the due date, or today when it has passed; nothing written', async () => {
    const { doctor, assistant, p } = await office()
    // (cr-11, Q24) Due inside the staff's 12 months: its first free time is found.
    const month6 = await followUp(doctor, p, '2027-06-01')
    expect((await assistant.get(`/staff/follow-ups/${String(month6)}/book/`)).statusCode).toBe(200)
    expect(formOf(assistant).fixedSlot?.value.startsWith('2027-06-')).toBe(true)
    const opened = () => rows(doctor.db, "SELECT id FROM audit WHERE action = 'open'")
    const before = await opened()
    // Due after them: the day list at the due date.
    const far = await followUp(doctor, p, '2028-06-01')
    const res = await assistant.get(`/en/staff/follow-ups/${String(far)}/book/`)
    expect(res.statusCode).toBe(303)
    expect(res.headers.location).toBe('/en/staff/day/2028-06-01/')
    // Every time of the next 46 days closed: today's day list.
    await doctor.db
      .prepare(
        `INSERT INTO closure (starts_at, ends_at, created_at, doctor_id) VALUES (?1, ?2, 0, 1)`,
      )
      .bind(1_765_000_000, 1_900_000_000)
      .run()
    const late = await followUp(doctor, p, '2026-12-01')
    const closed = await assistant.get(`/staff/follow-ups/${String(late)}/book/`)
    expect(closed.statusCode).toBe(303)
    expect(closed.headers.location).toBe('/staff/day/2026-12-12/')
    expect(await opened()).toEqual(before)
  })

  it('unknown, cleared or booked follow-up, a merged record, other methods, and roles', async () => {
    const { doctor, assistant, p } = await office()
    const cleared = await followUp(doctor, p, '2026-12-13')
    await doctor.db.prepare('UPDATE follow_up SET cleared_at = 1 WHERE id = ?1').bind(cleared).run()
    expect((await assistant.get('/staff/follow-ups/999999/book/')).statusCode).toBe(404)
    expect((await assistant.get('/staff/follow-ups/x/book/')).statusCode).toBe(404)
    expect((await assistant.get(`/staff/follow-ups/${String(cleared)}/book/`)).statusCode).toBe(404)
    const kept = await insertPatient(doctor.db, {
      number: '2729999',
      first: 'Sample',
      last: 'Kept',
      key: 'samplekept',
    })
    const merged = await followUp(doctor, p, '2026-12-13')
    await doctor.db.prepare('UPDATE patient SET merged_into = ?1 WHERE id = ?2').bind(kept, p).run()
    expect((await assistant.get(`/staff/follow-ups/${String(merged)}/book/`)).statusCode).toBe(404)
    expect((await assistant.post(`/staff/follow-ups/${String(merged)}/book/`, {})).statusCode).toBe(
      405,
    )
  })
})
