// (cr-8-T15b) The record in a browser, from the gallery: R54 (the one-time password form opens by
// keyboard, and its tick goes with the request only when ticked); S48 (the correction form opens
// by keyboard with script off, and a refused one puts focus on its summary). The page checks and
// 200% text run on every record state in cr-8-staff-frame.spec.ts, in fa and en.
import { expect, test } from '@playwright/test'
import { baseUrl } from './support/env.js'

const gallery = (lang: 'fa' | 'en', id: string) =>
  `${baseUrl('sample')}${lang === 'fa' ? '' : '/en'}/_gallery/${id}/`

test('cr-8-T15b, R54, BA-43: the password form opens by keyboard; "checked=yes" is sent only when ticked', async ({
  page,
}) => {
  const sent: string[] = []
  await page.route('**/staff/logins/41/password/', async (route) => {
    sent.push(route.request().postData() ?? '')
    await route.fulfill({ contentType: 'text/html', body: '<!doctype html><title>sent</title>' })
  })
  for (const tick of [false, true]) {
    await page.goto(gallery('en', 'record-links'))
    const open = page.locator('summary', { hasText: 'New one-time password' }).first()
    await open.focus()
    await page.keyboard.press('Enter')
    const box = page.getByRole('checkbox', {
      name: 'I have checked that the person asking is the patient or their guardian.',
    })
    await expect(box.first()).toBeVisible()
    if (tick) {
      await box.first().focus()
      await page.keyboard.press('Space')
      await expect(box.first()).toBeChecked()
    }
    await Promise.all([
      page.waitForURL('**/staff/logins/41/password/'),
      page.getByRole('button', { name: 'Make a one-time password' }).first().click(),
    ])
  }
  expect(sent.length).toBe(2)
  expect(sent[0]).not.toContain('checked=yes')
  expect(sent[1]).toContain('checked=yes')
  expect(sent[1]).toContain('csrf=')
})

test('cr-8-T15b, S48: with script off, "Correct the details" opens by keyboard and shows the filled form', async ({
  browser,
}) => {
  const context = await browser.newContext({ javaScriptEnabled: false })
  const page = await context.newPage()
  try {
    for (const [lang, edit, first] of [
      ['fa', 'اصلاح مشخصات', 'نام'],
      ['en', 'Correct the details', 'First name'],
    ] as const) {
      await page.goto(gallery(lang, 'record-details'))
      const field = page.getByLabel(first, { exact: true })
      await expect(field).toBeHidden()
      await page.locator('summary', { hasText: edit }).focus()
      await page.keyboard.press('Enter')
      await expect(field).toBeVisible()
      await expect(field).toHaveValue('مریم')
    }
  } finally {
    await context.close()
  }
})

test('cr-8-T15b, S48: a refused correction puts focus on its summary', async ({ page }) => {
  for (const lang of ['fa', 'en'] as const) {
    await page.goto(gallery(lang, 'record-details-invalid'))
    await expect(page.locator('.errsum')).toBeFocused()
  }
})
