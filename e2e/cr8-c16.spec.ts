// cr-8-T41, cycle 16: the contract 1.18.0 flows (fix/cr-8-c16-backend and -web). Act as a login
// beyond the first 50 from its users row (R58, BA-48); a new password for a staff login from the
// users row (R54, BA-43); close and reopen with the answer on the users page (contract P12);
// starting to act with no user (422, not 404); an assistant's archive or delete request from a
// record (BA-74, cr-8-T43); delete removes the pathway and follow-ups (R64); a refused staff
// message edit (422). Every test makes what it changes; the seeded staff are only read.
import { expect, test, type Page } from '@playwright/test'
import {
  BASE,
  SEEDED,
  SEED_PASSWORD,
  VIEWS,
  Actor,
  admin,
  assistant,
  clientAddress,
  doctor,
  loginIdOf,
  newPatient,
  newStaff,
  otpIn,
  patientWithLogin,
  q,
  sideways,
  sql,
  uiSignIn,
  word,
} from './cr8-support.js'

test.use({ baseURL: BASE, locale: 'fa' })
test.beforeEach(async ({ page }) => {
  await page.setExtraHTTPHeaders({ 'X-Forwarded-For': clientAddress() })
})

async function signedIn(page: Page, user: string, password: string) {
  await uiSignIn(page, user, password, '/en')
  await expect(page).toHaveURL(/\/en\/staff\//)
}
const adminOnScreen = (page: Page) => signedIn(page, SEEDED.admin, SEED_PASSWORD)

/** The users table filtered to one login, and its row. */
async function usersRow(page: Page, signIn: string) {
  await page.goto('/en/staff/admin/users/')
  await page.getByLabel('Name, number or email').fill(signIn)
  await page.getByRole('button', { name: 'Show', exact: true }).click()
  const rows = page.getByRole('row').filter({ has: page.getByRole('rowheader') })
  await expect(rows).toHaveCount(1)
  return rows
}

/** `count` open patient logins that have signed in, long ago: they stand in the act list's 50
 *  before any login that never has. Staff come first in that list, so these push no staff login
 *  out of it. Gives the way to close them again. */
function fillActList(count: number, over: Record<string, string> = {}) {
  const token = word()
  const [seed = {}] = sql(`SELECT * FROM login WHERE sign_in = ${q(SEEDED.assistant)}`)
  const columns = Object.keys(seed).filter((c) => c !== 'id')
  const own: Record<string, string> = {
    sign_in: `'${token}' || n || '@example.com'`,
    email: `'${token}' || n || '@example.com'`,
    name_fa: `'${token} ' || n`,
    name_en: `'${token} ' || n`,
    role: `'patient'`,
    last_sign_in_at: '2',
    ...over,
  }
  sql(
    `WITH RECURSIVE k(n) AS (SELECT 1 UNION ALL SELECT n + 1 FROM k WHERE n < ${String(count)})
     INSERT INTO login (${columns.join(', ')})
     SELECT ${columns.map((c) => own[c] ?? `l.${c}`).join(', ')}
     FROM k, login l WHERE l.sign_in = ${q(SEEDED.assistant)}`,
  )
  return () => sql(`UPDATE login SET status = 'disabled' WHERE sign_in LIKE '${token}%'`)
}

for (const view of VIEWS) {
  test(`R58, BA-48: a login beyond the first 50 of the act list is chosen with "Work as them" on its users row, ${view.name}`, async ({
    page,
  }) => {
    await page.setViewportSize(view.viewport)
    const desk = await assistant()
    const p = await newPatient(desk, { login: 'new' })
    await desk.close()
    const id = loginIdOf(p.number)
    const emptyList = fillActList(50)
    try {
      await adminOnScreen(page)
      await page.goto('/en/staff/admin/act/')
      await expect(page.getByLabel('User').locator(`option[value="${String(id)}"]`)).toHaveCount(0)

      const row = await usersRow(page, p.number)
      await row.getByRole('link', { name: 'Act as this user' }).click()
      await expect(page).toHaveURL(new RegExp(`/en/staff/admin/act/${String(id)}/$`))
      await expect(page.getByLabel('User')).toHaveValue(String(id))
      expect(await sideways(page)).toBe(0)
      await page.getByLabel('Reason (required)').fill('Sample: helping at the desk')
      await page.getByRole('button', { name: 'Start', exact: true }).click()
      const banner = page.getByRole('region', { name: 'Acting as another user' })
      await expect(banner).toContainText(p.last)
      await banner.getByRole('button', { name: 'Stop acting' }).click()
      await expect(page).toHaveURL(/\/en\/staff\/admin\/$/)
    } finally {
      emptyList()
    }
  })

  test(`R54, BA-43: "New password" on a staff login's users row gives a one-time password; the old one stops working, ${view.name}`, async ({
    page,
  }) => {
    await page.setViewportSize(view.viewport)
    const staff = await newStaff('assistant')
    await adminOnScreen(page)
    const row = await usersRow(page, staff.email)
    await row.getByText('New password', { exact: true }).click()
    await row.getByRole('checkbox').check()
    await row.getByRole('button', { name: 'Make a one-time password' }).click()
    await expect(page.locator('dd[data-otp]')).toBeVisible()
    const otp = otpIn(await page.content())
    expect(otp.signIn).toBe(staff.email)
    expect(await sideways(page)).toBe(0)

    expect((await staff.actor.get('/en/staff/day/')).headers().location).toContain('/sign-in/')
    const someone = await Actor.make()
    expect((await someone.signIn(staff.email, staff.password)).status()).not.toBe(303)
    expect((await someone.signIn(staff.email, otp.password)).status()).toBe(303)
    await Promise.all([someone.close(), staff.actor.close()])
  })

  // The seeded assistant: its row is on the unfiltered first page, which is what a 422 answers
  // (contract 1.18.0), and a refused request changes nothing.
  test(`R54, BA-43: "New password" without the tick is a 422 on the users page, that row's form open with the reason, ${view.name}`, async ({
    page,
  }) => {
    await page.setViewportSize(view.viewport)
    const id = loginIdOf(SEEDED.assistant)
    const hash = () => sql(`SELECT * FROM login WHERE id = ${String(id)}`)[0]
    const before = hash()
    await adminOnScreen(page)
    const row = await usersRow(page, SEEDED.assistant)
    await row.getByText('New password', { exact: true }).click()
    const answered = page.waitForResponse(
      (r) => r.request().method() === 'POST' && r.url().endsWith(`/logins/${String(id)}/password/`),
    )
    await row.getByRole('button', { name: 'Make a one-time password' }).click()
    expect((await answered).status()).toBe(422)
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Users')
    await expect(page.getByRole('checkbox')).toBeVisible()
    await expect(page.getByRole('checkbox')).not.toBeChecked()
    await expect(page.getByRole('checkbox')).toHaveAttribute('aria-invalid', 'true')
    await expect(page.getByRole('main')).toContainText(
      'Before making a password, check who is asking and tick the box.',
    )
    expect(await sideways(page)).toBe(0)
    expect(hash()?.must_change).toBe(before?.must_change)
  })

  test(`P12, R56: closing and reopening an account answers the users page with a status notice, script on, ${view.name}`, async ({
    page,
  }) => {
    await page.setViewportSize(view.viewport)
    const staff = await newStaff('assistant')
    await adminOnScreen(page)
    for (const [press, status] of [
      ['Close account', 'Closed'],
      ['Reopen account', 'Active'],
    ] as const) {
      const row = await usersRow(page, staff.email)
      await row.getByRole('button', { name: press }).click()
      await expect(page.getByRole('status').filter({ hasText: 'Saved.' })).toBeVisible()
      await expect(page).toHaveURL(/\/en\/staff\/admin\/users\/$/)
      await expect(page.getByRole('heading', { level: 1 })).toHaveText('Users')
      await expect(await usersRow(page, staff.email)).toContainText(status)
    }
    await staff.actor.close()
  })

  test(`R58, BA-48: "Start" with no user chosen is a 422 beside the list with the reason kept, not 404, ${view.name}`, async ({
    page,
  }) => {
    await page.setViewportSize(view.viewport)
    await adminOnScreen(page)
    await page.goto('/en/staff/admin/act/')
    await page.getByLabel('Reason (required)').fill('Sample: no user chosen')
    const answered = page.waitForResponse(
      (r) => r.request().method() === 'POST' && r.url().endsWith('/admin/act/'),
    )
    await page.getByRole('button', { name: 'Start', exact: true }).click()
    expect((await answered).status()).toBe(422)
    await expect(page.getByRole('alert')).toContainText('Choose the user.')
    await expect(page.getByLabel('Reason (required)')).toHaveValue('Sample: no user chosen')
    expect(await sideways(page)).toBe(0)
  })

  test(`BA-74, R81: an assistant asks from a record to delete it; no reason is refused with the form open; the request is listed as open, ${view.name}`, async ({
    page,
  }) => {
    await page.setViewportSize(view.viewport)
    const desk = await assistant()
    const p = await newPatient(desk)
    await desk.close()
    const reason = `Sample duplicate ${word()}`
    await signedIn(page, SEEDED.assistant, SEED_PASSWORD)
    await page.goto(`/en/staff/patients/${String(p.id)}/details/`)
    await page.getByText('Ask the admin to delete', { exact: true }).click()
    await page.getByRole('radio', { name: 'Delete a record' }).check()
    await page.getByRole('button', { name: 'Send to the admin' }).click()
    await expect(page.getByRole('alert')).toContainText('Write the reason.')
    await expect(page.getByRole('radio', { name: 'Delete a record' })).toBeChecked()
    expect(await sideways(page)).toBe(0)

    await page.getByLabel('Reason (required)').fill(reason)
    await page.getByRole('button', { name: 'Send to the admin' }).click()
    await expect(page.getByRole('status').filter({ hasText: /sent/i })).toBeVisible()
    await page.goto('/en/staff/admin-requests/')
    const mine = page.getByRole('listitem').filter({ hasText: reason })
    await expect(mine).toContainText('Delete a record')
    await expect(mine).toContainText('Open')
    expect(await sideways(page)).toBe(0)
    expect(
      sql(`SELECT kind, patient_id, status FROM admin_request WHERE reason = ${q(reason)}`),
    ).toEqual([{ kind: 'delete', patient_id: p.id, status: 'open' }])
  })

  test(`R75, BA-69: a blank edit of a staff message is a 422 with the error beside the box; the message is unchanged, ${view.name}`, async ({
    page,
  }) => {
    await page.setViewportSize(view.viewport)
    const [sender, other] = await Promise.all([newStaff('doctor'), newStaff('doctor')])
    const text = `Sample message ${word()}`
    const sent = await sender.actor.post('/en/staff/messages/', {
      to: String(loginIdOf(other.email)),
      text,
    })
    expect(sent.status()).toBe(303)
    const [made = {}] = sql(`SELECT id FROM staff_message WHERE text = ${q(text)}`)
    const id = String(made.id)
    const state = () => sql(`SELECT text, edited_at FROM staff_message WHERE id = ${id}`)

    await signedIn(page, sender.email, sender.password)
    await page.goto(`/en/staff/messages/${id}/`)
    const message = page.getByRole('listitem').filter({ hasText: text })
    await message.getByText('Edit', { exact: true }).first().click()
    await message.getByRole('textbox', { name: 'Edit' }).fill('   ')
    const answered = page.waitForResponse(
      (r) => r.request().method() === 'POST' && r.url().endsWith(`/messages/${id}/edit/`),
    )
    await message.getByRole('button', { name: 'Save the change' }).click()
    expect((await answered).status()).toBe(422)
    const box = page.getByRole('textbox', { name: 'Edit' })
    await expect(box).toBeVisible()
    await expect(box).toHaveAttribute('aria-invalid', 'true')
    await expect(box).toHaveAccessibleDescription(/Write the text\./)
    expect(await sideways(page)).toBe(0)
    expect(state()).toEqual([{ text, edited_at: null }])

    const long = await sender.actor.post(`/en/staff/messages/${id}/edit/`, {
      text: 'x'.repeat(4001),
    })
    expect(long.status(), '4001 characters').toBe(422)
    expect(state()).toEqual([{ text, edited_at: null }])
    await Promise.all([sender.actor.close(), other.actor.close()])
  })
  // Staff come first in the users table, so closed assistant logins push a patient past page one.
  test(`bug cr-8-c16-regression-1, WCAG 3.3.1: "New password" without the tick on a row beyond the first 50 lists that row with the error, ${view.name}`, async ({
    page,
  }) => {
    await page.setViewportSize(view.viewport)
    const desk = await assistant()
    const p = await newPatient(desk, { login: 'new' })
    await desk.close()
    const id = loginIdOf(p.number)
    const emptyList = fillActList(50, { role: `'assistant'`, status: `'disabled'` })
    try {
      await adminOnScreen(page)
      await page.goto('/en/staff/admin/users/')
      const theirs = page.getByRole('row').filter({ hasText: p.last })
      await expect(theirs, 'not on the first page before').toHaveCount(0)

      const row = await usersRow(page, p.number)
      await row.getByText('New password', { exact: true }).click()
      const answered = page.waitForResponse(
        (r) =>
          r.request().method() === 'POST' && r.url().endsWith(`/logins/${String(id)}/password/`),
      )
      await row.getByRole('button', { name: 'Make a one-time password' }).click()
      expect((await answered).status()).toBe(422)
      await expect(theirs.getByRole('checkbox')).toBeVisible()
      await expect(theirs.getByRole('checkbox')).toHaveAttribute('aria-invalid', 'true')
      await expect(page.getByRole('main')).toContainText(
        'Before making a password, check who is asking and tick the box.',
      )
      expect(await sideways(page)).toBe(0)
    } finally {
      emptyList()
    }
  })
}

test('R58, BA-48: by direct request a start with an empty or non-numeric user is 422, and an unknown id 404', async () => {
  const boss = await admin()
  for (const login of ['', 'abc']) {
    const answer = await boss.post('/en/staff/admin/act/', { login, reason: 'Sample reason' })
    expect(answer.status(), `login "${login}"`).toBe(422)
    expect(await answer.text()).toContain('Sample reason')
  }
  const unknown = await boss.post('/en/staff/admin/act/', {
    login: '999999999',
    reason: 'Sample reason',
  })
  expect(unknown.status()).toBe(404)
  await boss.close()
})

test('R54, BA-43: by direct request an assistant cannot give a staff login a new password (403)', async () => {
  const [desk, staff] = await Promise.all([assistant(), newStaff('assistant')])
  const answer = await desk.post(`/staff/logins/${String(loginIdOf(staff.email))}/password/`, {
    checked: 'yes',
    from: 'users',
  })
  expect(answer.status()).toBe(403)
  expect((await staff.actor.get('/en/staff/day/')).status()).toBe(200)
  await Promise.all([desk.close(), staff.actor.close()])
})

test("R64, BA-56: deleting a record removes its pathway and follow-ups, and leaves another record's", async () => {
  const [desk, doc, boss] = await Promise.all([assistant(), doctor(), admin()])
  const [gone, kept] = [await newPatient(desk), await patientWithLogin(desk)]
  const rows = (table: 'pathway_event' | 'follow_up', id: number) =>
    sql(`SELECT * FROM ${table} WHERE patient_id = ${String(id)}`).length

  for (const p of [gone, kept]) {
    const path = `/en/staff/patients/${String(p.id)}/path/`
    const stages: Record<string, string>[] = [
      { stage: 'surgery_booked', year: '2027', month: '2', day: '9', place: 'other' },
      { stage: 'operated', year: '2026', month: '11', day: '22' },
    ]
    for (const stage of stages) {
      expect((await doc.post(path, { procedure: 'Sample eyelid', ...stage })).status()).toBe(303)
    }
    const next = await doc.post(`${path}next-step/`, {
      op: 'set',
      year: '2026',
      month: '12',
      day: '20',
      note: 'Sample next step',
    })
    expect(next.status()).toBe(303)
    expect(rows('pathway_event', p.id)).toBeGreaterThan(0)
    expect(rows('follow_up', p.id)).toBeGreaterThan(0)
  }
  const others = [rows('pathway_event', kept.id), rows('follow_up', kept.id)]

  const deleted = await boss.post(`/en/staff/admin/patients/${String(gone.id)}/delete/`, {
    sure: 'yes',
    reason: 'Sample: made by mistake',
  })
  expect(deleted.status()).toBe(303)
  expect([rows('pathway_event', gone.id), rows('follow_up', gone.id)]).toEqual([0, 0])
  expect([rows('pathway_event', kept.id), rows('follow_up', kept.id)]).toEqual(others)
  await Promise.all([desk.close(), doc.close(), boss.close(), kept.actor.close()])
})
