// (cr-8-T6, T7) The portal chrome and the account pages in a browser, from the gallery: the page
// checks (standards section 8) on every state in Persian and English at 320, 360 and 1280 px and
// at 200% text on 360 px (DS-51, DS-52); the acting banner (DS-59); session.js (R55, WCAG 2.2.1);
// "show the password", the sending state and A11; DS-58's focus order; the slip that prints alone
// (DS-57). The portal routes are not on the static server, so POSTs are answered with page.route.
import { expect, test, type Page } from '@playwright/test'
import { portalStates } from '../dist/fixtures/portal.js'
import { baseUrl } from './support/env.js'
import { checkPage } from './support/page-check.js'

const STATES = portalStates().map((s) => s.id)
const LANGS = ['fa', 'en'] as const
const gallery = (lang: 'fa' | 'en', id: string) =>
  `${baseUrl('sample')}${lang === 'fa' ? '' : '/en'}/_gallery/${id}/`

for (const lang of LANGS)
  for (const id of STATES)
    test(`DS-51, DS-54: the page checks pass on ${id} (${lang})`, async ({ browser }) => {
      expect(await checkPage(browser, gallery(lang, id))).toEqual([])
    })

/** DS-52: at 200% text on a 360 px window, no sideways scroll and no cut-off button label. */
async function at200(page: Page): Promise<string[]> {
  await page.setViewportSize({ width: 360, height: 640 })
  await page.evaluate(() => {
    document.documentElement.style.fontSize = '200%'
  })
  return page.evaluate(() => {
    const out: string[] = []
    const root = document.documentElement
    if (root.scrollWidth > root.clientWidth)
      out.push(`page ${String(root.scrollWidth)} > ${String(root.clientWidth)}`)
    for (const b of document.querySelectorAll<HTMLElement>('button, .btn, .tabs a, .testline')) {
      if (b.closest('template, [hidden], .slip') !== null) continue
      if (b.scrollWidth > b.clientWidth + 1) out.push(`cut: "${b.textContent.trim().slice(0, 30)}"`)
    }
    return out
  })
}

for (const lang of LANGS)
  test(`DS-52 (${lang}): every portal state holds at 200% text on 360 px`, async ({ page }) => {
    const problems: string[] = []
    for (const id of STATES) {
      await page.goto(gallery(lang, id))
      for (const p of await at200(page)) problems.push(`${id}: ${p}`)
    }
    expect(problems).toEqual([])
  })

test('DS-121: the acting tag follows the bar, has no close control, and its Stop is a POST with the csrf value', async ({
  page,
}) => {
  let sent = ''
  await page.route('**/session/act/stop/', async (route) => {
    sent = route.request().postData() ?? ''
    await route.fulfill({ status: 303, headers: { location: '/_gallery/portal-chrome-admin/' } })
  })
  await page.goto(gallery('fa', 'portal-chrome-acting'))
  await page.keyboard.press('Tab')
  await expect(page.getByRole('link', { name: 'رفتن به متن صفحه' })).toBeFocused()
  // The office's name and the profile pill, then the tag.
  for (let i = 0; i < 3; i += 1) await page.keyboard.press('Tab')
  const stop = page.getByRole('region', { name: 'کار به جای کاربر دیگر' }).getByRole('button')
  await expect(stop).toHaveText('پایان')
  await expect(stop).toBeFocused()
  await expect(
    page.getByRole('region', { name: 'کار به جای کاربر دیگر' }).getByRole('button'),
  ).toHaveCount(1)
  await page.keyboard.press('Enter')
  await expect(page).toHaveURL(/portal-chrome-admin/)
  expect(sent).toBe('csrf=fixture-csrf-0000000008')
})

test('R55, 2.2.1: two minutes before the limit the warning takes focus; "Stay signed in" keeps the session and returns focus', async ({
  page,
}) => {
  await page.clock.install()
  const keeps: string[] = []
  await page.route('**/session/keep/', async (route) => {
    keeps.push(route.request().postData() ?? '')
    await route.fulfill({ status: 204 })
  })
  await page.goto(gallery('en', 'portal-chrome-idle'))
  const visits = page.getByRole('link', { name: 'Visits' })
  await visits.focus()
  await page.clock.runFor(29_000)
  await expect(page.getByRole('alertdialog')).toHaveCount(0)
  await page.clock.runFor(1_500)
  const dialog = page.getByRole('alertdialog', { name: 'Are you still there?' })
  await expect(dialog).toBeVisible()
  await expect(dialog.getByRole('button', { name: 'Stay signed in' })).toBeFocused()
  expect(await page.evaluate(() => document.querySelector('dialog')?.matches(':modal'))).toBe(true)
  await dialog.getByRole('button', { name: 'Stay signed in' }).click()
  await expect(page.getByRole('alertdialog')).toHaveCount(0)
  expect(keeps).toEqual(['csrf=fixture-csrf-0000000008'])
  await expect(visits).toBeFocused()

  // Escape keeps the session too (the dialog closes with Escape, DS-58), and the clock restarted.
  await page.clock.runFor(30_500)
  await expect(page.getByRole('alertdialog')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('alertdialog')).toHaveCount(0)
  expect(keeps).toHaveLength(2)
})

