// cr-8-T17: a calendar per doctor and the public booking's cr-8 fields, through the fetch handler
// on local D1 (R68/BA-60, R71/BA-64, R91/BA-81, R92/BA-83; openapi.yaml /{plang}/staff/doctors/,
// /{plang}/staff/doctors/{did}/hours/, "(cr-8) Changes to paths that already exist"; D39). Test
// data only: names marked نمونه or Sample, 0912 000 00xx phones.
import type { StaffDayVM } from '@clinic/shared/core'
import { BODIES, FIXED_NOW, NAMES } from '@clinic/shared/fixtures'
import { describe, expect, it } from 'vitest'
import { count, lastVm, post, row, rows } from './helpers/forms.js'
import { insertPatient, portalAs } from './helpers/portal.js'
import { staffVm, tehran } from './helpers/staff.js'
import { testWorker, useLocalD1, type TestWorker } from './helpers/worker.js'

const d1 = useLocalD1()

/** The Saturday after FIXED_NOW (Saturday 12 December 2026): an office day of doctor 1. */
const SATURDAY = '2026-12-19'

async function addDoctor(
  t: TestWorker,
  title: 'doctor' | 'optometrist',
  name = 'Sample',
): Promise<number> {
  const made = await t.db
    .prepare(
      `INSERT INTO doctor (title, name_fa, name_en, active, created_at)
       VALUES (?1, ?2, ?3, 1, 0) RETURNING id`,
    )
    .bind(title, `${name} نمونه`, name)
    .first<{ id: number }>()
  if (made === null) throw new Error('doctor not stored')
  return made.id
}

const freeTimes = (vm: StaffDayVM): string[] =>
  vm.rows.flatMap((r) => (r.kind === 'free' ? [r.slot.slice(11)] : []))

/** A staff booking at `time` on SATURDAY with `doctor`. */
const staffBooking = (time: string, doctor: number, tel = '0912 000 0011') => ({
  slot: `${SATURDAY}T${time}`,
  name: NAMES.fa,
  tel,
  child: 'no',
  reason: 'eyelids',
  doctor: String(doctor),
})

