// cr-11-T93: the menu and the language control by keyboard, in four languages, on the Worker
// (BA-118 to BA-120; DS-132, DS-133, DS-142). BA-22, BA-23 and BA-25 as amended stay in
// cr4-menu-groups.spec.ts, and BA-24's script-off page and links there too; the closing rules of
// DS-35 in cr4-menu.spec.ts.
import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Locator, type Page } from '@playwright/test'
import {
  CLANGS,
  LANG_NAMES,
  isMenuOpen,
  langControl,
  langLinks,
  lp,
  menuButton,
  menuPanel,
  must,
  type CLang,
} from './cr4-support.js'

const WCAG = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']
const RTL: CLang[] = ['fa', 'ar']
const AREAS_NAME: Record<CLang, string> = {
  fa: 'زمینه‌های تخصصی',
  en: 'Areas of practice',
  ar: 'مجالات الاختصاص',
  tg: 'Соҳаҳои табобат',
}
const CORE = (lang: CLang) => lang === 'fa' || lang === 'en'

/** (cr-11-45) The destinations in marketing's order; Arabic and Tajik have no articles or
 *  questions, and their sign-in is the English page. */
const destinations = (lang: CLang) =>
  CORE(lang)
    ? ['about', 'office', 'booking', 'check', 'abroad', 'articles', 'questions', 'sign-in'].map(
        (p) => `${lp(lang)}/${p}/`,
      )
    : [
        ...['about', 'office', 'booking', 'check', 'abroad'].map((p) => `/${lang}/${p}/`),
        '/en/sign-in/',
      ]

/** A home, an area and a third page: a topic where the language has topics. */
const pages = (lang: CLang) => [
  `/${lang}/`,
  `${lp(lang)}/strabismus/`,
  CORE(lang) ? `${lp(lang)}/strabismus/lazy-eye/` : `/${lang}/office/`,
]

const areasRow = (page: Page) => menuPanel(page).locator('details.mareas > summary')
const destinationLinks = (page: Page) => menuPanel(page).locator('ul.msite a')
const areaLinks = (page: Page) => menuPanel(page).locator('a.mgroup__h').filter({ visible: true })

/** Tab from the top of the page until the menu button has focus, and press Enter. */
async function openByKeyboard(page: Page) {
  for (let i = 0; i < 20; i += 1) {
    await page.keyboard.press('Tab')
    if (await menuButton(page).evaluate((el) => el === document.activeElement)) break
  }
  await expect(menuButton(page)).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(menuPanel(page)).toBeVisible()
  await settle(menuPanel(page))
}

/** The entrance animation has ended, so sizes are the final ones. */
const settle = (panel: Locator) =>
  panel.evaluate(async (el) => {
    await Promise.all(el.getAnimations({ subtree: true }).map((a) => a.finished))
  })

/** What a screen reader is told about the focused element (Chromium's accessibility tree). */
async function announced(page: Page) {
  const cdp = await page.context().newCDPSession(page)
  const { result } = await cdp.send('Runtime.evaluate', { expression: 'document.activeElement' })
  const { nodes } = await cdp.send('Accessibility.getPartialAXTree', {
    objectId: must(result.objectId, 'the focused element'),
    fetchRelatives: false,
  })
  await cdp.detach()
  const node = must(nodes[0], 'its accessibility node')
  const value = (v: { value?: unknown } | undefined) =>
    typeof v?.value === 'string' || typeof v?.value === 'boolean' ? String(v.value) : ''
  return {
    role: value(node.role),
    name: value(node.name),
    expanded: value(node.properties?.find((p) => p.name === 'expanded')?.value),
  }
}

/** The focused element's focus mark: its contrast with what is around it, and whether anything
 *  lies over the element. */
const focusMark = (page: Page) =>
  page.evaluate(() => {
    const el = document.activeElement as HTMLElement
    const rgb = (c: string) => (c.match(/[\d.]+/g) ?? []).map(Number)
    const luminance = (c: number[]) =>
      [0.2126, 0.7152, 0.0722].reduce((sum, weight, i) => {
        const v = (c[i] ?? 0) / 255
        return sum + weight * (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)
      }, 0)
    const box = el.getBoundingClientRect()
    // The mark is drawn outside the element: what is painted under a point just beside it (on the
    // home page the header lies over the hero, which is not one of its ancestors).
    const beside = box.left >= 8 ? box.left - 5 : box.right + 5
    const painted = document
      .elementsFromPoint(beside, box.y + box.height / 2)
      .find((e) => (rgb(getComputedStyle(e).backgroundColor)[3] ?? 1) > 0.5)
    const behind = rgb(getComputedStyle(painted ?? document.body).backgroundColor)
    const style = getComputedStyle(el)
    const [a, b] = [luminance(rgb(style.outlineColor)), luminance(behind)]
    const top = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2)
    return {
      drawn: style.outlineStyle !== 'none' && parseFloat(style.outlineWidth) >= 2,
      contrast: (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05),
      uncovered: top !== null && el.contains(top),
    }
  })

