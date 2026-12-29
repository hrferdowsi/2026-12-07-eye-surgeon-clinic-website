// (cr-11-T39, T72; R100, DS-115) The visits list. Each booking is drawn twice in its list item, and
// the page shows one of the two: a line from 64rem, below it a row that opens. The free times that
// follow one another are one fold, and all but a visit's next step is in the row's menu.
import { expect, type Locator, type Page } from '@playwright/test'

async function press(summary: Locator) {
  if (!(await summary.evaluate((s) => (s.parentElement as HTMLDetailsElement).open)))
    await summary.click()
}

/** The list's items that hold `text`: visits, and free or closed times, not the folds round them. */
export const visitRow = (page: Page, text: string) =>
  page
    .getByRole('listitem')
    .filter({ hasNot: page.locator('li') })
    .filter({ hasText: text })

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
