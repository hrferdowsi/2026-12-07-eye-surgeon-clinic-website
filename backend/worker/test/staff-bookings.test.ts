// The office's own bookings (cr-11-T158, T115; openapi.yaml Q21 and Q24). Test data only.
import { NAMES, PHONES } from '@clinic/shared/fixtures'
import { jalaliOf, type StaffBookingFormVM } from '@clinic/shared/core'
import { describe, expect, it } from 'vitest'
import { row, rows, run } from './helpers/forms.js'
import { insertPatient, portalAs } from './helpers/portal.js'
import { useLocalD1 } from './helpers/worker.js'

const d1 = useLocalD1()

/** The Saturday after FIXED_NOW: an office day of doctor 1. */
const SATURDAY = '2026-12-19'
const TIME = `${SATURDAY}T16:00`

const booking = (doctor: string, slot = TIME) => ({
  slot,
  name: NAMES.fa,
  tel: PHONES.mobile,
  child: 'no',
  reason: 'eyelids',
  doctor,
})

type Signed = Awaited<ReturnType<typeof portalAs>>

/** An assistant, and a second doctor with Saturday hours that hold `TIME`. */
async function setUp() {
  const s = await portalAs(d1(), 'assistant')
  const made = await s.db
    .prepare(
      `INSERT INTO doctor (title, name_fa, name_en, active, created_at)
       VALUES ('optometrist', 'Sample نمونه', 'Sample', 1, 0) RETURNING id`,
    )
    .first<{ id: number }>()
  if (made === null) throw new Error('doctor not stored')
  await run(
    s.db,
    `INSERT INTO doctor_hours (doctor_id, weekday, opens, closes, slot_minutes)
     VALUES (${String(made.id)}, 'sat', '16:00', '17:00', 15)`,
  )
  return { s, other: String(made.id) }
}

const newest = async (s: Signed): Promise<number> =>
  (await row<{ id: number }>(s.db, 'SELECT max(id) AS id FROM booking'))?.id ?? 0

async function book(s: Signed, doctor: string): Promise<number> {
  expect((await s.post('/staff/bookings/', booking(doctor))).statusCode).toBe(303)
  return newest(s)
}

const cancel = (s: Signed, id: number, free: string) =>
  s.post(`/staff/bookings/${String(id)}/cancel/`, free === '' ? {} : { free })

describe('cr-11-T158: the time kept closed after a cancel is that doctor’s only (Q21, R68)', () => {
  it.each(['optometrist', 'doctor 1'])(
    'cancelling a visit of %s with free=closed leaves the other one’s same time bookable',
    async (whose) => {
      const { s, other } = await setUp()
      const [own, spared] = whose === 'optometrist' ? [other, '1'] : ['1', other]
      const id = await book(s, own)
      expect((await cancel(s, id, 'closed')).statusCode).toBe(303)

      expect(await rows(s.db, 'SELECT doctor_id FROM closure')).toEqual([
        { doctor_id: Number(own) },
      ])
      expect(await row(s.db, "SELECT fields FROM audit WHERE action = 'closure_create'")).toEqual({
        fields: `day=${SATURDAY},hours=16:00-16:15,doctor=${own}`,
      })
      expect((await s.post('/staff/bookings/', booking(own))).statusCode).toBe(409)
      expect((await s.post('/staff/bookings/', booking(spared))).statusCode).toBe(303)
    },
  )

  it('free=open writes no closure; without a choice it is 422 and the visit stays', async () => {
    const { s, other } = await setUp()
    const id = await book(s, other)
    expect((await cancel(s, id, '')).statusCode).toBe(422)
    expect(await row(s.db, 'SELECT status FROM booking')).toEqual({ status: 'booked' })
    expect((await cancel(s, id, 'open')).statusCode).toBe(303)
    expect(await rows(s.db, 'SELECT id FROM closure')).toEqual([])
    expect((await s.post('/staff/bookings/', booking(other))).statusCode).toBe(303)
  })
})

const form = (s: Signed): StaffBookingFormVM => {
  const found = s.calls.filter((c) => c.name === 'staff.bookingForm').at(-1)
  if (found === undefined) throw new Error('no booking form')
  return found.vm as StaffBookingFormVM
}

const dates = (s: Signed): string[] => form(s).choices.map((d) => d.date)
const current = (s: Signed): number => (form(s).months ?? []).findIndex((m) => m.current)

/** An address of the month form. */
const monthUrl = (date: string, lang = '', doctor = '1') =>
  `${lang}/staff/bookings/new/month/${date}/${doctor}/`

