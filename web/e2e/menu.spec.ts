// (cr-4-4, cr-4-T4) DS-35, the menu's behaviour, the user's bug cr-4-4 (the menu and the language
// panel open together, overlapping). (a) A tap or click anywhere outside the panel closes it, with
// JavaScript on and off. (b) Escape closes it and focus is on the menu button. (c) Tab past the
// panel's last stop, or Shift+Tab back past its first, closes it. (d) Pressing the button again
// closes it. (e) While it is open a dark scrim covers the rest of the page and nothing else in the
// header opens. (f) Links in the closed menu are not Tab stops. At 360 and 1280 px, Persian and
// English, on the home page and on an inner page; axe with the menu open.
import { expect, test, type Page } from '@playwright/test'
import { baseUrl } from './support/env.js'
import { axe, settle, type Problems } from './support/page-check.js'

const PAGES = {
  fa: ['/fa/', '/strabismus/children/'],
  en: ['/en/', '/en/office/'],
} as const
const WIDTHS = [360, 1280] as const

const MENU = 'header details.menu'
const BUTTON = `${MENU} > summary`
const LINKS = `${MENU} nav a`
const WIDE = `${MENU} .mareas--wide`

const isOpen = (page: Page) => page.locator(MENU).evaluate((d) => (d as HTMLDetailsElement).open)

async function load(page: Page, path: string, width: number): Promise<void> {
  await page.setViewportSize({ width, height: width < 768 ? 640 : 800 })
  await page.goto(`${baseUrl('sample')}${path}`)
  await page.evaluate(() => document.fonts.ready)
  await settle(page)
}

/** A point outside the panel and its button, near the screen's bottom corner at the start side,
 *  where a link or the action bar lies under the scrim. */
async function outside(page: Page): Promise<{ x: number; y: number }> {
  return page.evaluate((sel) => {
    const panel = document.querySelector(`${sel} nav`)?.getBoundingClientRect()
    const rtl = document.documentElement.dir === 'rtl'
    const x = rtl ? innerWidth - 12 : 12
    const y = innerHeight - 12
    if (
      panel !== undefined &&
      x >= panel.left &&
      x <= panel.right &&
      y >= panel.top &&
      y <= panel.bottom
    )
      throw new Error('the chosen point is inside the panel')
    return { x, y }
  }, MENU)
}

