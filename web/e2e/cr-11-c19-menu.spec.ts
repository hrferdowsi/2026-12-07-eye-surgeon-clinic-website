// (build cycle 19, bug cr-11-sit11-mobile-5; BA-158, BA-72, BA-113) What is in a menu of the portal can
// be pressed, by mouse and by finger, and the menu still closes where it did. WebKit gives the focus of
// a pressed link or button to the nearest ancestor that takes it, <main>, before the click: the menu
// took that for leaving it and closed under the finger. In both engines where they are installed.
import { existsSync } from 'node:fs'
import { expect, test, webkit, type Locator, type Page } from '@playwright/test'
import { baseUrl } from './support/env.js'

const ENGINES = existsSync(webkit.executablePath())
  ? (['chromium', 'webkit'] as const)
  : (['chromium'] as const)
const LANGS = ['fa', 'en'] as const
type Lang = (typeof LANGS)[number]
const prefix = (lang: Lang) => (lang === 'fa' ? '' : '/en')
const gallery = (lang: Lang, id: string) => `${baseUrl('sample')}${prefix(lang)}/_gallery/${id}/`

/** A phone pressed by finger, and a desktop window pressed by mouse. */
const PRESSES = [
  {
    how: 'tap',
    options: { viewport: { width: 390, height: 800 }, hasTouch: true, isMobile: true },
    press: (l: Locator) => l.tap(),
  },
  {
    how: 'click',
    options: { viewport: { width: 1280, height: 900 } },
    press: (l: Locator) => l.click(),
  },
] as const
type Press = (l: Locator) => Promise<void>

/** Opens the menu of the visit, as its reader does; on a phone the row opens first. */
async function visitMenu(page: Page, press: Press, lang: Lang, id: number): Promise<Locator> {
  await page.goto(gallery(lang, 'portal-staff-visits'))
  const visit = page.locator(`li.visit[data-row=b${String(id)}]`)
  const row = visit.locator('.v__sum')
  if ((await row.isVisible()) && !(await visit.locator('.v__body').isVisible())) await press(row)
  const menu = visit.locator('details.vmenu').filter({ visible: true })
  await press(menu.locator('> summary'))
  await expect(menu).toHaveAttribute('open', '')
  return menu
}

/** Opens the profile menu in the header of the same page. */
async function profileMenu(page: Page, press: Press, lang: Lang): Promise<Locator> {
  await page.goto(gallery(lang, 'portal-staff-visits'))
  const menu = page.locator('details.me')
  await press(menu.locator('> summary'))
  await expect(menu).toHaveAttribute('open', '')
  return menu
}

/** A point of the window where the page is empty: no control, and not the menu. Away from the sides,
 *  where a Persian page in WebKit has its scroll bar. The open profile menu covers the page with its
 *  pill's own layer, which takes the press. */
const empty = (page: Page) =>
  page.evaluate(() => {
    const cover = document.querySelector('details.me[open] > summary')
    const full = 'a, button, summary, input, select, textarea, label, details[data-menu]'
    for (let y = innerHeight - 4; y > 0; y -= 4)
      for (let x = 24; x < innerWidth - 24; x += 4) {
        const at = document.elementFromPoint(x, y)
        if (at !== null && (at === cover || !at.closest(full))) return { x, y }
      }
    throw new Error('no empty place in the window')
  })

/** Presses, and says what the browser then asked the server for. Every answer is a plain page. */
async function asked(page: Page, press: Press, l: Locator): Promise<string> {
  const request = page.waitForRequest((r) => !r.url().includes('/assets/'), { timeout: 5_000 })
  await press(l)
  const r = await request
  return `${r.method()} ${new URL(r.url()).pathname}`
}

