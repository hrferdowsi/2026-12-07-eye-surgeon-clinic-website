// cr-11-T27, cr-11-T28: the sign-in page for everyone and choosing a password, in a browser (R50, R53,
// R101; BA-103, BA-151; DS-110, DS-119, DS-122, DS-123, DS-173; standards 13h).
import { expect, test, type Page } from '@playwright/test'
import { PASSWORD_MIN } from '@clinic/shared'
import { portalDict } from '../dist/i18n/portal.js'
import { baseUrl } from './support/env.js'

const LANGS = ['fa', 'en'] as const
const open = (page: Page, lang: 'fa' | 'en', id: string) =>
  page.goto(`${baseUrl('sample')}${lang === 'fa' ? '' : '/en'}/_gallery/portal-${id}/`)

for (const lang of LANGS) {
  const a = portalDict(lang).account

  test(`DS-123, MK-55 ${lang}: Tab goes through the form, then booking, then the phone, then a new account, each 44 px high with a visible focus; Space sets the tick`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 360, height: 800 })
    await open(page, lang, 'signin')
    await page.getByLabel(a.user).focus()
    const stops = [
      page.getByLabel(a.pass, { exact: true }),
      page.getByRole('checkbox', { name: a.show }),
      page.getByRole('checkbox', { name: a.remember }),
      page.getByRole('button', { name: a.submit }),
      page.getByRole('link', { name: a.helpBook }),
      page.locator('.helpbox a[href^="tel:"]'),
      page.getByRole('link', { name: a.create }),
    ]
    for (const [i, stop] of stops.entries()) {
      await page.keyboard.press('Tab')
      await expect(stop, String(i)).toBeFocused()
      const ring = await page.evaluate(() => {
        // A tick's ring is drawn round the whole choice (parts.css).
        const el = document.activeElement
        return [el, el?.closest('.choice') ?? null].some((x) => {
          if (x === null) return false
          const s = getComputedStyle(x)
          return s.outlineStyle !== 'none' && parseFloat(s.outlineWidth) >= 2
        })
      })
      expect(ring, String(i)).toBe(true)
      if (i === 2) {
        await expect(stop).not.toBeChecked()
        await page.keyboard.press('Space')
        await expect(stop).toBeChecked()
        await expect(stop).toHaveAccessibleDescription(a.rememberHint)
      }
    }
    for (const button of [stops[3], stops[4], stops[6], page.locator('.remember label')])
      expect((await button?.boundingBox())?.height).toBeGreaterThanOrEqual(44)
  })

  test(`DS-173, BA-151 ${lang}: with a remembered number the field is filled and the tick on, without the script too; sent without it, the form says so by leaving it out`, async ({
    browser,
  }) => {
    for (const javaScriptEnabled of [true, false]) {
      const context = await browser.newContext({ javaScriptEnabled })
      const page = await context.newPage()
      let sent = ''
      await page.route('**/sign-in/', async (route) => {
        if (route.request().method() !== 'POST') return route.fallback()
        sent = route.request().postData() ?? ''
        await route.fulfill({ status: 200, contentType: 'text/html', body: 'done' })
      })
      await open(page, lang, 'signin-remembered')
      await expect(page.getByLabel(a.user)).not.toHaveValue('')
      const tick = page.getByRole('checkbox', { name: a.remember })
      await expect(tick).toBeChecked()
      await expect(tick).toHaveAccessibleDescription(a.keptHint)
      await tick.uncheck()
      await page.getByLabel(a.pass, { exact: true }).fill('fixture-pass')
      await page.getByRole('button', { name: a.submit }).click()
      await expect.poll(() => sent).toContain('pass=fixture-pass')
      expect(sent).not.toContain('remember')
      await context.close()
    }
  })

  test(`DS-110 ${lang}: each rule ticks as it is met, and says so to a screen reader; nothing is ticked before typing; pasting counts`, async ({
    page,
  }) => {
    await open(page, lang, 'password-first')
    const field = page.locator('#p-new')
    const met = () =>
      page
        .locator('.rules li')
        .evaluateAll((els) =>
          els.filter((x) => x.classList.contains('ok')).map((x) => (x as HTMLElement).dataset.rule),
        )
    expect(await met()).toEqual([])
    for (const [value, rules] of [
      ['ab', ['space', 'personal', 'common']],
      ['a b c d e f', ['length', 'personal', 'common']],
      ['aaaaaaaaaa', ['length', 'space', 'personal']],
      ['12345678', ['length', 'space', 'personal']],
      ['۸۷۶۵۴۳۲۱', ['length', 'space', 'personal']],
      ['x-2000011-x', ['length', 'space', 'common']],
      ['password-of-mine', ['length', 'space', 'personal']],
      ['baghe-sabz', ['length', 'space', 'personal', 'common']],
      ['باغ-سبز-من', ['length', 'space', 'personal', 'common']],
      ['', []],
    ] as const) {
      await field.fill(value)
      expect(await met(), value).toEqual(rules)
    }
    await field.fill('x'.repeat(PASSWORD_MIN - 1) + 'y')
    expect(await met()).toContain('length')
    await expect(field).toHaveAccessibleDescription(new RegExp(a.ruleMet))
    await expect(field).toHaveAccessibleDescription(new RegExp(a.rule.space))
  })
}

test('DS-119: the first sign-in without an agreement: refused, focus goes to the summary, whose first line leads to the first field in error; the tick is sent as agree=on', async ({
  page,
}) => {
  await open(page, 'fa', 'password-first-refused')
  // (bug cr-11-sit7-accessibility-2)
  await expect(page.locator('.errsum')).toBeFocused()
  await page.locator('.errsum a').first().click()
  await expect(page.locator('#p-new')).toBeFocused()
  await expect(page.locator('#p-agree')).toHaveAttribute('aria-invalid', 'true')
  await expect(page.locator('#p-agree')).toHaveAccessibleDescription(/تیک موافقت/)
  let sent = ''
  await page.route('**/password/', async (route) => {
    if (route.request().method() !== 'POST') return route.fallback()
    sent = route.request().postData() ?? ''
    await route.fulfill({ status: 200, contentType: 'text/html', body: 'done' })
  })
  await page.locator('#p-agree').check()
  await page.locator('form[data-account] button[type=submit]').click()
  await expect.poll(() => sent).toContain('agree=on')
})

test('DS-110: without the script the rules, the hint and the form are whole', async ({
  browser,
}) => {
  const context = await browser.newContext({ javaScriptEnabled: false })
  const page = await context.newPage()
  await open(page, 'fa', 'password-first-agree')
  await expect(page.locator('.rules li')).toHaveCount(4)
  await expect(page.locator('.rules li').first()).toBeVisible()
  await expect(page.locator('#p-agree')).toBeVisible()
  await expect(page.getByRole('button', { name: 'ثبت رمز تازه' })).toBeEnabled()
  await context.close()
})
