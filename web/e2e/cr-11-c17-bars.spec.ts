// (build cycle 17; DS-200, WCAG 2.4.11) Bugs cr-11-sit9-accessibility-3-1 and -3-2: a bar at the foot of
// the screen never hides the control that has the focus. It is pinned only while the screen is tall
// enough for the page's text size, and the booking page's only with the script. The whole matrix of
// DS-200 was run once by hand (the pull request); these are its corners.
import { expect, test, type Page } from '@playwright/test'
import { baseUrl } from './support/env.js'
import { ENGINES, open, pinned, startAt, walk } from './support/focus-walk.js'

const CASES = [
  // a phone as it comes, a phone with larger text, the same with the largest, a phone on its side
  { size: [360, 640], text: 100, pin: true },
  { size: [390, 844], text: 150, pin: true },
  { size: [360, 640], text: 200, pin: false },
  { size: [568, 320], text: 100, pin: false },
] as const

const PAGES = [
  { path: '/fa/', bar: '.bar' },
  { path: '/en/abroad/', bar: '.bar' },
  { path: '/_gallery/services-saved/', bar: '.svc__save' },
  { path: '/_gallery/booking/', bar: '.sticky-next' },
  { path: '/en/_gallery/booking/', bar: '.sticky-next' },
] as const

/** Chooses the first or the last time shown as a press does, and gives it the focus. */
const choose = async (page: Page, which: 'first' | 'last' = 'first') => {
  const times = page.locator('[data-week]:not([hidden]) .slot input')
  await (which === 'first' ? times.first() : times.last()).evaluate((el) => {
    if (!(el instanceof HTMLInputElement)) throw new Error('not a time')
    el.click()
    el.focus()
  })
}

for (const engine of ENGINES)
  for (const js of [true, false])
    for (const { path, bar } of PAGES)
      test(`DS-200 (${engine}, script ${js ? 'on' : 'off'}): no focused control is hidden on ${path}`, async ({
        playwright,
      }) => {
        test.slow()
        const browser = await playwright[engine].launch()
        const context = await browser.newContext({
          locale: 'fa',
          reducedMotion: 'reduce',
          javaScriptEnabled: js,
          serviceWorkers: 'block',
        })
        const page = await context.newPage()
        const times = bar === '.sticky-next'
        for (const { size, text, pin } of CASES) {
          const what = `${size.join(' x ')}, ${String(text)}%`
          const start = async () => {
            await open(page, `${baseUrl('sample')}${path}`, size, text)
            if (times) await choose(page)
          }
          for (const [from, key] of [
            ['first', 'Tab'],
            ['last', 'Shift+Tab'],
          ] as const) {
            await start()
            await startAt(page, from)
            const seen = await walk(page, key, engine)
            expect.soft(seen.steps, `${what}, ${key}`).toBeGreaterThan(15)
            expect.soft(seen.unseen, what).toEqual([])
          }
          if (times)
            for (const key of ['ArrowDown', 'ArrowUp'] as const) {
              await start()
              await choose(page, key === 'ArrowUp' ? 'last' : 'first')
              const seen = await walk(page, key, engine, 40)
              expect.soft(seen.steps, `${what}, ${key}`).toBeGreaterThan(15)
              // Without the script Playwright's WebKit scrolls for no arrow key, bar or no bar.
              const lost = js || engine === 'chromium' ? /./ : /behind the bar/
              expect
                .soft(
                  seen.unseen.filter((x) => lost.test(x)),
                  what,
                )
                .toEqual([])
            }
          // The bar's own place, with more of its page above and below the screen: at the edge or not.
          await start()
          await page.evaluate(
            ([sel, tall]) => {
              const at = document.querySelector(sel)
              const block = sel === '.bar' ? document.body : at?.parentElement
              if (!block) throw new Error('no bar')
              // The home page's bar waits until the first screen has gone.
              const down = sel === '.bar' ? tall : 40
              scrollTo(0, scrollY + block.getBoundingClientRect().top + down)
            },
            [bar, size[1]] as const,
          )
          await page.waitForTimeout(80)
          const bars = await pinned(page)
          // The chosen-time bar asks for more height with larger text: 896 px at 150% (public.css).
          const should = pin && (!times || (js && text === 100))
          expect.soft(bars.length, `${what}: pinned`).toBe(should ? 1 : 0)
          for (const { share } of bars) expect.soft(share, what).toBeLessThanOrEqual(0.25)
        }
        await browser.close()
      })

test('DS-200: a press on a time does not move the page before the time is chosen', async ({
  page,
}) => {
  await open(page, `${baseUrl('sample')}/en/_gallery/booking/`, [360, 640], 100)
  const last = page.locator('[data-week]:not([hidden]) .slot:has(input)').last()
  await last.scrollIntoViewIfNeeded()
  const box = await last.boundingBox()
  if (!box) throw new Error('no time')
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
  await page.mouse.down()
  await page.waitForTimeout(400)
  expect((await last.boundingBox())?.y).toBeCloseTo(box.y, 0)
  await page.mouse.up()
  await expect(last.locator('input')).toBeChecked()
  // Then it comes clear of the bar that has just risen.
  await expect
    .poll(async () => {
      const [time, bar] = await Promise.all([
        last.boundingBox(),
        page.locator('.sticky-next').boundingBox(),
      ])
      return time && bar ? bar.y - time.y - time.height : -1
    })
    .toBeGreaterThan(5)
})
