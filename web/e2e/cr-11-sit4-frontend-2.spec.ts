// (cr-11, sit round 4) Bugs of the patient's pages in a browser, from the gallery: the office's number
// stays whole in the sentences that carry it (mobile-3), the way to ask for a call when the optometrist
// has no time (functional-2-02), and a long name on the page of a booked visit (mobile-1).
import { expect, test, type Page } from '@playwright/test'
import { paths } from '@clinic/shared'
import { baseUrl } from './support/env.js'
import { checkPage, reachingPast, settle } from './support/page-check.js'

const LANGS = ['fa', 'en'] as const
type L = (typeof LANGS)[number]
const gallery = (lang: L, id: string) =>
  `${baseUrl('sample')}${lang === 'fa' ? '' : '/en'}/_gallery/portal-patient-${id}/`

const enlarge = (page: Page, percent: number) =>
  page.evaluate((s) => {
    document.documentElement.style.fontSize = `${String(s)}%`
  }, percent)

/** The words of the page's messages that are drawn on more than one line; the number counts as one. */
const broken = (page: Page) =>
  page.evaluate(() => {
    const bad: string[] = []
    const lines = (range: Range) =>
      new Set(
        [...range.getClientRects()].filter((r) => r.width > 0).map((r) => Math.round(r.top / 4)),
      ).size
    for (const notice of document.querySelectorAll('main .notice')) {
      for (const tel of notice.querySelectorAll('a[href^="tel:"] bdi')) {
        const range = document.createRange()
        range.selectNodeContents(tel)
        if (lines(range) !== 1) bad.push(`number on ${String(lines(range))} lines`)
      }
      const walk = document.createTreeWalker(notice, NodeFilter.SHOW_TEXT)
      for (let n = walk.nextNode(); n !== null; n = walk.nextNode()) {
        if (n.parentElement?.closest('.vh, bdi') !== null) continue
        for (const m of (n.textContent ?? '').matchAll(/\S+/g)) {
          const range = document.createRange()
          range.setStart(n, m.index)
          range.setEnd(n, m.index + m[0].length)
          if (lines(range) > 1) bad.push(`split ${m[0]}`)
        }
      }
    }
    return bad
  })

const WITH_NUMBER = [
  'visits-must-change',
  'visits',
  'visits-off',
  'home-must-change',
  'cancel-late',
  'book-done-must-change',
  'book-off',
  'book-off-sent',
  'book-routine-phone',
  'book-routine-none',
]

test('bug cr-11-sit4-mobile-3, BA-146, WCAG 1.4.4: the office number is on one line and no word breaks, from 320 px, also at 200% text', async ({
  page,
}) => {
  test.slow()
  const bad: string[] = []
  for (const lang of LANGS)
    for (const id of WITH_NUMBER)
      for (const width of [320, 360, 390, 430, 768, 1280])
        for (const size of [100, 200]) {
          await page.setViewportSize({ width, height: 800 })
          await page.goto(gallery(lang, id))
          await enlarge(page, size)
          await settle(page)
          const at = `${lang} ${id} ${String(width)} ${String(size)}%`
          for (const b of [...(await broken(page)), ...(await reachingPast(page))])
            bad.push(`${at}: ${b}`)
        }
  expect(bad).toEqual([])
})

test('bug cr-11-sit4-mobile-3: on the visits page the warning has the width of the row, under the time', async ({
  page,
}) => {
  for (const lang of LANGS)
    for (const width of [320, 360, 768, 1280]) {
      await page.setViewportSize({ width, height: 800 })
      await page.goto(gallery(lang, 'visits-must-change'))
      const row = page.locator('.row:has(.notice--warn)')
      const [whole, time, warning] = await Promise.all(
        [row, row.locator('.row__time'), row.locator('.notice--warn')].map((x) => x.boundingBox()),
      )
      if (whole == null || time == null || warning == null) throw new Error('not drawn')
      expect(Math.abs(whole.width - warning.width), `${lang} ${String(width)}`).toBeLessThan(1)
      expect(warning.y).toBeGreaterThanOrEqual(time.y + time.height)
    }
})

for (const lang of LANGS) {
  test(`bug cr-11-sit4-functional-2-02, BA-99 (${lang}): the message has the focus, and Tab goes to the number and to "ask to be called"`, async ({
    page,
  }) => {
    await page.goto(gallery(lang, 'book-routine-phone'))
    await expect(page.locator('main .notice[data-focus]')).toBeFocused()
    await page.keyboard.press('Tab')
    await expect(page.locator('main .notice a[href^="tel:"]')).toBeFocused()
    await page.keyboard.press('Tab')
    const call = page.locator('main .notice a.btn')
    await expect(call).toBeFocused()
    expect(await call.getAttribute('href')).toBe(`${paths.request(lang)}optometrist/`)
  })

  for (const id of ['book-routine-phone', 'book-routine-none', 'book-done-long'])
    test(`standards 13h: the page checks pass (${lang}, ${id})`, async ({ browser }) => {
      expect(await checkPage(browser, gallery(lang, id))).toEqual([])
    })
}

test('bug cr-11-sit4-mobile-1, BA-107: a name of 80 letters wraps on every page of the booking', async ({
  page,
}) => {
  test.slow()
  const bad: string[] = []
  for (const lang of LANGS)
    for (const id of ['book-done-long', 'book', 'book-one', 'book-time', 'book-time-two'])
      for (const width of [320, 360, 390, 430, 640, 1280])
        for (const size of [100, 200]) {
          await page.setViewportSize({ width, height: 800 })
          await page.goto(gallery(lang, id))
          await enlarge(page, size)
          await page.evaluate(() => {
            // The other pages have the usual names: every name on them becomes a long one.
            const first = document.querySelector('.people__card bdi')?.textContent ?? ''
            const long = `${'مهرانگیز'.repeat(5)} ${'مهرانگیز'.repeat(5)}`
            const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
            for (let n = walk.nextNode(); n !== null; n = walk.nextNode())
              if (first !== '' && (n.nodeValue ?? '').includes(first))
                n.nodeValue = (n.nodeValue ?? '').replaceAll(first, long)
          })
          for (const b of await reachingPast(page))
            bad.push(`${lang} ${id} ${String(width)} ${String(size)}%: ${b}`)
        }
  expect(bad).toEqual([])
})
