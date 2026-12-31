// (cr-11, sit round 5) The bugs of this round on the staff's days, in a browser, from the gallery:
// the times of another day by keyboard (accessibility-3-1), the way to the email on a record
// (functional-01), the select of calendars at 200% text (mobile-1), the hidden `was` (functional-2-02),
// a visit that did not take place without a record (functional-02), the closed office
// (functional-2-01), the focus after a correction and a cancel (accessibility-1).
// Three of them were faults in WebKit, which CI does not install for this folder:
//   npx playwright test cr-11-c12-frontend-developer --browser=webkit
import { expect, test, type Page } from '@playwright/test'
import { daysDict } from '../dist/i18n/days.js'
import { staffEn, staffFa } from '../dist/i18n/staff.js'
import { LANGS, plang, posts, type L } from './support/look-up.js'
import { axe, reachingPast, type Problems } from './support/page-check.js'

const at = (lang: L, id: string) => `${process.env.E2E_SAMPLE ?? ''}${plang(lang)}/_gallery/${id}/`
const words = (lang: L) => (lang === 'fa' ? staffFa : staffEn)

/** The focused element: the value of a time, else its tag and class. */
const active = (page: Page) =>
  page.evaluate(() => {
    const el = document.activeElement
    return el instanceof HTMLInputElement && el.name === 'slot'
      ? el.value
      : `${el?.tagName ?? ''}.${el?.className ?? ''}`
  })

for (const lang of LANGS)
  for (const javaScriptEnabled of [true, false])
    for (const id of ['portal-staff-booking-month-chosen', 'portal-staff-booking-month', 'move'])
      test(`bug cr-11-sit5-accessibility-3-1 (WCAG 2.1.1, BA-150, BA-158; ${lang}, ${id}, script ${javaScriptEnabled ? 'on' : 'off'}): with a time chosen, the keyboard reaches and chooses every time of every other day`, async ({
        browser,
        browserName,
      }) => {
        // Safari's own key for "every control"; a plain Tab leaves out links and radios.
        const tab = browserName === 'webkit' ? 'Alt+Tab' : 'Tab'
        const context = await browser.newContext({ javaScriptEnabled, serviceWorkers: 'block' })
        const page = await context.newPage()
        const sent = await posts(page, '**/staff/bookings/**')
        await page.goto(at(lang, id))
        const days = page.locator('.daypick details')
        const count = await days.count()
        expect(count).toBeGreaterThan(2)
        const checked = page.locator('input[name="slot"]:checked')
        const open = async (i: number) => {
          await days.nth(i).locator('summary').focus()
          if ((await days.nth(i).getAttribute('open')) === null) await page.keyboard.press('Enter')
          await expect(days.nth(i)).toHaveAttribute('open')
          await page.keyboard.press(tab)
          // A time, or the link that leads to the first.
          if ((await active(page)).startsWith('A.dp__times')) await page.keyboard.press('Enter')
          return days.nth(i).locator('input[name="slot"]').first().inputValue()
        }
        // Forwards, back to the first day, and forwards again: before and after the chosen one.
        for (const i of [...Array(count).keys(), 0, count - 1]) {
          const first = await open(i)
          const holds = (await days.nth(i).locator('input:checked').count()) === 1
          if (!holds) await expect.poll(() => active(page), `day ${String(i)}`).toBe(first)
          await page.keyboard.press('Space')
          await expect(days.nth(i).locator('input:checked')).toHaveCount(1)
          await expect(checked).toHaveCount(1)
        }
        // Every time of the last day in turn, by the arrows.
        const last = days.nth(count - 1).locator('input[name="slot"]')
        for (let n = 1; n < (await last.count()); n += 1) {
          await page.keyboard.press('ArrowDown')
          await expect(checked).toHaveCount(1)
          await expect(last.nth(n)).toBeChecked()
          await expect(last.nth(n)).toBeFocused()
        }
        const chosen = await checked.inputValue()
        await page.locator('.btn-row button[type=submit]:not([name])').last().focus()
        await page.keyboard.press('Enter')
        await expect.poll(() => sent.length).toBe(1)
        expect(sent[0]?.getAll('slot')).toEqual([chosen])
        await context.close()
      })

