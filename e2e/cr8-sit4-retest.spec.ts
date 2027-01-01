// cr-8 SIT round 4: one test for each fixed bug that no other spec already holds. The test names
// the bug. cr-8-sit3-regression-2 is in cr8-acting.spec.ts.
import { expect, test, type Page } from '@playwright/test'
import { must } from './cr2-support.js'
import {
  anyTime,
  Actor,
  BASE,
  KEPT_DAY,
  SEEDED,
  SEED_PASSWORD,
  VIEWS,
  admin,
  assistant,
  clientAddress,
  doctor,
  faDigits,
  latinDigits,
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
  tokenIn,
  uiSignIn,
  word,
} from './cr8-support.js'
import { fillName } from './names.js'
import { gotoInSiteFont } from './site-font.js'

test.use({ baseURL: BASE, locale: 'fa' })
test.beforeEach(async ({ page }) => {
  await page.setExtraHTTPHeaders({ 'X-Forwarded-For': clientAddress() })
})

const LANGS = [
  { prefix: '', lang: 'fa' },
  { prefix: '/en', lang: 'en' },
]
const loginId = (signIn: string) =>
  Number(must(sql(`SELECT id FROM login WHERE sign_in = ${q(signIn)}`)[0], 'the login').id)
const lastAudit = () => Number(sql('SELECT coalesce(max(id), 0) AS n FROM audit')[0]?.n)

async function deskOnScreen(page: Page, prefix = '') {
  await uiSignIn(page, SEEDED.assistant, SEED_PASSWORD, prefix)
  await expect(page).toHaveURL(new RegExp(`${prefix}/staff/`))
}

const enlarge = (page: Page) =>
  page.evaluate(() => {
    document.documentElement.style.fontSize = '200%'
    return document.fonts.ready
  })
const searchBox = (page: Page) => page.locator('input[name="q"]').first()

async function search(page: Page, term: string) {
  await searchBox(page).fill(term)
  // The page may already be at /staff/find/, so wait for the answer to the search itself.
  const answered = page.waitForResponse((r) => r.request().method() === 'POST')
  await searchBox(page).press('Enter')
  await answered
  await expect(page).toHaveURL(/\/staff\/find\/$/)
}

