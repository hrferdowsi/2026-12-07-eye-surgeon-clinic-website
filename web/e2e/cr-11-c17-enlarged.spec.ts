// (build cycle 17; DS-205, WCAG 1.4.4 and 1.4.10) One rule for enlarged text: nothing scrolls sideways, no
// word or number is broken, nothing lies over anything else; parts stand side by side only while each has
// room. Bugs cr-11-sit10-mobile-1, -2, cr-11-sit9-accessibility-1, -2, -3, cr-11-sit9-mobile-1, -2-2. The
// root's font size stands for the reader's own text size. Safari's engine runs where it is installed.
import { existsSync } from 'node:fs'
import { expect, test, webkit, type Browser, type Page } from '@playwright/test'
import { baseUrl } from './support/env.js'
import { LANGS } from './support/look-up.js'
import { reachingPast } from './support/page-check.js'

const ENGINES = existsSync(webkit.executablePath())
  ? (['chromium', 'webkit'] as const)
  : (['chromium'] as const)

const open = async (page: Page, lang: string, path: string, width: number, text: number) => {
  await page.setViewportSize({ width, height: 900 })
  await page.goto(`${baseUrl('sample')}${lang === 'fa' ? '' : `/${lang}`}${path}`)
  await page.evaluate((x) => {
    document.documentElement.style.fontSize = `${String(x)}%`
  }, text)
  await page.evaluate(() => document.fonts.ready)
}

/** Words and numbers inside `part` that stand on two lines, and words that lie over other words or over
 *  a button. A word may break at a hyphen, a half-space and the signs of an email. */
const look = (page: Page, part = 'main') =>
  page.evaluate((sel) => {
    const broken: string[] = []
    const drawn: { node: Node; box: DOMRect; text: string }[] = []
    for (const root of document.querySelectorAll(sel)) {
      const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
      for (let node = walk.nextNode(); node; node = walk.nextNode()) {
        const el = node.parentElement
        if (!el?.checkVisibility({ visibilityProperty: true })) continue
        if (el.closest('.vh, option, script, style, .md__wd, [hidden]')) continue
        for (const m of (node.textContent ?? '').matchAll(/[^\s\u200c@.\-/+]+/g)) {
          if (/[<>]/.test(m[0])) continue
          const range = document.createRange()
          range.setStart(node, m.index)
          range.setEnd(node, m.index + m[0].length)
          const parts = [...range.getClientRects()].filter((r) => r.width > 1)
          const tops = parts.map((r) => r.top)
          if (Math.max(...tops) - Math.min(...tops) > 4) broken.push(m[0])
          for (const box of parts) drawn.push({ node, box, text: m[0] })
        }
      }
    }
    const over: string[] = []
    const cross = (a: DOMRect, b: DOMRect) =>
      Math.min(a.right, b.right) - Math.max(a.left, b.left) > 2 &&
      Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > Math.min(a.height, b.height) / 2
    drawn.forEach((a, i) => {
      for (const b of drawn.slice(i + 1))
        if (a.node !== b.node && cross(a.box, b.box)) over.push(`${a.text} and ${b.text}`)
    })
    for (const btn of document.querySelectorAll(`${sel} .btn`)) {
      if (!btn.checkVisibility({ visibilityProperty: true })) continue
      const box = btn.getBoundingClientRect()
      for (const a of drawn)
        if (!btn.contains(a.node) && cross(a.box, box)) over.push(`${a.text} and a button`)
    }
    return { broken: [...new Set(broken)], over: [...new Set(over)].slice(0, 5) }
  }, part)

const CLEAN = { broken: [], over: [] }

