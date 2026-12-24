// cr-8, design flow F14, moving a booking to another doctor and the refusals that now name their
// problem (cr-8-T17b): BA-60 (R68), BA-46. No page of this build has the move control yet
// (cr-8-T19), so these tests send its form and read the records and the day list. A new doctor is
// made for each test, with no weekly hours of its own, and given the hours it needs.
import { expect, test } from '@playwright/test'
import { must } from './cr2-support.js'
import {
  Actor,
  admin,
  assistant,
  doctor,
  officeBooking,
  newPatient,
  newStaff,
  q,
  sql,
  type Booking,
} from './cr8-support.js'

const move = (actor: Actor, id: number, doctorId: number) =>
  actor.post(`/staff/bookings/${String(id)}/move/`, { doctor: String(doctorId) })
const row = (id: number) =>
  must(sql(`SELECT doctor_id, status, starts_at FROM booking WHERE id = ${String(id)}`)[0], 'row')
const moves = (id: number) =>
  Number(
    sql(`SELECT count(*) AS n FROM audit WHERE action = 'booking_move' AND id > ${String(id)}`)[0]
      ?.n,
  )

/** A new doctor's calendar with hours all day on the booking's weekday. */
async function newDoctor(b: Booking | null) {
  const made = await newStaff('doctor')
  await made.actor.close()
  const calendar = must(
    sql(
      `SELECT d.id AS id FROM doctor d JOIN login l ON l.id = d.login_id WHERE l.sign_in = ${q(made.email)}`,
    )[0],
    'the new calendar',
  )
  const id = Number(calendar.id)
  if (b !== null) {
    const day = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'][
      new Date(`${b.date}T00:00:00Z`).getUTCDay()
    ]
    const boss = await admin()
    const answer = await boss.post(`/staff/doctors/${String(id)}/hours/`, {
      slot_minutes: '15',
      [`${String(day)}_opens`]: '07:00',
      [`${String(day)}_closes`]: '22:00',
    })
    await boss.close()
    expect(answer.status(), 'the hours are saved').toBeLessThan(400)
  }
  return id
}

test('BA-60: a booking moves to a doctor free at that time, with an audit line; a doctor with no hours is refused and nothing changes', async () => {
  const b = await officeBooking()
  const desk = await assistant()
  const without = await newDoctor(null)
  const refused = await move(desk, b.id, without)
  expect(refused.status()).toBe(409)
  expect(row(b.id).doctor_id).toBe(1)

  const free = await newDoctor(b)
  const before = Number(sql('SELECT max(id) AS n FROM audit')[0]?.n)
  const moved = await move(desk, b.id, free)
  expect(moved.status()).toBe(303)
  expect(row(b.id)).toMatchObject({ doctor_id: free, status: 'booked' })
  expect(moves(before)).toBeGreaterThan(0)
  await desk.close()
})

test('BA-60: a move to a doctor who is busy at that time is refused', async () => {
  const b = await officeBooking()
  const desk = await assistant()
  const other = await newDoctor(b)
  expect((await move(desk, b.id, other)).status()).toBe(303)
  // The first doctor's time is free again: book it, then try to move the second booking there.
  const c = await officeBooking()
  const busy = await newDoctor(c)
  expect((await move(desk, c.id, busy)).status()).toBe(303)
  sql(
    `UPDATE booking SET starts_at = ${String(row(b.id).starts_at)}, ends_at = ${String(row(b.id).starts_at)} + 900 WHERE id = ${String(c.id)}`,
  )
  const refused = await move(desk, c.id, other)
  expect(refused.status()).toBe(409)
  expect(row(c.id).doctor_id).toBe(busy)
  await desk.close()
})

test('BA-60, BA-46: a doctor cannot move a booking; an arrived booking cannot be moved', async () => {
  const b = await officeBooking()
  const free = await newDoctor(b)
  const doc = await doctor()
  expect((await move(doc, b.id, free)).status()).toBe(403)
  expect(row(b.id).doctor_id).toBe(1)

  const desk = await assistant()
  const p = await newPatient(desk, { tel: b.tel })
  await desk.post(`/staff/bookings/${String(b.id)}/link/`, { patient: String(p.id) })
  await desk.post(`/staff/bookings/${String(b.id)}/check-in/`) // R70 (1.14.0): linking off its day does not check in
  expect((await move(desk, b.id, free)).status()).toBe(409)
  expect(row(b.id).doctor_id).toBe(1)
  await Promise.all([desk.close(), doc.close()])
})
