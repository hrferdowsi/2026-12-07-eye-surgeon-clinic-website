// (round 4 on sit) The erase page as it changed, in a browser, from the gallery: the page checks,
// the focus on what changed, and what the form sends (cr-11-sit4-functional-04, -05, -pen-04).
import { expect, test } from '@playwright/test'
import { baseUrl } from './support/env.js'
import { checkPage } from './support/page-check.js'

const LANGS = ['fa', 'en'] as const
type L = (typeof LANGS)[number]
const gallery = (lang: L, id: string) =>
  `${baseUrl('sample')}${lang === 'fa' ? '' : '/en'}/_gallery/${id}/`

for (const lang of LANGS)
  for (const id of ['admin-erase-medical', 'admin-erase-changed'])
    test(`standards 13h: the page checks pass on ${id} (${lang})`, async ({ browser }) => {
      expect(await checkPage(browser, gallery(lang, id))).toEqual([])
    })

test('cr-11-sit4-pen-04: a changed page has the focus on what changed, the tick is made again, and the new `shown` is sent', async ({
  page,
}) => {
  for (const lang of LANGS) {
    await page.goto(gallery(lang, 'admin-erase-changed'))
    await expect(page.locator('main .notice--danger')).toBeFocused()
    await expect(page.locator('input[name="checked"]')).not.toBeChecked()
    await page.route('**/erase/', (route) => route.fulfill({ status: 200, body: 'ok' }))
    const sent = page.waitForRequest((r) => r.method() === 'POST')
    await page.locator('input[name="checked"]').press('Space')
    await page.locator('input[name="patient_no"]').press('Enter')
    const form = new URLSearchParams((await sent).postData() ?? '')
    expect(form.get('shown')).toBe('sample-shown-2')
    expect(form.get('checked')).toBe('yes')
    expect(form.get('asked_by')).toBe('phone')
    await page.unrouteAll()
  }
})
