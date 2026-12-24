// cr-8 SIT round 10: delete as a tombstone and the kept record's own number (cr-8-T34), the staff
// Messages page and thread (cr-8-T35), the record's visits and pathway sections and the check-ups
// list (cr-8-T36), the figures route (cr-8-T39), the admin home, users and new staff account
// (cr-8-T40 part 1), the doctor's wording (cr-9-5, cr-9-6) and the retests of the cr-8 sit 5 and
// sit 8 bugs that a browser or a request can show. Every test makes the logins, records and
// bookings it changes; the seeded logins only sign in.
import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Browser, type Page } from '@playwright/test'
import {
  Actor,
  BASE,
  SEEDED,
  SEED_PASSWORD,
  SERVER_TODAY,
  VIEWS,
  admin,
  assistant,
  clientAddress,
  csrfIn,
  doctor,
  mobile,
  newPatient,
  newStaff,
  newStaffOtp,
  officeBooking,
  patientByLast,
  patientWithLogin,
  q,
  sideways,
  sql,
  uiSignIn,
  visitor,
  word,
} from './cr8-support.js'

test.use({ baseURL: BASE, locale: 'fa' })

const WCAG = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']

async function sound(page: Page, where: string) {
  // The entry animation fades text in; measured midway, its contrast is not the page's.
  await page.evaluate(async () => {
    await document.fonts.ready
    await Promise.all(
      document.getAnimations().map((a) => a.finished.catch((): undefined => undefined)),
    )
  })
  const found = await new AxeBuilder({ page }).withTags(WCAG).analyze()
  expect(
    found.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join()}`),
    where,
  ).toEqual([])
  expect(await sideways(page), where).toBe(0)
}

/** A page of its own, signed in, at one width. */
async function signedIn(
  browser: Browser,
  user: string,
  password: string,
  viewport = VIEWS[1]?.viewport,
  javaScriptEnabled = true,
) {
  const context = await browser.newContext({
    ...visitor(),
    viewport: viewport ?? null,
    javaScriptEnabled,
  })
  const page = await context.newPage()
  await uiSignIn(page, user, password, '/en')
  await expect(page).toHaveURL(/\/en\/(staff|portal)\//)
  return { context, page }
}

const row = (id: number) => sql(`SELECT * FROM patient WHERE id = ${String(id)}`)[0] ?? {}

/** P8: another area's page sends a session to its own home. */
const homeFor = (isPatient: boolean) => (isPatient ? '/en/portal/' : '/en/staff/')

// ---------------------------------------------------------------- delete (R64, BA-56)

test('BA-56, R64: the admin deletes an empty record; its details are erased, its visit kept unlinked, the reason recorded', async () => {
  const desk = await assistant()
  const boss = await admin()
  const p = await newPatient(desk)
  const b = await officeBooking()
  expect(
    (await desk.post(`/staff/bookings/${String(b.id)}/link/`, { patient: String(p.id) })).status(),
  ).toBe(303)
  const op = (what: string) => `/en/staff/admin/patients/${String(p.id)}/${what}/`
  const reason = `Entered twice ${word()}`

  expect((await boss.post(op('delete'), { reason })).status(), 'not sure').toBe(422)
  expect((await boss.post(op('delete'), { sure: 'yes' })).status(), 'no reason').toBe(422)
  expect((await desk.post(op('delete'), { sure: 'yes', reason })).status(), 'assistant').toBe(403)
  expect(row(p.id).last_name).toBe(p.last)

  const done = await boss.post(op('delete'), { sure: 'yes', reason })
  expect([done.status(), done.headers().location]).toEqual([303, '/en/staff/admin/'])
  expect(row(p.id)).toMatchObject({ first_name: '', last_name: '', mobile: null })
  expect(row(p.id).deleted_at).not.toBeNull()
  expect(sql(`SELECT patient_id FROM booking WHERE id = ${String(b.id)}`)[0]?.patient_id).toBeNull()
  expect(
    sql(`SELECT action, reason FROM record_action WHERE patient_id = ${String(p.id)}`),
  ).toEqual([{ action: 'delete', reason }])
  const found = await desk.post('/en/staff/find/', { q: p.number, archived: 'on' })
  expect(await found.text()).not.toContain(`/en/staff/patients/${String(p.id)}/"`)
  expect((await boss.post(op('delete'), { sure: 'yes', reason })).status(), 'twice').toBe(404)
  await Promise.all([desk.close(), boss.close()])
})