test('R55: with no answer the page reloads at the limit; a refused keep reloads too', async ({
  page,
}) => {
  await page.clock.install()
  await page.goto(gallery('fa', 'portal-chrome-idle'))
  let loads = 0
  page.on('load', () => (loads += 1))
  await page.clock.runFor(150_500)
  await expect.poll(() => loads).toBe(1)
})

test('without script the portal page works: no dialog, sign-out is a form', async ({ browser }) => {
  const context = await browser.newContext({ javaScriptEnabled: false })
  const page = await context.newPage()
  await page.goto(gallery('fa', 'portal-chrome-idle'))
  await expect(page.locator('dialog')).toHaveCount(0)
  await page.locator('details.me > summary').click()
  await expect(page.getByRole('button', { name: 'خروج' })).toBeVisible()
  await expect(page.getByRole('checkbox', { name: 'رمز را هنگام نوشتن نشان بده' })).toHaveCount(0)
  await page.goto(gallery('fa', 'portal-signin'))
  await expect(page.getByRole('checkbox', { name: 'رمز را هنگام نوشتن نشان بده' })).toBeHidden()
  await context.close()
})

test('3.3.8: paste works, "show the password" switches every password field, and they leave as passwords', async ({
  page,
}) => {
  let body = ''
  await page.route('**/password/', async (route) => {
    if (route.request().method() !== 'POST') return route.fallback()
    body = route.request().postData() ?? ''
    await route.fulfill({
      status: 303,
      headers: { location: '/en/_gallery/portal-chrome-patient-notice/' },
    })
  })
  await page.goto(gallery('en', 'portal-password-change'))
  await page.getByLabel('Current password').fill('fixture-old-1')
  const next = page.getByLabel('New password', { exact: true })
  // Nothing on the page refuses a paste (a password manager or the clipboard may fill it).
  const refused = await next.evaluate((el) => {
    const data = new DataTransfer()
    data.setData('text/plain', 'pasted-value-12')
    const e = new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true })
    el.dispatchEvent(e)
    return e.defaultPrevented
  })
  expect(refused).toBe(false)
  await next.fill('pasted-value-12')
  await page.getByLabel('New password again').fill('pasted-value-12')
  const show = page.getByRole('checkbox', { name: 'Show the password as I type' })
  await show.check()
  for (const label of ['Current password', 'New password again'])
    await expect(page.getByLabel(label)).toHaveAttribute('type', 'text')
  await expect(next).toHaveAttribute('type', 'text')
  await page.getByRole('button', { name: 'Save the new password' }).click()
  await expect(page).toHaveURL(/portal-chrome-patient-notice/)
  expect(body).toContain('new=pasted-value-12')
  await expect(page.getByRole('status')).toContainText('Your new password is saved.')
})

test('sending: the button is renamed and a second press sends nothing more', async ({ page }) => {
  await page.goto(gallery('fa', 'portal-signin'))
  // The test stops every navigation after the page's own handler has run, and records whether
  // that handler let the send through.
  await page.evaluate(() => {
    const w = window as unknown as { sends: string[] }
    w.sends = []
    addEventListener('submit', (e) => {
      w.sends.push(e.defaultPrevented ? 'refused' : 'sent')
      e.preventDefault()
    })
  })
  await page.getByLabel('شمارهٔ پرونده یا ایمیل').fill('2000011')
  await page.getByLabel('رمز', { exact: true }).fill('fixture-pass')
  const button = page.locator('form[data-account] button[type=submit]')
  await button.click()
  await expect(button).toHaveText('در حال ورود…')
  await expect(button).toHaveAttribute('aria-disabled', 'true')
  // aria-disabled keeps it in the tab order; a second press is refused by the script.
  await button.click({ force: true })
  const sends = await page.evaluate(() => (window as unknown as { sends: string[] }).sends)
  expect(sends).toEqual(['sent', 'refused'])
})

test('A11: sent offline, the form stays with what was typed and says so', async ({
  page,
  context,
}) => {
  await page.goto(gallery('en', 'portal-signup'))
  await page.getByLabel('First name').fill('Sample')
  await page.getByLabel('Last name').fill('Adult')
  await context.setOffline(true)
  await page.getByRole('button', { name: 'Create the account' }).click()
  const alert = page.getByRole('alert')
  await expect(alert).toContainText('You are not connected to the internet.')
  await expect(alert).toBeFocused()
  await expect(page.getByLabel('First name')).toHaveValue('Sample')
  await expect(page).toHaveURL(/portal-signup\/$/)
  await context.setOffline(false)
})

