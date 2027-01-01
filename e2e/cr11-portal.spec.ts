// cr-11, the portal after sign-in (design flows of the homes of cards, the profile menu, acting and
// the visits list): BA-106 (R98), BA-111 (R58, DS-121), BA-117 and BA-108 (R100), BA-162 (R107,
// DS-193), and MK-47 (bug cr-8-audience-2-p3-1). Runs on the seeded portal Worker (cr8-support.ts).
// Every test makes what it changes; the seeded staff logins are only signed in to.
import { expect, test, type Page } from '@playwright/test'
import {
  Actor,
  BASE,
  SEEDED,
  SEED_PASSWORD,
  assistant,
  clientAddress,
  newPatient,
  newStaff,
  newStaffOtp,
  officeBooking,
  patientWithLogin,
  sideways,
  uiSignIn,
} from './cr8-support.js'
import { must } from './cr2-support.js'
import { openMenu, visitRow } from './portal-page.js'

test.use({ baseURL: BASE, locale: 'fa' })
test.beforeEach(async ({ page }) => {
  await page.setExtraHTTPHeaders({ 'X-Forwarded-For': clientAddress() })
})

const PHONE = { width: 360, height: 640 }
const DESKTOP = { width: 1280, height: 800 }

/** Signs in on the English page and waits for the home that follows. */
async function signIn(page: Page, user: string, password: string, prefix = '/en') {
  await uiSignIn(page, user, password, prefix)
  await expect(page).toHaveURL(new RegExp(`${prefix}/(staff|portal)/`))
}

/** A card is one link holding its name in bold, with the count of what waits after it. */
const cards = (page: Page) =>
  page
    .getByRole('main')
    .getByRole('list')
    .getByRole('link')
    .filter({ has: page.locator('b') })
const card = (page: Page, name: string) =>
  cards(page).filter({
    has: page.locator('b').filter({ hasText: new RegExp(`^\\s*${name}( \\d+)?\\s*$`) }),
  })

// ---------- BA-106: the home of cards ----------

const COMMON = ['Today’s visits', 'Patients', 'Messages']
/** R98, without the cards of pages not built yet ("online services", "my working days"). */
const HOMES = {
  admin: [
    ...COMMON,
    'Requests',
    'Check-ups after an operation',
    'Office hours',
    'Users',
    'Office figures',
    'Access and change history',
    'Act as a user',
    'Online services',
  ],
  assistant: [
    ...COMMON,
    'Requests',
    'Check-ups after an operation',
    'Office hours',
    'Online services',
  ],
  doctor: [
    ...COMMON,
    'My requests',
    'Check-ups after an operation',
    'My working days',
    'Online services',
  ],
}
const ALL_STAFF_CARDS = [...new Set(Object.values(HOMES).flat())]

for (const role of ['admin', 'assistant', 'doctor'] as const) {
  for (const view of [PHONE, DESKTOP]) {
    test(`BA-106 (${role}, ${String(view.width)} px): the home holds the role's cards and no other; each opens its page, and the home is one press back`, async ({
      page,
    }) => {
      await page.setViewportSize(view)
      await signIn(page, SEEDED[role], SEED_PASSWORD)
      const home = role === 'admin' ? '/en/staff/admin/' : '/en/staff/'
      await expect(page).toHaveURL(`${BASE}${home}`)
      await expect(cards(page).first()).toBeVisible()
      for (const name of ALL_STAFF_CARDS)
        await expect(card(page, name), name).toHaveCount(HOMES[role].includes(name) ? 1 : 0)
      // (DS-113, BA-146) "Visits must change" is a card only while there are such visits, and other
      // tests leave some; cr11-must-change.spec.ts looks at it. A doctor never has it.
      const own = cards(page).filter({
        hasNot: page.locator('b').filter({ hasText: /^\s*\d+ visits? must change\s*$/ }),
      })
      await expect(role === 'doctor' ? cards(page) : own).toHaveCount(HOMES[role].length)
      expect(await sideways(page)).toBe(0)
      const hrefs = await own.evaluateAll((all) => all.map((a) => a.getAttribute('href')))
      for (const href of hrefs) {
        const answer = await page.goto(must(href, 'the address of a card'))
        expect(answer?.status(), `${String(href)} from the ${role}'s home`).toBe(200)
        await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
        await page.getByRole('banner').getByRole('link').first().click()
        await expect(page).toHaveURL(`${BASE}${home}`)
      }
    })
  }
}

