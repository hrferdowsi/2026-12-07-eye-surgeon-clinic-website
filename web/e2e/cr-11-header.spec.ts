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
    const bar = page.locator('.ptop')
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
        const bar = await page.locator('.ptop').boundingBox()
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
      for (const id of ['admin-new-user', 'admin-merge', 'record-new', 'link']) {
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

// ---------- cr-11-T155: the portal's other language (R107, BA-162, DS-193) ----------

const WORD = { fa: 'English', en: 'فارسی' }
const big = (page: Page) =>
  page.evaluate(() => {
    document.documentElement.style.fontSize = '200%'
    return document.fonts.ready.then(() => undefined)
  })

for (const lang of LANGS) {
  test(`DS-193 (${lang}): the language row is in the column of the others, whole, and nothing covers a row`, async ({
    page,
  }) => {
    test.slow()
    for (const id of [
      'portal-chrome-admin',
      'portal-chrome-assistant',
      'portal-chrome-acting',
      'portal-chrome-patient',
    ])
      for (const [width, large] of [
        [320, false],
        [360, false],
        [1280, false],
        [320, true],
        [360, true],
      ] as const) {
        const where = `${id} ${String(width)} ${large ? '200%' : ''}`
        await page.setViewportSize({ width, height: 640 })
        await page.goto(gallery(lang, id))
        if (large) await big(page)
        await pill(page).click()
        const row = panel(page).locator('a.me__lang')
        await expect(row).toHaveAccessibleName(WORD[lang])
        const [box, icon, word, other, inner] = await Promise.all([
          row.boundingBox(),
          row.locator('.icon').boundingBox(),
          row.locator('span').boundingBox(),
          panel(page).getByRole('link').first().locator('.icon').boundingBox(),
          panel(page).evaluate((el) => {
            const r = el.getBoundingClientRect()
            return { x: r.x, right: r.right, room: el.clientWidth }
          }),
        ])
        if (!box || !icon || !word || !other) throw new Error('no box')
        expect(box.height, where).toBeGreaterThanOrEqual(44)
        expect(box.width, where).toBeGreaterThanOrEqual(inner.room - 13)
        expect(Math.abs(icon.x - other.x), where).toBeLessThanOrEqual(1)
        if (lang === 'fa') expect(icon.x, where).toBeGreaterThanOrEqual(word.x + word.width)
        else expect(icon.x + icon.width, where).toBeLessThanOrEqual(word.x)
        expect(inner.x, where).toBeGreaterThanOrEqual(0)
        expect(inner.right, where).toBeLessThanOrEqual(width)
        await expectNoSideScroll(page)
        for (const item of await panel(page).locator('a, button').all())
          await item.click({ trial: true })
      }
  })

  test(`DS-193, BA-162 (${lang}): pressed with a pointer or from the keyboard, with script or without, the row opens the twin`, async ({
    browser,
  }) => {
    for (const javaScriptEnabled of [true, false]) {
      const context = await browser.newContext({ javaScriptEnabled })
      const page = await context.newPage()
      await page.goto(gallery(lang, 'portal-chrome-assistant'))
      const twin = await page.locator('a.me__lang').getAttribute('href')
      expect(twin).toBe(lang === 'fa' ? '/en/staff/messages/' : '/staff/messages/')
      const follows = async (press: () => Promise<void>) => {
        await page.goto(gallery(lang, 'portal-chrome-assistant'))
        await pill(page).click()
        const sent = page.waitForRequest((r) => new URL(r.url()).pathname === twin)
        await press()
        expect((await sent).method()).toBe('GET')
      }
      await follows(() => page.locator('a.me__lang').click())
      await follows(async () => {
        await panel(page).getByRole('link').nth(1).focus()
        await page.keyboard.press('Tab')
        await expect(page.locator('a.me__lang')).toBeFocused()
        expect(
          await page.locator('a.me__lang').evaluate((el) => getComputedStyle(el).outlineStyle),
        ).toBe('solid')
        await page.keyboard.press('Enter')
      })
      await context.close()
    }
  })

  test(`DS-193 e (${lang}): the first-password bar holds the office, the language and sign out`, async ({
    page,
  }) => {
    for (const [width, large] of [
      [320, false],
      [360, false],
      [1280, false],
      [320, true],
    ] as const) {
      await page.setViewportSize({ width, height: 640 })
      await page.goto(gallery(lang, 'portal-password-first'))
      if (large) await big(page)
      const bar = page.locator('.ptop')
      await expect(bar.locator('.me')).toHaveCount(0)
      const link = bar.getByRole('link', { name: WORD[lang], exact: true })
      const out = bar.getByRole('button', { name: OUT[lang], exact: true })
      const [a, b, name] = await Promise.all([
        link.boundingBox(),
        out.boundingBox(),
        bar.locator('.ptop__home').boundingBox(),
      ])
      if (!a || !b || !name) throw new Error('no box')
      for (const box of [a, b]) {
        expect(box.height).toBeGreaterThanOrEqual(44)
        expect(box.width).toBeGreaterThanOrEqual(44)
        expect(box.x).toBeGreaterThanOrEqual(0)
        expect(box.x + box.width).toBeLessThanOrEqual(width)
      }
      const order = lang === 'fa' ? [b, a, name] : [name, a, b]
      expect(order.map((o) => o.x)).toEqual(order.map((o) => o.x).toSorted((x, y) => x - y))
      expect(Math.round(lang === 'fa' ? a.x - b.x - b.width : b.x - a.x - a.width)).toBe(8)
      if (!large) expect(name.width).toBeGreaterThanOrEqual(64)
      await expectNoSideScroll(page)
    }
    await expectAxeClean(page, `${lang}/password-first`)
  })

  test(`DS-193 (${lang}): with the text at 200% the hidden skip link does not reach the pill, and nothing covers it`, async ({
    page,
  }) => {
    for (const width of [320, 360]) {
      await page.setViewportSize({ width, height: 640 })
      await page.goto(gallery(lang, 'portal-chrome-assistant'))
      await big(page)
      const skip = await page.locator('a.skip').boundingBox()
      if (skip === null) throw new Error('no box')
      expect(skip.y + skip.height).toBeLessThanOrEqual(0)
      await pill(page).click({ trial: true })
    }
  })
}

// ---------- bug cr-11-T37-techlead-1: the bar of a signed-out page (DS-51, DS-52, WCAG 1.4.4) ----------

for (const lang of LANGS)
  for (const width of [320, 360])
    test(`DS-52 (${lang}): at ${String(width)} px, also with the text at 200%, nothing in the signed-out bar passes the edge`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 800 })
      for (const id of ['portal-signin', 'portal-signup'])
        for (const large of [false, true]) {
          await page.goto(gallery(lang, id))
          if (large) await big(page)
          const parts = page.locator('.staff-top .wrap, .staff-top a, .staff-top__me')
          expect(await parts.count()).toBeGreaterThan(3)
          for (const part of await parts.all()) {
            const box = await part.boundingBox()
            if (box === null) throw new Error('no box')
            expect(box.x, `${id} ${String(large)}`).toBeGreaterThanOrEqual(0)
            expect(box.x + box.width, `${id} ${String(large)}`).toBeLessThanOrEqual(width)
            expect(await part.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true)
          }
          // The name stays readable: it gives way, but not to a column of letters.
          expect((await page.locator('.staff-top__home').boundingBox())?.width).toBeGreaterThan(100)
          await expectNoSideScroll(page)
        }
    })

test('bug cr-11-sit2-accessibility-3: in forced colours only the current section, step and conversation have an edge', async ({
  page,
}) => {
  for (const colorScheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ forcedColors: 'active', colorScheme })
    for (const [id, sel, prop] of [
      ['days', 'nav.tabs a', 'borderBottomColor'],
      ['record-path', '.path li', 'borderTopColor'],
      ['staff-thread', '.conv', 'borderTopColor'],
    ] as const) {
      await page.goto(gallery('fa', id))
      const seen = await page.locator(sel).evaluateAll((els, p) => {
        const probe = document.createElement('i')
        probe.style.color = 'Canvas'
        document.body.append(probe)
        const canvas = getComputedStyle(probe).color
        return els.map((el) => [
          el.hasAttribute('aria-current'),
          getComputedStyle(el)[p] !== canvas,
        ])
      }, prop)
      expect(seen.length, id).toBeGreaterThan(1)
      expect(
        seen.some(([current]) => current),
        id,
      ).toBe(true)
      for (const [current, edge] of seen) expect(edge, `${id} ${sel}`).toBe(current)
    }
  }
})
