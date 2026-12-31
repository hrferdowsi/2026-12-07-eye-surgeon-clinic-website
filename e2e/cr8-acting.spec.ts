// cr-8, design flow F11, the admin acting as another user (cr-8-T16): BA-48, BA-49 (R58), DS-59,
// DS-52. The page that lists whom to act as is a placeholder in this build, so these tests start the
// act by sending its form from the admin's own browser; the banner and every page are read on
// screen. Each test acts only as a login it made itself.
import { expect, test, type Page } from '@playwright/test'
import { must } from './cr2-support.js'
import {
  BASE,
  SEEDED,
  SEED_PASSWORD,
  VIEWS,
  assistant,
  clientAddress,
  officeBooking,
  newPatient,
  newStaff,
  patientWithLogin,
  q,
  sideways,
  sql,
  uiSignIn,
} from './cr8-support.js'
import { openMenu, openVisit, visitRow } from './portal-page.js'
import { gotoInSiteFont } from './site-font.js'

test.use({ baseURL: BASE, locale: 'fa' })
test.beforeEach(async ({ page }) => {
  await page.setExtraHTTPHeaders({ 'X-Forwarded-For': clientAddress() })
})

const loginId = (signIn: string) =>
  Number(must(sql(`SELECT id FROM login WHERE sign_in = ${q(signIn)}`)[0], 'the login').id)

async function csrfOf(page: Page) {
  return page.locator('input[name="csrf"]').first().inputValue()
}

/** The admin, signed in on screen, starts an act (cr-11-T34, BA-111: the reason goes to the
 *  login's own address; `/admin/act/` is now the look-up). Gives the answer's status. */
async function act(page: Page, login: number, reason: string, prefix = '/en') {
  const answer = await page.request.post(`${prefix}/staff/admin/act/${String(login)}/`, {
    headers: { Origin: BASE, 'X-Forwarded-For': clientAddress() },
    form: { csrf: await csrfOf(page), reason },
    maxRedirects: 0,
  })
  return answer.status()
}

async function adminOnScreen(page: Page, prefix = '/en') {
  await uiSignIn(page, SEEDED.admin, SEED_PASSWORD, prefix)
  await expect(page).toHaveURL(new RegExp(`${prefix}/staff/admin/$`))
}

const banner = (page: Page) => page.getByRole('region', { name: 'Acting as another user' })

test('BA-48: no act without a reason, and no act as an admin', async ({ page }) => {
  const staff = await newStaff('assistant')
  await adminOnScreen(page)
  expect(await act(page, loginId(staff.email), '')).toBe(422)
  expect(await act(page, loginId(SEEDED.admin), 'Checking the day list')).toBe(409)
  await page.goto('/en/staff/day/')
  await expect(banner(page)).toHaveCount(0)
  await staff.actor.close()
})