test('BA-106 (patient): the cards are booking, messages and record, visits, details and the people on the account, and no next-visit card with nothing booked', async ({
  page,
}) => {
  const desk = await assistant()
  const p = await patientWithLogin(desk)
  await desk.close()
  await page.setViewportSize(PHONE)
  await signIn(page, p.number, p.password)
  await expect(page).toHaveURL(`${BASE}/en/portal/`)
  for (const name of ['Book a visit', 'Messages and medical record', 'Visits', 'Your details'])
    await expect(card(page, name), name).toBeVisible()
  for (const name of ['Users', 'Act as a user', 'Office figures'])
    await expect(card(page, name)).toHaveCount(0)
  await expect(card(page, 'Next visit')).toHaveCount(0)
  expect(await sideways(page)).toBe(0)
  await card(page, 'Book a visit').click()
  await expect(page).toHaveURL(`${BASE}/en/portal/book/`)
  await p.actor.close()
})

// ---------- BA-162: changing the portal's language ----------

const otherWord = { en: 'فارسی', fa: 'English' } as const

/** On `path` (English) the menu leads to the same page in Persian and back, still signed in. */
async function thereAndBack(page: Page, path: string) {
  const answer = await page.goto(`/en${path}`)
  expect(answer?.status(), path).toBe(200)
  for (const from of ['en', 'fa'] as const) {
    await openMenu(page)
    await page.getByRole('banner').getByRole('link', { name: otherWord[from], exact: true }).click()
    const to = from === 'en' ? '' : '/en'
    await expect(page, `${path} from ${from}`).toHaveURL(`${BASE}${to}${path}`)
    await expect(page.locator('html')).toHaveAttribute('lang', from === 'en' ? 'fa' : 'en')
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    // Still signed in: the pill and its menu are there.
    await expect(
      page
        .getByRole('banner')
        .locator('summary')
        .filter({ hasText: /Account menu:|منوی حساب:/ }),
    ).toBeVisible()
  }
}

const LANGUAGE_RUNS = [
  { view: PHONE, script: true },
  { view: PHONE, script: false },
  { view: DESKTOP, script: true },
  { view: DESKTOP, script: false },
  { view: { width: 320, height: 640 }, script: true },
]

for (const run of LANGUAGE_RUNS) {
  const label = `${String(run.view.width)} px, script ${run.script ? 'on' : 'off'}`

  test.describe(label, () => {
    test.use({ javaScriptEnabled: run.script, viewport: run.view })

    test(`BA-162 (patient, ${label}): every page type changes language and stays signed in`, async ({
      page,
    }) => {
      const desk = await assistant()
      const p = await patientWithLogin(desk)
      await desk.close()
      await signIn(page, p.number, p.password)
      for (const path of [
        '/portal/',
        '/portal/visits/',
        '/portal/record/',
        '/portal/details/',
        '/portal/profile/',
        '/portal/book/',
        '/password/',
      ])
        await thereAndBack(page, path)
      await p.actor.close()
    })

    test(`BA-162 (assistant, ${label}): every page type changes language, the record stays open`, async ({
      page,
    }) => {
      const desk = await assistant()
      const p = await newPatient(desk)
      await desk.close()
      await signIn(page, SEEDED.assistant, SEED_PASSWORD)
      for (const path of [
        '/staff/',
        '/staff/day/',
        '/staff/day/2026-12-13/',
        '/staff/find/',
        `/staff/patients/${String(p.id)}/details/`,
        '/staff/patients/new/',
        '/staff/messages/',
        '/staff/requests/',
        '/staff/follow-ups/',
        '/staff/doctors/',
        '/staff/profile/',
      ])
        await thereAndBack(page, path)
    })

    test(`BA-162 (doctor and admin, ${label}): every page type changes language`, async ({
      page,
      context,
    }) => {
      await signIn(page, SEEDED.doctor, SEED_PASSWORD)
      for (const path of ['/staff/', '/staff/day/', '/staff/admin-requests/', '/staff/profile/'])
        await thereAndBack(page, path)
      await context.clearCookies()
      await signIn(page, SEEDED.admin, SEED_PASSWORD)
      for (const path of [
        '/staff/admin/',
        '/staff/admin/users/',
        '/staff/admin/act/',
        '/staff/admin/audit/',
        '/staff/admin/figures/',
        '/staff/admin/merge/',
      ])
        await thereAndBack(page, path)
    })
  })
}

