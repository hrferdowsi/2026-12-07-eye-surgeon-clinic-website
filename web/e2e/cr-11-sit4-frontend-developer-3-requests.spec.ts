// (round 4 on sit) The requests to the admin in a browser, from the gallery: the page checks on the
// assistant's new request, and no two regions of the admin's list with one name
// (cr-11-sit4-functional-01, cr-11-sit4-accessibility-2).
import { expect, test } from '@playwright/test'
import { baseUrl } from './support/env.js'
import { checkPage } from './support/page-check.js'

const LANGS = ['fa', 'en'] as const
const gallery = (lang: (typeof LANGS)[number], id: string) =>
  `${baseUrl('sample')}${lang === 'fa' ? '' : '/en'}/_gallery/${id}/`

for (const lang of LANGS)
  for (const id of ['own-requests-erase-refused', 'admin-requests-erase', 'admin-audit'])
    test(`standards 13h: the page checks pass on ${id} (${lang})`, async ({ browser }) => {
      expect(await checkPage(browser, gallery(lang, id))).toEqual([])
    })

test('R103, BA-104: by keyboard and without script: the request opens, says what it is for, and is sent with its mark', async ({
  browser,
}) => {
  for (const lang of LANGS) {
    const context = await browser.newContext({ javaScriptEnabled: false })
    const page = await context.newPage()
    await page.setViewportSize({ width: 320, height: 640 })
    await page.goto(gallery(lang, 'record-details'))
    const details = page.locator('details.raise', { has: page.locator('input[name="erase"]') })
    await details.locator('summary').press('Enter')
    await expect(details.locator('textarea[name="reason"]')).toBeVisible()
    const box = await details.boundingBox()
    expect(box?.x ?? -1).toBeGreaterThanOrEqual(0)
    expect((box?.x ?? 0) + (box?.width ?? 999)).toBeLessThanOrEqual(320)
    await details.locator('textarea[name="reason"]').fill('Sample')
    await page.route('**/admin-requests/', (route) => route.fulfill({ status: 200, body: 'ok' }))
    const sent = page.waitForRequest((r) => r.method() === 'POST')
    await details.locator('button[type="submit"]').press('Enter')
    const form = new URLSearchParams((await sent).postData() ?? '')
    expect(form.getAll('kind')).toEqual(['delete'])
    expect(form.get('erase')).toBe('on')
    expect(form.get('patient')).toMatch(/^\d+$/)
    await context.close()
  }
})
