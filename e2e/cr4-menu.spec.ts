// cr-4-4 regression (the user's bug: the menu did not close and overlapped the language list): DS-35 (a) to (f)
// at 360 and 1280 px, in Persian and English. (a) a tap or click outside the panel closes it, with JavaScript on
// and off; (b) Escape closes it and focus is on the button; (c) Tab past the last link or Shift-Tab back past the
// first closes it; (d) a second press closes it; (e) one thing opens in the header, so the menu panel and a
// language list can never overlap; (f) links of a closed menu are not Tab stops.
import { expect, test, type Page } from '@playwright/test'
import {
  box,
  isMenuOpen,
  langControl,
  langLinks,
  lp,
  menuButton,
  menuDetails,
  menuPanel,
  must,
  openMenu,
} from './cr4-support.js'

const CASES = [
  { lang: 'fa', width: 360, height: 700 },
  { lang: 'fa', width: 1280, height: 800 },
  { lang: 'en', width: 360, height: 700 },
  { lang: 'en', width: 1280, height: 800 },
] as const

/** A point inside the viewport that is outside the open panel and outside the header (on the page below). */
async function pointOutside(page: Page) {
  const panel = await box(menuPanel(page), 'the open panel')
  const vp = must(page.viewportSize(), 'the viewport')
  const header = await box(page.locator('header.top'), 'the header')
  const candidates = [
    { x: 4, y: vp.height - 6 },
    { x: vp.width - 6, y: vp.height - 6 },
    { x: 4, y: Math.min(vp.height - 6, header.y + header.height + 8) },
    { x: vp.width - 6, y: Math.min(vp.height - 6, header.y + header.height + 8) },
  ]
  const free = candidates.find(
    (c) =>
      c.x < panel.x || c.x > panel.x + panel.width || c.y > panel.y + panel.height || c.y < panel.y,
  )
  return must(free, 'a point outside the panel')
}

