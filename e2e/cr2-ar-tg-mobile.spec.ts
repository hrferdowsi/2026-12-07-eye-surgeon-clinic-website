// cr-2-5 Arabic and Tajik pages on a phone and at desktop widths: the language switch (BA-6), the home
// page's first screen (BA-9, M1), the way to book and call from the first screen (BA-4), and no sideways
// scrolling (01-scope.md success criterion 2). Also the retests of cr-2-sit1-mobile-1 and cr-2-sit1-functional-1
// on the new pages.
import { expect, test, type Page } from '@playwright/test'
import { AREA_NAMES_AR, DOCTOR_NAME_AR, IRAN_AR } from './ar.js'
import { must } from './cr2-support.js'
import { areaNames } from './cr3-support.js'
import { ALL_PAGES, SWITCH_NAMES, XLANGS, url, type XLang } from './cr2-ar-tg-support.js'

// cr-4 stopgap (tech lead, cr-4-T1; replaced by cr-4-T16): cr-4-T3 (DS-32) shows the language list
// open, without the cr-2 disclosure. These helpers work with either markup: they open the
// disclosure only where it still exists, and otherwise take the always-visible `.langs` list.
async function openLangs(page: Page) {
  const summary = page.locator('.langs summary')
  if ((await summary.count()) > 0) await summary.click()
}
async function langControl(page: Page) {
  const summary = page.locator('.langs summary')
  return (await summary.count()) > 0 ? summary : page.locator('.langs').first()
}

const AREA_NAMES: Record<XLang, string[]> = {
  ar: AREA_NAMES_AR,
  tg: areaNames('tg'),
}

for (const lang of XLANGS) {
  test(`cr-2-5 BA-6 R1: at 320 px the language control is inside the first screen and opens to four named links to the same page (${lang})`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 640 })
    for (const p of ['', 'office/', 'booking/', 'abroad/', 'strabismus/', 'check/', 'privacy/']) {
      await page.goto(url(lang, p))
      const control = await langControl(page)
      await expect(control, url(lang, p)).toBeVisible()
      const box = must(await control.boundingBox(), 'the language control')
      expect(box.y + box.height, `${url(lang, p)} inside the first screen`).toBeLessThanOrEqual(640)
      expect(box.x, url(lang, p)).toBeGreaterThanOrEqual(0)
      expect(box.x + box.width, url(lang, p)).toBeLessThanOrEqual(320)
      // Opened from the keyboard, where a disclosure still exists (cr-4 stopgap).
      if ((await page.locator('.langs summary').count()) > 0) {
        await control.focus()
        await page.keyboard.press('Enter')
      }
      const links = page.locator('.langs a')
      await expect(links, url(lang, p)).toHaveCount(4)
      expect(await links.allInnerTexts(), url(lang, p)).toEqual(SWITCH_NAMES)
      // The same page in each language.
      const hrefs = await links.evaluateAll((els) => els.map((e) => e.getAttribute('href')))
      expect(hrefs, url(lang, p)).toEqual([`/${p}`, `/en/${p}`, `/ar/${p}`, `/tg/${p}`])
      for (const h of hrefs) {
        const res = await page.request.get(must(h, 'href'))
        expect(res.status(), `${url(lang, p)} -> ${String(h)}`).toBe(200)
      }
      // The current language is marked.
      await expect(page.locator(`.langs a[hreflang="${lang}"]`)).toHaveAttribute(
        'aria-current',
        'true',
      )
    }
  })

  test(`cr-2-5 BA-6: tapping a language in the switch goes to that language's page (${lang})`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 360, height: 640 })
    await page.goto(url(lang, 'office/'))
    await openLangs(page)
    const other: XLang = lang === 'ar' ? 'tg' : 'ar'
    await page.locator(`.langs a[hreflang="${other}"]`).click()
    await expect(page).toHaveURL(new RegExp(`/${other}/office/$`))
    await expect(page.locator('html')).toHaveAttribute('lang', other)
  })

  test(`cr-2-5 BA-9 M1: the home page at 360 by 640 shows his name, the role line naming Tehran, five areas, a call and a book control and the number as digits, without scrolling (${lang})`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 360, height: 640 })
    await page.goto(url(lang, ''))
    const inside = async (loc: ReturnType<typeof page.locator>, what: string) => {
      const box = must(await loc.first().boundingBox(), what)
      expect(box.y, what).toBeGreaterThanOrEqual(0)
      expect(box.y + box.height, `${what} inside the first screen`).toBeLessThanOrEqual(640)
    }
    await inside(page.getByRole('heading', { level: 1 }), 'his name')
    await expect(page.getByRole('heading', { level: 1 })).toContainText(
      lang === 'ar' ? DOCTOR_NAME_AR : 'Фирдавсӣ',
    )
    const main = page.getByRole('main')
    for (const area of AREA_NAMES[lang]) await inside(main.getByText(area).first(), `area ${area}`)
    // The role line names Tehran, Iran.
    const first = await page.evaluate(() => {
      const out: string[] = []
      for (const el of document.querySelectorAll('header, main *')) {
        const r = el.getBoundingClientRect()
        if (r.top >= 0 && r.bottom <= 640 && el.children.length === 0) out.push(el.textContent)
      }
      return out.join(' ')
    })
    expect(first, 'role line').toMatch(lang === 'ar' ? /طهران/ : /Теҳрон/)
    expect(first, 'role line').toMatch(lang === 'ar' ? IRAN_AR : /Эрон/)
    expect(first, 'the number as digits').toMatch(/\+98 21 2284 5812/)
    const call = page.locator('a[href="tel:+982122845812"]:visible')
    await inside(call, 'a call control')
    const book = page.locator(`a[href="/${lang}/booking/"]:visible`)
    await inside(book, 'a book control')
  })

  test(`cr-2-5 BA-4 R4 (cr-2-sit1-functional-1): at 360, 768, 1024 and 1280 px every page's first screen has the number as digits and a book control (${lang})`, async ({
    page,
  }) => {
    for (const [w, h] of [
      [360, 640],
      [768, 1024],
      [1024, 768],
      [1280, 800],
    ] as const) {
      await page.setViewportSize({ width: w, height: h })
      for (const p of ['', 'about/', 'office/', 'abroad/', 'booking/', 'eyelids/']) {
        await page.goto(url(lang, p))
        const seen = await page.evaluate((hh) => {
          const out: string[] = []
          for (const el of document.querySelectorAll('a')) {
            const r = el.getBoundingClientRect()
            if (r.width > 0 && r.top >= 0 && r.bottom <= hh)
              out.push(`${el.getAttribute('href') ?? ''} ${el.textContent}`)
          }
          return out.join('\n')
        }, h)
        expect(seen, `${url(lang, p)} at ${String(w)} px: the number`).toContain('+98 21 2284 5812')
        if (p !== 'booking/')
          expect(seen, `${url(lang, p)} at ${String(w)} px: a book control`).toContain(
            `/${lang}/booking/`,
          )
      }
    }
  })

  test(`cr-2 scope criterion 2 (cr-2-sit1-mobile-1): no sideways scrolling from 320 to 1280 px on any page (${lang})`, async ({
    page,
  }) => {
    for (const w of [320, 360, 375, 390, 393, 412, 600, 768, 1024, 1280]) {
      await page.setViewportSize({ width: w, height: 800 })
      for (const p of ALL_PAGES) {
        await page.goto(url(lang, p))
        const over = await page.evaluate(
          () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
        )
        expect(over, `${url(lang, p)} at ${String(w)} px`).toBeLessThanOrEqual(0)
      }
    }
  })
}