test('BA-162, DS-193: the menu works by keyboard, the word names the language in its own script, and a refused form opens as new', async ({
  page,
}) => {
  await signIn(page, SEEDED.assistant, SEED_PASSWORD)
  await page.goto('/en/staff/patients/new/')
  await page.getByRole('main').getByRole('textbox').first().fill('Typed and not saved')
  await page.getByRole('main').locator('form').first().getByRole('button').last().click()
  await expect(page.getByRole('alert').first()).toBeVisible()
  const summary = page
    .getByRole('banner')
    .locator('summary')
    .filter({ hasText: /Account menu:/ })
  await summary.focus()
  await page.keyboard.press('Enter')
  const link = page.getByRole('banner').getByRole('link', { name: 'فارسی', exact: true })
  await expect(link).toHaveAttribute('hreflang', 'fa')
  await expect(link.getByText('فارسی')).toHaveAttribute('lang', 'fa')
  expect((await link.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(44)
  // My profile, change password, the language: the third row.
  for (let i = 0; i < 3; i += 1) await page.keyboard.press('Tab')
  await expect(link).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(page).toHaveURL(`${BASE}/staff/patients/new/`)
  await expect(page.getByRole('alert')).toHaveCount(0)
  await expect(page.getByRole('main').getByRole('textbox').first()).toHaveValue('')
})

for (const view of [PHONE, DESKTOP]) {
  test(`BA-162 (${String(view.width)} px): the first-password page has the other language beside "Sign out"`, async ({
    page,
  }) => {
    await page.setViewportSize(view)
    const made = await newStaffOtp('assistant')
    await uiSignIn(page, made.email, made.password, '/en')
    await expect(page).toHaveURL(`${BASE}/en/password/`)
    const banner = page.getByRole('banner')
    await expect(banner.getByRole('button', { name: 'Sign out' })).toBeVisible()
    await banner.getByRole('link', { name: 'فارسی', exact: true }).click()
    await expect(page).toHaveURL(`${BASE}/password/`)
    await expect(banner.getByRole('button', { name: 'خروج' })).toBeVisible()
    await banner.getByRole('link', { name: 'English', exact: true }).click()
    await expect(page).toHaveURL(`${BASE}/en/password/`)
    expect(await sideways(page)).toBe(0)
  })
}

// ---------- BA-111: acting from a profile ----------

const actingTag = (page: Page) => page.getByRole('region', { name: 'Acting as another user' })

for (const view of [PHONE, DESKTOP]) {
  test(`BA-111, DS-121 (${String(view.width)} px): the card opens the look-up, a result opens the profile, a reason starts the act, and the menu stops it`, async ({
    page,
  }) => {
    await page.setViewportSize(view)
    const staff = await newStaff('assistant')
    await staff.actor.close()
    await signIn(page, SEEDED.admin, SEED_PASSWORD)
    await card(page, 'Act as a user').click()
    await expect(page).toHaveURL(`${BASE}/en/staff/admin/act/`)
    await page
      .getByLabel('The user’s name, email, patient number or sign-in number')
      .fill(staff.email)
    await page.getByRole('button', { name: 'Search', exact: true }).click()
    // One match opens the profile; nothing has started (DS-121).
    await expect(page).toHaveURL(/\/en\/staff\/admin\/act\/\d+\/$/)
    await expect(page.getByRole('heading', { level: 1 })).toContainText(staff.name)
    await expect(actingTag(page)).toHaveCount(0)
    for (const term of ['Name', 'Role', 'Sign-in email', 'Status', 'Account created'])
      await expect(page.getByRole('term').filter({ hasText: term }).first()).toBeVisible()

    // Without a reason nothing starts.
    await page.getByRole('main').getByRole('button', { name: 'Act as this user' }).click()
    await expect(page.getByRole('alert')).toContainText('Write the reason.')
    await expect(actingTag(page)).toHaveCount(0)

    await page.getByRole('textbox', { name: 'Reason (required)' }).fill('Checking the day list')
    await page.getByRole('main').getByRole('button', { name: 'Act as this user' }).click()
    await expect(actingTag(page)).toContainText(staff.name)
    await page.reload()
    await expect(actingTag(page)).toContainText(staff.name)

    // (BA-162) Changing the language keeps the act.
    await openMenu(page)
    await page.getByRole('banner').getByRole('link', { name: 'فارسی', exact: true }).click()
    await expect(page.locator('html')).toHaveAttribute('lang', 'fa')
    await expect(page.locator('[data-acting]')).toContainText(staff.name)
    await openMenu(page)
    await page.getByRole('banner').getByRole('link', { name: 'English', exact: true }).click()

    await openMenu(page)
    await page
      .getByRole('banner')
      .getByRole('button', { name: new RegExp(`Stop .*${staff.name}`) })
      .click()
    await expect(page).toHaveURL(`${BASE}/en/staff/admin/#home-h`)
    await expect(actingTag(page)).toHaveCount(0)
  })
}

test('BA-111: no other role has the card or can open the address, and another admin has no start button', async ({
  page,
}) => {
  for (const who of [SEEDED.assistant, SEEDED.doctor]) {
    const actor = await Actor.signedIn(who, SEED_PASSWORD)
    const answer = await actor.get('/en/staff/admin/act/')
    expect(answer.status(), who).toBe(303)
    expect(answer.headers().location, who).toBe('/en/staff/')
    await actor.close()
  }
  const other = await newStaff('admin')
  await other.actor.close()
  await signIn(page, SEEDED.admin, SEED_PASSWORD)
  await page.goto('/en/staff/admin/act/')
  await page
    .getByLabel('The user’s name, email, patient number or sign-in number')
    .fill(other.email)
  await page.getByRole('button', { name: 'Search', exact: true }).click()
  await expect(page.getByRole('heading', { level: 1 })).toContainText(other.name)
  await expect(page.getByRole('button', { name: 'Act as this user' })).toHaveCount(0)
})

test('BA-111: the look-up finds a patient login by patient number and by name, lists no patient without a login, and starts nothing', async ({
  page,
}) => {
  const desk = await assistant()
  const with_ = await patientWithLogin(desk)
  const without = await newPatient(desk)
  await desk.close()
  await with_.actor.close()
  await signIn(page, SEEDED.admin, SEED_PASSWORD)
  const search = async (q: string) => {
    await page.goto('/en/staff/admin/act/')
    await page.getByLabel('The user’s name, email, patient number or sign-in number').fill(q)
    await page.getByRole('button', { name: 'Search', exact: true }).click()
  }
  for (const q of [with_.number, with_.last]) {
    await search(q)
    await expect(page.getByRole('heading', { level: 1 }), q).toContainText(with_.last)
    await expect(actingTag(page)).toHaveCount(0)
  }
  await search(without.last)
  await expect(page.getByRole('main').getByText('No user found')).toBeVisible()
})

// ---------- BA-108, BA-117: the visits list ----------

for (const script of [true, false]) {
  for (const lang of ['fa', 'en'] as const) {
    test.describe(`${lang}, script ${script ? 'on' : 'off'}`, () => {
      test.use({ javaScriptEnabled: script, viewport: PHONE })

      test(`BA-117 (${lang}, script ${script ? 'on' : 'off'}): at 360 px a visit is one closed row that opens and closes by tap and by keyboard`, async ({
        page,
      }) => {
        const b = await officeBooking()
        const prefix = lang === 'en' ? '/en' : ''
        await signIn(page, SEEDED.assistant, SEED_PASSWORD, prefix)
        await page.goto(`${prefix}/staff/day/${b.date}/`)
        const row = visitRow(page, b.name)
        const summary = row.locator('summary').filter({ visible: true }).first()
        const phone = row.getByRole('link', { name: /\+98/ }).filter({ visible: true })
        await expect(summary).toContainText(b.name)
        await expect(phone).toHaveCount(0)

        await summary.click()
        await expect(phone).toHaveCount(1)
        // A press on a control inside does not close the row.
        await row.locator('summary').filter({ visible: true }).nth(1).click()
        await expect(phone).toHaveCount(1)
        await summary.click()
        await expect(phone).toHaveCount(0)

        await summary.focus()
        await page.keyboard.press('Enter')
        await expect(phone).toHaveCount(1)
        await expect(summary).toBeFocused()
        await page.keyboard.press('Space')
        await expect(phone).toHaveCount(0)
        await expect(summary).toBeFocused()

        await page.setViewportSize({ width: 320, height: 640 })
        expect(await sideways(page)).toBe(0)
      })
    })
  }
}

test('BA-108: at 1280 px a visit shows its time, name, status, whom it is with and phone without opening it', async ({
  page,
}) => {
  const b = await officeBooking()
  await page.setViewportSize(DESKTOP)
  await signIn(page, SEEDED.assistant, SEED_PASSWORD)
  await page.goto(`/en/staff/day/${b.date}/`)
  const row = visitRow(page, b.name)
  await expect(row.getByText(b.name).filter({ visible: true }).first()).toBeVisible()
  await expect(row.getByRole('link', { name: /\+98/ }).filter({ visible: true })).toHaveCount(1)
  await expect(
    row.getByText('Dr Ahmadali Ferdousi').filter({ visible: true }).first(),
  ).toBeVisible()
  await expect(row.getByText('Booked', { exact: true }).filter({ visible: true })).toHaveCount(1)
  expect(await sideways(page)).toBe(0)
})

// ---------- MK-47: the check-up link ----------

for (const lang of ['fa', 'en'] as const) {
  test(`MK-47 (${lang}): "Book this check-up" opens booking with the check-up reason chosen (bug cr-8-audience-2-p3-1)`, async ({
    page,
  }) => {
    const desk = await assistant()
    const p = await patientWithLogin(desk)
    await desk.close()
    const doc = await Actor.signedIn(SEEDED.doctor, SEED_PASSWORD)
    const operated = await doc.post(`/en/staff/patients/${String(p.id)}/path/`, {
      stage: 'operated',
      year: '2026',
      month: '12',
      day: '12',
    })
    expect(operated.status(), 'the operation is recorded').toBe(303)
    await doc.close()

    const prefix = lang === 'en' ? '/en' : ''
    await page.setViewportSize(PHONE)
    await signIn(page, p.number, p.password, prefix)
    await page
      .getByRole('button', {
        name: lang === 'en' ? 'Book this check-up' : 'گرفتن نوبت این معاینه',
      })
      .click()
    await expect(page).toHaveURL(new RegExp(`${prefix}/portal/book/`))
    // The reason is already chosen: the answer is the doctor's times, named as that check-up.
    await expect(page.getByRole('heading', { level: 1 })).toContainText(p.last)
    await expect(page.getByRole('main')).toContainText(
      lang === 'en' ? 'Check-up after an operation' : 'معاینهٔ پس از عمل',
    )
    await expect(page.getByRole('radio').first()).toBeVisible()
    await p.actor.close()
  })
}
