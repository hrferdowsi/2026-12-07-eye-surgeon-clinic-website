// cr-11-T108: working days (openapi.yaml Q21; R33a, R68a; BA-145, BA-147). Test data only.
import { describe, expect, it } from 'vitest'
import { rows, run } from './helpers/forms.js'
import { portalAs } from './helpers/portal.js'
import { bookingRow } from './helpers/rows.js'
import { insertBooking, staffVm, tehran } from './helpers/staff.js'
import { useLocalD1 } from './helpers/worker.js'

const d1 = useLocalD1()
const SAT = '2026-12-19'
const MON = '2026-12-14'
const THU = '2026-12-17'
const PATH = '/staff/closures/'

type Signed = Awaited<ReturnType<typeof portalAs>>

const days = (s: Signed) => staffVm(s.calls, 'staff.days')

/** A second calendar, for `login` when given. */
async function calendar(s: Signed, login: number | null = null): Promise<number> {
  await run(
    s.db,
    `INSERT INTO doctor (login_id, title, name_fa, name_en, active, created_at)
     VALUES (${login === null ? 'NULL' : String(login)}, 'optometrist', 'نمونه', 'Sample', 1, 0)`,
  )
  const [made] = await rows<{ id: number }>(s.db, 'SELECT max(id) AS id FROM doctor')
  const id = made?.id ?? 0
  await run(
    s.db,
    `INSERT INTO doctor_hours (doctor_id, weekday, opens, closes, slot_minutes)
     VALUES (${String(id)}, 'sat', '10:00', '13:00', 20)`,
  )
  return id
}

const stored = async (s: Signed, table: 'closure' | 'opening') =>
  (await rows(s.db, `SELECT id FROM ${table}`)).length

const audits = (s: Signed) =>
  rows<{ action: string; fields: string }>(
    s.db,
    `SELECT action, fields FROM audit WHERE action GLOB 'closure_*' OR action GLOB 'opening_*'
       OR action = 'hours_set' ORDER BY id`,
  )

const closures = (s: Signed) =>
  rows<{ id: number; starts_at: number; doctor_id: number | null }>(
    s.db,
    'SELECT id, starts_at, doctor_id FROM closure ORDER BY starts_at, id',
  )

