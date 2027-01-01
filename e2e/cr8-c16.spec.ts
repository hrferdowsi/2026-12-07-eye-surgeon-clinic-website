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
  test(`R58, BA-48: a login is acted as from "Details" on its users row, ${view.name}`, async ({
    page,
  }) => {
    await page.setViewportSize(view.viewport)
    const desk = await assistant()
    const p = await newPatient(desk, { login: 'new' })
    await desk.close()
    const id = loginIdOf(p.number)
    await adminOnScreen(page)
    const row = await usersRow(page, p.number)
    await row.getByRole('link', { name: 'Details' }).click()
    await expect(page).toHaveURL(new RegExp(`/en/staff/admin/act/${String(id)}/$`))
    // The login's own profile, read before anything starts (BA-111).
    await expect(page.getByRole('heading', { level: 1 })).toContainText(p.last)
    expect(await sideways(page)).toBe(0)
    await page.getByLabel('Reason (required)').fill('Sample: helping at the desk')
    await page.getByRole('button', { name: 'Act as this user', exact: true }).click()
    const banner = page.getByRole('region', { name: 'Acting as another user' })
    await expect(banner).toContainText(p.last)
    await banner.getByRole('button', { name: 'Stop acting' }).click()
    await expect(page).toHaveURL(/\/en\/staff\/admin\/#home-h$/)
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

  test(`R58, BA-48, BA-111: a search with nothing typed and no role chosen is a 422 that says what to enter, ${view.name}`, async ({
    page,
  }) => {
    await page.setViewportSize(view.viewport)
    await adminOnScreen(page)
    await page.goto('/en/staff/admin/act/')
    const answered = page.waitForResponse(
      (r) => r.request().method() === 'POST' && r.url().endsWith('/admin/act/'),
    )
    await page.getByRole('main').getByRole('button', { name: 'Search', exact: true }).click()
    expect((await answered).status()).toBe(422)
    await expect(page.getByRole('alert')).toContainText(
      'Enter a name, email or number, or choose a role.',
    )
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
    await message.locator('summary').first().click()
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

test('R58, BA-48: by direct request a start for a non-numeric or unknown id is 404', async () => {
  const boss = await admin()
  // (cr-11-T34) The login is named in the address; `/admin/act/` itself is the look-up.
  for (const login of ['abc', '999999999']) {
    const answer = await boss.post(`/en/staff/admin/act/${login}/`, { reason: 'Sample reason' })
    expect(answer.status(), `login "${login}"`).toBe(404)
  }
  expect((await boss.get('/en/staff/admin/')).status(), 'no act started').toBe(200)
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

// (cr-11-T170, contract Q11 (g)) A pathway stage or a check-up is medical, so the office keeps it.
test('R64, BA-56: a record with a pathway stage alone, a check-up alone or both is not deleted (409), and nothing is removed', async () => {
  const [desk, doc, boss] = await Promise.all([assistant(), doctor(), admin()])
  const [staged, checked, kept] = [
    await newPatient(desk),
    await newPatient(desk),
    await patientWithLogin(desk),
  ]
  const rows = (table: 'pathway_event' | 'follow_up', id: number) =>
    sql(`SELECT * FROM ${table} WHERE patient_id = ${String(id)}`).length
  const counts = (id: number) => [rows('pathway_event', id), rows('follow_up', id)]

  // A stage alone, a check-up alone (BA-56), and both.
  for (const [p, stage, checkup] of [
    [staged, true, false],
    [checked, false, true],
    [kept, true, true],
  ] as const) {
    const path = `/en/staff/patients/${String(p.id)}/path/`
    if (stage) {
      const stages: Record<string, string>[] = [
        { stage: 'surgery_booked', year: '2027', month: '2', day: '9', place: 'other' },
        // The operation brings check-ups of its own, so the record with a stage alone has none.
        ...(checkup ? [{ stage: 'operated', year: '2026', month: '11', day: '22' }] : []),
      ]
      for (const s of stages) {
        expect((await doc.post(path, { procedure: 'Sample eyelid', ...s })).status()).toBe(303)
      }
    }
    if (checkup) {
      const next = await doc.post(`${path}next-step/`, {
        op: 'set',
        year: '2026',
        month: '12',
        day: '20',
        note: 'Sample next step',
      })
      expect(next.status()).toBe(303)
    }
    const [events, followUps] = counts(p.id)
    expect(events !== 0, 'has a stage').toBe(stage)
    expect(followUps !== 0, 'has a check-up').toBe(checkup)
  }
  expect(counts(checked.id)[0], 'a check-up and no stage').toBe(0)

  for (const p of [staged, checked]) {
    const before = counts(p.id)
    const deleted = await boss.post(`/en/staff/admin/patients/${String(p.id)}/delete/`, {
      sure: 'yes',
      reason: 'Sample: made by mistake',
    })
    expect(deleted.status()).toBe(409)
    expect(counts(p.id), 'nothing is removed').toEqual(before)
    expect(sql(`SELECT deleted_at FROM patient WHERE id = ${String(p.id)}`)[0]).toEqual({
      deleted_at: null,
    })
  }
  await Promise.all([desk.close(), doc.close(), boss.close(), kept.actor.close()])
})
