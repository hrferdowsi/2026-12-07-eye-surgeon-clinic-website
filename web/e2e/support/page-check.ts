// The page checks of standards section 8, one helper for every page type. It returns the problems
// it found, each prefixed with its check, so a test can assert "none" and the helper's own tests
// can show that each check fails when its fault is seeded.
import AxeBuilder from '@axe-core/playwright'
import type { Browser, BrowserContextOptions, Page } from '@playwright/test'

export const WCAG_TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']
// cr-1: 1399 and 1400 (the old and the designed Persian header row) and 1471 and 1472 (where it starts)
export const SCROLL_WIDTHS = [320, 360, 768, 1024, 1280, 1399, 1400, 1471, 1472, 1920]

export interface CheckOptions {
  /** Called on each new page before it loads (routes, init scripts): used to seed faults. */
  prepare?: (page: Page) => Promise<unknown>
  /** Called once the page has loaded. */
  afterLoad?: (page: Page) => Promise<unknown>
  /** Selectors of parts a state hides by design (the chosen-time bar before a time is chosen,
   *  design F4 and Motion 17); the hidden-text check leaves them out. Each use says why. */
  hiddenByDesign?: string
}

export type Problems = string[]

/** Records console errors, uncaught errors, policy violations and requests to other origins. */
async function open(
  browser: Browser,
  url: string,
  options: BrowserContextOptions,
  check: CheckOptions,
  problems: Problems,
): Promise<Page> {
  const context = await browser.newContext(options)
  const page = await context.newPage()
  const origin = new URL(url).origin
  page.on('console', (msg) => {
    if (msg.type() !== 'error') return
    const text = msg.text()
    problems.push(/Content Security Policy/i.test(text) ? `policy: ${text}` : `console: ${text}`)
  })
  page.on('pageerror', (e) => problems.push(`console: uncaught ${e.message}`))
  page.on('request', (req) => {
    const target = new URL(req.url())
    if (target.protocol === 'data:') return
    if (target.origin !== origin) problems.push(`origin: request to ${target.origin}`)
  })
  if (options.javaScriptEnabled !== false) {
    await page.addInitScript(() => {
      document.addEventListener('securitypolicyviolation', (e) => {
        console.error(`Content Security Policy violation: ${e.violatedDirective}`)
      })
    })
  }
  await check.prepare?.(page)
  await page.goto(url, { waitUntil: 'load' })
  await page.evaluate(() => document.fonts.ready)
  await check.afterLoad?.(page)
  return page
}

/** Waits for every time-based animation; scroll-linked ones are left to the scroll position. */
export async function settle(page: Page): Promise<void> {
  await page.evaluate(() =>
    Promise.all(
      document
        .getAnimations()
        .filter((a) => a.timeline === document.timeline)
        .map((a) => a.finished.catch(() => undefined)),
    ),
  )
}

/** Scrolls to the end in steps. Driven from here, not by page script, so it works with
 *  JavaScript off; the short waits let scroll-linked animations follow. */
export async function scrollToEnd(page: Page): Promise<void> {
  const height = await page.evaluate(() => document.documentElement.scrollHeight)
  const step = await page.evaluate(() => Math.max(200, Math.round(innerHeight / 2)))
  for (let y = 0; y <= height; y += step) {
    await page.evaluate((top) => {
      window.scrollTo({ top, behavior: 'instant' })
    }, y)
    await page.waitForTimeout(16)
  }
  await page.evaluate(() => {
    window.scrollTo({ top: document.documentElement.scrollHeight, behavior: 'instant' })
  })
  await page.waitForTimeout(100)
}

// The call-and-book bar is fixed to the bottom of a narrow screen, so wherever the page happens
// to be scrolled it lies over some link, and axe's target-size rule counts that link as obscured.
// The reader scrolls the link clear (base.css scroll-padding keeps focus clear of the bar,
// WCAG 2.4.11), so target-size is judged a second time with the bar hidden; the bar's own
// targets are judged in the first run.
const BAR = 'nav.bar'

