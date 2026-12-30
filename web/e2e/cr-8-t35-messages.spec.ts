// (cr-8-T35) The Messages section and one thread in a browser, from the gallery: a refused form
// moves focus to its summary and its links reach the fields (design-spec "Accessibility"); the
// new message opens by keyboard; no sideways scroll at 360 px with 200% text (DS-52).
import { expect, test } from '@playwright/test'
import { baseUrl } from './support/env.js'

const LANGS = ['fa', 'en'] as const
type L = (typeof LANGS)[number]
const gallery = (lang: L, id: string) =>
  `${baseUrl('sample')}${lang === 'fa' ? '' : '/en'}/_gallery/${id}/`

test('cr-8-T35: refused forms put focus on their summary, whose links reach the fields', async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 640 })
  for (const lang of LANGS) {
    await page.goto(gallery(lang, 'staff-thread-refused'))
    await expect(page.locator('.errsum')).toBeFocused()
    await page.locator('.errsum a').first().click()
    await expect(page.locator('#th-text')).toBeFocused()
  }
})

test('cr-11-T91: after a refusal focus is on the first wrong field of a new message', async ({
  page,
}) => {
  for (const lang of LANGS)
    for (const [id, field] of [
      ['message-new-refused', '#mn-to'],
      ['message-new-choose', '#mn-patient'],
    ] as const) {
      await page.goto(gallery(lang, id))
      await expect(page.locator(field)).toBeFocused()
    }
})

for (const javaScriptEnabled of [true, false])
  test(`cr-11-T91: a new message is written and sent by keyboard (script ${javaScriptEnabled ? 'on' : 'off'})`, async ({
    browser,
  }) => {
    const context = await browser.newContext({ javaScriptEnabled })
    const page = await context.newPage()
    for (const lang of LANGS) {
      await page.goto(gallery(lang, 'message-new'))
      await page.locator('#mn-to').selectOption('all')
      await page.locator('#mn-text').focus()
      await page.keyboard.type('REPLY')
      let body = ''
      await page.route('**/staff/messages/new/', (route) => {
        body = route.request().postData() ?? ''
        return route.fulfill({ status: 200, contentType: 'text/html', body: 'ok' })
      })
      await page.locator('.msg-new .btn-row button').focus()
      await page.keyboard.press('Enter')
      await expect.poll(() => body).not.toBe('')
      const form = new URLSearchParams(body)
      expect([form.get('to'), form.get('text'), form.has('find')]).toEqual(['all', 'REPLY', false])
      await page.unrouteAll()
    }
    await context.close()
  })

test('cr-8-T35, DS-52: no sideways scroll at 360 px with 200% text', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 640 })
  const wide: string[] = []
  for (const lang of LANGS)
    for (const id of [
      'staff-messages',
      'message-new-refused',
      'message-new-found',
      'staff-thread',
      'record-messages-counts',
    ]) {
      await page.goto(gallery(lang, id))
      const px = await page.evaluate(async () => {
        document.documentElement.style.fontSize = '200%'
        await document.fonts.ready
        return document.documentElement.scrollWidth - document.documentElement.clientWidth
      })
      if (px > 0) wide.push(`${lang}/${id}: ${String(px)} px`)
    }
  expect(wide).toEqual([])
})
