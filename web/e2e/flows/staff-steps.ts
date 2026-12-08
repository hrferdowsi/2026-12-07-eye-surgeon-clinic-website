// What a staff member does on the real staff pages (W11), and the seeded rows the tests act on.
import { paths } from '@clinic/shared'
import { NAMES } from '@clinic/shared/fixtures'
import type { Page } from '@playwright/test'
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
  await page.locator('main form button[type="submit"]').click()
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