async function expectMark(page: Page, where: string) {
  const mark = await focusMark(page)
  expect(mark.drawn, `${where}: a focus mark`).toBe(true)
  expect(mark.contrast, `${where}: its contrast`).toBeGreaterThanOrEqual(3)
  expect(mark.uncovered, `${where}: not hidden`).toBe(true)
}

const focused = (page: Page) =>
  page.evaluate(() => ({
    href: document.activeElement?.getAttribute('href') ?? null,
    inMenu: document.activeElement?.closest('header details.menu nav') !== null,
    inAreas: document.activeElement?.closest('details.mareas .menu__groups') !== null,
  }))

for (const lang of CLANGS) {
  test(`BA-120 (${lang}), phone: by keyboard only, the menu button, the destinations in the order seen, the areas control, which Enter and Space open and close; Escape returns to the button`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 360, height: 640 })
    await page.goto(`${lp(lang)}/office/`)
    await openByKeyboard(page)

    const reached: string[] = []
    for (let i = 0; i < destinations(lang).length; i += 1) {
      await page.keyboard.press('Tab')
      const at = await focused(page)
      expect(at.inMenu, `stop ${String(i)}`).toBe(true)
      reached.push(at.href ?? '')
      await expectMark(page, at.href ?? '')
    }
    expect(reached).toEqual(destinations(lang))

    await page.keyboard.press('Tab')
    const row = areasRow(page)
    await expect(row).toBeFocused()
    await expectMark(page, 'the areas control')
    const state = async (open: boolean) => {
      await expect(row).toBeFocused()
      await expect.poll(async () => (await announced(page)).expanded).toBe(String(open))
      const said = await announced(page)
      expect(said.name).toBe(AREAS_NAME[lang])
      expect(said.role).toMatch(/DisclosureTriangle|button/)
      await expect(areaLinks(page)).toHaveCount(open ? 6 : 0)
    }
    await state(false)
    for (const key of ['Enter', 'Space']) {
      await page.keyboard.press(key)
      await state(true)
      await page.keyboard.press(key)
      await state(false)
    }

    // Open: Tab goes into the areas. Both groups have a name.
    await page.keyboard.press('Enter')
    await expect(destinationLinks(page).first().locator('xpath=ancestor::ul')).toHaveAccessibleName(
      /\S/,
    )
    await expect(menuPanel(page).locator('details.mareas ul.menu__groups')).toHaveAccessibleName(
      AREAS_NAME[lang],
    )
    await page.keyboard.press('Tab')
    expect((await focused(page)).inAreas, 'the first area').toBe(true)
    await expectMark(page, 'the first area')

    await page.keyboard.press('Escape')
    await expect.poll(() => isMenuOpen(page)).toBe(false)
    await expect(menuButton(page)).toBeFocused()

    // Closed: the links inside the group are no Tab stops, so Tab leaves the menu.
    await page.keyboard.press('Enter')
    await expect(menuPanel(page)).toBeVisible()
    await row.focus()
    if ((await announced(page)).expanded === 'true') await page.keyboard.press('Enter')
    await state(false)
    await page.keyboard.press('Tab')
    expect((await focused(page)).inMenu, 'past the closed group').toBe(false)
    await expect.poll(() => isMenuOpen(page)).toBe(false)

    // Icons are not announced.
    const spoken = await menuPanel(page)
      .locator('svg')
      .evaluateAll((all) => all.filter((s) => s.closest('[aria-hidden="true"]') === null).length)
    expect(spoken, 'icons announced').toBe(0)
  })
}

