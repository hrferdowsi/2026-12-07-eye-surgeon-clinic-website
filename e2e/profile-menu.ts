// (cr-11-T37, DS-120) "Change password" and "Sign out" are rows of the profile menu at the end of
// the bar: a native details, so it also opens without script. Its rows are not in the
// accessibility tree while it is closed, so open it before looking for one, or for its absence.
import type { Page } from '@playwright/test'

const menuSummary = (page: Page) =>
  page
    .getByRole('banner')
    .locator('summary')
    .filter({ hasText: /Account menu:|منوی حساب:/ })

export async function openMenu(page: Page) {
  await menuSummary(page).click()
}

export async function signOutFromMenu(page: Page, name: 'Sign out' | 'خروج') {
  await openMenu(page)
  await page.getByRole('banner').getByRole('button', { name, exact: true }).click()
}
