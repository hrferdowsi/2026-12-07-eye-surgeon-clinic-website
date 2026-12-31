// (bugs cr-11-sit7-mobile-1, cr-11-sit7-mobile-2, cr-11-sit7-mobile-2-2; WCAG 1.4.4, DS-44) Text at
// 200% on a narrow phone, in Safari's engine and in Chrome's: the phone number in a record's head, the
// staff's visit rows, and the drawings of the reasons. The root's font size stands for the reader's
// own text size. CI has Chromium only.
import { existsSync } from 'node:fs'
import { expect, test, webkit, type Page } from '@playwright/test'
import { baseUrl } from './support/env.js'
import { LANGS } from './support/look-up.js'
import { reachingPast } from './support/page-check.js'

const ENGINES = existsSync(webkit.executablePath())
  ? (['webkit', 'chromium'] as const)
  : (['chromium'] as const)

const open = async (page: Page, lang: string, path: string, width: number, text: string) => {
  await page.setViewportSize({ width, height: 700 })
  await page.goto(`${baseUrl('sample')}${lang === 'fa' ? '' : `/${lang}`}${path}`)
  await page.evaluate((x) => (document.documentElement.style.fontSize = x), text)
  await page.evaluate(() => document.fonts.ready)
}

/** (bug cr-11-sit9-regression-2) Whether two pictures show the same. Two pictures of one unchanged
 *  page can differ in the smoothing of a few edges, so their bytes do not say it: a pixel counts
 *  when a channel is more than 24 of 255 away. `blank` is an empty page to read them in. */
const samePicture = (blank: Page, one: Buffer, other: Buffer) =>
  blank.evaluate(
    async (pictures) => {
      const [a, b] = await Promise.all(
        pictures.map(async (text) => {
          const bytes = Uint8Array.from(atob(text), (c) => c.charCodeAt(0))
          const image = await createImageBitmap(new Blob([bytes], { type: 'image/png' }))
          const canvas = new OffscreenCanvas(image.width, image.height)
          const context = canvas.getContext('2d')
          if (!context) throw new Error('no canvas')
          context.drawImage(image, 0, 0)
          return context.getImageData(0, 0, image.width, image.height)
        }),
      )
      if (a?.width !== b?.width || a?.height !== b?.height) return false
      return a?.data.every((x, i) => Math.abs(x - (b?.data[i] ?? 0)) <= 24) === true
    },
    [one.toString('base64'), other.toString('base64')],
  )

/** Words of the visit rows that stand on two lines, and parts of a row that lie over each other. A
 *  word may break at a hyphen or a half-space; the sample's `<script>` name is no word. */
const rows = (page: Page) =>
  page.locator('main').evaluate((main) => {
    const all = [...main.querySelectorAll('.row:has(> .row__time)')]
    const broken: string[] = []
    const over: string[] = []
    for (const row of all) {
      const walk = document.createTreeWalker(row, NodeFilter.SHOW_TEXT)
      for (let node = walk.nextNode(); node; node = walk.nextNode())
        for (const m of (node.textContent ?? '').matchAll(/[^\s\u200c-]+/g)) {
          if (/[<>]/.test(m[0])) continue
          const range = document.createRange()
          range.setStart(node, m.index)
          range.setEnd(node, m.index + m[0].length)
          const tops = [...range.getClientRects()].filter((r) => r.width > 1).map((r) => r.top)
          if (Math.max(...tops) - Math.min(...tops) > 4) broken.push(m[0])
        }
      const boxes = [...row.children].map((x) => x.getBoundingClientRect()).filter((r) => r.height)
      boxes.forEach((a, i) => {
        for (const b of boxes.slice(i + 1))
          if (
            Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1 &&
            Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1
          )
            over.push(row.textContent.slice(0, 40))
      })
    }
    return { rows: all.length, broken, over }
  })

