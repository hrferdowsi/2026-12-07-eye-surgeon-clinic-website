// (cr-8-T14a) The cr-7 staff pages in the portal chrome, in a browser, from the gallery: the page
// checks (standards section 8) on every state in Persian and English, for an assistant, a doctor
// and the admin (criterion 1); at 200% text on 360 px nothing scrolls sideways or is cut (DS-52);
// the requests tabs by keyboard (criterion 3); a doctor's day has no control to book, cancel,
// correct, close or mark (criterion 2); forms.js still opens the cancel question as a dialog in
// the portal document.
import { expect, test, type Page } from '@playwright/test'
import { testConfig } from '@clinic/shared/fixtures'
import { portalStaffStates } from '../dist/fixtures/staff.js'
import { baseUrl } from './support/env.js'
import { checkPage, reachingPast } from './support/page-check.js'

const LANGS = ['fa', 'en'] as const
type L = (typeof LANGS)[number]
const STATES = portalStaffStates(testConfig('sample'), 'fa').map((s) => s.id)
const gallery = (lang: L, id: string) =>
  `${baseUrl('sample')}${lang === 'fa' ? '' : '/en'}/_gallery/${id}/`

for (const lang of LANGS)
  for (const id of STATES)
    test(`cr-8-T14a criterion 1: the page checks pass on ${id} (${lang})`, async ({ browser }) => {
      // (cr-11-T47, DS-118) An open conversation's own heading is the screen's on a phone; the
      // page's heading stays for screen readers. No other page has this class. (cr-11-T141-regression-2)
      // The month button that leads nowhere is dimmed, as every disabled button is.
      expect(
        await checkPage(browser, gallery(lang, id), {
          hiddenByDesign: ".msgs-h1, .msgs-h1 *, .btn[aria-disabled='true']",
        }),
      ).toEqual([])
    })

async function at200(page: Page, url: string): Promise<string[]> {
  await page.setViewportSize({ width: 360, height: 640 })
  await page.goto(url)
  await page.evaluate(() => {
    document.documentElement.style.fontSize = '200%'
    return document.fonts.ready
  })
  const out = await reachingPast(page)
  out.push(
    ...(await page.evaluate(() =>
      [...document.querySelectorAll<HTMLElement>('button, .btn, .tabs a, .testline')]
        .filter((b) => b.closest('template, [hidden]') === null)
        .filter((b) => b.scrollWidth > b.clientWidth + 1)
        .map((b) => `cut: "${b.textContent.trim().slice(0, 30)}"`),
    )),
  )
  return out
}

for (const lang of LANGS)
  test(`cr-8-T14a, DS-52 (${lang}): every staff state in the portal chrome holds at 200% text on 360 px`, async ({
    page,
  }) => {
    const problems: string[] = []
    for (const id of STATES)
      for (const p of await at200(page, gallery(lang, id))) problems.push(`${id}: ${p}`)
    expect(problems).toEqual([])
  })

test('cr-8-T14a criterion 3: the three requests tabs are reached by Tab after the sections, the first marked current', async ({
  page,
}) => {
  await page.goto(gallery('en', 'portal-staff-requests'))
  const tabs = page.getByRole('navigation', { name: 'Requests' }).getByRole('link')
  await expect(tabs).toHaveCount(3)
  await expect(tabs.nth(0)).toHaveAttribute('aria-current', 'page')
  await expect(tabs.nth(0)).toHaveAttribute('href', '/en/staff/requests/')
  await expect(tabs.nth(1)).toHaveAttribute('href', '/en/staff/change-requests/')
  await expect(tabs.nth(2)).toHaveAttribute('href', '/en/staff/admin-requests/')
  const sections = page.getByRole('navigation', { name: 'Staff page sections' }).getByRole('link')
  await sections.last().focus()
  await page.keyboard.press('Tab')
  await expect(tabs.nth(0)).toBeFocused()
  const ring = await tabs
    .nth(0)
    .evaluate((el) => getComputedStyle(el).outlineStyle !== 'none' || el.matches(':focus-visible'))
  expect(ring).toBe(true)
})

test('cr-8-T14a criterion 2: a doctor’s day shows the rows and no control to book, cancel, correct, close or mark', async ({
  page,
}) => {
  for (const lang of LANGS) {
    await page.goto(gallery(lang, 'portal-doctor-day'))
    await expect(page.locator('li.row').first()).toBeVisible()
    await expect(page.locator('.row__act')).toHaveCount(0)
    await expect(page.locator('a[data-dialog-link]')).toHaveCount(0)
    await expect(page.locator('form[action*="/staff/closures"]')).toHaveCount(0)
    await expect(page.locator('a[href*="/staff/bookings/"]')).toHaveCount(0)
  }
})

test('cr-8-T14a: in the portal document forms.js opens the cancel question as a dialog (en), focus on its first choice', async ({
  page,
}) => {
  await page.route('**/en/staff/bookings/*/cancel/', async (route) => {
    if (route.request().method() !== 'GET') return route.fallback()
    await route.fulfill({
      response: await route.fetch({ url: gallery('en', 'portal-staff-cancel') }),
    })
  })
  await page.goto(gallery('en', 'portal-staff-day'))
  const opener = page.locator('a[data-dialog-link]').first()
  await expect(opener).toHaveAttribute('href', /^\/en\/staff\/bookings\/\d+\/cancel\/$/)
  await opener.focus()
  await page.keyboard.press('Enter')
  const dialog = page.getByRole('alertdialog')
  await expect(dialog).toBeVisible()
  await expect(dialog.getByRole('radio', { name: 'Open it again for booking' })).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(dialog).toBeHidden()
  await expect(opener).toBeFocused()
})
