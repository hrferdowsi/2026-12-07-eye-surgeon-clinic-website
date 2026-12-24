// cr-8, design flow F15: what the note, payment and fee routes (cr-8-T25, T26; R75, R79, R80;
// BA-61, BA-67, BA-68, BA-72, BA-73) do for a request that no page sends: no session, a forged
// token, a foreign origin, an unknown id; what the admin may do; and the payment state on the day
// list. The record's sections are placeholders until cr-8-T35 and T36, so the forms are sent as
// the browser will send them. Every test makes its own record and booking.
import { expect, test } from '@playwright/test'
import {
  Actor,
  BASE,
  SEEDED,
  SEED_PASSWORD,
  VIEWS,
  admin,
  assistant,
  clientAddress,
  doctor,
  newPatient,
  officeBooking,
  sideways,
  sql,
  uiSignIn,
  word,
} from './cr8-support.js'

test.use({ baseURL: BASE, locale: 'fa' })

const PAID = { paid: 'paid', amount: '1500000', pay_method: 'cash' }
const FREE = { fee: 'free', why: 'colleague' }

const count = (table: string, where: string) =>
  Number(sql(`SELECT count(*) AS n FROM ${table} WHERE ${where}`)[0]?.n)

/** A booking the office made, linked to a new record and checked in. */
async function visitOf(desk: Actor) {
  const booking = await officeBooking()
  const patient = await newPatient(desk, { tel: booking.tel })
  const linked = await desk.post(`/staff/bookings/${String(booking.id)}/link/`, {
    patient: String(patient.id),
  })
  expect(linked.status(), 'linked').toBe(303)
  const state = () => sql(`SELECT visit_state FROM booking WHERE id = ${String(booking.id)}`)[0]
  if (state()?.visit_state === null) {
    expect((await desk.post(`/staff/bookings/${String(booking.id)}/check-in/`)).status()).toBe(303)
  }
  expect(state()?.visit_state).toBe('arrived')
  return { booking, patient }
}

async function noteBy(who: Actor, patient: number, section: 'care' | 'private') {
  const text = `Note ${word()} ${word()}`
  const made = await who.post(`/en/staff/patients/${String(patient)}/${section}/`, { text })
  expect(made.status(), 'the note is saved').toBe(303)
  return { id: Number(sql(`SELECT id FROM note WHERE text = '${text}'`)[0]?.id), text }
}

test('BA-67, BA-72, BA-73: with no session, a forged token or a foreign origin, no note, payment or fee is written', async () => {
  const desk = await assistant()
  const doc = await doctor()
  const { booking, patient } = await visitOf(desk)
  const note = await noteBy(doc, patient.id, 'care')
  const p = `/en/staff/patients/${String(patient.id)}`
  const forms: [string, Record<string, string>][] = [
    [`${p}/care/`, { text: 'forged' }],
    [`${p}/private/`, { text: 'forged' }],
    [`/en/staff/notes/${String(note.id)}/edit/`, { text: 'forged' }],
    [`/en/staff/notes/${String(note.id)}/withdraw/`, {}],
    [`/en/staff/notes/${String(note.id)}/share/`, {}],
    [`/en/staff/bookings/${String(booking.id)}/payment/`, PAID],
    [`/en/staff/bookings/${String(booking.id)}/fee/`, FREE],
  ]
  const stranger = await Actor.make()
  for (const [path, form] of forms) {
    const out = await stranger.send(path, { csrf: 'x', ...form })
    expect([303, 401, 403], `no session ${path}`).toContain(out.status())
    expect((await doc.send(path, { csrf: 'x', ...form })).status(), `forged ${path}`).toBe(403)
    const elsewhere = await doc.http.post(path, {
      form: { csrf: await doc.csrf(), ...form },
      headers: { Origin: 'https://example.com' },
      maxRedirects: 0,
    })
    expect(elsewhere.status(), `foreign origin ${path}`).toBe(403)
  }
  for (const path of [`${p}/care/`, `/en/staff/notes/${String(note.id)}/versions/`]) {
    const out = await stranger.get(path)
    expect([303, 401], path).toContain(out.status())
    expect(await out.text(), path).not.toContain(note.text)
  }
  expect(count('note', `patient_id = ${String(patient.id)}`)).toBe(1)
  expect(sql(`SELECT * FROM note WHERE id = ${String(note.id)}`)[0]).toMatchObject({
    text: note.text,
    shared_at: null,
    withdrawn_at: null,
  })
  expect(count('payment', `booking_id = ${String(booking.id)}`)).toBe(0)
  expect(count('fee_adjustment', `booking_id = ${String(booking.id)}`)).toBe(0)
  await Promise.all([desk.close(), doc.close(), stranger.close()])
})