for (const { prefix, lang } of LANGS) {
  test(`cr-8-sit2-accessibility-2 (${lang}): after a refused sign-in, focus is on the message`, async ({
    page,
  }) => {
    for (const [user, pass] of [
      [`${word()}@example.com`, 'wrong-password'],
      ['', ''],
    ] as const) {
      await uiSignIn(page, user, pass, prefix)
      await expect(page.locator('[data-focus]')).toBeFocused()
      await expect(page.locator('[data-focus]')).not.toBeEmpty()
    }
    // The pause after five wrong passwords (A2).
    const user = `${word()}@example.com`
    for (let attempt = 0; attempt < 6; attempt += 1) await uiSignIn(page, user, 'wrong', prefix)
    await expect(page.locator('[data-focus]')).toBeFocused()
  })

  test(`cr-8-sit2-functional-2 (${lang}): a reissued staff password is labelled with the email, as typed`, async () => {
    const email = `${word()}2@example.com`
    await newStaffOtp('doctor', { email })
    const boss = await admin()
    const answer = await boss.post(`${prefix}/staff/logins/${String(loginId(email))}/password/`, {
      checked: 'yes',
      form_token: crypto.randomUUID(),
    })
    expect(answer.status()).toBe(200)
    const html = (await answer.text()).replaceAll('<wbr/>', '')
    expect(html).toContain(email)
    expect(html).not.toContain(email.replace('2@', '۲@'))
    expect(html).not.toContain(lang === 'en' ? 'Patient number' : 'شمارهٔ پرونده')
    expect(html).not.toContain(lang === 'en' ? 'to the patient' : 'به بیمار')
    await boss.close()
  })

  test(`cr-8-sit2-functional-3 (${lang}): a booking sent from the routine page is stored with the optometrist`, async ({
    page,
  }) => {
    await page.goto(`${prefix}/booking/routine/`)
    const form = page.locator('form:has(input[name="slot"])')
    await expect(form).toHaveAttribute('action', `${prefix}/booking/routine/`)
    const name = `Sample ${word()}`
    // Two tests may pick the same free time at once: then the page offers the others.
    await expect(async () => {
      await page.goto(`${prefix}/booking/routine/`)
      // The first day's times are the ones open on screen.
      const slots = page.locator('input[name="slot"]:not([disabled]):visible')
      const values = await slots.evaluateAll((all) => all.map((i) => (i as HTMLInputElement).value))
      await slots.nth(values.indexOf(anyTime(values))).check({ force: true })
      // The details are the next step of the page.
      await page.getByRole('link', { name: lang === 'en' ? 'Continue' : 'ادامه' }).click()
      await fillName(form, name)
      await form.locator('input[name="tel"]').fill(mobile())
      await form.locator('input[name="child"][value="no"]').check({ force: true })
      await form.locator('input[name="consent"]').check({ force: true })
      await form.locator('button[type="submit"]').click()
      await expect(page).not.toHaveURL(/\/booking\/routine\/$/, { timeout: 5_000 })
    }).toPass()
    const [row] = sql(`SELECT doctor_id, reason FROM booking WHERE name = ${q(name)}`)
    expect(row?.reason).toBe('routine')
    expect(Number(row?.doctor_id)).not.toBe(1)
  })

  test(`cr-8-sit3-functional-1 (${lang}): the birth year in search results and on the similar page is in the page’s calendar`, async ({
    page,
  }) => {
    await deskOnScreen(page, prefix)
    const desk = await assistant()
    const tel = mobile()
    const p = await newPatient(desk, { tel })
    await desk.close()
    sql(`UPDATE patient SET birth_date = '1988-04-02' WHERE id = ${String(p.id)}`)
    const year = lang === 'fa' ? faDigits('1367') : '1988'
    await page.goto(`${prefix}/staff/find/`)
    await search(page, p.last)
    await expect(page.getByRole('main')).toContainText(year)
    await page.goto(`${prefix}/staff/patients/new/`)
    await page.locator('input[name="first"]').fill('Sample')
    await page.locator('input[name="last"]').fill(word())
    await page.locator('input[name="tel"]').fill(tel)
    await page.locator('form.new-record button[type="submit"]').click()
    await expect(page.locator('[data-focus="heading"]')).toBeVisible()
    await expect(page.getByRole('main')).toContainText(year)
    if (lang === 'fa') await expect(page.getByRole('main')).not.toContainText(faDigits('1988'))
  })

  test(`cr-8-sit3-accessibility-1, -2 (${lang}): after a search focus is on the heading or the error summary, and the title names the Patients page`, async ({
    page,
  }) => {
    await deskOnScreen(page, prefix)
    await page.goto(`${prefix}/staff/find/`)
    await search(page, word())
    const heading = page.getByRole('heading', { level: 1 })
    await expect(heading).toHaveText(lang === 'en' ? 'Patients' : 'بیماران')
    await expect(heading).toBeFocused()
    await expect(page).toHaveTitle(lang === 'en' ? /^Patients \|/ : /^بیماران \|/)
    await search(page, 'a')
    await expect(page.getByRole('alert')).toBeFocused()
  })
}

