// cr-11-T120 (R20f; BA-150, DS-162, DS-175) in a browser: any week of the calendar in two presses,
// by keyboard, with the script and without it.
import type { Lang } from '@clinic/shared'
import { expect, test } from '@playwright/test'
import { dict } from '../dist/i18n/index.js'
import { baseUrl } from './support/env.js'

const LANGS = ['fa', 'en', 'ar', 'tg'] as const
const at = (lang: Lang, id = 'booking') =>
  `${baseUrl('sample')}${lang === 'fa' ? '' : `/${lang}`}/_gallery/${id}/`

for (const script of [true, false])
  for (const lang of LANGS)
    test(`BA-150: two presses to the last week, by keyboard, focus at its heading (${lang}, script ${script ? 'on' : 'off'})`, async ({
      browser,
    }) => {
      const context = await browser.newContext({
        javaScriptEnabled: script,
        viewport: { width: 360, height: 640 },
      })
      const page = await context.newPage()
      const requests: string[] = []
      await page.goto(at(lang))
      // A font may still be on its way when the page has loaded; it is not a request of the jump.
      await page.evaluate(() => document.fonts.ready)
      page.on('request', (r) => requests.push(r.url()))
      const button = page.locator('.weeks > summary')
      await expect(button).toHaveText(dict(lang).forms.booking.far.open)
      expect((await button.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(44)
      await button.focus()
      await page.keyboard.press('Enter')
      const last = page.locator('.weeks__days a').last()
      await expect(last).toBeVisible()
      const id = ((await last.getAttribute('href')) ?? '').slice(1)
      await last.focus()
      await page.keyboard.press('Enter')
      const heading = page.locator(`#${id}`)
      await expect(heading).toBeFocused()
      await expect(heading).toBeInViewport()
      const block = page.locator('.week-block').filter({ has: heading })
      await expect(block.locator('input[name=slot]').first()).toBeVisible()
      if (script) {
        await expect(page.locator('.week-block:visible')).toHaveCount(1)
        // The control came along, closed, and says which week is on screen.
        await expect(block.locator('.weeks')).not.toHaveAttribute('open')
        await block.locator('.weeks > summary').click()
        await expect(page.locator('.weeks__wk[aria-current="true"]')).toHaveCount(1)
        await expect(page.locator('.weeks__wk').last()).toHaveAttribute('aria-current', 'true')
      }
      expect(requests).toEqual([])
      await context.close()
    })

for (const lang of LANGS)
  for (const width of [320, 360, 1280])
    test(`DS-162: six weeks or more under headings, days 44 px, full and closed dashed and not links, nothing sideways (${lang}, ${String(width)} px)`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 800 })
      await page.goto(at(lang))
      await page.locator('.weeks > summary').click()
      const t = dict(lang).forms.booking
      const lists = page.locator('.weeks__list > li')
      expect(await lists.count()).toBeGreaterThanOrEqual(6)
      await expect(page.locator('.weeks__wk')).toHaveCount(await lists.count())
      expect(await page.locator('.weeks__days a').count()).toBeGreaterThanOrEqual(8)
      const days = await page.locator('.weeks__days :is(a, .wk)').evaluateAll((els) =>
        els.map((el) => ({
          link: el.tagName === 'A',
          tall: el.getBoundingClientRect().height >= 44,
          fits: el.scrollWidth <= el.clientWidth,
          dashed: getComputedStyle(el).borderTopStyle === 'dashed',
          words: el.querySelector('small')?.textContent ?? '',
        })),
      )
      expect(days.every((d) => d.tall && d.fits && d.dashed !== d.link)).toBe(true)
      const no = days.filter((d) => !d.link).map((d) => d.words)
      expect(no).toContain(t.noneFree)
      expect(no.some((w) => w.startsWith(t.closed) && w.includes(t.closedLine))).toBe(true)
      const end = page.locator('.weeks__end')
      await expect(end).toBeVisible()
      const wide = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      )
      expect(wide).toBeLessThanOrEqual(0)
    })

test('DS-162: Escape closes the list with focus on its button; the pager and the next free time work as before', async ({
  page,
}) => {
  await page.goto(at('fa'))
  const button = page.locator('.weeks > summary')
  await button.focus()
  await page.keyboard.press('Enter')
  await page.keyboard.press('Tab')
  await expect(page.locator('.weeks__days a').first()).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(page.locator('.weeks')).not.toHaveAttribute('open')
  await expect(button).toBeFocused()
  // (cr-11-T160) Taking the focus by script leaves the button in the Tab order.
  expect(await button.evaluate((el) => el.tabIndex)).toBe(0)
  await page.locator('[data-week="0"] [data-pager=next]').click()
  await expect(page.locator('#week-2-h')).toBeFocused()
  await expect(page.locator('[data-week="1"] .weeks')).toHaveCount(1)
  await page.locator('[data-week="1"] [data-pager=prev]').click()
  await expect(page.locator('#week-1-h')).toBeFocused()
  await page.locator('[data-choose]').click()
  await expect(page.locator('#details-h')).toBeFocused()
})

test('no field of the page is a date input (DS-162)', async ({ page }) => {
  await page.goto(at('en'))
  await expect(page.locator('input[type=date]')).toHaveCount(0)
})
