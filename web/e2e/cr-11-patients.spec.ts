// (cr-11-T48; DS-116, DS-100, DS-158, BA-126) The Patients page and the new record form in a
// browser, from the gallery. The page checks, 320 px and 200% text run on their states in
// cr-8-staff-frame.spec.ts; the look-up's own keyboard in combo.spec.ts.
import { expect, test, type Locator } from '@playwright/test'
import { baseUrl } from './support/env.js'

type L = 'fa' | 'en'
const LANGS: L[] = ['fa', 'en']
const gallery = (lang: L, id: string) =>
  `${baseUrl('sample')}${lang === 'fa' ? '' : '/en'}/_gallery/${id}/`
const mid = async (l: Locator) => {
  const b = await l.boundingBox()
  if (b === null) throw new Error('not on the page')
  return b.y + b.height / 2
}

for (const lang of LANGS) {
  test(`cr-11-T48, DS-116 (${lang}): from 640 px the field, the tick and the button stand on one row; at 320 px nothing leaves the page`, async ({
    page,
  }) => {
    const find = page.getByRole('search')
    const parts = [
      find.locator('.combo__box'),
      find.locator('[data-find]'),
      find.locator('.choice'),
    ]
    for (const width of [640, 1280]) {
      await page.setViewportSize({ width, height: 800 })
      await page.goto(gallery(lang, 'portal-staff-patients'))
      const y = await Promise.all(parts.map(mid))
      expect(Math.max(...y) - Math.min(...y), String(width)).toBeLessThan(6)
    }
    await page.setViewportSize({ width: 320, height: 640 })
    await page.goto(gallery(lang, 'portal-staff-patients'))
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320)
  })

  for (const js of [true, false])
    test(`cr-11-T48, BA-126 (${lang}, script ${js ? 'on' : 'off'}): nobody found, the button sends the name to the new record in the body`, async ({
      browser,
    }) => {
      const context = await browser.newContext({ javaScriptEnabled: js, serviceWorkers: 'block' })
      const page = await context.newPage()
      let sent = new URLSearchParams()
      await page.route('**/staff/patients/new/', async (route) => {
        sent = new URLSearchParams(route.request().postData() ?? '')
        await route.fulfill({ contentType: 'text/html', body: '<!doctype html><title>x</title>' })
      })
      await page.goto(gallery(lang, 'portal-staff-patients-none'))
      await Promise.all([
        page.waitForURL('**/staff/patients/new/'),
        page.locator('main form').last().getByRole('button').click(),
      ])
      expect(sent.get('start')).toBe('on')
      expect(sent.get('q')).toBe('ناشناس')
      expect(new URL(page.url()).search).toBe('')
      await context.close()
    })

  test(`cr-11-T48, Q17 (${lang}): too many searches: the words take the focus and the field keeps its text`, async ({
    page,
  }) => {
    await page.goto(gallery(lang, 'portal-staff-patients-limited'))
    await expect(page.locator('main .notice--danger')).toBeFocused()
    await expect(page.locator('#f-q')).toHaveValue('نمونه')
  })

  test(`cr-11-T48, DS-158 (${lang}): each of the three phones follows its own country and code`, async ({
    page,
  }) => {
    await page.goto(gallery(lang, 'record-new'))
    for (const f of ['landline', 'em_tel']) {
      await page.locator(`#p-${f}_country`).selectOption('AE')
      await expect(page.locator(`#p-${f}_cc`)).toHaveValue('971')
      await expect(page.locator('#p-tel_cc')).toHaveValue('98')
    }
  })
}

test('cr-11-T48, DS-100: the English spelling opens by keyboard', async ({ page }) => {
  await page.goto(gallery('fa', 'record-new'))
  const field = page.locator('#p-first_en')
  await expect(field).toBeHidden()
  await page.locator('.addname > summary').focus()
  await page.keyboard.press('Enter')
  await expect(field).toBeVisible()
})

test('DS-52: the pages of the look-up, the forms and the record do not scroll sideways at 320 px and 200% text', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 800 })
  const wide: string[] = []
  for (const lang of ['fa', 'en'] as const)
    for (const id of [
      'record-new',
      'record-new-errors',
      'portal-staff-patients',
      'portal-staff-booking-new',
      'portal-staff-booking-chosen',
      'portal-staff-requests',
      'record-details',
      'record-details-account-email',
      'record-links',
      'record-links-tick',
    ]) {
      const response = await page.goto(gallery(lang, id))
      expect(response?.status(), id).toBe(200)
      const past = await page.evaluate(async () => {
        document.documentElement.style.fontSize = '200%'
        for (const d of document.querySelectorAll('main details')) d.setAttribute('open', '')
        await document.fonts.ready
        return document.documentElement.scrollWidth - document.documentElement.clientWidth
      })
      if (past > 0) wide.push(`${lang} ${id}: ${String(past)}`)
    }
  expect(wide).toEqual([])
})
