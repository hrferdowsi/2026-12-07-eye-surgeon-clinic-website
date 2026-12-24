// cr-8, design flow F15, payments and fee marks on a visit (cr-8-T25; R79, R80; BA-72, BA-73;
// DS-77). The record's visits section is a placeholder until cr-8-T36, so the forms are sent as the
// browser will send them and what was stored is read from the database; the day list is read on
// screen. Every test makes its own booking, record and logins.
import { expect, test, type Page } from '@playwright/test'
import {
  Actor,
  BASE,
  SEEDED,
  SEED_PASSWORD,
  VIEWS,
  admin,
  assistant,
  clientAddress,
  csrfIn,
  doctor,
  newPatient,
  officeBooking,
  patientWithLogin,
  q,
  sideways,
  sql,
  uiSignIn,
} from './cr8-support.js'

test.use({ baseURL: BASE, locale: 'fa' })
test.beforeEach(async ({ page }) => {
  await page.setExtraHTTPHeaders({ 'X-Forwarded-For': clientAddress() })
})

const money = (booking: number) =>
  sql(`SELECT * FROM payment WHERE booking_id = ${String(booking)}`)[0]
const fee = (booking: number) =>
  sql(`SELECT * FROM fee_adjustment WHERE booking_id = ${String(booking)}`)[0]
const versions = (booking: number) =>
  sql(
    `SELECT v.* FROM entry_version v JOIN payment p ON p.id = v.entry_id
     WHERE v.entry_type = 'payment' AND p.booking_id = ${String(booking)} ORDER BY v.version`,
  )
const lines = (patient: number) =>
  sql(
    `SELECT action, fields, actor, acting_admin FROM audit WHERE patient_id = ${String(patient)}
     AND (action LIKE 'payment%' OR action LIKE 'fee%') ORDER BY id`,
  )
const loginId = (signIn: string) =>
  Number(sql(`SELECT id FROM login WHERE sign_in = ${q(signIn)}`)[0]?.id)

const pay = (who: Actor, booking: number, form: Record<string, string>) =>
  who.post(`/en/staff/bookings/${String(booking)}/payment/`, form)
const setFee = (who: Actor, booking: number, form: Record<string, string>) =>
  who.post(`/en/staff/bookings/${String(booking)}/fee/`, form)

const PAID = { paid: 'paid', amount: '1,500,000', pay_method: 'card_machine', receipt: '1234' }

/** A booking the office made, linked to a new record and checked in. */
async function checkedInVisit(desk: Actor, p?: { id: number; last: string }) {
  const b = await officeBooking()
  const patient = p ?? (await newPatient(desk, { tel: b.tel }))
  const linked = await desk.post(`/staff/bookings/${String(b.id)}/link/`, {
    patient: String(patient.id),
  })
  expect(linked.status(), 'linked').toBe(303)
  const state = () => sql(`SELECT visit_state FROM booking WHERE id = ${String(b.id)}`)[0]
  if (state()?.visit_state === null) {
    expect((await desk.post(`/staff/bookings/${String(b.id)}/check-in/`)).status()).toBe(303)
  }
  expect(state()?.visit_state).toBe('arrived')
  return { booking: b, patient }
}

