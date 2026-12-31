// (DS-197, DS-114; bugs cr-11-sit3-mobile-3 and cr-11-sit5-mobile-2-4) Text at 200% on a narrow
// phone, in Safari's engine and in Chrome's: the office's name in the portal's bar wraps between
// its words, and the office's number on the patient's home stays on one line inside its box. The
// root's font size stands for the reader's own text size. CI has Chromium only for these tests.
import { existsSync } from 'node:fs'
import { expect, test, webkit, type Page } from '@playwright/test'
import { baseUrl } from './support/env.js'
import { LANGS, plang, type L } from './support/look-up.js'
import { reachingPast } from './support/page-check.js'

const ENGINES = existsSync(webkit.executablePath())
  ? (['webkit', 'chromium'] as const)
  : (['chromium'] as const)

const open = async (page: Page, lang: L, id: string, width: number, text: string) => {
  await page.setViewportSize({ width, height: 700 })
  await page.goto(`${baseUrl('sample')}${plang(lang)}/_gallery/${id}/`)
  await page.evaluate((x) => (document.documentElement.style.fontSize = x), text)
  await page.evaluate(() => document.fonts.ready)
}

/** The bar: words of the name on two lines, whether it is cut, and where the link and the pill are. */
const bar = (page: Page) =>
  page.locator('.ptop').evaluate((el) => {
    const name = el.querySelector('.ptop__home > span')
    const home = el.querySelector('.ptop__home')?.getBoundingClientRect()
    const pill = el.querySelector('.me > summary')?.getBoundingClientRect()
    if (!name || !home || !pill) throw new Error('no bar')
    const broken: string[] = []
    const walk = document.createTreeWalker(name, NodeFilter.SHOW_TEXT)
    for (let node = walk.nextNode(); node; node = walk.nextNode())
      for (const m of (node.textContent ?? '').matchAll(/\S+/g)) {
        const range = document.createRange()
        range.setStart(node, m.index)
        range.setEnd(node, m.index + m[0].length)
        const tops = [...range.getClientRects()].filter((r) => r.width > 0).map((r) => r.top)
        if (Math.max(...tops) - Math.min(...tops) > 4) broken.push(m[0])
      }
    const start = getComputedStyle(el).direction === 'rtl' ? 'right' : 'left'
    const end = start === 'right' ? 'left' : 'right'
    return {
      broken,
      cut: name.scrollWidth > name.clientWidth + 1 && getComputedStyle(name).overflow !== 'visible',
      over: home.bottom > pill.top + 1 && home.right > pill.left + 1 && home.left < pill.right - 1,
      outside: [home, pill].filter((b) => b.left < 0 || b.right > innerWidth).length,
      low: Math.min(home.height, pill.height),
      under: pill.top >= home.bottom,
      // The pill is at the bar's end, wherever its line is.
      toEnd: end === 'right' ? innerWidth - pill.right : pill.left,
    }
  })

for (const engine of ENGINES)
  for (const lang of LANGS) {
    test(`bug cr-11-sit3-mobile-3, DS-197 a (${engine}, ${lang}): no word of the office's name is broken or cut, and the pill is whole`, async ({
      playwright,
    }) => {
      const browser = await playwright[engine].launch()
      const page = await browser.newPage({ locale: 'fa' })
      for (const id of [
        'portal-patient-home',
        'admin-home',
        'assistant-home',
        'portal-staff-day',
        'services',
      ])
        for (const width of [320, 340, 360, 400])
          for (const text of ['100%', '200%']) {
            await open(page, lang, id, width, text)
            const seen = await bar(page)
            const what = `${id} ${String(width)} ${text}: ${JSON.stringify(seen)}`
            expect
              .soft(seen, what)
              .toMatchObject({ broken: [], cut: false, over: false, outside: 0 })
            expect.soft(seen.low, what).toBeGreaterThanOrEqual(44)
            expect.soft(seen.toEnd, what).toBeLessThanOrEqual(24)
            if (text === '100%') expect.soft(seen.under, what).toBe(false)
            expect.soft(await reachingPast(page), what).toEqual([])
          }
      await browser.close()
    })

    test(`bug cr-11-sit5-mobile-2-4, DS-197 c (${engine}, ${lang}): the office's number is whole inside its box on the patient's home`, async ({
      playwright,
    }) => {
      const browser = await playwright[engine].launch()
      const page = await browser.newPage({ locale: 'fa' })
      for (const id of [
        'portal-patient-home',
        'portal-patient-home-off',
        'portal-patient-home-must-change',
      ])
        for (const width of [320, 340, 360, 380, 400, 480]) {
          await open(page, lang, id, width, '200%')
          const seen = await page.locator('.portal-main').evaluate((main) => {
            const bad: string[] = []
            for (const bdi of main.querySelectorAll(
              '.safety a > bdi, .pphone a > bdi, .btn--wrap > bdi',
            )) {
              const range = document.createRange()
              range.selectNodeContents(bdi)
              const rects = [...range.getClientRects()].filter((r) => r.width > 0)
              const tops = rects.map((r) => r.top)
              if (Math.max(...tops) - Math.min(...tops) > 4)
                bad.push(`two lines: ${bdi.textContent}`)
              const box = bdi.closest('.btn--wrap, .safety, .card, .pcard')?.getBoundingClientRect()
              const own = range.getBoundingClientRect()
              if (!box || own.left < box.left - 0.5 || own.right > box.right + 0.5)
                bad.push(`out of its box: ${bdi.textContent}`)
              if (box && (box.left < 7.5 || box.right > innerWidth - 7.5))
                bad.push(`nearer than 8 px to the edge: ${String(box.left)} ${String(box.right)}`)
            }
            const call = main.querySelector('.btn--wrap')?.getBoundingClientRect()
            if (call && call.height < 44) bad.push(`call button ${String(call.height)} px high`)
            return { bad, numbers: main.querySelectorAll('a[href^="tel:"] bdi').length }
          })
          const what = `${id} ${String(width)}`
          expect.soft(seen.numbers, what).toBeGreaterThan(0)
          expect.soft(seen.bad, what).toEqual([])
          expect.soft(await reachingPast(page), what).toEqual([])
        }
      await browser.close()
    })
  }

for (const lang of LANGS)
  test(`DS-193 e (${lang}): the first-password bar, which has no pill, stays one line at 200% text`, async ({
    page,
  }) => {
    // 280 px too: at 320 px it depends on a fraction of a pixel of the font whether the three fit.
    for (const width of [280, 320, 360]) {
      await open(page, lang, 'portal-password-first', width, '200%')
      const tops = await page.locator('.ptop .wrap > *').evaluateAll((all) =>
        all.map((x) => {
          const b = x.getBoundingClientRect()
          return Math.round(b.top + b.height / 2)
        }),
      )
      expect(tops).toHaveLength(3)
      expect(Math.max(...tops) - Math.min(...tops), String(width)).toBeLessThanOrEqual(2)
    }
  })
