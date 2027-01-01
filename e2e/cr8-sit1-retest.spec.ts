// The cr-8 SIT round 1 accessibility bugs, checked on the product as the Worker serves it, at a
// phone width (design-spec "Accessibility"; WCAG 1.4.4, 1.4.10, 2.4.3, 3.3.1). web/'s own tests
// check the same fixes on the gallery pages.
import { expect, test, type Page } from '@playwright/test'
import {
  anyTime,
  mayTake,
  BASE,
  SEEDED,
  SEED_PASSWORD,
  clientAddress,
  guestBooking,
  mobile,
  sideways,
  uiSignIn,
  word,
} from './cr8-support.js'
import { fillName } from './names.js'
import { openTimes, openVisitMenu, visitRow } from './portal-page.js'
import { gotoInSiteFont } from './site-font.js'

test.use({ baseURL: BASE, locale: 'fa', viewport: { width: 360, height: 740 } })
test.beforeEach(async ({ page }) => {
  await page.setExtraHTTPHeaders({ 'X-Forwarded-For': clientAddress() })
})

async function enlarge(page: Page) {
  await page.evaluate(() => {
    document.documentElement.style.fontSize = '200%'
    return document.fonts.ready
  })
}

async function staffDay(page: Page, date: string) {
  await uiSignIn(page, SEEDED.assistant, SEED_PASSWORD)
  await expect(page).toHaveURL(/\/staff\/$/)
  await gotoInSiteFont(page, `/staff/day/${date}/`)
}

test('cr-8-sit1-accessibility-1: the staff cancel dialog opens with focus on its first choice', async ({
  page,
}) => {
  const b = await guestBooking()
  await staffDay(page, b.date)
  const opener = (await openVisitMenu(visitRow(page, b.name))).getByRole('link', { name: 'لغو' })
  await opener.focus()
  await page.keyboard.press('Enter')
  const dialog = page.getByRole('alertdialog')
  await expect(dialog).toBeVisible()
  await expect(dialog.getByRole('radio').first()).toBeFocused()
})

test('cr-8-sit1-accessibility-2: a refused staff form opens with focus on its error summary', async ({
  page,
}) => {
  const b = await guestBooking()
  await staffDay(page, b.date)
  await openTimes(page)
  await page.getByRole('link', { name: 'ثبت نوبت تلفنی' }).first().click()
  await fillName(page, `Sample ${word()}`)
  await page.locator('#n-tel').fill('12')
  await page.locator('#n-reason').selectOption({ index: 1 })
  await page.getByRole('group', { name: 'این نوبت برای کودک است؟' }).getByLabel('خیر').check()
  await page.getByRole('button', { name: /ثبت نوبت/ }).click()
  await expect(page.getByRole('alert')).toBeFocused()
})

for (const width of [320, 360]) {
  test(`cr-8-sit1-accessibility-3: at ${String(width)} px with text at 200% the staff day list does not scroll sideways`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 800 })
    const b = await guestBooking()
    await staffDay(page, b.date)
    await enlarge(page)
    await expect(visitRow(page, b.name)).toBeVisible()
    expect(await sideways(page)).toBe(0)
  })

  test(`cr-8-sit1-accessibility-4, 5, 7: at ${String(width)} px with text at 200% the about page, the not-found page and English reading pages do not scroll sideways`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 800 })
    const paths = ['', '/en', '/ar', '/tg'].flatMap((p) => [`${p}/about/`, `${p}/nothing-here/`])
    paths.push('/en/orbit/thyroid-eye-disease/', '/en/tear-ducts/adults/')
    paths.push('/en/articles/office-visit/')
    for (const path of paths) {
      await page.goto(path)
      await enlarge(page)
      expect(await sideways(page), path).toBe(0)
    }
  })
}

test('cr-8-sit1-accessibility-6: the booking confirmation opens with focus on its heading', async ({
  page,
}) => {
  // Another spec may take the same time first: then choose again from a fresh page.
  for (let attempt = 0; attempt < 6; attempt += 1) {
    await page.goto('/booking/')
    const form = page.locator('[data-form-region="booking"]')
    // Other specs' bookings can fill the first week (seen in a full run): page on to a free time.
    const free = page.locator('label.slot:visible:has(input:enabled)')
    const shown = () =>
      free.evaluateAll((all) => all.map((l) => l.querySelector('input')?.value ?? ''))
    let values = await shown()
    while (!values.some(mayTake)) {
      await page.locator('[data-pager="next"]:visible').click()
      values = await shown()
    }
    await free.nth(values.indexOf(anyTime(values))).click()
    const next = page.locator('[data-continue]')
    if (await next.isVisible()) await next.click()
    await fillName(form, `Sample ${word()}`)
    await form.locator('input[name="tel"]').fill(mobile())
    await form.locator('input[name="child"][value="no"]').check()
    await form.locator('input[name="reason"][value="orbit"]').check()
    await form.locator('input[name="consent"]').check()
    const sent = page.waitForResponse(
      (r) => r.request().method() === 'POST' && new URL(r.url()).pathname === '/booking/',
    )
    await form.locator('button[type="submit"]').click()
    if ((await sent).status() !== 409) break
  }
  await expect(page).toHaveURL(/\/booking\/done\//)
  await expect(page.getByRole('heading', { level: 1 })).toBeFocused()
})
