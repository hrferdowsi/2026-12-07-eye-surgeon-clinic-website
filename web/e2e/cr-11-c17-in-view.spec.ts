// (build cycle 17) What the reader needs next is on the screen: the focused control after a staff action
// (bug cr-11-sit9-accessibility-4), the message that there is no connection (bug
// cr-11-sit10-accessibility-2-1), the open section in a record's row of tabs (DS-204, bug
// cr-11-sit7-mobile-3). In both engines where they are installed: two of the three were WebKit's alone.
import { existsSync } from 'node:fs'
import { expect, test, webkit, type Page } from '@playwright/test'
import { baseUrl } from './support/env.js'

const ENGINES = existsSync(webkit.executablePath())
  ? (['chromium', 'webkit'] as const)
  : (['chromium'] as const)
const LANGS = ['fa', 'en'] as const
const gallery = (lang: string, id: string) =>
  `${baseUrl('sample')}${lang === 'fa' ? '' : '/en'}/_gallery/${id}/`

/** The reader's text size, there before the page's own scripts run. */
const textSize = (page: Page, percent: number) =>
  page.addInitScript((x) => {
    document.addEventListener('readystatechange', () => {
      document.documentElement.style.fontSize = `${String(x)}%`
    })
  }, percent)

/** The open section and its row, by their edges. */
const tabs = (page: Page) =>
  page.evaluate(() => {
    const tab = document.querySelector('.tabs--rec [aria-current]')
    const row = tab?.parentElement
    if (!tab || !row) throw new Error('no row of sections')
    const [t, r] = [tab.getBoundingClientRect(), row.getBoundingClientRect()]
    const beside = (el: Element | null) => {
      if (!el) return 0
      const b = el.getBoundingClientRect()
      return Math.min(b.right, r.right) - Math.max(b.left, r.left)
    }
    return {
      whole: t.left >= r.left - 1 && t.right <= r.right + 1,
      neighbour: Math.max(beside(tab.previousElementSibling), beside(tab.nextElementSibling)),
      room: r.width - t.width,
      start: document.dir === 'rtl' ? r.right - t.right : t.left - r.left,
      row: row.scrollLeft,
      page: scrollY,
      focus: document.activeElement?.tagName,
    }
  })

for (const engine of ENGINES) {
  const each = (
    name: string,
    body: (page: Page) => Promise<void>,
    options: { javaScriptEnabled?: boolean } = {},
  ) => {
    test(`${name} (${engine})`, async ({ playwright }) => {
      test.slow()
      const browser = await playwright[engine].launch()
      try {
        await body(await browser.newPage({ locale: 'fa', reducedMotion: 'reduce', ...options }))
      } finally {
        await browser.close()
      }
    })
  }

  for (const lang of LANGS)
    for (const percent of [100, 200]) {
      each(
        `DS-204: the open section of a record is whole in its row (${lang}, ${String(percent)}%)`,
        async (page) => {
          await textSize(page, percent)
          for (const [width, height] of [
            [320, 568],
            [360, 640],
          ] as const) {
            await page.setViewportSize({ width, height })
            for (const id of [
              'details',
              'care',
              'private',
              'messages',
              'links',
              'visits',
              'path',
            ]) {
              await page.goto(gallery(lang, `record-${id}`))
              await page.evaluate(() => document.fonts.ready.then(() => 0))
              const what = `${id} ${String(width)}`
              const at = await tabs(page)
              // A name wider than the row itself (some at 200%) shows its beginning.
              if (at.room >= 0) expect.soft(at.whole, what).toBe(true)
              else expect.soft(Math.abs(at.start), what).toBeLessThanOrEqual(1)
              if (at.room >= 24) expect.soft(at.neighbour, what).toBeGreaterThanOrEqual(16)
              expect.soft(at.page, what).toBe(0)
              expect.soft(at.focus, what).toBe('BODY')
            }
          }
        },
      )
      each(
        `bug cr-11-sit9-accessibility-4: after "link to this record" the focused control is in the window, under the notice (${lang}, ${String(percent)}%)`,
        async (page) => {
          await textSize(page, percent)
          for (const [width, height] of [
            [320, 568],
            [360, 640],
          ] as const) {
            await page.setViewportSize({ width, height })
            await page.goto(gallery(lang, 'portal-staff-visits-match'))
            const notice = 'The visit is linked to the record. '.repeat(4)
            const list = (await page.content()).replace(
              /<main[^>]*>/,
              `$&<div class="notice" role="status"><p>${notice}</p></div>`,
            )
            await page.route('**/link/', (route) =>
              route.fulfill({ status: 200, contentType: 'text/html', body: list }),
            )
            const row = page.locator('li.visit').nth(1)
            await row.locator('.more > summary:visible, .v__sum:visible').click()
            const button = row.locator('form[action$="/link/"] button:visible').last()
            await button.focus()
            await page.keyboard.press('Enter')
            await expect(page.locator('main [role=status]').first()).toContainText('is linked')
            await page.waitForTimeout(200)
            await expect(page.locator('li.visit').nth(1).locator(':focus')).toHaveCount(1)
            await expect(page.locator(':focus'), String(width)).toBeInViewport({ ratio: 1 })
            await page.unrouteAll()
          }
        },
      )
    }

  each(
    'DS-204, without script: the row starts at its beginning, the heading is there',
    async (page) => {
      for (const lang of LANGS) {
        await page.setViewportSize({ width: 360, height: 640 })
        await page.goto(gallery(lang, 'record-visits'))
        expect((await tabs(page)).row).toBe(0)
        await expect(page.locator('main h2').first()).toBeAttached()
      }
    },
    { javaScriptEnabled: false },
  )

  each(
    'bug cr-11-sit10-accessibility-2-1: "send" with no connection leaves the message on the screen',
    async (page) => {
      for (const lang of LANGS)
        for (const width of [360, 1280]) {
          await page.setViewportSize({ width, height: 640 })
          await page.goto(gallery(lang, 'portal-patient-record'))
          await page.locator('main textarea').last().fill('Test message')
          await page.context().setOffline(true)
          const button = page.locator('main form:has(textarea) button[type=submit]').last()
          await button.evaluate((el) => {
            el.scrollIntoView({ block: 'center', behavior: 'instant' })
          })
          await button.click()
          const said = page.locator('[data-js-notice]')
          await expect(said).toBeFocused()
          await page.waitForTimeout(300)
          await expect(said, `${lang} ${String(width)}`).toBeInViewport({ ratio: 1 })
          await expect(page.locator('main textarea').last()).toHaveValue('Test message')
          await page.context().setOffline(false)
        }
    },
  )
}
