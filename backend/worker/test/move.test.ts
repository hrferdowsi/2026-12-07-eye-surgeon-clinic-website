// cr-11-T116: a visit moved to another time (openapi.yaml /staff/bookings/{id}/time/, Q22; R33b,
// BA-158), and the hidden `shown_month` of the staff booking form (1.27.7, Q24). Test data only.
import { instantAt } from '@clinic/backend/pure'
import { toSlotValue, type StaffMoveVM } from '@clinic/shared/core'
import { describe, expect, it } from 'vitest'
import { count, rows, run } from './helpers/forms.js'
import { portalAs } from './helpers/portal.js'
import { bookingRow } from './helpers/rows.js'
import { insertBooking, staffVm, tehran } from './helpers/staff.js'
import { useLocalD1 } from './helpers/worker.js'

const d1 = useLocalD1()
const MON = '2026-12-14'
const WED = '2026-12-16'

type Signed = Awaited<ReturnType<typeof portalAs>>

const visit = (s: Signed, at: string) => insertBooking(s.db, bookingRow(tehran(at)))
const path = (id: number) => `/staff/bookings/${String(id)}/time/`
const page = (s: Signed): StaffMoveVM => {
  const found = s.calls.filter((c) => c.name === 'staff.move').at(-1)
  if (found === undefined) throw new Error('no move page')
  return found.vm as StaffMoveVM
}
/** A move as the page sends it, with `was` as the visit stands now. */
const move = async (s: Signed, id: number, body: Record<string, string>) => {
  const now = await stored(s, id)
  const was =
    now === undefined ? '' : `${toSlotValue(instantAt(now.starts_at))}/${String(now.doctor_id)}`
  return s.post(path(id), { was, ...body })
}
const offered = (model: StaffMoveVM): string[] =>
  model.choices.flatMap((d) => d.slots.map((slot) => slot.value))
const stored = async (s: Signed, id: number) =>
  (
    await rows<{ starts_at: number; doctor_id: number; closure_id: number | null }>(
      s.db,
      `SELECT starts_at, doctor_id, closure_id FROM booking WHERE id = ${String(id)}`,
    )
  )[0]
const moves = (s: Signed) =>
  rows<{ fields: string }>(s.db, "SELECT fields FROM audit WHERE action = 'booking_move'")

