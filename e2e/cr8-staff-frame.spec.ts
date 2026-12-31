// cr-8, design flows F11 and F12, the staff frame in Persian and English (cr-8-T14a) and the SIT
// round 2 bugs it fixes: BA-44, BA-46 (R55, R57), DS-52, DS-59 to DS-61; cr-8-sit2-regression-1,
// -accessibility-1, -functional-4; cr-8-sit1-accessibility-3. Every test books and signs in for
// itself.
import { expect, test, type Page } from '@playwright/test'
import {
  BASE,
  SEEDED,
  SEED_PASSWORD,
  VIEWS,
  clientAddress,
  officeBooking,
  newStaff,
  sideways,
  uiSignIn,
} from './cr8-support.js'
import { openMenu, openTimes, openVisitMenu, visitRow } from './portal-page.js'
import { gotoInSiteFont } from './site-font.js'

test.use({ baseURL: BASE, locale: 'fa' })
test.beforeEach(async ({ page }) => {
  await page.setExtraHTTPHeaders({ 'X-Forwarded-For': clientAddress() })
})

const PAGES = [
  '/staff/day/',
  '/staff/week/',
  '/staff/requests/',
  '/staff/closures/',
  '/staff/find/',
  '/staff/patients/new/',
]
const ROLES = [
  { role: 'admin', user: SEEDED.admin },
  { role: 'doctor', user: SEEDED.doctor },
  { role: 'assistant', user: SEEDED.assistant },
]

/** Signs in and waits for the role's own home (the admin's is the admin section). */
async function signedIn(page: Page, user: string, prefix = '') {
  await uiSignIn(page, user, SEED_PASSWORD, prefix)
  // (cr-11, Q9) Staff sign in to their home of cards; the day list is one step on.
  const home = user === SEEDED.admin ? 'admin/' : ''
  await expect(page).toHaveURL(new RegExp(`${prefix}/staff/${home}$`))
  if (user !== SEEDED.admin) await page.goto(`${prefix}/staff/day/`)
}

async function enlarge(page: Page) {
  await page.evaluate(() => {
    document.documentElement.style.fontSize = '200%'
    return document.fonts.ready
  })
}

for (const { role, user } of ROLES) {
  for (const prefix of ['', '/en']) {
    for (const width of [320, 360]) {
      test(`DS-52, cr-8-sit2-regression-1, -accessibility-1: ${role} ${prefix === '' ? 'fa' : 'en'} staff pages at ${String(width)} px and 200% text do not scroll sideways, and sign out stays on screen`, async ({
        page,
      }) => {
        await page.setViewportSize({ width, height: 800 })
        const b = await officeBooking()
        await signedIn(page, user, prefix)
        const signOut = page.getByRole('button', {
          name: prefix === '' ? 'خروج' : 'Sign out',
          exact: true,
        })
        // A doctor has no record form (DS-60).
        const paths = PAGES.filter((p) => role !== 'doctor' || p !== '/staff/patients/new/')
        for (const path of [...paths, `/staff/day/${b.date}/`]) {
          await gotoInSiteFont(page, `${prefix}${path}`)
          await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
          await enlarge(page)
          expect.soft(await sideways(page), `${prefix}${path}`).toBe(0)
          await openMenu(page)
          expect.soft(await sideways(page), `${prefix}${path}: menu open`).toBe(0)
          const box = await signOut.boundingBox()
          expect(box, `${prefix}${path}: sign out`).not.toBeNull()
          expect.soft(box?.x ?? -1, `${prefix}${path}: sign out`).toBeGreaterThanOrEqual(0)
          expect.soft((box?.x ?? 0) + (box?.width ?? 0)).toBeLessThanOrEqual(width)
        }
      })
    }
  }
}

for (const view of VIEWS) {
  test(`DS-60, BA-46: a doctor has no booking, cancel, edit or closing control; an assistant has them and no Admin section, ${view.name}`, async ({
    page,
  }) => {
    await page.setViewportSize(view.viewport)
    const b = await officeBooking()
    const main = page.getByRole('main')
    const controls = main
      .getByRole('link', { name: /^(Cancel|Edit|Enter a phone booking|Close this time)/ })
      .or(main.getByRole('button', { name: /^(Confirm|Close this time|Reopen)/ }))
    const admin = page.getByRole('navigation').getByRole('link', { name: 'Admin', exact: true })
    const row = visitRow(page, b.name)

    await signedIn(page, SEEDED.doctor, '/en')
    await page.goto(`/en/staff/day/${b.date}/`)
    await expect(row).toBeVisible()
    await openTimes(page)
    await expect(controls).toHaveCount(0)
    await expect(admin).toHaveCount(0)

    await page.context().clearCookies()
    await signedIn(page, SEEDED.assistant, '/en')
    await page.goto(`/en/staff/day/${b.date}/`)
    await expect(row).toBeVisible()
    // The day may be full, so the control looked for is the visit's own.
    await openVisitMenu(row)
    await expect(controls.filter({ visible: true }).first()).toBeVisible()
    await expect(row.getByRole('link', { name: 'Cancel' })).toBeVisible()
    await expect(admin).toHaveCount(0)

    await page.context().clearCookies()
    await signedIn(page, SEEDED.admin, '/en')
    await expect(admin).toBeVisible()
  })
}

test('cr-8-T14a: the English day list shows Gregorian dates and Latin digits', async ({ page }) => {
  const b = await officeBooking()
  await signedIn(page, SEEDED.assistant, '/en')
  await page.goto(`/en/staff/day/${b.date}/`)
  const main = page.getByRole('main')
  await expect(visitRow(page, b.name)).toBeVisible()
  // The visit's own month and year, named as the Gregorian calendar names them.
  const month = new Intl.DateTimeFormat('en-GB', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(`${b.date}T12:00:00Z`))
  await expect(main.getByRole('heading', { level: 1 })).toContainText(month)
  expect(await main.innerText()).not.toMatch(/[۰-۹]/)
})

for (const path of [...PAGES, '/staff/bookings/{id}/edit/', '/staff/bookings/{id}/cancel/']) {
  test(`BA-44, DS-58, cr-8-sit2-functional-4: ${path} warns before the 2 hour idle limit and offers to continue`, async ({
    page,
  }) => {
    const b = await officeBooking()
    await page.clock.install()
    await signedIn(page, SEEDED.assistant, '/en')
    await page.goto(`/en${path.replace('{id}', String(b.id))}`)
    await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible()
    const dialog = page.getByRole('alertdialog').filter({ hasText: /sign(ed)? ?out/i })
    await expect(dialog).toBeHidden()
    await page.clock.fastForward('01:58:30')
    await expect(dialog).toBeVisible()
    await dialog.locator('[data-stay]').click()
    await expect(dialog).toBeHidden()
  })
}

test('DS-52: a new staff login’s name does not widen a staff page at 200% text', async ({
  page,
}) => {
  const staff = await newStaff('assistant')
  await page.setViewportSize({ width: 320, height: 800 })
  await uiSignIn(page, staff.email, staff.password, '/en')
  await expect(page).toHaveURL(/\/en\/staff\/$/)
  await page.goto('/en/staff/day/')
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
  await enlarge(page)
  expect(await sideways(page)).toBe(0)
  await staff.actor.close()
})
