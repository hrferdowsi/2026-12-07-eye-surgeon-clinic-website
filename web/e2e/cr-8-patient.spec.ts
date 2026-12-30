// (cr-8-T27) The patient page in a browser, from the gallery: DS-65 (another person's card is
// reached by Tab and switches with Enter, sending the page to come back to); DS-86 (the question
// after a visit is answered by keyboard). The page checks and 200% text run on every patient
// state in portal.spec.ts, in fa and en.
import { expect, test } from '@playwright/test'
import { baseUrl } from './support/env.js'

const gallery = (lang: 'fa' | 'en', id: string) =>
  `${baseUrl('sample')}${lang === 'fa' ? '' : '/en'}/_gallery/portal-patient-${id}/`

test('cr-8-T27, DS-65: the other person’s card switches by keyboard and keeps the page', async ({
  page,
}) => {
  const sent: string[] = []
  await page.route('**/portal/switch/', async (route) => {
    sent.push(route.request().postData() ?? '')
    await route.fulfill({
      contentType: 'text/html',
      body: '<!doctype html><title>switched</title>',
    })
  })
  await page.goto(gallery('en', 'visits'))
  const open = page.locator('[aria-current="true"]', { hasText: '(this record is open)' })
  await expect(open).toBeVisible()
  const other = page.getByRole('button', { name: /علی نمونه‌زاده/ })
  await other.focus()
  await expect(other).toBeFocused()
  await Promise.all([page.waitForURL('**/portal/switch/'), page.keyboard.press('Enter')])
  expect(sent[0]).toContain('patient=12')
  expect(sent[0]).toContain('back=visits')
})

test('cr-8-T27, DS-86: the question after a visit is answered by keyboard', async ({ page }) => {
  const sent: string[] = []
  await page.route('**/portal/satisfaction/', async (route) => {
    sent.push(route.request().postData() ?? '')
    await route.fulfill({ contentType: 'text/html', body: '<!doctype html><title>thanks</title>' })
  })
  await page.goto(gallery('fa', 'home'))
  const good = page.getByRole('radio', { name: 'خوب' })
  await good.focus()
  await page.keyboard.press('ArrowDown')
  await expect(page.getByRole('radio', { name: 'می‌توانست بهتر باشد' })).toBeChecked()
  await page.getByLabel(/اگر مطب می‌توانست/).fill('سالن انتظار شلوغ بود.')
  await Promise.all([
    page.waitForURL('**/portal/satisfaction/#done'),
    page.getByRole('button', { name: 'فرستادن پاسخ' }).click(),
  ])
  expect(sent[0]).toContain('answer=could_be_better')
  expect(sent[0]).toContain('booking=190')
})