for (const lang of CLANGS) {
  test(`BA-118, DS-132, DS-133 (${lang}): on a phone and a tablet every destination is in view before any scrolling, the areas are one closed control, and opening it moves no destination`, async ({
    page,
  }) => {
    for (const [width, height] of [
      [320, 568],
      [360, 640],
      [768, 1024],
    ] as const) {
      for (const path of pages(lang)) {
        const where = `${path} at ${String(width)} by ${String(height)}`
        await page.setViewportSize({ width, height })
        await page.goto(path)
        await openByKeyboard(page)
        const links = destinationLinks(page)
        expect(await links.evaluateAll((a) => a.map((x) => x.getAttribute('href')))).toEqual(
          destinations(lang),
        )
        const rows = () =>
          links.evaluateAll((all) =>
            all.map((a) => {
              const b = a.getBoundingClientRect()
              const cut = a.scrollWidth > a.clientWidth || a.scrollHeight > a.clientHeight
              return { x: b.x, y: b.y, height: b.height, right: b.right, bottom: b.bottom, cut }
            }),
          )
        const closed = await rows()
        for (const [i, r] of closed.entries()) {
          const link = `${where}: destination ${String(i + 1)}`
          expect(r.x, link).toBeGreaterThanOrEqual(0)
          expect(r.right, link).toBeLessThanOrEqual(width)
          expect(r.y, link).toBeGreaterThanOrEqual(0)
          expect(r.bottom, link).toBeLessThanOrEqual(height)
          expect(r.height, link).toBeGreaterThanOrEqual(44)
          expect(r.cut, link).toBe(false)
          if (i > 0) expect(r.y, link).toBeGreaterThan(must(closed[i - 1], 'before').y)
        }
        await expect(areasRow(page), where).toBeInViewport({ ratio: 1 })
        await expect(areaLinks(page), where).toHaveCount(0)

        await areasRow(page).focus()
        await page.keyboard.press('Enter')
        await expect(areaLinks(page), where).toHaveCount(6)
        const topics = menuPanel(page).locator('details.mareas .mgroup > ul a')
        if (CORE(lang)) await expect(topics.first(), where).toBeVisible()
        else await expect(topics, where).toHaveCount(0)
        const open = await rows()
        expect(
          open.map((r) => [r.x, r.y]),
          `${where}: the destinations stay`,
        ).toEqual(closed.map((r) => [r.x, r.y]))
      }
    }
  })

  test(`BA-119 (${lang}): from 1024 px the destinations come first and the areas are all open, with no control; the names are in view`, async ({
    page,
  }) => {
    for (const [width, height] of [
      [1024, 768],
      [1280, 720],
    ] as const) {
      await page.setViewportSize({ width, height })
      await page.goto(`${lp(lang)}/office/`)
      await openByKeyboard(page)
      await expect(areasRow(page)).toBeHidden()
      await expect(areaLinks(page)).toHaveCount(6)
      for (const link of [
        ...(await destinationLinks(page).all()),
        ...(await areaLinks(page).all()),
      ])
        await expect(link, `${String(width)} px`).toBeInViewport({ ratio: 1 })
      await page.keyboard.press('Tab')
      expect((await focused(page)).href, 'the destinations are first').toBe(destinations(lang)[0])
    }
  })

  test(`BA-120 (${lang}): rows start on the reading side, and the page the visitor is on is marked by weight and aria-current`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 360, height: 640 })
    await page.goto(`${lp(lang)}/office/`)
    await openByKeyboard(page)
    const sides = await destinationLinks(page).evaluateAll((all) =>
      all.map((a) => {
        const icon = a.querySelector('svg')?.getBoundingClientRect()
        const range = document.createRange()
        const words = [...a.childNodes].filter((n) => !(n instanceof SVGElement))
        range.setStartBefore(must(words[0]))
        range.setEndAfter(must(words.at(-1)))
        const text = range.getBoundingClientRect()
        function must<T>(v: T | undefined): T {
          if (v === undefined) throw new Error('a row with no words')
          return v
        }
        return (icon?.x ?? 0) < text.x ? 'left' : 'right'
      }),
    )
    expect(new Set(sides), 'the icon stands before the words').toEqual(
      new Set([RTL.includes(lang) ? 'right' : 'left']),
    )
    const current = menuPanel(page).locator('ul.msite a[aria-current="page"]')
    await expect(current).toHaveAttribute('href', `${lp(lang)}/office/`)
    const weight = (l: Locator) => l.evaluate((el) => Number(getComputedStyle(el).fontWeight))
    expect(await weight(current)).toBeGreaterThan(await weight(destinationLinks(page).first()))
  })

  test(`BA-120, BA-24 (${lang}): at 320 px with text at 200% the open menu cuts and overlaps nothing and scrolls only up and down`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 640 })
    await page.goto(`${lp(lang)}/office/`)
    await page.evaluate(() => {
      document.documentElement.style.fontSize = '200%'
      return document.fonts.ready
    })
    await openByKeyboard(page)
    await areasRow(page).focus()
    await page.keyboard.press('Enter')
    await expect(areaLinks(page)).toHaveCount(6)
    const found = await menuPanel(page).evaluate((panel) => {
      const shown = [...panel.querySelectorAll('a, summary')].filter((a) => a.checkVisibility())
      const edge = panel.getBoundingClientRect()
      const boxes = shown.map((a) => a.getBoundingClientRect())
      return {
        rows: shown.length,
        cut: shown.filter((a) => a.scrollWidth > a.clientWidth + 1).map((a) => a.textContent),
        outside: boxes.filter((b) => b.left < edge.left - 1 || b.right > edge.right + 1).length,
        overlaps: boxes.filter((b, i) => i > 0 && b.top < (boxes[i - 1]?.bottom ?? 0) - 1).length,
        panel: panel.scrollWidth - panel.clientWidth,
        page: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      }
    })
    expect(found.rows).toBeGreaterThan(destinations(lang).length + 6)
    expect({ ...found, rows: 0 }).toEqual({
      rows: 0,
      cut: [],
      outside: 0,
      overlaps: 0,
      panel: 0,
      page: 0,
    })
    // The last row can be reached.
    const last = menuPanel(page).locator('a').filter({ visible: true }).last()
    await last.focus()
    await expect(last).toBeInViewport()
  })

  test(`BA-24 (${lang}): axe finds nothing in the open menu, the areas closed and open, at 360 and 1280 px`, async ({
    page,
  }) => {
    const sound = async (where: string) => {
      // The menu only: the panel half covers links of the page behind it, which closes the menu
      // on a press and is not what is being used.
      const found = await new AxeBuilder({ page })
        .include('header details.menu')
        .withTags(WCAG)
        .analyze()
      expect(
        found.violations.map(
          (v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`,
        ),
        where,
      ).toEqual([])
    }
    for (const [width, height] of [
      [360, 640],
      [1280, 800],
    ] as const) {
      await page.setViewportSize({ width, height })
      await page.goto(`${lp(lang)}/office/`)
      await openByKeyboard(page)
      await sound(`${String(width)}: open`)
      if (width < 1024) {
        await areasRow(page).focus()
        await page.keyboard.press('Enter')
        await expect(areaLinks(page)).toHaveCount(6)
        await sound(`${String(width)}: areas open`)
      }
    }
  })

  test(`BA-120, BA-24 (${lang}), script off: the keyboard opens the menu and the areas and follows a link`, async ({
    browser,
    baseURL,
  }) => {
    const context = await browser.newContext({
      baseURL: must(baseURL, 'baseURL'),
      javaScriptEnabled: false,
      viewport: { width: 360, height: 640 },
    })
    try {
      const page = await context.newPage()
      await page.goto(`${lp(lang)}/office/`)
      await menuButton(page).focus()
      await page.keyboard.press('Enter')
      await expect(menuPanel(page)).toBeVisible()
      await areasRow(page).focus()
      await page.keyboard.press('Space')
      await expect(areaLinks(page)).toHaveCount(6)
      await page.keyboard.press('Tab')
      await expect(areaLinks(page).first()).toBeFocused()
      const href = must(await areaLinks(page).first().getAttribute('href'), 'the first area')
      await page.keyboard.press('Enter')
      await expect(page).toHaveURL(new RegExp(`${href}$`))
    } finally {
      await context.close()
    }
  })
}

// ---------- DS-142: the language panel by keyboard ----------

for (const lang of CLANGS) {
  test(`DS-142 (${lang}): at 320 px with text at 200% the language panel opened by keyboard is wholly inside the screen, on the home page and an inner one`, async ({
    page,
  }) => {
    for (const height of [568, 640]) {
      await page.setViewportSize({ width: 320, height })
      for (const path of [`/${lang}/`, `${lp(lang)}/office/`]) {
        const where = `${path} at 320 by ${String(height)}`
        await page.goto(path)
        await page.evaluate(() => {
          document.documentElement.style.fontSize = '200%'
          return document.fonts.ready
        })
        for (let i = 0; i < 8; i += 1) {
          await page.keyboard.press('Tab')
          if (await langControl(page).evaluate((el) => el === document.activeElement)) break
        }
        await expect(langControl(page), where).toBeFocused()
        await expectMark(page, `${where}: the control`)
        await page.keyboard.press('Enter')
        const links = langLinks(page)
        await expect(links).toHaveText(CLANGS.map((l) => LANG_NAMES[l]))
        await settle(page.locator('details.lang .lang__panel'))
        const panel = must(await page.locator('details.lang .lang__panel').boundingBox(), 'panel')
        expect(panel.x, where).toBeGreaterThanOrEqual(0)
        expect(panel.x + panel.width, where).toBeLessThanOrEqual(320)
        expect(panel.y, where).toBeGreaterThanOrEqual(0)
        for (const link of await links.all()) {
          await page.keyboard.press('Tab')
          await expect(link, where).toBeFocused()
          await expect(link, where).toBeInViewport({ ratio: 1 })
          await expectMark(page, `${where}: a language`)
        }
        expect(
          await page.evaluate(
            () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
          ),
          where,
        ).toBeLessThanOrEqual(0)
      }
    }
  })
}