describe('cr-11-T108: closing and reopening days (BA-145)', () => {
  it('a run is one closure a day, one row of the page and one audit line; one day reopens alone', async () => {
    const s = await portalAs(d1(), 'assistant')
    const id = await calendar(s)
    const res = await s.post(PATH, {
      date: SAT,
      to_date: '2026-12-23',
      span: 'day',
      doctor: String(id),
      note: 'Sample secret',
    })
    expect(res.headers.location).toBe(`${PATH}${SAT}/${String(id)}/`)
    const made = await closures(s)
    expect(made).toHaveLength(5)
    await s.get(`${PATH}${SAT}/${String(id)}/`)
    expect(days(s).chrome.notice).toBe('day_closed')
    expect(days(s).closures).toEqual([
      expect.objectContaining({ from: SAT, to: '2026-12-23', hours: null, canReopen: true }),
    ])
    expect(days(s).closures[0]?.days).toHaveLength(5)
    // Only that doctor's calendar is closed.
    expect(days(s).days.find((d) => d.date === SAT)).toMatchObject({
      state: 'closed',
      closedBy: 'doctor',
    })
    await s.get(PATH)
    expect(days(s).days.find((d) => d.date === SAT)).toMatchObject({ state: 'open' })

    const second = made[1]?.id ?? 0
    const reopened = await s.post(`${PATH}${String(second)}/reopen/`)
    expect(reopened.headers.location).toBe(`${PATH}2026-12-20/${String(id)}/`)
    await s.get(String(reopened.headers.location))
    expect(days(s)).toMatchObject({ chosen: '2026-12-20', stillClosed: null })
    expect(days(s).chrome.notice).toBe('day_reopened')
    expect(await stored(s, 'closure')).toBe(4)
    expect(await audits(s)).toEqual([
      { action: 'closure_create', fields: `from=${SAT},to=2026-12-23,doctor=${String(id)}` },
      { action: 'closure_reopen', fields: `day=2026-12-20,doctor=${String(id)}` },
    ])
    expect(JSON.stringify(await audits(s))).not.toContain('secret')
  })

  it('reopening one of two closures of a day says for whom it is still closed', async () => {
    const s = await portalAs(d1(), 'assistant')
    const id = await calendar(s)
    await s.post(PATH, { date: SAT, span: 'day' })
    await s.post(PATH, { date: SAT, span: 'day', doctor: String(id) })
    const mine = (await closures(s)).find((c) => c.doctor_id === id)?.id ?? 0
    const res = await s.post(`${PATH}${String(mine)}/reopen/`)
    await s.get(String(res.headers.location))
    expect(days(s).stillClosed).toEqual({ doctor: null, hours: null })
  })

  it('yesterday and past twelve months are refused; eight months ahead is not; a year-long run is one line', async () => {
    const s = await portalAs(d1(), 'assistant')
    for (const date of ['2026-12-11', '2027-12-13']) {
      expect((await s.post(PATH, { date, span: 'day' })).statusCode, date).toBe(422)
      expect(staffVm(s.calls, 'staff.closeDay').form.errors).toEqual([
        { field: 'date', code: 'invalid' },
      ])
    }
    expect(await stored(s, 'closure')).toBe(0)
    expect((await s.post(PATH, { date: '2027-08-14', span: 'day' })).statusCode).toBe(303)
    const year = await s.post(PATH, { date: '2026-12-12', to_date: '2027-12-12', span: 'day' })
    expect(year.statusCode).toBe(303)
    expect(await stored(s, 'closure')).toBe(367)
    expect(await audits(s)).toHaveLength(2)
  })

  it('the close form lists the visits of the day; months are the page calendar’s; far months are 404', async () => {
    const s = await portalAs(d1(), 'assistant')
    const visit = await insertBooking(s.db, bookingRow(tehran(`${MON}T16:00`)))
    expect((await s.get(`${PATH}${MON}/office/close/`)).statusCode).toBe(200)
    expect(staffVm(s.calls, 'staff.closeDay')).toMatchObject({
      own: null,
      visits: [{ id: visit }],
      form: { values: { date: MON, span: 'day', doctor: '' } },
    })
    await s.get(`${PATH}${MON}/office/`)
    // Azar 1405: 22 November to 21 December 2026.
    expect(days(s).days[0]?.date).toBe('2026-11-22')
    expect(days(s).days).toHaveLength(30)
    expect(days(s).months).toHaveLength(13)
    await s.get(`/en${PATH}${MON}/office/`)
    expect(days(s).days).toHaveLength(31)
    for (const url of [
      `${PATH}2028-01-01/office/`,
      `${PATH}2024-01-01/office/`,
      `${PATH}${MON}/99/`,
    ]) {
      expect((await s.get(url)).statusCode, url).toBe(404)
    }
    const go = await s.post(`${PATH}go/`, { who: 'office', date: '1405/10/01' })
    expect(go.headers.location).toBe(`${PATH}2026-12-22/office/`)
    expect((await s.post(`${PATH}go/`, { who: 'office', date: 'soon' })).statusCode).toBe(422)
    expect(days(s).form.errors).toEqual([{ field: 'date', code: 'invalid' }])
  })
})

