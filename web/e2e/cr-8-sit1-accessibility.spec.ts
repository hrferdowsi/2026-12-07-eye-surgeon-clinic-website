// Bugs cr-8-sit1-accessibility-1 to 7 (cr-8 SIT round 1, sit b5a3139): focus on the staff
// dialogs, the refused staff forms and the confirmations (design-spec "Accessibility", "Staff";
// WCAG 2.4.3), and no loss with the page's text at 200% on a phone (WCAG 1.4.4 and 1.4.10;
// design-spec "Accessibility"). Each test fails on the code before its fix.
import type { Lang } from '@clinic/shared'
import { expect, test, type Page } from '@playwright/test'
import { baseUrl } from './support/env.js'
import { reachingPast } from './support/page-check.js'

const LANGS = ['fa', 'en', 'ar', 'tg'] as const satisfies readonly Lang[]
const prefix = (lang: Lang) => (lang === 'fa' ? '' : `/${lang}`)
const base = () => baseUrl('sample')
const gallery = (id: string, lang: Lang = 'fa') => `${base()}${prefix(lang)}/_gallery/${id}/`

async function big(page: Page, url: string, width: number, scale = '200%'): Promise<void> {
  await page.setViewportSize({ width, height: 800 })
  await page.goto(url)
  await page.evaluate((size) => {
    document.documentElement.style.fontSize = size
    return document.fonts.ready
  }, scale)
}

// ---------- 1: the cancel dialog opens on its first choice ----------

test('bug cr-8-sit1-accessibility-1: the staff cancel dialog opens with focus on its first radio, not the phone link', async ({
  page,
}) => {
  await page.route('**/staff/bookings/*/cancel/', async (route) => {
    if (route.request().method() !== 'GET') return route.fallback()
    await route.fulfill({ response: await route.fetch({ url: gallery('staff-cancel') }) })
  })
  await page.goto(gallery('staff-day'))
  const opener = page.locator('li.row', { hasText: 'چشم چپ' }).getByRole('link', { name: 'لغو' })
  await opener.focus()
  await page.keyboard.press('Enter')
  const dialog = page.getByRole('alertdialog')
  await expect(dialog).toBeVisible()
  await expect(dialog.getByRole('radio', { name: 'دوباره برای نوبت باز شود' })).toBeFocused()
  // Enter again does not start a call.
  expect(await page.evaluate(() => document.activeElement?.tagName)).toBe('INPUT')
})

// ---------- 2: a refused staff form focuses its summary ----------

for (const id of ['staff-closures-invalid', 'staff-edit-invalid', 'staff-edit-child-invalid'])
  test(`bug cr-8-sit1-accessibility-2: the refused staff form ${id} opens with focus on its error summary`, async ({
    page,
  }) => {
    await page.goto(gallery(id))
    const summary = page.locator('.errsum')
    await expect(summary).toBeFocused()
    await expect(summary).toHaveAttribute('role', 'alert')
  })

test('bug cr-8-sit1-accessibility-2: the child radios are invalid when the child question is the error', async ({
  page,
}) => {
  await page.goto(gallery('staff-edit-child-invalid'))
  for (const radio of await page.getByRole('radio').all())
    await expect(radio).toHaveAttribute('aria-invalid', 'true')
})

test('bug cr-8-sit1-accessibility-2: a staff page with no error leaves focus where it is', async ({
  page,
}) => {
  await page.goto(gallery('staff-closures'))
  expect(await page.evaluate(() => document.activeElement === document.body)).toBe(true)
})

// ---------- 3: staff pages at 200% ----------

for (const width of [320, 360]) {
  test(`bug cr-8-sit1-accessibility-3: at ${String(width)} px with text at 200% the staff day list with a count does not scroll sideways`, async ({
    page,
  }) => {
    await big(page, gallery('staff-day'), width)
    await expect(page.locator('.tabs .count').first()).toBeVisible()
    expect(await reachingPast(page)).toEqual([])
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      width,
    )
  })

  // The Linux runner's fonts are wider than the Mac's: forcing a wide fallback font on the rows
  // makes a phone number kept on one line reach past the screen on any machine (CI run
  // 51228763115: the Tel link, "a spans -48 to 181").
  test(`bug cr-8-sit1-accessibility-3: at ${String(width)} px with text at 200% in a wide fallback font the staff day rows' phone numbers stay on screen`, async ({
    page,
  }) => {
    await big(page, gallery('staff-day'), width)
    // Through the CSSOM: the page's policy refuses an injected style tag.
    await page.evaluate(() => {
      for (const el of document.querySelectorAll<HTMLElement>('.row, .row *'))
        el.style.setProperty('font-family', 'monospace', 'important')
      return document.fonts.ready
    })
    expect(await page.locator('.row a[href^="tel:"]').count()).toBeGreaterThan(0)
    expect(await reachingPast(page)).toEqual([])
    // The digits stay in order, left to right.
    for (const bdi of await page.locator('.row a[href^="tel:"] bdi').all())
      await expect(bdi).toHaveAttribute('dir', 'ltr')
  })

  test(`bug cr-8-sit1-accessibility-3: at ${String(width)} px with text at 200% a name of one long word in the closures warning wraps`, async ({
    page,
  }) => {
    await big(page, gallery('staff-closures'), width)
    await page.evaluate(() => {
      const name = document.querySelector('.notice li bdi')
      if (name) name.textContent = 'نمونه'.repeat(6) + 'ی'
    })
    expect(await reachingPast(page)).toEqual([])
  })
}

