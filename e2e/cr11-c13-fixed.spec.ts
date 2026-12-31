// cr-11, build cycle 13: tests that keep closed what was fixed in rounds 5 and 6 and is on develop.
// 1. BA-163 (R20b): a landline outside Iran, on a record, a new record and the patient's request.
// 2. Bug cr-11-sit5-pen-01 (R88, BA-79): the payment's history line stands on the record the visit
//    has when the line is written.
// 3. Bug cr-11-sit5-functional-2-02 (BA-158; contract 1.27.12): a move of a visit that was moved
//    meanwhile is refused, when the form says in `was` which time it was drawn with.
// Every test makes its own people and visits.
import { expect, test, type Page } from '@playwright/test'
import { must } from './cr2-support.js'
import {
  Actor,
  BASE,
  DESKTOP_VIEW,
  PHONE_VIEW,
  SEEDED,
  SEED_PASSWORD,
  admin,
  assistant,
  clientAddress,
  freeSlot,
  newPatient,
  officeBooking,
  onToday,
  patientByLast,
  patientWithLogin,
  sideways,
  sql,
  uiSignIn,
  word,
  mobile,
} from './cr8-support.js'

test.use({ baseURL: BASE })
test.beforeEach(async ({ page }) => {
  await page.setExtraHTTPHeaders({ 'X-Forwarded-For': clientAddress() })
})

// ---------------------------------------------------------------- BA-163, a landline from abroad

/** A Berlin landline of the test's own, so that no record of another test shares it. */
function german() {
  const rest = String(Math.floor(Math.random() * 1e7)).padStart(7, '0')
  return {
    typed: `030 ${rest}`,
    stored: `+4930${rest}`,
    /** As a page shows it: with its country code, in whatever groups. */
    shown: new RegExp(`\\+49\\s*30\\s*${rest.split('').join('\\s*')}`),
  }
}
const IRAN_REFUSED = '09120000011'

const phoneGroup = (page: Page, legend: RegExp) => {
  const group = page.getByRole('group', { name: legend })
  return {
    country: group.getByLabel('Country', { exact: true }),
    code: group.getByLabel('Country code', { exact: true }),
    number: group.getByLabel('Number', { exact: true }),
  }
}

async function typeGerman(page: Page, typed: string) {
  const landline = phoneGroup(page, /^Landline/)
  await landline.country.selectOption({ label: 'Germany' })
  await expect(landline.code).toHaveValue('49')
  await landline.number.fill(typed)
}

const storedLandline = (id: number) =>
  sql(`SELECT landline, landline_cc FROM patient WHERE id = ${String(id)}`)[0]

