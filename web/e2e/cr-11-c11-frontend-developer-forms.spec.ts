// (cr-11, sit round 4) The bugs of this round on the public forms, in a browser, from the gallery:
// an emptied country code (accessibility-2-10), a refused form with enlarged text (accessibility-3-1),
// marks in forced colours (accessibility-3-2, -2-5), a week's times without script (accessibility-2-4)
// and the confirmation when the font comes late (mobile-2-3).
import { paths, phoneReader, phoneRules, type Lang } from '@clinic/shared'
import { testConfig } from '@clinic/shared/fixtures'
import { expect, test, type Page } from '@playwright/test'
import { PERSON } from '../dist/fixtures/states.js'
import { baseUrl } from './support/env.js'
import * as fill from './support/fill.js'
import { reachingPast } from './support/page-check.js'

const LANGS = ['fa', 'en', 'ar', 'tg'] as const
const CORE = ['fa', 'en'] as const
const gallery = (lang: Lang, id: string) =>
  `${baseUrl('sample')}${lang === 'fa' ? '' : `/${lang}`}/_gallery/${id}/`
const WHO = { ...PERSON.en, tel: '' }
const readPhone = phoneReader(phoneRules(testConfig('sample')))

/** What a page posts on its next send; the answer is of no interest here. */
async function posted(page: Page, send: () => Promise<unknown>): Promise<URLSearchParams> {
  const bodies: string[] = []
  await page.route('**/*', (route) => {
    if (route.request().method() !== 'POST') return route.continue()
    bodies.push(route.request().postData() ?? '')
    return route.fulfill({ status: 200, contentType: 'text/html', body: '<p>sent</p>' })
  })
  await send()
  await expect.poll(() => bodies.length).toBe(1)
  await page.unrouteAll()
  return new URLSearchParams(bodies[0])
}
const refusal = (body: URLSearchParams, field: string) => {
  const part = (name: string) => body.get(`${field}${name}`) ?? ''
  return readPhone({
    number: part(''),
    country: part('_country'),
    cc: part('_cc'),
    was: part('_was'),
  })
}

for (const [name, langs, id, prefix, field, send] of [
  ['booking', LANGS, 'booking', 'b', 'tel', '#details button[type=submit]'],
  ['request', CORE, 'request', 'r', 'tel', '[data-form-region=request] button[type=submit]'],
  ['abroad', LANGS, 'abroad', 'a', 'tel', '[data-form-region=abroad] button[type=submit]'],
  ['check', LANGS, 'check', 'c', 'tel', 'main form button[type=submit]'],
  ['details', CORE, 'portal-patient-change', '', 'tel', 'main form.form button[type=submit]'],
  ['details', CORE, 'portal-patient-change', '', 'landline', 'main form.form button[type=submit]'],
  ['details', CORE, 'portal-patient-change', '', 'em_tel', 'main form.form button[type=submit]'],
] as const)
  test(`bug cr-11-sit4-accessibility-2-10 (BA-140): an emptied code is refused as the code, not as the country (${name}, ${field})`, async ({
    page,
  }) => {
    for (const lang of langs) {
      await page.goto(
        id === 'abroad' ? `${baseUrl('sample')}${paths.abroad(lang)}` : gallery(lang, id),
      )
      if (id === 'booking') {
        await page.locator('label.slot').first().click()
        await page.locator('[data-continue]').click()
        await fill.fillBooking(page, WHO)
      }
      if (id === 'request') await fill.fillRequest(page, WHO)
      if (id === 'abroad') await fill.fillAbroad(page, WHO)
      if (id === 'check') await page.locator('#c-ref').fill('48291735')
      const at = (part: string) => page.locator(`[name="${field}${part}"]`)
      await at('').fill('912 000 4321')
      await at('_cc').focus()
      await at('_cc').press('ControlOrMeta+a')
      await at('_cc').press('Backspace')
      // BA-139 stands: while the form is filled in, an empty code shows no country.
      await expect(at('_country')).toHaveValue('')
      await at('').focus()
      await expect(at('_country')).toHaveValue('')
      const body = await posted(page, () => page.locator(send).last().click())
      expect(body.get(`${field}_cc`), lang).toBe('')
      expect(refusal(body, field), `${lang} ${prefix}`).toEqual({
        ok: false,
        on: 'cc',
        code: 'required',
      })
    }
  })