for (const [lang, paths] of Object.entries(PAGES))
  for (const path of paths)
    for (const width of WIDTHS) {
      const where = `${path} at ${String(width)} px`

      test(`DS-35 (a, d, e) ${lang}, JavaScript off: a tap outside the panel or a second press closes the menu; a scrim covers the page; the language panel stays closed (${where})`, async ({
        browser,
      }) => {
        const context = await browser.newContext({ javaScriptEnabled: false })
        const page = await context.newPage()
        try {
          await load(page, path, width)
          const url = page.url()
          // (a) Outside tap: it lands on the scrim, not on what lies under it.
          await page.locator(BUTTON).click()
          expect(await isOpen(page)).toBe(true)
          const p = await outside(page)
          expect(
            await page.evaluate(
              ({ x, y, sel }) => document.elementFromPoint(x, y)?.closest(sel) !== null,
              { ...p, sel: BUTTON },
            ),
            'the scrim takes the tap',
          ).toBe(true)
          await page.mouse.click(p.x, p.y)
          expect(await isOpen(page), 'closed by the outside tap').toBe(false)
          expect(page.url(), 'nothing under the scrim was followed').toBe(url)
          // (d) A second press of the button.
          await page.locator(BUTTON).click()
          expect(await isOpen(page)).toBe(true)
          await page.locator(BUTTON).click()
          expect(await isOpen(page), 'closed by the second press').toBe(false)
          // (e) The scrim, and nothing else in the header that opens.
          await page.locator(BUTTON).click()
          const scrim = await page.locator(BUTTON).evaluate((el) => {
            const s = getComputedStyle(el, '::before')
            return { content: s.content, position: s.position, background: s.backgroundColor }
          })
          expect(scrim).toEqual({
            content: '""',
            position: 'fixed',
            background: 'rgba(8, 20, 15, 0.5)',
          })
          // (cr-10-1, DS-94) The language panel is closed while the menu is open.
          await expect(page.locator('details.lang')).toHaveJSProperty('open', false)
        } finally {
          await context.close()
        }
      })

      test(`DS-35 (a, b, c, d) ${lang}, JavaScript on: outside tap, Escape (focus on the button), Tab past the last link, Shift+Tab before the first, a second press and a followed link each close the menu (${where})`, async ({
        page,
      }) => {
        await load(page, path, width)
        const url = page.url()
        const button = page.locator(BUTTON)
        // (a) Outside tap.
        await button.click()
        expect(await isOpen(page)).toBe(true)
        const p = await outside(page)
        await page.mouse.click(p.x, p.y)
        expect(await isOpen(page), '(a) outside tap').toBe(false)
        expect(page.url()).toBe(url)
        // (d) A second press.
        await button.click()
        await button.click()
        expect(await isOpen(page), '(d) second press').toBe(false)
        // (b) Opened by Enter, closed by Escape; focus on the button.
        await button.focus()
        await page.keyboard.press('Enter')
        expect(await isOpen(page)).toBe(true)
        await page.keyboard.press('Tab')
        await expect(page.locator(LINKS).first()).toBeFocused()
        await page.keyboard.press('Escape')
        expect(await isOpen(page), '(b) Escape').toBe(false)
        await expect(button).toBeFocused()
        // (c) Tab past the last link.
        await page.keyboard.press('Enter')
        // (cr-11-T86, BA-120) The rendered links, then below 64rem the closed group's row.
        const stops = page.locator(`${MENU} nav :is(a, summary):visible`)
        const count = await stops.count()
        expect(count).toBe(width < 1024 ? 9 : 8 + (await page.locator(`${WIDE} a`).count()))
        for (let i = 0; i < count; i++) await page.keyboard.press('Tab')
        await expect(stops.last()).toBeFocused()
        await page.keyboard.press('Tab')
        expect(await isOpen(page), '(c) Tab past the last link').toBe(false)
        expect(
          await page.evaluate(
            (sel) => document.querySelector(sel)?.contains(document.activeElement),
            MENU,
          ),
          'focus moved on, out of the menu',
        ).toBe(false)
        // (c) Shift+Tab back before the first link.
        await button.focus()
        await page.keyboard.press('Enter')
        await page.keyboard.press('Tab')
        await expect(page.locator(LINKS).first()).toBeFocused()
        await page.keyboard.press('Shift+Tab')
        expect(await isOpen(page), '(c) Shift+Tab before the first link').toBe(false)
        await expect(button).toBeFocused()
        // Following a link closes the menu (the navigation itself is stopped here, after the
        // page's own handler, so the same page can be looked at).
        await button.click()
        await page.evaluate(() => {
          window.addEventListener('click', (e) => {
            e.preventDefault()
          })
        })
        await page.locator(LINKS).nth(1).click()
        expect(await isOpen(page), 'a followed link').toBe(false)
      })

      if (path !== '/fa/' && path !== '/en/')
        test(`cr-10-accessibility-3, DS-35 (a) ${lang}: a click on the strip above the header closes the open menu, with JavaScript on and off (${where})`, async ({
          browser,
        }) => {
          for (const js of [true, false]) {
            const context = await browser.newContext({ javaScriptEnabled: js })
            const page = await context.newPage()
            await load(page, path, width)
            const url = page.url()
            const signIn = await page.locator('.top__signin').boundingBox()
            // An empty part of the strip, and the sign-in link in it.
            for (const x of [width / 2, (signIn?.x ?? 0) + (signIn?.width ?? 0) / 2]) {
              await page.locator(BUTTON).click()
              expect(await isOpen(page)).toBe(true)
              await page.mouse.click(x, 20)
              expect(await isOpen(page), `x ${String(x)}`).toBe(false)
              expect(page.url()).toBe(url)
            }
            await context.close()
          }
        })

      test(`DS-35 (f) ${lang}: links in the closed menu are not Tab stops, with JavaScript on and off (${where})`, async ({
        browser,
      }) => {
        for (const js of [true, false]) {
          const context = await browser.newContext({ javaScriptEnabled: js })
          const page = await context.newPage()
          try {
            await load(page, path, width)
            const total = await page.locator(LINKS).count()
            expect(total).toBeGreaterThan(5)
            // Tab from the top of the page past the menu button and well into the page.
            let reachedButton = false
            for (let i = 0; i < 40; i++) {
              await page.keyboard.press('Tab')
              const at = await page.evaluate(
                ({ menu, button }) => ({
                  inMenu:
                    document.activeElement?.closest(menu) !== null &&
                    document.activeElement?.matches(button) !== true,
                  button: document.activeElement?.matches(button) === true,
                }),
                { menu: MENU, button: BUTTON },
              )
              expect(at.inMenu, `JavaScript ${js ? 'on' : 'off'}: Tab ${String(i + 1)}`).toBe(false)
              reachedButton ||= at.button
            }
            expect(reachedButton, 'the button itself is a Tab stop').toBe(true)
          } finally {
            await context.close()
          }
        }
      })

      test(`DS-35, criterion 9 ${lang}: axe finds no violation with the menu open (${where})`, async ({
        page,
      }) => {
        await load(page, path, width)
        await page.locator(BUTTON).click()
        await expect(page.locator(LINKS).first()).toBeVisible()
        await settle(page)
        const problems: Problems = []
        await axe(page, `${where}, menu open`, problems)
        expect(problems).toEqual([])
      })
    }