describe('cr-11-T108: opened days (BA-145)', () => {
  const open = { date: THU, doctors: '1', from: '10:00', to: '12:00' }
  const problem = (s: Signed) => staffVm(s.calls, 'staff.openDay').form.problem

  it('opens a day the doctor does not work, shows it and removes it, with an audit line each', async () => {
    const s = await portalAs(d1(), 'assistant')
    const res = await s.post(`${PATH}openings/`, open)
    expect(res.headers.location).toBe(`${PATH}${THU}/1/`)
    await s.get(String(res.headers.location))
    expect(days(s).chrome.notice).toBe('day_opened')
    expect(days(s).days.find((d) => d.date === THU)).toMatchObject({ state: 'opened' })
    const [made] = days(s).openings
    expect(made).toMatchObject({ date: THU, canDelete: true })
    const gone = await s.post(`${PATH}openings/${String(made?.id ?? 0)}/delete/`)
    expect(gone.statusCode).toBe(303)
    expect(await stored(s, 'opening')).toBe(0)
    expect(await audits(s)).toEqual([
      { action: 'opening_create', fields: `day=${THU},hours=10:00-12:00,doctor=1` },
      { action: 'opening_delete', fields: `day=${THU},hours=10:00-12:00,doctor=1` },
    ])
  })

  it('refuses a working day, a time too short and a closed day; nothing is stored for anyone', async () => {
    const s = await portalAs(d1(), 'assistant')
    const id = await calendar(s)
    expect((await s.post(`${PATH}openings/`, { ...open, date: SAT })).statusCode).toBe(422)
    expect(staffVm(s.calls, 'staff.openDay').form.errors).toEqual([
      { field: 'date', code: 'works_that_day' },
    ])
    expect((await s.post(`${PATH}openings/`, { ...open, to: '10:10' })).statusCode).toBe(422)
    await s.post(PATH, { date: THU, span: 'day', doctor: String(id) })
    const both = { ...open, doctors: ['1', String(id)] }
    expect((await s.post(`${PATH}openings/`, both)).statusCode).toBe(409)
    expect(problem(s)).toBe('closed')
    await s.post(PATH, { date: THU, span: 'day' })
    expect((await s.post(`${PATH}openings/`, open)).statusCode).toBe(409)
    expect(problem(s)).toBe('office_closed')
    expect(await stored(s, 'opening')).toBe(0)
  })

  it('bug cr-11-sit3-functional-2 (BA-145): a weekly day the office closed is refused as closed, not as a day the doctor works', async () => {
    const s = await portalAs(d1(), 'assistant')
    await s.post(PATH, { date: SAT, span: 'day' })
    const res = await s.post(`${PATH}openings/`, { ...open, date: SAT })
    expect(res.statusCode).toBe(409)
    expect(problem(s)).toBe('office_closed')
    expect(await stored(s, 'opening')).toBe(0)
  })

  it('1.27.10: the month says which day is today', async () => {
    const s = await portalAs(d1(), 'assistant')
    await s.get(PATH)
    expect(days(s).today).toBe('2026-12-12')
  })

  it('an opening with a visit is neither shrunk past it nor deleted; a second one replaces the first', async () => {
    const s = await portalAs(d1(), 'assistant')
    await s.post(`${PATH}openings/`, open)
    await insertBooking(s.db, bookingRow(tehran(`${THU}T11:00`)))
    const shrink = await s.post(`${PATH}openings/`, { ...open, to: '11:00' })
    expect(shrink.statusCode).toBe(409)
    expect(problem(s)).toBe('has_visits')
    const [made] = await rows<{ id: number }>(s.db, 'SELECT id FROM opening')
    const del = await s.post(`${PATH}openings/${String(made?.id ?? 0)}/delete/`)
    expect(del.statusCode).toBe(409)
    expect(days(s).form.problem).toBe('has_visits')
    expect((await s.post(`${PATH}openings/`, { ...open, to: '13:00' })).statusCode).toBe(303)
    expect(await rows(s.db, 'SELECT closes FROM opening')).toEqual([{ closes: '13:00' }])
  })
})