test('BA-140: an emptied code does not stand in the way of a number that brings its own', async ({
  page,
}) => {
  await page.goto(gallery('en', 'request'))
  await fill.fillRequest(page, WHO)
  await page.locator('#r-tel_cc').fill('')
  await page.locator('#r-tel').fill('+964 770 123 4567')
  const body = await posted(page, () =>
    page.locator('[data-form-region=request] button[type=submit]').click(),
  )
  expect(refusal(body, 'tel')).toMatchObject({ ok: true, e164: '+9647701234567' })
})

for (const lang of LANGS)
  for (const javaScriptEnabled of [true, false])
    test(`bug cr-11-sit4-accessibility-3-1 (WCAG 1.4.4, 1.4.10): a refused form at 200% text keeps the width of the screen (${lang}, script ${javaScriptEnabled ? 'on' : 'off'})`, async ({
      browser,
    }) => {
      const context = await browser.newContext({ javaScriptEnabled, reducedMotion: 'reduce' })
      const page = await context.newPage()
      const ids = ['booking-optional-error', 'invalid', 'phone-unknown']
      if (lang === 'fa' || lang === 'en') ids.push('request-optional-error', 'request-invalid')
      for (const id of ids)
        for (const width of [320, 360]) {
          await page.setViewportSize({ width, height: 700 })
          await page.goto(gallery(lang, id))
          await expect(page.locator('.errsum a').first()).toBeVisible()
          await page.evaluate(() => {
            document.documentElement.style.fontSize = '200%'
            return document.fonts.ready
          })
          const wide = await page.evaluate(() => document.documentElement.scrollWidth)
          expect(wide, `${id} ${String(width)}`).toBeLessThanOrEqual(width)
          expect(await reachingPast(page), `${id} ${String(width)}`).toEqual([])
        }
      await context.close()
    })

for (const colorScheme of ['light', 'dark'] as const)
  test(`bugs cr-11-sit4-accessibility-3-2, -2-5 (WCAG 1.4.11): in forced colours whom, the time and the current week keep their mark (${colorScheme})`, async ({
    page,
  }) => {
    await page.emulateMedia({ forcedColors: 'active', colorScheme, reducedMotion: 'reduce' })
    const look = (selector: string, pseudo?: string) =>
      page
        .locator(selector)
        .first()
        .evaluate((el, p) => {
          const s = getComputedStyle(el, p)
          return {
            ground: s.backgroundColor,
            image: s.backgroundImage,
            ink: getComputedStyle(document.body).color,
            canvas: getComputedStyle(document.body).backgroundColor,
          }
        }, pseudo)
    for (const id of ['booking', 'booking-routine']) {
      await page.goto(gallery('en', id))
      const dot = await look('.who a.choice[aria-current]', '::before')
      expect(dot.image, id).toContain('radial-gradient')
      expect(dot.image, id).toContain(dot.ink)
      const other = await look('.who a.choice:not([aria-current])', '::before')
      expect(other.image, id).toBe('none')
    }
    for (const id of ['booking', 'portal-patient-book-time']) {
      await page.goto(gallery('en', id))
      await page.locator('.weeks > summary').click()
      const week = await look('.weeks__wk[aria-current]', '::after')
      expect(week.ground, id).toBe(week.ink)
      expect(week.ground, id).not.toBe(week.canvas)
      await page.locator('.weeks > summary').click()
      await page.locator('label.slot').first().click()
      const chosen = await look('.slot input:checked + span')
      const free = await look('.slot input:not(:checked) + span')
      expect(chosen.ground, id).not.toBe(free.ground)
    }
  })