test('BA-56: a record with a note is not deleted (409) and nothing changes; archive and restore are recorded with their reason', async () => {
  const desk = await assistant()
  const doc = await doctor()
  const boss = await admin()
  const p = await newPatient(desk)
  const note = await doc.post(`/en/staff/patients/${String(p.id)}/care/`, { text: word() })
  expect(note.status()).toBe(303)
  const op = (what: string) => `/en/staff/admin/patients/${String(p.id)}/${what}/`
  const refused = await boss.post(op('delete'), { sure: 'yes', reason: 'x' })
  expect(refused.status()).toBe(409)
  expect(row(p.id)).toMatchObject({ last_name: p.last, deleted_at: null, archived_at: null })

  const reason = `Moved away ${word()}`
  expect((await boss.post(op('archive'), { sure: 'yes', reason })).status()).toBe(303)
  expect((await boss.post(op('restore'))).status()).toBe(303)
  expect(
    sql(`SELECT action, reason FROM record_action WHERE patient_id = ${String(p.id)} ORDER BY id`),
  ).toEqual([
    { action: 'archive', reason },
    { action: 'restore', reason: '' },
  ])
  await Promise.all([desk.close(), doc.close(), boss.close()])
})

test('R63, BA-55: after merging an older record into a newer one, the kept record still shows its own number', async () => {
  const desk = await assistant()
  const boss = await admin()
  const older = await newPatient(desk)
  const newer = await newPatient(desk)
  const merged = await boss.post('/en/staff/admin/merge/confirm/', {
    keep: String(newer.id),
    other: String(older.id),
    sure: 'yes',
  })
  expect(merged.status()).toBe(303)
  const found = await (await desk.post('/en/staff/find/', { q: older.number })).text()
  expect(found, 'the old number finds the kept record').toContain(
    `/en/staff/patients/${String(newer.id)}/"`,
  )
  expect(found.replace(/\s/g, ''), 'shown with its own number').toContain(newer.number)

  // Bug cr-8-sit8-functional-4: a record cannot be asked to merge with itself, by either number.
  for (const other of [newer.number, older.number]) {
    const asked = await desk.post('/en/staff/admin-requests/', {
      kind: 'merge',
      patient: String(newer.id),
      other_patient: other,
      reason: 'self',
    })
    expect(asked.status(), `merge with ${other}`).toBe(422)
  }
  await Promise.all([desk.close(), boss.close()])
})

// ---------------------------------------------------------------- staff messages (T35)

