// (cr-8 cycle 10) The web bugs of SIT round 4 in a browser, from the gallery, each a check that
// fails on the old code: focus on the phone booking's "taken" message (cr-8-sit4-accessibility-2)
// and the error page inside the portal chrome while acting (cr-8-sit4-accessibility-1, DS-59).
import { expect, test } from '@playwright/test'
import { baseUrl } from './support/env.js'

const LANGS = ['fa', 'en'] as const
type L = (typeof LANGS)[number]
const gallery = (lang: L, id: string) =>
  `${baseUrl('sample')}${lang === 'fa' ? '' : '/en'}/_gallery/${id}/`
const TAKEN = {
  fa: 'این ساعت چند لحظه پیش گرفته شد. ساعت دیگری انتخاب کنید.',
  en: 'This time was taken a moment ago. Choose another time.',
}

test('bug cr-8-sit4-accessibility-2: after "this time was taken" focus is on the message', async ({
  page,
}) => {
  for (const lang of LANGS) {
    await page.goto(gallery(lang, 'portal-staff-booking-taken'))
    const message = page.locator('.notice--danger', { hasText: TAKEN[lang] })
    await expect(message).toBeFocused()
    // The next Tab goes on into the form, not back to the skip link.
    await page.keyboard.press('Tab')
    await expect(page.locator('a.skip')).not.toBeFocused()
  }
})

test('bug cr-8-sit4-accessibility-1, DS-59: a 403 or 404 while acting has the acting tag right after the bar (DS-121)', async ({
  page,
}) => {
  const STOP = { fa: 'پایان', en: 'Stop acting' }
  for (const lang of LANGS)
    for (const status of [403, 404]) {
      await page.goto(gallery(lang, `portal-error-acting-${String(status)}`))
      await expect(page.locator('[data-acting]')).toBeVisible()
      // Skip link, the bar's two controls, then the tag's "Stop".
      await page.keyboard.press('Tab')
      await expect(page.locator('a.skip')).toBeFocused()
      for (let i = 0; i < 3; i += 1) await page.keyboard.press('Tab')
      await expect(page.getByRole('button', { name: STOP[lang] })).toBeFocused()
      await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1)
      await expect(page.locator('footer.foot')).toHaveCount(0)
    }
})