for (const engine of ENGINES) {
  const each = (name: string, body: (page: Page) => Promise<void>) => {
    test(`DS-205 (${engine}): ${name}`, async ({ playwright }) => {
      test.slow()
      const browser: Browser = await playwright[engine].launch()
      const page = await browser.newPage({ locale: 'fa', reducedMotion: 'reduce' })
      await body(page)
      await browser.close()
    })
  }

  each('(a) the visits of a patient: whole words, nothing over a button', async (page) => {
    for (const lang of LANGS)
      for (const id of ['portal-patient-visits', 'portal-patient-visits-must-change'])
        for (const width of [1024, 1180, 1366, 1440])
          for (const text of [150, 200]) {
            await open(page, lang, `/_gallery/${id}/`, width, text)
            const what = `${id} ${lang} ${String(width)} ${String(text)}%`
            expect.soft(await look(page), what).toEqual(CLEAN)
            expect.soft(await reachingPast(page), what).toEqual([])
          }
  })

  each('(b) the visits of a record: the date and the line beside it do not touch', async (page) => {
    for (const lang of LANGS)
      for (const width of [1024, 1280])
        for (const text of [100, 150, 200]) {
          await open(page, lang, '/_gallery/record-visits/', width, text)
          // The longest date of the language, in every row.
          const gaps = await page.locator('.row__time.small').evaluateAll(
            (all, longest) =>
              all.map((el) => {
                const date = el.firstChild
                if (!(date instanceof Text)) throw new Error('no date')
                date.data = longest
                const range = document.createRange()
                range.selectNodeContents(el)
                const words = range.getBoundingClientRect()
                const main = el.nextElementSibling?.getBoundingClientRect()
                if (!main) throw new Error('no visit')
                const beside = main.top < words.bottom && main.bottom > words.top
                return beside ? Math.max(main.left - words.right, words.left - main.right) : 99
              }),
            lang === 'en' ? '30 September' : '۳۱ اردیبهشت',
          )
          const what = `${lang} ${String(width)} ${String(text)}%`
          if (text === 100) {
            const lines = await page.locator('.row__time.small').evaluateAll((all) =>
              all.map((el) => {
                const range = document.createRange()
                range.selectNodeContents(el.firstChild ?? el)
                return new Set([...range.getClientRects()].map((r) => Math.round(r.top))).size
              }),
            )
            expect.soft(new Set(lines), `${what}, the date on one line`).toEqual(new Set([1]))
          }
          expect.soft(gaps.length, what).toBeGreaterThan(1)
          expect.soft(Math.min(...gaps), what).toBeGreaterThanOrEqual(8)
          expect.soft(await look(page, '.row'), what).toEqual(CLEAN)
          expect.soft(await reachingPast(page), what).toEqual([])
        }
  })

  each('(c) the day list: the cards of a phone when the table has no room', async (page) => {
    for (const lang of LANGS)
      for (const [width, text] of [
        [1024, 130],
        [1024, 150],
        [1024, 200],
        [1280, 150],
        [1280, 200],
        [1440, 150],
        [1440, 200],
      ] as const) {
        await open(page, lang, '/_gallery/portal-staff-visits/', width, text)
        const what = `${lang} ${String(width)} ${String(text)}%`
        expect.soft(await reachingPast(page), what).toEqual([])
        const table = width >= 0.64 * 16 * text
        await expect.soft(page.locator('.v--wide').first(), what).toBeVisible({ visible: table })
        await expect.soft(page.locator('.v--narrow').first(), what).toBeVisible({ visible: !table })
        expect
          .soft(await page.locator('.vhead').evaluate((x) => x.clientHeight > 0), what)
          .toBe(table)
        await page.locator('.v details').evaluateAll((all) => {
          for (const x of all) x.setAttribute('open', '')
        })
        expect.soft(await reachingPast(page), `${what}, open`).toEqual([])
      }
    await open(page, 'en', '/_gallery/portal-staff-visits/', 1024, 100)
    await expect(page.locator('.vhead')).toBeInViewport()
    await expect(page.locator('.v--wide').first()).toBeVisible()
  })

  each('(d) the search for a patient: "Search" goes under the tick', async (page) => {
    for (const lang of LANGS)
      for (const id of ['portal-staff-patients-start', 'portal-staff-patients'])
        for (const width of [320, 360, 390])
          for (const text of [130, 150, 200]) {
            await open(page, lang, `/_gallery/${id}/`, width, text)
            const what = `${id} ${lang} ${String(width)} ${String(text)}%`
            expect.soft(await look(page, '.filters'), what).toEqual(CLEAN)
            expect.soft(await reachingPast(page), what).toEqual([])
          }
  })

  each('(e) facts: the value goes under its label, whole', async (page) => {
    for (const lang of LANGS)
      for (const id of ['portal-staff-visits', 'record-details', 'portal-profile-staff'])
        for (const width of [480, 568, 640, 667])
          for (const text of [150, 200]) {
            await open(page, lang, `/_gallery/${id}/`, width, text)
            await page.locator('.v details').evaluateAll((all) => {
              for (const x of all) x.setAttribute('open', '')
            })
            const what = `${id} ${lang} ${String(width)} ${String(text)}%`
            expect.soft((await look(page, '.kv')).broken, what).toEqual([])
            expect.soft(await reachingPast(page), what).toEqual([])
          }
  })

  each("(f) the number in the abroad page's panel is on one line at 320 px", async (page) => {
    for (const lang of ['fa', 'en', 'ar', 'tg'])
      for (const text of [100, 150, 200]) {
        await open(page, lang, '/abroad/', 320, text)
        const what = `${lang} ${String(text)}%`
        const lines = await page.locator('.aside .facts a[href^="tel:"] bdi').evaluateAll((all) =>
          all.map((el) => {
            const range = document.createRange()
            range.selectNodeContents(el)
            const boxes = [...range.getClientRects()]
            const panel = el.closest('.panel')?.getBoundingClientRect()
            return {
              lines: new Set(boxes.map((r) => Math.round(r.top))).size,
              inside: boxes.every((r) => panel && r.left >= panel.left && r.right <= panel.right),
            }
          }),
        )
        expect.soft(lines, what).toEqual([{ lines: 1, inside: true }])
        expect.soft(await reachingPast(page), what).toEqual([])
      }
  })

  each('(g) the month of working days breaks no name of a day', async (page) => {
    for (const lang of LANGS)
      for (const id of ['days', 'portal-staff-closures'])
        for (const [width, text] of [
          [768, 100],
          [1024, 100],
          [1024, 130],
          [1024, 150],
          [1024, 200],
          [1280, 200],
        ] as const) {
          await open(page, lang, `/_gallery/${id}/`, width, text)
          const what = `${id} ${lang} ${String(width)} ${String(text)}%`
          expect.soft((await look(page, '.month__wd, .md b')).broken, what).toEqual([])
          expect.soft(await reachingPast(page), what).toEqual([])
        }
  })
}