describe('cr-11-T108: a doctor’s own calendar (BA-147)', () => {
  it('closes, opens and reopens their own, also what an assistant closed; never another’s or the office’s', async () => {
    const desk = await portalAs(d1(), 'assistant')
    const doctor = await portalAs(d1(), 'doctor', desk)
    const own = await calendar(desk, doctor.loginId)
    const other = await calendar(desk)
    await desk.post(PATH, { date: SAT, span: 'day', doctor: String(own) })
    await desk.post(PATH, { date: SAT, span: 'day', doctor: String(other) })
    await desk.post(PATH, { date: SAT, span: 'day' })
    await desk.post(`${PATH}openings/`, {
      ...{ date: THU, from: '10:00', to: '12:00' },
      doctors: String(other),
    })
    const made = await closures(desk)
    const of = (id: number | null) => made.find((c) => c.doctor_id === id)?.id ?? 0

    await doctor.get(PATH)
    expect(days(doctor)).toMatchObject({
      who: own,
      canChange: true,
      weekly: { canEdit: true, slotMinutes: 20 },
      openings: [],
    })
    expect(
      days(doctor)
        .closures.map((c) => c.canReopen)
        .sort(),
    ).toEqual([false, true])
    await doctor.get(`${PATH}${SAT}/office/`)
    expect(days(doctor).canChange).toBe(false)

    const before = await stored(desk, 'closure')
    for (const body of [{ doctor: String(other) }, { doctor: '' }, { doctor: '1' }]) {
      const res = await doctor.post(PATH, { date: MON, span: 'day', ...body })
      expect(res.statusCode, body.doctor).toBe(403)
    }
    for (const url of [
      `${PATH}${String(of(other))}/reopen/`,
      `${PATH}${String(of(null))}/reopen/`,
    ]) {
      expect((await doctor.post(url)).statusCode, url).toBe(403)
    }
    const [theirs] = await rows<{ id: number }>(desk.db, 'SELECT id FROM opening')
    expect(
      (await doctor.post(`${PATH}openings/${String(theirs?.id ?? 0)}/delete/`)).statusCode,
    ).toBe(403)
    const opening = { date: THU, from: '10:00', to: '12:00' }
    expect(
      (await doctor.post(`${PATH}openings/`, { ...opening, doctors: [String(own), String(other)] }))
        .statusCode,
    ).toBe(403)
    expect((await doctor.get(`${PATH}${MON}/${String(other)}/close/`)).statusCode).toBe(403)
    expect(await stored(desk, 'closure')).toBe(before)

    expect((await doctor.post(`${PATH}${String(of(own))}/reopen/`)).statusCode).toBe(303)
    expect(
      (await doctor.post(PATH, { date: MON, span: 'day', doctor: String(own) })).statusCode,
    ).toBe(303)
    expect(
      (await doctor.post(`${PATH}openings/`, { ...opening, doctors: String(own) })).statusCode,
    ).toBe(303)
    await doctor.get(`${PATH}${MON}/${String(own)}/open/`)
    expect(staffVm(doctor.calls, 'staff.openDay')).toMatchObject({
      doctors: [],
      own: { id: own },
      form: { values: { date: MON, doctors: [String(own)], from: '10:00', to: '13:00' } },
    })
  })

  it('weekly hours are their own; doctor 1’s are nobody’s', async () => {
    const desk = await portalAs(d1(), 'assistant')
    const doctor = await portalAs(d1(), 'doctor', desk)
    const own = await calendar(desk, doctor.loginId)
    const other = await calendar(desk)
    const hours = { sat_opens: '16:00', sat_closes: '17:00', slot_minutes: '15' }
    const set = (id: number) => doctor.post(`/staff/doctors/${String(id)}/hours/`, hours)
    expect((await set(other)).statusCode).toBe(403)
    expect((await set(1)).statusCode).toBe(404)
    expect((await set(own)).statusCode).toBe(303)
    expect(await audits(desk)).toEqual([
      {
        action: 'hours_set',
        fields: `hours,slot_minutes,doctor=${String(own)},sat=16:00-17:00,slot_minutes=15`,
      },
    ])
  })
})
