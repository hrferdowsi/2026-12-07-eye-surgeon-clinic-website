// What a staff member does on the real staff pages (W11), and the seeded rows the tests act on.
import { paths } from '@clinic/shared'
import { NAMES } from '@clinic/shared/fixtures'
import type { Locator, Page } from '@playwright/test'
import { expect, type Product } from './product.js'

export const STAFF_USER = 'office'
/** Names the `staff` seed writes; none may show to a visitor who is not signed in. */
export const SEEDED_NAMES = [NAMES.fa, NAMES.fa2, NAMES.en] as const

export function passwordOf(product: Product): string {
  if (product.password === null) throw new Error('the staff seed printed no password')
  return product.password
}

export async function signIn(
  page: Page,
  product: Product,
  pass = passwordOf(product),
): Promise<void> {
  await page.goto(`${product.url}${paths.staff.signIn()}`)
  await page.locator('#s-user').fill(STAFF_USER)
  await page.locator('#s-pass').fill(pass)
  await submitAndLand(page, page.locator('main form button[type="submit"]'))
}

/**
 * Clicks a control whose form navigates the page, and returns once the page it lands on has
 * loaded. A plain form navigates on submit; a staff action posts with fetch and then calls
 * `location.assign`, so the navigation starts some time after the click returns. A `goto` sent in
 * that gap is aborted by it (net::ERR_ABORTED). Waits for the main frame to commit a new document
 * rather than for a URL, because an action may land on the address it was sent from.
 */
export async function submitAndLand(page: Page, control: Locator): Promise<void> {
  // A row action shows its answer in place, a full form moves on (bug cr-8-sit5-accessibility-3):
  // wait for the POST's answer and every request it leads to.
  const answered = page.waitForResponse((r) => r.request().method() === 'POST')
  await control.click()
  await answered
  await page.waitForLoadState('networkidle')
}

/** "YYYY-MM-DDTHH:mm" of a slot value to the staff day path and its "HH:mm". */
export function slotParts(value: string): { date: string; time: string } {
  const [date = '', time = ''] = value.split('T')
  return { date, time }
}

/** The day list's row of a free time, by its Tehran "HH:mm" (its close form carries `from`). */
export const freeRow = (page: Page, time: string) =>
  page.locator('li.row--free', { has: page.locator(`input[name="from"][value="${time}"]`) })

export async function expectSignInOnly(page: Page): Promise<void> {
  await expect(page).toHaveURL(/\/staff\/sign-in\/$/)
  const main = await page.locator('body').innerText()
  for (const name of SEEDED_NAMES) expect(main).not.toContain(name)
  await expect(page.locator('a[href^="tel:"]')).toHaveCount(0)
}