export async function axe(page: Page, label: string, problems: Problems): Promise<void> {
  const result = await new AxeBuilder({ page }).withTags(WCAG_TAGS).analyze()
  const report = (id: string, help: string, targets: string[]) => {
    const where = targets.slice(0, 3).join(', ')
    problems.push(`axe (${label}): ${id}: ${help} at ${where}`)
  }
  // (cr-4-4, DS-35 e) While the menu is open its scrim lies over the whole page and takes every
  // tap, so the page's own links under the panel are not targets until it closes.
  const underScrim = (selector: string) =>
    page.evaluate(
      (sel) =>
        document.querySelector('details.menu[open]') !== null &&
        document.querySelector(sel)?.closest('details.menu') == null,
      selector,
    )
  for (const v of result.violations) {
    if (v.id !== 'target-size') {
      report(
        v.id,
        v.help,
        v.nodes.map((n) => n.target.join(' ')),
      )
      continue
    }
    const inBar: string[] = []
    for (const n of v.nodes) {
      const selector = n.target.join(' ')
      const barred = await page.evaluate(
        ([sel, bar]) => document.querySelector(sel)?.closest(bar) != null,
        [selector, BAR] as const,
      )
      if (barred && !(await underScrim(selector))) inBar.push(selector)
    }
    await page.evaluate((bar) => {
      for (const el of document.querySelectorAll<HTMLElement>(bar)) el.style.visibility = 'hidden'
    }, BAR)
    const again = await new AxeBuilder({ page }).withRules(['target-size']).analyze()
    await page.evaluate((bar) => {
      for (const el of document.querySelectorAll<HTMLElement>(bar)) el.style.visibility = ''
    }, BAR)
    const left = [...inBar]
    for (const w of again.violations)
      for (const n of w.nodes) {
        const selector = n.target.join(' ')
        if (!(await underScrim(selector))) left.push(selector)
      }
    if (left.length > 0) report(v.id, v.help, left)
  }
}

/** Visible parts of elements that reach past the viewport's sides (the body clips them, so
 *  scrollWidth alone cannot see them). Measured twice: as the page loads, and with every
 *  closed `details` opened. What a closed `details` holds is not rendered, and the browser
 *  places it against another box than when it is open (the closed slot is a containing block),
 *  so its place while closed says nothing; its place when open is what a visitor gets. */
async function sideways(page: Page, width: number, problems: Problems): Promise<void> {
  await page.setViewportSize({ width, height: 800 })
  for (const f of await reachingPast(page)) problems.push(`scroll (${String(width)} px): ${f}`)
  const opened = await page.evaluate(() => {
    const closed = [...document.querySelectorAll('details:not([open])')]
    closed.forEach((d, i) => {
      d.setAttribute('open', '')
      d.setAttribute('data-check-opened', String(i))
    })
    return closed.length
  })
  if (opened === 0) return
  for (const f of await reachingPast(page))
    problems.push(`scroll, details open (${String(width)} px): ${f}`)
  await page.evaluate(() => {
    for (const d of document.querySelectorAll('details[data-check-opened]')) {
      d.removeAttribute('open')
      d.removeAttribute('data-check-opened')
    }
  })
}

export function reachingPast(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const vw = document.documentElement.clientWidth
    const out: string[] = []
    if (document.documentElement.scrollWidth > vw + 1)
      out.push(`page is ${String(document.documentElement.scrollWidth)} px wide`)
    const clipsX = (el: Element) => {
      const s = getComputedStyle(el)
      return s.overflowX !== 'visible' && el !== document.body && el !== document.documentElement
    }
    for (const el of document.body.querySelectorAll('*')) {
      if (el.closest('.vh, .skip, [aria-hidden="true"]')) continue
      // Not rendered at all: `display: none`, or inside a closed `details`.
      if (!el.checkVisibility()) continue
      const r = el.getBoundingClientRect()
      if (r.width === 0 || r.height === 0) continue
      let left = r.left
      let right = r.right
      for (let p = el.parentElement; p; p = p.parentElement) {
        if (!clipsX(p)) continue
        const pr = p.getBoundingClientRect()
        left = Math.max(left, pr.left)
        right = Math.min(right, pr.right)
      }
      if (right <= left) continue
      if (right > vw + 1 || left < -1) {
        const cls = el.getAttribute('class')
        const name = `${el.tagName.toLowerCase()}${cls === null ? '' : `.${cls.split(' ').join('.')}`}`
        out.push(`${name} spans ${String(Math.round(left))} to ${String(Math.round(right))}`)
      }
    }
    return out.slice(0, 5)
  })
}

