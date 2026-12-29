// cr-8-T41 part 2: merge, archive and restore (cr-8-T34; R63, R64; BA-55, BA-56; #107's 409s).
// The admin's screens are placeholders until cr-8-T40, so the forms are sent as the browser will
// send them. Delete waits for the backend's migration 0008 and is not covered. Every test makes
// the records it merges or archives.
import { expect, test } from '@playwright/test'
import {
  Actor,
  BASE,
  admin,
  assistant,
  doctor,
  freeSlot,
  newPatient,
  officeBooking,
  patientWithLogin,
  sql,
  word,
} from './cr8-support.js'

test.use({ baseURL: BASE, locale: 'fa' })

const COMPARE = '/en/staff/admin/merge/compare/'
const CONFIRM = '/en/staff/admin/merge/confirm/'

/** True when the record search lists the record `id` for `q`. */
async function finds(who: Actor, q: string, id: number, archived = false): Promise<boolean> {
  const answer = await who.post('/en/staff/find/', { q, ...(archived ? { archived: 'on' } : {}) })
  expect(answer.status(), `search ${q}`).toBe(200)
  return (await answer.text()).includes(`/en/staff/patients/${String(id)}/"`)
}

const count = (table: string, patient: number) =>
  Number(
    sql(
      // A payment belongs to its visit, and moves with it.
      table === 'payment'
        ? `SELECT count(*) AS n FROM payment p JOIN booking b ON b.id = p.booking_id WHERE b.patient_id = ${String(patient)}`
        : `SELECT count(*) AS n FROM ${table} WHERE patient_id = ${String(patient)}`,
    )[0]?.n,
  )

const MOVED = ['booking', 'note', 'staff_message', 'patient_message', 'payment'] as const

test('BA-55: merging X into Y moves its visits, notes, messages, payments and login; X’s number finds Y; both numbers are audited', async () => {
  const desk = await assistant()
  const doc = await doctor()
  const boss = await admin()
  const x = await patientWithLogin(desk)
  const y = await newPatient(desk)

  const b = await officeBooking()
  const at = `/staff/bookings/${String(b.id)}`
  expect((await desk.post(`${at}/link/`, { patient: String(x.id) })).status()).toBe(303)
  expect((await desk.post(`${at}/check-in/`)).status()).toBe(303)
  const paid = await desk.post(`/en${at}/payment/`, {
    paid: 'paid',
    amount: '900000',
    pay_method: 'cash',
  })
  expect(paid.status()).toBe(303)
  const record = `/en/staff/patients/${String(x.id)}`
  expect((await doc.post(`${record}/care/`, { text: `Note ${word()}` })).status()).toBe(303)
  expect((await doc.post(`${record}/talk/`, { text: `Talk ${word()}` })).status()).toBe(303)
  expect(
    (
      await desk.post('/en/staff/messages/', {
        to: 'all',
        patient: String(x.id),
        text: `Msg ${word()}`,
      })
    ).status(),
  ).toBe(303)
  const had = Object.fromEntries(MOVED.map((t) => [t, count(t, x.id)]))
  for (const t of MOVED) expect(had[t], t).toBeGreaterThan(0)

  const chosen = { keep: y.number, other: x.number }
  expect((await boss.post(COMPARE, chosen)).status(), 'the two side by side').toBe(200)
  const ids = { keep: String(y.id), other: String(x.id) }
  expect((await boss.post(CONFIRM, ids)).status(), 'not sure yet').toBe(422)
  for (const t of MOVED) expect(count(t, x.id), t).toBe(had[t])
  expect((await boss.post(CONFIRM, { ...ids, sure: 'yes' })).status()).toBe(303)

  for (const t of MOVED) {
    expect(count(t, x.id), `${t} left behind`).toBe(0)
    expect(count(t, y.id), `${t} moved`).toBe(had[t])
  }
  expect(await finds(desk, x.number, y.id), 'X’s number finds Y').toBe(true)
  // The login whose sign-in number was X's still signs in, and sees Y.
  const again = await Actor.signedIn(x.number, x.password)
  expect(await (await again.get('/en/portal/')).text()).toContain(y.last)
  const lines = sql(
    `SELECT patient_id FROM audit WHERE action = 'patient_merge' AND patient_id IN (${String(x.id)}, ${String(y.id)})`,
  )
  expect(lines.map((l) => l.patient_id).sort()).toEqual([x.id, y.id].sort())

  // #107: the record merged away is a tombstone, and can't be merged or archived again.
  const gone = await desk.get(`${record}/`)
  expect([gone.status(), gone.headers().location]).toEqual([
    303,
    `/en/staff/patients/${String(y.id)}/details/`,
  ])
  expect((await boss.post(COMPARE, chosen)).status(), 'same record now').toBe(409)
  expect((await boss.post(CONFIRM, { ...ids, sure: 'yes' })).status(), 'merged').toBe(409)
  const archive = await boss.post(`/en/staff/admin/patients/${String(x.id)}/archive/`, {
    sure: 'yes',
    reason: 'x',
  })
  expect(archive.status()).toBe(404)
  await Promise.all([desk, doc, boss, x.actor, again].map((a) => a.close()))
})

