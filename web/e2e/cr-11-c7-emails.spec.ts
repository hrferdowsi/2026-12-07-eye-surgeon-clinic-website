// (cr-11-T68, cr-11-T70) The record's emails and the similar records in a browser, from the gallery.
import { expect, test } from '@playwright/test'
import { baseUrl } from './support/env.js'
import { reachingPast } from './support/page-check.js'

type L = 'fa' | 'en'
const gallery = (lang: L, id: string) =>
  `${baseUrl('sample')}${lang === 'fa' ? '' : '/en'}/_gallery/${id}/`

for (const lang of ['fa', 'en'] as const) {
  test(`cr-11-T68 (${lang}): by keyboard, without script, "use this for both" sends the address beside it`, async ({
    browser,
  }) => {
    const context = await browser.newContext({ javaScriptEnabled: false, serviceWorkers: 'block' })
    const page = await context.newPage()
    const sent: URLSearchParams[] = []
    await page.route('**/details/email/', async (route) => {
      sent.push(new URLSearchParams(route.request().postData() ?? ''))
      await route.fulfill({ contentType: 'text/html', body: '<!doctype html><title>x</title>' })
    })
    await page.goto(gallery(lang, 'record-emails-settle'))
    const buttons = page.locator('.kv__two button')
    await expect(buttons).toHaveCount(2)
    await expect(buttons.nth(1)).toHaveAccessibleDescription('maryam.account@example.com')
    await buttons.nth(1).focus()
    await Promise.all([page.waitForURL('**/details/email/#done'), page.keyboard.press('Enter')])
    expect(sent[0]?.get('op')).toBe('both')
    expect(sent[0]?.get('email')).toBe('maryam.account@example.com')
    await context.close()
  })

  test(`cr-11-T68 (${lang}): a refusal takes the focus at the email`, async ({ page }) => {
    await page.goto(gallery(lang, 'record-emails-refused-email-in-use'))
    await expect(page.locator('.kv__two [role="alert"]')).toBeFocused()
    await expect(page.locator('.kv__two [role="alert"]')).toBeInViewport()
  })

  test(`cr-11-T68, cr-11-T70 (${lang}): the emails wrap at 320 px and at 200% text, and the buttons stand under a record's facts`, async ({
    page,
  }) => {
    for (const id of [
      'record-emails-settle',
      'record-emails-taken',
      'record-emails-refused-email-changed',
      'record-similar',
      'record-similar-long',
      'record-similar-desk',
      'link',
    ])
      for (const size of ['100%', '200%']) {
        await page.setViewportSize({ width: 320, height: 640 })
        await page.goto(gallery(lang, id))
        await page.evaluate((s) => {
          document.documentElement.style.fontSize = s
          return document.fonts.ready
        }, size)
        expect(await reachingPast(page), `${id} ${size}`).toEqual([])
      }
    for (const width of [320, 1280]) {
      await page.setViewportSize({ width, height: 800 })
      await page.goto(gallery(lang, 'record-similar'))
      const above = await page.evaluate(
        () =>
          [...document.querySelectorAll('.row')].filter((r) => {
            const main = r.querySelector('.row__main')?.getBoundingClientRect()
            const act = r.querySelector('.row__act')?.getBoundingClientRect()
            return !main || !act || act.top < main.bottom
          }).length,
      )
      expect(above, String(width)).toBe(0)
    }
  })

  test(`cr-11-T68, c6 point 4 (${lang}): "archived too" comes before Search, by keyboard and to the eye`, async ({
    page,
  }) => {
    for (const width of [360, 1280]) {
      await page.setViewportSize({ width, height: 800 })
      await page.goto(gallery(lang, 'portal-staff-patients'))
      const tick = page.locator('.combo__row input[name="archived"]')
      await tick.focus()
      await page.keyboard.press('Tab')
      await expect(page.locator('.combo__row [data-find]')).toBeFocused()
      const a = await tick.boundingBox()
      const b = await page.locator('.combo__row [data-find]').boundingBox()
      if (a === null || b === null) throw new Error('not on the page')
      expect(lang === 'fa' ? a.x > b.x : a.x < b.x, String(width)).toBe(true)
    }
  })
}
