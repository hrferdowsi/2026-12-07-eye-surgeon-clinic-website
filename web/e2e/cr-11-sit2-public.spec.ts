// Bugs of cr-11, test round 2 on sit, on the public pages: the ticket's text at 200% (accessibility-3-1),
// the chosen radio and the office map in forced colours (accessibility-2, -3-3), an answer the script
// puts into the abroad page (accessibility-3-2) and the footer's profile icon (accessibility-3-4).
import { BODIES } from '@clinic/shared/fixtures'
import { expect, test, type Page } from '@playwright/test'
import { PERSON } from '../dist/fixtures/states.js'
import { baseUrl } from './support/env.js'
import * as fill from './support/fill.js'

const LANGS = ['fa', 'en', 'ar', 'tg'] as const
type Lang = (typeof LANGS)[number]
const at = (lang: Lang, path: string) =>
  `${baseUrl('sample')}${lang === 'fa' ? '' : `/${lang}`}/${path}`
const enlarge = (page: Page) =>
  page.evaluate(async () => {
    document.documentElement.style.fontSize = '200%'
    await document.fonts.ready
  })
/** The words inside `box` that stand past its edges. */
const cut = (page: Page, box: string) =>
  page
    .locator(box)
    .first()
    .evaluate((el) => {
      const edge = el.getBoundingClientRect()
      const out: string[] = []
      const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT)
      for (let node = walk.nextNode(); node !== null; node = walk.nextNode()) {
        const parent = node.parentElement
        if (parent?.closest('.vh, dt, [hidden], svg') != null || !parent?.checkVisibility())
          continue
        const range = document.createRange()
        range.selectNodeContents(node)
        for (const r of range.getClientRects())
          if (r.width > 0 && (r.left < edge.left - 0.5 || r.right > edge.right + 0.5))
            out.push(node.textContent ?? '')
      }
      return out
    })

for (const lang of LANGS) {
  test(`cr-11-sit2-accessibility-3-1, WCAG 1.4.4 ${lang}: with the text at 200% every word of the ticket is inside it`, async ({
    page,
  }) => {
    test.setTimeout(240_000)
    const core = lang === 'fa' || lang === 'en'
    const ids = ['ticket', 'ticket-details', 'check-result', 'check-cancelled', 'abroad-done']
    for (const id of core ? [...ids, 'request-done'] : ids)
      for (const width of [320, 360, 375, 390, 412, 480, 600, 768, 1024]) {
        await page.setViewportSize({ width, height: 800 })
        await page.goto(at(lang, `_gallery/${id}/`))
        await enlarge(page)
        if ((await page.locator('.ticket').count()) === 0) continue
        const where = `${id} ${String(width)}`
        expect(await cut(page, '.ticket'), where).toEqual([])
        // From 768 px the map stands beside the details, and never under them.
        if (width >= 768 && (await page.locator('.ticket--map').count()) > 0)
          expect(await cut(page, '.ticket__main'), where).toEqual([])
      }
  })

  test(`cr-11-sit2-accessibility-3-2, WCAG 1.4.4 ${lang}: an answer the script puts into the abroad page looks as it does on a page of its own, and at 200% nothing goes past the screen`, async ({
    page,
  }) => {
    for (const [id, status] of [
      ['abroad-refused', 409],
      ['abroad-invalid', 422],
    ] as const) {
      await page.unrouteAll()
      await page.setViewportSize({ width: 360, height: 800 })
      const answer = at(lang, `_gallery/${id}/`)
      const look = () =>
        page
          .locator('[data-form-region="abroad"] :is(.refused, .refused bdi, .error, .error .icon)')
          .evaluateAll((els) =>
            els.map((el) => {
              const s = getComputedStyle(el)
              return [s.display, s.whiteSpace, s.marginBlockStart, s.color, s.fontWeight].join()
            }),
          )
      await page.goto(answer)
      const meant = await look()
      expect(meant.length, id).toBeGreaterThan(0)
      const body = await (await page.request.get(answer)).text()
      await page.route(
        (url) => url.pathname.endsWith('/abroad/request/'),
        (route) => route.fulfill({ status, contentType: 'text/html; charset=utf-8', body }),
      )
      await page.goto(at(lang, 'abroad/'))
      await fill.fillAbroad(page, {
        ...PERSON[lang === 'fa' ? 'fa' : 'en'],
        tel: BODIES.abroad.tel,
      })
      await page.locator('[data-form-region="abroad"] button[type="submit"]').click()
      await expect(page.locator('[data-form-region="abroad"] [data-focus]')).toBeFocused()
      expect(await look(), id).toEqual(meant)
      await enlarge(page)
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth - innerWidth),
        id,
      ).toBeLessThanOrEqual(0)
    }
  })

  test(`cr-11-sit2-accessibility-3-4, DS-127 ${lang}: the footer's profile icon has the cream of the links beside it`, async ({
    page,
  }) => {
    await page.goto(at(lang, lang === 'fa' ? 'fa/' : ''))
    const icons = page.locator('.foot .social a .icon')
    expect(await icons.count()).toBeGreaterThan(0)
    for (const icon of await icons.all())
      expect(await icon.evaluate((el) => getComputedStyle(el).stroke)).toBe('rgb(250, 244, 234)')
  })
}

for (const colorScheme of ['light', 'dark'] as const)
  test(`forced colours, ${colorScheme}: the chosen radio has its dot (cr-11-sit2-accessibility-2) and the map's labels can be read (cr-11-sit2-accessibility-3-3)`, async ({
    page,
  }) => {
    await page.emulateMedia({ forcedColors: 'active', colorScheme, reducedMotion: 'reduce' })
    for (const path of ['_gallery/request/', 'abroad/']) {
      await page.goto(at('en', path))
      const radio = page.locator('.choice input[type="radio"]:visible').first()
      await radio.check()
      const { dot, ground, ink, scale } = await radio.evaluate((el) => {
        const after = getComputedStyle(el, '::after')
        return {
          dot: after.backgroundColor,
          ground: getComputedStyle(el).backgroundColor,
          ink: getComputedStyle(document.body).color,
          scale: after.transform,
        }
      })
      expect(dot, path).toBe(ink)
      expect(dot, path).not.toBe(ground)
      expect(scale, path).toBe('matrix(1, 0, 0, 1, 0, 0)')
    }
    await page.goto(at('en', 'office/'))
    const ratios = await page.locator('.map svg').evaluate((svg) => {
      const light = (color: string) => {
        const [r = 0, g = 0, b = 0] = (color.match(/[\d.]+/g) ?? []).map((n) => {
          const c = Number(n) / 255
          return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
        })
        return 0.2126 * r + 0.7152 * g + 0.0722 * b
      }
      const ground = light(getComputedStyle(svg).backgroundColor)
      return [...svg.querySelectorAll('text')].map((t) => {
        const ink = light(getComputedStyle(t).fill)
        return (Math.max(ground, ink) + 0.05) / (Math.min(ground, ink) + 0.05)
      })
    })
    expect(ratios.length).toBeGreaterThan(4)
    for (const ratio of ratios) expect(ratio).toBeGreaterThanOrEqual(4.5)
  })
