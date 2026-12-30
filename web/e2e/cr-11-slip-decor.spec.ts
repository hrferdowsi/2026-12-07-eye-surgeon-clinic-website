// cr-11-T124 and cr-11-T125 in a browser: the visit slip on paper (R22b, BA-141, DS-166, DS-175, MK-89)
// and the autumn drawings (DS-154, DS-155, MK-83).
import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'
import { dict } from '../dist/i18n/index.js'
import { baseUrl } from './support/env.js'

const LANGS = ['fa', 'en', 'ar', 'tg'] as const
type Lang = (typeof LANGS)[number]
const WCAG = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']
const url = (lang: Lang, id: string) =>
  `${baseUrl('sample')}${lang === 'fa' ? '' : `/${lang}`}/_gallery/${id}/`
const sheets = async (page: Page) => {
  const pdf = await page.pdf({ preferCSSPageSize: true })
  const text = pdf.toString('latin1')
  // A4 in points: 595 by 842.
  return {
    count: (text.match(/\/Type\s*\/Page\b/g) ?? []).length,
    a4: /\/MediaBox\s*\[\s*0 0 59[45][.\d]* 84[12][.\d]*\s*\]/.test(text),
  }
}
/** The words that are on the paper. */
const onPaper = async (page: Page) => {
  await page.emulateMedia({ media: 'print' })
  return page.locator('body').innerText()
}

for (const lang of LANGS)
  test(`BA-141, DS-166, MK-89 ${lang}: the confirmation prints as one A4 slip and nothing else`, async ({
    page,
  }) => {
    await page.goto(url(lang, 'ticket-details'))
    expect(await sheets(page)).toEqual({ count: 1, a4: true })
    const t = dict(lang).forms.done
    const patient = await page.locator('.ticket').innerText()
    const text = await onPaper(page)
    for (const word of [
      t.slip.heading,
      t.slip.reference,
      t.slip.when,
      t.slip.whom.doctor,
      t.slip.patient,
      t.slip.address,
      t.slip.phone,
      t.slip.hours,
      `drferdousi.com${lang === 'fa' ? '' : `/${lang}`}/check`,
    ])
      expect(text).toContain(word)
    expect(text).toMatch(/[4۴][8۸][2۲][9۹][1۱][7۷][3۳][5۵]/)
    // The page shows both; the paper has neither, nor the heading and the footer of the page.
    const email = /\S+@\S+/.exec(patient)?.[0] ?? 'missing'
    const phone =
      /\+98 912 000 0011|\+968 9000 0011|\+9\d+ [\d ]+0011/.exec(patient)?.[0] ?? 'missing'
    expect(patient).toContain(email)
    expect(patient).toContain(phone)
    for (const no of [email, phone, '0011', t.heading, t.google, t.mobile])
      expect(text).not.toContain(no)
    await expect(page.locator('.slip .map')).toBeVisible()
    await expect(page.locator('[data-decor]').first()).toBeHidden()
  })

test('R22b, Q6: without the details on the page the paper has no name', async ({ page }) => {
  await page.goto(url('en', 'ticket'))
  expect((await sheets(page)).count).toBe(1)
  const text = await onPaper(page)
  expect(text).toContain('Visit slip')
  expect(text).not.toContain('Patient')
})

test('R22b: the optometrist and the portal’s confirmation have the same sheet; a cancelled visit has none', async ({
  page,
}) => {
  await page.goto(url('en', 'ticket-optometrist'))
  expect(await onPaper(page)).toContain('The optometrist')
  await page.emulateMedia({ media: null })
  for (const lang of ['fa', 'en'] as const) {
    await page.goto(url(lang, 'portal-patient-book-done'))
    const slips = await page.locator('.slip--visit').count()
    expect(slips).toBeGreaterThan(0)
    expect(await sheets(page)).toEqual({ count: slips, a4: true })
    const text = await onPaper(page)
    expect(text).toContain(dict(lang).forms.done.slip.heading)
    await expect(page.locator('h1')).toBeHidden()
    await page.emulateMedia({ media: null })
  }
  await page.goto(url('en', 'ticket-cancelled'))
  await expect(page.locator('.slip')).toHaveCount(0)
  await expect(page.locator('button[data-print]')).toHaveCount(0)
})

for (const [id, lang] of [
  ['ticket-details', 'fa'],
  ['ticket-details', 'en'],
  ['portal-patient-book-done', 'fa'],
] as const)
  test(`DS-175 ${id} ${lang}: the button prints, from the keyboard too; the page passes axe`, async ({
    page,
  }) => {
    await page.addInitScript(() => {
      Reflect.set(window, '__printed', 0)
      window.print = () => {
        Reflect.set(window, '__printed', Number(Reflect.get(window, '__printed')) + 1)
      }
    })
    // The colour under the pointer changes at once: axe must not read it half way.
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.goto(url(lang, id))
    const button = page.getByRole('button', { name: dict(lang).forms.done.print })
    await expect(button).toBeVisible()
    expect((await button.boundingBox())?.height).toBeGreaterThanOrEqual(44)
    await button.click()
    await button.focus()
    await page.keyboard.press('Enter')
    expect(await page.evaluate(() => Number(Reflect.get(window, '__printed')))).toBe(2)
    expect((await new AxeBuilder({ page }).withTags(WCAG).analyze()).violations).toEqual([])
  })