for (const view of VIEWS) {
  test(`BA-48, DS-59: acting as an assistant, the banner is on every page and after a reload, first after the skip link, and "Stop" returns the admin, ${view.name}`, async ({
    page,
  }) => {
    await page.setViewportSize(view.viewport)
    const staff = await newStaff('assistant')
    await adminOnScreen(page)
    const nav = page.getByRole('navigation').getByRole('link', { name: 'Admin', exact: true })
    expect(await act(page, loginId(staff.email), 'Fixing a booking')).toBe(303)

    for (const path of [
      '/en/staff/day/',
      '/en/staff/week/',
      '/en/staff/requests/',
      '/en/staff/closures/',
      '/en/staff/find/',
      '/en/staff/patients/new/',
    ]) {
      await page.goto(path)
      await expect(banner(page), path).toContainText(`Acting as ${staff.name} (Assistant)`)
      await expect(banner(page).getByRole('button'), path).toHaveText('Stop acting')
      await expect(nav, path).toHaveCount(0)
      expect(await sideways(page), path).toBe(0)
    }
    await page.reload()
    await expect(banner(page)).toBeVisible()

    // DS-114, DS-121: the skip link, the bar (the office link and the profile pill), then the tag.
    await page.goto('/en/staff/week/')
    await page.keyboard.press('Tab')
    await expect(page.locator('a.skip')).toBeFocused()
    await page.keyboard.press('Tab')
    // Its words are the doctor's name; "Office of" is left out under 480 px (DS-114).
    const home = page.getByRole('banner').getByRole('link').first()
    await expect(home).toContainText('Dr Ahmadali Ferdousi')
    await expect(home).toBeFocused()
    await page.keyboard.press('Tab')
    await expect(page.getByRole('banner').locator('summary')).toBeFocused()
    await page.keyboard.press('Tab')
    await expect(banner(page).getByRole('button', { name: 'Stop acting' })).toBeFocused()

    await banner(page).getByRole('button', { name: 'Stop acting' }).click()
    await expect(page).toHaveURL(/\/en\/staff\/admin\/#home-h$/)
    // (bug cr-11-sit3-accessibility-3-1) A change of identity lands on the heading.
    await expect(page.getByRole('heading', { level: 1 })).toBeFocused()
    await page.goto('/en/staff/day/')
    await expect(banner(page)).toHaveCount(0)
    await expect(nav).toBeVisible()
    await staff.actor.close()
  })
}

test('DS-59, DS-121: the acting tag never covers a focused control at 1280 by 800, and at 360 it scrolls with the page', async ({
  page,
}) => {
  const staff = await newStaff('assistant')
  await page.setViewportSize({ width: 1280, height: 800 })
  await adminOnScreen(page)
  expect(await act(page, loginId(staff.email), 'Looking at the form')).toBe(303)
  await page.goto('/en/staff/patients/new/')
  // (cr-11) DS-121's tag replaces DS-59's banner and, as drawn, is not held at the top of the
  // window. A field reached with Shift+Tab from the one after it must still be on screen and clear
  // of the tag. The window is placed so that the field starts 10 px from its top.
  const field = page.locator('[name="supp_no"]')
  await field.evaluate((el) => {
    window.scrollBy(0, el.getBoundingClientRect().top - 10)
    document.querySelector<HTMLElement>('[name="source"]')?.focus({ preventScroll: true })
  })
  await page.keyboard.press('Shift+Tab')
  await expect(field).toBeFocused()
  await expect(field).toBeInViewport()
  await expect
    .poll(
      () =>
        field.evaluate((el) => {
          const bar = document.querySelector('[data-acting]')
          return Math.round(
            el.getBoundingClientRect().top - (bar?.getBoundingClientRect().bottom ?? 0),
          )
        }),
      { message: 'px between the banner and the focused field (negative: hidden under it)' },
    )
    .toBeGreaterThanOrEqual(-1)

  await page.setViewportSize({ width: 360, height: 640 })
  await page.goto('/en/staff/patients/new/')
  await page.evaluate(() => {
    window.scrollTo(0, document.documentElement.scrollHeight)
  })
  await expect(banner(page)).not.toBeInViewport()
  await staff.actor.close()
})

for (const prefix of ['', '/en']) {
  test(`DS-52, DS-59: the staff day list with the banner does not scroll sideways at 320 px and 200% text (${prefix === '' ? 'fa' : 'en'})`, async ({
    page,
  }) => {
    const staff = await newStaff('assistant')
    await page.setViewportSize({ width: 320, height: 800 })
    await adminOnScreen(page, prefix)
    expect(await act(page, loginId(staff.email), 'Checking zoom', prefix)).toBe(303)
    await gotoInSiteFont(page, `${prefix}/staff/day/`)
    await expect(page.locator('[data-acting]')).toBeVisible()
    await page.evaluate(() => {
      document.documentElement.style.fontSize = '200%'
      return document.fonts.ready
    })
    expect(await sideways(page)).toBe(0)
    await staff.actor.close()
  })
}

test('BA-48: acting, a check-in is recorded as admin and assistant; the admin pages, a password change and a second act are refused', async ({
  page,
}) => {
  const staff = await newStaff('assistant')
  const other = await newStaff('assistant')
  const desk = await assistant()
  const b = await officeBooking()
  const p = await newPatient(desk, { tel: b.tel })
  await desk.close()
  await adminOnScreen(page)
  const id = loginId(staff.email)
  const admin = loginId(SEEDED.admin)
  expect(await act(page, id, 'Helping at the desk')).toBe(303)
  await page.goto('/en/staff/day/')
  const csrf = await csrfOf(page)
  const headers = { Origin: BASE, 'X-Forwarded-For': clientAddress() }
  const linked = await page.request.post(`/en/staff/bookings/${String(b.id)}/link/`, {
    headers,
    form: { csrf, patient: String(p.id) },
    maxRedirects: 0,
  })
  expect(linked.status()).toBe(303)
  const lines = sql(
    `SELECT action FROM audit WHERE actor = ${String(id)} AND acting_admin = ${String(admin)} AND patient_id = ${String(p.id)}`,
  )
  expect(lines.length).toBeGreaterThan(0)
  expect(
    sql(`SELECT fields FROM audit WHERE action = 'act_start' AND target_login = ${String(id)}`)[0],
  ).toMatchObject({ fields: 'reason' })

  for (const path of ['/en/staff/admin/', '/en/staff/admin/act/']) {
    const res = await page.goto(path)
    expect(res?.status(), path).toBe(403)
  }
  const change = await page.request.post('/en/password/', {
    headers,
    form: { csrf, new: 'a-new-password-1', again: 'a-new-password-1' },
    maxRedirects: 0,
  })
  expect(change.status()).toBe(403)
  // The second act is sent from a page that has the session's csrf value.
  await page.goto('/en/staff/day/')
  expect(await act(page, loginId(other.email), 'A second act')).toBe(403)
  await Promise.all([staff.actor.close(), other.actor.close()])
})

test('BA-48: acting, the admin cannot open the password change page and no link leads to it (cr-8-sit3-regression-2)', async ({
  page,
}) => {
  const staff = await newStaff('assistant')
  await adminOnScreen(page)
  const link = (name: string) => page.getByRole('banner').getByRole('link', { name })
  // Before acting the menu has the link, so its absence below means something.
  await openMenu(page)
  await expect(link('Change password')).toBeVisible()
  expect(await act(page, loginId(staff.email), 'Helping at the desk')).toBe(303)
  for (const [prefix, name] of [
    ['/en', 'Change password'],
    ['', 'تغییر رمز'],
  ] as const) {
    for (const path of ['/staff/day/', '/staff/week/']) {
      await page.goto(`${prefix}${path}`)
      await expect(page.locator('[data-acting]')).toBeVisible()
      await openMenu(page)
      // The page is server-rendered and its banner is on screen: no need to wait long.
      await expect.soft(link(name), `${prefix}${path}`).toHaveCount(0, { timeout: 2_000 })
    }
    const res = await page.goto(`${prefix}/password/`)
    expect.soft(res?.status(), `${prefix}/password/`).toBe(403)
  }
  await staff.actor.close()
})

/** The reason kept with the start line, and how many end lines, of the acts as this login. */
const actLines = (id: number) => ({
  reasons: sql(
    `SELECT r.reason AS reason FROM audit a JOIN act_reason r ON r.audit_id = a.id WHERE a.action = 'act_start' AND a.target_login = ${String(id)}`,
  ).map((row) => row.reason),
  ends: sql(`SELECT id FROM audit WHERE action = 'act_end' AND target_login = ${String(id)}`)
    .length,
})

test('BA-48: a reason of more than 200 characters is refused and no act starts', async ({
  page,
}) => {
  const staff = await newStaff('assistant')
  await adminOnScreen(page)
  const id = loginId(staff.email)
  expect(await act(page, id, 'r'.repeat(201))).toBe(422)
  await page.goto('/en/staff/day/')
  await expect(banner(page)).toHaveCount(0)
  expect(actLines(id).reasons).toEqual([])
  await staff.actor.close()
})

for (const view of VIEWS) {
  test(`BA-48: acting, the admin checks a booking in on the day list; the banner stays after a reload and the start and end lines hold the reason, ${view.name}`, async ({
    page,
  }) => {
    await page.setViewportSize(view.viewport)
    const staff = await newStaff('assistant')
    const desk = await assistant()
    const b = await officeBooking()
    const p = await newPatient(desk, { tel: b.tel })
    await desk.close()
    await adminOnScreen(page)
    const id = loginId(staff.email)
    const reason = 'The desk asked for help with a check-in'
    expect(await act(page, id, reason)).toBe(303)

    await page.goto(`/en/staff/day/${b.date}/`)
    const booked = visitRow(page, b.name)
    await openVisit(booked)
    await booked.getByRole('button', { name: 'Check in' }).click()
    await expect(banner(page)).toContainText(`Acting as ${staff.name}`)
    // R70 (1.14.0): before the booking's own day it is only linked; the check-in is its own step.
    await page.getByRole('button', { name: 'It is this patient: link' }).click()
    const row = visitRow(page, `${p.first} ${p.last}`)
    await openVisit(row)
    await row.getByRole('button', { name: 'Check in' }).click()
    await expect(row).toContainText(/In the office/)
    await page.reload()
    await expect(banner(page)).toContainText(`Acting as ${staff.name}`)
    await expect(row).toContainText(/In the office/)
    expect(await sideways(page)).toBe(0)

    // Both names on the line of the check-in (the record's page is a placeholder: cr-8-T37).
    expect(
      sql(
        `SELECT actor, acting_admin FROM audit WHERE action = 'visit_link' AND patient_id = ${String(p.id)}`,
      ),
    ).toEqual([{ actor: id, acting_admin: loginId(SEEDED.admin) }])
    expect(actLines(id)).toEqual({ reasons: [reason], ends: 0 })
    await banner(page).getByRole('button', { name: 'Stop acting' }).click()
    await expect(page).toHaveURL(/\/en\/staff\/admin\/#home-h$/)
    expect(actLines(id)).toEqual({ reasons: [reason], ends: 1 })
    await staff.actor.close()
  })
}

test('BA-48: an act ends by itself after 30 minutes and the admin is back in their own view', async ({
  page,
}) => {
  const staff = await newStaff('assistant')
  await adminOnScreen(page)
  const id = loginId(staff.email)
  expect(await act(page, id, 'Short visit')).toBe(303)
  await page.goto('/en/staff/day/')
  await expect(banner(page)).toContainText(`Acting as ${staff.name}`)
  // The server's clock is fixed for the run: the start is moved back instead.
  sql(`UPDATE session SET acting_since = acting_since - 1801 WHERE acting_as = ${String(id)}`)
  // P13: the next page is the admin's home, saying the act has ended.
  await page.goto('/en/staff/day/')
  await expect(banner(page)).toHaveCount(0)
  await expect(page).toHaveURL(/\/en\/staff\/admin\/$/)
  await expect(page.getByRole('main').getByRole('status')).toContainText(/ended/i)
  expect(actLines(id)).toEqual({ reasons: ['Short visit'], ends: 1 })
  await expect(
    page.getByRole('navigation').getByRole('link', { name: 'Admin', exact: true }),
  ).toBeVisible()
  await staff.actor.close()
})

test('BA-49: acting as a patient shows the banner to the admin and none to the patient', async ({
  page,
  browser,
}) => {
  const desk = await assistant()
  const p = await patientWithLogin(desk)
  await desk.close()
  await adminOnScreen(page)
  expect(await act(page, loginId(p.number), 'The patient cannot find a visit')).toBe(303)
  for (const path of ['/en/portal/', '/en/portal/visits/', '/en/portal/details/']) {
    await page.goto(path)
    await expect(banner(page), path).toContainText('Acting as ')
  }
  const own = await browser.newContext({
    baseURL: BASE,
    extraHTTPHeaders: { 'X-Forwarded-For': clientAddress() },
  })
  const theirs = await own.newPage()
  await uiSignIn(theirs, p.number, p.password, '/en')
  await expect(theirs).toHaveURL(/\/en\/portal\/$/)
  await expect(theirs.getByRole('heading', { level: 1 })).toBeVisible()
  await expect(banner(theirs)).toHaveCount(0)
  await own.close()
  await p.actor.close()
})
