// cr-11, build cycle 1, in a browser, from the gallery. Bug cr-8-audience-2-p3-1 (MK-47): "Book
// this check-up" sends step 1 for the open record with the check-up reason, with the script and
// without it, by keyboard, and the times page says and keeps that reason.
import { portalPaths } from '@clinic/shared'
import { expect, test } from '@playwright/test'
import { patientDict } from '../dist/i18n/patient.js'
import { baseUrl } from './support/env.js'

const LANGS = ['fa', 'en'] as const
type L = (typeof LANGS)[number]
const gallery = (lang: L, id: string) =>
  `${baseUrl('sample')}${lang === 'fa' ? '' : '/en'}/_gallery/${id}/`

for (const script of [true, false])
  test(`MK-47, bug cr-8-audience-2-p3-1: the check-up button leads to the times with its reason (script ${script ? 'on' : 'off'})`, async ({
    browser,
  }) => {
    const context = await browser.newContext({ javaScriptEnabled: script, locale: 'fa' })
    const page = await context.newPage()
    for (const lang of LANGS) {
      const t = patientDict(lang)
      let sent = ''
      const times = await (
        await page.request.get(gallery(lang, 'portal-patient-book-time-checkup'))
      ).text()
      await page.route(`**${portalPaths.portal.book(lang)}`, async (route) => {
        sent = `${route.request().method()} ${route.request().postData() ?? ''}`
        await route.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: times })
      })
      await page.goto(gallery(lang, 'portal-patient-home'))
      const button = page.getByRole('button', { name: t.bookCheckup })
      expect((await button.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(44)
      await button.focus()
      await page.keyboard.press('Enter')
      await expect(page.locator('.chosen')).toContainText(t.booking.reasonPostOp)
      const fields = new URLSearchParams(sent.replace(/^POST /, ''))
      expect(sent).toMatch(/^POST /)
      expect(fields.get('who')).toBe('11')
      expect(fields.get('reason')).toBe('post-op')
      expect(fields.get('csrf')).not.toBe('')
      for (const kept of await page.locator('main input[name=reason]').all())
        await expect(kept).toHaveValue('post-op')
    }
    await context.close()
  })
