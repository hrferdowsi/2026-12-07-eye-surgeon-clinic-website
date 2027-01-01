// (cr-11, cycle 11) The staff's lists in a browser, from the gallery: the focus after a row action is
// on screen (bug cr-11-sit3-accessibility-2-2), the visit of a deleted record (openapi 1.27.11,
// Q11 c), and a name in Latin letters on a Persian page.
import AxeBuilder from '@axe-core/playwright'
import type { CoreLang } from '@clinic/shared'
import { expect, test } from '@playwright/test'
import { baseUrl } from './support/env.js'
import { WCAG_TAGS, reachingPast } from './support/page-check.js'

const LANGS = ['fa', 'en'] as const
const gallery = (lang: CoreLang, id: string) =>
  `${baseUrl('sample')}${lang === 'fa' ? '' : '/en'}/_gallery/${id}/`

for (const lang of LANGS)
  for (const [width, height] of [
    [1280, 500],
    [360, 640],
  ] as const)
    test(`bug cr-11-sit3-accessibility-2-2 (WCAG 2.4.7): after "link to this record" the focused control is in the window (${lang}, ${String(width)} px)`, async ({
      page,
    }) => {
      const url = gallery(lang, 'portal-staff-visits-match')
      await page.emulateMedia({ reducedMotion: 'reduce' })
      await page.setViewportSize({ width, height })
      for (const nth of [1, 3]) {
        await page.goto(url)
        // The answer to the press: this list again.
        const list = await page.content()
        await page.route('**/link/', (route) =>
          route.fulfill({ status: 200, contentType: 'text/html', body: list }),
        )
        const row = page.locator('li.visit').nth(nth)
        await row.locator('.more > summary:visible, .v__sum:visible').click()
        const button = row.locator('form[action$="/link/"] button:visible').last()
        await button.focus()
        await button.evaluate((el) => {
          scrollBy({ top: el.getBoundingClientRect().top - 10, behavior: 'instant' })
        })
        await row.evaluate((el) => {
          el.setAttribute('data-old', '')
        })
        await page.keyboard.press('Enter')
        await expect(page.locator('[data-old]')).toHaveCount(0)
        await expect(page.locator('li.visit').nth(nth).locator(':focus')).toHaveCount(1)
        await expect(page.locator(':focus')).toBeInViewport({ ratio: 1 })
        await page.unrouteAll()
      }
    })

for (const lang of LANGS)
  for (const who of ['portal-staff', 'portal-doctor'])
    test(`openapi 1.27.11, Q11 c: the visit of a deleted record fits, stands in the columns of the others and is no Tab stop (${lang}, ${who})`, async ({
      page,
    }) => {
      await page.emulateMedia({ reducedMotion: 'reduce' })
      for (const [width, size] of [
        [320, '100%'],
        [320, '200%'],
        [360, '100%'],
        [768, '100%'],
        [1024, '100%'],
        [1280, '100%'],
      ] as const) {
        await page.setViewportSize({ width, height: 800 })
        await page.goto(gallery(lang, `${who}-visits-closed`))
        await page.evaluate((x) => {
          document.documentElement.style.fontSize = x
        }, size)
        const at = `${String(width)} ${size}`
        expect(await reachingPast(page), at).toEqual([])
        const closed = page.locator('li.visit:has(.v--closed)')
        await expect(closed).toHaveCount(5)
        await expect(page.locator('.v--closed:visible')).toHaveCount(5)
        await expect(closed.locator('a, button, summary, input, select')).toHaveCount(0)
        if (size === '100%') {
          const axe = await new AxeBuilder({ page }).withTags(WCAG_TAGS).analyze()
          expect(
            axe.violations.map((x) => x.id),
            at,
          ).toEqual([])
        }
        if (width < 1024) continue
        const starts = (row: number) =>
          page
            .locator('li.visit')
            .nth(row)
            .locator('.v--wide')
            .evaluate((v) =>
              ['.v__time', '.v__status', '.v__with'].map((c) => {
                const box = v.querySelector(c)?.getBoundingClientRect()
                const rtl = document.documentElement.dir === 'rtl'
                return Math.round((rtl ? box?.right : box?.left) ?? -1)
              }),
            )
        expect(await starts(1), at).toEqual(await starts(0))
      }
    })

test('a record’s name in Latin letters stands at the start of its row on a Persian page', async ({
  page,
}) => {
  for (const id of ['link-again', 'link', 'record-similar'])
    for (const width of [320, 360, 768, 1280]) {
      await page.setViewportSize({ width, height: 800 })
      await page.goto(gallery('fa', id))
      await page.evaluate(() => document.fonts.ready)
      const names = page.locator('.row__name > .name-wrap')
      expect(await names.count(), id).toBeGreaterThan(0)
      const gaps = await names.evaluateAll((all) =>
        all.map((el) => {
          el.textContent = 'Sample Name'
          const words = document.createRange()
          words.selectNodeContents(el)
          const row = el.closest('.row__name')?.getBoundingClientRect()
          return Math.round((row?.right ?? 0) - words.getBoundingClientRect().right)
        }),
      )
      for (const gap of gaps) expect(gap, `${id} ${String(width)}`).toBeLessThanOrEqual(1)
    }
})