describe('cr-8-T17: a calendar per doctor (R68, BA-60)', () => {
  it('BA-60: a second doctor given Saturday 16:00 to 17:00 offers only those times; a doctor with no hours offers nothing', async () => {
    const s = await portalAs(d1(), 'assistant')
    const second = await addDoctor(s, 'doctor')
    const none = await addDoctor(s, 'doctor', 'Empty')
    const saved = await s.post(`/staff/doctors/${String(second)}/hours/`, {
      sat_opens: '16:00',
      sat_closes: '17:00',
      slot_minutes: '15',
    })
    expect(saved.statusCode).toBe(303)
    expect(saved.headers.location).toBe('/staff/doctors/')

    expect((await s.get(`/staff/day/${SATURDAY}/${String(second)}/`)).statusCode).toBe(200)
    expect(freeTimes(staffVm(s.calls, 'staff.day'))).toEqual(['16:00', '16:15', '16:30', '16:45'])
    // Not a working day of the second doctor: nothing offered.
    await s.get(`/staff/day/2026-12-21/${String(second)}/`)
    expect(freeTimes(staffVm(s.calls, 'staff.day'))).toEqual([])

    // A doctor with no hours: no time on its day list, and no booking form for any time.
    await s.get(`/staff/day/${SATURDAY}/${String(none)}/`)
    expect(staffVm(s.calls, 'staff.day').rows).toEqual([])
    expect((await s.get(`/staff/bookings/new/${SATURDAY}/1600/${String(none)}/`)).statusCode).toBe(
      404,
    )
    const refused = await s.post('/staff/bookings/', staffBooking('16:00', none))
    expect(refused.statusCode).toBe(409)
    expect(await count(s.db, 'booking')).toBe(0)

    // Doctor 1's day keeps the configured hours (D39): 16:00 to 19:30 in 15 minutes.
    await s.get(`/staff/day/${SATURDAY}/1/`)
    expect(freeTimes(staffVm(s.calls, 'staff.day'))).toHaveLength(14)
  })

  it('BA-60: 16:00 with doctor 1 and 16:00 with the second doctor both succeed; a second booking at the same doctor and time is refused (409 taken)', async () => {
    const s = await portalAs(d1(), 'assistant')
    const second = await addDoctor(s, 'doctor')
    await s.post(`/staff/doctors/${String(second)}/hours/`, {
      sat_opens: '16:00',
      sat_closes: '17:00',
      slot_minutes: '15',
    })
    const first = await s.post('/staff/bookings/', staffBooking('16:00', 1))
    expect(first.statusCode).toBe(303)
    const other = await s.post('/staff/bookings/', staffBooking('16:00', second, '0912 000 0012'))
    expect(other.statusCode).toBe(303)
    expect(other.headers.location).toBe(`/staff/day/${SATURDAY}/`)
    const again = await s.post('/staff/bookings/', staffBooking('16:00', second, '0912 000 0013'))
    expect(again.statusCode).toBe(409)
    expect(staffVm(s.calls, 'staff.bookingForm').form.problem).toBe('taken')
    expect(await rows(s.db, 'SELECT doctor_id, starts_at FROM booking ORDER BY doctor_id')).toEqual(
      [
        { doctor_id: 1, starts_at: tehran(`${SATURDAY}T16:00`) },
        { doctor_id: second, starts_at: tehran(`${SATURDAY}T16:00`) },
      ],
    )
    // The all-doctors day lists both bookings, each naming its doctor.
    await s.get(`/staff/day/${SATURDAY}/`)
    const day = staffVm(s.calls, 'staff.day')
    const doctors = day.rows.flatMap((r) =>
      r.kind === 'booking' && 'doctor' in r.booking
        ? [(r.booking as { doctor: { id: number } }).doctor.id]
        : [],
    )
    expect(doctors.sort()).toEqual([1, second].sort())
  })

  it('R68: a closure of one doctor closes only that doctor; a whole-office closure closes every doctor', async () => {
    const s = await portalAs(d1(), 'assistant')
    const second = await addDoctor(s, 'doctor')
    await s.post(`/staff/doctors/${String(second)}/hours/`, {
      sat_opens: '16:00',
      sat_closes: '17:00',
      slot_minutes: '15',
    })
    const closed = await s.post('/staff/closures/', {
      date: SATURDAY,
      span: 'hours',
      from: '16:00',
      to: '16:30',
      doctor: String(second),
    })
    expect(closed.statusCode).toBe(303)
    await s.get(`/staff/day/${SATURDAY}/${String(second)}/`)
    expect(freeTimes(staffVm(s.calls, 'staff.day'))).toEqual(['16:30', '16:45'])
    await s.get(`/staff/day/${SATURDAY}/1/`)
    expect(freeTimes(staffVm(s.calls, 'staff.day'))).toContain('16:00')
    // An unknown doctor on the closure form is a field error; nothing is stored.
    const bad = await s.post('/staff/closures/', {
      date: SATURDAY,
      span: 'day',
      doctor: '999',
    })
    expect(bad.statusCode).toBe(422)
    expect(await row(s.db, 'SELECT count(*) AS n FROM closure')).toEqual({ n: 1 })
  })

  it('openapi /staff/doctors/{did}/hours/: doctor 1’s hours are the configuration’s (404), bad hours are 422, an unknown doctor 404; the list marks doctor 1 configured', async () => {
    const s = await portalAs(d1(), 'admin')
    const second = await addDoctor(s, 'optometrist')
    expect((await s.post('/staff/doctors/1/hours/', { slot_minutes: '15' })).statusCode).toBe(404)
    expect((await s.post('/staff/doctors/999/hours/', { slot_minutes: '15' })).statusCode).toBe(404)
    const bad = await s.post(`/staff/doctors/${String(second)}/hours/`, {
      sat_opens: '17:00',
      sat_closes: '16:00',
      slot_minutes: '7',
    })
    expect(bad.statusCode).toBe(422)
    // (1.14.0, bug cr-8-sit5-accessibility-1) The 422 names the doctor whose form was sent.
    const refused = s.calls.filter((c) => c.name === 'staffPortal.doctors').at(-1)?.vm as {
      form: { values: Record<string, unknown> }
    }
    expect(refused.form.values).toMatchObject({
      doctor: String(second),
      sat_opens: '17:00',
      slot_minutes: '7',
    })
    expect(await row(s.db, 'SELECT count(*) AS n FROM doctor_hours')).toEqual({ n: 0 })
    expect((await s.get('/en/staff/doctors/')).statusCode).toBe(200)
    const list = s.calls.filter((c) => c.name === 'staffPortal.doctors').at(-1)?.vm as {
      doctors: { doctor: { id: number }; configured: boolean; hours: unknown[] }[]
      chrome: { lang: string }
    }
    expect(list.chrome.lang).toBe('en')
    expect(list.doctors.map((d) => [d.doctor.id, d.configured])).toEqual([
      [1, true],
      [second, false],
    ])
    expect(list.doctors[0]?.hours).toHaveLength(3)
  })

  it('cr-8-T29-regression-1 (BA-60): a second doctor whose hours were just saved is listed configured, with those hours', async () => {
    const s = await portalAs(d1(), 'assistant')
    const second = await addDoctor(s, 'doctor')
    const none = await addDoctor(s, 'doctor', 'Empty')
    const saved = await s.post(`/en/staff/doctors/${String(second)}/hours/`, {
      sat_opens: '16:00',
      sat_closes: '17:00',
      slot_minutes: '15',
    })
    expect(saved.statusCode).toBe(303)
    expect((await s.get('/en/staff/doctors/')).statusCode).toBe(200)
    const list = s.calls.filter((c) => c.name === 'staffPortal.doctors').at(-1)?.vm as {
      doctors: {
        doctor: { id: number }
        configured: boolean
        hours: unknown[]
        slotMinutes: number
      }[]
    }
    const lineOf = (id: number) => list.doctors.find((d) => d.doctor.id === id)
    expect(lineOf(second)).toMatchObject({
      configured: true,
      hours: [{ day: 'sat', opens: '16:00', closes: '17:00' }],
      slotMinutes: 15,
    })
    expect(lineOf(none)?.configured).toBe(false)
    expect(lineOf(1)?.configured).toBe(true)
  })
})

