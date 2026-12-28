// cr-11-T35: the next step and the marks of a visit (R100, BA-108). Test data only.
import type { BookingRowPortalFields, BookingRowVM, Role, StaffDayVM } from '@clinic/shared/core'
import { describe, expect, it } from 'vitest'
import { row, run } from './helpers/forms.js'
import { insertPatient, portalAs } from './helpers/portal.js'
import { bookingRow } from './helpers/rows.js'
import { insertBooking, tehran } from './helpers/staff.js'
import { useLocalD1 } from './helpers/worker.js'

const d1 = useLocalD1()

type Row = BookingRowVM & BookingRowPortalFields

type Signed = Awaited<ReturnType<typeof portalAs>>

async function dayRow(t: Signed, id: number): Promise<Row> {
  expect((await t.get('/staff/day/2026-12-12/')).statusCode).toBe(200)
  const day = t.calls.filter((c) => c.name.endsWith('day')).at(-1)?.vm as StaffDayVM
  for (const r of day.rows) {
    if (r.kind === 'booking' && r.booking.id === id) return r.booking as Row
  }
  throw new Error('no row')
}

const STATES = ['unlinked', 'booked', 'arrived', 'in_exam', 'seen', 'no_show', 'cancelled'] as const

async function visit(t: Signed, state: (typeof STATES)[number]): Promise<number> {
  const id = await insertBooking(t.db, bookingRow(tehran('2026-12-12T16:00'), {}))
  if (state !== 'unlinked') {
    const p = await insertPatient(t.db, {
      number: '3500012',
      first: 'Sample',
      last: 'Visit',
      key: 'samplevisit',
    })
    await run(t.db, `UPDATE booking SET patient_id = ${String(p)} WHERE id = ${String(id)}`)
  }
  if (state === 'cancelled') {
    await run(t.db, `UPDATE booking SET status = 'cancelled' WHERE id = ${String(id)}`)
  } else if (state !== 'unlinked' && state !== 'booked') {
    await run(t.db, `UPDATE booking SET visit_state = '${state}' WHERE id = ${String(id)}`)
  }
  return id
}

const stateOf = (t: Signed, id: number) =>
  row(t.db, `SELECT visit_state, patient_id FROM booking WHERE id = ${String(id)}`)

const EXPECTED: Record<(typeof STATES)[number], [desk: string | null, doctor: string | null]> = {
  unlinked: ['check_in', null],
  booked: ['check_in', null],
  arrived: ['in_exam', 'in_exam'],
  in_exam: ['seen', 'seen'],
  seen: [null, null],
  no_show: [null, null],
  cancelled: [null, null],
}

describe('cr-11-T35: nextStep is what the state routes accept (BA-108)', () => {
  for (const role of ['admin', 'assistant', 'doctor'] as const satisfies readonly Role[]) {
    for (const state of STATES) {
      it(`${role}, ${state}`, async () => {
        const t = await portalAs(d1(), role)
        const id = await visit(t, state)
        const step = (await dayRow(t, id)).nextStep
        expect(step).toBe(EXPECTED[state][role === 'doctor' ? 1 : 0])
        const base = `/staff/bookings/${String(id)}`
        const take = (s: 'check_in' | 'in_exam' | 'seen') =>
          s === 'check_in' ? t.post(`${base}/check-in/`) : t.post(`${base}/state/`, { state: s })
        const before = await stateOf(t, id)
        if (step === null || step === undefined) {
          for (const s of ['check_in', 'in_exam', 'seen'] as const) {
            const res = await take(s)
            // A state the visit already has is no change and no error.
            expect(res.statusCode, s).toBeLessThan(500)
            expect(await stateOf(t, id), s).toEqual(before)
          }
          return
        }
        const res = await take(step)
        expect(res.statusCode).toBe(303)
        if (state === 'unlinked') {
          expect(res.headers.location).toBe(`/staff/bookings/${String(id)}/link/`)
        } else {
          const after = step === 'check_in' ? 'arrived' : step
          expect(await stateOf(t, id)).toMatchObject({ visit_state: after })
        }
      })
    }
  }
})

describe('cr-11-T35: only the marks that need action (R100)', () => {
  it('a new unlinked booking from abroad that may need an operation; none once cancelled', async () => {
    const t = await portalAs(d1(), 'assistant')
    const id = await insertBooking(t.db, bookingRow(tehran('2026-12-12T16:00'), {}))
    await run(
      t.db,
      `UPDATE booking SET phone = '+96891234567', surgery_hint = 'yes' WHERE id = ${String(id)}`,
    )
    expect((await dayRow(t, id)).marks).toEqual([
      'not_confirmed',
      'no_record',
      'possible_surgery',
      'abroad',
    ])
    await run(
      t.db,
      `UPDATE booking SET confirmed_at = 1, surgery_hint = 'unsure', phone = '+989120000001'
       WHERE id = ${String(id)}`,
    )
    expect((await dayRow(t, id)).marks).toEqual(['no_record'])
    await run(t.db, `UPDATE booking SET status = 'cancelled' WHERE id = ${String(id)}`)
    expect((await dayRow(t, id)).marks).toEqual([])
  })
})
