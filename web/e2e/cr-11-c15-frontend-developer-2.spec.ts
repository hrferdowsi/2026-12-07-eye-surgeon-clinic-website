// Bugs cr-11-sit7-accessibility-2 (the staff pages) and cr-11-sit8-accessibility-2: what has the focus
// on the page that answers a send, with the script off and on, in Chromium's engine and Safari's.
import { chromium, expect, test, webkit, type Browser, type Page } from '@playwright/test'
import { existsSync } from 'node:fs'
import { baseUrl } from './support/env.js'

const LANGS = ['fa', 'en'] as const
const ENGINES = { chromium, webkit }
const NAMES = (['chromium', 'webkit'] as const).filter((n) =>
  existsSync(ENGINES[n].executablePath()),
)
const gallery = (lang: (typeof LANGS)[number], id: string) =>
  `${baseUrl('sample')}${lang === 'fa' ? '' : '/en'}/_gallery/${id}/`

/** Gallery pages that answer a send, and what has the focus on them. */
const LANDS: [string, string][] = [
  ['admin-erase-refused', '.errsum'],
  ['admin-sealed-record-refused', '.errsum'],
  ['record-details-invalid', '.errsum'],
  ['record-details-admin-refused', '.errsum'],
  ['record-new-errors', '.errsum'],
  ['record-visits-refused', '.errsum'],
  ['admin-new-user-refused', '.errsum'],
  // The message above the summary comes first, as with the script.
  ['portal-staff-booking-taken', '.notice[role=alert]'],
  // No summary: the first wrong field (DS-169).
  ['message-new-refused', '#mn-to'],
  // The answer to "Show".
  ['admin-requests-filter-erase', 'p[role=status]'],
  ['admin-requests-filtered-none', 'p[role=status]'],
]

const visit = async (page: Page, url: string) => {
  await page.goto('about:blank')
  expect((await page.goto(url))?.status(), url).toBe(200)
}

for (const name of NAMES) {
  test.describe(name, () => {
    let browser: Browser
    test.beforeAll(async () => {
      browser = await ENGINES[name].launch()
    })
    test.afterAll(() => browser.close())

    for (const lang of LANGS)
      test(`without the script the answer to a send has the focus and is on the screen (${lang})`, async () => {
        const context = await browser.newContext({
          javaScriptEnabled: false,
          viewport: { width: 360, height: 640 },
        })
        const page = await context.newPage()
        for (const [id, target] of LANDS)
          // The address of a sent form ends in #done, and a refused page has no such element.
          for (const hash of ['', '#done']) {
            await visit(page, gallery(lang, id) + hash)
            const at = page.locator(`main ${target}:focus`)
            await expect(at, `${id}${hash}`).toHaveCount(1)
            // The browser gives the focus as soon as it has read the element. On a busy machine that is
            // before the rest of the page is there to scroll to, and it lands lower, once in some
            // hundred loads below the edge: the place, not the focus, may be looked at again.
            await expect(async () => {
              if (!(await at.isVisible())) throw new Error('no focus')
              await expect(at)
                .toBeInViewport({ timeout: 1000 })
                .catch(async (e: unknown) => {
                  await visit(page, gallery(lang, id) + hash)
                  throw e
                })
            }, `${id}${hash}`).toPass({ timeout: 20_000 })
          }
        await context.close()
      })

    for (const lang of LANGS)
      test(`with the script the same thing has the focus, given once (${lang})`, async () => {
        const context = await browser.newContext({ serviceWorkers: 'block' })
        const page = await context.newPage()
        await page.addInitScript(() => {
          document.addEventListener('focusin', () => {
            const root = document.documentElement
            root.dataset.focused = String(Number(root.dataset.focused ?? 0) + 1)
          })
        })
        for (const [id, target] of LANDS) {
          await visit(page, gallery(lang, id))
          // The delete question opens as a dialog, outside the page's main part, and takes the focus along.
          const dialog = await page.locator('dialog[open]').count()
          const at = page.locator(`${dialog === 0 ? 'main' : 'dialog[open]'} ${target}:focus`)
          await expect(at, id).toHaveCount(1)
          if (dialog !== 0) continue
          await page.evaluate(
            () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))),
          )
          expect(await page.locator('html').getAttribute('data-focused'), id).toBe('1')
        }
        await context.close()
      })
  })
}
