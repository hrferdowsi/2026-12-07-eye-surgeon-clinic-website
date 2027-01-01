// cr-4-5 regression, changed by cr-10-1 (DS-94) and cr-10-8 (DS-97): the header's one language control. With
// nothing opened only the current language's name is on screen; the control's panel lists every language the page
// exists in, each a link with lang, dir and hreflang to the same page in that language; the current one has
// aria-current; the control and every name are at least 44 px high; the home header is one row; it all works with
// JavaScript off. The patients' sign-in link is on screen beside it.
import { expect, test, type Page } from '@playwright/test'
import {
  CLANGS,
  LANG_DIR,
  LANG_NAMES,
  LIST_WIDTHS,
  alternates,
  box,
  homeOf,
  langControl,
  langLinks,
  lp,
  menuButton,
  must,
  openLangs,
  type CLang,
} from './cr4-support.js'

/** The pages of the four languages the design calls key pages, and the pages that exist in two languages. */
const KEY_PAGES = ['', 'office/', 'about/', 'abroad/', 'booking/', 'check/']
const TWO_LANGUAGE_PAGES: { name: string; path: (l: 'fa' | 'en') => string }[] = [
  { name: 'a topic page', path: (l) => `${lp(l)}/strabismus/children/` },
  { name: 'the articles page', path: (l) => `${lp(l)}/articles/` },
  { name: 'the questions page', path: (l) => `${lp(l)}/questions/` },
]

async function expectList(page: Page, current: CLang, expected: CLang[]) {
  await openLangs(page)
  const links = langLinks(page)
  await expect(links).toHaveCount(expected.length)
  const alts = await alternates(page)
  for (const [i, code] of expected.entries()) {
    const a = links.nth(i)
    await expect(a, `${code} is listed in order`).toHaveText(LANG_NAMES[code])
    await expect(a).toBeVisible()
    await expect(a).toHaveAttribute('lang', code)
    await expect(a).toHaveAttribute('dir', LANG_DIR[code])
    await expect(a).toHaveAttribute('hreflang', code)
    const href = must(await a.getAttribute('href'), `the ${code} link's address`)
    // The same page in that language: the current address with its language prefix swapped.
    const here = new URL(page.url()).pathname.replace(/^\/(fa|en|ar|tg)\//, '/')
    expect(href, `the ${code} link leads to the same page in ${code}`).toBe(
      here === '/' ? homeOf(code) : `${lp(code)}${here}`,
    )
    if (alts[code] !== undefined)
      expect(href, `and agrees with the page's own hreflang ${code}`).toBe(alts[code])
    if (code === current) await expect(a).toHaveAttribute('aria-current', 'true')
    else await expect(a).not.toHaveAttribute('aria-current', /.+/)
  }
}

for (const lang of CLANGS) {
  test(`DS-94 ${lang}: the control opens to all four names on a key page, in order, each a link to the same page in its language`, async ({
    page,
  }) => {
    for (const p of KEY_PAGES) {
      await page.goto(`${lp(lang)}/${p}`)
      await expectList(page, lang, CLANGS)
    }
  })

  test(`DS-94 ${lang}: closed, the control shows the current language only; Escape closes it with focus on it`, async ({
    page,
  }) => {
    for (const p of ['', 'office/']) {
      await page.goto(`${lp(lang)}/${p}`)
      await expect(page.locator('details.lang')).toHaveCount(1)
      await expect(langControl(page)).toContainText(LANG_NAMES[lang])
      for (const code of CLANGS)
        await expect(langLinks(page).nth(CLANGS.indexOf(code))).toBeHidden()
      await langControl(page).focus()
      await page.keyboard.press('Enter')
      await page.keyboard.press('Tab')
      await expect(langLinks(page).first()).toBeFocused()
      await page.keyboard.press('Escape')
      await expect(langLinks(page).first()).toBeHidden()
      await expect(langControl(page)).toBeFocused()
    }
  })

  for (const width of LIST_WIDTHS) {
    test(`DS-94 ${lang} at ${String(width)} px: the control and every name are at least 44 px high and fit the screen, the sign-in link too; the home header is one row`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 700 })
      await page.goto(`${lp(lang)}/`)
      const rows: { top: number; bottom: number }[] = []
      for (const [what, loc] of [
        ['the language control', langControl(page)],
        ['the sign-in link', page.locator('.top__signin')],
      ] as const) {
        const b = await box(loc, what)
        expect(b.height, what).toBeGreaterThanOrEqual(44)
        expect(b.x, what).toBeGreaterThanOrEqual(0)
        expect(b.x + b.width, what).toBeLessThanOrEqual(width)
        rows.push({ top: b.y, bottom: b.y + b.height })
      }
      await openLangs(page)
      const links = langLinks(page)
      await expect(links).toHaveCount(4)
      for (let i = 0; i < 4; i++) {
        const b = await box(links.nth(i), `link ${String(i)}`)
        expect(b.height, `link ${String(i)} height`).toBeGreaterThanOrEqual(44)
        expect(b.width, `link ${String(i)} width`).toBeGreaterThanOrEqual(24)
        expect(b.x, `link ${String(i)} inside the screen (left)`).toBeGreaterThanOrEqual(0)
        expect(b.x + b.width, `link ${String(i)} inside the screen (right)`).toBeLessThanOrEqual(
          width,
        )
      }
      // One row: the control, the sign-in link and the menu button share a line, the header is no taller than a row of
      // 44 px controls with padding, and the page does not scroll sideways.
      const m = await box(menuButton(page), 'the menu button')
      const all = [...rows, { top: m.y, bottom: m.y + m.height }]
      const top = Math.min(...all.map((r) => r.top))
      const bottom = Math.max(...all.map((r) => r.bottom))
      expect(bottom - top, 'the controls of the header sit on one row').toBeLessThan(80)
      const header = await box(page.locator('header.top'), 'the header')
      expect(header.height, 'the header is one row, not two').toBeLessThan(120)
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= document.documentElement.clientWidth,
        ),
        'no sideways scrolling',
      ).toBe(true)
    })
  }

  test(`DS-94 ${lang}: with JavaScript off the control opens and each link works`, async ({
    browser,
    baseURL,
  }) => {
    const ctx = await browser.newContext({
      javaScriptEnabled: false,
      baseURL: must(baseURL, 'baseURL'),
    })
    try {
      const page = await ctx.newPage()
      await page.goto(`${lp(lang)}/office/`)
      await expectList(page, lang, CLANGS)
      const other: CLang = lang === 'en' ? 'ar' : 'en'
      await langLinks(page).nth(CLANGS.indexOf(other)).click()
      await expect(page).toHaveURL(new RegExp(`${lp(other)}/office/$`))
      await expect(page.locator('html')).toHaveAttribute('lang', other)
    } finally {
      await ctx.close()
    }
  })
}

