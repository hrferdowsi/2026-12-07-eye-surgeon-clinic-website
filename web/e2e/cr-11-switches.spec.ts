// (cr-11-T128; BA-149, BA-106, MK-88, DS-186 to DS-189) The list of online services, its question and
// the reminder in a browser, from the gallery: what each form sends with the script on and off, the
// keyboard, target sizes, the save bar, small screens and enlarged text, and late files.
import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'
import { baseUrl } from './support/env.js'
import { checkPage } from './support/page-check.js'

const LANGS = ['fa', 'en'] as const
type L = (typeof LANGS)[number]
const WCAG = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']
const gallery = (lang: L, id: string) =>
  `${baseUrl('sample')}${lang === 'fa' ? '' : '/en'}/_gallery/${id}/`
const STATES = [
  'services',
  'services-saved',
  'services-off',
  'services-unchanged',
  'services-failed',
  'services-doctor',
  'services-ask-some',
  'services-ask-all',
  'services-ask-one',
  'services-ask-mixed',
  'services-home-assistant',
  'services-home-admin',
  'services-home-doctor',
]

for (const lang of LANGS)
  for (const id of STATES) {
    test(`cr-11-T128, standards 13h: the page checks pass on ${id} (${lang})`, async ({
      browser,
    }) => {
      expect(await checkPage(browser, gallery(lang, id))).toEqual([])
    })
    test(`cr-11-T128: axe finds nothing on ${id} (${lang})`, async ({ page }) => {
      await page.emulateMedia({ reducedMotion: 'reduce' })
      await page.goto(gallery(lang, id))
      for (const fold of await page.locator('main details > summary').all()) await fold.click()
      const { violations } = await new AxeBuilder({ page }).withTags(WCAG).analyze()
      expect(violations.map((v) => `${v.id}: ${v.nodes[0]?.html ?? ''}`)).toEqual([])
    })
  }

const posted = async (page: Page, act: () => Promise<unknown>): Promise<URLSearchParams> => {
  let body: string | undefined
  await page.route('**/staff/switches/', (route) => {
    body = route.request().postData() ?? ''
    return route.fulfill({ status: 200, contentType: 'text/html', body: '<p id="sent">ok</p>' })
  })
  await act()
  // The answer's page, not only the request: a goto while the send is under way is interrupted by it.
  await expect(page.locator('#sent')).toBeVisible()
  await page.waitForLoadState()
  return new URLSearchParams(body)
}
const without = (sent: URLSearchParams, ...names: string[]) =>
  [...sent].filter(([n]) => !names.includes(n)).map(([n, v]) => `${n}=${v}`)

for (const javaScriptEnabled of [true, false])
  test(`DS-187, BA-149: every way to change the list sends its own words (script ${javaScriptEnabled ? 'on' : 'off'})`, async ({
    browser,
  }) => {
    const page = await (await browser.newContext({ javaScriptEnabled })).newPage()
    for (const lang of LANGS) {
      // Enter in a tick saves the ticks.
      await page.goto(gallery(lang, 'services'))
      const tick = page.locator('input[name="booking.public"][value="ar"]')
      await tick.focus()
      await page.keyboard.press('Space')
      await expect(tick).not.toBeChecked()
      let sent = await posted(page, () => page.keyboard.press('Enter'))
      expect(without(sent, 'csrf', 'was')).toEqual([
        'booking.public=fa',
        'booking.public=en',
        'booking.public=tg',
        'booking.portal=fa',
        'booking.portal=en',
        'call.public=fa',
        'call.public=en',
        'abroad.public=fa',
        'abroad.public=en',
        'abroad.public=ar',
        'abroad.public=tg',
      ])
      expect(sent.has('was')).toBe(true)
      // A row's own button sends its row and nothing of the ticks.
      await page.goto(gallery(lang, 'services-saved'))
      sent = await posted(page, () =>
        page.locator('.svc__row').first().locator('button[value="on"]').click(),
      )
      expect(without(sent, 'csrf').sort()).toEqual(['row=booking.public', 'set=on'])
      await page.goto(gallery(lang, 'services-saved'))
      sent = await posted(page, () => page.locator('.svc-every button[value="on"]').click())
      expect(without(sent, 'csrf')).toEqual(['all=on'])
      // The question sends the change it was asked about.
      await page.goto(gallery(lang, 'services-ask-some'))
      sent = await posted(page, () => page.locator('main button[type=submit]').click())
      expect([...sent.keys()].sort()).toEqual(['change', 'csrf'])
    }
    await page.context().close()
  })

