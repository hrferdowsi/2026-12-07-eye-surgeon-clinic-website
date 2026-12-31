// cr-8 SIT round 7: the patient page on screen (cr-8-T27; F17; DS-65, DS-78, DS-82, DS-83, DS-86,
// DS-87), the record's head, details and linked accounts (cr-8-T15b; DS-60, DS-63), the 409 pages of
// payments and notes, the note headings (R73) and the fixed bugs no other spec holds. Every test
// makes the records and bookings it changes.
import { expect, test, type Locator } from '@playwright/test'
import { must } from './cr2-support.js'
import {
  Actor,
  BASE,
  SEEDED,
  SEED_PASSWORD,
  VIEWS,
  assistant,
  clientAddress,
  doctor,
  mobile,
  newPatient,
  newStaff,
  officeBooking,
  patientWithLogin,
  q,
  sideways,
  sql,
  tokenIn,
  uiSignIn,
  word,
} from './cr8-support.js'
import { fillName } from './names.js'

test.use({ baseURL: BASE, locale: 'fa' })
test.beforeEach(async ({ page }) => {
  await page.setExtraHTTPHeaders({ 'X-Forwarded-For': clientAddress() })
})

/** A patient with their own login and a child linked to it. */
async function family(desk: Actor) {
  const parent = await patientWithLogin(desk)
  const child = await newPatient(desk)
  const linked = await desk.post(`/staff/patients/${String(child.id)}/links/`, {
    op: 'add',
    login: parent.number,
    rel: 'child',
  })
  expect(linked.status(), 'the child is linked').toBe(303)
  await parent.actor.close()
  return { parent, child }
}

/** A booking of the office, given to a record as the desk's linking does. */
async function bookedFor(patient: number) {
  const b = await officeBooking()
  sql(`UPDATE booking SET patient_id = ${String(patient)} WHERE id = ${String(b.id)}`)
  return b
}

const loginId = (signIn: string) =>
  Number(must(sql(`SELECT id FROM login WHERE sign_in = ${q(signIn)}`)[0], 'the login').id)

/** The top of the first match, in the page's coordinates. */
const topOf = (l: Locator) => l.first().evaluate((el) => el.getBoundingClientRect().top)

const WORDS = [
  {
    prefix: '',
    lang: 'fa',
    people: /افراد/,
    book: /نوبت/,
  },
  { prefix: '/en', lang: 'en', people: /People on this account/, book: /Book a visit/ },
]