for (const engine of ENGINES)
  for (const { how, options, press } of PRESSES) {
    const pressAt = (page: Page, { x, y }: { x: number; y: number }) =>
      how === 'tap' ? page.touchscreen.tap(x, y) : page.mouse.click(x, y)
    const each = (name: string, body: (page: Page) => Promise<void>) => {
      test(`${name} (${engine}, ${how})`, async ({ playwright }) => {
        const browser = await playwright[engine].launch()
        try {
          const page = await browser.newPage({
            locale: 'fa',
            reducedMotion: 'reduce',
            serviceWorkers: 'block',
            ...options,
          })
          // The test server has the gallery's pages only; what a press asks for is answered here.
          await page.route(
            (u) => !/\/(?:_gallery|assets)\//.test(u.pathname),
            (route) =>
              route.fulfill({ contentType: 'text/html; charset=utf-8', body: '<p>The answer</p>' }),
          )
          await body(page)
        } finally {
          await browser.close()
        }
      })
    }

    for (const lang of LANGS) {
      const at = `${prefix(lang)}/staff`

      each(
        `bug cr-11-sit11-mobile-5 ${lang}: "Cancel" in a visit's menu opens its question`,
        async (page) => {
          await page.route('**/staff/bookings/26/cancel/', async (route) =>
            route.fulfill({
              response: await route.fetch({ url: gallery(lang, 'portal-staff-cancel') }),
            }),
          )
          const menu = await visitMenu(page, press, lang, 26)
          await press(menu.locator('a[data-dialog-link]'))
          await expect(page.getByRole('alertdialog')).toBeVisible()
        },
      )

      each(
        `bug cr-11-sit11-mobile-5 ${lang}: every link and button of a visit's menu does what it says`,
        async (page) => {
          for (const [id, sel, want] of [
            [26, 'a[href$="/time/"]', `GET ${at}/bookings/26/time/`],
            [26, 'a[href$="/edit/"]', `GET ${at}/bookings/26/edit/`],
            [23, 'a[href*="/visits/#pay-"]', `GET ${at}/patients/17/visits/`],
            [25, 'form[action$="/confirm/"] button', `POST ${at}/bookings/25/confirm/`],
            [26, 'form[action$="/state/"] button', `POST ${at}/bookings/26/state/`],
          ] as const) {
            const menu = await visitMenu(page, press, lang, id)
            expect
              .soft(await asked(page, press, menu.locator(sel)).catch(() => 'nothing'))
              .toBe(want)
          }
        },
      )

      each(
        `bug cr-11-sit11-mobile-5 ${lang}: "Move to another doctor", then "Move" sends its form`,
        async (page) => {
          const menu = await visitMenu(page, press, lang, 26)
          await press(menu.locator('.move > summary'))
          const button = menu.locator('.move button')
          await expect(button).toBeVisible()
          expect(await asked(page, press, button)).toBe(`POST ${at}/bookings/26/move/`)
        },
      )

      each(
        `BA-113 ${lang}: the links and the button of the profile menu can be pressed`,
        async (page) => {
          for (const [sel, want] of [
            ['a[href$="/staff/profile/"]', `GET ${at}/profile/`],
            ['a[href$="/password/"]', `GET ${prefix(lang)}/password/`],
            ['.me__out button', `POST ${prefix(lang)}/sign-out/`],
          ] as const) {
            const menu = await profileMenu(page, press, lang)
            expect
              .soft(await asked(page, press, menu.locator(sel)).catch(() => 'nothing'))
              .toBe(want)
          }
        },
      )

      each(
        `${lang}: the other menus of the portal, of a request and of a message, can be pressed`,
        async (page) => {
          await page.goto(gallery(lang, 'portal-staff-find'))
          const request = page.locator('details.vmenu').first()
          const summary = request.locator('> summary')
          await press(summary)
          expect
            .soft(await asked(page, press, request.locator('a')).catch(() => 'nothing'))
            .toBe(`GET ${at}/requests/18/edit/`)
          await page.goto(gallery(lang, 'portal-staff-find'))
          await press(summary)
          expect
            .soft(await asked(page, press, request.locator('button')).catch(() => 'nothing'))
            .toBe(`POST ${at}/requests/18/closed/`)

          const message = page.locator('details.bubble__menu').first()
          await page.goto(gallery(lang, 'staff-thread'))
          await press(message.locator('> summary'))
          expect
            .soft(
              await asked(page, press, message.locator('form[action$="/withdraw/"] button')).catch(
                () => 'nothing',
              ),
            )
            .toBe(`POST ${at}/messages/321/withdraw/`)
          await page.goto(gallery(lang, 'staff-thread'))
          await press(message.locator('> summary'))
          await press(message.locator('.more > summary'))
          await press(message.locator('textarea'))
          await expect(message.locator('textarea')).toBeFocused()
          expect(await asked(page, press, message.locator('.more button'))).toBe(
            `POST ${at}/messages/321/edit/`,
          )
        },
      )

      for (const [what, open] of [
        ["a visit's menu", (page: Page) => visitMenu(page, press, lang, 26)],
        ['the profile menu', (page: Page) => profileMenu(page, press, lang)],
      ] as const)
        each(
          `${lang}: ${what} closes at a press on an empty part of the page or on another control, when Tab leaves it, and with Escape`,
          async (page) => {
            const closed = (menu: Locator, why: string) =>
              expect(menu, why).not.toHaveAttribute('open')

            let menu = await open(page)
            await pressAt(page, await empty(page))
            await closed(menu, 'a press on an empty part')

            menu = await open(page)
            const other = page.locator('summary.vfold').first()
            await other.scrollIntoViewIfNeeded()
            const box = (await other.boundingBox()) ?? { x: 0, y: 0, width: 0, height: 0 }
            await pressAt(page, { x: box.x + box.width / 2, y: box.y + box.height / 2 })
            await closed(menu, 'a press on another control')

            // WebKit passes links by with Tab alone, as Safari does unless it is told otherwise.
            menu = await open(page)
            await menu.locator('a, button, summary').filter({ visible: true }).last().focus()
            await expect(menu).toHaveAttribute('open', '')
            await page.keyboard.press(engine === 'webkit' ? 'Alt+Tab' : 'Tab')
            await closed(menu, 'Tab')
            await expect(menu.locator(':focus')).toHaveCount(0)

            menu = await open(page)
            await page.keyboard.press('Escape')
            await closed(menu, 'Escape')
            await expect(menu.locator('> summary')).toBeFocused()

            // Escape from inside the menu.
            menu = await open(page)
            await menu.locator('a').first().focus()
            await page.keyboard.press('Escape')
            await closed(menu, 'Escape from a link')
            await expect(menu.locator('> summary')).toBeFocused()
          },
        )
    }

    each(
      'the header of the public pages: the links of the language and the menu panel can be pressed',
      async (page) => {
        for (const [panel, link] of [
          ['details.lang', 'a[hreflang=en]'],
          ['details.menu', 'a[href="/office/"]'],
        ] as const) {
          await page.unrouteAll()
          await page.goto(`${baseUrl('sample')}/strabismus/children/`)
          await press(page.locator(`${panel} > summary`))
          const a = page.locator(panel).locator(link).first()
          const href = (await a.getAttribute('href')) ?? ''
          await press(a)
          await page.waitForURL((u) => u.pathname === href, { timeout: 5_000 })
        }
      },
    )
  }