for (const view of VIEWS) {
  test(`BA-69, DS-76: a new message from the Messages page, its count, the thread and a reply, ${view.name}`, async ({
    browser,
  }) => {
    const from = await newStaff('assistant')
    const to = await newStaff('doctor')
    const a = await signedIn(browser, from.email, from.password, view.viewport)
    await a.page.goto('/en/staff/messages/')
    await a.page.locator('summary', { hasText: 'New message to a colleague' }).click()
    await a.page.getByRole('button', { name: /^Send/ }).click()
    await expect(a.page.getByRole('alert')).toBeVisible()
    const text = `Please look ${word()}`
    await a.page.getByLabel('To', { exact: true }).selectOption({ label: to.name })
    await a.page.getByRole('main').getByRole('textbox').fill(text)
    await a.page.getByRole('button', { name: /^Send/ }).click()
    await expect(a.page.getByRole('main')).toContainText(text)

    const d = await signedIn(browser, to.email, to.password, view.viewport)
    await d.page.goto('/en/staff/messages/')
    const colleagues = d.page.getByRole('region', { name: /Messages from colleagues/ })
    const mine = colleagues.getByRole('listitem').filter({ hasText: text })
    await expect(mine).toContainText(from.name)
    const unread = await colleagues.locator('.tag--new').count()
    expect(unread).toBeGreaterThan(0)
    await expect(colleagues.getByRole('heading')).toContainText(String(unread))
    await sound(d.page, 'messages')

    await mine.getByRole('link', { name: /Reply/ }).click()
    await expect(d.page.getByRole('heading', { level: 1 })).toHaveText('Messages with colleagues')
    await expect(d.page.getByRole('main')).toContainText('The patient does not')
    const reply = `Done ${word()}`
    await d.page.getByRole('main').getByRole('textbox').last().fill(reply)
    await d.page.getByRole('button', { name: 'Send reply' }).click()
    await expect(d.page.getByRole('main')).toContainText(reply)
    await sound(d.page, 'thread')

    await d.page.goto('/en/staff/messages/')
    await expect(mine.first()).toBeVisible()
    await expect(mine.locator('.tag--new')).toHaveCount(0)
    await Promise.all([a.context.close(), d.context.close(), from.actor.close(), to.actor.close()])
  })
}

// ---------------------------------------------------------------- visits, pathway (T36)

async function checkedIn() {
  const desk = await assistant()
  const p = await newPatient(desk)
  const b = await officeBooking()
  const at = `/staff/bookings/${String(b.id)}`
  expect((await desk.post(`${at}/link/`, { patient: String(p.id) })).status()).toBe(303)
  expect((await desk.post(`${at}/check-in/`)).status()).toBe(303)
  await desk.close()
  return p
}

for (const view of VIEWS) {
  test(`BA-72, BA-73, DS-77: the visits section records a payment (assistant) and a fee mark (doctor), ${view.name}`, async ({
    browser,
  }) => {
    const p = await checkedIn()
    const at = `/en/staff/patients/${String(p.id)}/visits/`
    const a = await signedIn(browser, SEEDED.assistant, SEED_PASSWORD, view.viewport)
    await a.page.goto(at)
    const main = a.page.getByRole('main')
    await expect(main.locator('summary', { hasText: 'Visit fee' })).toHaveCount(0)
    await main.locator('summary', { hasText: 'Record payment' }).click()
    await main.getByRole('button', { name: 'Save payment' }).click()
    await expect(a.page.getByRole('alert')).toContainText('Choose one.')
    await main.getByRole('radio', { name: 'Paid', exact: true }).check()
    await main.getByLabel('Amount (toman)').fill('450000')
    await main.getByRole('radio', { name: 'Card machine' }).check()
    await main.getByRole('button', { name: 'Save payment' }).click()
    await expect(main).toContainText('450000 toman')
    await expect(main).toContainText('Card machine')
    await sound(a.page, 'visits, assistant')

    const d = await signedIn(browser, SEEDED.doctor, SEED_PASSWORD, view.viewport)
    await d.page.goto(at)
    const theirs = d.page.getByRole('main')
    await expect(theirs.locator('summary', { hasText: /payment/i })).toHaveCount(0)
    await theirs.locator('summary', { hasText: 'Visit fee' }).click()
    await theirs.getByRole('radio', { name: 'No charge' }).check()
    const why = `Colleague ${word()}`
    await theirs.getByLabel('Reason').fill(why)
    await theirs.getByRole('button', { name: 'Save', exact: true }).click()
    await expect(theirs).toContainText(why)
    await expect(theirs).toContainText('No charge')
    await sound(d.page, 'visits, doctor')
    await Promise.all([a.context.close(), d.context.close()])
  })

  test(`BA-84, BA-85, DS-85: the pathway section sets a stage, proposes check-ups and the next step; the list shows them, ${view.name}`, async ({
    browser,
  }) => {
    const desk = await assistant()
    const p = await newPatient(desk)
    await desk.close()
    const at = `/en/staff/patients/${String(p.id)}/path/`
    const d = await signedIn(browser, SEEDED.doctor, SEED_PASSWORD, view.viewport)
    await d.page.goto(at)
    const main = d.page.getByRole('main')
    await expect(main).toContainText('Not on the surgical pathway')
    await main.getByLabel('Stage', { exact: true }).selectOption('surgery_booked')
    await main.getByRole('button', { name: 'Save stage' }).click()
    await expect(d.page.getByRole('alert')).toContainText('Choose the place.')
    await main.getByLabel('Stage', { exact: true }).selectOption('operated')
    const stage = main.getByRole('group', { name: 'Operation date' })
    await stage.getByLabel('Day').fill('12')
    await stage.getByLabel('Month').fill('12')
    await stage.getByLabel('Year').fill('2026')
    await main.getByRole('button', { name: 'Save stage' }).click()
    await expect(main.locator('[aria-current="step"]')).toContainText('current stage')
    const checkUps = main.getByRole('region', { name: 'Check-ups after the operation' })
    await expect(checkUps.getByRole('listitem')).toHaveCount(4)
    await expect(checkUps.getByText('No booking')).toHaveCount(4)
    await sound(d.page, 'pathway')

    const words = `Come back ${word()}`
    const next = main.getByRole('group', { name: 'Next check-up, around' })
    await next.getByLabel('Day').fill('20')
    await next.getByLabel('Month').fill('12')
    await next.getByLabel('Year').fill('2026')
    await main.getByLabel('The doctor’s words for the patient').fill(words)
    await main.getByRole('button', { name: 'Save next step' }).click()
    await expect(checkUps.getByRole('listitem').filter({ hasText: words })).toBeVisible()
    await main.getByRole('button', { name: 'Remove the next step' }).click()
    await expect(checkUps.getByRole('listitem')).toHaveCount(4)

    const a = await signedIn(browser, SEEDED.assistant, SEED_PASSWORD, view.viewport)
    await a.page.goto(at)
    await expect(a.page.getByRole('button', { name: 'Save stage' })).toHaveCount(0)
    await a.page.goto('/en/staff/follow-ups/')
    const due = a.page.getByRole('main').getByRole('listitem').filter({ hasText: p.last })
    await expect(due.first()).toContainText('No booking')
    await expect(due.first().locator('a[href^="tel:"]')).toBeVisible()
    await sound(a.page, 'check-ups due')
    await Promise.all([a.context.close(), d.context.close()])
  })
}

