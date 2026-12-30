// (cr-11, cycle 10) The bugs of sit round 3 on the pages where a visit meets a record, in a browser:
// cr-11-sit3-accessibility-2-1 (what a screen reader is told of each button), -accessibility-2-3
// (where the focus is on the page that opens), and the new marks of the link page at 320 px, with
// text at 200%, and in axe. The gallery's pages stand for the server's answers.
import { expect, test, type Page } from '@playwright/test'
import { staffEn, staffFa } from '../dist/i18n/staff.js'
import { baseUrl } from './support/env.js'
import { LANGS, plang, type L } from './support/look-up.js'
import { axe, reachingPast, type Problems } from './support/page-check.js'

const at = (lang: L, id: string) => `${baseUrl('sample')}${plang(lang)}/_gallery/${id}/`

/** Answers a POST to `path` with a page of the gallery. */
async function answers(page: Page, path: string, lang: L, id: string) {
  const body = await (await page.request.get(at(lang, id))).text()
  await page.route(path, (route) =>
    route.request().method() === 'POST'
      ? route.fulfill({ contentType: 'text/html; charset=utf-8', body })
      : route.fallback(),
  )
}

for (const lang of LANGS) {
  const t = lang === 'fa' ? staffFa : staffEn
  const v = t.visit

  for (const width of [360, 1280])
    test(`accessibility-2-1 (${lang}, ${String(width)} px): each button of the visits list has a description of its own`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 800 })
      await page.goto(at(lang, 'portal-staff-visits-match'))
      const row = page.locator('li.visit').nth(1)
      await row.locator('.more > summary:visible, .v__sum:visible').click()
      const links = row.getByRole('button', { name: v.match.link })
      await expect(links).toHaveCount(2)
      await expect(links.nth(0)).toHaveAccessibleDescription(/[0-9۰-۹]{7}/)
      const told = await Promise.all(
        [0, 1].map((i) =>
          links.nth(i).evaluate((el) =>
            (el.getAttribute('aria-describedby') ?? '')
              .split(' ')
              .map((id) => document.getElementById(id)?.textContent ?? 'missing')
              .join(' '),
          ),
        ),
      )
      expect(told[0]).not.toBe(told[1])
      for (const x of told) expect(x).toMatch(/[0-9۰-۹]{7}.*[0-9۰-۹]{2}:[0-9۰-۹]{2}/)
      const records = row.locator('.match__rec:visible')
      await expect(records).toHaveCount(3)
      for (const one of await records.all()) await expect(one).toHaveAccessibleName(/[0-9۰-۹]{7}/)
    })

  test(`accessibility-2-3 (${lang}): "create a new record", by keyboard, opens on the heading`, async ({
    page,
  }) => {
    await page.goto(at(lang, 'link'))
    await answers(page, '**/staff/**', lang, 'record-new-desk')
    await page.getByRole('button', { name: v.create }).focus()
    await Promise.all([page.waitForURL(/\/staff\//), page.keyboard.press('Enter')])
    await expect(page.locator('h1')).toHaveText(t.record.heading)
    await expect(page.locator('h1')).toBeFocused()
    // The next Tab goes on from there, into the page.
    await page.keyboard.press('Tab')
    await expect(page.locator('main :focus')).toHaveCount(1)
  })

  test(`accessibility-2-3 (${lang}): the accounts after one was linked open at the answer, with and without script`, async ({
    browser,
  }) => {
    for (const javaScriptEnabled of [true, false]) {
      const context = await browser.newContext({ javaScriptEnabled, serviceWorkers: 'block' })
      const page = await context.newPage()
      // The form posts with #done (cr-11-c8-link-login.test.ts) and the 303 keeps it.
      await page.goto(`${at(lang, 'record-links-linked')}#done`)
      await expect(page.locator('#done')).toBeFocused()
      await expect(page.locator('#done')).toBeInViewport()
      await context.close()
    }
  })

  test(`cr-11-T129 (${lang}): the archived and "differ" marks fit at 320 px, 200% text and 1280 px; axe`, async ({
    page,
  }) => {
    const problems: Problems = []
    await page.emulateMedia({ reducedMotion: 'reduce' })
    for (const id of ['link-conflict', 'link-again', 'portal-staff-booking-calendar'])
      for (const [width, size] of [
        [320, '100%'],
        [320, '200%'],
        [1280, '100%'],
      ] as const) {
        await page.setViewportSize({ width, height: 800 })
        await page.goto(at(lang, id))
        await page.evaluate((x) => {
          document.documentElement.style.fontSize = x
        }, size)
        expect(await reachingPast(page), `${id} ${String(width)} ${size}`).toEqual([])
        if (size === '100%') await axe(page, `${lang} ${id} ${String(width)}`, problems)
      }
    expect(problems).toEqual([])
  })
}