for (const { lang, width, height } of CASES) {
  const tag = `DS-35 ${lang} at ${String(width)} px`
  const home = `${lp(lang)}/office/`

  test.describe(tag, () => {
    test.use({ viewport: { width, height } })

    test(`${tag} (a): a tap or click outside the panel closes the menu and goes nowhere`, async ({
      page,
    }) => {
      await page.goto(home)
      await openMenu(page)
      const at = await pointOutside(page)
      await page.mouse.click(at.x, at.y)
      await expect.poll(() => isMenuOpen(page)).toBe(false)
      await expect(menuPanel(page)).toBeHidden()
      expect(new URL(page.url()).pathname, 'the outside tap did not follow a link').toBe(home)
    })

    test(`${tag} (a): the outside tap closes the menu with JavaScript off`, async ({
      browser,
      baseURL,
    }) => {
      const ctx = await browser.newContext({
        javaScriptEnabled: false,
        baseURL: must(baseURL, 'baseURL'),
        viewport: { width, height },
      })
      try {
        const page = await ctx.newPage()
        await page.goto(home)
        await menuButton(page).click()
        await expect(menuPanel(page)).toBeVisible()
        const at = await pointOutside(page)
        await page.mouse.click(at.x, at.y)
        await expect(menuPanel(page)).toBeHidden()
        expect(new URL(page.url()).pathname).toBe(home)
      } finally {
        await ctx.close()
      }
    })

    test(`${tag} (b): Escape closes the menu and focus is on the menu button`, async ({ page }) => {
      await page.goto(home)
      await openMenu(page)
      await menuPanel(page).getByRole('link').first().focus()
      await page.keyboard.press('Escape')
      await expect.poll(() => isMenuOpen(page)).toBe(false)
      await expect(menuButton(page)).toBeFocused()
    })

    test(`${tag} (c): Tab past the last link closes the menu`, async ({ page }) => {
      await page.goto(home)
      await openMenu(page)
      // (cr-11-T86) The last stop is the closed row of areas below 1024 px, a link from there.
      await menuPanel(page).locator('a, summary').filter({ visible: true }).last().focus()
      await page.keyboard.press('Tab')
      await expect.poll(() => isMenuOpen(page)).toBe(false)
    })

    test(`${tag} (c): Shift-Tab back past the first link closes the menu`, async ({ page }) => {
      await page.goto(home)
      await openMenu(page)
      await menuPanel(page).getByRole('link').first().focus()
      await page.keyboard.press('Shift+Tab')
      await expect.poll(() => isMenuOpen(page)).toBe(false)
    })

    test(`${tag} (d): pressing the button again closes the menu`, async ({ page }) => {
      await page.goto(home)
      await openMenu(page)
      await menuButton(page).click()
      await expect.poll(() => isMenuOpen(page)).toBe(false)
      await expect(menuPanel(page)).toBeHidden()
      // and it opens again afterwards
      await menuButton(page).click()
      await expect(menuPanel(page)).toBeVisible()
    })

    test(`${tag} (e), DS-94: the menu and the language panel are never both open`, async ({
      page,
    }) => {
      await page.goto(home)
      await openMenu(page)
      // The scrim lies over the control on the home page, so the keyboard opens it.
      await langControl(page).focus()
      await page.keyboard.press('Enter')
      await expect(langLinks(page).first()).toBeVisible()
      await expect.poll(() => isMenuOpen(page)).toBe(false)
      // The layer that closes the language panel covers the menu button of an inner page.
      await menuButton(page).focus()
      await langControl(page).evaluate(
        (el) =>
          new Promise<void>((done) => {
            el.parentElement?.addEventListener(
              'toggle',
              () => {
                done()
              },
              { once: true },
            )
            el.parentElement?.setAttribute('open', '')
          }),
      )
      await page.keyboard.press('Enter')
      await expect(menuPanel(page)).toBeVisible()
      await expect(langLinks(page).first()).toBeHidden()
    })

    test(`${tag} (e): while the menu is open, a tap on the page behind it closes the menu and does not press what is behind`, async ({
      page,
    }) => {
      await page.goto(`${lp(lang)}/`)
      await openMenu(page)
      const at = await pointOutside(page)
      const before = page.url()
      await page.mouse.click(at.x, at.y)
      await expect.poll(() => isMenuOpen(page)).toBe(false)
      expect(page.url()).toBe(before)
    })

    test(`${tag} (f): the links of a closed menu are not Tab stops and are not on screen`, async ({
      page,
    }) => {
      await page.goto(home)
      await expect(menuPanel(page).getByRole('link').first()).toBeHidden()
      await menuButton(page).focus()
      await page.keyboard.press('Tab')
      const inside = await page.evaluate(
        () => document.activeElement?.closest('header details.menu nav') !== null,
      )
      expect(inside, 'Tab from the closed menu button did not enter the panel').toBe(false)
      expect(await menuDetails(page).evaluate((d) => (d as HTMLDetailsElement).open)).toBe(false)
    })
  })
}

test('DS-35 (d), (b): the menu opens with the button by keyboard, lists links, and Escape then Enter reopens it', async ({
  page,
}) => {
  await page.goto('/office/')
  await menuButton(page).focus()
  await page.keyboard.press('Enter')
  await expect(menuPanel(page)).toBeVisible()
  expect(await menuPanel(page).getByRole('link').count()).toBeGreaterThanOrEqual(5)
  await page.keyboard.press('Escape')
  await expect(menuPanel(page)).toBeHidden()
  await expect(menuButton(page)).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(menuPanel(page)).toBeVisible()
})

test('DS-35: choosing a link in the menu leaves the page and the next page has the menu closed', async ({
  page,
}) => {
  await page.goto('/office/')
  await openMenu(page)
  await menuPanel(page).getByRole('link').first().click()
  await expect(page).not.toHaveURL(/\/office\/$/)
  expect(await isMenuOpen(page)).toBe(false)
})