test('bug cr-8-sit1-accessibility-3: at the default size every phone number in the staff day rows is one line', async ({
  page,
}) => {
  for (const width of [320, 360, 1280]) {
    await page.setViewportSize({ width, height: 800 })
    await page.goto(gallery('staff-day'))
    await page.evaluate(() => document.fonts.ready)
    const tall = await page.evaluate(() =>
      [...document.querySelectorAll('.row a[href^="tel:"] bdi')]
        .filter((el) => {
          const line = parseFloat(getComputedStyle(el).lineHeight)
          return el.getBoundingClientRect().height > line * 1.5
        })
        .map((el) => el.textContent),
    )
    expect(tall, String(width)).toEqual([])
  }
})

// ---------- 4: the about page's head ----------

for (const lang of LANGS) {
  for (const width of [320, 360])
    test(`bug cr-8-sit1-accessibility-4: at ${String(width)} px with text at 200% the about page's breadcrumb wraps and the portrait is on screen (${lang})`, async ({
      page,
    }) => {
      await big(page, `${base()}${prefix(lang)}/about/`, width)
      const inside = await page.evaluate(() => {
        const vw = document.documentElement.clientWidth
        const box = (sel: string) => {
          const el = document.querySelector(sel)
          if (!el) return null
          const r = el.getBoundingClientRect()
          return { left: r.left, right: r.right }
        }
        const items = [...document.querySelectorAll('.phead .crumbs > *')].map((e) => {
          const r = e.getBoundingClientRect()
          return { left: r.left, right: r.right }
        })
        return { vw, crumbs: box('.phead .crumbs'), photo: box('.phead__photo'), items }
      })
      for (const b of [inside.crumbs, inside.photo, ...inside.items]) {
        expect(b).not.toBeNull()
        expect(b?.left ?? -1).toBeGreaterThanOrEqual(-1)
        expect(b?.right ?? Infinity).toBeLessThanOrEqual(inside.vw + 1)
      }
      expect(await reachingPast(page)).toEqual([])
    })

  test(`bug cr-8-sit1-accessibility-4: at the default size the portrait stays beside the name, as in the mockup (${lang})`, async ({
    page,
  }) => {
    for (const width of [320, 360, 1280]) {
      await page.setViewportSize({ width, height: 800 })
      await page.goto(`${base()}${prefix(lang)}/about/`)
      await page.evaluate(() => document.fonts.ready)
      const [h1, photo] = await Promise.all([
        page.locator('.phead h1').boundingBox(),
        page.locator('.phead__photo').boundingBox(),
      ])
      // Same row: the portrait's box overlaps the name's lines vertically.
      expect(photo?.y ?? Infinity, String(width)).toBeLessThan((h1?.y ?? 0) + (h1?.height ?? 0))
    }
  })
}

// ---------- 5: the not-found page's call button ----------

for (const lang of LANGS)
  for (const width of [320, 360])
    test(`bug cr-8-sit1-accessibility-5: at ${String(width)} px with text at 200% the not-found page does not scroll sideways and the number is whole (${lang})`, async ({
      page,
    }) => {
      await big(page, gallery('not-found', lang), width)
      expect(await reachingPast(page)).toEqual([])
      const tel = page.locator('main a[href^="tel:"]')
      await expect(tel).toHaveCount(1)
      expect(await tel.locator('bdi').evaluate((b) => b.getClientRects().length)).toBe(1)
      const [a, b] = await Promise.all([tel.boundingBox(), tel.locator('bdi').boundingBox()])
      expect((b?.x ?? 0) + (b?.width ?? 0)).toBeLessThanOrEqual((a?.x ?? 0) + (a?.width ?? 0) + 0.5)
    })

test('bug cr-8-sit1-accessibility-5: at the default size the call button is one line', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  await page.goto(gallery('not-found', 'en'))
  const tel = page.locator('main a[href^="tel:"]')
  expect(await tel.evaluate((a) => a.getBoundingClientRect().height)).toBeLessThanOrEqual(48.5)
})

// ---------- 6: the confirmations focus their heading ----------

// The call request is Persian and English only (R43); Arabic and Tajik have the abroad request.
const CONFIRMATIONS: Record<Lang, string[]> = {
  fa: ['ticket', 'request-done', 'request-done-abroad', 'abroad-done'],
  en: ['ticket', 'request-done', 'request-done-abroad', 'abroad-done'],
  ar: ['ticket', 'abroad-done'],
  tg: ['ticket', 'abroad-done'],
}
for (const lang of LANGS)
  for (const id of CONFIRMATIONS[lang])
    test(`bug cr-8-sit1-accessibility-6: the ${id} confirmation opens with focus on its heading (${lang})`, async ({
      page,
    }) => {
      await page.goto(gallery(id, lang))
      const heading = page.getByRole('heading', { level: 1 })
      await expect(heading).toBeFocused()
      await expect(heading).toHaveAttribute('tabindex', '-1')
    })

test('bug cr-8-sit1-accessibility-6: without script the booking confirmation still opens on its heading', async ({
  browser,
}) => {
  const context = await browser.newContext({ javaScriptEnabled: false })
  const page = await context.newPage()
  await page.goto(gallery('ticket', 'en'))
  await expect(page.getByRole('heading', { level: 1 })).toBeFocused()
  await context.close()
})

// ---------- 7: English reading pages at 200% ----------

for (const path of ['orbit/thyroid-eye-disease/', 'tear-ducts/adults/', 'articles/office-visit/'])
  for (const width of [320, 360])
    test(`bug cr-8-sit1-accessibility-7: at ${String(width)} px with text at 200% /en/${path} does not scroll sideways`, async ({
      page,
    }) => {
      await big(page, `${base()}/en/${path}`, width)
      expect(await reachingPast(page)).toEqual([])
    })
