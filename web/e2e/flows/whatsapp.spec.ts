// cr-4-T14, BA-31 (R15, MK-27, DS-42) on the real server with a test WhatsApp number (the `filled`
// configuration; config/site.yaml names none): the form offers WhatsApp with no new field, a
// request sent with it is accepted, its confirmation shows the configured answer sentence, the
// staff list shows the way in Persian, and the link stands beside the form. Loading the page makes
// no request to another origin.
import { paths } from '@clinic/shared'
import { testConfig } from '@clinic/shared/fixtures'
import { expect, test } from './product.js'
import { signIn } from './staff-steps.js'
import { fillAbroad, sendAbroad } from './steps.js'

test.use({ scenario: 'staff', variant: 'filled' })

const config = testConfig('filled')

test('BA-31: a request asking to be reached on WhatsApp is accepted, confirmed with the answer sentence and listed for staff as «واتس‌اپ»', async ({
  page,
  product,
  browser,
}) => {
  const others: string[] = []
  page.on('request', (r) => {
    if (new URL(r.url()).origin !== product.url) others.push(r.url())
  })
  await page.goto(`${product.url}${paths.abroad('en')}`)
  const form = page.locator('[data-form-region="abroad"]')
  const link = form.getByRole('link', { name: 'Message the office on WhatsApp' })
  await expect(link).toBeVisible()
  await expect(link).toHaveAttribute('href', config.links.whatsapp ?? '')
  const fields = await form.locator('input:not([type=hidden]), select, textarea').count()
  await fillAbroad(page, 'Sample Adult', '+968 9000 0031')
  await form.getByRole('radio', { name: 'WhatsApp' }).check()
  // No new field: WhatsApp uses the phone number already asked for.
  expect(await form.locator('input:not([type=hidden]), select, textarea').count()).toBe(fields)
  await sendAbroad(page)
  await page.waitForURL(/\/request\/done\/[A-Za-z0-9_-]+\/$/)
  await expect(page.locator('main')).toContainText(config.booking.abroad_answer.en)
  expect(others).toEqual([])

  const staff = await browser.newPage()
  await signIn(staff, product)
  await staff.goto(`${product.url}${paths.staff.requests()}`)
  await expect(staff.locator('main')).toContainText('واتس‌اپ')
  await staff.close()
})