describe('cr-8-T17b: a booking moves to another doctor at the same time (R68, BA-60; openapi 1.9.0)', () => {
  /** An assistant, a second doctor working Saturday 16:00 to 17:00, and doctor 1's bookings. */
  async function setUp() {
    const s = await portalAs(d1(), 'assistant')
    const second = await addDoctor(s, 'doctor')
    await s.post(`/staff/doctors/${String(second)}/hours/`, {
      sat_opens: '16:00',
      sat_closes: '17:00',
      slot_minutes: '15',
    })
    let phones = 20
    const onDoctor = async (time: string, doctor = 1): Promise<number> => {
      phones += 1
      const res = await s.post(
        '/staff/bookings/',
        staffBooking(time, doctor, `0912 000 00${String(phones)}`),
      )
      expect(res.statusCode).toBe(303)
      const made = await row<{ id: number }>(
        s.db,
        `SELECT id FROM booking WHERE doctor_id = ${String(doctor)} AND starts_at = ${String(tehran(`${SATURDAY}T${time}`))}`,
      )
      if (made === null) throw new Error('booking not stored')
      return made.id
    }
    const moves = () => rows(s.db, "SELECT action, fields FROM audit WHERE action = 'booking_move'")
    const doctorOf = async (id: number) =>
      (
        await row<{ doctor_id: number }>(
          s.db,
          `SELECT doctor_id FROM booking WHERE id = ${String(id)}`,
        )
      )?.doctor_id
    return { s, second, onDoctor, moves, doctorOf }
  }

  it('R68/BA-60: a booking at 16:00 moved to a doctor free at 16:00 gets that doctor and writes booking_move; 303 saved to its day or to `back`', async () => {
    const { s, second, onDoctor, moves, doctorOf } = await setUp()
    const id = await onDoctor('16:00')
    const res = await s.post(`/staff/bookings/${String(id)}/move/`, { doctor: String(second) })
    expect(res.statusCode).toBe(303)
    expect(res.headers.location).toBe(`/staff/day/${SATURDAY}/`)
    expect(await doctorOf(id)).toBe(second)
    expect(await moves()).toEqual([{ action: 'booking_move', fields: 'doctor' }])
    expect(await row(s.db, 'SELECT notice FROM staff_notice')).toEqual({ notice: 'saved' })
    // Back to doctor 1, under /en/, returning to a day path; any other `back` is ignored.
    const back = await s.post(`/en/staff/bookings/${String(id)}/move/`, {
      doctor: '1',
      back: `/en/staff/day/${SATURDAY}/1/`,
    })
    expect(back.headers.location).toBe(`/en/staff/day/${SATURDAY}/1/`)
    expect(await doctorOf(id)).toBe(1)
    const elsewhere = await s.post(`/staff/bookings/${String(id)}/move/`, {
      doctor: String(second),
      back: 'https://example.com/',
    })
    expect(elsewhere.headers.location).toBe(`/staff/day/${SATURDAY}/`)
    // The same doctor as now: nothing changes, the same 303, no audit line.
    const same = await s.post(`/staff/bookings/${String(id)}/move/`, { doctor: String(second) })
    expect(same.statusCode).toBe(303)
    expect(same.headers.location).toBe(`/staff/day/${SATURDAY}/`)
    expect(await moves()).toHaveLength(3)
  })

  it('BA-60: to a doctor with a booked booking, a closure or no hours at that time answers 409 problem taken and changes nothing', async () => {
    const { s, second, onDoctor, moves, doctorOf } = await setUp()
    const none = await addDoctor(s, 'doctor', 'Empty')
    await onDoctor('16:15', second)
    const busy = await onDoctor('16:15')
    const closed = await onDoctor('16:30')
    const offGrid = await onDoctor('17:30')
    expect(
      (
        await s.post('/staff/closures/', {
          date: SATURDAY,
          span: 'hours',
          from: '16:30',
          to: '16:45',
          doctor: String(second),
        })
      ).statusCode,
    ).toBe(303)
    const cases: [number, number][] = [
      [busy, second],
      [closed, second],
      [offGrid, second],
      [busy, none],
    ]
    for (const [id, doctor] of cases) {
      const res = await s.post(`/staff/bookings/${String(id)}/move/`, { doctor: String(doctor) })
      expect(res.statusCode, `${String(id)} to ${String(doctor)}`).toBe(409)
      const day = staffVm(s.calls, 'staff.day')
      expect(day.problem).toBe('taken')
      expect(day.date).toBe(SATURDAY)
      expect(await doctorOf(id)).toBe(1)
    }
    // A whole-office closure closes every doctor.
    const office = await onDoctor('16:45')
    // (cr-11-T112, Q22) The visit to be moved stands inside: the question must be answered.
    await s.post('/staff/closures/', {
      date: SATURDAY,
      span: 'hours',
      from: '16:45',
      to: '17:00',
      stand: 'yes',
    })
    expect(
      (await s.post(`/staff/bookings/${String(office)}/move/`, { doctor: String(second) }))
        .statusCode,
    ).toBe(409)
    expect(await moves()).toEqual([])
  })

  it('BA-60: a cancelled booking is 409 not_booked, an arrived one 409 already; unknown booking or doctor and an inactive doctor 404; no doctor 422', async () => {
    const { s, second, onDoctor, moves, doctorOf } = await setUp()
    const cancelled = await onDoctor('16:00')
    await s.db
      .prepare("UPDATE booking SET status = 'cancelled' WHERE id = ?1")
      .bind(cancelled)
      .run()
    const arrived = await onDoctor('16:15')
    const p = await insertPatient(s.db, {
      number: '2400001',
      first: 'Sample',
      last: 'Moved',
      key: 'samplemoved',
    })
    await s.db
      .prepare(
        "UPDATE booking SET patient_id = ?1, visit_state = 'arrived', arrived_at = 1 WHERE id = ?2",
      )
      .bind(p, arrived)
      .run()
    const move = (id: number, body: Record<string, string>) =>
      s.post(`/staff/bookings/${String(id)}/move/`, body)

    expect((await move(cancelled, { doctor: String(second) })).statusCode).toBe(409)
    expect(staffVm(s.calls, 'staff.day').problem).toBe('not_booked')
    expect((await move(arrived, { doctor: String(second) })).statusCode).toBe(409)
    expect(staffVm(s.calls, 'staff.day').problem).toBe('already')

    const free = await onDoctor('16:30')
    expect((await move(999_999, { doctor: String(second) })).statusCode).toBe(404)
    expect((await move(free, { doctor: '999' })).statusCode).toBe(404)
    const inactive = await addDoctor(s, 'doctor', 'Gone')
    await s.db.prepare('UPDATE doctor SET active = 0 WHERE id = ?1').bind(inactive).run()
    expect((await move(free, { doctor: String(inactive) })).statusCode).toBe(404)
    expect((await move(free, {})).statusCode).toBe(422)
    expect((await move(free, { doctor: 'two' })).statusCode).toBe(422)
    expect(staffVm(s.calls, 'staff.day').problem).toBeNull()
    expect(await doctorOf(free)).toBe(1)
    expect(await moves()).toEqual([])
    // GET of the path goes to the day.
    expect((await s.get(`/staff/bookings/${String(free)}/move/`)).headers.location).toBe(
      '/staff/day/',
    )
  })

  it('openapi 1.9.0: routine on doctor 1 in the staff booking form answers 422 with problem routine, no field error, nothing stored', async () => {
    const s = await portalAs(d1(), 'assistant')
    const res = await s.post('/staff/bookings/', { ...staffBooking('16:00', 1), reason: 'routine' })
    expect(res.statusCode).toBe(422)
    const form = staffVm(s.calls, 'staff.bookingForm').form
    expect(form.problem).toBe('routine')
    expect(form.errors).toEqual([])
    expect(await count(s.db, 'booking')).toBe(0)
  })
})