// ---------------------------------------------------------------- figures route (T39)

test('BA-77, BA-88, P8: the figures answer the admin only, refuse a wrong period with 422 and are GET and POST only', async () => {
  const path = '/en/staff/admin/figures/'
  const boss = await admin()
  expect((await boss.get(path)).status()).toBe(200)
  const day = (prefix: string, year: number, month = 12) => ({
    [`${prefix}_year`]: String(year),
    [`${prefix}_month`]: String(month),
    [`${prefix}_day`]: '1',
  })
  expect((await boss.post(path, { ...day('from', 2026), ...day('to', 2026) })).status()).toBe(200)
  for (const [why, sent] of [
    ['no dates', {}],
    ['to before from', { ...day('from', 2026), ...day('to', 2025) }],
    ['more than 366 days', { ...day('from', 2025), ...day('to', 2026, 12), from_month: '1' }],
  ] as const) {
    expect((await boss.post(path, sent)).status(), why).toBe(422)
  }
  const desk = await assistant()
  const doc = await doctor()
  const patient = await patientWithLogin(desk)
  for (const who of [desk, doc, patient.actor]) {
    const got = await who.get(path)
    expect([got.status(), got.headers().location]).toEqual([303, homeFor(who === patient.actor)])
    expect((await who.post(path, {})).status()).toBe(403)
  }
  const stranger = await Actor.make()
  expect([303, 403, 404]).toContain((await stranger.get(path)).status())
  await Promise.all([boss, desk, doc, patient.actor, stranger].map((x) => x.close()))
})

// ---------------------------------------------------------------- admin pages (T40 part 1)