for (const lang of LANGS)
  test(`cr-11-sit5-accessibility-3-1 (${lang}): the link into a day's times is seen while it has the focus, stands on the day's own line, and is no stop on the way out of the times`, async ({
    page,
    browserName,
  }) => {
    const tab = browserName === 'webkit' ? 'Alt+Tab' : 'Tab'
    const problems: Problems = []
    for (const [width, text] of [
      [320, '200%'],
      [360, '100%'],
      [1280, '100%'],
    ] as const) {
      await page.setViewportSize({ width, height: 740 })
      await page.goto(at(lang, 'portal-staff-booking-month-chosen'))
      await page.evaluate((t) => (document.documentElement.style.fontSize = t), text)
      // Chromium passes a day's times over once another day's time has had the focus.
      for (const i of [5, 3]) {
        await page.locator('.daypick details').nth(i).locator('summary').focus()
        await page.keyboard.press('Enter')
        if (i === 5) await page.keyboard.press(tab)
      }
      const opened = page.locator('.daypick details[open]')
      await expect(opened).toHaveCount(1)
      const before = await opened.boundingBox()
      await page.keyboard.press(tab)
      const link = opened.locator('.dp__times')
      await expect(link).toBeFocused()
      await expect(link).toBeInViewport({ ratio: 1 })
      expect((await link.boundingBox())?.height).toBeGreaterThanOrEqual(44)
      expect((await opened.boundingBox())?.height).toBe(before?.height)
      expect(await reachingPast(page)).toEqual([])
      const name = await opened.locator('summary b').textContent()
      await expect(link).toHaveText(words(lang).visit.timesOf(name ?? ''))
      if (text === '100%') await axe(page, `${lang} ${String(width)}`, problems)
      await page.keyboard.press('Enter')
      await expect(opened.locator('input').first()).toBeFocused()
      await page.keyboard.press('Space')
      await page.keyboard.press(tab)
      expect(await active(page)).not.toContain('dp__times')
      await expect(opened.locator(':focus')).toHaveCount(0)
    }
    expect(problems).toEqual([])
  })

for (const lang of LANGS) {
  const v = words(lang).visit

  test(`bug cr-11-sit5-functional-01 (BA-143, DS-161; ${lang}): "check the email" opens the record at its email, in view and focused`, async ({
    browser,
  }) => {
    for (const javaScriptEnabled of [true, false])
      for (const [width, height] of [
        [320, 568],
        [360, 640],
        [1280, 720],
      ] as const) {
        const context = await browser.newContext({
          javaScriptEnabled,
          serviceWorkers: 'block',
          viewport: { width, height },
        })
        const page = await context.newPage()
        const record = await (await page.request.get(at(lang, 'record-details'))).text()
        await page.route('**/staff/patients/*/details/', (route) =>
          route.fulfill({ contentType: 'text/html; charset=utf-8', body: record }),
        )
        await page.goto(at(lang, 'portal-staff-visits-unlinked'))
        await page.getByRole('link', { name: v.wrong.checkEmail }).focus()
        await Promise.all([
          page.waitForURL('**/staff/patients/*/details/#d-email'),
          page.keyboard.press('Enter'),
        ])
        const email = page.locator('input[name="email"]').first()
        await expect(email).toBeFocused()
        await expect(email).toBeInViewport({ ratio: 1 })
        await expect(page.locator('label[for="d-email"]')).toBeInViewport({ ratio: 1 })
        await context.close()
      }
  })

  test(`bug cr-11-sit5-mobile-1 (BA-107, DS-185; ${lang}): the select of calendars is no wider than its form, at 200% text too`, async ({
    page,
  }) => {
    for (const id of ['move', 'booking-calendars'])
      for (const width of [320, 360, 390])
        for (const text of ['100%', '130%', '200%']) {
          await page.setViewportSize({ width, height: 740 })
          await page.goto(at(lang, id))
          await page.evaluate((t) => {
            document.documentElement.style.fontSize = t
            return document.fonts.ready
          }, text)
          const label = `${id} ${String(width)} ${text}`
          expect(await page.evaluate(() => document.documentElement.scrollWidth), label).toBe(width)
          expect(await reachingPast(page), label).toEqual([])
          const box = await page.locator('select[name="doctor"]').boundingBox()
          expect(box?.x ?? -1, label).toBeGreaterThanOrEqual(0)
          expect((box?.x ?? 0) + (box?.width ?? 999), label).toBeLessThanOrEqual(width)
        }
  })

  test(`bug cr-11-sit5-functional-2-02 (contract 1.27.12; ${lang}): the form says which time and doctor it showed; "moved meanwhile" is said, and the choice is kept`, async ({
    page,
  }) => {
    const sent = await posts(page, '**/staff/bookings/*/time/**')
    await page.goto(at(lang, 'move-moved'))
    const alert = page.getByRole('alert')
    await expect(alert).toBeFocused()
    await expect(alert).toContainText(v.problems.moved)
    await expect(page.locator('input[name="slot"]:checked')).toHaveCount(1)
    await page.getByRole('button', { name: v.time.save }).press('Enter')
    await expect.poll(() => sent.length).toBe(1)
    expect(sent[0]?.getAll('was')).toEqual(['2026-12-12T16:45/1'])
  })

  test(`bug cr-11-sit5-functional-02 (R70a, BA-143; ${lang}): a visit that did not take place can be linked from its row, in both drawings`, async ({
    page,
  }) => {
    const sent = await posts(page, '**/staff/bookings/*/link/**')
    for (const width of [360, 1280]) {
      await page.setViewportSize({ width, height: 800 })
      await page.goto(at(lang, 'portal-staff-visits-no-show'))
      const rows = page.locator('li.visit')
      await expect(rows).toHaveCount(3)
      for (const [i, links] of [1, 2, 0].entries()) {
        const row = rows.nth(i)
        await row.locator('summary:visible').first().focus()
        await page.keyboard.press('Enter')
        if (width === 1280 && links >= 0) {
          const more = row.locator('details.more')
          if ((await more.getAttribute('open')) === null)
            await more.locator('summary').press('Enter')
        }
        await expect(row.getByRole('button', { name: v.match.link })).toHaveCount(links)
        const other = row.getByRole('link', { name: v.match.other })
        await expect(other).toHaveAttribute('href', /\/staff\/bookings\/\d+\/link\/$/)
        await expect(row.getByRole('button', { name: v.backToBooked })).toBeVisible()
        await expect(row.getByText(v.notLinked, { exact: true })).toHaveCount(0)
      }
      const count = sent.length
      await rows.nth(0).getByRole('button', { name: v.match.link }).press('Enter')
      await expect.poll(() => sent.length).toBe(count + 1)
      expect(sent.at(-1)?.get('only')).toBe('link')
    }
  })

  test(`bug cr-11-sit5-functional-2-01 (R33a, BA-145; ${lang}): the closed office is told to who can open it, with the way there, and to a doctor as before`, async ({
    page,
  }) => {
    const w = daysDict(lang)
    await page.goto(at(lang, 'open-day-office-closed'))
    const alert = page.getByRole('alert')
    await expect(alert).toBeFocused()
    await expect(alert).toContainText(w.openOfficeFirst.text)
    await expect(alert).not.toContainText(w.officeClosed)
    await expect(alert.getByRole('link', { name: w.openOfficeFirst.link })).toHaveAttribute(
      'href',
      /\/staff\/closures\/\d{4}-\d\d-\d\d\/office\/$/,
    )
    await page.goto(at(lang, 'open-day-own-office-closed'))
    await expect(alert).toContainText(w.officeClosed)
    await expect(alert.getByRole('link')).toHaveCount(0)
  })

  test(`bug cr-11-sit5-accessibility-1 (WCAG 2.4.3; ${lang}): after a correction and after a cancel, the day list has the focus on its heading and says what was done`, async ({
    page,
  }) => {
    for (const id of ['portal-staff-day-corrected', 'portal-staff-visits-cancelled']) {
      await page.goto(at(lang, id))
      await expect(page.locator('h1')).toBeFocused()
      await expect(page.locator('main').getByRole('status').first()).toBeVisible()
    }
    // Nothing was done: the focus is left alone.
    await page.goto(at(lang, 'portal-staff-visits'))
    await expect(page.locator('body')).toBeFocused()
  })
}