test('DS-186, DS-187: Tab goes through a row from its languages to its button, in the order seen', async ({
  page,
}) => {
  for (const lang of LANGS) {
    await page.goto(gallery(lang, 'services'))
    await page.locator('input[type=checkbox]').first().focus()
    const seen: string[] = []
    for (let i = 0; i < 9; i++) {
      seen.push(
        await page.evaluate(() => {
          const a = document.activeElement
          return a instanceof HTMLInputElement
            ? `${a.name} ${a.value}`
            : (a?.getAttribute('form') ?? '?')
        }),
      )
      await page.keyboard.press('Tab')
    }
    expect(seen).toEqual([
      'booking.public fa',
      'booking.public en',
      'booking.public ar',
      'booking.public tg',
      'svc-0',
      'booking.portal fa',
      'booking.portal en',
      'svc-1',
      'call.public fa',
    ])
  }
})

test('DS-186: each language is a target of at least 44 px, and says its service and place', async ({
  page,
}) => {
  for (const width of [320, 360, 768, 1280]) {
    await page.setViewportSize({ width, height: 800 })
    for (const lang of LANGS) {
      await page.goto(gallery(lang, 'services-saved'))
      for (const box of await page.locator('.svc__lang').all()) {
        const b = await box.boundingBox()
        expect(b?.height).toBeGreaterThanOrEqual(44)
        expect(b?.width).toBeGreaterThanOrEqual(44)
      }
    }
  }
  await expect(
    page.getByRole('checkbox', { name: 'Online booking, Public site, Arabic', exact: true }),
  ).not.toBeChecked()
  await expect(
    page.getByRole('button', {
      name: /^Turn on in all languages ?: Online booking, Public site$/,
    }),
  ).toBeVisible()
})

test('DS-187: at 360 px the save bar stays in view and never covers what has the focus', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.setViewportSize({ width: 360, height: 640 })
  for (const lang of LANGS) {
    await page.goto(gallery(lang, 'services-saved'))
    await page.locator('.svc input[type=checkbox]').first().focus()
    const stops = await page.locator('.svc__rows :is(input, button)').count()
    const hidden: string[] = []
    for (const way of ['Tab', 'Shift+Tab'])
      for (let i = 1; i < stops; i++) {
        await page.keyboard.press(way)
        const under = await page.evaluate(() => {
          const a = document.activeElement
          const bar = document.querySelector('.svc__save')
          if (a === null || bar === null) return 'no element'
          const control = (a.closest('label') ?? a).getBoundingClientRect()
          const top = bar.getBoundingClientRect().top
          return control.bottom > top + 1 || control.top < 0 ? (a.getAttribute('name') ?? '') : null
        })
        if (under !== null) hidden.push(`${lang} ${way} ${under}`)
      }
    expect(hidden).toEqual([])
    await expect(page.locator('.svc__save button')).toBeInViewport()
  }
})

for (const lang of LANGS)
  for (const width of [320, 360, 412, 768, 1280])
    test(`DS-186, DS-188: no sideways scroll, the number on one line, at 100% and 200% text: ${lang} ${String(width)} px`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 800 })
      for (const id of [
        'services-saved',
        'services-doctor',
        'services-ask-all',
        'services-home-admin',
      ])
        for (const size of [100, 200]) {
          await page.goto(gallery(lang, id))
          await page.evaluate((s) => {
            document.documentElement.style.fontSize = `${String(s)}%`
            document.querySelectorAll('main details').forEach((d) => {
              d.setAttribute('open', '')
            })
          }, size)
          const wide = await page.evaluate(() => ({
            page: document.documentElement.scrollWidth - document.documentElement.clientWidth,
            split: [...document.querySelectorAll('.preview .notice bdi')].filter((b) => {
              const r = document.createRange()
              r.selectNodeContents(b)
              return new Set([...r.getClientRects()].map((x) => Math.round(x.top))).size > 1
            }).length,
          }))
          expect(`${id} ${String(size)}: ${String(wide.page)}`).toBe(`${id} ${String(size)}: 0`)
          if (size === 100 && width >= 360) expect(wide.split).toBe(0)
        }
    })

test('cr-11-T128, CLS: fonts and scripts that come late move nothing', async ({ page }) => {
  test.slow()
  await page.route(/\.(woff2|js)(\?|$)/, async (route) => {
    await new Promise((done) => setTimeout(done, 700))
    await route.continue()
  })
  for (const width of [320, 360, 412, 768, 1280]) {
    await page.setViewportSize({ width, height: 800 })
    for (const lang of LANGS)
      for (const id of ['services-saved', 'services-ask-all', 'services-home-doctor']) {
        await page.goto(gallery(lang, id))
        await page.evaluate(() => document.fonts.ready)
        await page.waitForTimeout(300)
        const shift = await page.evaluate(
          () =>
            new Promise<number>((done) => {
              let sum = 0
              new PerformanceObserver((list) => {
                for (const e of list.getEntries()) sum += (e as unknown as { value: number }).value
              }).observe({ type: 'layout-shift', buffered: true })
              setTimeout(() => {
                done(sum)
              }, 100)
            }),
        )
        expect(shift, `${lang} ${id} ${String(width)}`).toBeLessThanOrEqual(0.1)
      }
  }
})