for (const view of VIEWS) {
  test(`cr-8-sit3-accessibility-3, ${view.name}: "Patients" opens the Patients page with "Create a new record"; a doctor has none`, async ({
    page,
    browser,
  }) => {
    await page.setViewportSize(view.viewport)
    await deskOnScreen(page, '/en')
    await page.goto('/en/staff/day/')
    const tab = page.getByRole('navigation').getByRole('link', { name: 'Patients', exact: true })
    await tab.click()
    await expect(page.getByRole('heading', { level: 1, name: 'Patients' })).toBeVisible()
    await expect(tab).toHaveAttribute('aria-current', 'page')
    await page.getByRole('link', { name: 'Create a new record' }).click()
    await expect(page).toHaveURL(/\/en\/staff\/patients\/new\/$/)

    const context = await browser.newContext({
      baseURL: BASE,
      viewport: view.viewport,
      extraHTTPHeaders: { 'X-Forwarded-For': clientAddress() },
    })
    const theirs = await context.newPage()
    await uiSignIn(theirs, SEEDED.doctor, SEED_PASSWORD, '/en')
    await expect(theirs).toHaveURL(/\/en\/staff\//)
    await theirs.goto('/en/staff/find/')
    await expect(theirs.getByRole('heading', { level: 1, name: 'Patients' })).toBeVisible()
    await expect(theirs.getByRole('link', { name: 'Create a new record' })).toHaveCount(0)
    await context.close()
  })

  test(`cr-8-sit3-accessibility-4, ${view.name}: the back link on the English new-record page is at least 24 by 24 px`, async ({
    page,
  }) => {
    await page.setViewportSize(view.viewport)
    await deskOnScreen(page, '/en')
    await page.goto('/en/staff/patients/new/')
    const box = must(
      await page.getByRole('main').getByRole('link', { name: 'Home' }).boundingBox(),
      'the link',
    )
    expect(box.height).toBeGreaterThanOrEqual(24)
    expect(box.width).toBeGreaterThanOrEqual(24)
  })

  test(`cr-8-sit3-mobile-2, ${view.name}: on the new-record, find and similar pages the content starts 16 px under the section tabs`, async ({
    page,
  }) => {
    await page.setViewportSize(view.viewport)
    const desk = await assistant()
    const old = await newPatient(desk)
    await desk.close()
    await deskOnScreen(page, '/en')
    const gap = () =>
      page.evaluate(() => {
        const tabs = document.querySelector('nav.tabs')?.getBoundingClientRect()
        const first = document.querySelector('main > *')?.getBoundingClientRect()
        return Math.round((first?.top ?? 0) - (tabs?.bottom ?? 0))
      })
    await page.goto('/en/staff/patients/new/')
    expect(await gap(), 'new').toBeGreaterThanOrEqual(16)
    await page.goto('/en/staff/find/')
    expect(await gap(), 'find').toBeGreaterThanOrEqual(16)
    await page.goto('/en/staff/patients/new/')
    await page.locator('input[name="first"]').fill('Sample')
    await page.locator('input[name="last"]').fill(word())
    await page.locator('input[name="tel"]').fill(old.tel)
    await page.locator('form.new-record button[type="submit"]').click()
    await expect(page.locator('[data-focus="heading"]')).toBeFocused()
    await expect.poll(gap, { message: 'similar' }).toBeGreaterThanOrEqual(16)
  })
}

for (const width of [768, 1024, 1280]) {
  for (const { prefix, lang } of LANGS) {
    test(`cr-8-sit2-mobile-1 (${lang}): sign-in and sign-up are centred at ${String(width)} px`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 800 })
      // As account.fa.html: the sign-in column sits in the middle of the window; sign-up's column
      // takes the page's width (its form keeps its own measure inside it).
      for (const path of ['/sign-in/', '/sign-up/']) {
        await page.goto(`${prefix}${path}`)
        const box = must(await page.getByRole('heading', { level: 1 }).boundingBox(), 'the column')
        const window = await page.evaluate(() => document.documentElement.clientWidth)
        expect(Math.abs(box.x - (window - box.x - box.width)), path).toBeLessThanOrEqual(2)
        if (path === '/sign-up/') expect(box.width, path).toBeGreaterThan(window * 0.85)
        else expect(box.width, path).toBeLessThan(window * 0.6)
      }
    })
  }
}

for (const width of [320, 360]) {
  for (const { prefix, lang } of LANGS) {
    test(`cr-8-sit3-mobile-1 (${lang}): the similar page wraps a long name and email at ${String(width)} px, also at 200% text`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 700 })
      const email = `maryam.hosseini.tehrani.${word()}@example.com`
      const last = `${word()}${word()}${word()}`
      const desk = await assistant()
      await newPatient(desk, { email, last: word() })
      await desk.close()
      await deskOnScreen(page, prefix)
      await gotoInSiteFont(page, `${prefix}/staff/patients/new/`)
      await page.locator('input[name="first"]').fill('Sample')
      await page.locator('input[name="last"]').fill(last)
      await page.locator('input[name="email"]').fill(email)
      await page.locator('form.new-record button[type="submit"]').click()
      await expect(page.locator('[data-focus="heading"]')).toBeVisible()
      await expect(page.getByRole('main')).toContainText(last)
      expect.soft(await sideways(page), 'default text').toBe(0)
      await enlarge(page)
      expect(await sideways(page), '200% text').toBe(0)
      expect(patientByLast(last)).toHaveLength(0)
    })
  }
}

