// cr-11-T87: the about page in Chromium, four languages: his titles, the measure and the order of
// the account and its photographs by width, text at 200%, the keyboard, and the page's weight
// (BA-156, MK-99, DS-177, DS-178, DS-180, DS-182, DS-184; standards 13h).
import { paths, type Lang } from '@clinic/shared'
import { expect, test, type Page } from '@playwright/test'
import { baseUrl } from './support/env.js'

const LANGS: readonly Lang[] = ['fa', 'en', 'ar', 'tg']

async function open(page: Page, lang: Lang, width: number, height = 800): Promise<void> {
  await page.setViewportSize({ width, height })
  await page.goto(`${baseUrl('sample')}${paths.about(lang)}`)
  await page.evaluate(() => document.fonts.ready)
}
interface Box {
  x: number
  y: number
  width: number
  height: number
  right: number
  bottom: number
}
const boxes = (page: Page, selector: string): Promise<Box[]> =>
  page
    .locator(selector)
    .evaluateAll((els) => els.map((e) => e.getBoundingClientRect().toJSON() as Box))
const box = async (page: Page, selector: string): Promise<Box> => {
  const [first, ...rest] = await boxes(page, selector)
  expect(rest, selector).toHaveLength(0)
  if (first === undefined) throw new Error(`no ${selector}`)
  return first
}
const sideways = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
/** Is the dot between the titles drawn, and where does each title start? */
const titles = (page: Page) =>
  page.evaluate(() => {
    const line = document.querySelector('.phead__titles')?.getBoundingClientRect()
    const dot = document.querySelector('.phead__dot')?.getBoundingClientRect()
    const tops = [...document.querySelectorAll('.phead__titles-in > span')].map(
      (e) => e.getBoundingClientRect().top,
    )
    if (line === undefined || dot === undefined) throw new Error('no titles')
    return {
      dot: dot.left < line.right - 1 && dot.right > line.left + 1,
      oneLine: Math.abs((tops[0] ?? 0) - (tops[1] ?? 0)) < 2,
    }
  })

