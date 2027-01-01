// (DS-200) Walks a page with the keyboard and says which focused controls cannot be seen at all: behind
// a bar that stays at the edge of the screen, or outside the window.
import { existsSync } from 'node:fs'
import { webkit, type Page } from '@playwright/test'

/** Safari's engine runs where it is installed; the pipeline has Chromium only. */
export const ENGINES = existsSync(webkit.executablePath())
  ? (['chromium', 'webkit'] as const)
  : (['chromium'] as const)
export type Engine = (typeof ENGINES)[number]

export const BARS = '.bar, .sticky-next, .svc__save'

/** The root's font size stands for the reader's own text size. */
export async function open(
  page: Page,
  url: string,
  [width, height]: readonly [number, number],
  text: number,
): Promise<void> {
  await page.setViewportSize({ width, height })
  await page.goto(url)
  await page.evaluate((x) => {
    document.documentElement.style.fontSize = `${String(x)}%`
  }, text)
  await page.evaluate(() => document.fonts.ready)
}

/** Waits until nothing on the page moves: two looks 40 ms apart that say the same. */
async function still(page: Page): Promise<void> {
  let last = ''
  for (let i = 0; i < 40; i++) {
    const now = await page.evaluate(
      (bars) =>
        [
          scrollY,
          ...[document.activeElement, ...document.querySelectorAll(bars)].map(
            (el) => el?.getBoundingClientRect().top,
          ),
        ].join(),
      BARS,
    )
    if (now === last) return
    last = now
    await page.waitForTimeout(40)
  }
}

/** The focused control: its name, whether it was met before, whether any of it can be seen, and whether a
 *  bar lies over it. */
const look = (page: Page) =>
  page.evaluate((bars) => {
    const el = document.activeElement
    if (!(el instanceof HTMLElement) || el === document.body) return null
    const met = el.dataset.met !== undefined
    el.dataset.met = ''
    const name = (el.getAttribute('aria-label') ?? el.textContent).trim() || el.outerHTML
    if (el.closest(bars)) return { met, name, seen: true, bar: false }
    let seen = false
    let bar = false
    for (const box of el.getClientRects())
      for (let x = box.left + 2; x < box.right - 1; x += 8)
        for (let y = box.top + 2; y < box.bottom - 1; y += 3) {
          const top = document.elementFromPoint(x, y)
          if (top && (el.contains(top) || top.contains(el) || top.closest('label')?.contains(el)))
            seen = true
          if (top?.closest(bars)) bar = true
        }
    return { met, name: name.replace(/\s+/g, ' ').slice(0, 60), seen, bar }
  }, BARS)

/** Presses `key` until the page is left or a control comes round again; gives back what was not seen. */
export async function walk(
  page: Page,
  key: 'Tab' | 'Shift+Tab' | 'ArrowDown' | 'ArrowUp',
  engine: Engine,
  most = 200,
): Promise<{ steps: number; unseen: string[] }> {
  // Playwright's WebKit reaches links as Safari does by default, with the Option key.
  const press = engine === 'webkit' ? key.replace('Tab', 'Alt+Tab') : key
  await page.evaluate(() => {
    for (const el of document.querySelectorAll<HTMLElement>('[data-met]')) delete el.dataset.met
  })
  const unseen: string[] = []
  let steps = 0
  for (; steps < most; steps++) {
    await page.keyboard.press(press)
    await still(page)
    const at = await look(page)
    if (!at || at.met) break
    if (!at.seen) unseen.push(`${key}: ${at.name}, ${at.bar ? 'behind the bar' : 'off the screen'}`)
  }
  return { steps, unseen }
}

/** Puts the start of the walk before the first control of the page, or after the last. */
export const startAt = (page: Page, end: 'first' | 'last') =>
  page.evaluate((where) => {
    const mark = document.createElement('span')
    mark.tabIndex = -1
    if (where === 'first') document.body.prepend(mark)
    else document.body.append(mark)
    scrollTo(0, where === 'first' ? 0 : document.documentElement.scrollHeight)
    mark.focus({ preventScroll: true })
  }, end)

/** Which bars stand at the bottom edge while the page has more under them, and how tall they are. */
export const pinned = (page: Page) =>
  page.evaluate(
    (bars) =>
      [...document.querySelectorAll(bars)]
        .filter((el) => el.checkVisibility({ visibilityProperty: true }))
        .map((el) => el.getBoundingClientRect())
        .filter((box) => box.top < innerHeight && box.bottom <= innerHeight + 1)
        .map((box) => ({ height: box.height, share: box.height / innerHeight })),
    BARS,
  )