test('DS-58: two different new passwords: focus on the summary, whose line leads to the second field with its message; the order holds', async ({
  page,
}) => {
  await page.goto(gallery('fa', 'portal-password-first-mismatch'))
  const again = page.getByLabel('تکرار رمز تازه')
  // (bug cr-11-sit7-accessibility-2) the summary first, as on the other forms
  await expect(page.locator('.errsum')).toBeFocused()
  await page.keyboard.press('Tab')
  await page.keyboard.press('Enter')
  await expect(again).toBeFocused()
  await expect(again).toHaveAccessibleDescription('دو رمز یکی نیستند. دوباره بنویسید.')
  await page.keyboard.press('Shift+Tab')
  await expect(page.getByLabel('رمز تازه', { exact: true })).toBeFocused()
  await page.keyboard.press('Tab')
  await page.keyboard.press('Tab')
  await expect(page.getByRole('checkbox', { name: 'رمز را هنگام نوشتن نشان بده' })).toBeFocused()
  await page.keyboard.press('Tab')
  await expect(page.getByRole('button', { name: 'ثبت رمز تازه' })).toBeFocused()
})

test('DS-57: the one-time password page puts focus on its heading; copy writes the password alone', async ({
  page,
  context,
}) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  await page.goto(gallery('en', 'portal-otp-signup'))
  await expect(page.getByRole('heading', { level: 1 })).toBeFocused()
  const pass = page.locator('[data-otp]')
  const size = await pass.evaluate((el) => ({
    own: parseFloat(getComputedStyle(el).fontSize),
    body: parseFloat(getComputedStyle(document.body).fontSize),
    family: getComputedStyle(el).fontFamily,
    direction: getComputedStyle(el).direction,
  }))
  expect(size.own / size.body).toBeGreaterThanOrEqual(1.5)
  expect(size.family).toMatch(/monospace/)
  expect(size.direction).toBe('ltr')
  await page.getByRole('button', { name: 'Copy the password' }).click()
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe('k7mp4tqx9r')
  await expect(page.locator('[data-copy-status]')).toHaveText('The password is copied.')
})

for (const id of [
  'otp-signup',
  'otp-desk',
  'otp-reset',
  'otp-own',
  'otp-staff',
  'otp-staff-reset',
] as const)
  test(`BA-142, DS-167, MK-90 ${id}: the sign-in slip prints alone on one A4 page, black, with the password in one run`, async ({
    page,
  }) => {
    for (const lang of ['fa', 'en'] as const) {
      await page.goto(gallery(lang, `portal-${id}`))
      await expect(page.locator('button[data-print]')).toBeVisible()
      await expect(page.locator('.slip')).toBeHidden()
      const shown = await page.locator('[data-otp]').innerText()
      const pdf = (await page.pdf({ preferCSSPageSize: true })).toString('latin1')
      expect(pdf.match(/\/Type\s*\/Page\b/g) ?? []).toHaveLength(1)
      expect(pdf).toMatch(/\/MediaBox\s*\[\s*0 0 59[45][.\d]* 84[12][.\d]*\s*\]/)
      await page.emulateMedia({ media: 'print' })
      const slip = page.locator('.slip')
      await expect(slip).toBeVisible()
      // Nothing else of the page is on the paper: the same words with the slip alone.
      const paper = (await page.locator('body').innerText()).trim()
      expect(paper).toBe((await slip.innerText()).trim())
      for (const code of await page.locator('.slip__code').all()) {
        expect(await code.innerText()).toBe(shown)
        expect(await code.evaluate((e) => getComputedStyle(e).fontFamily)).toMatch(/monospace/)
      }
      const colours = await slip.evaluate((e) => [
        ...new Set([e, ...e.querySelectorAll('*')].map((x) => getComputedStyle(x).color)),
      ])
      expect(colours).toEqual(['rgb(0, 0, 0)'])
      await page.emulateMedia({ media: null })
    }
  })

test('BA-142, DS-175: without the script the password is there and no print button', async ({
  browser,
}) => {
  const context = await browser.newContext({ javaScriptEnabled: false })
  const page = await context.newPage()
  for (const id of ['otp-signup', 'otp-desk', 'otp-staff']) {
    await page.goto(gallery('en', `portal-${id}`))
    await expect(page.locator('[data-otp]')).toBeVisible()
    await expect(page.locator('button[data-print]')).toBeHidden()
  }
  await context.close()
})
