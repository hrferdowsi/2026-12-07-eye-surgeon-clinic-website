// (cr-10-1, cr-10-8) DS-94, the language control: one `details` with a globe and the current
// language's name, whose panel lists every language the page exists in (a key page: four; a
// Persian-and-English page: two), in the order fa, en, ar, tg, each a plain link. DS-97, the
// patients' sign-in link, on screen with nothing opened. Both are in the header's row on the home
// page and in a strip above the header on every other page. In four languages, in the product's own
// fonts, from 320 to 1920 px: nothing in the header passes the edge or meets its neighbour, and
// the check that says so is shown to fail on seeded faults.
import { paths, type Lang } from '@clinic/shared'
import { expect, test, type Page } from '@playwright/test'
import { baseUrl } from './support/env.js'
import { axe, reachingPast, settle, type Problems } from './support/page-check.js'

const ORDER = ['fa', 'en', 'ar', 'tg'] as const
const NAMES: Record<Lang, string> = { fa: 'فارسی', en: 'English', ar: 'العربية', tg: 'Тоҷикӣ' }
const DIR: Record<Lang, string> = { fa: 'rtl', en: 'ltr', ar: 'rtl', tg: 'ltr' }
// Around each width where the header's layout changes, and the common screens.
const WIDTHS = [
  320, 344, 360, 375, 414, 479, 480, 560, 639, 640, 767, 768, 1024, 1119, 1120, 1280, 1920,
] as const

const CONTROL = '.lang > summary'
const PANEL = '.lang__panel'
const MENU = 'header details.menu'

interface Case {
  url: string
  home: boolean
  /** The languages the page exists in, each with its address. */
  langs: { lang: Lang; href: string }[]
}

function cases(lang: Lang): Case[] {
  const key = (href: (l: Lang) => string, home = false, url = href(lang)): Case => ({
    url,
    home,
    langs: ORDER.map((l) => ({ lang: l, href: href(l) })),
  })
  // The backend serves the booking page; the same renderer draws it in the fixture gallery.
  const gallery = `${lang === 'fa' ? '' : `/${lang}`}/_gallery/booking/`
  const out = [key(paths.home, true), key(paths.office), key(paths.booking, false, gallery)]
  if (lang === 'fa' || lang === 'en') {
    const topic = (l: 'fa' | 'en') => paths.topic(l, 'strabismus', 'children')
    out.push({
      url: topic(lang),
      home: false,
      langs: (['fa', 'en'] as const).map((l) => ({ lang: l, href: topic(l) })),
    })
  }
  return out
}

async function load(page: Page, url: string, width: number): Promise<void> {
  await page.setViewportSize({ width, height: width < 768 ? 640 : 800 })
  await page.goto(`${baseUrl('sample')}${url}`)
  await page.evaluate(() => document.fonts.ready)
  await settle(page)
}

/** Opens the language panel and waits for its 140 ms entrance to end: until then it is drawn a
 *  little smaller, so a 44 px link measures less. */
async function openPanel(page: Page): Promise<void> {
  await page.locator(CONTROL).click()
  await expect(page.locator(PANEL)).toBeVisible()
  await settle(page)
}

/** The header row's height with the doctor's name given `extra` px more to fit in. */
function rowWithWiderName(page: Page, extra: number): Promise<number> {
  return page.evaluate((px) => {
    const name = document.querySelector('.top .brand b')
    const row = document.querySelector('.top__in')
    if (!(name instanceof HTMLElement) || row === null) return Infinity
    name.style.paddingInlineEnd = `${String(px)}px`
    const { height } = row.getBoundingClientRect()
    name.style.paddingInlineEnd = ''
    return height
  }, extra)
}

/** What is wrong with the header's items: one past the window's edge, two that meet, a control
 *  under 44 px high, a row or strip of more than one line. */
function misfits(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const vw = document.documentElement.clientWidth
    const out: string[] = []
    const items = [
      ...document.querySelectorAll('.top__in > :not(.langnote), .langbar__in > *'),
    ].flatMap((e) => {
      const el = e.querySelector(':scope > summary') ?? e
      const r = el.getBoundingClientRect()
      return r.width === 0 ? [] : [{ name: e.className, r }]
    })
    for (const [i, { name, r }] of items.entries()) {
      if (r.left < -0.5 || r.right > vw + 0.5) out.push(`${name} past the edge`)
      if (name !== 'brand' && !name.startsWith('btn') && r.height < 43.9)
        out.push(`${name} ${String(r.height)} px high`)
      for (const b of items.slice(i + 1))
        if (
          r.left < b.r.right - 0.5 &&
          b.r.left < r.right - 0.5 &&
          r.top < b.r.bottom - 0.5 &&
          b.r.top < r.bottom - 0.5
        )
          out.push(`${name} meets ${b.name}`)
    }
    const height = (s: string) => document.querySelector(s)?.getBoundingClientRect().height ?? 0
    if (height('.top__in') > 61) out.push(`header row ${String(height('.top__in'))} px`)
    if (height('.langbar') > 46) out.push(`strip ${String(height('.langbar'))} px`)
    return out
  })
}