async function dayRow(page: Page, user: string, date: string, last: string) {
  await uiSignIn(page, user, SEED_PASSWORD, '/en')
  await expect(page).toHaveURL(/\/en\/staff\//)
  await page.goto(`/en/staff/day/${date}/`)
  const row = page.getByRole('listitem').filter({ hasText: last })
  await expect(row).toHaveCount(1)
  return row
}

for (const view of VIEWS) {
  test(`BA-72, DS-77: "paid" recorded at the desk shows on the day row to the assistant and the doctor, ${view.name}`, async ({
    page,
    browser,
  }) => {
    const desk = await assistant()
    const { booking, patient } = await checkedInVisit(desk)
    const answer = await pay(desk, booking.id, PAID)
    expect(answer.status()).toBe(303)
    expect(answer.headers().location).toBe(`/en/staff/patients/${String(patient.id)}/visits/`)
    expect(money(booking.id)).toMatchObject({
      state: 'paid',
      amount: 1_500_000,
      method: 'card_machine',
      receipt: '1234',
    })

    await page.setViewportSize(view.viewport)
    const row = await dayRow(page, SEEDED.assistant, booking.date, patient.last)
    await expect(row).toContainText('Paid')
    expect(await sideways(page)).toBe(0)

    const other = await browser.newContext({
      baseURL: BASE,
      viewport: view.viewport,
      extraHTTPHeaders: { 'X-Forwarded-For': clientAddress() },
    })
    const theirs = await other.newPage()
    await expect(await dayRow(theirs, SEEDED.doctor, booking.date, patient.last)).toContainText(
      'Paid',
    )
    await other.close()
    await desk.close()
  })
}

for (const [state, word] of [
  ['part', /Partly paid|Part paid/],
  ['unpaid', /Not paid/],
] as const) {
  test(`BA-72, DS-77 (bug cr-8-sit6-regression-3): the day row says in words that a visit was recorded as "${state}"`, async ({
    page,
  }) => {
    const desk = await assistant()
    const { booking, patient } = await checkedInVisit(desk)
    const form =
      state === 'part' ? { paid: 'part', amount: '500000', pay_method: 'cash' } : { paid: 'unpaid' }
    expect((await pay(desk, booking.id, form)).status()).toBe(303)
    const row = await dayRow(page, SEEDED.assistant, booking.date, patient.last)
    await expect(row).toContainText(word)
    await desk.close()
  })
}

test('BA-72: a correction keeps the earlier version, and both are in the audit log; Persian digits are read', async () => {
  const desk = await assistant()
  const { booking, patient } = await checkedInVisit(desk)
  expect((await pay(desk, booking.id, PAID)).status()).toBe(303)
  expect(versions(booking.id)).toHaveLength(0)
  const again = await desk.post(`/staff/bookings/${String(booking.id)}/payment/`, {
    paid: 'part',
    amount: '۹۰۰٬۰۰۰',
    pay_method: 'card_to_card',
    receipt: '1234',
  })
  expect(again.status()).toBe(303)
  expect(money(booking.id)).toMatchObject({ state: 'part', amount: 900_000 })
  const [kept] = versions(booking.id)
  expect(JSON.parse(String(kept?.text))).toMatchObject({ state: 'paid', amount: 1_500_000 })
  const log = lines(patient.id)
  expect(log.map((l) => l.action)).toEqual(['payment_record', 'payment_correct'])
  expect(JSON.stringify(log)).not.toContain('900000')
  expect(log[0]?.actor).toBe(loginId(SEEDED.assistant))
  await desk.close()
})

test('BA-72: a visit not checked in takes no payment (409), and a form with a fault saves nothing (422)', async () => {
  const desk = await assistant()
  const loose = await officeBooking()
  expect((await pay(desk, loose.id, PAID)).status(), 'no record').toBe(409)
  expect(money(loose.id)).toBeUndefined()

  const { booking } = await checkedInVisit(desk)
  const faults: Record<string, string>[] = [
    {},
    { paid: 'paid' },
    { paid: 'paid', amount: '10' },
    { ...PAID, amount: '-1' },
    { ...PAID, amount: '1.5' },
    { ...PAID, amount: '1000000001' },
    { ...PAID, pay_method: 'cheque' },
    { ...PAID, receipt: 'x'.repeat(31) },
    { ...PAID, note: 'x'.repeat(301) },
  ]
  for (const form of faults) {
    expect((await pay(desk, booking.id, form)).status(), JSON.stringify(form)).toBe(422)
  }
  expect(money(booking.id)).toBeUndefined()

  // Linked but not checked in (no page of this build leaves a visit so): refused all the same.
  sql(`UPDATE booking SET visit_state = NULL, arrived_at = NULL WHERE id = ${String(booking.id)}`)
  expect((await pay(desk, booking.id, PAID)).status()).toBe(409)
  expect(money(booking.id)).toBeUndefined()
  await desk.close()
})

test('BA-72, BA-73: by direct request a doctor records no payment and an assistant sets no fee mark; patients and strangers reach neither', async () => {
  const desk = await assistant()
  const doc = await doctor()
  const owner = await patientWithLogin(desk)
  const { booking } = await checkedInVisit(desk, owner)
  const free = { fee: 'free', why: 'colleague' }
  expect((await pay(doc, booking.id, PAID)).status()).toBe(403)
  expect((await setFee(desk, booking.id, free)).status()).toBe(403)
  expect((await pay(owner.actor, booking.id, PAID)).status()).toBe(403)
  expect((await setFee(owner.actor, booking.id, free)).status()).toBe(403)

  const stranger = await Actor.make()
  const out = await stranger.send(`/en/staff/bookings/${String(booking.id)}/payment/`, {
    csrf: 'x',
    ...PAID,
  })
  expect([303, 401, 403]).toContain(out.status())
  const forged = await desk.send(`/en/staff/bookings/${String(booking.id)}/payment/`, {
    csrf: 'x',
    ...PAID,
  })
  expect(forged.status()).toBe(403)
  const elsewhere = await desk.http.post(`/en/staff/bookings/${String(booking.id)}/payment/`, {
    form: { csrf: await desk.csrf(), ...PAID },
    headers: { Origin: 'https://example.com' },
    maxRedirects: 0,
  })
  expect(elsewhere.status()).toBe(403)
  expect(money(booking.id)).toBeUndefined()
  expect(fee(booking.id)).toBeUndefined()

  // The patient's own pages name no payment.
  expect((await pay(desk, booking.id, { ...PAID, amount: '7654321' })).status()).toBe(303)
  for (const path of ['/en/portal/', '/en/portal/visits/', '/en/portal/record/']) {
    const answer = await owner.actor.get(path)
    expect(answer.status(), path).toBe(200)
    const html = await answer.text()
    expect(html, path).not.toMatch(/7654321|7,654,321|Card machine|1234</)
  }
  await Promise.all([desk.close(), doc.close(), stranger.close(), owner.actor.close()])
})

test('BA-73: a doctor marks a visit free and another 30%; the values are checked and audited, and "no change" takes the mark away', async () => {
  const desk = await assistant()
  const doc = await doctor()
  const one = await checkedInVisit(desk)
  const two = await checkedInVisit(desk)
  expect(
    (await setFee(doc, one.booking.id, { fee: 'free', why: 'after the operation' })).status(),
  ).toBe(303)
  expect(
    (
      await setFee(doc, two.booking.id, {
        fee: 'adjust',
        adj_percent: '۳۰',
        why: 'colleague’s family',
      })
    ).status(),
  ).toBe(303)
  expect(fee(one.booking.id)).toMatchObject({ kind: 'free', reason: 'after the operation' })
  expect(fee(two.booking.id)).toMatchObject({ kind: 'adjust', percent: 30, amount: null })

  for (const form of [
    {},
    { fee: 'free' },
    { fee: 'adjust', why: 'x' },
    { fee: 'adjust', adj_percent: '101', why: 'x' },
    { fee: 'adjust', adj_percent: '0', why: 'x' },
    { fee: 'adjust', adj_percent: '30', adj_amount: '1000', why: 'x' },
    { fee: 'free', why: 'x'.repeat(301) },
  ] as Record<string, string>[]) {
    expect((await setFee(doc, two.booking.id, form)).status(), JSON.stringify(form)).toBe(422)
  }
  expect(fee(two.booking.id)).toMatchObject({ percent: 30, reason: 'colleague’s family' })

  expect((await setFee(doc, one.booking.id, { fee: 'normal' })).status()).toBe(303)
  expect(fee(one.booking.id)).toBeUndefined()
  expect(lines(one.patient.id).map((l) => l.action)).toEqual(['fee_set', 'fee_clear'])
  await Promise.all([desk.close(), doc.close()])
})

for (const view of VIEWS) {
  test(`BA-73, DS-77 (bug cr-8-sit6-regression-1): the assistant sees the doctor's "No charge" and "Fee adjusted" on the day rows, ${view.name}`, async ({
    page,
  }) => {
    const desk = await assistant()
    const doc = await doctor()
    const one = await checkedInVisit(desk)
    const two = await checkedInVisit(desk)
    expect((await setFee(doc, one.booking.id, { fee: 'free', why: 'follow-up' })).status()).toBe(
      303,
    )
    expect(
      (
        await setFee(doc, two.booking.id, { fee: 'adjust', adj_percent: '30', why: 'family' })
      ).status(),
    ).toBe(303)
    await page.setViewportSize(view.viewport)
    await expect(
      await dayRow(page, SEEDED.assistant, one.booking.date, one.patient.last),
    ).toContainText('No charge')
    await page.goto(`/en/staff/day/${two.booking.date}/`)
    await expect(page.getByRole('listitem').filter({ hasText: two.patient.last })).toContainText(
      'Fee adjusted',
    )
    await Promise.all([desk.close(), doc.close()])
  })
}

test('BA-72, BA-48: a payment recorded while the admin acts as the assistant names both in the audit log', async () => {
  const desk = await assistant()
  const { booking, patient } = await checkedInVisit(desk)
  const boss = await admin()
  const desks = loginId(SEEDED.assistant)
  const act = await boss.post('/en/staff/admin/act/', {
    login: String(desks),
    reason: 'Helping with a payment',
  })
  expect(act.status()).toBe(303)
  // Acting, the password page is refused: the csrf value is read from the assistant's day.
  const csrf = csrfIn(await (await boss.get('/en/staff/day/')).text())
  const paid = await boss.send(`/en/staff/bookings/${String(booking.id)}/payment/`, {
    csrf,
    ...PAID,
  })
  expect(paid.status()).toBe(303)
  expect(lines(patient.id)).toMatchObject([
    { action: 'payment_record', actor: desks, acting_admin: loginId(SEEDED.admin) },
  ])
  await Promise.all([desk.close(), boss.close()])
})

// SQLite gives a deleted booking's id to the next one, which another test may own by now: these
// two tests name their booking by id and name.
const own = (b: { id: number; name: string }) =>
  `SELECT id FROM booking WHERE id = ${String(b.id)} AND name = ${q(b.name)}`

/** Takes away what a test of the delete and the clean-up may have left behind. */
function forget(b: { id: number; name: string }) {
  sql(`DELETE FROM fee_adjustment WHERE booking_id IN (${own(b)})`)
  sql(`DELETE FROM booking WHERE id IN (${own(b)})`)
}

const still = (b: { id: number; name: string }) => sql(own(b))

test('R37 (bug cr-8-sit6-regression-4): the office can delete an unlinked booking the doctor marked "no charge"', async () => {
  const desk = await assistant()
  const doc = await doctor()
  const b = await officeBooking()
  try {
    expect((await setFee(doc, b.id, { fee: 'free', why: 'colleague' })).status()).toBe(303)
    const gone = await desk.post(`/staff/bookings/${String(b.id)}/delete/`, { confirm: 'yes' })
    expect(gone.status()).toBe(303)
    expect(still(b)).toHaveLength(0)
  } finally {
    forget(b)
    await Promise.all([desk.close(), doc.close()])
  }
})

test('R37 (bug cr-8-sit6-regression-4): the clean-up still runs when an old unlinked booking carries a fee mark', async ({
  request,
}) => {
  const doc = await doctor()
  const b = await officeBooking()
  try {
    expect((await setFee(doc, b.id, { fee: 'free', why: 'colleague' })).status()).toBe(303)
    // Nine months before the servers' fixed clock (12 December 2026); bookings are kept six.
    const old = Date.parse('2026-03-09T12:30:00Z') / 1000 + b.id
    sql(
      `UPDATE booking SET starts_at = ${String(old)}, ends_at = ${String(old + 900)} WHERE id = ${String(b.id)}`,
    )
    const run = await request.get(`${BASE}/cdn-cgi/handler/scheduled?cron=30+20+*+*+*`)
    expect(run.status()).toBe(200)
    await expect.poll(() => still(b)).toHaveLength(0)
  } finally {
    forget(b)
    await doc.close()
  }
})