for (const engine of ENGINES)
  for (const lang of LANGS) {
    test(`bug cr-11-sit7-mobile-1 (${engine}, ${lang}): without a birth date the phone number in a record's head stays on one line, on a row of its own`, async ({
      playwright,
    }) => {
      const browser = await playwright[engine].launch()
      const page = await browser.newPage({ locale: 'fa' })
      for (const width of [320, 360, 390])
        for (const text of ['100%', '130%', '200%'])
          for (const age of [true, false]) {
            await open(page, lang, '/_gallery/record-details/', width, text)
            const seen = await page.locator('.rechead__meta').evaluate((meta, age) => {
              const second = meta.children[1]
              if (second?.tagName !== 'SPAN' || second.childElementCount > 0)
                throw new Error('the second fact is not the age')
              if (!age) second.remove()
              const tel = meta.querySelector('a[href^="tel:"]')
              if (!tel) throw new Error('no phone')
              const range = document.createRange()
              range.selectNodeContents(tel.querySelector('bdi')?.firstChild ?? tel)
              const tops = [...range.getClientRects()].filter((r) => r.width > 1).map((r) => r.top)
              const own = tel.getBoundingClientRect()
              const others = [...meta.children].filter((x) => x !== tel)
              return {
                lines: Math.max(...tops) - Math.min(...tops) > 4 ? 2 : 1,
                beside: others.filter((x) => {
                  const b = x.getBoundingClientRect()
                  return b.bottom > own.top + 1 && b.top < own.bottom - 1
                }).length,
              }
            }, age)
            const what = `${String(width)} ${text} ${age ? 'with' : 'without'} an age`
            expect.soft(seen, what).toEqual({ lines: 1, beside: 0 })
            expect.soft(await reachingPast(page), what).toEqual([])
          }
      await browser.close()
    })

    test(`bug cr-11-sit7-mobile-2 (${engine}, ${lang}): the staff's visit rows break no word and no button's label at 200% text`, async ({
      playwright,
    }) => {
      const browser = await playwright[engine].launch()
      const page = await browser.newPage({ locale: 'fa' })
      for (const id of [
        'record-visits',
        'record-visits-doctor',
        'admin-sealed-record',
        'portal-staff-day',
        'portal-staff-find-name-check',
      ])
        for (const width of [320, 360]) {
          await open(page, lang, `/_gallery/${id}/`, width, '200%')
          await page.locator('.row details').evaluateAll((all) => {
            for (const x of all) x.setAttribute('open', '')
          })
          const seen = await rows(page)
          const what = `${id} ${String(width)}`
          expect.soft(seen.rows, what).toBeGreaterThan(0)
          expect.soft(seen, what).toMatchObject({ broken: [], over: [] })
          expect.soft(await reachingPast(page), what).toEqual([])
        }
      // At the default size the time keeps its column beside the visit.
      await open(page, lang, '/_gallery/record-visits/', 320, '100%')
      const row = page.locator('.row:has(> .row__time)').first()
      const [time, main] = await row.evaluate((x) =>
        [...x.children].map((c) => c.getBoundingClientRect().top),
      )
      expect(Math.abs((time ?? 0) - (main ?? 99))).toBeLessThanOrEqual(2)
      await browser.close()
    })
  }

for (const engine of ENGINES)
  test(`bug cr-11-sit7-mobile-2-2, DS-44 (${engine}): at 320 px and 200% text no part of a reason's drawing is painted, and at 100% it is drawn as before`, async ({
    playwright,
  }) => {
    const browser = await playwright[engine].launch()
    const page = await browser.newPage({ locale: 'fa', reducedMotion: 'reduce' })
    const blank = await browser.newPage()
    for (const lang of ['fa', 'en', 'ar', 'tg'])
      for (const path of ['/_gallery/booking-chosen/', '/_gallery/request/', '/abroad/'])
        for (const text of ['200%', '100%']) {
          // The gallery has the request form in Persian and English only.
          if (['ar', 'tg'].includes(lang) && path === '/_gallery/request/') continue
          await open(page, lang, path, 320, text)
          const what = `${lang} ${path} ${text}`
          const list = page.locator('.choices:has(.sketch)').first()
          expect(await list.locator('.sketch').count(), what).toBeGreaterThan(3)
          // What is painted, not the box: the same picture with the drawings switched off.
          const style = (name: string, value: string) =>
            list.locator('.sketch').evaluateAll(
              (all, [name, value]) => {
                for (const x of all) if (x instanceof SVGElement) x.style.setProperty(name, value)
              },
              [name, value] as const,
            )
          const drawn = await list.screenshot()
          // Only Safari's engine painted it, and CI has none: there the rule itself is looked at.
          for (const x of await list
            .locator('.sketch')
            .evaluateAll((all) => all.map((x) => getComputedStyle(x).overflow)))
            expect.soft(x, what).toBe('hidden')
          if (text === '100%') {
            await style('overflow', 'visible')
            expect
              .soft(await samePicture(blank, await list.screenshot(), drawn), `${what}: cut`)
              .toBe(true)
          }
          await style('visibility', 'hidden')
          const without = await list.screenshot()
          expect.soft(await samePicture(blank, without, drawn), what).toBe(text === '200%')
        }
    await browser.close()
  })
