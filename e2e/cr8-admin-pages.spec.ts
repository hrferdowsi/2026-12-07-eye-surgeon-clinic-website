// cr-8-T41 part 3: the admin's screens (cr-8-T40 part 1; R56, R58, R83, R84; BA-45, BA-48, BA-76;
// DS-51, DS-80): home, users, new staff account and "act as". The requests, merge, audit and figures
// pages are not built yet and are not read. Every test makes what it looks for. The users and act
// lists are shared with every other spec, so a test filters to its own logins or puts its login at
// the top of the list.
import { expect, test, type Locator, type Page } from '@playwright/test'
import {
  BASE,
  SEEDED,
  SEED_PASSWORD,
  VIEWS,
  Actor,
  admin,
  assistant,
  clientAddress,
  loginIdOf,
  newPatient,
  newStaff,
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

async function adminOnScreen(page: Page) {
  await uiSignIn(page, SEEDED.admin, SEED_PASSWORD, '/en')
  await expect(page).toHaveURL(/\/en\/staff\/admin\/$/)
}

/** The page's own heading, and no sideways scroll (DS-51). */
async function shown(page: Page, heading: string) {
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(heading)
  expect(await sideways(page), 'sideways scroll').toBe(0)
}

/** `count` closed assistant logins named after one word. Closed, so they are in no count of active
 *  accounts and no list of people to act as. */
function closedLogins(token: string, count: number) {
  const [seed = {}] = sql(`SELECT * FROM login WHERE sign_in = ${q(SEEDED.assistant)}`)
  const columns = Object.keys(seed).filter((c) => c !== 'id')
  const own: Record<string, string> = {
    sign_in: `'${token}' || n || '@example.com'`,
    email: `'${token}' || n || '@example.com'`,
    name_fa: `'${token} ' || n`,
    name_en: `'${token} ' || n`,
    status: `'disabled'`,
    last_sign_in_at: 'NULL',
  }
  sql(
    `WITH RECURSIVE k(n) AS (SELECT 1 UNION ALL SELECT n + 1 FROM k WHERE n < ${String(count)})
     INSERT INTO login (${columns.join(', ')})
     SELECT ${columns.map((c) => own[c] ?? `l.${c}`).join(', ')}
     FROM k, login l WHERE l.sign_in = ${q(SEEDED.assistant)}`,
  )
}

for (const view of VIEWS) {
  test(`R83, BA-74, BA-106: the admin's home leads to the requests, where an open one stands with its record and who raised it, and leaves once decided, ${view.name}`, async ({
    page,
  }) => {
    await page.setViewportSize(view.viewport)
    const desk = await assistant()
    const p = await newPatient(desk)
    const reason = `Sample home ${word()}`
    const raised = await desk.post('/en/staff/admin-requests/', {
      kind: 'archive',
      patient: String(p.id),
      reason,
    })
    expect(raised.status()).toBe(303)
    // The oldest is first; this one is made the oldest.
    sql(`UPDATE admin_request SET created_at = 1 WHERE reason = ${q(reason)}`)
    await adminOnScreen(page)
    await shown(page, 'Home')
    await expect(
      page
        .getByRole('main')
        .getByRole('link', { name: /^Requests/ })
        .first(),
    ).toBeVisible()
    await page.goto('/en/staff/admin-requests/')
    const row = page.getByRole('main').getByRole('listitem').filter({ hasText: reason })
    await expect(row).toContainText('Archive a record')
    await expect(row).toContainText('Open')
    await expect(row).toContainText('Assistant')
    await expect(row.getByRole('link', { name: p.last })).toHaveAttribute(
      'href',
      `/en/staff/patients/${String(p.id)}/details/`,
    )

    const boss = await admin()
    const id = sql(`SELECT id FROM admin_request WHERE reason = ${q(reason)}`)[0]?.id
    const done = await boss.post(`/en/staff/admin-requests/${String(id)}/decide/`, {
      decision: 'done',
      reply: '',
    })
    expect(done.status()).toBe(303)
    // The list keeps a decided request, with its answer; the ones that wait are asked for by status.
    await page.reload()
    await expect(row).toContainText('Done')
    await expect(row).not.toContainText('Open')
    await Promise.all([desk.close(), boss.close()])
  })
}

test('BA-106, DS-113: the admin home is cards that lead to the pages, and a new account is made from the users page', async ({
  page,
}) => {
  await adminOnScreen(page)
  const main = page.getByRole('main')
  for (const [name, path] of [
    [/^Users/, 'users/'],
    [/^Act as a user/, 'act/'],
  ] as const) {
    await expect(main.getByRole('link', { name })).toHaveAttribute(
      'href',
      `/en/staff/admin/${path}`,
    )
  }
  await main.getByRole('link', { name: /^Users/ }).click()
  await expect(main.getByRole('link', { name: 'New staff account' })).toHaveAttribute(
    'href',
    '/en/staff/admin/users/new/',
  )
})

const table = (page: Page): Locator => page.getByRole('region', { name: /of \d+ users/ })
const bodyRows = (page: Page) =>
  table(page)
    .getByRole('row')
    .filter({ has: page.getByRole('rowheader') })

for (const view of VIEWS) {
  test(`DS-80, BA-76: the users table has its caption, headers and filters, scrolls by keyboard in its own region and pages by POST, ${view.name}`, async ({
    page,
  }) => {
    await page.setViewportSize(view.viewport)
    const token = word()
    closedLogins(token, 55)
    await adminOnScreen(page)
    await page.goto('/en/staff/admin/users/')
    await shown(page, 'Users')
    await page.getByLabel('Name, number or email').fill(token)
    await page.getByLabel('Role').selectOption('assistant')
    await page.getByLabel('Status').selectOption('disabled')
    await page.getByRole('button', { name: 'Show', exact: true }).click()

    await expect(table(page).getByRole('table')).toBeVisible()
    await expect(table(page)).toContainText('50 of 55 users')
    await expect(table(page).getByRole('columnheader')).toHaveText([
      'Name',
      'Role',
      'Signs in with',
      'Status',
      'Linked records',
      'Created',
      'Last sign-in',
      'Actions',
    ])
    await expect(bodyRows(page)).toHaveCount(50)
    const pager = page.getByRole('navigation', { name: 'Pages of the list' })
    await expect(pager).toContainText('Page 1 of 2')
    expect(page.url(), 'nothing typed is in the address').not.toContain(token)
    expect(await sideways(page)).toBe(0)

    await table(page).focus()
    await expect(table(page)).toBeFocused()
    if (await table(page).evaluate((el) => el.scrollWidth > el.clientWidth)) {
      await page.keyboard.press('ArrowRight')
      await expect.poll(() => table(page).evaluate((el) => el.scrollLeft)).toBeGreaterThan(0)
    }

    await pager.getByRole('button', { name: 'Next page' }).click()
    await expect(pager).toContainText('Page 2 of 2')
    await expect(table(page)).toContainText('5 of 55 users')
    await expect(bodyRows(page)).toHaveCount(5)
    await expect(page.getByLabel('Name, number or email')).toHaveValue(token)
    await expect(page.getByLabel('Status')).toHaveValue('disabled')
    await pager.getByRole('button', { name: 'Previous page' }).click()
    await expect(pager).toContainText('Page 1 of 2')

    const downloading = page.waitForEvent('download')
    await page.getByRole('button', { name: 'Export for Excel' }).click()
    const download = await downloading
    expect(download.suggestedFilename()).toMatch(/^users-\d{4}-\d{2}-\d{2}\.csv$/)
    const chunks: Buffer[] = []
    for await (const chunk of await download.createReadStream()) chunks.push(chunk as Buffer)
    const lines = Buffer.concat(chunks)
      .toString('utf8')
      .split('\r\n')
      .filter((line) => line !== '')
    // Every filtered row, not the page on screen, under one line of headings.
    expect(lines).toHaveLength(56)
    expect(lines.slice(1).every((line) => line.includes(token))).toBe(true)
  })

  test(`R56, BA-45: the admin closes an account from the table, its sign-in is refused, and reopens it, ${view.name}`, async ({
    page,
  }) => {
    await page.setViewportSize(view.viewport)
    const staff = await newStaff('assistant')
    await adminOnScreen(page)
    // Closing and reopening come back to the unfiltered users page (contract 1.18.0), so the
    // table is filtered again each time.
    const find = async () => {
      await page.goto('/en/staff/admin/users/')
      await page.getByLabel('Name, number or email').fill(staff.email)
      await page.getByRole('button', { name: 'Show', exact: true }).click()
      await expect(bodyRows(page)).toHaveCount(1)
      return bodyRows(page)
    }
    const signInStatus = async () => {
      const someone = await Actor.make()
      const answer = await someone.signIn(staff.email, staff.password)
      await someone.close()
      return answer.status()
    }

    await (await find()).getByRole('button', { name: 'Close account' }).click()
    await expect(page).toHaveURL(/\/en\/staff\/admin\/users\/$/)
    await expect(await find()).toContainText('Closed')
    expect(await signInStatus()).not.toBe(303)
    expect((await staff.actor.get('/en/staff/day/')).headers().location).toContain('/sign-in/')

    await (await find()).getByRole('button', { name: 'Reopen account' }).click()
    await expect(page).toHaveURL(/\/en\/staff\/admin\/users\/$/)
    await expect(await find()).toContainText('Active')
    expect(await signInStatus()).toBe(303)
    await staff.actor.close()
  })

  test(`R56, BA-45: a new staff account refused for empty fields (422) or a used email (409) says why and keeps what was typed, ${view.name}`, async ({
    page,
  }) => {
    await page.setViewportSize(view.viewport)
    await adminOnScreen(page)
    await page.goto('/en/staff/admin/users/new/')
    await shown(page, 'New staff account')
    const create = page.getByRole('button', { name: /^Create the account/ })
    const answered = () =>
      page.waitForResponse(
        (r) => r.request().method() === 'POST' && r.url().endsWith('/users/new/'),
      )

    let answer = answered()
    await create.click()
    expect((await answer).status()).toBe(422)
    const summary = page.getByRole('alert')
    await expect(summary).toBeFocused()
    for (const line of [
      'Enter the first name in Persian.',
      'Enter the last name in Persian.',
      'Enter the first name in English.',
      'Enter the last name in English.',
      'Choose the role.',
      'Enter the email.',
    ]) {
      await expect(summary).toContainText(line)
    }
    expect(await sideways(page)).toBe(0)

    const last = word()
    await page.getByLabel('First name in Persian').fill('نمونه')
    await page.getByLabel('Last name in Persian').fill('آزمایشی')
    await page.getByLabel('First name in English').fill('Sample')
    await page.getByLabel('Last name in English').fill(last)
    await page.getByRole('radio', { name: 'Assistant' }).check()
    await page.getByLabel('Email').fill(SEEDED.assistant)
    answer = answered()
    await create.click()
    expect((await answer).status()).toBe(409)
    await expect(page.getByRole('alert')).toContainText('This email belongs to another account.')
    await expect(page.getByLabel('Last name in English')).toHaveValue(last)
    await expect(page.getByRole('radio', { name: 'Assistant' })).toBeChecked()
    expect(sql(`SELECT id FROM login WHERE name_en LIKE ${q(`%${last}`)}`)).toHaveLength(0)

    const email = `${word()}@example.com`
    await page.getByLabel('Email').fill(email)
    answer = answered()
    await create.click()
    expect((await answer).status()).toBe(200)
    await expect(page.getByRole('main')).toContainText(email)
    expect(sql(`SELECT role FROM login WHERE sign_in = ${q(email)}`)).toEqual([
      { role: 'assistant' },
    ])
  })

  test(`R58, BA-48, BA-111: an admin's and a closed account's profile have no form to act; a 4-character reason is refused and 5 start, ${view.name}`, async ({
    page,
  }) => {
    await page.setViewportSize(view.viewport)
    const [open, closed] = await Promise.all([newStaff('assistant'), newStaff('assistant')])
    const boss = await admin()
    expect(
      (await boss.post(`/staff/admin/users/${String(loginIdOf(closed.email))}/disable/`)).status(),
    ).toBe(303)
    await adminOnScreen(page)
    const start = page.getByRole('button', { name: 'Act as this user', exact: true })
    /** Finds a login on the page to act as a user, and opens its profile. */
    const profile = async (email: string, id: number) => {
      await page.goto('/en/staff/admin/act/')
      await shown(page, 'Act as a user')
      await page.getByLabel(/^The user’s name, email/).fill(email)
      await page.getByRole('main').getByRole('button', { name: 'Search', exact: true }).click()
      // One match only, by a whole email: its profile opens at once.
      await expect(page).toHaveURL(new RegExp(`/en/staff/admin/act/${String(id)}/$`))
      await expect(page.getByRole('main')).toContainText('Account created')
    }
    for (const email of [closed.email, SEEDED.admin]) {
      await profile(email, loginIdOf(email))
      await expect(start).toHaveCount(0)
      await expect(page.getByLabel('Reason (required)')).toHaveCount(0)
    }
    await profile(open.email, loginIdOf(open.email))
    await expect(page.getByRole('main')).toContainText(open.name)
    await page.getByLabel('Reason (required)').fill('abcd')
    await start.click()
    await expect(page.getByRole('alert')).toContainText(
      'Write a fuller reason (at least 5 characters).',
    )
    await expect(page.getByRole('alert')).toBeFocused()
    await expect(page.getByLabel('Reason (required)')).toHaveValue('abcd')
    expect(await sideways(page)).toBe(0)

    await page.getByLabel('Reason (required)').fill('abcde')
    await start.click()
    const banner = page.getByRole('region', { name: 'Acting as another user' })
    await expect(banner).toContainText(open.name)
    await banner.getByRole('button', { name: 'Stop acting' }).click()
    await expect(page).toHaveURL(/\/en\/staff\/admin\/#home-h$/)
    await Promise.all([boss.close(), open.actor.close(), closed.actor.close()])
  })
}

test('R58, BA-48: by direct request, acting as an admin or a closed account is 409, an unknown login 404 and a missing reason 422', async () => {
  const staff = await newStaff('assistant')
  const boss = await admin()
  const start = (login: number, reason: string) =>
    boss.post(`/en/staff/admin/act/${String(login)}/`, { reason })
  expect((await start(loginIdOf(SEEDED.admin), 'Sample reason')).status()).toBe(409)
  expect((await start(999_999_999, 'Sample reason')).status()).toBe(404)
  expect((await start(loginIdOf(staff.email), '     ')).status()).toBe(422)
  expect(
    (await boss.post(`/staff/admin/users/${String(loginIdOf(staff.email))}/disable/`)).status(),
  ).toBe(303)
  const refused = await start(loginIdOf(staff.email), 'Sample reason')
  expect(refused.status()).toBe(409)
  expect(await refused.text()).toContain('This account is closed.')
  // No act started: the admin's own pages still open.
  expect((await boss.get('/en/staff/admin/')).status()).toBe(200)
  await Promise.all([boss.close(), staff.actor.close()])
})