for (const id of ['booking', 'portal-patient-book-time'] as const)
  for (const width of [360, 1280])
    test(`bug cr-11-sit4-accessibility-2-4 (WCAG 2.1.1): without script, after a time had focus, the keyboard reaches the chosen week's times (${id}, ${String(width)} px)`, async ({
      browser,
    }) => {
      const context = await browser.newContext({
        javaScriptEnabled: false,
        viewport: { width, height: 740 },
      })
      const page = await context.newPage()
      const focused = page.locator(':focus')
      for (const lang of id === 'booking' ? LANGS : CORE) {
        await page.goto(gallery(lang, id))
        await page.locator('input[name=slot]').first().focus()
        await page.locator('.weeks > summary').focus()
        await page.keyboard.press('Enter')
        await page.locator('.weeks__days a[href="#week-2-h"]').first().focus()
        await page.keyboard.press('Enter')
        // BA-150: the jump still lands on the week's heading.
        await expect(page.locator('#week-2-h')).toBeFocused()
        for (const link of await page.locator('#week-2 .pager a').all()) {
          await page.keyboard.press('Tab')
          await expect(link).toBeFocused()
        }
        await page.keyboard.press('Tab')
        await expect(focused).toHaveClass(/to-times/)
        await expect(focused).toBeInViewport({ ratio: 1 })
        const box = await focused.boundingBox()
        expect(box?.height ?? 0).toBeGreaterThanOrEqual(44)
        await page.keyboard.press('Enter')
        await expect(focused).toHaveAttribute('name', 'slot')
        await expect(focused).toBeInViewport({ ratio: 1 })
        await expect(page.locator('#week-2 :focus')).toHaveCount(1)
        await expect(page.locator('input[name=slot]:checked')).toHaveCount(0)
        await page.keyboard.press('Space')
        await expect(page.locator('#week-2 input[name=slot]:checked')).toHaveCount(1)
      }
      await context.close()
    })

test('cr-11-sit4-accessibility-2-4: with the script, which sees to it itself, there is no such link', async ({
  page,
}) => {
  for (const id of ['booking', 'portal-patient-book-time']) {
    await page.goto(gallery('en', id))
    await expect(page.locator('[data-week]:visible')).toHaveCount(1)
    await expect(page.locator('.to-times')).not.toHaveCount(0)
    await expect(page.locator('.to-times:visible')).toHaveCount(0)
  }
})

// The page with its web font, and without it: with the fallback faces of this system, with none of them
// (CI's Linux has none for Persian and Arabic), and with letters a little narrower and wider.
const FACES: Record<string, ((css: string) => string) | null> = {
  ours: null,
  'as served': (css) => css,
  'no matched font': (css) => css.replace(/src:local\([^;]*;/g, 'src:local("none here");'),
  narrower: (css) =>
    css.replace(/size-adjust:([\d.]+)%/g, (_, n) => `size-adjust:${String(+n * 0.95)}%`),
  wider: (css) =>
    css.replace(/size-adjust:([\d.]+)%/g, (_, n) => `size-adjust:${String(+n * 1.05)}%`),
}
for (const lang of LANGS)
  test(`bug cr-11-sit4-mobile-2-3 (layout shift): the warning of a visit whose time must change has one height in the fallback font and in ours (${lang})`, async ({
    browser,
  }) => {
    const heights = new Map<string, number[]>()
    for (const change of Object.values(FACES)) {
      // The page's own policy knows its style sheet by its hash.
      const page = await browser.newPage({ bypassCSP: true })
      if (change !== null) {
        await page.route(/\.woff2(\?|$)/, (route) => route.abort())
        await page.route(/\/_gallery\//, async (route) => {
          const answer = await route.fetch()
          await route.fulfill({ response: answer, body: change(await answer.text()) })
        })
      }
      for (const id of ['ticket-must-change', 'check-must-change']) {
        await page.goto(gallery(lang, id))
        await page.evaluate(() => document.fonts.ready)
        for (const width of [320, 330, 344, 360, 375, 384, 390, 400, 412, 420, 430, 450, 479]) {
          await page.setViewportSize({ width, height: 740 })
          const box = await page.locator('.notice--warn').first().boundingBox()
          const at = `${id} ${String(width)}`
          heights.set(at, [...(heights.get(at) ?? []), Math.round(box?.height ?? 0)])
        }
      }
      await page.close()
    }
    const uneven = [...heights].filter(([, h]) => new Set(h).size > 1)
    expect(uneven, Object.keys(FACES).join(', ')).toEqual([])
  })