for (const { prefix, lang } of LANGS) {
  test(`cr-8-sit3-mobile-3 (${lang}): an empty new-record form is answered in the page’s own words`, async ({
    page,
  }) => {
    await deskOnScreen(page, prefix)
    await page.goto(`${prefix}/staff/patients/new/`)
    await page.locator('form.new-record button[type="submit"]').click()
    await expect(page.getByRole('alert')).toBeFocused()
    await expect(page.locator('input[name="first"]')).toHaveAttribute('aria-invalid', 'true')
    await expect(page.locator('input[name="last"]')).toHaveAttribute('aria-invalid', 'true')
  })
}

test('cr-8-sit2-pen-01: the day list of 9999-12-31 does not fail', async () => {
  const desk = await assistant()
  for (const prefix of ['', '/en']) {
    for (const tail of ['', '2/']) {
      const path = `${prefix}/staff/day/9999-12-31/${tail}`
      expect([200, 404], path).toContain((await desk.get(path)).status())
    }
  }
  await desk.close()
})

test('cr-8-sit2-pen-02: disabling or enabling a login twice writes one audit line each', async () => {
  const staff = await newStaff('assistant')
  const id = loginId(staff.email)
  const boss = await admin()
  const before = lastAudit()
  for (const op of ['disable', 'disable', 'enable', 'enable']) {
    await boss.post(`/staff/admin/users/${String(id)}/${op}/`)
  }
  const lines = sql(
    `SELECT action FROM audit WHERE id > ${String(before)} AND target_login = ${String(id)} AND action LIKE 'login_%' ORDER BY id`,
  )
  expect(lines.map((l) => l.action)).toEqual(['login_disable', 'login_enable'])
  await Promise.all([boss.close(), staff.actor.close()])
})

test('cr-8-sit2-pen-03: the redirect that adds the slash to an account path is not indexed', async () => {
  const nobody = await Actor.make()
  for (const path of ['/sign-in', '/sign-up', '/password', '/sign-out', '/en/sign-in']) {
    const answer = await nobody.get(path)
    expect(answer.status(), path).toBe(308)
    expect(answer.headers()['x-robots-tag'], path).toContain('noindex')
  }
  await nobody.close()
})

test('cr-8-sit2-pen-04: the person switch goes home for a "back" that is not in the list', async () => {
  const desk = await assistant()
  const p = await patientWithLogin(desk)
  await desk.close()
  const page = await (await p.actor.get('/portal/')).text()
  const csrf = must(/name="csrf" value="([^"]+)"/.exec(page)?.[1], 'csrf')
  for (const back of ['constructor', '__proto__', 'toString', 'https://evil.example/']) {
    const answer = await p.actor.send('/portal/switch/', { csrf, patient: String(p.id), back })
    expect(answer.status(), back).toBe(303)
    expect(answer.headers().location, back).toBe('/portal/')
  }
  await p.actor.close()
})

test('cr-8-sit2-pen-05: tries refused while a login is locked add no audit lines', async () => {
  const user = `${word()}@example.com`
  const stranger = await Actor.make()
  for (let attempt = 0; attempt < 6; attempt += 1) await stranger.signIn(user, 'wrong')
  const before = lastAudit()
  for (let attempt = 0; attempt < 5; attempt += 1) {
    expect((await stranger.signIn(user, 'wrong')).status()).toBe(429)
  }
  // Other tests write lines at the same time, so only lines that name no login are counted, and a
  // sixth of the tries above would already be more than they can add by chance.
  const added = sql(
    `SELECT count(*) AS n FROM audit WHERE id > ${String(before)} AND action = 'sign_in_locked' AND actor IS NULL`,
  )
  expect(Number(added[0]?.n)).toBeLessThan(5)
  await stranger.close()
})