for (const view of VIEWS) {
  for (const w of WORDS) {
    test(`DS-65, DS-82, BA-78: the patient home shows the people, the open one marked, then the next visit, fa and en without sideways scroll (${w.lang}, ${view.name})`, async ({
      page,
    }) => {
      const desk = await assistant()
      const { parent, child } = await family(desk)
      await desk.close()
      await page.setViewportSize(view.viewport)
      await uiSignIn(page, parent.number, parent.password, w.prefix)
      await expect(page).toHaveURL(new RegExp(`${w.prefix}/portal/$`))
      const people = page.getByRole('navigation', { name: w.people })
      await expect(people.getByRole('listitem')).toHaveCount(2)
      await expect(people.locator('[aria-current="true"]')).toContainText(parent.last)
      await expect(people.getByRole('button')).toContainText(child.last)
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(
        w.lang === 'fa' ? 'خانه' : 'Home',
      )
      expect(await sideways(page)).toBe(0)
      // No payment or staff-only word on the patient's page (DS-82, MK-47).
      await expect(page.getByRole('main')).not.toContainText(/پرداخت|Payment|Surgical pathway/)
    })
  }

  test(`DS-65: switching the person keeps the page and renames the heading, ${view.name}`, async ({
    page,
  }) => {
    const desk = await assistant()
    const { parent, child } = await family(desk)
    await desk.close()
    await page.setViewportSize(view.viewport)
    await uiSignIn(page, parent.number, parent.password, '/en')
    await page.goto('/en/portal/visits/')
    await page.getByRole('button', { name: new RegExp(child.last) }).click()
    await expect(page).toHaveURL(/\/en\/portal\/visits\/$/)
    await expect(page.getByRole('heading', { level: 1 })).toContainText(child.last)
    await expect(
      page.locator('[aria-current="true"]').filter({ hasText: child.last }),
    ).toContainText('(this record is open)')
  })

  test(`BA-65, DS-87: the patient cancels a visit after being asked; past visits list only the checked-in one, ${view.name}`, async ({
    page,
  }) => {
    const desk = await assistant()
    const p = await patientWithLogin(desk)
    await Promise.all([desk.close(), p.actor.close()])
    const next = await bookedFor(p.id)
    const seen = await bookedFor(p.id)
    const missed = await bookedFor(p.id)
    // Past visits: one attended, one not. Times differ so the unique slot index holds; `+ id`
    // keeps them apart from another test's visit moved from the same time.
    sql(
      `UPDATE booking SET starts_at = unixepoch('2026-09-03 09:00:00') + id, ends_at = unixepoch('2026-09-03 09:15:00') + id, visit_state = 'seen' WHERE id = ${String(seen.id)}`,
    )
    sql(
      `UPDATE booking SET starts_at = unixepoch('2026-08-24 09:00:00') + id, ends_at = unixepoch('2026-08-24 09:15:00') + id WHERE id = ${String(missed.id)}`,
    )
    await page.setViewportSize(view.viewport)
    await uiSignIn(page, p.number, p.password, '/en')
    await page.goto('/en/portal/visits/')
    const past = page.getByRole('region', { name: 'Past visits' })
    await expect(past.getByRole('listitem')).toHaveCount(1)
    await expect(past.getByRole('listitem')).toContainText('Visited')
    await page.getByRole('button', { name: 'Cancel this visit' }).click()
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Cancel the visit for')
    expect(await sideways(page)).toBe(0)
    await page.getByRole('button', { name: 'Cancel the visit', exact: true }).click()
    await expect(page).toHaveURL(/\/en\/portal\/visits\/#done$/)
    await expect(page.getByRole('button', { name: 'Cancel this visit' })).toHaveCount(0)
    await expect(page.getByRole('main')).toContainText('No visit is booked.')
    expect(sql(`SELECT status FROM booking WHERE id = ${String(next.id)}`)[0]?.status).toBe(
      'cancelled',
    )
  })

  test(`BA-75, DS-78, DS-83: a change request is sent from the page, marked as waiting with the old value kept, and a declined one shows the reason, ${view.name}`, async ({
    page,
  }) => {
    const desk = await assistant()
    const p = await patientWithLogin(desk)
    await Promise.all([desk.close(), p.actor.close()])
    await page.setViewportSize(view.viewport)
    await uiSignIn(page, p.number, p.password, '/en')
    await page.goto('/en/portal/details/')
    await page.getByRole('link', { name: 'Ask to change your details' }).click()
    await expect(page.getByRole('main')).toContainText('do not wait for a reply')
    await page.getByRole('button', { name: 'Send the request' }).click()
    await expect(page.getByRole('alert')).toContainText('Nothing has changed')
    await page.getByLabel('City').fill('Karaj')
    await page.getByRole('button', { name: 'Send the request' }).click()
    await expect(page).toHaveURL(/\/en\/portal\/details\/#done$/)
    await expect(page.getByRole('main')).toContainText('Waiting for the office')
    await expect(page.getByRole('main')).toContainText('Change waiting for approval')
    await expect(page.getByRole('main')).not.toContainText('Karaj')
    expect(await sideways(page)).toBe(0)
    // The office's decision has no page in this build (cr-8-T33): it is written as it will be.
    const reason = `Sample reason ${word()}`
    sql(
      `UPDATE admin_request SET status = 'declined', reply = ${q(reason)}, decided_at = created_at WHERE kind = 'detail_change' AND patient_id = ${String(p.id)}`,
    )
    await page.reload()
    await expect(page.getByRole('main')).toContainText(reason)
    await expect(page.getByRole('main')).not.toContainText('Waiting for the office')
  })

  test(`BA-57, DS-65: a patient adds a child from the page; an empty form names what is missing, ${view.name}`, async ({
    page,
  }) => {
    const desk = await assistant()
    const p = await patientWithLogin(desk)
    await Promise.all([desk.close(), p.actor.close()])
    await page.setViewportSize(view.viewport)
    await uiSignIn(page, p.number, p.password, '/en')
    await page.getByRole('link', { name: 'Add a child or another family member' }).click()
    await page.getByRole('button', { name: 'Add', exact: true }).click()
    await expect(page.getByRole('alert')).toContainText('Enter the first name.')
    const last = word()
    await page.getByLabel('First name').fill('Sample')
    await page.getByLabel('Last name').fill(last)
    await page.getByLabel('Day', { exact: true }).fill('3')
    await page.getByLabel('Month', { exact: true }).selectOption('4')
    await page.getByLabel('Year', { exact: true }).fill('2018')
    await page.getByRole('radio', { name: 'Child' }).check()
    expect(await sideways(page)).toBe(0)
    await page.getByRole('button', { name: 'Add', exact: true }).click()
    await expect(page).toHaveURL(/\/en\/portal\/#done$/)
    await expect(page.getByRole('main')).toContainText(`Open record: Sample ${last}`)
    await expect(page.locator('[aria-current="true"]').filter({ hasText: last })).toContainText(
      'The office has not checked the details yet',
    )
  })

  test(`DS-82, DS-83, DS-86: the question after a seen visit sits below the next visit, with three answers and the safety line, ${view.name}`, async ({
    page,
  }) => {
    const desk = await assistant()
    const p = await patientWithLogin(desk)
    await Promise.all([desk.close(), p.actor.close()])
    const seen = await bookedFor(p.id)
    // Seen two days before the server's fixed clock (2026-12-12 08:00 Tehran).
    const at = Date.parse('2026-12-10T10:00:00+03:30') / 1000 + (seen.id % 900)
    sql(
      `UPDATE booking SET starts_at = ${String(at)}, ends_at = ${String(at + 900)}, visit_state = 'seen', arrived_at = ${String(at)}, seen_at = ${String(at + 900)} WHERE id = ${String(seen.id)}`,
    )
    await page.setViewportSize(view.viewport)
    await uiSignIn(page, p.number, p.password, '/en')
    const card = page.getByRole('group', { name: /How was your visit on/ })
    await expect(card.getByRole('radio')).toHaveCount(3)
    await expect(page.getByRole('main')).toContainText('do not wait for a reply')
    expect(await topOf(page.getByRole('heading', { name: 'Next visit' }))).toBeLessThanOrEqual(
      await topOf(card),
    )
    expect(await sideways(page)).toBe(0)
  })

  test(`BA-52, DS-60, DS-63: the record's head, details and accounts for the assistant; a doctor sees no edit, link or password control, ${view.name}`, async ({
    page,
    browser,
  }) => {
    const desk = await assistant()
    const { parent, child } = await family(desk)
    await desk.close()
    await page.setViewportSize(view.viewport)
    await uiSignIn(page, SEEDED.assistant, SEED_PASSWORD, '/en')
    await expect(page).toHaveURL(/\/en\/staff\//)
    await page.goto(`/en/staff/patients/${String(child.id)}/`)
    await expect(page.getByRole('heading', { level: 1 })).toContainText(child.last)
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Details checked')
    await expect(page.getByRole('main')).toContainText(
      new RegExp(child.number.split('').join('\\s?')),
    )
    await page.getByText('Edit details').click()
    await page.getByLabel('City').fill('Shiraz')
    await page.getByRole('button', { name: 'Save changes' }).click()
    await expect(page.getByRole('definition').filter({ hasText: 'Shiraz' })).toBeVisible()
    expect(await sideways(page)).toBe(0)

    await page.getByRole('link', { name: 'Accounts', exact: true }).click()
    const account = page
      .getByRole('listitem')
      .filter({ hasText: new RegExp(parent.number.split('').join('\\s?')) })
    await expect(account).toHaveCount(1)
    await account.getByText('New one-time password').click()
    await account.getByRole('button', { name: 'Make a one-time password' }).click()
    await expect(account.getByRole('alert')).toBeVisible()
    expect(await sideways(page)).toBe(0)

    const other = await browser.newContext({
      baseURL: BASE,
      viewport: view.viewport,
      extraHTTPHeaders: { 'X-Forwarded-For': clientAddress() },
    })
    const second = await other.newPage()
    await uiSignIn(second, SEEDED.doctor, SEED_PASSWORD, '/en')
    await expect(second).toHaveURL(/\/en\/staff\//)
    for (const section of ['', 'links/']) {
      await second.goto(`/en/staff/patients/${String(child.id)}/${section}`)
      await expect(second.getByRole('heading', { level: 1 })).toContainText(child.last)
      await expect(
        second
          .getByRole('main')
          .getByText(/Edit details|New one-time password|Unlink|Link to another account/),
      ).toHaveCount(0)
    }
    await other.close()

    await account.getByRole('button', { name: 'Unlink' }).click()
    await expect(
      page
        .getByRole('listitem')
        .filter({ hasText: new RegExp(parent.number.split('').join('\\s?')) }),
    ).toHaveCount(0)
  })
}

for (const path of ['/en/portal/people/new/', '/en/portal/details/change/']) {
  test(`cr-8-sit7-regression-1: after a refused send the focus is on the error summary (${path})`, async ({
    page,
  }) => {
    const desk = await assistant()
    const p = await patientWithLogin(desk)
    await Promise.all([desk.close(), p.actor.close()])
    await uiSignIn(page, p.number, p.password, '/en')
    await expect(page).toHaveURL(/\/en\/portal\/$/)
    await page.goto(path)
    if (path.includes('change')) await page.locator('input[name="tel"]').fill('12')
    await page.getByRole('button', { name: /^(Add|Send the request)$/ }).click()
    await expect(page.getByRole('alert')).toBeFocused()
  })
}

test('cr-8-sit7-regression-2, DS-86: an answer to the question after a visit is taken', async ({
  page,
}) => {
  const desk = await assistant()
  const p = await patientWithLogin(desk)
  await Promise.all([desk.close(), p.actor.close()])
  const seen = await bookedFor(p.id)
  const at = Date.parse('2026-12-10T14:00:00+03:30') / 1000 + (seen.id % 900)
  sql(
    `UPDATE booking SET starts_at = ${String(at)}, ends_at = ${String(at + 900)}, visit_state = 'seen', arrived_at = ${String(at)}, seen_at = ${String(at + 900)} WHERE id = ${String(seen.id)}`,
  )
  await uiSignIn(page, p.number, p.password, '/en')
  await page.getByRole('radio', { name: 'Good' }).check()
  const sent = page.waitForResponse((r) => r.request().method() === 'POST')
  await page.getByRole('button', { name: 'Send answer' }).click()
  expect((await sent).status()).toBeLessThan(400)
  // DS-86: thanked, and the card is gone.
  await expect(page.getByRole('main')).toContainText(/Thank/i)
  await expect(page.getByRole('group', { name: /How was your visit on/ })).toHaveCount(0)
})

for (const view of VIEWS) {
  test(`bug cr-8-sit7-accessibility-1, R66, R51: making the patient's own account from the record shows the one-time password, ${view.name}`, async ({
    page,
  }) => {
    const desk = await assistant()
    const p = await newPatient(desk)
    await desk.close()
    await page.setViewportSize(view.viewport)
    await uiSignIn(page, SEEDED.assistant, SEED_PASSWORD, '/en')
    await expect(page).toHaveURL(/\/en\/staff\//)
    await page.goto(`/en/staff/patients/${String(p.id)}/links/`)
    await page.getByRole('button', { name: 'Make an account for the patient' }).click()
    await expect(page.getByRole('heading', { level: 1 })).toContainText('One-time password')
    await expect(page.locator('[data-otp]')).toBeVisible()
  })

  test(`bug cr-8-sit7-functional-1, R91: the portal names a check-up after an operation and a routine check, not "Something else", ${view.name}`, async ({
    page,
  }) => {
    const desk = await assistant()
    const p = await patientWithLogin(desk)
    await Promise.all([desk.close(), p.actor.close()])
    for (const reason of ['post-op', 'routine']) {
      const b = await bookedFor(p.id)
      sql(`UPDATE booking SET reason = ${q(reason)} WHERE id = ${String(b.id)}`)
    }
    await page.setViewportSize(view.viewport)
    await uiSignIn(page, p.number, p.password, '/en')
    await expect(page).toHaveURL(/\/en\/portal\/$/)
    await page.goto('/en/portal/visits/')
    const main = page.getByRole('main')
    await expect(main).toContainText('Check-up after an operation with Dr Ferdousi')
    await expect(main).toContainText('Glasses, contact lenses or a routine eye check')
    await expect(main).not.toContainText('Something else')
  })
}

test('cr-8-T29-regression-4, BA-83: linking a referred booking to a record puts the referral and the name on the record', async ({
  page,
}) => {
  const desk = await assistant()
  const b = await officeBooking()
  const referrer = `Dr ${word()}`
  sql(
    `UPDATE booking SET heard_from = 'doctor', referral_name = ${q(referrer)} WHERE id = ${String(b.id)}`,
  )
  const p = await newPatient(desk, { tel: b.tel })
  const linked = await desk.post(`/staff/bookings/${String(b.id)}/link/`, {
    patient: String(p.id),
  })
  expect(linked.status()).toBe(303)
  await desk.close()
  await uiSignIn(page, SEEDED.assistant, SEED_PASSWORD, '/en')
  await expect(page).toHaveURL(/\/en\/staff\//)
  await page.goto(`/en/staff/patients/${String(p.id)}/`)
  await expect(page.getByRole('definition').filter({ hasText: referrer })).toBeVisible()
})

for (const prefix of ['', '/en']) {
  test(`cr-8-sit4-accessibility-1, DS-59: while acting, a refused or missing page keeps the banner and "Stop" (${prefix === '' ? 'fa' : 'en'})`, async ({
    page,
  }) => {
    const staff = await newStaff('doctor')
    await staff.actor.close()
    await uiSignIn(page, SEEDED.admin, SEED_PASSWORD, prefix)
    await expect(page).toHaveURL(new RegExp(`${prefix}/staff/admin/$`))
    const csrf = await page.locator('input[name="csrf"]').first().inputValue()
    const answer = await page.request.post(
      `${prefix}/staff/admin/act/${String(loginId(staff.email))}/`,
      {
        headers: { Origin: BASE, 'X-Forwarded-For': clientAddress() },
        form: { csrf, reason: 'Checking a refusal' },
        maxRedirects: 0,
      },
    )
    expect(answer.status()).toBe(303)
    for (const [path, status] of [
      ['/password/', 403],
      ['/staff/admin/', 403],
      ['/staff/patients/999999999/', 404],
    ] as const) {
      const res = await page.goto(`${prefix}${path}`)
      expect(res?.status(), path).toBe(status)
      await expect(page.locator('[data-acting]'), path).toContainText(staff.name)
      await expect(page.locator('[data-acting]').getByRole('button'), path).toBeVisible()
    }
    await page.locator('[data-acting]').getByRole('button').click()
    await expect(page.locator('[data-acting]')).toHaveCount(0)
  })
}

test('cr-8-sit4-accessibility-2: after "this time was taken" the focus is on the message', async ({
  page,
}) => {
  await uiSignIn(page, SEEDED.assistant, SEED_PASSWORD, '/en')
  await expect(page).toHaveURL(/\/en\/staff\//)
  // A free time of the public page, opened in the form, then taken by another desk.
  const desk = await assistant()
  const csrf = await desk.csrf()
  for (let attempt = 0; attempt < 8; attempt += 1) {
    const booking = await (await desk.get('/booking/')).text()
    const free = [...booking.matchAll(/<input[^>]*name="slot"[^>]*>/g)]
      .map((m) => m[0])
      .filter((tag) => !tag.includes('disabled'))
      .map((tag) => /value="([^"]+)"/.exec(tag)?.[1] ?? '')
      .filter((v) => v !== '' && !v.startsWith('2027-01'))
    const slot = must(free[Math.floor(Math.random() * free.length)], 'a free time')
    const [date = '', time = ''] = slot.split('T')
    const res = await page.goto(`/en/staff/bookings/new/${date}/${time.replace(':', '')}/`)
    const url = res?.ok() === true ? page.url() : `/en/staff/bookings/new/${date}/${time}/`
    if (url !== page.url()) await page.goto(url)
    if ((await page.getByLabel('Name', { exact: false }).count()) === 0) continue
    const taken = await desk.send('/staff/bookings/', {
      csrf,
      slot,
      name: `Sample ${word()}`,
      tel: mobile(),
      child: 'no',
      reason: 'orbit',
      form_token: tokenIn(booking),
    })
    if (taken.status() !== 303) continue
    await fillName(page, `Sample ${word()}`)
    await page.locator('#n-tel').fill(mobile())
    await page.locator('#n-reason').selectOption({ index: 1 })
    // The child question; the form also asks about an operation (DS-84), with a "No" of its own.
    await page
      .getByRole('group', { name: 'Is this booking for a child?' })
      .getByRole('radio', { name: 'No', exact: true })
      .check()
    await page.getByRole('button', { name: 'Save the booking' }).click()
    await expect(
      page.getByRole('alert').filter({ hasText: 'This time was taken a moment ago' }),
    ).toBeFocused()
    await desk.close()
    return
  }
  throw new Error('no free time after 8 tries')
})

test('cr-8-sit5-accessibility-2, BA-60: a doctor reads the recorded hours of the other calendar', async ({
  page,
}) => {
  await uiSignIn(page, SEEDED.doctor, SEED_PASSWORD, '/en')
  await expect(page).toHaveURL(/\/en\/staff\//)
  await page.goto('/en/staff/doctors/')
  const row = page.getByRole('row').filter({ hasText: 'Sample Optometrist' })
  await expect(row).toContainText('10:00 to 12:00')
  await expect(row).not.toContainText('No hours recorded')
})

test('cr-8-sit6-regression-2, BA-66 (R73): each of the six headings is saved and no other', async () => {
  const desk = await assistant()
  const p = await newPatient(desk)
  const path = `/en/staff/patients/${String(p.id)}/care/`
  for (const heading of ['visit', 'allergies', 'medicines', 'history', 'eye', 'other-topic']) {
    const res = await desk.post(path, { heading, text: `Sample ${heading}` })
    expect(res.status(), heading).toBe(303)
  }
  expect((await desk.post(path, { heading: 'plan', text: 'Sample' })).status()).toBe(422)
  await desk.close()
})

test('contract 1.13.0: a payment before check-in and a change to a withdrawn note answer 409 with the record head, and nothing is written', async () => {
  const desk = await assistant()
  const doc = await doctor()
  const p = await newPatient(desk)
  const b = await bookedFor(p.id)
  const early = await desk.post(`/en/staff/bookings/${String(b.id)}/payment/`, {
    paid: 'paid',
    amount: '1000',
    pay_method: 'cash',
  })
  expect(early.status()).toBe(409)
  expect(await early.text()).toContain(p.last)
  expect(sql(`SELECT id FROM payment WHERE booking_id = ${String(b.id)}`)).toHaveLength(0)

  const text = `Note ${word()}`
  const written = await doc.post(`/en/staff/patients/${String(p.id)}/care/`, {
    heading: 'visit',
    text,
  })
  expect(written.status()).toBe(303)
  const id = Number(sql(`SELECT id FROM note WHERE text = ${q(text)}`)[0]?.id)
  expect((await doc.post(`/en/staff/notes/${String(id)}/withdraw/`)).status()).toBe(303)
  const late = await doc.post(`/en/staff/notes/${String(id)}/edit/`, { text: 'Changed' })
  expect(late.status()).toBe(409)
  expect(await late.text()).toContain(p.last)
  expect(sql(`SELECT text FROM note WHERE id = ${String(id)}`)[0]?.text).toBe(text)
  await Promise.all([desk.close(), doc.close()])
})