for (const view of VIEWS) {
  test(`R56, R84, DS-80: from the admin home, a new staff account is made, found in the users table, closed and reopened, ${view.name}`, async ({
    browser,
  }) => {
    const { context, page } = await signedIn(browser, SEEDED.admin, SEED_PASSWORD, view.viewport)
    await page.goto('/en/staff/admin/')
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Admin')
    await sound(page, 'admin home')
    await page.getByRole('link', { name: 'New staff account' }).click()
    await page.getByRole('button', { name: /Create the account/ }).click()
    await expect(page.getByRole('alert')).toContainText('Write the email.')
    const name = `Sample ${word()}`
    const email = `${word()}@example.com`
    await page.getByLabel('Name in Persian').fill(name)
    await page.getByLabel('Name in English').fill(name)
    await page.getByRole('radio', { name: 'Assistant' }).check()
    await page.getByLabel('Email', { exact: true }).fill(email)
    await sound(page, 'new user')
    await page.getByRole('button', { name: /Create the account/ }).click()
    await expect(page.locator('[data-otp]')).toBeVisible()

    await page.goto('/en/staff/admin/users/')
    await page.getByLabel('Name, number or email').fill(email)
    await page.getByRole('button', { name: 'Show' }).click()
    const table = page.getByRole('region', { name: /users/ })
    const made = table.getByRole('row').filter({ hasText: email })
    await expect(made).toContainText('Must change password')
    await expect(table.getByRole('row')).toHaveCount(2)
    expect(page.url(), 'nothing typed in the address').not.toContain('@')
    await sound(page, 'users')
    const status = () => sql(`SELECT status FROM login WHERE sign_in = ${q(email)}`)[0]?.status
    await made.getByRole('button', { name: 'Close account' }).click()
    await expect.poll(status).toBe('disabled')
    // A new tab: where the button leaves the admin is bug cr-8-sit10-regression-1, tested below.
    const again = await context.newPage()
    await page.close()
    await again.goto('/en/staff/admin/users/')
    await again.getByLabel('Name, number or email').fill(email)
    await again.getByRole('button', { name: 'Show' }).click()
    const closed = again.getByRole('row').filter({ hasText: email })
    await expect(closed).toContainText('Closed')
    await closed.getByRole('button', { name: 'Reopen account' }).click()
    await expect.poll(status).toBe('active')
    await context.close()
  })
}

test('bug cr-8-sit10-regression-1, P12: "Close account" in the users table stays with the users and says it is done', async ({
  browser,
}) => {
  const made = await newStaffOtp('assistant')
  const { context, page } = await signedIn(browser, SEEDED.admin, SEED_PASSWORD)
  await page.goto('/en/staff/admin/users/')
  await page.getByLabel('Name, number or email').fill(made.email)
  await page.getByRole('button', { name: 'Show' }).click()
  await page
    .getByRole('row')
    .filter({ hasText: made.email })
    .getByRole('button', { name: 'Close account' })
    .click()
  await expect(page.getByRole('status').filter({ hasText: 'Saved' })).toBeVisible()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Users')
  await context.close()
})

test('P8: the admin home, users, new user and act pages are refused to every other role', async () => {
  const desk = await assistant()
  const doc = await doctor()
  const patient = await patientWithLogin(desk)
  for (const who of [desk, doc, patient.actor]) {
    for (const path of ['', 'users/', 'users/new/', 'act/']) {
      const got = await who.get(`/en/staff/admin/${path}`)
      expect([got.status(), got.headers().location], path).toEqual([
        303,
        homeFor(who === patient.actor),
      ])
    }
  }
  await Promise.all([desk, doc, patient.actor].map((x) => x.close()))
})

// ---------------------------------------------------------------- the doctor's wording

test('cr-9-5, cr-9-6: the Persian and English home pages and their share descriptions carry the doctor’s wording', async ({
  page,
}) => {
  for (const [path, words] of [
    ['/', 'فوق‌تخصص استرابیسم و جراح لیزیک و کاتاراکت'],
    ['/en/', 'LASIK and cataract surgeon'],
  ] as const) {
    await page.goto(path)
    await expect(page.getByRole('main')).toContainText(words)
    for (const meta of ['meta[name="description"]', 'meta[property="og:description"]']) {
      await expect(page.locator(meta)).toHaveAttribute('content', new RegExp(words))
    }
  }
})