test('bug cr-11-sit5-mobile-2 (layout shift): the heading of the English day list is as high in the fallback font as in ours, whatever the date', async ({
  browser,
}) => {
  const heights = new Map<string, number[]>()
  for (const font of ['ours', 'as served', 'no matched font']) {
    // The page's own policy knows its style sheet by its hash.
    const page = await browser.newPage({ bypassCSP: true })
    if (font !== 'ours') {
      await page.route(/\.woff2(\?|$)/, (route) => route.abort())
      await page.route(/\/_gallery\//, async (route) => {
        const answer = await route.fetch()
        const css = await answer.text()
        await route.fulfill({
          response: answer,
          body:
            font === 'as served' ? css : css.replace(/src:local\([^;]*;/g, 'src:local("none");'),
        })
      })
    }
    await page.goto(at('en', 'portal-staff-visits'))
    await page.evaluate(() => document.fonts.ready)
    for (const date of ['Monday 3 May 2027', 'Thursday 8 July 2027', 'Wednesday 23 September 2027'])
      for (const width of [320, 344, 350, 360, 370, 375, 384, 390, 400, 412, 430, 450, 479]) {
        await page.setViewportSize({ width, height: 740 })
        const height = await page.locator('.vbar h1').evaluate((h, day) => {
          if (h.firstChild) h.firstChild.textContent = `Visits on ${day} `
          return Math.round(h.getBoundingClientRect().height)
        }, date)
        const key = `${date} ${String(width)}`
        heights.set(key, [...(heights.get(key) ?? []), height])
      }
    await page.close()
  }
  const uneven = [...heights].filter(([, h]) => Math.max(...h) - Math.min(...h) > 1)
  expect(uneven).toEqual([])
})
