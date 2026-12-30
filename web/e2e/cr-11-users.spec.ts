// (cr-11-T54; DS-112, DS-121, BA-105, BA-111, BA-123, MK-71) The admin's users in a browser, from
// the gallery: the page checks, the calendar question that only a doctor's account shows, the
// look-up of the acting page with its role, by keyboard and without script, and the sizes.
import { expect, test, type Page } from '@playwright/test'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { Suggestions } from '../dist/components/combo.js'
import { suggestStates } from '../dist/fixtures/combo.js'
import { homeDict } from '../dist/i18n/home.js'
import { portalDict } from '../dist/i18n/portal.js'
import { baseUrl, outDir, readManifest } from './support/env.js'
import { checkPage } from './support/page-check.js'

const LANGS = ['fa', 'en'] as const
type L = (typeof LANGS)[number]
const gallery = (lang: L, id: string) =>
  `${baseUrl('sample')}${lang === 'fa' ? '' : '/en'}/_gallery/${id}/`
const STATES = [
  'admin-users',
  'admin-new-user',
  'admin-new-user-calendar',
  'admin-new-user-names',
  'admin-new-user-assistant',
  'admin-act',
  'admin-act-found',
  'admin-act-refused',
]

for (const lang of LANGS)
  for (const id of STATES)
    test(`cr-11-T54, standards 13h: the page checks pass on ${id} (${lang})`, async ({
      browser,
    }) => {
      expect(
        await checkPage(browser, gallery(lang, id), {
          // the calendar question of an account that is not a doctor's
          hiddenByDesign: '.whichcal, .whichcal *',
        }),
      ).toEqual([])
    })

for (const javaScriptEnabled of [true, false])
  test(`BA-105, DS-112: the calendar question shows for a doctor only, by keyboard, and what is sent (script ${javaScriptEnabled ? 'on' : 'off'})`, async ({
    browser,
  }) => {
    const context = await browser.newContext({ javaScriptEnabled })
    const page = await context.newPage()
    for (const lang of LANGS) {
      await page.goto(gallery(lang, 'admin-new-user'))
      const question = page.locator('.whichcal')
      await expect(question).toBeHidden()
      for (const [field, value] of [
        ['first_fa', 'نمونه'],
        ['last_fa', 'پزشک'],
        ['first_en', 'Sample'],
        ['last_en', 'Doctor'],
      ] as const)
        await page.locator(`#nu-${field}`).fill(value)
      await page.keyboard.press('Tab')
      await expect(page.locator('input[name=role][value=admin]')).toBeFocused()
      await page.keyboard.press('ArrowDown')
      await expect(page.locator('input[name=role][value=doctor]')).toBeChecked()
      await expect(question).toBeVisible()
      await expect(question.locator('input:checked')).toHaveCount(0)
      await page.keyboard.press('Tab')
      await page.keyboard.press('Tab')
      const first = question.locator('input').first()
      await expect(first).toBeFocused()
      await page.keyboard.press('Space')
      await expect(first).toBeChecked()
      await page.locator('input[name=role][value=assistant]').check()
      await expect(question).toBeHidden()
      await page.locator('input[name=role][value=doctor]').check()
      await page.locator('#nu-email').fill('doctor2@example.com')
      let body = ''
      await page.route('**/staff/admin/users/new/', (route) => {
        body = route.request().postData() ?? ''
        return route.fulfill({ status: 200, contentType: 'text/html', body: 'ok' })
      })
      await page.locator('form.newstaff button[type=submit]').click()
      await expect.poll(() => body).not.toBe('')
      const form = new URLSearchParams(body)
      form.delete('csrf')
      form.delete('form_token')
      expect(Object.fromEntries(form)).toEqual({
        first_fa: 'نمونه',
        last_fa: 'پزشک',
        first_en: 'Sample',
        last_en: 'Doctor',
        role: 'doctor',
        doctor: '1',
        email: 'doctor2@example.com',
      })
      await page.unrouteAll()
    }
    await context.close()
  })

/** The look-up's script on a page whose document does not load it yet (renderer-core.ts). */
export async function withCombo(page: Page): Promise<void> {
  const script = Object.values(readManifest(outDir('sample')).assets).find((a) =>
    /combo[^/]*\.js$/.test(a),
  )
  if (script === undefined) throw new Error('no combo.js in the build')
  if ((await page.locator('script[src*="combo"]').count()) === 0)
    await page.addScriptTag({ url: script })
}