test('cr-8-sit3-pen-01: every booking, closure, hours and edit write made while acting is audited with the admin too', async () => {
  const staff = await newStaff('assistant')
  const second = await newStaff('doctor')
  const [calendar] = sql(`SELECT id FROM doctor WHERE login_id = ${String(loginId(second.email))}`)
  const did = String(calendar?.id)
  const booked = await officeBooking()
  const boss = await admin()
  const actor = loginId(staff.email)
  const acting = loginId(SEEDED.admin)
  expect(
    (await boss.post(`/staff/admin/act/${String(actor)}/`, { reason: 'Trace of writes' })).status(),
  ).toBe(303)
  const csrf = must(
    /name="csrf" value="([^"]+)"/.exec(await (await boss.get('/staff/day/')).text())?.[1],
    'csrf',
  )
  const send = async (path: string, form: Record<string, string> = {}) => {
    const answer = await boss.send(path, { csrf, ...form })
    expect(answer.status(), path).toBe(303)
  }
  const before = lastAudit()
  await send(`/staff/doctors/${did}/hours/`, {
    sat_opens: '16:00',
    sat_closes: '17:00',
    slot_minutes: '15',
  })
  // A Saturday kept free of public bookings, with a doctor no other test uses.
  const name = `Sample ${word()}`
  await send('/staff/bookings/', {
    slot: `${KEPT_DAY}T16:00`,
    name,
    tel: mobile(),
    child: 'no',
    reason: 'orbit',
    doctor: did,
  })
  await send('/staff/closures/', { date: '2027-01-24', span: 'day', note: name, doctor: did })
  const [closure] = sql(`SELECT id FROM closure WHERE note = ${q(name)}`)
  await send(`/staff/closures/${String(closure?.id)}/reopen/`)
  await send(`/staff/bookings/${String(booked.id)}/cancel/`, { free: 'open' })
  const lines = sql(
    `SELECT action, acting_admin FROM audit WHERE id > ${String(before)} AND actor = ${String(actor)}`,
  )
  for (const action of [
    'hours_set',
    'booking_create',
    'closure_create',
    'closure_reopen',
    'booking_cancel',
  ]) {
    expect(
      lines.filter((l) => l.action === action).map((l) => l.acting_admin),
      action,
    ).toContain(acting)
  }
  await Promise.all([boss.close(), staff.actor.close(), second.actor.close()])
})

test('cr-8-sit3-functional-2: an account made at the desk signs in with the email on its record', async () => {
  const desk = await assistant()
  const email = `${word()}@example.com`
  const p = await newPatient(desk, { email, login: 'new' })
  const otp = must(p.otp, 'a one-time password')
  // A one-time password signs in once, so only the email, the form the bug refused, is tried.
  const someone = await Actor.make()
  const answer = await someone.signIn(email, otp.password, '/en/sign-in/')
  expect(answer.status(), 'sign-in by email').toBe(303)
  expect(answer.headers().location).toBe('/en/password/')
  await someone.close()
  await desk.close()
})

test('cr-8-sit3-functional-3: an acting reason of 200 characters is taken and 201 refused', async () => {
  const staff = await newStaff('assistant')
  const boss = await admin()
  const path = `/staff/admin/act/${String(loginId(staff.email))}/`
  expect((await boss.post(path, { reason: 'r'.repeat(201) })).status()).toBe(422)
  expect((await boss.post(path, { reason: 'r'.repeat(200) })).status()).toBe(303)
  await Promise.all([boss.close(), staff.actor.close()])
})

test('cr-8-sit3-functional-4: a "someone else: create" form sent twice makes one record', async () => {
  const desk = await assistant()
  const old = await newPatient(desk)
  const blank = await (await desk.get('/staff/patients/new/')).text()
  const form = {
    first: 'Sample',
    last: word(),
    tel: old.tel,
    consent: 'on',
    form_token: tokenIn(blank),
  }
  const similar = await (await desk.post('/staff/patients/new/', form)).text()
  const token = tokenIn(similar)
  expect(token, 'the similar page carries a token').not.toBe('')
  const send = () =>
    desk.post('/staff/patients/new/', { ...form, anyway: 'yes', form_token: token })
  expect((await send()).status()).toBe(303)
  await send()
  expect(patientByLast(form.last)).toHaveLength(1)
  await desk.close()
})

test('cr-8-sit3-functional-1: a doctor’s search shows the Persian year too', async () => {
  const desk = await assistant()
  const p = await newPatient(desk)
  sql(`UPDATE patient SET birth_date = '1988-04-02' WHERE id = ${String(p.id)}`)
  const doc = await doctor()
  const csrf = await doc.csrf()
  const html = await (await doc.send('/staff/find/', { csrf, q: p.last })).text()
  expect(latinDigits(html)).toContain('1367')
  expect(html).not.toContain(faDigits('1988'))
  await Promise.all([desk.close(), doc.close()])
})
