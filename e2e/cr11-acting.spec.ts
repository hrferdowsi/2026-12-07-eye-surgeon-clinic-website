// cr-11-T61, acting: BA-111 from a user's profile (R58, BA-48, DS-121). The profile's items,
// starting with a reason, what is refused while acting, stopping, and the history. The look-up on
// the same page is cr-11-T96's, and the act's 30 minutes are cr8-acting.spec.ts's.
// Every test reads or changes only logins it made itself; the seeded admin is only signed in to.
import { expect, test, type Page } from '@playwright/test'
import {
  BASE,
  SEEDED,
  SEED_PASSWORD,
  admin,
  assistant,
  clientAddress,
  firstSignIn,
  loginIdOf,
  newPatient,
  newStaff,
  newStaffOtp,
  q,
  sql,
  uiSignIn,
  word,
} from './cr8-support.js'
import { must } from './cr2-support.js'
import { openMenu } from './portal-page.js'

test.use({ baseURL: BASE, locale: 'en' })
test.beforeEach(async ({ page }) => {
  await page.setExtraHTTPHeaders({ 'X-Forwarded-For': clientAddress() })
})

const ACT = '/en/staff/admin/act/'
const profilePath = (login: number) => `${ACT}${String(login)}/`
const HOME = '/en/staff/admin/'

async function asAdmin(page: Page) {
  await uiSignIn(page, SEEDED.admin, SEED_PASSWORD, '/en')
  await expect(page).toHaveURL(`${BASE}${HOME}`)
}

const tag = (page: Page) => page.getByRole('region', { name: 'Acting as another user' })
const main = (page: Page) => page.getByRole('main')
const reasonBox = (page: Page) => page.getByRole('textbox', { name: 'Reason (required)' })
const startButton = (page: Page) => page.getByRole('button', { name: 'Act as this user' })

/** The value beside a name in the profile's list of facts. */
const fact = (page: Page, name: string) =>
  main(page)
    .getByRole('term')
    .filter({ hasText: new RegExp(`^${name}$`) })
    .locator('xpath=following-sibling::dd[1]')

const startLines = (login: number) =>
  sql(`SELECT id FROM audit WHERE action = 'act_start' AND target_login = ${String(login)}`).length
const endLines = (login: number) =>
  sql(`SELECT id FROM audit WHERE action = 'act_end' AND target_login = ${String(login)}`).length

async function start(page: Page, login: number, reason: string) {
  await page.goto(profilePath(login))
  await reasonBox(page).fill(reason)
  await startButton(page).click()
  await expect(tag(page)).toBeVisible()
}

/** A patient with a record, an email and a login that has its own password. */
async function patientUser() {
  const desk = await assistant()
  const email = `${word()}@example.com`
  const p = await newPatient(desk, { login: 'new', email })
  await desk.close()
  const own = await firstSignIn(p.number, must(p.otp, 'a one-time password').password)
  return { ...p, email, name: `${p.first} ${p.last}`, password: own.password, actor: own.actor }
}

const csrfOn = (page: Page) => page.locator('input[name="csrf"]').first().inputValue()

/** A form sent from the browser's own session, with its csrf value. */
async function send(page: Page, path: string, form: Record<string, string>) {
  const answer = await page.request.post(path, {
    headers: { Origin: BASE, 'X-Forwarded-For': clientAddress() },
    form: { csrf: await csrfOn(page), ...form },
    maxRedirects: 0,
  })
  return answer.status()
}

const account = (signIn: string) =>
  sql(`SELECT email, password_hash FROM login WHERE sign_in = ${q(signIn)}`)[0]

// ---------- The profile ----------

