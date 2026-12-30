// (cr-11-T55, the patient's half; R103, DS-111) The request to delete one's information in a browser:
// by keyboard, with the script and without it, axe and reflow.
import { expect, test } from '@playwright/test'
import { baseUrl } from './support/env.js'
import { axe, reachingPast, settle, type Problems } from './support/page-check.js'

const LANGS = ['fa', 'en'] as const
const at = (lang: (typeof LANGS)[number], id: string) =>
  `${baseUrl('sample')}${lang === 'fa' ? '' : '/en'}/_gallery/portal-patient-${id}/`

for (const script of [true, false])
  test(`the button opens the question by keyboard, and only the second button sends (script ${script ? 'on' : 'off'})`, async ({
    browser,
  }) => {
    const context = await browser.newContext({ javaScriptEnabled: script })
    const page = await context.newPage()
    for (const lang of LANGS) {
      const sent: string[] = []
      await page.unrouteAll()
      await page.route('**/portal/erase/', async (route) => {
        sent.push(route.request().postData() ?? '')
        await route.fulfill({ status: 200, contentType: 'text/html', body: '<h1>sent</h1>' })
      })
      await page.goto(at(lang, 'details'))
      const button = page.locator('.erase summary')
      const send = page.locator('.erase button[type=submit]')
      await expect(send).toBeHidden()
      expect((await button.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(44)
      await button.focus()
      await page.keyboard.press('Enter')
      await expect(send).toBeVisible()
      expect(sent).toEqual([])
      await page.keyboard.press('Tab')
      await expect(send).toBeFocused()
      await page.keyboard.press('Enter')
      await expect(page.locator('h1')).toHaveText('sent')
      expect(sent).toHaveLength(1)
      expect(new URLSearchParams(sent[0]).get('sure')).toBe('yes')
      expect(new URLSearchParams(sent[0]).get('record')).toBe('11')
    }
    await context.close()
  })

for (const [width, size] of [
  [320, 100],
  [360, 200],
  [1280, 100],
] as const)
  test(`axe and nothing past the page's side (${String(width)} px, text ${String(size)}%)`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 800 })
    for (const lang of LANGS)
      for (const id of ['details', 'details-erase-waiting', 'details-erase-declined']) {
        await page.goto(at(lang, id))
        await page.evaluate((s) => {
          document.documentElement.style.fontSize = `${String(s)}%`
          document.querySelectorAll<HTMLDetailsElement>('.erase details').forEach((d) => {
            d.open = true
          })
        }, size)
        await settle(page)
        const problems: Problems = []
        await axe(page, `${lang} ${id}`, problems)
        expect(problems).toEqual([])
        expect(await reachingPast(page), `${lang} ${id}`).toEqual([])
      }
  })