describe('cr-8-T17: the public booking (R91/BA-81, R71/BA-64, R92/BA-83)', () => {
  const book = (t: TestWorker, url: string, over: Record<string, string> = {}) =>
    post(t.app, url, { ...BODIES.booking, ...over })

  it('BA-81: reason routine on /booking/ is 422 problem routine and stores nothing', async () => {
    const t = await testWorker(d1())
    const res = await book(t, '/booking/', { reason: 'routine' })
    expect(res.statusCode).toBe(422)
    expect(lastVm(t.calls, 'booking').booking.problem).toBe('routine')
    expect(await count(t.db, 'booking')).toBe(0)
    // post-op (R94) is a reason of the main calendar.
    expect((await book(t, '/en/booking/', { reason: 'post-op' })).statusCode).toBe(303)
    expect(await row(t.db, 'SELECT reason, doctor_id FROM booking')).toEqual({
      reason: 'post-op',
      doctor_id: 1,
    })
  })

  it('BA-81: with optometrist hours /booking/routine/ offers only the optometrist’s times and books them; without, it shows the office number and POST is 409 routine_by_phone', async () => {
    const t = await testWorker(d1())
    // No optometrist yet: no times, routine not bookable, POST refused.
    expect((await t.app.inject({ url: '/booking/routine/' })).statusCode).toBe(200)
    const empty = lastVm(t.calls, 'booking')
    expect(empty).toMatchObject({ calendar: 'routine', routineBookable: false, weeks: [] })
    const byPhone = await book(t, '/booking/routine/', { slot: `${SATURDAY}T16:00` })
    expect(byPhone.statusCode).toBe(409)
    expect(lastVm(t.calls, 'booking').booking.problem).toBe('routine_by_phone')
    expect(await count(t.db, 'booking')).toBe(0)
    // /ar/ and /tg/ have no routine page.
    expect((await t.app.inject({ url: '/ar/booking/routine/' })).statusCode).toBe(404)

    const optometrist = await addDoctor(t, 'optometrist')
    await t.db
      .prepare(
        `INSERT INTO doctor_hours (doctor_id, weekday, opens, closes, slot_minutes)
         VALUES (?1, 'sun', '10:00', '11:00', 30)`,
      )
      .bind(optometrist)
      .run()
    await t.app.inject({ url: '/en/booking/routine/' })
    const page = lastVm(t.calls, 'booking')
    expect(page.routineBookable).toBe(true)
    const times = page.weeks.flatMap((w) => w.days.flatMap((d) => d.slots.map((s) => s.value)))
    expect(times.length).toBeGreaterThan(0)
    expect(times.every((v) => /T1[01]:(00|30)$/.test(v))).toBe(true)
    expect(times.every((v) => new Date(`${v.slice(0, 10)}T12:00:00Z`).getUTCDay() === 0)).toBe(true)
    // The main page also says routine is bookable (DS-71) and keeps doctor 1's times.
    await t.app.inject({ url: '/booking/' })
    expect(lastVm(t.calls, 'booking')).toMatchObject({ calendar: 'main', routineBookable: true })

    const slot = times[0] ?? ''
    // The reason is routine whatever was sent.
    const res = await book(t, '/en/booking/routine/', { slot, reason: 'eyelids' })
    expect(res.statusCode).toBe(303)
    expect(await row(t.db, 'SELECT reason, doctor_id, booked_by FROM booking')).toEqual({
      reason: 'routine',
      doctor_id: optometrist,
      booked_by: null,
    })
    // (cr-11-T20, BA-100) The confirmation says whom the visit is with.
    await t.app.inject({ url: String(res.headers.location) })
    expect(lastVm(t.calls, 'ticket')).toMatchObject({ whom: 'optometrist', whomName: '' })
    // Doctor 1's time on the routine page is not the optometrist's: taken (409).
    const wrong = await book(t, '/booking/routine/', {
      slot: `${SATURDAY}T16:00`,
      form_token: 'fixture-token-0000000009',
      tel: '0912 000 0012',
    })
    expect(wrong.statusCode).toBe(409)
    expect(lastVm(t.calls, 'booking').booking.problem).toBe('taken')
  })

  it('BA-64: patient_no is stored as a hint and links nothing; the answer is the same for an existing and an unknown number; a malformed one is a field error', async () => {
    const t = await testWorker(d1())
    await insertPatient(t.db, {
      number: '2345678',
      first: 'Sample',
      last: 'Hint',
      key: 'samplehint',
    })
    const known = await book(t, '/booking/', { patient_no: '۲۳۴۵۶۷۸' })
    const unknown = await book(t, '/booking/', {
      patient_no: '8765432',
      form_token: 'fixture-token-0000000003',
      slot: '2026-12-14T16:30',
      tel: '0912 000 0012',
    })
    expect([known.statusCode, unknown.statusCode]).toEqual([303, 303])
    const strip = (h: Record<string, unknown>) =>
      Object.fromEntries(
        Object.entries(h).filter(
          // (cr-11, Q6) The visit cookie is keyed on the view key, as the address is.
          ([k]) => k !== 'location' && k !== 'content-length' && k !== 'set-cookie',
        ),
      )
    expect(strip(known.headers)).toEqual(strip(unknown.headers))
    expect(String(known.headers.location)).toMatch(/^\/booking\/done\/[^/]+\/$/)
    expect(String(unknown.headers.location)).toMatch(/^\/booking\/done\/[^/]+\/$/)
    expect(
      await rows(t.db, 'SELECT patient_number_hint, patient_id FROM booking ORDER BY id'),
    ).toEqual([
      { patient_number_hint: '2345678', patient_id: null },
      { patient_number_hint: '8765432', patient_id: null },
    ])
    const bad = await book(t, '/booking/', {
      patient_no: '0123',
      form_token: 'fixture-token-0000000004',
    })
    expect(bad.statusCode).toBe(422)
    expect(lastVm(t.calls, 'booking').booking.errors).toContainEqual({
      field: 'patient_no',
      code: 'invalid',
    })
  })

  it('BA-83: ref_name is stored with source doctor only; op is stored as the surgery hint (R91)', async () => {
    const t = await testWorker(d1())
    await book(t, '/booking/', { source: 'doctor', ref_name: 'Dr Test', op: 'yes' })
    await book(t, '/booking/', {
      source: 'search',
      ref_name: 'Dr Ignored',
      form_token: 'fixture-token-0000000005',
      slot: '2026-12-14T16:30',
      tel: '0912 000 0012',
    })
    expect(
      await rows(t.db, 'SELECT heard_from, referral_name, surgery_hint FROM booking ORDER BY id'),
    ).toEqual([
      { heard_from: 'doctor', referral_name: 'Dr Test', surgery_hint: 'yes' },
      { heard_from: 'search', referral_name: null, surgery_hint: null },
    ])
  })

  it('openapi: /request/ and /abroad/request/ take the reasons routine and post-op', async () => {
    const t = await testWorker(d1())
    expect(
      (await post(t.app, '/request/', { ...BODIES.request, reason: 'routine' })).statusCode,
    ).toBe(303)
    expect(
      (
        await post(t.app, '/en/abroad/request/', {
          ...BODIES.abroad,
          reason: 'post-op',
        })
      ).statusCode,
    ).toBe(303)
    expect(await rows(t.db, 'SELECT reason FROM request ORDER BY id')).toEqual([
      { reason: 'routine' },
      { reason: 'post-op' },
    ])
    expect(FIXED_NOW).toBe('2026-12-12T08:30:00Z')
  })
})
