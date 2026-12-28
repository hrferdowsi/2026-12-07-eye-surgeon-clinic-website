// cr-11-T83 (MK-81): the line of office days on a narrow phone. No comma or direction mark stands
// at the start of a line, apart from the words it belongs to.
import { paths } from '@clinic/shared'
import { expect, test, type Page } from '@playwright/test'
import { baseUrl } from './support/env.js'

const DAYS = { ar: 'السبت والاثنين والأربعاء', tg: 'анбе, душанбе ва чоршанбе' } as const

/** Every comma, stop or mark of the days' lines that does not stand on the line of the character before it. */
const parted = (page: Page, days: string) =>
  page.evaluate((words) => {
    const out: string[] = []
    let lines = 0
    for (const el of document.querySelectorAll('p, dd, li, td, span')) {
      if (!el.textContent.includes(words) || !el.checkVisibility()) continue
      if (
        [...el.querySelectorAll('p, dd, li, td, span')].some((c) => c.textContent.includes(words))
      )
        continue
      lines++
      const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT)
      let before: DOMRect | undefined
      for (let n = walker.nextNode(); n; n = walker.nextNode()) {
        const text = n.textContent ?? ''
        for (let i = 0; i < text.length; i++) {
          const ch = text.charAt(i)
          if (/\s/.test(ch)) continue
          const range = document.createRange()
          range.setStart(n, i)
          range.setEnd(n, i + 1)
          const box = range.getBoundingClientRect()
          if (/[،,.:\u200e\u200f]/.test(ch) && before && box.top > before.top + before.height / 2)
            out.push(`"${ch}" begins a line: ${text.slice(Math.max(0, i - 12), i + 12)}`)
          before = box
        }
      }
    }
    return { lines, out }
  }, days)

for (const lang of ['ar', 'tg'] as const)
  for (const big of [false, true])
    test(`MK-81: at 320 px${big ? ' with 200% text' : ''} no comma of the days is left at the start of a line (${lang})`, async ({
      page,
    }) => {
      await page.setViewportSize({ width: 320, height: 800 })
      for (const path of [
        paths.home(lang),
        paths.about(lang),
        paths.abroad(lang),
        paths.office(lang),
        `/${lang}/_gallery/booking/`,
        `/${lang}/_gallery/ticket/`,
        `/${lang}/_gallery/abroad-done/`,
      ]) {
        await page.goto(baseUrl('sample') + path)
        if (big)
          await page.evaluate(() => {
            document.documentElement.style.fontSize = '200%'
          })
        await page.evaluate(() => document.fonts.ready)
        const got = await parted(page, DAYS[lang])
        expect(got.lines, path).toBeGreaterThan(0)
        expect(got.out, path).toEqual([])
      }
    })

test('the check finds a comma that begins a line', async ({ page }) => {
  await page.setContent(`<p>${DAYS.tg}<br>, аз 16:00</p><p>${DAYS.tg}, аз 16:00</p>`)
  const got = await parted(page, DAYS.tg)
  expect(got.lines).toBe(2)
  expect(got.out).toHaveLength(1)
})