// ---------------------------------------------------------------- retests

test('bugs cr-8-sit5-accessibility-3, -mobile-3: after a state button on today’s list "Saved." shows and the place is kept', async ({
  browser,
}) => {
  const desk = await assistant()
  const name = `Sample ${word()}`
  const b = await officeBooking(name)
  // Linked first: checking in an unlinked booking asks which record it is (R70).
  const p = await newPatient(desk)
  expect(
    (await desk.post(`/staff/bookings/${String(b.id)}/link/`, { patient: String(p.id) })).status(),
  ).toBe(303)
  // Today's list: the booking is moved to a minute of the server's today that nothing else uses.
  const minute = 60 * (1 + Math.floor(Math.random() * 300))
  const at = `unixepoch('${SERVER_TODAY}T00:00:00+03:30') + ${String(minute)}`
  // Both ends move: a booking left with its old end would cover every time up to that day.
  sql(`UPDATE booking SET starts_at = ${at}, ends_at = ${at} + 900 WHERE id = ${String(b.id)}`)
  await desk.close()
  for (const view of VIEWS) {
    sql(`UPDATE booking SET arrived_at = NULL, visit_state = NULL WHERE id = ${String(b.id)}`)
    const { context, page } = await signedIn(
      browser,
      SEEDED.assistant,
      SEED_PASSWORD,
      view.viewport,
    )
    await page.goto('/en/staff/day/')
    const mine = page.getByRole('listitem').filter({ hasText: p.last })
    for (const label of ['Check in', 'Gone in for examination', 'Seen']) {
      await mine.getByRole('button', { name: label, exact: true }).click()
      await expect(page.getByRole('status').filter({ hasText: 'Saved' }), label).toBeVisible()
      await expect(mine, label).toBeInViewport()
    }
    await context.close()
  }
})

test('bug cr-8-sit8-functional-2 (R60): a change request cannot empty both the mobile and the email of a record', async () => {
  const desk = await assistant()
  const p = await patientWithLogin(desk)
  const page = await (await p.actor.get('/en/portal/details/change/')).text()
  const values = Object.fromEntries(
    [...page.matchAll(/<input[^>]*>/g)]
      .map((m) => m[0])
      .filter((tag) => !/type="(radio|checkbox|submit)"/.test(tag))
      .map((tag) => [
        /name="([^"]*)"/.exec(tag)?.[1] ?? '',
        /value="([^"]*)"/.exec(tag)?.[1] ?? '',
      ]),
  )
  const sent = await p.actor.send('/en/portal/details/change/', {
    ...values,
    csrf: csrfIn(page),
    tel: '',
    email: '',
  })
  expect(sent.status()).toBe(422)
  expect(row(p.id).mobile).not.toBeNull()
  await Promise.all([desk.close(), p.actor.close()])
})

test('bug cr-8-sit8-functional-3: a new doctor’s "Requests" count holds nothing they cannot see', async () => {
  const fresh = await newStaff('doctor')
  const header = await (await fresh.actor.get('/en/staff/day/')).text()
  // The call requests are every staff role's; change and admin requests are not this doctor's.
  const calls = Number(
    sql(`SELECT count(*) AS n FROM request WHERE status = 'new'`)[0]?.n ?? Number.NaN,
  )
  const shown = /href="\/en\/staff\/requests\/"[^>]*>.*?<\/a>/s.exec(header)?.[0] ?? ''
  const count = Number(/\d+/.exec(shown.replace(/<[^>]+>/g, ' '))?.[0] ?? 0)
  expect(shown, 'the Requests link of the header').not.toBe('')
  expect(count).toBeLessThanOrEqual(calls)
  await fresh.actor.close()
})

