// (bug cr-9-accessibility-3; WCAG 2.1.1, DS-162 (ii), BA-150) A time is chosen in one week, and the
// keyboard goes on to the times of another: on the public booking page and in the portal. WebKit gives a
// group of radios with a chosen one that one Tab stop, and it was in a hidden week. Chromium was
// never at fault, and CI does not install WebKit for this folder:
//   npx playwright test cr-9-accessibility-3 --browser=webkit
import { expect, test, type Page } from '@playwright/test'
import { baseUrl } from './support/env.js'
import { LANGS, plang, posts, type L } from './support/look-up.js'
import { axe, settle, type Problems } from './support/page-check.js'

const PAGES = [
  { name: 'public', id: 'booking', send: '#details [type=submit][data-sending]' },
  {
    name: 'portal',
    id: 'portal-patient-book-time',
    send: 'form[data-weeks] [type=submit][data-sending]',
  },
] as const
const at = (lang: L, id: string) => `${baseUrl('sample')}${plang(lang)}/_gallery/${id}/`

const shown = (page: Page) => page.locator('.week-block:visible')
const checked = (page: Page) => page.locator('[name=slot]:checked')
/** What the form would send. */
const slots = (page: Page) =>
  page.evaluate(() => {
    const form = document.querySelector('.week-block')?.closest('form')
    return form ? new FormData(form).getAll('slot') : []
  })
/** Tab, until a time of the week on screen has the focus; the stops on the way. */
const tabToTime = async (page: Page, tab: string, most = 6) => {
  const time = shown(page).locator('input[name=slot]:focus')
  for (let i = 0; i < most && (await time.count()) === 0; i += 1) await page.keyboard.press(tab)
  await expect(time).toHaveCount(1)
  return time.inputValue()
}

for (const { name, id, send } of PAGES)
  for (const lang of LANGS)
    test.describe(`bug cr-9-accessibility-3 (${name}, ${lang})`, () => {
      // Safari's own key for "every control"; a plain Tab leaves out links and radios.
      const keys = (browserName: string) => (browserName === 'webkit' ? 'Alt+Tab' : 'Tab')
      const pager = async (page: Page, dir: 'next' | 'prev') => {
        await shown(page).locator(`[data-pager=${dir}]`).focus()
        await page.keyboard.press('Enter')
        await expect(shown(page).locator('h2')).toBeFocused()
      }

      test('with a time chosen, Tab reaches the times of every other week, forwards and backwards, and one alone is chosen', async ({
        page,
        browserName,
      }) => {
        const tab = keys(browserName)
        await page.goto(at(lang, id))
        await expect(shown(page)).toHaveCount(1)
        await shown(page).locator('[data-pager=next]').focus()
        const first = await tabToTime(page, tab)
        await page.keyboard.press('Space')
        await expect(checked(page)).toHaveValue(first)

        // Looking at another week chooses nothing and loses nothing.
        await pager(page, 'next')
        const second = await tabToTime(page, tab)
        expect(second).not.toBe(first)
        expect(await slots(page)).toEqual([first])
        // Out of the times and back in, from what follows them.
        await page.keyboard.press(tab)
        await expect(page.locator('.days :focus')).toHaveCount(0)
        await page.keyboard.press(`Shift+${tab}`)
        await expect(shown(page).locator('input[name=slot]:focus')).toHaveCount(1)

        // Back in the first week the choice is the Tab stop; it is still the one that is sent.
        await pager(page, 'prev')
        expect(await tabToTime(page, tab)).toBe(first)
        await expect(shown(page).locator('input[name=slot]:focus')).toBeChecked()

        // Another time takes its place, and the arrows go on from it as before.
        await pager(page, 'next')
        await tabToTime(page, tab)
        await page.keyboard.press('Space')
        await expect(checked(page)).toHaveCount(1)
        expect(await slots(page)).toEqual([await checked(page).inputValue()])
        await page.keyboard.press('ArrowDown')
        await expect(checked(page)).toHaveCount(1)
        await expect(checked(page)).toBeFocused()
        const last = await checked(page).inputValue()
        expect(last).not.toBe(second)
        await pager(page, 'prev')
        expect(await tabToTime(page, tab)).not.toBe(last)
        expect(await slots(page)).toEqual([last])
        // Every time is a radio again, but for the one put aside in the hidden week.
        await expect(page.locator('[type=checkbox][name=slot]')).toHaveCount(1)
        await pager(page, 'next')
        await expect(page.locator('[type=checkbox][name=slot]')).toHaveCount(0)
        await expect(checked(page)).toHaveValue(last)
      })

      test('the list of weeks leads there too', async ({ page, browserName }) => {
        const tab = keys(browserName)
        await page.goto(at(lang, id))
        await shown(page).locator('[data-pager=next]').focus()
        const first = await tabToTime(page, tab)
        await page.keyboard.press('Space')
        await page.locator('.weeks > summary').focus()
        await page.keyboard.press('Enter')
        await page.locator('.weeks__days a').last().focus()
        await page.keyboard.press('Enter')
        await expect(shown(page).locator('h2')).toBeFocused()
        expect(await tabToTime(page, tab)).not.toBe(first)
        await settle(page)
        const problems: Problems = []
        await axe(page, `${name} ${lang}`, problems)
        expect(problems).toEqual([])
      })

      test('a choice in a week that is not on screen is sent, once', async ({
        page,
        browserName,
      }) => {
        const sent = await posts(page, (url) => !url.pathname.startsWith('/assets/'))
        await page.goto(at(lang, id))
        await shown(page).locator('[data-pager=next]').focus()
        const first = await tabToTime(page, keys(browserName))
        await page.keyboard.press('Space')
        await pager(page, 'next')
        if (name === 'public') {
          await page.locator('[data-continue]').focus()
          await page.keyboard.press('Enter')
          await expect(page.locator('#details-h')).toBeFocused()
        }
        await page.locator(send).focus()
        await page.keyboard.press('Enter')
        await expect.poll(() => sent.length).toBe(1)
        expect(sent[0]?.getAll('slot')).toEqual([first])
      })
    })

for (const lang of LANGS)
  test(`WCAG 2.4.3 (public, ${lang}): "change the time" leads to the chosen time, whichever week was looked at last`, async ({
    page,
    browserName,
  }) => {
    await page.goto(at(lang, 'booking'))
    await shown(page).locator('[data-pager=next]').focus()
    const first = await tabToTime(page, browserName === 'webkit' ? 'Alt+Tab' : 'Tab')
    await page.keyboard.press('Space')
    await shown(page).locator('[data-pager=next]').focus()
    await page.keyboard.press('Enter')
    await page.locator('[data-continue]').focus()
    await page.keyboard.press('Enter')
    await page.locator('#details [data-change]').first().focus()
    await page.keyboard.press('Enter')
    await expect(page.locator(':focus')).toHaveValue(first)
    await expect(page.locator(':focus')).toBeChecked()
  })
