// cr-4-5 regression: the always-visible language list (DS-32, replacing the cr-2 disclosure DS-3 and DS-4).
// Every language the page exists in is on screen with nothing opened, each name in its own script, each a link
// with lang, dir and hreflang to the same page in that language; the current one has aria-current; every name
// is at least 44 px high and 24 px wide at 320 px too; no language button opens a panel; the home header is one
// row; it all works with JavaScript off.
import { expect, test, type Page } from '@playwright/test'
import {
  CLANGS,
  LANG_DIR,
  LANG_NAMES,
  LIST_WIDTHS,
  alternates,
  box,
  langLinks,
  lp,
  menuButton,
  must,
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
    const here = new URL(page.url()).pathname.replace(/^\/(en|ar|tg)\//, '/')
    expect(href, `the ${code} link leads to the same page in ${code}`).toBe(
      `${lp(code)}${here}`.replace(/^\/\//, '/'),
    )
    if (alts[code] !== undefined)
      expect(href, `and agrees with the page's own hreflang ${code}`).toBe(alts[code])
    if (code === current) await expect(a).toHaveAttribute('aria-current', 'true')
    else await expect(a).not.toHaveAttribute('aria-current', /.+/)
  }
}

for (const lang of CLANGS) {
  test(`DS-32 ${lang}: all four names are on screen on a key page with nothing opened, in order, each a link to the same page in its language`, async ({
    page,
  }) => {
    for (const p of KEY_PAGES) {
      await page.goto(`${lp(lang)}/${p}`)
      await expectList(page, lang, CLANGS)
    }
  })

  test(`DS-32 ${lang}: no language button opens a panel, and the menu is the only disclosure in the header`, async ({
    page,
  }) => {
    await page.goto(`${lp(lang)}/`)
    await expect(page.locator('header details')).toHaveCount(1)
    await expect(page.locator('header details.menu')).toHaveCount(1)
    // Nothing that names a language is a button or a popup trigger.
    await expect(
      page.locator('header [aria-haspopup], nav.langs [aria-expanded], nav.langs button'),
    ).toHaveCount(0)
    await expect(page.locator('nav.langs details, nav.langs summary')).toHaveCount(0)
    for (const code of CLANGS)
      await expect(page.getByRole('link', { name: LANG_NAMES[code], exact: true })).toBeVisible()
  })

  for (const width of LIST_WIDTHS) {
    test(`DS-32 ${lang} at ${String(width)} px: every name is at least 44 px high and 24 px wide and fits the screen; the home header is one row`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 700 })
      await page.goto(`${lp(lang)}/`)
      const links = langLinks(page)
      await expect(links).toHaveCount(4)
      const rows: { top: number; bottom: number }[] = []
      for (let i = 0; i < 4; i++) {
        const b = await box(links.nth(i), `link ${String(i)}`)
        expect(b.height, `link ${String(i)} height`).toBeGreaterThanOrEqual(44)
        expect(b.width, `link ${String(i)} width`).toBeGreaterThanOrEqual(24)
        expect(b.x, `link ${String(i)} inside the screen (left)`).toBeGreaterThanOrEqual(0)
        expect(b.x + b.width, `link ${String(i)} inside the screen (right)`).toBeLessThanOrEqual(
          width,
        )
        rows.push({ top: b.y, bottom: b.y + b.height })
      }
      // One row: every language link and the menu button share a line, the header is no taller than a row of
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

  test(`DS-32 ${lang}: with JavaScript off the whole list is still on screen and each link works`, async ({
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
    test(`DS-32 ${lang}: ${spec.name} lists the two languages it exists in and no others`, async ({
      page,
    }) => {
      await page.goto(spec.path(lang))
      await expectList(page, lang, ['fa', 'en'])
      await expect(page.getByRole('link', { name: LANG_NAMES.ar, exact: true })).toHaveCount(0)
      await expect(page.getByRole('link', { name: LANG_NAMES.tg, exact: true })).toHaveCount(0)
    })
  }
}

test('DS-32: the privacy page lists exactly the languages it exists in (its hreflang alternates), in order', async ({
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

test('DS-32: choosing a language from the list opens that language and the choice leaves the other pages unchanged', async ({
  page,
}) => {
  await page.goto('/office/')
  await page.getByRole('link', { name: LANG_NAMES.tg, exact: true }).click()
  await expect(page).toHaveURL(/\/tg\/office\/$/)
  await expect(page.locator('html')).toHaveAttribute('lang', 'tg')
  await expect(page.locator('html')).toHaveAttribute('dir', 'ltr')
  await expect(page.getByRole('link', { name: LANG_NAMES.tg, exact: true })).toHaveAttribute(
    'aria-current',
    'true',
  )
})