for (const lang of LANGS) {
  test(`DS-180, DS-178 ${lang}: at 320 and 360 px the name and portrait share a row and each photograph follows its paragraph; each title starts its own line, no dot`, async ({
    page,
  }) => {
    for (const width of [320, 360]) {
      await open(page, lang, width)
      expect(await sideways(page)).toBeLessThanOrEqual(0)
      expect(await titles(page)).toEqual({ dot: false, oneLine: false })
      const h1 = await box(page, 'h1')
      const portrait = await box(page, '.phead__photo')
      expect(portrait.y).toBeLessThan(h1.bottom)
      expect(portrait.bottom).toBeGreaterThan(h1.y)
      const order = [
        '.life__lead',
        '.life__p--a',
        '.life__p--b',
        '.plate--theatre',
        '.life__p--c',
        '.life__p--d',
        '.life__rule',
        '.life__sec',
        '.plate--cliff',
        '.life .social',
        '.visit--wide',
      ]
      let above = 0
      for (const part of order) {
        const b = await box(page, part)
        expect(b.y, `${part} at ${String(width)} px`).toBeGreaterThanOrEqual(above)
        above = b.bottom
      }
    }
  })

  test(`DS-177, DS-180 ${lang}: at 1120 and 1280 px the photographs stand in the end column, the heading beside the cliff, the card across`, async ({
    page,
  }) => {
    for (const width of [1120, 1280]) {
      await open(page, lang, width)
      expect(await sideways(page)).toBeLessThanOrEqual(0)
      const lead = await box(page, '.life__lead')
      const tehran = await box(page, '.life__p--b')
      const theatre = await box(page, '.plate--theatre img')
      const cliff = await box(page, '.plate--cliff img')
      const heading = await box(page, '#h-outside')
      const card = await box(page, '.visit--wide')
      expect(lead.width).toBeLessThanOrEqual(640)
      const apart = (photo: Box, text: Box) =>
        lang === 'fa' || lang === 'ar' ? text.x - photo.right : photo.x - text.right
      expect(apart(theatre, tehran)).toBeGreaterThan(0)
      expect(apart(cliff, heading)).toBeGreaterThan(0)
      expect(Math.abs(theatre.y - tehran.y)).toBeLessThan(12)
      expect(heading.y).toBeGreaterThan(cliff.y)
      expect(heading.bottom).toBeLessThan(cliff.bottom)
      expect(card.y).toBeGreaterThan(cliff.bottom)
      const wrap = await box(page, '.life')
      expect(card.width).toBeGreaterThan(wrap.width - 140)
    }
    // DS-177: the sizes; DS-182: one line with the dot, but two lines without it in Tajik.
    const size = (s: string) =>
      page
        .locator(s)
        .first()
        .evaluate((e) => getComputedStyle(e).fontSize)
    expect(await size('.life__lead')).toBe('21px')
    expect(await size('.life__p')).toBe('18px')
    expect(await size('.life__sec p')).toBe('18px')
    expect(await size('#h-outside')).toBe('24px')
    expect(await size('.life .social')).toBe('14px')
    expect(await titles(page)).toEqual(
      lang === 'tg' ? { dot: false, oneLine: false } : { dot: true, oneLine: true },
    )
  })

  test(`MK-99, DS-182 ${lang}: at 320 px with text at 200% nothing is cut, each title starts its own line and no dot shows`, async ({
    page,
  }) => {
    await open(page, lang, 320)
    await page.evaluate(() => {
      document.documentElement.style.fontSize = '200%'
    })
    await page.waitForTimeout(100)
    expect(await sideways(page)).toBeLessThanOrEqual(0)
    expect(await titles(page)).toEqual({ dot: false, oneLine: false })
    // Every word of the page is on the screen: a long Tajik word may use the page's margin.
    const cut = await page.locator('main :is(h1, h2, p, .btn)').evaluateAll((els) =>
      els.flatMap((e) => {
        const words = document.createTreeWalker(e, NodeFilter.SHOW_TEXT)
        const out: string[] = []
        while (words.nextNode() !== null) {
          const node = words.currentNode
          if (node.parentElement?.closest('.phead__dot') != null) continue
          for (const m of (node.nodeValue ?? '').matchAll(/\S+/g)) {
            const range = document.createRange()
            range.setStart(node, m.index)
            range.setEnd(node, m.index + m[0].length)
            for (const r of range.getClientRects()) if (r.left < 0 || r.right > 320) out.push(m[0])
          }
        }
        return out
      }),
    )
    expect(cut).toEqual([])
  })

  test(`DS-184, BA-154 ${lang}: with the keyboard the first stop after the breadcrumb is Instagram, 44 by 44 px with its name, then the card`, async ({
    page,
  }) => {
    await open(page, lang, 1280)
    await page.locator('.crumbs a').focus()
    await page.keyboard.press('Tab')
    const link = page.locator('.life .social a')
    await expect(link).toBeFocused()
    await expect(link).toHaveAccessibleName(/\S/)
    const at = await box(page, '.life .social a')
    expect(Math.round(at.width)).toBeGreaterThanOrEqual(44)
    expect(Math.round(at.height)).toBeGreaterThanOrEqual(44)
    expect(await link.evaluate((e) => getComputedStyle(e).outlineStyle)).not.toBe('none')
    await page.keyboard.press('Tab')
    await expect(page.locator('.visit--wide .btn').first()).toBeFocused()
  })

  test(`BA-156 ${lang}: three photographs, each once, are fetched on a phone, the two of the account only when scrolled near, and the page weighs 180 kB at most`, async ({
    browser,
  }) => {
    const context = await browser.newContext({
      viewport: { width: 360, height: 640 },
      deviceScaleFactor: 2,
      serviceWorkers: 'block',
    })
    const page = await context.newPage()
    const seen: string[] = []
    let bytes = 0
    page.on('response', (r) => {
      seen.push(new URL(r.url()).pathname)
    })
    page.on('requestfinished', (r) => {
      void r.sizes().then((s) => {
        bytes += s.responseBodySize
      })
    })
    await page.goto(`${baseUrl('sample')}${paths.about(lang)}`, { waitUntil: 'networkidle' })
    // standards 13h counts what a visit loads before scrolling; the photographs below are lazy
    expect(bytes, `${String(bytes)} bytes`).toBeLessThanOrEqual(180_000)
    for (const plate of ['.plate--theatre img', '.plate--cliff img']) {
      const img = page.locator(plate)
      await img.scrollIntoViewIfNeeded()
      await expect
        .poll(() => img.evaluate((i) => (i as HTMLImageElement).naturalWidth))
        .toBeGreaterThan(0)
    }
    for (const name of ['portrait', 'theatre', 'cliff'])
      expect(
        seen.filter((p) => p.startsWith(`/assets/${name}-`)),
        name,
      ).toHaveLength(1)
    expect(seen.filter((p) => /\/assets\/(exam|dushanbe)-/.test(p))).toEqual([])
    await context.close()
  })
}
