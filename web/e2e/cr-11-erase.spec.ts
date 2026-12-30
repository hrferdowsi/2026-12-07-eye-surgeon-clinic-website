// (cr-11-T55; DS-111, standards 13h) Deleting a patient's information and the locked records in a
// browser, from the gallery: the page checks, the two lists' places, the keyboard and the focus.
import { expect, test } from '@playwright/test'
import { baseUrl } from './support/env.js'
import { checkPage } from './support/page-check.js'

const LANGS = ['fa', 'en'] as const
type L = (typeof LANGS)[number]
const gallery = (lang: L, id: string) =>
  `${baseUrl('sample')}${lang === 'fa' ? '' : '/en'}/_gallery/${id}/`

for (const lang of LANGS)
  for (const id of [
    'admin-erase',
    'admin-erase-all',
    'admin-erase-logins',
    'admin-erase-refused',
    'admin-erase-already',
    'admin-requests-erase',
    'admin-sealed',
    'admin-sealed-empty',
    'admin-sealed-record',
    'admin-sealed-record-refused',
  ])
    test(`cr-11-T55, standards 13h: the page checks pass on ${id} (${lang})`, async ({
      browser,
    }) => {
      expect(await checkPage(browser, gallery(lang, id))).toEqual([])
    })

test('DS-111: the lists stand side by side from 40rem and one under the other before; the first has the red edge', async ({
  page,
}) => {
  for (const lang of LANGS)
    for (const width of [390, 639, 640, 1280]) {
      await page.setViewportSize({ width, height: 900 })
      await page.goto(gallery(lang, 'admin-erase'))
      const [gone, kept] = await Promise.all(
        [
          page.locator('.twolists > section').first(),
          page.locator('.twolists > section').last(),
        ].map((l) => l.boundingBox()),
      )
      const beside = Math.abs((gone?.y ?? 0) - (kept?.y ?? 9999)) < 1
      expect(beside, `${lang} ${String(width)}`).toBe(width >= 640)
      await expect(page.locator('.twolists--gone')).toHaveCSS(
        'border-top-color',
        'rgb(142, 26, 34)',
      )
      await expect(page.locator('.twolists--gone')).toHaveCSS('border-top-width', '2px')
    }
})

test('R103: by keyboard: the way, the tick, the number, and Enter sends them', async ({ page }) => {
  for (const lang of LANGS) {
    await page.goto(gallery(lang, 'admin-erase-logins'))
    const sent = page.waitForRequest((r) => r.method() === 'POST')
    await page.route('**/erase/', (route) => route.fulfill({ status: 200, body: 'ok' }))
    await page.locator('input[name="also"]').first().focus()
    await page.keyboard.press('Space')
    await page.keyboard.press('Tab')
    await page.keyboard.press('Tab')
    await expect(page.locator('input[name="asked_by"]').first()).toBeFocused()
    await page.keyboard.press('ArrowDown')
    await page.keyboard.press('Tab')
    await page.keyboard.press('Space')
    await page.keyboard.press('Tab')
    await page.keyboard.type('1048200')
    await page.keyboard.press('Enter')
    const form = new URLSearchParams((await sent).postData() ?? '')
    expect(form.get('request')).toBe('52')
    expect(form.getAll('also')).toEqual(['booking:81'])
    expect(form.get('asked_by')).toBe('phone')
    expect(form.get('checked')).toBe('yes')
    expect(form.get('patient_no')).toBe('1048200')
    await page.unrouteAll()
  }
})

test('a refusal: the summary has the focus and its links lead to the controls', async ({
  page,
}) => {
  for (const lang of LANGS) {
    await page.goto(gallery(lang, 'admin-erase-refused'))
    await expect(page.locator('.errsum')).toBeFocused()
    await page.locator('.errsum a').last().press('Enter')
    await expect(page.locator('#er-patient_no')).toBeFocused()
  }
})
