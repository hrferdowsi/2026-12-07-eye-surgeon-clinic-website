// (cr-11-T52) The page helpers of the portal's header and of the visits list, in one file.
//
// The header (cr-11-T37, DS-120): "Change password", the other language and "Sign out" are rows of
// the profile menu at the end of the bar, a native details, so it also opens without script. Its
// rows are not in the accessibility tree while it is closed: open it before looking for one, or for
// its absence.
//
// The visits list (cr-11-T39, T72; R100, DS-115): a booking is in the page twice inside one list
// item, a line from 64rem and below it a row that opens; the style sheet shows one of them. A
// locator over the list item reads both, so a test could pass or fail on the hidden one. visitRow()
// therefore answers with the drawing that is shown. The free times that follow one another are one
// fold, and all but a visit's next step is in the row's menu. These are the only lines of the suite
// that know the list's classes.
import { expect, type Locator, type Page } from '@playwright/test'

export const profileMenu = (page: Page) =>
  page
    .getByRole('banner')
    .locator('summary')
    .filter({ hasText: /Account menu:|منوی حساب:/ })

export async function openMenu(page: Page) {
  await profileMenu(page).click()
}

export async function signOutFromMenu(page: Page, name: 'Sign out' | 'خروج') {
  await openMenu(page)
  await page.getByRole('banner').getByRole('button', { name, exact: true }).click()
}

async function press(summary: Locator) {
  if (!(await summary.evaluate((s) => (s.parentElement as HTMLDetailsElement).open)))
    await summary.click()
}

/** The shown drawing of each booking, and each free or closed time. */
export const visitRows = (page: Page) =>
  page.locator('li.visit > .v, li.v--free').filter({ visible: true })

export const visitRow = (page: Page, text: string | RegExp) =>
  visitRows(page).filter({ hasText: text })

/** Opens every fold of free times, so that each time and its controls can be reached. */
export async function openTimes(page: Page) {
  for (const fold of await page.locator('summary.vfold').all()) await press(fold)
}

/** Opens a visit's row where the page draws the narrow one. */
export async function openVisit(row: Locator) {
  await expect(row).toBeVisible()
  const summary = row.locator('summary.v__sum')
  if (await summary.isVisible()) await press(summary)
}

/** Opens a visit's menu, at any width, and gives the row back: `(await openVisitMenu(r)).getBy…`. */
export async function openVisitMenu(row: Locator) {
  await openVisit(row)
  await press(row.locator('details.vmenu > summary').filter({ visible: true }))
  return row
}