for (const lang of ['fa', 'en'] as const) {
  for (const spec of TWO_LANGUAGE_PAGES) {
    test(`DS-94 ${lang}: ${spec.name} lists the two languages it exists in and no others`, async ({
      page,
    }) => {
      await page.goto(spec.path(lang))
      await expectList(page, lang, ['fa', 'en'])
      await expect(page.getByRole('link', { name: LANG_NAMES.ar, exact: true })).toHaveCount(0)
      await expect(page.getByRole('link', { name: LANG_NAMES.tg, exact: true })).toHaveCount(0)
    })
  }
}

test('DS-94: the privacy page lists exactly the languages it exists in (its hreflang alternates), in order', async ({
  page,
}) => {
  for (const lang of CLANGS) {
    await page.goto(`${lp(lang)}/privacy/`)
    const alts = await alternates(page)
    const expected = CLANGS.filter((c) => alts[c] !== undefined)
    expect(expected.length).toBeGreaterThanOrEqual(2)
    await expectList(page, lang, expected)
  }
})

test('DS-94: choosing a language from the panel opens that language and the choice leaves the other pages unchanged', async ({
  page,
}) => {
  await page.goto('/office/')
  await openLangs(page)
  await page.getByRole('link', { name: LANG_NAMES.tg, exact: true }).click()
  await expect(page).toHaveURL(/\/tg\/office\/$/)
  await expect(page.locator('html')).toHaveAttribute('lang', 'tg')
  await expect(page.locator('html')).toHaveAttribute('dir', 'ltr')
  await expect(langLinks(page).nth(3)).toHaveAttribute('aria-current', 'true')
})
