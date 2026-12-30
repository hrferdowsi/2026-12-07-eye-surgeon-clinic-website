// (cr-11, sit round 3) The bugs of this round in a browser, from the gallery: where the focus lands
// after a send (functional-3-01, accessibility-1, accessibility-3-1), the language ticks with
// enlarged text (accessibility-2) and the users page when the font comes late (mobile-2).
import { expect, test, type Page } from '@playwright/test'
import { portalPaths } from '@clinic/shared'
import { baseUrl } from './support/env.js'
import { checkPage } from './support/page-check.js'

const LANGS = ['fa', 'en'] as const
type L = (typeof LANGS)[number]
const path = (lang: L, id: string) => `${lang === 'fa' ? '' : '/en'}/_gallery/${id}/`
const gallery = (lang: L, id: string) => `${baseUrl('sample')}${path(lang, id)}`
const REUSED = 'portal-admin-users-password-reused'

/** The server's answer to a send: 303 to `to`, as the Worker gives it, without a fragment. */
const answers = (page: Page, address: string, to: string) =>
  page.route(`**${address}`, (route) =>
    route.fulfill({ status: 303, headers: { location: to }, body: '' }),
  )

for (const lang of LANGS)
  test(`standards 13h: the page checks pass on a password form sent twice (${lang})`, async ({
    browser,
  }) => {
    expect(await checkPage(browser, gallery(lang, REUSED))).toEqual([])
  })

test('bug cr-11-sit3-functional-3-01: the message has the focus in its open row, and the tick is the next stop', async ({
  page,
}) => {
  for (const lang of LANGS) {
    await page.goto(gallery(lang, REUSED))
    const row = page.locator('tr[data-row="5"]')
    await expect(row.getByRole('alert')).toBeFocused()
    await expect(row.getByRole('alert')).toBeInViewport()
    await page.keyboard.press('Tab')
    await expect(row.getByRole('checkbox')).toBeFocused()
    await expect(page.locator('details.issue[open]')).toHaveCount(1)
  }
})

for (const javaScriptEnabled of [true, false]) {
  const script = `script ${javaScriptEnabled ? 'on' : 'off'}`
  test(`bug cr-11-sit3-accessibility-1: a save of the online services lands on its message (${script})`, async ({
    browser,
  }) => {
    const context = await browser.newContext({ javaScriptEnabled })
    const page = await context.newPage()
    for (const lang of LANGS)
      for (const [from, press, to] of [
        ['services', '.svc__save button', 'services-unchanged'],
        ['services-saved', '.svc-every button[value="on"]', 'services-saved'],
        ['services-saved', '.svc__acts button[value="on"]', 'services-saved'],
        ['services-ask-some', 'main button[type=submit]', 'services-saved'],
      ] as const) {
        await answers(page, portalPaths.staff.switches(lang), path(lang, to))
        await page.goto(gallery(lang, from))
        await page.locator(press).first().press('Enter')
        await page.waitForURL(`**${path(lang, to)}#done`)
        await expect(page.locator('#done[role="status"]')).toBeFocused()
        await page.unrouteAll()
      }
    await context.close()
  })

  test(`bug cr-11-sit3-accessibility-3-1: acting starts and stops with the focus on the heading (${script})`, async ({
    browser,
  }) => {
    const context = await browser.newContext({ javaScriptEnabled })
    const page = await context.newPage()
    await page.setViewportSize({ width: 360, height: 640 })
    for (const lang of LANGS) {
      const homes = [
        ['services-home-assistant', 'services-home-admin'],
        ['portal-chrome-patient', 'services-home-admin'],
      ] as const
      for (const [theirs, admins] of homes) {
        await page.route(/\/staff\/admin\/act\/\d+\/$/, (route) =>
          route.fulfill({ status: 303, headers: { location: path(lang, theirs) }, body: '' }),
        )
        await page.goto(gallery(lang, 'admin-profile'))
        await page.locator('#as-reason').fill('Checking a booking')
        await page.locator('form.write button[type=submit]').press('Enter')
        await page.waitForURL(`**${path(lang, theirs)}#home-h`)
        await expect(page.locator('h1')).toBeFocused()
        // the page stays at its top, where the acting tag is
        expect(await page.evaluate(() => window.scrollY)).toBe(0)

        await answers(page, portalPaths.actStop(lang), path(lang, admins))
        await page.goto(gallery(lang, 'portal-chrome-acting'))
        await page.locator('.acting button').press('Enter')
        await page.waitForURL(`**${path(lang, admins)}#home-h`)
        await expect(page.locator('h1')).toBeFocused()
        await page.unrouteAll()
      }
      // A home opened in the ordinary way keeps the focus at the top of the page.
      await page.goto(gallery(lang, 'services-home-admin'))
      await expect(page.locator('h1')).not.toBeFocused()
    }
    await context.close()
  })
}

