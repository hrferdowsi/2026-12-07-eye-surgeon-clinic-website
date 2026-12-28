// W10: booking on the real server: state 03 on the `full` scenario. (cr-11-T16) The flows that
// filled a form are retired: the frozen Node server never reads the name in two fields. Their
// replacements run against the Worker, in e2e/.
import { expect, test } from './product.js'
import { bookingUrl } from './steps.js'

test.describe('the full scenario', () => {
  test.use({ scenario: 'full' })
  test('criterion 6, state 03: with no free time in 45 days the request form leads', async ({
    page,
    product,
  }) => {
    for (const lang of ['fa', 'en'] as const) {
      await page.goto(bookingUrl(product.url, lang))
      await expect(page.locator('input[name="slot"]')).toHaveCount(0)
      const request = page.locator('[data-form-region="request"]')
      await expect(request).toBeVisible()
      const form = page.locator('[data-form-region="booking"]')
      if ((await form.count()) > 0) {
        const top = await request.boundingBox()
        const booking = await form.boundingBox()
        expect(top?.y ?? 0).toBeLessThan(booking?.y ?? 0)
      }
    }
  })
})