test('bug cr-8-sit8-pen-01: approving a change request with nothing to apply is never a 500', async () => {
  const desk = await assistant()
  const p = await patientWithLogin(desk)
  const login = Number(sql(`SELECT id FROM login WHERE sign_in = ${q(p.number)}`)[0]?.id)
  sql(
    `INSERT INTO admin_request (kind, patient_id, raised_by, reason, proposed, status, created_at) VALUES ('detail_change', ${String(p.id)}, ${String(login)}, '', '[]', 'open', unixepoch('2026-12-12'))`,
  )
  const id = sql(`SELECT max(id) AS id FROM admin_request WHERE patient_id = ${String(p.id)}`)[0]
    ?.id
  const answer = await desk.post(`/en/staff/admin-requests/${String(id)}/decide/`, {
    decision: 'done',
  })
  expect([303, 409, 422]).toContain(answer.status())
  await Promise.all([desk.close(), p.actor.close()])
})

async function routineRefusal(browser: Browser, javaScriptEnabled: boolean) {
  const context = await browser.newContext({
    ...visitor(),
    extraHTTPHeaders: { 'X-Forwarded-For': clientAddress() },
    viewport: VIEWS[0]?.viewport ?? null,
    javaScriptEnabled,
  })
  const page = await context.newPage()
  await page.goto('/en/booking/')
  if (javaScriptEnabled) await page.locator('a[data-choose]').first().click()
  else await page.locator('input[name="slot"]').first().check({ force: true })
  const name = `Sample ${word()}`
  const tel = mobile()
  await page.locator('input[name="name"]').first().fill(name)
  await page.locator('input[name="tel"]').first().fill(tel)
  await page.locator('input[name="reason"][value="routine"]').first().check({ force: true })
  return { context, page, name, tel }
}

test('bug cr-8-sit8-accessibility-1: without script a refused routine booking says so at the top, with a link to the notice', async ({
  browser,
}) => {
  const { context, page, name } = await routineRefusal(browser, false)
  const form = page.locator('form[data-form-region="booking"]')
  await form.locator('input[name="child"][value="no"]').check({ force: true })
  await form.locator('input[name="consent"]').check()
  await form.locator('button[type="submit"]').click()
  const alert = page.getByRole('alert')
  await expect(alert).toBeVisible()
  await expect(alert.getByRole('link')).toHaveAttribute('href', /^#/)
  expect(patientByLast(name)).toEqual([])
  expect(sql(`SELECT id FROM booking WHERE name = ${q(name)}`)).toEqual([])
  await context.close()
})

test('bugs cr-8-sit8-mobile-1, -mobile-2, -mobile-3: what was typed goes to the optometrist’s times, step 2 has no sign-in box, and Back keeps the notice', async ({
  browser,
}) => {
  const { context, page, name, tel } = await routineRefusal(browser, true)
  await expect(page.locator('.known, .next-free').filter({ visible: true })).toHaveCount(0)
  const link = page.locator('a[data-carry]').filter({ visible: true })
  await expect(link).toBeVisible()
  await link.click()
  await expect(page).toHaveURL(/\/en\/booking\/routine\//)
  await page.locator('a[data-choose]').first().click()
  const booking = page.locator('form[data-form-region="booking"]')
  await expect(booking.locator('input[name="name"]')).toHaveValue(name)
  await expect(booking.locator('input[name="tel"]')).toHaveValue(tel)
  // Back to the booking page: the browser puts the routine answer back, and the notice with it.
  await expect(async () => {
    await page.goBack()
    expect(new URL(page.url()).pathname).toBe('/en/booking/')
  }).toPass()
  const choose = page.locator('a[data-choose]').filter({ visible: true })
  if ((await choose.count()) > 0) await choose.first().click()
  await expect(page.locator('input[name="reason"][value="routine"]').first()).toBeChecked()
  await expect(page.locator('.routine').filter({ visible: true })).toBeVisible()
  await expect(page.locator('form[data-form-region="booking"] button[type="submit"]')).toBeHidden()
  await context.close()
})