/** The words of the ticks that are drawn on more than one line, or past the edge of their card. */
const broken = (page: Page) =>
  page.evaluate(() => {
    const bad: string[] = []
    for (const card of document.querySelectorAll('.svc__ticks > *')) {
      const box = card.getBoundingClientRect()
      const walk = document.createTreeWalker(card, NodeFilter.SHOW_TEXT)
      for (let n = walk.nextNode(); n !== null; n = walk.nextNode()) {
        if (n.parentElement?.closest('.vh') !== null) continue
        for (const m of (n.textContent ?? '').matchAll(/\S+/g)) {
          const range = document.createRange()
          range.setStart(n, m.index)
          range.setEnd(n, m.index + m[0].length)
          const rects = [...range.getClientRects()].filter((r) => r.width > 0)
          if (new Set(rects.map((r) => Math.round(r.top))).size > 1) bad.push(`split ${m[0]}`)
          if (rects.some((r) => r.left < box.left - 0.5 || r.right > box.right + 0.5))
            bad.push(`outside ${m[0]}`)
        }
      }
    }
    return bad
  })

test('WCAG 1.4.4, 1.4.12, bug cr-11-sit3-accessibility-2: no word in the language ticks is broken', async ({
  browser,
}) => {
  test.slow()
  // The page's own policy refuses a style put in from outside.
  const page = await browser.newPage({ bypassCSP: true })
  const bad: string[] = []
  for (const lang of LANGS)
    for (const id of ['services', 'services-off', 'services-doctor'])
      for (const width of [320, 360, 430, 640, 768, 1024, 1280])
        for (const how of ['100%', '200%', 'spaced'] as const) {
          await page.setViewportSize({ width, height: 800 })
          await page.goto(gallery(lang, id))
          await page.addStyleTag({
            content:
              how === 'spaced'
                ? '* { letter-spacing: 0.12em !important; word-spacing: 0.16em !important; line-height: 1.5 !important }'
                : `html { font-size: ${how} }`,
          })
          for (const b of await broken(page))
            bad.push(`${lang} ${id} ${String(width)} ${how}: ${b}`)
          const wide = await page.evaluate(
            () => document.documentElement.scrollWidth - window.innerWidth,
          )
          if (wide > 0) bad.push(`${lang} ${id} ${String(width)} ${how}: ${String(wide)} px wide`)
        }
  await page.close()
  expect(bad).toEqual([])
})

test('DS-186: at the usual text size the ticks stay two to a row on a phone and four from 40rem', async ({
  page,
}) => {
  for (const lang of LANGS)
    for (const [width, columns] of [
      [320, 2],
      [360, 2],
      [430, 2],
      [768, 4],
      [1024, 4],
      [1280, 4],
    ] as const) {
      await page.setViewportSize({ width, height: 800 })
      await page.goto(gallery(lang, 'services'))
      const lefts = await page
        .locator('.svc__ticks')
        .first()
        .locator('> *')
        .evaluateAll((all) => all.map((x) => Math.round(x.getBoundingClientRect().left)))
      expect(new Set(lefts).size, `${lang} ${String(width)}`).toBe(columns)
    }
})

test('bug cr-11-sit3-mobile-2: the users page does not move when the font comes late', async ({
  page,
}) => {
  test.slow()
  await page.route(/\.woff2(\?|$)/, async (route) => {
    await new Promise((done) => setTimeout(done, 900))
    await route.continue()
  })
  const moved: string[] = []
  for (const width of [320, 360, 390, 412, 430, 440, 479, 480, 600])
    for (const lang of LANGS) {
      await page.setViewportSize({ width, height: 740 })
      await page.goto(gallery(lang, 'admin-users'), { waitUntil: 'commit' })
      await page.evaluate(() => document.fonts.ready)
      await page.waitForLoadState('load')
      await page.waitForTimeout(200)
      const shift = await page.evaluate(
        () =>
          new Promise<number>((done) => {
            let sum = 0
            new PerformanceObserver((list) => {
              for (const e of list.getEntries()) sum += Number(Reflect.get(e, 'value'))
            }).observe({ type: 'layout-shift', buffered: true })
            setTimeout(() => {
              done(sum)
            }, 100)
          }),
      )
      if (shift > 0.05) moved.push(`${lang} ${String(width)}: ${shift.toFixed(3)}`)
    }
  expect(moved).toEqual([])
})
