// cr-2-T8 in the browser, on the fixture gallery (the real renderer, the sample configuration):
// the Arabic and Tajik booking, ticket, check and abroad-request pages (DS-22 to DS-24; BA-8,
// BA-13; MK-14, MK-16), and the booking page's number under its heading below 48rem in all four
// languages (bug cr-2-sit1-functional-1; change request booking-number-first-screen).
import type { Lang } from '@clinic/shared'
import { paths } from '@clinic/shared'
import { testConfig } from '@clinic/shared/fixtures'
import { expect, test, type Page } from '@playwright/test'
import { formatPhone } from '../dist/format.js'
import { whenLabel } from '../dist/format-time.js'
import { fixtureTicket } from '../dist/fixtures/states.js'
import { JALALI_MONTHS_AR } from '../dist/i18n/ar.js'
import { dict } from '../dist/i18n/index.js'
import { JALALI_MONTHS_TG } from '../dist/i18n/tg.js'
import { baseUrl } from './support/env.js'

const config = testConfig('sample')
const prefixOf = (lang: Lang) => (lang === 'fa' ? '' : `/${lang}`)
const state = (lang: Lang, id: string) => `${baseUrl('sample')}${prefixOf(lang)}/_gallery/${id}/`
const settled = async (page: Page, url: string) => {
  await page.goto(url)
  await page.evaluate(() => document.fonts.ready)
}
/** The words of the call request that ar and tg do not offer (ui-ar-tg.md, "Not used"). */
const NOT_USED: Record<'ar' | 'tg', string[]> = {
  ar: ['اطلب اتصالًا', 'اترك رقمك'],
  tg: ['Дархости занг', 'Рақами худро гузоред'],
}
const EXAMPLE: Record<'ar' | 'tg', string> = { ar: '+964 770 000 1234', tg: '+992 90 000 1234' }
const MONTHS = { ar: JALALI_MONTHS_AR, tg: JALALI_MONTHS_TG }

for (const lang of ['fa', 'en', 'ar', 'tg'] as const)
  test(`BA-4, cr-2-sit1-functional-1: at 360 by 640 the booking page shows the office number as digits under its heading; from 48rem the line is hidden (${lang})`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 360, height: 640 })
    await settled(page, state(lang, 'booking'))
    const line = page.locator('.booking-phone')
    await expect(line).toContainText(dict(lang).home.officePhone)
    const tel = line.locator('a[href^="tel:"]')
    await expect(tel).toHaveText(formatPhone(config.office.phone, lang))
    const box = await tel.boundingBox()
    expect((box?.y ?? 999) + (box?.height ?? 0)).toBeLessThanOrEqual(640)
    await page.setViewportSize({ width: 768, height: 1024 })
    await expect(line).toBeHidden()
  })

// Bug cr-2-sit2-mobile-2: the check page has the same line, so its first screen holds the number.
for (const lang of ['fa', 'en', 'ar', 'tg'] as const)
  test(`BA-4, cr-2-sit2-mobile-2: at 360 by 640 the check page shows a visible call link with the office number as digits in the first screen (${lang})`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 360, height: 640 })
    await settled(page, state(lang, 'check'))
    const number = formatPhone(config.office.phone, lang)
    const found = await page.locator('a[href^="tel:"]').evaluateAll(
      (links, n) =>
        links.some((a) => {
          const r = a.getBoundingClientRect()
          return (
            a.checkVisibility() &&
            r.width > 0 &&
            r.top >= 0 &&
            r.bottom <= innerHeight &&
            (a.textContent ?? '').includes(n)
          )
        }),
      number,
    )
    expect(found).toBe(true)
  })

