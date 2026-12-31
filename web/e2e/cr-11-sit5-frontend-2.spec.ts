// (cr-11, sit round 5) In a browser, from the gallery: the office's number is on one line on the
// patient's pages (mobile-2-3, -2-4), and where the focus lands after a search on "Act as a user"
// that finds nobody (accessibility-2-1) and after "Restore the record" (accessibility-1).
// The bugs of the numbers were found in Safari's engine too: `--browser=webkit` runs this file there.
import { expect, test, type Page } from '@playwright/test'
import { portalPaths } from '@clinic/shared'
import { baseUrl } from './support/env.js'
import { checkPage, reachingPast, settle } from './support/page-check.js'

const LANGS = ['fa', 'en'] as const
type L = (typeof LANGS)[number]
const path = (lang: L, id: string) => `${lang === 'fa' ? '' : '/en'}/_gallery/${id}/`
const gallery = (lang: L, id: string) => `${baseUrl('sample')}${path(lang, id)}`

/** The columns of the cards change with the width, so every 20 px and not the usual devices only. */
const WIDTHS = Array.from({ length: 49 }, (_, i) => 320 + i * 20)

/** The server's answer to a send, by way of the page it redirects to (WebKit cannot be given a 303). */
const answers = (page: Page, address: string, to: string) =>
  page.route(address, (route) =>
    route.fulfill({
      contentType: 'text/html',
      body: `<meta http-equiv="refresh" content="0;url=${to}">`,
    }),
  )

const NUMBER = 'main a[href^="tel:"] bdi'
/** The office's numbers that are drawn on more than one line. */
const broken = (page: Page) =>
  page.locator(NUMBER).evaluateAll((all) =>
    all.flatMap((bdi) => {
      const range = document.createRange()
      range.selectNodeContents(bdi)
      const tops = [...range.getClientRects()].filter((r) => r.width > 0).map((r) => r.top)
      return Math.max(...tops) - Math.min(...tops) > 4 ? [bdi.textContent] : []
    }),
  )

/** Every page at 100% and 200% text and every width: the numbers on two lines, and what reaches past
 *  the page. `from` is the first width that is asked for at 200%. */
async function problems(
  page: Page,
  ids: readonly string[],
  from: Record<L, number>,
): Promise<string[]> {
  const bad: string[] = []
  for (const lang of LANGS)
    for (const id of ids)
      for (const size of [100, 200]) {
        await page.goto(gallery(lang, `portal-patient-${id}`))
        await page.evaluate((s) => {
          document.documentElement.style.fontSize = `${String(s)}%`
        }, size)
        await settle(page)
        await expect(page.locator(NUMBER).first()).toBeVisible()
        for (const width of WIDTHS.filter((w) => size === 100 || w >= from[lang])) {
          await page.setViewportSize({ width, height: 800 })
          for (const b of [...(await broken(page)), ...(await reachingPast(page))])
            bad.push(`${lang} ${id} ${String(width)} ${String(size)}%: ${b}`)
        }
      }
  return bad
}

test('bug cr-11-sit5-mobile-2-3: the number is on one line on "booked" and where booking is off, also at 200% text', async ({
  page,
}) => {
  test.slow()
  const ids = ['book-done-must-change', 'book-off', 'book-off-sent', 'visits-off']
  expect(await problems(page, ids, { fa: 320, en: 320 })).toEqual([])
})

test('bug cr-11-sit5-mobile-2-4: the number is on one line on the home while booking is off, on every phone and tablet', async ({
  page,
}) => {
  test.slow()
  // At 200% text the card, the check-up line and the call button of a narrow phone are shorter than
  // the number: change request c12-frontend-developer-2-home-number has the rules for them.
  expect(await problems(page, ['home-off'], { fa: 360, en: 400 })).toEqual([])
})

for (const lang of LANGS) {
  test(`bug cr-11-sit5-accessibility-2-1 (${lang}): a search that finds nobody lands on its answer`, async ({
    page,
  }) => {
    await answers(page, `**${portalPaths.admin.act(lang)}`, path(lang, 'admin-act-none'))
    await page.goto(gallery(lang, 'admin-act'))
    await page.locator('#af-q').fill('zzqx')
    await page.locator('form[role=search] button[type=submit]').press('Enter')
    await page.waitForURL(`**${path(lang, 'admin-act-none')}`)
    const answer = page.locator('main .notice[role=status]')
    await expect(answer).toBeFocused()
    await expect(answer).toBeInViewport()
  })

  test(`bug cr-11-sit5-accessibility-1 (${lang}): "Restore the record" lands on the notice of the restored record`, async ({
    page,
  }) => {
    await answers(page, '**/restore/', path(lang, 'record-details-restored'))
    await page.goto(gallery(lang, 'record-details-admin-archived'))
    await page.locator('form[action*="/restore/"] button').press('Enter')
    await page.waitForURL(`**${path(lang, 'record-details-restored')}`)
    // One notice, and it has the focus.
    const notice = page.locator('main .notice--ok[role=status]')
    await expect(notice).toHaveCount(1)
    await expect(notice).toBeFocused()
    await expect(notice).toBeInViewport()
  })

  for (const id of ['portal-patient-home-off', 'admin-act-none', 'record-details-restored'])
    test(`standards 13h: the page checks pass (${lang}, ${id})`, async ({ browser }) => {
      expect(await checkPage(browser, gallery(lang, id))).toEqual([])
    })
}