describe('cr-11-T116: moving a visit to another time (BA-158)', () => {
  it('the page shows the visit, the doctors and one month of free times; its own time is not one', async () => {
    const s = await portalAs(d1(), 'assistant')
    const id = await visit(s, `${MON}T16:00`)
    await visit(s, `${MON}T16:15`)
    expect((await s.get(path(id))).statusCode).toBe(200)
    const model = page(s)
    expect(model.booking).toMatchObject({ id, canMove: true, mustChange: false })
    expect(model.doctor).toBe(1)
    expect(model.months.length).toBeGreaterThan(0)
    expect(offered(model)).toContain(`${MON}T16:30`)
    expect(offered(model)).not.toContain(`${MON}T16:00`)
    expect(offered(model)).not.toContain(`${MON}T16:15`)
  })

  it('saved: the time is the new one, the reference stays, the old time is free, the mark is gone and one line holds both times', async () => {
    const s = await portalAs(d1(), 'assistant')
    const id = await visit(s, `${MON}T16:00`)
    expect(
      (
        await s.post('/staff/closures/', {
          date: MON,
          span: 'day',
          stand: 'no',
          visits_shown: String(id),
        })
      ).statusCode,
    ).toBe(303)
    expect((await stored(s, id))?.closure_id).not.toBeNull()
    const before = await rows(s.db, 'SELECT reference, view_key FROM booking')

    const res = await move(s, id, { doctor: '1', slot: `${WED}T16:30` })
    expect(res.statusCode).toBe(303)
    expect(res.headers.location).toBe(`/staff/day/${WED}/1/`)
    expect(await stored(s, id)).toEqual({
      starts_at: tehran(`${WED}T16:30`),
      doctor_id: 1,
      closure_id: null,
    })
    expect(await rows(s.db, 'SELECT reference, view_key FROM booking')).toEqual(before)
    expect(await moves(s)).toEqual([
      {
        fields:
          `starts_at,day=${MON},hours=16:00-16:15,doctor=1,` +
          `day=${WED},hours=16:30-16:45,doctor=1`,
      },
    ])

    // The day page names the moved visit, once.
    await s.get(String(res.headers.location))
    expect(staffVm(s.calls, 'staff.day')).toMatchObject({
      about: id,
      chrome: { notice: 'visit_moved' },
    })
    await s.get(String(res.headers.location))
    expect(staffVm(s.calls, 'staff.day').about).toBeUndefined()

    // The old time can be booked again (the day itself is closed, so another one is moved there).
    const other = await visit(s, `${WED}T17:00`)
    expect((await move(s, other, { slot: `${WED}T16:30` })).statusCode).toBe(409)
    expect((await move(s, id, { slot: `${WED}T17:30` })).statusCode).toBe(303)
    expect((await move(s, other, { slot: `${WED}T16:30` })).statusCode).toBe(303)
  })

  it('a time taken meanwhile is 409 with the other times; no time is 422; a bad one 422; nothing changes', async () => {
    const s = await portalAs(d1(), 'assistant')
    const id = await visit(s, `${MON}T16:00`)
    await visit(s, `${MON}T16:15`)
    const before = await stored(s, id)

    expect((await move(s, id, { slot: `${MON}T16:15` })).statusCode).toBe(409)
    expect(page(s).form.problem).toBe('taken')
    expect(offered(page(s))).toContain(`${MON}T16:30`)

    for (const [body, code] of [
      [{}, 'required'],
      [{ slot: 'soon' }, 'invalid'],
      [{ slot: `${MON}T03:00` }, 'invalid'],
      [{ slot: '2026-01-05T16:00' }, 'invalid'],
    ] as const) {
      expect((await move(s, id, body)).statusCode, code).toBe(422)
      expect(page(s).form.errors).toEqual([{ field: 'slot', code }])
    }
    expect((await move(s, id, { doctor: '99', slot: `${MON}T16:30` })).statusCode).toBe(422)
    expect(page(s).form.errors).toEqual([{ field: 'doctor', code: 'invalid' }])
    expect(await stored(s, id)).toEqual(before)
    expect(await moves(s)).toEqual([])
  })

  it('`month` and the doctor’s `show` button answer 200 and save nothing', async () => {
    const s = await portalAs(d1(), 'assistant')
    const id = await visit(s, `${MON}T16:00`)
    const before = await stored(s, id)
    const slot = `${MON}T16:30`
    expect((await move(s, id, { month: '2027-03-01', slot })).statusCode).toBe(200)
    expect(offered(page(s)).every((value) => value > '2027-01')).toBe(true)
    // (1.27.8) `show` wins over every other field, and the chosen time is dropped.
    const shown = await move(s, id, { doctor: '1', show: '1', month: 'soon', slot })
    expect(shown.statusCode).toBe(200)
    expect(page(s).form).toMatchObject({ errors: [], values: { doctor: '1' } })
    expect(page(s).form.values.slot).toBeUndefined()
    expect((await move(s, id, { month: '2030-01-01' })).statusCode).toBe(404)
    expect(await stored(s, id)).toEqual(before)
  })

  it('a visit arrived, in examination, seen, not attended or cancelled: GET goes to its day, POST is 409', async () => {
    const s = await portalAs(d1(), 'assistant')
    for (const [set, problem] of [
      ["visit_state = 'arrived', arrived_at = 1", 'already'],
      ["visit_state = 'in_exam'", 'already'],
      ["visit_state = 'seen'", 'already'],
      ["visit_state = 'no_show'", 'already'],
      ["status = 'cancelled', cancelled_by = 'staff', cancelled_at = 1", 'not_booked'],
    ] as const) {
      await run(s.db, 'DELETE FROM booking')
      const id = await visit(s, `${MON}T16:00`)
      await run(s.db, `UPDATE booking SET ${set} WHERE id = ${String(id)}`)
      const got = await s.get(path(id))
      expect(got.statusCode, set).toBe(303)
      expect(got.headers.location).toBe(`/staff/day/${MON}/`)
      expect((await move(s, id, { slot: `${MON}T16:30` })).statusCode, set).toBe(409)
      expect(page(s).form.problem, set).toBe(problem)
      expect(page(s).booking.canMove, set).toBe(false)
      expect((await stored(s, id))?.starts_at, set).toBe(tehran(`${MON}T16:00`))
    }
    expect(await moves(s)).toEqual([])
    expect((await s.get(path(999_999))).statusCode).toBe(404)
  })

  it('(cr-11-T63) `was` absent or empty: 409 moved, nothing written', async () => {
    const s = await portalAs(d1(), 'assistant')
    const id = await visit(s, `${MON}T16:00`)
    const before = await stored(s, id)
    const slot = `${MON}T16:30`
    for (const body of [{ slot }, { slot, was: '' }]) {
      expect((await s.post(path(id), body)).statusCode).toBe(409)
      expect(page(s).form.problem).toBe('moved')
    }
    expect(await stored(s, id)).toEqual(before)
    expect(await moves(s)).toEqual([])
  })

  it('two moves to one time end in one', async () => {
    const s = await portalAs(d1(), 'assistant')
    const a = await visit(s, `${MON}T16:00`)
    const b = await visit(s, `${MON}T16:15`)
    const slot = `${MON}T16:30`
    const codes = (await Promise.all([move(s, a, { slot }), move(s, b, { slot })])).map(
      (res) => res.statusCode,
    )
    expect(codes.sort()).toEqual([303, 409])
    expect(await count(s.db, 'booking')).toBe(2)
    expect(await moves(s)).toHaveLength(1)
  })
})

describe('cr-11-T115: the month on screen is shown again (`shown_month`, Q24)', () => {
  const shownOf = (s: Signed) =>
    staffVm(s.calls, 'staff.bookingForm').months?.find((m) => m.current)?.first

  it('a 422 and a 409 show the month the form says it showed; a bad value is passed over', async () => {
    const s = await portalAs(d1(), 'assistant')
    await s.post('/staff/bookings/', { doctor: '1', month: '2027-03-01' })
    const march = shownOf(s)
    await s.get('/staff/bookings/new/month/2026-12-14/1/')
    const now = shownOf(s)
    expect(march).not.toBe(now)

    const refused = await s.post('/staff/bookings/', { doctor: '1', shown_month: '2027-03-01' })
    expect(refused.statusCode).toBe(422)
    expect(shownOf(s)).toBe(march)
    for (const bad of ['', 'March', '2027-13-01', '2031-01-01', '2020-01-01']) {
      const res = await s.post('/staff/bookings/', { doctor: '1', shown_month: bad })
      expect(res.statusCode, bad).toBe(422)
      expect(shownOf(s), bad).toBe(now)
    }

    await visit(s, `${MON}T16:00`)
    const taken = await s.post('/staff/bookings/', {
      doctor: '1',
      shown_month: '2027-03-01',
      slot: `${MON}T16:00`,
      first: 'Sample',
      last: 'Person',
      tel: '09120000000',
      child: 'no',
      reason: 'strabismus',
    })
    expect(taken.statusCode).toBe(409)
    expect(shownOf(s)).toBe(march)
  })
})
