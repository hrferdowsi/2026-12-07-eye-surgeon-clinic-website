// Bug cr-11-sit4-accessibility-2-1 (DS-162, DS-197 (b)): in the list of weeks no weekday name is broken inside
// the word, on the public booking page and on the patient's, measured with a range over the word.
// Also in WebKit, which CI does not install here:
//   npx playwright test cr-11-sit4-accessibility-2-1 --browser=webkit
import { expect, test } from '@playwright/test'
import { baseUrl } from './support/env.js'
import { reachingPast } from './support/page-check.js'

// Every day of the week: which days have times is the office's setting.
const WEEK = {
  fa: ['شنبه', 'یکشنبه', 'دوشنبه', 'سه‌شنبه', 'چهارشنبه', 'پنجشنبه', 'جمعه'],
  en: ['Saturday', 'Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'],
  ar: ['السبت', 'الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة'],
  tg: ['Шанбе', 'Якшанбе', 'Душанбе', 'Сешанбе', 'Чоршанбе', 'Панҷшанбе', 'Ҷумъа'],
}
const PAGES = [
  ...(['fa', 'en', 'ar', 'tg'] as const).map((lang) => ({ lang, id: 'booking' })),
  ...(['fa', 'en'] as const).map((lang) => ({ lang, id: 'portal-patient-book-time' })),
]

for (const { lang, id } of PAGES)
  for (const font of ['ours', 'fallback'])
    test(`DS-162, DS-197 (${lang}, ${id}, ${font} font): every weekday name stands on one line`, async ({
      page,
    }) => {
      if (font === 'fallback') await page.route(/\.woff2(\?|$)/, (route) => route.abort())
      await page.goto(`${baseUrl('sample')}${lang === 'fa' ? '' : `/${lang}`}/_gallery/${id}/`)
      await page.locator('.weeks > summary').click()
      await page.evaluate(() => document.fonts.ready)
      // The page's own names first, then each day of the week in every card.
      for (const names of [null, WEEK[lang]])
        for (const [width, text] of [
          [320, '100%'],
          [360, '100%'],
          [390, '100%'],
          [768, '100%'],
          [1280, '100%'],
          [320, '200%'],
          [360, '200%'],
        ] as const) {
          await page.setViewportSize({ width, height: 740 })
          await page.evaluate((t) => (document.documentElement.style.fontSize = t), text)
          const broken = await page.locator('.weeks__days b').evaluateAll((all, days) => {
            const found: string[] = []
            all.forEach((b, i) => {
              if (days) b.textContent = `${days[i % days.length] ?? ''} 23`
              const node = b.firstChild
              if (!(node instanceof Text)) return
              const range = document.createRange()
              range.setStart(node, 0)
              range.setEnd(node, node.data.indexOf(' '))
              const lines = new Set([...range.getClientRects()].map((r) => Math.round(r.top)))
              if (lines.size !== 1) found.push(range.toString())
            })
            return [...new Set(found)]
          }, names)
          const label = `${String(width)} ${text}${names ? ', every day' : ''}`
          expect(broken, label).toEqual([])
          expect(await reachingPast(page), label).toEqual([])
          if (names) continue
          // Three in a row where the longest name has the room.
          const row = await page
            .locator('.weeks__days')
            .first()
            .evaluate((ul) => {
              return getComputedStyle(ul).gridTemplateColumns.split(' ').length
            })
          if (text === '200%') expect(row, label).toBeLessThan(3)
          else if (lang === 'fa' || lang === 'ar') expect(row, label).toBe(3)
        }
    })
