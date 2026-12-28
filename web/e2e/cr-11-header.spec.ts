// cr-11-T37 in a browser: the portal's one header with the profile menu (BA-113, DS-114, DS-120,
// DS-121, DS-128, MK-71), in Persian and English.
import { expect, test, type Page } from '@playwright/test'
import { baseUrl } from './support/env.js'
import { axe, type Problems } from './support/page-check.js'

const gallery = (lang: 'fa' | 'en', id: string) =>
  `${baseUrl('sample')}${lang === 'fa' ? '' : '/en'}/_gallery/${id}/`
const expectNoSideScroll = async (page: Page) => {
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    ),
  ).toBe(0)
}
const expectAxeClean = async (page: Page, label: string) => {
  const problems: Problems = []
  await axe(page, label, problems)
  expect(problems).toEqual([])
}

const LANGS = ['fa', 'en'] as const
const pill = (page: Page) => page.locator('details.me > summary')
const panel = (page: Page) => page.locator('.me__panel')
const OUT = { fa: 'خروج', en: 'Sign out' }
const STOP = { fa: 'پایان', en: 'Stop acting' }

for (const lang of LANGS) {
  test(`DS-114 (${lang}): 60 px at 1280, the office's name to the home, the pill; the home first with its icon`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 })
    await page.goto(gallery(lang, 'portal-chrome-assistant'))
    const bar = page.locator('header.ptop')
    expect((await bar.boundingBox())?.height).toBe(60)
    const home = bar.getByRole('link')
    await expect(home).toHaveCount(1)
    await expect(home).toHaveAttribute('href', lang === 'fa' ? '/staff/' : '/en/staff/')
    await expect(bar.locator('.me__name')).toBeVisible()
    const tabs = page.locator('nav.tabs a')
    await expect(tabs.first()).toHaveAttribute('href', lang === 'fa' ? '/staff/' : '/en/staff/')
    for (const icon of await tabs.locator('.icon').all()) await expect(icon).toBeVisible()
    await page.setViewportSize({ width: 360, height: 740 })
    await expect(tabs.locator('.icon').first()).toBeHidden()
    await expect(bar.locator('.me__name')).toBeHidden()
    await expect(pill(page)).toHaveAccessibleName(/\S+: .+/)
  })

  test(`BA-113 (${lang}): the keyboard opens the menu, Escape closes it and gives the focus back`, async ({
    page,
  }) => {
    await page.goto(gallery(lang, 'portal-chrome-assistant'))
    await page.keyboard.press('Tab')
    await page.keyboard.press('Tab')
    await page.keyboard.press('Tab')
    await expect(pill(page)).toBeFocused()
    await expect(pill(page)).toHaveAccessibleName(
      lang === 'fa' ? 'منوی حساب: منشی نمونه منشی' : 'Account menu: Sample Assistant Assistant',
    )
    expect(await pill(page).evaluate((el) => getComputedStyle(el).outlineStyle)).toBe('solid')
    await page.keyboard.press('Enter')
    await expect(panel(page)).toBeVisible()
    await page.keyboard.press('Tab')
    await expect(panel(page).getByRole('link').first()).toBeFocused()
    await page.keyboard.press('Escape')
    await expect(panel(page)).toBeHidden()
    await expect(pill(page)).toBeFocused()
    // Tab past the last item: the menu does not stay open over the page.
    await page.keyboard.press('Enter')
    await panel(page).getByRole('button', { name: OUT[lang] }).focus()
    await page.keyboard.press('Tab')
    await expect(panel(page)).toBeHidden()
  })

  test(`BA-113 (${lang}): at 320 px every item is on the screen, 44 px high, and can be pressed; a tap outside closes`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 640 })
    for (const id of ['portal-chrome-admin', 'portal-chrome-acting', 'portal-chrome-patient']) {
      await page.goto(gallery(lang, id))
      await pill(page).click()
      for (const item of await panel(page).locator('a, button').all()) {
        const box = await item.boundingBox()
        if (box === null) throw new Error('no box')
        expect(box.height).toBeGreaterThanOrEqual(44)
        expect(box.x).toBeGreaterThanOrEqual(0)
        expect(box.x + box.width).toBeLessThanOrEqual(320)
        // Nothing lies over it.
        await item.click({ trial: true })
      }
      await expectNoSideScroll(page)
      await expectAxeClean(page, `${lang}/${id}`)
      await page.mouse.click(160, 620)
      await expect(panel(page)).toBeHidden()
    }
  })

  test(`BA-113 (${lang}): without script the menu opens, closes from outside and signs out by POST`, async ({
    browser,
  }) => {
    const context = await browser.newContext({ javaScriptEnabled: false })
    const page = await context.newPage()
    await page.goto(gallery(lang, 'portal-chrome-patient'))
    await pill(page).click()
    await expect(panel(page)).toBeVisible()
    await page.mouse.click(400, 600)
    await expect(panel(page)).toBeHidden()
    await pill(page).click()
    const sent = page.waitForRequest((r) => r.url().includes('/sign-out/'))
    await panel(page).getByRole('button', { name: OUT[lang] }).click()
    const request = await sent
    expect(request.method()).toBe('POST')
    expect(request.postData()).toContain('csrf=')
    await context.close()
  })

  test(`DS-121 (${lang}): the acting tag under the bar on every page of the admin acting, the error pages too`, async ({
    page,
  }) => {
    for (const width of [320, 1280])
      for (const id of [
        'chrome-acting',
        'chrome-acting-patient',
        'error-acting-403',
        'error-acting-404',
      ]) {
        await page.setViewportSize({ width, height: 800 })
        await page.goto(gallery(lang, `portal-${id}`))
        const tag = page.locator('.acting')
        const bar = await page.locator('header.ptop').boundingBox()
        expect((await tag.boundingBox())?.y).toBe((bar?.y ?? 0) + (bar?.height ?? 0))
        const stop = tag.getByRole('button', { name: STOP[lang], exact: true })
        expect((await stop.boundingBox())?.height).toBeGreaterThanOrEqual(40)
        await expect(tag.getByRole('button')).toHaveCount(1)
        await expectNoSideScroll(page)
      }
  })

  test(`DS-128 (${lang}): a back link is one line, 44 px high, its arrow level with its word`, async ({
    page,
  }) => {
    for (const width of [360, 1280])
      for (const id of ['admin-new-user', 'admin-merge', 'record-new', 'link', 'staff-thread']) {
        await page.setViewportSize({ width, height: 800 })
        const res = await page.goto(gallery(lang, id))
        expect(res?.status(), id).toBe(200)
        const link = page.locator('a.backlink')
        const box = await link.boundingBox()
        const arrow = await link.locator('.icon').boundingBox()
        if (box === null || arrow === null) throw new Error('no box')
        expect(box.height).toBe(44)
        expect(Math.abs(arrow.y + arrow.height / 2 - (box.y + box.height / 2))).toBeLessThan(6)
        // The arrow leads the line and points back.
        const start = lang === 'fa' ? box.x + box.width - arrow.x - arrow.width : arrow.x - box.x
        expect(start).toBeLessThan(10)
      }
  })
}

test('1.4.4: at 320 px with the text at 200% the bar and the open menu lose nothing', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 640 })
  for (const lang of LANGS) {
    await page.goto(gallery(lang, 'portal-chrome-acting'))
    await page.evaluate(() => (document.documentElement.style.fontSize = '200%'))
    await pill(page).click()
    for (const item of await panel(page).locator('a, button').all())
      expect(await item.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true)
    await expectNoSideScroll(page)
  }
})