test('BA-111: a patient`s profile shows name, role, patient number, email, mobile, status, both dates and the linked record; opening it starts nothing', async ({
  page,
}) => {
  const p = await patientUser()
  const id = loginIdOf(p.number)
  await asAdmin(page)
  await page.goto(profilePath(id))
  await expect(main(page).getByRole('heading', { level: 1 })).toContainText(p.name)
  await expect(main(page).getByRole('heading', { level: 1 })).toContainText('Patient')
  await expect(fact(page, 'Name')).toContainText(p.name)
  await expect(fact(page, 'Role')).toHaveText('Patient')
  await expect(fact(page, 'Sign-in number')).toHaveText(p.number)
  await expect(fact(page, 'Email')).toHaveText(p.email)
  await expect(fact(page, 'Mobile number')).toContainText(p.tel.slice(-4))
  await expect(fact(page, 'Status')).toHaveText('Active')
  // The server's fixed day.
  await expect(fact(page, 'Account created')).toHaveText(/12 December 2026/)
  await expect(fact(page, 'Last sign-in')).toHaveText(/12 December 2026/)
  await expect(fact(page, 'Linked records').getByRole('link', { name: p.name })).toHaveAttribute(
    'href',
    `/en/staff/patients/${String(p.id)}/details/`,
  )
  await expect(main(page).getByText('New one-time password', { exact: true })).toBeVisible()
  await expect(reasonBox(page)).toBeVisible()
  await expect(startButton(page)).toBeVisible()

  await expect(tag(page)).toHaveCount(0)
  expect(startLines(id)).toBe(0)
  await page.getByRole('link', { name: 'Cancel', exact: true }).click()
  await expect(page).toHaveURL(`${BASE}${ACT}`)
  expect(startLines(id)).toBe(0)
  await p.actor.close()
})

test('BA-111: a staff profile shows both names, the role and title, and says what is not recorded or has not happened', async ({
  page,
}) => {
  const suffix = word()
  const optometrist = await newStaffOtp('doctor', {
    name_fa: `نمونه ${suffix}`,
    name_en: `Sample ${suffix}`,
    title: 'optometrist',
  })
  const id = loginIdOf(optometrist.email)
  await asAdmin(page)
  await page.goto(profilePath(id))
  await expect(main(page).getByRole('heading', { level: 1 })).toContainText(`Sample ${suffix}`)
  await expect(fact(page, 'Name')).toContainText(`Sample ${suffix}`)
  await expect(fact(page, 'Name')).toContainText(`نمونه ${suffix}`)
  await expect(fact(page, 'Role')).toHaveText('Doctor · Optometrist')
  await expect(fact(page, 'Sign-in number')).toHaveText(optometrist.email)
  await expect(fact(page, 'Email')).toHaveText(optometrist.email)
  await expect(fact(page, 'Mobile number')).toHaveText('Not recorded')
  // The users page says "Must change password" for this login; the profile may say either.
  await expect(fact(page, 'Status')).toHaveText(/^(Active|Must change password)$/)
  await expect(fact(page, 'Account created')).toHaveText(/12 December 2026/)
  await expect(fact(page, 'Last sign-in')).toHaveText('Not signed in yet')
  await expect(fact(page, 'Linked records')).toHaveText('None')
})

test('BA-111, BA-48: an admin`s profile, one`s own included, has no start button and a request sent all the same is refused; so is a closed account', async ({
  page,
}) => {
  const other = await newStaffOtp('admin')
  const closed = await newStaff('assistant')
  await closed.actor.close()
  const boss = await admin()
  expect(
    (await boss.post(`/staff/admin/users/${String(loginIdOf(closed.email))}/disable/`)).status(),
  ).toBe(303)
  await boss.close()
  await asAdmin(page)
  // A page with a csrf value for the direct requests.
  await page.goto(ACT)
  for (const [signIn, why] of [
    [other.email, 'You cannot act as another admin.'],
    [SEEDED.admin, 'You cannot act as another admin.'],
    [closed.email, 'This account is closed.'],
  ] as const) {
    const id = loginIdOf(signIn)
    await page.goto(profilePath(id))
    await expect(main(page).getByText(why), signIn).toBeVisible()
    await expect(startButton(page), signIn).toHaveCount(0)
    await expect(reasonBox(page), signIn).toHaveCount(0)
    await page.goto(ACT)
    expect(await send(page, profilePath(id), { reason: 'Sample reason' }), signIn).toBe(409)
    await page.goto(HOME)
    await expect(tag(page), signIn).toHaveCount(0)
    expect(startLines(id), signIn).toBe(0)
  }
})

// ---------- Starting ----------

test('BA-111: starting with no reason or one too short is refused on the profile, the words kept, and nothing starts; with a reason it does', async ({
  page,
}) => {
  const staff = await newStaff('assistant')
  await staff.actor.close()
  const id = loginIdOf(staff.email)
  await asAdmin(page)
  await page.goto(profilePath(id))

  for (const [typed, message] of [
    ['', 'Write the reason.'],
    ['   ', 'Write the reason.'],
    ['abcd', 'Write a fuller reason (at least 5 characters).'],
  ] as const) {
    await reasonBox(page).fill(typed)
    const answer = page.waitForResponse((r) => r.request().method() === 'POST')
    await startButton(page).click()
    expect((await answer).status(), `"${typed}"`).toBe(422)
    await expect(main(page).getByText(message).first(), `"${typed}"`).toBeVisible()
    await expect(reasonBox(page)).toHaveAttribute('aria-invalid', 'true')
    await expect(reasonBox(page)).toHaveValue(typed.trim())
    await expect(tag(page)).toHaveCount(0)
    expect(startLines(id)).toBe(0)
  }

  await reasonBox(page).fill('Sample reason: the desk asked for help')
  await startButton(page).click()
  await expect(tag(page)).toContainText(`Acting as ${staff.name} (Assistant)`)
  await expect(page).toHaveURL(`${BASE}/en/staff/#home-h`)
  expect(startLines(id)).toBe(1)
})

