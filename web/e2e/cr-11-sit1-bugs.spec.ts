// Bugs of cr-11, test round 1 on sit: the office map's lines (mobile-1), the number in the bar at the
// foot (mobile-2), the reference and the page head with the text enlarged (accessibility-1, -2) and
// the strip above the header (accessibility-4).
import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'
import { baseUrl } from './support/env.js'

const LANGS = ['fa', 'en', 'ar', 'tg'] as const
type Lang = (typeof LANGS)[number]
const at = (lang: Lang, path: string) =>
  `${baseUrl('sample')}${lang === 'fa' ? '' : `/${lang}`}/${path}`
const open = async (page: Page, url: string, width: number, text = 100) => {
  await page.setViewportSize({ width, height: 700 })
  await page.goto(url)
  await page.evaluate(
    (size) => {
      document.documentElement.style.fontSize = size
    },
    `${String(text)}%`,
  )
  await page.evaluate(() => document.fonts.ready)
}
/** The lines an element's text stands on: the first letter of each. */
const lines = (page: Page, selector: string) =>
  page
    .locator(selector)
    .first()
    .evaluate((el) => {
      const out: { top: number; text: string }[] = []
      const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT)
      for (let node = walk.nextNode(); node !== null; node = walk.nextNode()) {
        const value = node.textContent ?? ''
        for (let i = 0; i < value.length; i++) {
          const range = document.createRange()
          range.setStart(node, i)
          range.setEnd(node, i + 1)
          const { top } = range.getBoundingClientRect()
          const last = out.at(-1)
          if (last !== undefined && Math.abs(last.top - top) < 4) last.text += value[i] ?? ''
          else out.push({ top, text: value[i] ?? '' })
        }
      }
      return out.map((l) => l.text)
    })

for (const lang of LANGS) {
  test(`cr-11-sit1-mobile-1, DS-149 ${lang}: every line of the office map stands at its own height`, async ({
    page,
  }) => {
    await open(page, at(lang, 'office/'), 320)
    const labels = await page.locator('.map svg text').evaluateAll((all) =>
      all.map((text) => ({
        words: text.textContent,
        tops: [...text.querySelectorAll('tspan[x]')].map((t) => t.getBoundingClientRect().top),
      })),
    )
    expect(labels).toHaveLength(6)
    // Chromium draws a `dy` as meant and WebKit does not, in text that runs right to left: none may
    // come back.
    await expect(page.locator('.map svg tspan[dy]')).toHaveCount(0)
    expect(await page.locator('.map svg tspan[x]:not([y])').count()).toBe(0)
    const two = labels.filter((l) => l.tops.length > 1)
    expect(two.length).toBeGreaterThan(0)
    for (const { words, tops } of two)
      expect((tops[1] ?? 0) - (tops[0] ?? 0), words).toBeGreaterThan(12)
  })

  test(`cr-11-sit1-mobile-2 ${lang}: the number in the bar at the foot is whole at 320 px, also with the text at 200%`, async ({
    page,
  }) => {
    for (const path of ['about/', 'office/'])
      for (const text of [100, 130, 200]) {
        await open(page, at(lang, path), 320, text)
        const where = `${path} ${String(text)}%`
        expect(await lines(page, '.bar__num'), where).toHaveLength(1)
        const fits = await page.locator('.bar__num').evaluate((el) => {
          const words = document.createRange()
          words.selectNodeContents(el)
          const [a, b] = [words.getBoundingClientRect(), el.parentElement?.getBoundingClientRect()]
          return b !== undefined && a.left >= b.left + 4 && a.right <= b.right - 4
        })
        expect(fits, where).toBe(true)
      }
  })

  test(`cr-11-sit1-accessibility-1, WCAG 1.4.4 ${lang}: the whole reference is on the ticket with the text at 200%, on two lines only as its two fours`, async ({
    page,
  }) => {
    const ids = ['ticket', 'check-result', 'abroad-done']
    for (const id of ids)
      for (const width of [320, 360, 390, 768])
        for (const text of [100, 200]) {
          await open(page, at(lang, `_gallery/${id}/`), width, text)
          const where = `${id} ${String(width)} px ${String(text)}%`
          const found = await lines(page, '.ticket__top .ref')
          const fours = text === 200 && width <= 360 ? /^4,4$/ : text === 200 ? /^(8|4,4)$/ : /^8$/
          expect(found.map((l) => l.length).join(), where).toMatch(fours)
          expect(found.join(''), where).toMatch(/^[0-9۰-۹]{8}$/)
          const cut = await page.locator('.ticket__top').evaluate((top) => {
            const ticket = top.getBoundingClientRect()
            return [...top.children].some((el) => {
              const r = el.getBoundingClientRect()
              return r.left < ticket.left + 12 || r.right > ticket.right - 12
            })
          })
          expect(cut, where).toBe(false)
        }
  })

  test(`cr-11-sit1-accessibility-4 ${lang}: nothing of a public page stands outside its landmarks`, async ({
    page,
  }) => {
    for (const path of ['', 'about/', 'office/', '_gallery/booking/']) {
      await open(page, path === '' && lang === 'fa' ? at('fa', 'fa/') : at(lang, path), 360)
      const { violations } = await new AxeBuilder({ page })
        .withRules(['region', 'landmark-unique', 'landmark-no-duplicate-banner'])
        .analyze()
      expect(
        violations.flatMap((v) => v.nodes.map((n) => `${v.id} ${n.target.join(' ')}`)),
        path,
      ).toEqual([])
    }
  })
}

test('cr-11-sit1-accessibility-2, DS-44: at 320 px with the text at 200% every word of a page head is inside the screen', async ({
  page,
}) => {
  for (const path of [
    'en/articles/child-squint-anaesthesia/',
    'en/cataract-lasik-glaucoma/cataract/',
    'en/about/',
    'tg/orbit/',
    'orbit/thyroid-eye-disease/',
  ]) {
    await open(page, `${baseUrl('sample')}/${path}`, 320, 200)
    const out = await page.locator('.phead').evaluate((head) => {
      const past: string[] = []
      const walk = document.createTreeWalker(head, NodeFilter.SHOW_TEXT)
      for (let node = walk.nextNode(); node !== null; node = walk.nextNode()) {
        if (node.parentElement?.closest('.vh, svg, .phead__dot') != null) continue
        const range = document.createRange()
        range.selectNodeContents(node)
        for (const r of range.getClientRects())
          if (r.width > 0 && (r.left < 0 || r.right > innerWidth)) past.push(node.textContent ?? '')
      }
      return past
    })
    expect(out, path).toEqual([])
  }
})
