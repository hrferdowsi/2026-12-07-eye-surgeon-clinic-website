// (cr-4-6, cr-4-T5) DS-38: the office hours stay visible while the home page scrolls. The hero's
// text sank with the photograph (Motion 6) and, under 60rem, its last line, the hours, went under
// the cream sheet after about 130 px of scrolling. Now only the photograph sinks. In four
// languages, at 592 by 470, 360 by 640 and 768 by 1024 px, from the top until the sheet's top edge
// reaches the header's height, in 20 px steps: the point at the centre of the hours line is the
// line itself or a child of it, and the sheet's top edge stays below the line, with motion
// allowed and with reduced motion.
import { paths } from '@clinic/shared'
import { expect, test } from '@playwright/test'
import { baseUrl } from './support/env.js'
import { settle } from './support/page-check.js'

const SIZES = [
  { width: 592, height: 470 },
  { width: 360, height: 640 },
  { width: 768, height: 1024 },
] as const
const STEP = 20

interface At {
  y: number
  sheetTop: number
  headerHeight: number
  /** The centre of the hours line is inside the screen. */
  onScreen: boolean
  /** What lies at that centre, when it is not the line. */
  covered: string | null
}

for (const lang of ['fa', 'en', 'ar', 'tg'] as const)
  for (const motion of ['no-preference', 'reduce'] as const)
    test(`DS-38 ${lang}, ${motion === 'reduce' ? 'reduced motion' : 'motion allowed'}: the sheet never covers the hours line while the home page scrolls`, async ({
      browser,
    }) => {
      const context = await browser.newContext({ reducedMotion: motion })
      const page = await context.newPage()
      try {
        for (const size of SIZES) {
          await page.setViewportSize(size)
          await page.goto(`${baseUrl('sample')}${paths.home(lang)}`)
          await page.evaluate(() => document.fonts.ready)
          await settle(page)
          const checked: number[] = []
          for (let y = 0; y < 5000; y += STEP) {
            const at: At = await page.evaluate(async (top) => {
              window.scrollTo({ top, behavior: 'instant' })
              // Two frames, so scroll-linked animations follow the new position.
              await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))
              const line = document.querySelector('.hero__office li:last-child')
              const sheet = document.querySelector('.sheet')
              const header = document.querySelector('header.top')
              if (line === null || sheet === null || header === null) throw new Error('no hero')
              // The phone's action bar (under 48rem) lies over the bottom of every screen by
              // design; DS-38 is about the sheet, so the bar is left out of the hit test.
              const bar = document.querySelector<HTMLElement>('nav.bar')
              if (bar !== null) bar.style.pointerEvents = 'none'
              const r = line.getBoundingClientRect()
              const s = sheet.getBoundingClientRect()
              const x = r.left + r.width / 2
              const cy = r.top + r.height / 2
              const onScreen = cy >= 0 && cy < innerHeight
              const hit = onScreen ? document.elementFromPoint(x, cy) : null
              let covered: string | null = null
              if (s.top < r.bottom)
                covered = `the sheet's top ${String(s.top)} above the line's bottom ${String(r.bottom)}`
              else if (onScreen && (hit === null || !line.contains(hit)))
                covered = hit?.className.toString() ?? 'nothing'
              return {
                y: scrollY,
                sheetTop: s.top,
                headerHeight: header.getBoundingClientRect().height,
                onScreen,
                covered,
              }
            }, y)
            const where = `${String(size.width)} by ${String(size.height)} at ${String(at.y)} px of scroll`
            if (at.onScreen) checked.push(at.y)
            expect(at.covered, where).toBeNull()
            if (at.sheetTop <= at.headerHeight) break
          }
          // The line's centre was on screen at several of the positions looked at.
          expect(checked.length, `${String(size.width)} px`).toBeGreaterThan(3)
        }
      } finally {
        await context.close()
      }
    })

test('DS-38, Motion 6: the photograph still sinks and dims as the page scrolls; the text does not move against the page', async ({
  browser,
}) => {
  const context = await browser.newContext({ reducedMotion: 'no-preference' })
  const page = await context.newPage()
  try {
    await page.setViewportSize({ width: 360, height: 640 })
    await page.goto(`${baseUrl('sample')}/fa/`)
    await settle(page)
    const at = (top: number) =>
      page.evaluate(async (t) => {
        window.scrollTo({ top: t, behavior: 'instant' })
        await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))
        const photo = document.querySelector('.hero__photo')
        const body = document.querySelector('.hero__body')
        if (photo === null || body === null) throw new Error('no hero')
        return {
          photo: getComputedStyle(photo).transform,
          opacity: Number(getComputedStyle(photo).opacity),
          body: getComputedStyle(body).transform,
          bodyTop: body.getBoundingClientRect().top + scrollY,
        }
      }, top)
    const top = await at(0)
    const down = await at(200)
    expect(down.photo).not.toBe(top.photo)
    expect(down.opacity).toBeLessThan(top.opacity)
    expect(down.body).toBe('none')
    expect(down.bodyTop).toBeCloseTo(top.bodyTop, 0)
  } finally {
    await context.close()
  }
})