for (const lang of LANGS)
  test(`BA-111, BA-123, DS-121 (${lang}): the look-up asks with the role; choosing opens the profile and starts nothing`, async ({
    page,
  }) => {
    const w = portalDict(lang).combo
    const vm = suggestStates(lang).users
    if (vm === undefined) throw new Error('no users answer')
    const asked: URLSearchParams[] = []
    await page.route('**/staff/suggest/**', (route) => {
      asked.push(new URLSearchParams(route.request().postData() ?? ''))
      return route.fulfill({
        contentType: 'text/html; charset=utf-8',
        body: renderToStaticMarkup(createElement(Suggestions, { vm })),
      })
    })
    const opened: string[] = []
    await page.route(/\/staff\/admin\/act\/\d+\/$/, (route) => {
      opened.push(`${route.request().method()} ${new URL(route.request().url()).pathname}`)
      return route.fulfill({ contentType: 'text/html', body: '<h1>profile</h1>' })
    })
    await page.goto(gallery(lang, 'admin-act'))
    await withCombo(page)
    const input = page.locator('#af-q')
    await expect(input).toHaveAttribute('role', 'combobox')
    await expect(input).toHaveAccessibleName(homeDict(lang).acting.q)
    await expect(input).toHaveAccessibleDescription(w.users.hint)
    await page.locator('#af-role').selectOption('patient')
    await input.fill(lang === 'fa' ? 'نمونه' : 'sample')
    const options = page.getByRole('option').filter({ visible: true })
    await expect(options.first()).toBeVisible()
    expect(asked[0]?.get('role')).toBe('patient')
    expect(asked[0]?.has('place')).toBe(false)
    // the field, the role, the button: the order of Tab with the list closed
    await page.keyboard.press('Escape')
    await expect(input).toBeFocused()
    await page.keyboard.press('Tab')
    await page.keyboard.press('Tab')
    await expect(page.locator('#af-role')).toBeFocused()
    await page.keyboard.press('Tab')
    await expect(page.locator('.combo [data-find]')).toBeFocused()
    await input.focus()
    await page.keyboard.press('ArrowDown')
    await expect(input).toHaveAttribute('aria-activedescendant', 'af-q-o1')
    await page.keyboard.press('Enter')
    await expect.poll(() => opened.length).toBe(1)
    expect(opened[0]).toMatch(/^GET .*\/staff\/admin\/act\/\d+\/$/)
  })

test('DS-121, BA-111: without script the look-up is a form: the field and the role go by POST', async ({
  browser,
}) => {
  const context = await browser.newContext({ javaScriptEnabled: false })
  const page = await context.newPage()
  for (const lang of LANGS) {
    let sent = ''
    await page.route('**/staff/admin/act/', (route) => {
      sent = `${route.request().method()} ${route.request().postData() ?? ''}`
      return route.fulfill({ contentType: 'text/html', body: 'ok' })
    })
    await page.goto(gallery(lang, 'admin-act'))
    await page.locator('#af-q').fill('sample')
    await page.locator('#af-role').selectOption('doctor')
    await page.locator('#af-q').press('Enter')
    await expect.poll(() => sent).toMatch(/^POST csrf=[^&]+&q=sample&role=doctor$/)
    await page.unrouteAll()
  }
  await context.close()
})

test('DS-52, WCAG 2.5.8: targets of 44 px; no sideways scroll at 320, 360, 768 and 1280 px with 200% text', async ({
  page,
}) => {
  test.setTimeout(120_000)
  const wrong: string[] = []
  for (const width of [320, 360, 768, 1280])
    for (const lang of LANGS)
      for (const id of STATES) {
        await page.setViewportSize({ width, height: 800 })
        await page.goto(gallery(lang, id))
        const small = await page
          .locator('main :is(label.choice, select, button, .btn, input.input)')
          .evaluateAll((els) =>
            els
              .filter((el) => el.checkVisibility())
              .map((el) => Math.round(el.getBoundingClientRect().height))
              .filter((h) => h < 44),
          )
        if (small.length > 0) wrong.push(`${String(width)} ${lang}/${id}: ${small.join(' ')} px`)
        const over = await page.evaluate(async () => {
          document.documentElement.style.fontSize = '200%'
          await document.fonts.ready
          return document.documentElement.scrollWidth - document.documentElement.clientWidth
        })
        if (over > 0) wrong.push(`${String(width)} ${lang}/${id}: ${String(over)} px over`)
      }
  expect(wrong).toEqual([])
})