/** The header's controls that would still take a tap somewhere while the panel is open. */
function tapsBehindPanel(page: Page): Promise<string[]> {
  return page.evaluate(() =>
    [...document.querySelectorAll('.top a, .top summary, .top__signin')]
      .filter((el) => {
        const r = el.getBoundingClientRect()
        if (r.width === 0) return false
        for (let x = r.left + 2; x < r.right; x += 6)
          for (let y = r.top + 2; y < r.bottom; y += 6)
            if (el.contains(document.elementFromPoint(x, y))) return true
        return false
      })
      .map((el) => el.className || el.tagName),
  )
}

for (const lang of ORDER) {
  test(`DS-94, DS-97 ${lang}: from 320 to 1920 px the header's items fit in one row, clear of each other, with the panel closed and open`, async ({
    page,
  }) => {
    for (const c of cases(lang)) {
      await load(page, c.url, 320)
      for (const width of WIDTHS) {
        const at = `${c.url} at ${String(width)} px`
        await page.setViewportSize({ width, height: 700 })
        expect(await misfits(page), at).toEqual([])
        expect(await reachingPast(page), at).toEqual([])
        await expect(page.locator('.top__signin'), at).toBeVisible()
        await openPanel(page)
        expect(await misfits(page), `${at}, open`).toEqual([])
        expect(await reachingPast(page), `${at}, open`).toEqual([])
        const panel = await page.locator(PANEL).boundingBox()
        expect(panel?.x, at).toBeGreaterThanOrEqual(0)
        expect((panel?.x ?? 0) + (panel?.width ?? Infinity), at).toBeLessThanOrEqual(width)
        await page.locator(CONTROL).click()
      }
    }
  })

  for (const js of [true, false])
    test(`DS-94 ${lang}, JavaScript ${js ? 'on' : 'off'}: closed, only the current name shows; opened, the panel lists the page's languages as plain links, the current one marked; a click outside closes it`, async ({
      browser,
    }) => {
      const context = await browser.newContext({ javaScriptEnabled: js })
      const page = await context.newPage()
      try {
        for (const c of cases(lang))
          for (const width of [320, 1280]) {
            const at = `${c.url} at ${String(width)} px`
            await load(page, c.url, width)
            await expect(page.locator('details.lang'), at).toHaveCount(1)
            await expect(page.locator(PANEL), at).toBeHidden()
            await expect(page.locator(CONTROL), at).toContainText(NAMES[lang])
            await openPanel(page)
            const links = await page.locator(`${PANEL} a`).evaluateAll((els) =>
              els.map((a) => ({
                lang: a.getAttribute('lang'),
                dir: a.getAttribute('dir'),
                hreflang: a.getAttribute('hreflang'),
                href: a.getAttribute('href'),
                text: a.textContent.trim(),
                current: a.getAttribute('aria-current'),
                bold: Number(getComputedStyle(a).fontWeight) >= 700,
                tick: a.querySelectorAll('svg').length,
                tall: a.getBoundingClientRect().height >= 44,
              })),
            )
            expect(links, at).toEqual(
              c.langs.map((l) => ({
                lang: l.lang,
                dir: DIR[l.lang],
                hreflang: l.lang,
                href: l.href,
                text: NAMES[l.lang],
                current: l.lang === lang ? 'true' : null,
                bold: l.lang === lang,
                tick: l.lang === lang ? 1 : 0,
                tall: true,
              })),
            )
            const url = page.url()
            await page.mouse.click(width / 2, 600)
            await expect(page.locator(PANEL), `${at}: outside click`).toBeHidden()
            expect(page.url()).toBe(url)
          }
      } finally {
        await context.close()
      }
    })

  test(`DS-97 ${lang}: the sign-in link leads to the sign-in page, is plain text and comes before the booking button`, async ({
    page,
  }) => {
    const english = lang === 'ar' || lang === 'tg'
    const NAME: Record<Lang, string> = {
      fa: 'ورود به حساب',
      en: 'Sign in',
      ar: 'تسجيل الدخول (بالإنجل\u064Aزية)',
      tg: 'Воридшавӣ (бо забони англисӣ)',
    }
    for (const c of cases(lang)) {
      await load(page, c.url, 1280)
      const link = page.locator('.top__signin')
      await expect(link).toHaveCount(1)
      await expect(link).toHaveAccessibleName(NAME[lang])
      await expect(link).toHaveAttribute('href', lang === 'fa' ? '/sign-in/' : '/en/sign-in/')
      if (english) await expect(link).toHaveAttribute('hreflang', 'en')
      await expect(link.locator('.top__en')).toHaveCount(english ? 1 : 0)
      const look = await link.evaluate((a) => {
        const s = getComputedStyle(a)
        const book = document.querySelector('.top__book')
        return {
          fill: s.backgroundColor,
          border: s.borderTopWidth,
          first:
            book !== null &&
            (a.compareDocumentPosition(book) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0,
        }
      })
      expect(look).toEqual({ fill: 'rgba(0, 0, 0, 0)', border: '0px', first: true })
    }
  })
}

for (const lang of ORDER)
  test(`DS-94 ${lang}: from 768 px the header's row stays one line with 8 px to spare for the name, so a platform's rounding cannot break it`, async ({
    page,
  }) => {
    await load(page, paths.office(lang), 768)
    for (const width of [768, 776, 800, 959, 960, 1024, 1120, 1280]) {
      await page.setViewportSize({ width, height: 800 })
      const at = `${paths.office(lang)} at ${String(width)} px`
      expect(await rowWithWiderName(page, 8), at).toBeLessThanOrEqual(61)
    }
    if (lang !== 'tg') return
    // The check sees the fault: a name twice as large does not fit. (cr-11-T97: the role line is
    // not shown here, so the old size, 1rem, fits now.)
    await page.setViewportSize({ width: 768, height: 800 })
    await page.locator('.top .brand b').evaluate((el) => {
      if (el instanceof HTMLElement) el.style.fontSize = '2rem'
    })
    expect(await rowWithWiderName(page, 8)).toBeGreaterThan(61)
  })

for (const lang of ORDER)
  test(`cr-11-T40, DS-94, DS-142 ${lang}: the control is outlined like a button at 320, 360 and 1280 px, its outline clear of the strip's edges, the target 44 px`, async ({
    page,
  }) => {
    for (const width of [320, 360, 1280])
      for (const url of [paths.home(lang), paths.office(lang)]) {
        const at = `${url} at ${String(width)} px`
        await load(page, url, width)
        const seen = await page.locator(CONTROL).evaluate((el) => {
          // In the strip the outline is the control's own ::after, inside its 44 px.
          const strip = el.closest('.langbar')
          const s = getComputedStyle(el, strip === null ? null : '::after')
          const r = el.getBoundingClientRect()
          const inset =
            strip === null ? 0 : parseFloat(s.top) + parseFloat(getComputedStyle(el).borderTopWidth)
          const bar = (strip ?? el.closest('.top__in'))?.getBoundingClientRect()
          return {
            line: `${s.borderTopWidth} ${s.borderTopStyle} ${s.borderTopColor}`,
            radius: s.borderTopLeftRadius,
            globe: el.querySelector('svg')?.checkVisibility() ?? false,
            height: r.height,
            above: r.top + inset - (bar?.top ?? 0),
            below: (bar?.bottom ?? 0) - (r.bottom - inset),
          }
        })
        expect(seen, at).toMatchObject({
          // 1.5 px, which a screen of one dot per pixel draws as 1.
          line: expect.stringMatching(/^1(\.5)?px solid rgba\(250, 244, 234, 0\.4\)$/),
          radius: '10px',
          globe: true,
        })
        expect(seen.height, at).toBeGreaterThanOrEqual(44)
        expect(seen.above, `${at}: clear of the upper edge`).toBeGreaterThanOrEqual(3)
        expect(seen.below, `${at}: clear of the lower edge`).toBeGreaterThanOrEqual(3)
      }
  })

/** The bug's old rules, to show the check below sees the fault. */
const OLD_PANEL = '.lang { min-width: 0 !important } .lang__panel { min-width: 11rem !important }'

/** Text enlarged by the page (`html { font-size }`, which media queries do not see) or by the
 *  browser's own default font size (which they do). */
async function enlarge(page: Page, by: 'page' | 'browser', px: number): Promise<void> {
  if (by === 'browser') {
    const cdp = await page.context().newCDPSession(page)
    await cdp.send('Page.enable')
    await cdp.send('Page.setFontSizes', { fontSizes: { standard: px } })
  } else
    await page.evaluate((size) => {
      document.documentElement.style.fontSize = `${String(size)}px`
    }, px)
  await expect
    .poll(() =>
      page.evaluate(() => parseFloat(getComputedStyle(document.documentElement).fontSize)),
    )
    .toBe(px)
}

/** The names, and the panel, that reach past the window's sides. */
function offScreen(page: Page): Promise<string[]> {
  return page.evaluate(() =>
    [...document.querySelectorAll('.lang__panel, .lang__panel a')]
      .filter((el) => {
        const r = el.getBoundingClientRect()
        return (
          r.width === 0 || r.left < 0 || r.right > innerWidth || el.scrollWidth > el.clientWidth
        )
      })
      .map((el) => el.getAttribute('lang') ?? 'panel'),
  )
}

for (const lang of ORDER)
  for (const by of ['page', 'browser'] as const)
    test(`cr-10-accessibility-1, WCAG 1.4.4 ${lang}: with text enlarged by the ${by}, the language panel and every name are on screen`, async ({
      page,
    }) => {
      for (const url of [paths.home(lang), paths.office(lang)])
        for (const px of [20, 24, 32]) {
          await load(page, url, 320)
          await enlarge(page, by, px)
          await openPanel(page)
          for (const width of [320, 375, 479, 480, 560, 639, 640, 700, 767, 768, 1024, 1280]) {
            await page.setViewportSize({ width, height: 640 })
            const at = `${url} at ${String(width)} px, text ${String(px)} px`
            expect(await offScreen(page), at).toEqual([])
            for (const a of await page.locator(`${PANEL} a`).all()) {
              await a.scrollIntoViewIfNeeded()
              await expect(a, at).toBeInViewport({ ratio: 1 })
            }
          }
        }
    })

for (const by of ['page', 'browser'] as const)
  test(`cr-10-accessibility-1: the check sees the old panel off screen (text enlarged by the ${by})`, async ({
    browser,
  }) => {
    const context = await browser.newContext({ bypassCSP: true })
    const page = await context.newPage()
    await load(page, '/en/', 320)
    await enlarge(page, by, 32)
    await openPanel(page)
    expect(await offScreen(page)).toEqual([])
    await page.addStyleTag({ content: OLD_PANEL })
    expect(await offScreen(page)).toContain('fa')
    await context.close()
  })

test('DS-94, DS-97: the fit check fails on seeded overflow and on seeded overlap', async ({
  page,
}) => {
  await load(page, '/en/', 320)
  expect(await misfits(page)).toEqual([])
  const words = page.locator('.top__signin-w')
  await words.evaluate((el) => {
    el.textContent = 'Sign in and a great many more words than fit'
    // Without the limit that lets enlarged words wrap (cr-11-T40).
    const link = el.closest<HTMLElement>('.top__signin')
    if (link !== null) link.style.maxWidth = 'none'
  })
  expect((await misfits(page)).join()).toMatch(/top__signin past the edge/)
  expect(await reachingPast(page)).not.toEqual([])
  await load(page, '/en/', 320)
  await page.locator('.top__signin').evaluate((el) => {
    el.style.marginInlineStart = '-40px'
  })
  expect((await misfits(page)).join()).toMatch(/lang meets top__signin/)
  // Nothing passed the window's edge here: page overflow alone would not have seen it.
  expect(await reachingPast(page)).toEqual([])
})

test('DS-94: with JavaScript off a name leads to the same page in that language', async ({
  browser,
}) => {
  const context = await browser.newContext({ javaScriptEnabled: false })
  const page = await context.newPage()
  try {
    await load(page, '/en/office/', 360)
    await page.locator(CONTROL).focus()
    await page.keyboard.press('Enter')
    await page.locator(`${PANEL} a[hreflang="tg"]`).click()
    await expect(page).toHaveURL(/\/tg\/office\/$/)
    await expect(page.locator('html')).toHaveAttribute('lang', 'tg')
  } finally {
    await context.close()
  }
})

for (const path of ['/fa/', '/en/office/', '/ar/_gallery/booking/', '/strabismus/children/'])
  test(`DS-94 "Keyboard order": the control follows the skip link; Escape, Tab past the last name and Shift+Tab before the control close the panel (${path})`, async ({
    page,
  }) => {
    await load(page, path, 360)
    const control = page.locator(CONTROL)
    const panel = page.locator(PANEL)
    const links = page.locator(`${PANEL} a`)
    await page.keyboard.press('Tab')
    await expect(page.locator('a.skip')).toBeFocused()
    // (cr-11-T97) On the home page the mark, a link, stands between the two.
    const home = path === '/fa/'
    if (home) {
      await page.keyboard.press('Tab')
      await expect(page.locator('.top .brand')).toBeFocused()
    }
    await page.keyboard.press('Tab')
    await expect(control).toBeFocused()
    expect(await control.evaluate((el) => getComputedStyle(el).outlineStyle)).toBe('solid')
    // Names in the closed panel are not Tab stops.
    await page.keyboard.press('Tab')
    await expect(page.locator('.top__signin')).toBeFocused()
    await page.keyboard.press('Shift+Tab')
    // Space opens it too; Escape closes it from a name, with focus on the control.
    await page.keyboard.press('Space')
    await expect(panel).toBeVisible()
    await page.keyboard.press('Tab')
    await expect(links.first()).toBeFocused()
    expect(await links.first().evaluate((el) => getComputedStyle(el).outlineStyle)).toBe('solid')
    await page.keyboard.press('Escape')
    await expect(panel).toBeHidden()
    await expect(control).toBeFocused()
    // Tab past the last name.
    await page.keyboard.press('Enter')
    const count = await links.count()
    for (let i = 0; i <= count; i++) await page.keyboard.press('Tab')
    await expect(panel).toBeHidden()
    await expect(page.locator('.top__signin')).toBeFocused()
    // Shift+Tab before the control.
    await page.keyboard.press('Shift+Tab')
    await page.keyboard.press('Enter')
    await expect(panel).toBeVisible()
    await page.keyboard.press('Shift+Tab')
    await expect(panel).toBeHidden()
    await expect(page.locator(home ? '.top .brand' : 'a.skip')).toBeFocused()
  })

for (const path of ['/fa/', '/en/office/'])
  for (const named of [true, false])
    test(`DS-94: the menu and the language panel are never both open, ${named ? 'by their shared name' : 'by site.js where the browser does not know `name`'} (${path})`, async ({
      page,
    }) => {
      await load(page, path, 1280)
      if (!named)
        await page.evaluate(() => {
          for (const d of document.querySelectorAll('details')) d.removeAttribute('name')
        })
      const open = (s: string) =>
        page.locator(s).evaluate((d) => d instanceof HTMLDetailsElement && d.open)
      await page.locator(CONTROL).click()
      expect(await open('details.lang')).toBe(true)
      await page.locator(`${MENU} > summary`).focus()
      // Opened by hand, its `toggle` event (a task of its own) let through before the key press.
      await page.locator('details.lang').evaluate((d) =>
        new Promise((done) => {
          d.addEventListener('toggle', done, { once: true })
          d.setAttribute('open', '')
        }).then(() => undefined),
      )
      await page.keyboard.press('Enter')
      await expect.poll(() => open(MENU)).toBe(true)
      await expect.poll(() => open('details.lang')).toBe(false)
      await page.locator(CONTROL).evaluate((s) => {
        if (s instanceof HTMLElement) s.click()
      })
      await expect.poll(() => open('details.lang')).toBe(true)
      await expect.poll(() => open(MENU)).toBe(false)
    })

for (const lang of ORDER)
  test(`DS-94, criterion 9 ${lang}: axe finds no violation with the language panel open, at 320 and 1280 px`, async ({
    page,
  }) => {
    const problems: Problems = []
    for (const url of [paths.home(lang), paths.office(lang)])
      for (const width of [320, 1280]) {
        await load(page, url, width)
        await openPanel(page)
        // While the panel is open nothing else in the strip or in an inner page's header is a target:
        // the control's own layer takes every tap there and closes the panel. axe does not see that
        // layer (a pseudo-element) and measures the part of a button the panel leaves uncovered, so
        // its target-size finding is dropped for those buttons, once the taps are shown to be taken.
        const found: Problems = []
        await axe(page, `${url} at ${String(width)} px, panel open`, found)
        if (url === paths.office(lang)) expect(await tapsBehindPanel(page)).toEqual([])
        problems.push(
          ...found.filter(
            (f) =>
              url !== paths.office(lang) ||
              !/target-size: .* at (?:\.menu > summary|\.btn--s)$/.test(f),
          ),
        )
      }
    expect(problems).toEqual([])
  })