test('cr-2-5 BA-6: on a Persian-and-English-only page the language control offers only Persian and English, never Arabic or Tajik', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 640 })
  await page.goto('/orbit/thyroid-eye-disease/')
  await expect(page.locator('a.lang')).toHaveAttribute('href', '/en/orbit/thyroid-eye-disease/')
  await expect(page.locator('a[hreflang="ar"], a[hreflang="tg"]')).toHaveCount(0)
  await page.goto('/en/articles/office-visit/')
  await expect(page.locator('a.lang')).toHaveAttribute('href', '/articles/office-visit/')
  await expect(page.locator('a[hreflang="ar"], a[hreflang="tg"]')).toHaveCount(0)
})

// cr-2-sit2-regression-1: the check-a-booking page shows neither the office number nor a book control in
// the first screen at 360 px, in any of the four languages. Green while the bug stands; delete the
// annotation when it is fixed.
for (const prefix of ['', '/en', '/ar', '/tg']) {
  test(`cr-2-5 BA-4 R4 (cr-2-sit2-regression-1): at 360 px the first screen of ${prefix}/check/ holds the number as digits`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 360, height: 640 })
    await page.goto(`${prefix}/check/`)
    const seen = await page.evaluate(() =>
      [...document.querySelectorAll('a[href^="tel:"]')]
        .filter((e) => {
          const r = e.getBoundingClientRect()
          return r.width > 0 && r.top >= 0 && r.bottom <= 640
        })
        .map((e) => e.getAttribute('href')),
    )
    expect(seen).toContain('tel:+982122845812')
  })
}

test('cr-2-5 BA-6: on the Persian and English key pages the control offers all four languages', async ({
  page,
}) => {
  for (const p of ['/', '/en/', '/office/', '/en/booking/']) {
    await page.goto(p)
    await openLangs(page)
    expect(await page.locator('.langs a').allInnerTexts(), p).toEqual(SWITCH_NAMES)
  }
})

// cr-2-sit1-mobile-1 was found on phones (390 and 393 px, touch): the same widths with the phone's
// touch and pixel-ratio settings, on the booking page of every language.
for (const [name, width, height] of [
  ['an iPhone 13', 390, 844],
  ['a Pixel 5', 393, 851],
] as const) {
  test(`cr-2 scope criterion 2 (cr-2-sit1-mobile-1): ${name} (${String(width)} px, touch) does not scroll sideways on the booking and check pages in four languages`, async ({
    browser,
  }) => {
    const ctx = await browser.newContext({
      viewport: { width, height },
      isMobile: true,
      hasTouch: true,
      deviceScaleFactor: 3,
    })
    try {
      const page = await ctx.newPage()
      for (const p of ['/booking/', '/en/booking/', '/ar/booking/', '/tg/booking/', '/en/check/']) {
        await page.goto(p)
        const over = await page.evaluate(
          () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
        )
        expect(over, `${p} on ${name}`).toBeLessThanOrEqual(0)
      }
    } finally {
      await ctx.close()
    }
  })
}