test('BA-68, BA-72: an unknown id is 404, and the address of a form opened as a page goes to the day list', async () => {
  const desk = await assistant()
  const doc = await doctor()
  const gone = '99999999'
  expect((await doc.get(`/en/staff/patients/${gone}/care/`)).status()).toBe(404)
  expect((await doc.post(`/en/staff/patients/${gone}/care/`, { text: 'x' })).status()).toBe(404)
  expect((await doc.post(`/en/staff/notes/${gone}/edit/`, { text: 'x' })).status()).toBe(404)
  expect((await doc.get(`/en/staff/notes/${gone}/versions/`)).status()).toBe(404)
  expect((await desk.post(`/en/staff/bookings/${gone}/payment/`, PAID)).status()).toBe(404)
  expect((await doc.post(`/en/staff/bookings/${gone}/fee/`, FREE)).status()).toBe(404)
  for (const path of [
    `/en/staff/notes/${gone}/edit/`,
    `/en/staff/bookings/${gone}/payment/`,
    `/en/staff/bookings/${gone}/fee/`,
  ]) {
    const res = await desk.get(path)
    expect([res.status(), res.headers().location], path).toEqual([303, '/en/staff/day/'])
  }
  await Promise.all([desk.close(), doc.close()])
})

test('BA-68, BA-72, BA-73: the admin records a payment, sets a fee and corrects a doctor’s private note; the earlier text is kept', async () => {
  const desk = await assistant()
  const doc = await doctor()
  const boss = await admin()
  const { booking, patient } = await visitOf(desk)
  expect((await boss.post(`/staff/bookings/${String(booking.id)}/payment/`, PAID)).status()).toBe(
    303,
  )
  expect((await boss.post(`/staff/bookings/${String(booking.id)}/fee/`, FREE)).status()).toBe(303)
  expect(count('payment', `booking_id = ${String(booking.id)}`)).toBe(1)
  expect(count('fee_adjustment', `booking_id = ${String(booking.id)}`)).toBe(1)

  const note = await noteBy(doc, patient.id, 'private')
  const next = `Corrected ${word()}`
  expect(
    (await boss.post(`/en/staff/notes/${String(note.id)}/edit/`, { text: next })).status(),
  ).toBe(303)
  // The versions page is a placeholder until cr-8-T36: its status, and the text that is kept.
  expect((await doc.get(`/en/staff/notes/${String(note.id)}/versions/`)).status()).toBe(200)
  expect(
    sql(
      `SELECT text FROM entry_version WHERE entry_type = 'note' AND entry_id = ${String(note.id)}`,
    ),
  ).toEqual([{ text: note.text }])
  await Promise.all([desk.close(), doc.close(), boss.close()])
})

for (const view of VIEWS) {
  test(`BA-61: the day list of one doctor shows the payment state, on the visit's day and on a past date, ${view.name}`, async ({
    page,
  }) => {
    const desk = await assistant()
    const paid = await visitOf(desk)
    const open = await visitOf(desk)
    expect(
      (await desk.post(`/staff/bookings/${String(paid.booking.id)}/payment/`, PAID)).status(),
    ).toBe(303)
    await page.setViewportSize(view.viewport)
    await page.setExtraHTTPHeaders({ 'X-Forwarded-For': clientAddress() })
    await uiSignIn(page, SEEDED.doctor, SEED_PASSWORD, '/en')
    await expect(page).toHaveURL(/\/en\/staff\//)
    const row = (last: string) => page.getByRole('listitem').filter({ hasText: last })

    await page.goto(`/en/staff/day/${paid.booking.date}/1/`)
    await expect(row(paid.patient.last)).toContainText('Paid')
    await page.goto(`/en/staff/day/${open.booking.date}/1/`)
    await expect(row(open.patient.last)).toHaveCount(1)
    await expect(row(open.patient.last).getByText('Paid', { exact: true })).toHaveCount(0)

    // A date before the servers' fixed clock (12 December 2026).
    const then = Date.parse('2026-12-08T16:00:00+03:30') / 1000 + paid.booking.id
    sql(
      `UPDATE booking SET starts_at = ${String(then)}, ends_at = ${String(then + 900)} WHERE id = ${String(paid.booking.id)}`,
    )
    await page.goto('/en/staff/day/2026-12-08/1/')
    await expect(row(paid.patient.last)).toContainText('Paid')
    expect(await sideways(page)).toBe(0)
    await desk.close()
  })
}
