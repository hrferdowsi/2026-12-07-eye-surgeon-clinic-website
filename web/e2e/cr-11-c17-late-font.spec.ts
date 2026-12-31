// (cr-11-T178, DS-203; bugs cr-11-sit10-performance-1, cr-11-sit5-mobile-2, cr-11-c16-tech-lead-1)
// The web font comes 600 ms late: nothing on the page may move for it (limit 0.1), and the page in
// the fallback face does not scroll sideways. Each page is read with its own fallback faces and with
// faces a quarter wider, as a phone without a matched face draws them.
import { expect, test, type Browser, type Page } from '@playwright/test'
import { baseUrl } from './support/env.js'

const PAGES = [
  '/en/articles/child-squint-surgery-timing/',
  '/articles/adult-squint-surgery/',
  '/articles/child-squint-surgery-timing/',
  '/articles/office-visit/',
  '/strabismus/children/',
  '/en/abroad/',
  '/_gallery/portal-staff-day/',
  '/en/_gallery/portal-staff-day/',
  '/_gallery/portal-doctor-day/',
]

const wider = (html: string) =>
  html.replace(
    /size-adjust:([\d.]+)%/g,
    (_, n: string) => `size-adjust:${String(Number(n) * 1.25)}%`,
  )

/** A page whose HTML is changed by `change`, and whose fonts come late or not at all. */
async function openWith(
  browser: Browser,
  change: (html: string) => string,
  font: 'late' | 'never',
): Promise<Page> {
  // The page's own policy knows its style sheet by its hash.
  const page = await browser.newPage({ bypassCSP: true, reducedMotion: 'reduce' })
  await page.route(/\.woff2(\?|$)/, async (route) => {
    if (font === 'never') return route.abort()
    await new Promise((done) => setTimeout(done, 600))
    return route.continue()
  })
  await page.route(/\/$/, async (route) => {
    const answer = await route.fetch()
    await route.fulfill({ response: answer, body: change(await answer.text()) })
  })
  await page.addInitScript(() => {
    Reflect.set(window, 'moved', 0)
    new PerformanceObserver((list) => {
      for (const e of list.getEntries())
        Reflect.set(
          window,
          'moved',
          Number(Reflect.get(window, 'moved')) + Number(Reflect.get(e, 'value')),
        )
    }).observe({ type: 'layout-shift', buffered: true })
  })
  return page
}

/** The highest layout shift of the pages at 360 and 412 px, by page. */
async function shifts(browser: Browser, change: (html: string) => string) {
  const page = await openWith(browser, change, 'late')
  const found: { at: string; shift: number }[] = []
  for (const width of [360, 412])
    for (const path of PAGES) {
      await page.setViewportSize({ width, height: 823 })
      const late = page.waitForResponse(/\.woff2(\?|$)/)
      await page.goto(baseUrl('sample') + path)
      await late
      await page.evaluate(() => document.fonts.ready)
      await page.waitForTimeout(200)
      const shift = await page.evaluate(() => Number(Reflect.get(window, 'moved')))
      found.push({ at: `${path} ${String(width)}`, shift })
    }
  await page.close()
  return found
}

for (const [name, change] of [
  ['its own fallback faces', (html: string) => html],
  ['wider ones', wider],
] as const)
  test(`cr-11-T178: a late font moves nothing (${name})`, async ({ browser }) => {
    test.slow()
    const found = await shifts(browser, change)
    expect(found).toHaveLength(PAGES.length * 2)
    expect(found.filter((f) => f.shift > 0.1)).toEqual([])
  })

test('cr-11-T178: the measure sees the movement when the fonts swap', async ({ browser }) => {
  test.slow()
  const found = await shifts(browser, (html) =>
    wider(html).replaceAll('font-display:optional', 'font-display:swap'),
  )
  expect(Math.max(...found.map((f) => f.shift))).toBeGreaterThan(0.1)
})

test('DS-203: in the fallback face no page scrolls sideways at 320 and 360 px', async ({
  browser,
}) => {
  test.slow()
  const page = await openWith(browser, (html) => html, 'never')
  /** Edges against the window: `body` clips, so its scroll width alone says nothing. */
  const outside = () =>
    page.evaluate(() => {
      const width = document.documentElement.clientWidth
      const inBox = (e: Element): boolean => {
        for (let a = e.parentElement; a !== null && a !== document.body; a = a.parentElement)
          if (getComputedStyle(a).overflowX !== 'visible') return true
        return false
      }
      return [...document.querySelectorAll('header *, main *, footer *')]
        .filter((e) => {
          const r = e.getBoundingClientRect()
          return r.width > 1 && r.height > 1 && (r.right > width + 1 || r.left < -1) && !inBox(e)
        })
        .map((e) => `${e.tagName}.${e.getAttribute('class') ?? ''}`)
    })
  for (const width of [320, 360]) {
    await page.setViewportSize({ width, height: 640 })
    for (const path of PAGES) {
      await page.goto(baseUrl('sample') + path)
      expect(await outside(), `${path} ${String(width)}`).toEqual([])
    }
  }
  // The check can fail.
  await page.evaluate(() => {
    const wide = document.createElement('p')
    wide.style.width = '500px'
    wide.textContent = 'wide'
    document.querySelector('main')?.append(wide)
  })
  expect(await outside()).toEqual(['P.'])
  await page.close()
})