test('BA-55, #107: the same record twice is 409; an assistant and a doctor have no merge', async () => {
  const desk = await assistant()
  const doc = await doctor()
  const boss = await admin()
  const x = await newPatient(desk)
  const y = await newPatient(desk)
  expect((await boss.post(COMPARE, { keep: x.number, other: x.number })).status()).toBe(409)
  const same = { keep: String(x.id), other: String(x.id), sure: 'yes' }
  expect((await boss.post(CONFIRM, same)).status()).toBe(409)
  for (const who of [desk, doc]) {
    const sent = await who.post(CONFIRM, { keep: String(y.id), other: String(x.id), sure: 'yes' })
    expect(sent.status()).toBe(403)
    expect((await who.post(COMPARE, { keep: y.number, other: x.number })).status()).toBe(403)
  }
  expect(
    sql(`SELECT merged_into FROM patient WHERE id = ${String(x.id)}`)[0]?.merged_into,
  ).toBeNull()
  await Promise.all([desk, doc, boss].map((a) => a.close()))
})

test('BA-56: archive needs "sure" and a reason; the record leaves the search and takes no booking; restore brings it back', async () => {
  const desk = await assistant()
  const boss = await admin()
  const p = await patientWithLogin(desk)
  const op = (what: string) => `/en/staff/admin/patients/${String(p.id)}/${what}/`
  const archivedAt = () =>
    sql(`SELECT archived_at FROM patient WHERE id = ${String(p.id)}`)[0]?.archived_at
  const b = await officeBooking()
  expect(
    (await desk.post(`/staff/bookings/${String(b.id)}/link/`, { patient: String(p.id) })).status(),
  ).toBe(303)

  expect((await boss.post(op('archive'), { reason: 'x' })).status(), 'not sure').toBe(422)
  expect((await boss.post(op('archive'), { sure: 'yes' })).status(), 'no reason').toBe(422)
  const full = { sure: 'yes', reason: `Reason ${word()}` }
  expect((await desk.post(op('archive'), full)).status(), 'assistant').toBe(403)
  expect(archivedAt()).toBeNull()

  expect((await boss.post(op('archive'), full)).status()).toBe(303)
  expect((await boss.post(op('archive'), full)).status(), 'already archived').toBe(409)
  expect(await finds(desk, p.last, p.id)).toBe(false)
  expect(await finds(desk, p.last, p.id, true)).toBe(true)

  // No booking for it, by staff or in the portal.
  const slot = freeSlot(await (await desk.get('/booking/')).text())
  const byStaff = await desk.post('/staff/bookings/', {
    slot,
    patient: String(p.id),
    child: 'no',
    reason: 'orbit',
  })
  // (cr-11, Q16) A chosen record that takes no booking is a field error, not a missing page.
  expect(byStaff.status()).toBe(422)
  // The refusal names the patient field. (This build's booking page has no such field to stand
  // beside: the picked person comes with cr-11-T50.)
  expect(await byStaff.text()).toContain('href="#n-patient"')
  expect(count('booking', p.id), 'nothing is booked').toBe(1)
  const inPortal = await p.actor.post('/en/portal/book/confirm/', {
    who: String(p.id),
    slot,
    reason: 'other',
  })
  expect(inPortal.status()).toBe(404)
  const home = await (await p.actor.get('/en/portal/')).text()
  expect(home).toContain('are archived')

  expect((await desk.post(op('restore'))).status(), 'assistant restores').toBe(403)
  expect((await boss.post(op('restore'))).status()).toBe(303)
  expect(archivedAt()).toBeNull()
  expect(await finds(desk, p.last, p.id)).toBe(true)
  expect(count('booking', p.id), 'the visit is intact').toBe(1)
  expect(await (await p.actor.get('/en/portal/')).text()).toContain(p.last)
  await Promise.all([desk.close(), boss.close(), p.actor.close()])
})

test('BA-55: a signed-out caller reaches no merge', async () => {
  const stranger = await Actor.make()
  const answer = await stranger.send(CONFIRM, { keep: '1', other: '2', sure: 'yes' })
  expect([303, 403]).toContain(answer.status())
  await stranger.close()
})