for (const [name, viewport] of [
  ['phone', PHONE_VIEW],
  ['desktop', DESKTOP_VIEW],
] as const) {
  test(`BA-163, R20b (${name}): a German landline is saved on a record and shown with its code; with Iran a mobile is refused there`, async ({
    page,
  }) => {
    await page.setViewportSize(viewport)
    const number = german()
    const desk = await assistant()
    const who = await newPatient(desk)
    await desk.close()
    await uiSignIn(page, SEEDED.assistant, SEED_PASSWORD, '/en')
    await expect(page).toHaveURL(/\/en\/staff\//)
    await page.goto(`/en/staff/patients/${String(who.id)}/details/`)
    const edit = page.getByText('Edit details', { exact: true })
    const save = page.getByRole('button', { name: 'Save changes', exact: true })

    await edit.click()
    await phoneGroup(page, /^Landline/).number.fill(IRAN_REFUSED)
    await save.click()
    await expect(page.getByRole('alert')).toBeVisible()
    await expect(phoneGroup(page, /^Landline/).number).toHaveAttribute('aria-invalid', 'true')
    await expect(phoneGroup(page, /^Landline/).number).toHaveValue(IRAN_REFUSED)
    expect(storedLandline(who.id)).toEqual({ landline: null, landline_cc: null })

    // A refused form comes back open.
    await typeGerman(page, number.typed)
    await save.click()
    await expect(page.getByRole('main').getByRole('link', { name: number.shown })).toBeVisible()
    expect(storedLandline(who.id)).toEqual({ landline: number.stored, landline_cc: '49' })
    expect(await sideways(page)).toBe(0)
  })

  test(`BA-163, R20b (${name}): a new record takes a German landline`, async ({ page }) => {
    await page.setViewportSize(viewport)
    const number = german()
    const last = word()
    await uiSignIn(page, SEEDED.assistant, SEED_PASSWORD, '/en')
    await expect(page).toHaveURL(/\/en\/staff\//)
    await page.goto('/en/staff/patients/new/')
    await page.getByLabel('First name', { exact: true }).fill('Sample')
    await page.getByLabel('Last name', { exact: true }).fill(last)
    await phoneGroup(page, /^Mobile number/).number.fill(mobile())
    await typeGerman(page, number.typed)
    await page.getByLabel('No account for now', { exact: true }).check()
    await page.getByRole('button', { name: 'Create the record', exact: true }).click()
    await expect(page).toHaveURL(/\/en\/staff\/patients\/\d+\/details\//)
    await expect(page.getByRole('main').getByRole('link', { name: number.shown })).toBeVisible()
    const made = must(patientByLast(last)[0], 'the new record')
    expect(storedLandline(Number(made.id))).toEqual({ landline: number.stored, landline_cc: '49' })
    expect(await sideways(page)).toBe(0)
  })

  test(`BA-163, BA-75 (${name}): a patient asks for a German landline; the request holds it and the record is unchanged`, async ({
    page,
  }) => {
    await page.setViewportSize(viewport)
    const desk = await assistant()
    const number = german()
    const who = await patientWithLogin(desk)
    await Promise.all([desk.close(), who.actor.close()])
    await uiSignIn(page, who.number, who.password, '/en')
    await expect(page).toHaveURL(/\/en\/portal\//)
    await page.goto('/en/portal/details/change/')
    await typeGerman(page, number.typed)
    await page.getByRole('button', { name: 'Send the request', exact: true }).click()
    await expect(page).toHaveURL(/\/en\/portal\/details\/(#.*)?$/)
    const [request] = sql(
      `SELECT proposed FROM admin_request WHERE kind = 'detail_change' AND patient_id = ${String(who.id)}`,
    )
    expect(JSON.parse(String(request?.proposed))).toEqual([
      { field: 'landline', old: '', new: number.stored },
    ])
    expect(storedLandline(who.id)).toEqual({ landline: null, landline_cc: null })
    expect(await sideways(page)).toBe(0)
  })
}

// ---------------------------------------------------------------- bug cr-11-sit5-pen-01

test('R88, BA-79 (bug cr-11-sit5-pen-01): a visit linked to another record while its payment is written has the payment in that record’s history', async () => {
  const desk = await assistant()
  const booked = await officeBooking()
  const first = await newPatient(desk)
  const second = await newPatient(desk)
  const visit = onToday(booked)
  const linked = await desk.post(`/staff/bookings/${String(visit.id)}/link/`, {
    patient: String(first.id),
  })
  expect(linked.status(), 'the visit is linked and checked in').toBe(303)

  const payment = `/staff/bookings/${String(visit.id)}/payment/`
  const paid = { paid: 'paid', amount: '1000', pay_method: 'cash' }
  expect((await desk.post(payment, paid)).status(), 'the payment').toBe(303)

  // Now the payment is corrected, and the other person's change of the link lands after the route
  // has read the visit: a trigger does it on the row that keeps the earlier version, inside the
  // same batch, so the order is certain. It is for this payment only, so no other test meets it.
  const id = Number(
    must(sql(`SELECT id FROM payment WHERE booking_id = ${String(visit.id)}`)[0], 'the payment').id,
  )
  const trigger = `e2e_relink_${String(visit.id)}`
  sql(
    `CREATE TRIGGER ${trigger} AFTER INSERT ON entry_version
     WHEN NEW.entry_type = 'payment' AND NEW.entry_id = ${String(id)}
     BEGIN UPDATE booking SET patient_id = ${String(second.id)} WHERE id = ${String(visit.id)}; END`,
  )
  try {
    expect((await desk.post(payment, { ...paid, amount: '2000' })).status()).toBe(303)
  } finally {
    sql(`DROP TRIGGER ${trigger}`)
  }

  expect(sql(`SELECT patient_id FROM booking WHERE id = ${String(visit.id)}`)[0]).toEqual({
    patient_id: second.id,
  })
  expect(
    sql(
      `SELECT action, patient_id FROM audit WHERE action IN ('payment_record', 'payment_correct')
       AND patient_id IN (${String(first.id)}, ${String(second.id)}) ORDER BY id`,
    ),
  ).toEqual([
    // Recorded while the visit was the first record's; corrected when it was the second's.
    { action: 'payment_record', patient_id: first.id },
    { action: 'payment_correct', patient_id: second.id },
  ])
  await desk.close()
})

// ---------------------------------------------------------------- bug cr-11-sit5-functional-2-02

/** A visit's stored start in Tehran as a time's value, "2027-01-18T17:00". */
const slotOf = (startsAt: number) =>
  new Date((startsAt + 210 * 60) * 1000).toISOString().slice(0, 16)

const bookingRow = (id: number) =>
  must(sql(`SELECT starts_at, doctor_id FROM booking WHERE id = ${String(id)}`)[0], 'the booking')

async function twoFreeTimes(who: Actor, path: string): Promise<[string, string]> {
  const html = await (await who.get(path)).text()
  const one = freeSlot(html)
  let other = freeSlot(html)
  for (let i = 0; i < 50 && other === one; i += 1) other = freeSlot(html)
  expect(other, 'a second free time').not.toBe(one)
  return [one, other]
}

for (const [name, viewport] of [
  ['phone', PHONE_VIEW],
  ['desktop', DESKTOP_VIEW],
] as const) {
  test(`BA-158 (bug cr-11-sit5-functional-2-02, ${name}): a move page left open does not overwrite a move saved meanwhile, and shows the time the visit has now`, async ({
    page,
  }) => {
    await page.setViewportSize(viewport)
    const visit = await officeBooking()
    const path = `/en/staff/bookings/${String(visit.id)}/time/`
    await uiSignIn(page, SEEDED.assistant, SEED_PASSWORD, '/en')
    await expect(page).toHaveURL(/\/en\/staff\//)
    await page.goto(path)
    const before = bookingRow(visit.id)
    // The page's own hidden field: the visit as it stood when the page was made.
    const was = await page.locator('input[name="was"]').inputValue()
    expect(was).toBe(`${slotOf(Number(before.starts_at))}/${String(before.doctor_id)}`)

    // Somebody else moves it.
    const boss = await admin()
    const [theirs, mine] = await twoFreeTimes(boss, path)
    expect((await boss.post(path, { slot: theirs, was })).status(), 'the other move').toBe(303)
    await boss.close()

    // The times stand under their days: the day of the chosen time is opened first.
    const choice = page.locator(`input[name="slot"][value="${mine}"]`)
    await page.locator('details').filter({ has: choice }).locator('summary').click()
    await page.locator('label').filter({ has: choice }).click()
    await expect(choice).toBeChecked()
    // `was` says which time the page was drawn with. A page that does not send it yet is given it
    // here; a page that does keeps its own.
    await page
      .locator('input[name="slot"]')
      .first()
      .evaluate((input, value) => {
        const form = (input as HTMLInputElement).form
        if (!form || form.elements.namedItem('was')) return
        const hidden = document.createElement('input')
        hidden.type = 'hidden'
        hidden.name = 'was'
        hidden.value = value
        form.append(hidden)
      }, was)
    await page.getByRole('button', { name: 'Save the new time', exact: true }).click()

    await expect(page.getByRole('alert')).toContainText('Nothing was')
    const now = slotOf(Number(bookingRow(visit.id).starts_at))
    expect(now, 'the other person’s time stands').toBe(theirs)
    await expect(
      page.getByRole('definition').filter({ hasText: now.slice(11) }),
      'the page shows the time the visit has now',
    ).toBeVisible()
    // And the history has no line for the refused move, from the old time to the one chosen here.
    const line = (slot: string) => `day=${slot.slice(0, 10)},hours=${slot.slice(11)}-`
    const old = slotOf(Number(before.starts_at))
    expect(
      sql(
        // instr, not LIKE: D1 refuses a LIKE pattern of this length.
        `SELECT id FROM audit WHERE action = 'booking_move'
         AND instr(fields, '${line(old)}') > 0 AND instr(fields, '${line(mine)}') > 0`,
      ),
    ).toEqual([])
    expect(await sideways(page)).toBe(0)
  })
}