for (const lang of ['ar', 'tg'] as const) {
  test(`DS-23, MK-16, R43: the ${lang} booking page has no request form; under the week the abroad sentence and one button to the contact page; the legend says Tehran time; the call line ends with the office's language`, async ({
    page,
  }) => {
    for (const id of ['booking', 'no-free-time', 'paused', 'taken', 'invalid', 'under-age']) {
      await settled(page, state(lang, id))
      await expect(page.locator('#request, form[action*="/request/"]'), id).toHaveCount(0)
      const body = await page.evaluate(() => document.body.innerText)
      for (const words of NOT_USED[lang]) expect(body, id).not.toContain(words)
      const route = page.locator('.or')
      await expect(route, id).toHaveCount(1)
      await expect(route.locator('p'), id).toHaveText(config.booking.abroad_pointer[lang])
      await expect(route.locator('a'), id).toHaveAttribute('href', paths.abroad(lang))
      await expect(page.locator('.call-line'), id).toContainText(config.office.languages_line[lang])
    }
    await settled(page, state(lang, 'booking'))
    await expect(page.locator('.legend')).toContainText('(UTC+3:30)')
    // Day headings are Gregorian with the weekday in the page's language and Latin digits.
    const legend = (await page.locator('.day legend').first().textContent()) ?? ''
    expect(legend).toMatch(/[0-9]/)
    expect(legend).not.toMatch(/[۰-۹٠-٩]/u)
    expect(Object.values(dict(lang).weekdays).some((d) => legend.toLowerCase().includes(d))).toBe(
      true,
    )
  })

  test(`MK-14, BA-11: the ${lang} booking phone hint shows ${EXAMPLE[lang]} reading left to right`, async ({
    page,
  }) => {
    await settled(page, state(lang, 'booking'))
    const bdi = page.locator('#b-tel-h bdi[dir="ltr"]')
    await expect(bdi).toHaveCount(1)
    expect(((await bdi.textContent()) ?? '').replace('‎', '')).toBe(EXAMPLE[lang])
  })

  test(`BA-13, DS-24, DS-22: the ${lang} ticket gives the Gregorian date and time with the Tehran-time label in bold, the Jalali date from the dictionary, the address once and the office's language after the number`, async ({
    page,
  }) => {
    const ticket = fixtureTicket(config)
    for (const width of [360, 1280]) {
      await page.setViewportSize({ width, height: width === 360 ? 640 : 800 })
      await settled(page, state(lang, 'ticket'))
      const when = page.locator('.ticket__when b').first()
      await expect(when).toHaveText(whenLabel(ticket.startsAt, lang))
      await expect(when).toContainText(dict(lang).tehranTime)
      const jalali = (await page.locator('.ticket__when > span').first().textContent()) ?? ''
      // The fixture time is in December: the Jalali month is Azar (the ninth).
      expect(jalali).toContain(MONTHS[lang][8])
      expect(jalali).toContain('1405')
      expect(jalali).not.toMatch(/[۰-۹٠-٩]/u)
      const text = await page.evaluate(() => document.body.innerText)
      expect(text.split(config.office.address[lang]).length - 1).toBe(1)
      await expect(page.locator('.ticket .langs-line')).toHaveText(
        config.office.languages_line[lang],
      )
      // The address wraps inside the ticket.
      const fits = await page.evaluate(() => {
        const t = document.querySelector('.ticket')?.getBoundingClientRect()
        const dd = document.querySelector('.ticket dd')?.getBoundingClientRect()
        return t !== undefined && dd !== undefined && dd.right <= t.right + 0.5 && dd.left >= t.left
      })
      expect(fits, `${String(width)} px`).toBe(true)
    }
  })

  test(`BA-8: without JavaScript the ${lang} booking, check and abroad-request pages show the heading, the hours and a working call link`, async ({
    browser,
  }) => {
    const context = await browser.newContext({ javaScriptEnabled: false })
    const page = await context.newPage()
    for (const id of ['booking', 'paused', 'check', 'abroad-done']) {
      await page.goto(state(lang, id))
      await expect(page.locator('h1').first(), id).toBeVisible()
      const tel = page.locator(`a[href="tel:${config.office.phone}"]:visible`).first()
      await expect(tel, id).toBeVisible()
      const body = await page.evaluate(() => document.body.innerText)
      expect(body, id).toContain(config.hours.opens)
    }
    await context.close()
  })

  test(`R15: the ${lang} abroad request outcome gives the configured answer and never the two-day promise`, async ({
    page,
  }) => {
    await settled(page, state(lang, 'abroad-done'))
    const body = await page.evaluate(() => document.body.innerText)
    expect(body).toContain(config.booking.abroad_answer[lang])
    for (const core of ['fa', 'en'] as const)
      expect(body).not.toContain(config.booking.request_promise[core])
  })
}