test('MK-89: the words about printing stand only where the browser can print', async ({
  page,
  browser,
}) => {
  const t = dict('en').forms.done
  await page.goto(url('en', 'ticket'))
  await expect(page.getByText(t.noSmsPrint)).toBeVisible()
  await expect(page.getByText(t.noSms)).toBeHidden()
  await page.addInitScript(() => {
    Object.defineProperty(window, 'print', { value: undefined })
  })
  await page.reload()
  await expect(page.getByText(t.noSms)).toBeVisible()
  await expect(page.locator('button[data-print]')).toBeHidden()
  const context = await browser.newContext({ javaScriptEnabled: false })
  const plain = await context.newPage()
  await plain.goto(url('en', 'ticket'))
  await expect(plain.getByText(t.noSms)).toBeVisible()
  await expect(plain.getByText(t.noSmsPrint)).toBeHidden()
  await expect(plain.locator('button[data-print]')).toBeHidden()
  await context.close()
})

test('standards 13h: the script or the font arriving late moves the confirmation by no more than 0.1', async ({
  browser,
}) => {
  const moved: string[] = []
  for (const lang of ['fa', 'en'] as const)
    for (const width of [320, 360, 412, 768, 1280]) {
      const context = await browser.newContext({ viewport: { width, height: 900 } })
      const page = await context.newPage()
      await page.route(/\.(?:woff2|js)$/, async (route) => {
        await new Promise((done) => setTimeout(done, 700))
        await route.continue()
      })
      await page.addInitScript(() => {
        Reflect.set(window, '__cls', 0)
        new PerformanceObserver((list) => {
          for (const e of list.getEntries())
            Reflect.set(
              window,
              '__cls',
              Number(Reflect.get(window, '__cls')) + Number(Reflect.get(e, 'value')),
            )
        }).observe({ type: 'layout-shift', buffered: true })
      })
      await page.goto(url(lang, 'ticket-details'))
      await page.evaluate(() => document.fonts.ready)
      await page.waitForTimeout(200)
      const cls = await page.evaluate(() => Number(Reflect.get(window, '__cls')))
      if (cls > 0.1) moved.push(`${lang} ${String(width)}: ${cls.toFixed(3)}`)
      await context.close()
    }
  expect(moved).toEqual([])
})

const DRAWN = [
  ['fa', ''],
  ['fa', '_gallery/ticket-details/'],
  ['en', '_gallery/ticket-details/'],
  ['fa', '_gallery/portal-patient-home/'],
  ['en', '_gallery/portal-patient-home/'],
] as const
for (const [lang, path] of DRAWN)
  test(`DS-154, DS-155 ${lang}/${path}: the drawing comes in at the end corner, over no word, moves with nothing and does not print`, async ({
    page,
  }) => {
    for (const width of [320, 360, 768, 1280]) {
      await page.setViewportSize({ width, height: 800 })
      await page.goto(`${baseUrl('sample')}${lang === 'fa' ? '' : `/${lang}`}/${path}`)
      await page.evaluate(() => document.fonts.ready)
      const drawing = page.locator('svg.decor')
      await expect(drawing).toHaveCount(1)
      const found = await drawing.evaluate((svg) => {
        const boxes = [...svg.querySelectorAll('path')].map((p) => p.getBoundingClientRect())
        const holder = svg.parentElement ?? svg
        const area = (holder.closest('section, li') ?? holder.parentElement ?? holder) as Element
        const over: string[] = []
        const walk = document.createTreeWalker(area, NodeFilter.SHOW_TEXT)
        for (let n = walk.nextNode(); n !== null; n = walk.nextNode()) {
          if (n.textContent?.trim() === '' || n.parentElement?.checkVisibility() !== true) continue
          const range = document.createRange()
          range.selectNodeContents(n)
          for (const r of range.getClientRects())
            if (
              r.width > 1 &&
              boxes.some(
                (b) => b.left < r.right && b.right > r.left && b.top < r.bottom && b.bottom > r.top,
              )
            )
              over.push(n.textContent ?? '')
        }
        const s = svg.getBoundingClientRect()
        const h = holder.getBoundingClientRect()
        const style = getComputedStyle(svg)
        return {
          over,
          atEnd:
            getComputedStyle(holder).direction === 'rtl'
              ? s.left + s.width / 2 < h.left + h.width / 2
              : s.left + s.width / 2 > h.left + h.width / 2,
          mirrored: style.transform.startsWith('matrix(-1'),
          pointer: style.pointerEvents,
          moves: svg.getAnimations({ subtree: true }).length,
        }
      })
      expect(found, String(width)).toEqual({
        over: [],
        atEnd: true,
        mirrored: lang === 'fa',
        pointer: 'none',
        moves: 0,
      })
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
        ),
      ).toBeLessThanOrEqual(0)
    }
    await page.emulateMedia({ media: 'print' })
    await expect(page.locator('svg.decor')).toBeHidden()
  })
