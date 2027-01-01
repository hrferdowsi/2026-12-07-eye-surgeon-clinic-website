// cr-11-T25, cr-11-T26: the confirmation and "check a booking" in a browser (R22, R22a, R27; BA-101,
// BA-102; DS-107, DS-108, DS-109, DS-165; standards 13h: keyboard, focus, names, size, direction).
import { expect, test, type Page } from '@playwright/test'
import { testConfig } from '@clinic/shared/fixtures'
import { dict } from '../dist/i18n/index.js'
import { baseUrl } from './support/env.js'

const LANGS = ['fa', 'en', 'ar', 'tg'] as const
type Lang = (typeof LANGS)[number]
const config = testConfig('sample')
const open = async (page: Page, lang: Lang, id: string, width: number, height = 800) => {
  await page.setViewportSize({ width, height })
  await page.goto(`${baseUrl('sample')}${lang === 'fa' ? '' : `/${lang}`}/_gallery/${id}/`)
  await page.evaluate(() => document.fonts.ready)
}
const sideways = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)

for (const lang of LANGS) {
  test(`R22, DS-107 ${lang}: at 360 by 640 px the first screen holds the heading, reference, date and time, address and phone; an email of 36 characters stays inside the padding`, async ({
    page,
  }) => {
    await open(page, lang, 'ticket-details', 360, 640)
    for (const part of [
      page.locator('h1'),
      page.locator('.ticket__top .ref'),
      page.locator('.ticket__when b').first(),
      page.locator('.ticket dl').first(),
    ]) {
      const box = await part.boundingBox()
      expect((box?.y ?? 999) + (box?.height ?? 0)).toBeLessThanOrEqual(640)
    }
    for (const [width, id] of [
      [320, 'ticket-details'],
      [360, 'ticket-details'],
      [360, 'check-result'],
      [768, 'ticket-details'],
      [1280, 'ticket-details'],
    ] as const) {
      await open(page, lang, id, width)
      const out = await page.evaluate(() => {
        const body = document.querySelector('.ticket__body') ?? document.body
        const r = body.getBoundingClientRect()
        const s = getComputedStyle(body)
        const from = r.left + parseFloat(s.paddingLeft)
        const to = r.right - parseFloat(s.paddingRight)
        return [...document.querySelectorAll('.ticket__who bdi')].flatMap((el) =>
          [...el.getClientRects()]
            .filter((x) => x.left < from - 0.5 || x.right > to + 0.5)
            .map(() => el.textContent),
        )
      })
      expect(out, `${id} at ${String(width)}`).toEqual([])
      expect(await sideways(page)).toBeLessThanOrEqual(0)
    }
  })

  test(`DS-165 ${lang}: the map stands beside the details from 768 px and is not drawn below; the directions link is there at every width`, async ({
    page,
  }) => {
    for (const width of [320, 767, 768, 1280]) {
      await open(page, lang, 'ticket-details', width)
      const map = page.locator('.ticket .map')
      if (width < 768) await expect(map).toBeHidden()
      else {
        await expect(map).toBeVisible()
        const [m, d] = [await map.boundingBox(), await page.locator('.ticket__main').boundingBox()]
        if (m === null || d === null) throw new Error('no box')
        expect(m.x >= d.x + d.width || m.x + m.width <= d.x).toBe(true)
        expect(m.y).toBeLessThan(d.y + d.height)
      }
      const way = page.getByRole('link', {
        name: dict(lang).forms.done.directions,
        exact: true,
      })
      expect((await way.boundingBox())?.height).toBeGreaterThanOrEqual(44)
    }
  })

  test(`DS-108, BA-102 ${lang}: both calendar controls are reached by keyboard with a visible focus, 48 px high, named by what they do and for which devices; no request leaves the site`, async ({
    page,
  }) => {
    const away: string[] = []
    page.on('request', (r) => {
      if (!r.url().startsWith(baseUrl('sample')) && !r.url().startsWith('data:')) away.push(r.url())
    })
    const t = dict(lang).forms.done
    for (const width of [360, 1280]) {
      await open(page, lang, 'ticket-details', width)
      const google = page.getByRole('link', { name: `${t.google} ${t.googleHint}` })
      const file = page.getByRole('link', { name: `${t.calendarFile} ${t.calendarFileHint}` })
      for (const link of [google, file])
        expect((await link.boundingBox())?.height).toBeGreaterThanOrEqual(48)
      for (let i = 0; i < 40; i++) {
        await page.keyboard.press('Tab')
        if (await google.evaluate((el) => el === document.activeElement)) break
      }
      await expect(google).toBeFocused()
      const ring = () =>
        page.evaluate(() => {
          const s = getComputedStyle(document.activeElement ?? document.body)
          return s.outlineStyle !== 'none' && parseFloat(s.outlineWidth) >= 2
        })
      expect(await ring()).toBe(true)
      await page.keyboard.press('Tab')
      await expect(file).toBeFocused()
      expect(await ring()).toBe(true)
      await expect(google).toHaveAttribute('href', /^https:\/\/calendar\.google\.com\//)
      await expect(file).toHaveAttribute('download', /^visit-\d{4}-\d\d-\d\d\.ics$/)
    }
    expect(away).toEqual([])
  })

  test(`DS-107 ${lang}: a number and an email read left to right on every page, the details in a list with a name`, async ({
    page,
  }) => {
    await open(page, lang, 'ticket-details', 360)
    const who = page.locator('.ticket__who')
    await expect(who).toHaveAttribute('aria-label', dict(lang).forms.booking.detailsHeading)
    const dirs = await who
      .locator('bdi')
      .evaluateAll((els) => els.slice(1).map((el) => getComputedStyle(el).direction))
    expect(dirs).toEqual(['ltr', 'ltr'])
  })
}

test('cr-11-T26, BA-101: after cancelling, focus is on the news, the button leads to a new visit', async ({
  page,
}) => {
  await open(page, 'fa', 'check-cancelled', 360)
  const answer = await page.content()
  await page.route('**/check/cancel/', (route) =>
    route.fulfill({ status: 200, contentType: 'text/html', body: answer }),
  )
  await open(page, 'fa', 'check-confirm', 360)
  await page.getByRole('button', { name: 'لغو نوبت' }).click()
  await expect(page.locator('[data-focus="cancelled"]')).toBeFocused()
  await expect(page.getByRole('heading', { name: 'نوبت شما لغو شد' })).toBeVisible()
  await expect(page.locator('main a.btn', { hasText: 'گرفتن نوبت تازه' })).toHaveAttribute(
    'href',
    '/booking/',
  )
  expect(config.calendar.google_link).toBe(true)
  await expect(page.locator('main a[href*="calendar.google.com"]')).toHaveCount(0)
})

test('BA-101: without the script the confirmation, the question and the cancelled page are whole', async ({
  browser,
}) => {
  const context = await browser.newContext({ javaScriptEnabled: false })
  const page = await context.newPage()
  for (const id of ['ticket-details', 'check-confirm', 'check-cancelled']) {
    await open(page, 'fa', id, 360)
    await expect(page.locator('h1')).toBeVisible()
    await expect(page.locator('main :is(a, button).btn:visible').first()).toBeVisible()
  }
  await context.close()
})