// ---------- While acting, and stopping ----------

interface Acted {
  signIn: string
  name: string
  role: 'Assistant' | 'Doctor' | 'Patient'
}

/** Every page the acted-as user's home leads to, and their profile. */
async function pagesOf(page: Page, patient: boolean) {
  const hrefs = await main(page)
    .getByRole('link')
    .evaluateAll((links) => links.map((a) => a.getAttribute('href') ?? ''))
  const profile = patient ? '/en/portal/profile/' : '/en/staff/profile/'
  return [...new Set([...hrefs.filter((h) => h.startsWith('/en/')), profile])]
}

async function actedOf(role: Acted['role']): Promise<Acted> {
  if (role === 'Patient') {
    const p = await patientUser()
    await p.actor.close()
    return { signIn: p.number, name: p.name, role }
  }
  const staff = await newStaff(role === 'Doctor' ? 'doctor' : 'assistant')
  await staff.actor.close()
  return { signIn: staff.email, name: staff.name, role }
}

for (const role of ['Assistant', 'Doctor', 'Patient'] as const) {
  test(`BA-111, DS-121 (${role}): the tag with name and role is on every page of the user and after a reload, and "stop acting" in the profile menu leads back to the admin's own home`, async ({
    page,
  }) => {
    const user = await actedOf(role)
    const id = loginIdOf(user.signIn)
    await asAdmin(page)
    await start(page, id, 'Sample reason')
    const text = `Acting as ${user.name} (${role})`
    await expect(tag(page)).toContainText(text)
    await page.reload()
    await expect(tag(page)).toContainText(text)
    const paths = await pagesOf(page, role === 'Patient')
    expect(paths.length, 'the home leads to pages').toBeGreaterThan(2)
    for (const path of paths) {
      const answer = await page.goto(path)
      expect(answer?.status(), path).toBe(200)
      await expect(tag(page), path).toContainText(text)
      await expect(tag(page).getByRole('button', { name: 'Stop acting' }), path).toBeVisible()
      // It cannot be closed: its one button ends the act.
      await expect(tag(page).getByRole('button'), path).toHaveCount(1)
    }

    await openMenu(page)
    await page
      .getByRole('banner')
      .getByRole('button', { name: `Stop acting as ${user.name}` })
      .click()
    await expect(page).toHaveURL(`${BASE}${HOME}#home-h`)
    await expect(tag(page)).toHaveCount(0)
    await openMenu(page)
    await expect(page.getByRole('banner').getByRole('button', { name: /Stop acting/ })).toHaveCount(
      0,
    )
    await expect(
      page.getByRole('banner').getByRole('link', { name: 'Act as a user' }),
    ).toBeVisible()
    expect([startLines(id), endLines(id)]).toEqual([1, 1])
  })

  test(`BA-48, BA-111 (${role}): acting, the password page, the admin's pages and a second act are refused, and the user's password and email stay as they were`, async ({
    page,
  }) => {
    const user = await actedOf(role)
    const id = loginIdOf(user.signIn)
    const second = await actedOf('Assistant')
    const other = loginIdOf(second.signIn)
    const before = account(user.signIn)
    await asAdmin(page)
    await start(page, id, 'Sample reason')

    await openMenu(page)
    const banner = page.getByRole('banner')
    await expect(banner.getByRole('link', { name: 'My profile' })).toBeVisible()
    await expect(banner.getByRole('link', { name: 'Change password' })).toHaveCount(0)
    await expect(banner.getByRole('link', { name: 'Act as a user' })).toHaveCount(0)

    for (const path of [
      '/en/password/',
      '/password/',
      HOME,
      ACT,
      profilePath(id),
      profilePath(other),
      '/en/staff/admin/users/',
      '/en/staff/admin/audit/',
    ]) {
      const answer = await page.goto(path)
      expect(answer?.status(), path).toBe(403)
    }
    // The refused page keeps the tag, so that the act can still be ended from it.
    await expect(tag(page)).toBeVisible()

    const change = { new: 'a-new-password-1', again: 'a-new-password-1' }
    expect(await send(page, '/en/password/', change)).toBe(403)
    expect(await send(page, profilePath(other), { reason: 'A second act' })).toBe(403)
    expect(await send(page, `/en/staff/logins/${String(id)}/password/`, { checked: 'yes' })).toBe(
      403,
    )
    expect(account(user.signIn)).toEqual(before)
    expect(startLines(other)).toBe(0)

    await tag(page).getByRole('button', { name: 'Stop acting' }).click()
    await expect(page).toHaveURL(`${BASE}${HOME}#home-h`)
    expect((await page.goto(ACT))?.status()).toBe(200)
    expect(endLines(id)).toBe(1)
  })
}