/** R9a: no text with opacity below 1, hidden, or clipped, once motion is over. */
async function hiddenText(
  page: Page,
  label: string,
  problems: Problems,
  skip = '.vh',
): Promise<void> {
  const found = await page.evaluate((skipSelector) => {
    const out: string[] = []
    const clipped = (clip: string) => {
      if (clip === 'none') return false
      const inset = /^inset\(([^)]*)\)/.exec(clip)
      if (inset?.[1] !== undefined) return inset[1].split(/\s+/).some((v) => parseFloat(v) > 0)
      const ellipse = /^(?:ellipse|circle)\(([^)]*?)(?: at |\))/.exec(clip)
      if (ellipse?.[1] !== undefined)
        return ellipse[1].split(/\s+/).some((v) => v.endsWith('%') && parseFloat(v) < 100)
      return true
    }
    for (const el of document.body.querySelectorAll('*')) {
      const hasText = [...el.childNodes].some(
        (n) => n.nodeType === Node.TEXT_NODE && (n.textContent ?? '').trim() !== '',
      )
      if (!hasText || el.closest(`${skipSelector}, script, style`) !== null) continue
      const r = el.getBoundingClientRect()
      // Visually hidden on purpose (the .vh pattern: 1 px box, clipped): read by screen readers.
      if (r.width <= 1 && r.height <= 1 && getComputedStyle(el).clipPath === 'inset(50%)') continue
      if (r.width === 0 && r.height === 0) continue
      let opacity = 1
      let why = ''
      for (let p: Element | null = el; p; p = p.parentElement) {
        const s = getComputedStyle(p)
        opacity *= parseFloat(s.opacity)
        if (clipped(s.clipPath))
          why = `clipped by ${s.clipPath} on ${p.tagName.toLowerCase()}.${p.getAttribute('class') ?? ''}`
      }
      if (getComputedStyle(el).visibility !== 'visible') why = 'visibility hidden'
      if (opacity < 0.999) why = `opacity ${opacity.toFixed(2)}`
      if (why !== '') out.push(`"${el.textContent.trim().slice(0, 30)}": ${why}`)
    }
    return out.slice(0, 5)
  }, skip)
  for (const f of found) problems.push(`hidden-text (${label}): ${f}`)
}

async function imageSizes(page: Page, problems: Problems): Promise<void> {
  const missing = await page.evaluate(() =>
    [...document.images]
      .filter((img) => !img.hasAttribute('width') || !img.hasAttribute('height'))
      .map((img) => img.currentSrc || img.src),
  )
  for (const src of missing) problems.push(`img-size: ${src} has no width or height`)
}

const skipOf = (check: CheckOptions) =>
  check.hiddenByDesign === undefined ? '.vh' : `.vh, ${check.hiddenByDesign}`

/** Every check of standards section 8 on one page. An empty list means the page passes. */
export async function checkPage(
  browser: Browser,
  url: string,
  check: CheckOptions = {},
): Promise<string[]> {
  const problems: Problems = []

  // Motion allowed, JavaScript on: axe at 360 and 1280, sideways scrolling, images.
  const page = await open(browser, url, { viewport: { width: 360, height: 640 } }, check, problems)
  await settle(page)
  await axe(page, '360 px', problems)
  await page.setViewportSize({ width: 1280, height: 800 })
  await settle(page)
  await axe(page, '1280 px', problems)
  for (const width of SCROLL_WIDTHS) await sideways(page, width, problems)
  await imageSizes(page, problems)
  await page.context().close()

  // Reduced motion: axe again; nothing running after load and after the scroll to the end.
  const calm = await open(
    browser,
    url,
    { viewport: { width: 360, height: 640 }, reducedMotion: 'reduce' },
    check,
    problems,
  )
  // (bug cr-4-sit1-functional-1) A scroll-linked animation whose every keyframe steps (the home
  // page's action bar under reduced motion, which appears at once when the hero's buttons have
  // left) changes nothing gradually: it is not motion, so it is not counted.
  const running = () =>
    calm.evaluate(
      () =>
        document.getAnimations().filter((a) => {
          if (a.playState !== 'running') return false
          if (!(a.timeline instanceof ScrollTimeline)) return true
          const frames = a.effect instanceof KeyframeEffect ? a.effect.getKeyframes() : []
          return !frames.every((f) => /^(steps\(|step-)/.test(f.easing ?? ''))
        }).length,
    )
  if ((await running()) > 0) problems.push('animation: running after load with reduced motion')
  await axe(calm, 'reduced motion', problems)
  await scrollToEnd(calm)
  if ((await running()) > 0) problems.push('animation: running after scrolling with reduced motion')
  await hiddenText(calm, 'reduced motion', problems, skipOf(check))
  await calm.context().close()

  // JavaScript off: once time-based motion is over and the page is scrolled to its end.
  const still = await open(
    browser,
    url,
    { viewport: { width: 360, height: 640 }, javaScriptEnabled: false },
    check,
    problems,
  )
  await settle(still)
  await scrollToEnd(still)
  await settle(still)
  await hiddenText(still, 'no script', problems, skipOf(check))
  await still.context().close()

  return problems
}