describe('cr-11-T115: the phone visit, one month of free times at a time (Q24, BA-150)', () => {
  // FIXED_NOW is 12 December 2026, 21 Azar 1405.
  it('the Persian form holds the free times of one Jalali month, the English of one Gregorian month, with thirteen months to choose from', async () => {
    const { s } = await setUp()
    expect((await s.get(monthUrl('2027-02-01'))).statusCode).toBe(200)
    expect(new Set(dates(s).map((d) => jalaliOf(d).month))).toEqual(new Set([11]))
    expect(form(s)).toMatchObject({ fixedSlot: null, requestId: null })
    expect(form(s).months).toHaveLength(13)
    expect(current(s)).toBe(2)

    expect((await s.get(monthUrl('2027-02-01', '/en'))).statusCode).toBe(200)
    expect(dates(s).length).toBeGreaterThan(0)
    expect(dates(s).every((d) => d.startsWith('2027-02-'))).toBe(true)
  })

  it('BA-150: the last of the thirteen months is one request away; a month beyond, a past month and an unknown doctor are 404', async () => {
    const { s, other } = await setUp()
    await s.get(monthUrl('2027-02-01', '/en'))
    const last = form(s).months?.at(-1)?.first ?? ''
    expect(last).toBe('2027-12-01')
    expect((await s.get(monthUrl(last, '/en'))).statusCode).toBe(200)
    expect(current(s)).toBe(12)
    // Twelve months from today and no further.
    expect(dates(s).length).toBeGreaterThan(0)
    expect(dates(s).every((d) => d >= '2027-12-01' && d <= '2027-12-12')).toBe(true)

    for (const url of [
      monthUrl('2028-01-01', '/en'),
      monthUrl('2026-11-30', '/en'),
      monthUrl('2027-02-30', '/en'),
      monthUrl('2027-02-01', '/en', '99'),
    ]) {
      expect((await s.get(url)).statusCode, url).toBe(404)
    }
    expect((await s.get(monthUrl('2027-02-06', '', other))).statusCode).toBe(200)
    expect(form(s).doctor?.id).toBe(Number(other))
  })

  it('`month` keeps every typed value, saves nothing and works with a chosen patient', async () => {
    const { s } = await setUp()
    const patient = await insertPatient(s.db, {
      number: '3900021',
      first: 'سارا',
      last: 'نمونه',
      key: 'سارانمونه',
      mobile: PHONES.mobile,
    })
    const res = await s.post('/en/staff/bookings/', {
      ...booking('1'),
      note: 'keep me',
      patient: String(patient),
      month: '2027-03-01',
    })
    expect(res.statusCode).toBe(200)
    expect(dates(s).every((d) => d.startsWith('2027-03-'))).toBe(true)
    expect(form(s)).toMatchObject({
      fixedSlot: null,
      patient: { id: patient },
      pick: { chosen: { id: patient } },
      form: { errors: [], problem: null, values: { note: 'keep me', reason: 'eyelids' } },
    })
    expect(await rows(s.db, 'SELECT id FROM booking')).toEqual([])
    // With nothing else filled in either: no field is asked for.
    expect(
      (await s.post('/staff/bookings/', { doctor: '1', month: '2027-03-01' })).statusCode,
    ).toBe(200)
    expect(form(s).form.errors).toEqual([])
    // A time of that month, sent as usual, is booked.
    expect((await s.post('/staff/bookings/', booking('1', '2027-03-06T16:00'))).statusCode).toBe(
      303,
    )
  })

  it('`month` keeps a follow-up; a month that may not be shown is 404 and nothing is saved', async () => {
    const { s } = await setUp()
    const res = await s.post('/staff/bookings/', {
      ...booking('1'),
      follow_up: '7',
      month: '2027-03-01',
    })
    expect(res.statusCode).toBe(200)
    expect(form(s).form.values).toMatchObject({ follow_up: '7' })
    for (const month of ['2028-03-01', 'soon']) {
      expect((await s.post('/staff/bookings/', { ...booking('1'), month })).statusCode, month).toBe(
        404,
      )
    }
    expect(await rows(s.db, 'SELECT id FROM booking')).toEqual([])
  })

  it('a refused form shows the month of the time that was chosen', async () => {
    const { s } = await setUp()
    const res = await s.post('/en/staff/bookings/', {
      ...booking('1', '2027-04-03T16:00'),
      patient_q: 'nobody',
      find: 'patient',
    })
    expect(res.statusCode).toBe(200)
    expect(form(s).fixedSlot?.value).toBe('2027-04-03T16:00')
    expect(current(s)).toBe(4)
  })

  it('when this month has no free time left, the form opens on the next one', async () => {
    const { s } = await setUp()
    // 31 December 2026, after the hours: the English month has nothing left.
    s.setNow(Date.parse('2026-12-31T20:00:00Z'))
    await run(s.db, 'UPDATE session SET created_at = 1798747200, last_seen_at = 1798747200')
    await run(
      s.db,
      `INSERT INTO request (reference, view_key, kind, cause, name, phone, reach_by, reason, lang, created_at)
       VALUES ('50000999', 'request-key-000000999', 'call', 'chosen', 'x', '+989120000011', 'call', 'eyelids', 'fa', 0)`,
    )
    const id = (await row<{ id: number }>(s.db, 'SELECT max(id) AS id FROM request'))?.id ?? 0
    expect((await s.get(`/en/staff/requests/${String(id)}/book/`)).statusCode).toBe(200)
    expect(dates(s).length).toBeGreaterThan(0)
    expect(dates(s).every((d) => d.startsWith('2027-01-'))).toBe(true)
    expect(current(s)).toBe(1)
  })
})