test('BA-111: by keyboard alone the menu`s "stop acting" ends the act', async ({ page }) => {
  const user = await actedOf('Assistant')
  await asAdmin(page)
  await start(page, loginIdOf(user.signIn), 'Sample reason')
  const menu = page.getByRole('banner').locator('summary')
  await menu.focus()
  await page.keyboard.press('Enter')
  const stop = page.getByRole('banner').getByRole('button', { name: `Stop acting as ${user.name}` })
  await expect(stop).toBeVisible()
  await page.keyboard.press('Tab')
  await expect(stop).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(page).toHaveURL(`${BASE}${HOME}#home-h`)
  await expect(tag(page)).toHaveCount(0)
})

test('BA-48, BA-111: signing out while acting ends the act: the next sign-in is the admin`s own, and the end is recorded', async ({
  page,
}) => {
  const user = await actedOf('Assistant')
  const id = loginIdOf(user.signIn)
  await asAdmin(page)
  await start(page, id, 'Sample reason')
  await openMenu(page)
  await page.getByRole('banner').getByRole('button', { name: 'Sign out', exact: true }).click()
  await page.waitForURL((url) => url.pathname.endsWith('/sign-in/'))
  expect(endLines(id)).toBe(1)
  await asAdmin(page)
  await expect(tag(page)).toHaveCount(0)
})

// ---------- The history ----------

test('BA-111, R88: the history holds the start with its reason, what was done as "admin for user", and the end', async ({
  page,
}) => {
  const user = await actedOf('Assistant')
  const patient = await patientUser()
  await patient.actor.close()
  const id = loginIdOf(user.signIn)
  const reason = `Sample reason ${word()}`
  const adminName = String(
    must(sql(`SELECT name_en FROM login WHERE sign_in = ${q(SEEDED.admin)}`)[0], 'the admin')
      .name_en,
  )
  await asAdmin(page)
  await start(page, id, reason)
  // Something done while acting: a record opened.
  await page.goto(`/en/staff/patients/${String(patient.id)}/details/`)
  await expect(main(page).getByRole('heading', { level: 1 })).toContainText(patient.name)
  await tag(page).getByRole('button', { name: 'Stop acting' }).click()
  await expect(page).toHaveURL(`${BASE}${HOME}#home-h`)

  await main(page)
    .getByRole('link', { name: /Access and change history/ })
    .first()
    .click()
  await expect(
    main(page).getByRole('heading', { level: 1, name: 'Access and change history' }),
  ).toBeVisible()
  const rows = main(page).getByRole('table').getByRole('row')
  const filter = async (action: string, login: string) => {
    await page.getByRole('combobox', { name: 'Action' }).selectOption({ label: action })
    await page.locator('#hf-login').fill(login)
    await page.getByRole('button', { name: 'Show' }).click()
  }

  await filter('Started acting for a user', '')
  const started = rows.filter({ hasText: reason })
  await expect(started).toHaveCount(1)
  await expect(started).toContainText('Started acting for a user')
  await expect(started).toContainText(user.signIn)
  await expect(started).toContainText(adminName)
  await expect(started).toContainText(`Reason: ${reason}`)
  await expect(started).toContainText(/12 December, 08:00/)

  await filter('Stopped acting for a user', '')
  const ended = rows.filter({ hasText: user.signIn })
  await expect(ended).toHaveCount(1)
  await expect(ended).toContainText('Stopped acting for a user')
  await expect(ended).toContainText(adminName)

  // The user's own lines name both.
  await filter('Opened the record', user.signIn)
  const opened = rows.filter({ hasText: patient.number })
  await expect(opened.first()).toContainText(`${adminName} (admin) for ${user.name}`)
})