describe('contract 1.27.8, DS-163: `show` beside the select of calendars saves nothing', () => {
  it('offers the calendars; a complete valid form with `show` books nothing and keeps what was typed', async () => {
    const { s, other } = await setUp()
    await s.get(monthUrl('2027-02-01'))
    expect(form(s).doctors?.map((d) => d.id)).toEqual([1, Number(other)])

    const res = await s.post('/staff/bookings/', {
      ...booking(other),
      note: 'keep me',
      shown_month: '2026-12-19',
      show: '1',
    })
    expect(res.statusCode).toBe(200)
    expect(await rows(s.db, 'SELECT id FROM booking')).toEqual([])
    expect(await rows(s.db, "SELECT action FROM audit WHERE action <> 'sign_in'")).toEqual([])
    expect(form(s)).toMatchObject({
      fixedSlot: null,
      doctor: { id: Number(other) },
      form: {
        errors: [],
        problem: null,
        values: { doctor: other, note: 'keep me', reason: 'eyelids', child: 'no' },
      },
    })
    expect(form(s).form.values.slot).toBeUndefined()
    expect(form(s).months?.find((m) => m.current)?.first).toBeDefined()
    // The times are the chosen calendar's: Saturdays only.
    const free = form(s).choices.filter((d) => d.slots.length > 0)
    expect(free.length).toBeGreaterThan(0)
    expect(free.every((d) => new Date(d.date).getUTCDay() === 6)).toBe(true)
  })

  it('wins over every other field: month, look-up buttons, a follow-up and an unknown patient', async () => {
    const { s } = await setUp()
    const res = await s.post('/en/staff/bookings/', {
      ...booking('1'),
      show: '1',
      shown_month: '2027-02-01',
      month: 'soon',
      find: 'patient',
      patient: '999999',
      patient_q: 'nobody',
      follow_up: '7',
    })
    expect(res.statusCode).toBe(200)
    expect(dates(s).every((d) => d.startsWith('2027-02-'))).toBe(true)
    expect(form(s).form).toMatchObject({ errors: [], problem: null })
    expect(form(s).pick).toMatchObject({ q: 'nobody', chosen: null, results: null })
    expect(await rows(s.db, 'SELECT id FROM booking')).toEqual([])
    expect(await rows(s.db, "SELECT id FROM attempt WHERE kind = 'search'")).toEqual([])
  })

  it('an unknown calendar is 422 and nothing is saved; a fixed time offers no select', async () => {
    const { s } = await setUp()
    const res = await s.post('/staff/bookings/', { ...booking('99'), show: '1' })
    expect(res.statusCode).toBe(422)
    expect(form(s).form.errors).toEqual([{ field: 'doctor', code: 'invalid' }])
    expect(await rows(s.db, 'SELECT id FROM booking')).toEqual([])

    await s.get(`/staff/bookings/new/${SATURDAY}/1600/`)
    expect(form(s).fixedSlot?.value).toBe(TIME)
    expect(form(s).doctors).toBeUndefined()
  })
})

describe('BA-150, DS-163: the full and the closed days stay in the month', () => {
  it('a full day is `none_free` and a closed one `closed`, both without times', async () => {
    const { s, other } = await setUp()
    // Saturday 19 December: the second doctor's four times are all taken.
    for (const time of ['16:00', '16:15', '16:30', '16:45']) {
      const res = await s.post('/staff/bookings/', booking(other, `${SATURDAY}T${time}`))
      expect(res.statusCode, time).toBe(303)
    }
    const closed = await s.post('/staff/closures/', {
      date: '2026-12-26',
      span: 'day',
      stand: 'no',
    })
    expect(closed.statusCode).toBe(303)

    expect((await s.get(monthUrl(SATURDAY, '/en', other))).statusCode).toBe(200)
    const day = (date: string) => form(s).choices.find((d) => d.date === date)
    expect(day(SATURDAY)).toEqual({ date: SATURDAY, state: 'none_free', slots: [] })
    // (cr-11-sit2-functional-03) The office's closure, said on the staff's picker too.
    expect(day('2026-12-26')).toEqual({
      date: '2026-12-26',
      state: 'closed',
      closedBy: 'office',
      slots: [],
    })
  })
})
