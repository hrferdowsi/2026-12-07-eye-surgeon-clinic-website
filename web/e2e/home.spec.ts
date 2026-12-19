// W3: the home page in both languages, with the sample and the filled configuration (M7).
import { expect, test, type Page } from '@playwright/test'
import { testConfig } from '@clinic/shared/fixtures'
import { formatPhone } from '../dist/format.js'
import { baseUrl, type Variant } from './support/env.js'
import { checkPage, scrollToEnd, settle } from './support/page-check.js'

const LANGS = [
  { lang: 'fa', path: '/', book: 'گرفتن نوبت' },
  { lang: 'en', path: '/en/', book: 'Book a visit' },
] as const
const VARIANTS: readonly Variant[] = ['sample', 'filled']

const number = (lang: 'fa' | 'en') => formatPhone(testConfig('sample').office.phone, lang)

/** Sums layout-shift entries into window.__cls from the first paint on. */
async function observeShift(page: Page): Promise<void> {
  await page.addInitScript(() => {
    Reflect.set(window, '__cls', 0)
    new PerformanceObserver((list) => {
      for (const e of list.getEntries()) {
        const value: unknown = Reflect.get(e, 'value')
        if (typeof value === 'number' && Reflect.get(e, 'hadRecentInput') !== true)
          Reflect.set(window, '__cls', Number(Reflect.get(window, '__cls')) + value)
      }
    }).observe({ type: 'layout-shift', buffered: true })
  })
}

async function load(page: Page, url: string): Promise<void> {
  await page.goto(url)
  await page.evaluate(() => document.fonts.ready)
  await settle(page)
}

/** Fully inside the viewport and painted. */
async function inView(page: Page, selector: string): Promise<boolean> {
  return page.evaluate((sel) => {
    const el = document.querySelector(sel)
    if (el === null) return false
    const r = el.getBoundingClientRect()
    return (
      r.width > 0 &&
      r.height > 0 &&
      r.top >= 0 &&
      r.bottom <= innerHeight &&
      r.left >= 0 &&
      r.right <= innerWidth
    )
  }, selector)
}

for (const variant of VARIANTS) {
  for (const { lang, path, book } of LANGS) {
    const url = () => `${baseUrl(variant)}${path}`

    // cr-1 (Decisions cr-1 1): under 60rem the buttons come before the office lines, which are
    // what may give way below the first screen.
    test(`M1, R4: the first screen at 360 by 640 holds name, role, areas, fellowship, book and call (${lang}, ${variant})`, async ({
      page,
    }) => {
      await page.setViewportSize({ width: 360, height: 640 })
      await load(page, url())
      const fellow = testConfig(variant).doctor.fellowship_line === null ? [] : ['.hero__fellow']
      for (const sel of [
        '.hero__name',
        '.hero__role',
        '.hero__areas',
        ...fellow,
        '.hero__actions a[href$="/booking/"]',
        '.hero__actions a[href^="tel:"]',
      ])
        expect(await inView(page, sel), sel).toBe(true)
      const order = await page.evaluate(() => {
        const top = (s: string) => document.querySelector(s)?.getBoundingClientRect().top ?? 0
        return top('.hero__actions') < top('.hero__office')
      })
      expect(order, 'buttons drawn before the office lines').toBe(true)
      await expect(page.locator('.hero__actions a[href^="tel:"] bdi')).toHaveText(number(lang))
      await expect(page.locator('.hero__actions a[href$="/booking/"]')).toHaveText(book)
    })

    for (const [width, height] of [
      [768, 1024],
      [1024, 768],
      [1280, 800],
    ] as const) {
      test(`R4: at ${String(width)} px the first viewport holds a book control and the number as digits (${lang}, ${variant})`, async ({
        page,
      }) => {
        await page.setViewportSize({ width, height })
        await load(page, url())
        const book = await page.evaluate(() =>
          [...document.querySelectorAll('a[href$="/booking/"]')].some((a) => {
            const r = a.getBoundingClientRect()
            return r.width > 0 && r.top >= 0 && r.bottom <= innerHeight
          }),
        )
        expect(book).toBe(true)
        const digits = await page.evaluate(
          (n) =>
            [...document.querySelectorAll('a[href^="tel:"] bdi')].some((b) => {
              const r = b.getBoundingClientRect()
              return b.textContent === n && r.width > 0 && r.top >= 0 && r.bottom <= innerHeight
            }),
          number(lang),
        )
        expect(digits).toBe(true)
      })
    }

    test(`criterion 9: the page checks pass on the home page (${lang}, ${variant})`, async ({
      browser,
    }) => {
      expect(await checkPage(browser, url())).toEqual([])
    })

    test(`R9a: at the end of the page no scroll-linked animation is short of its end (${lang}, ${variant})`, async ({
      page,
    }) => {
      for (const width of [360, 1280, 1920]) {
        await page.setViewportSize({ width, height: width === 360 ? 640 : 900 })
        await load(page, url())
        await scrollToEnd(page)
        const short = await page.evaluate(() =>
          document
            .getAnimations()
            .filter((a) => a.timeline !== document.timeline)
            .map((a) => ({
              name: a instanceof CSSAnimation ? a.animationName : 'other',
              target:
                a.effect instanceof KeyframeEffect && a.effect.target !== null
                  ? (a.effect.target.getAttribute('class') ?? a.effect.target.tagName)
                  : '',
              progress: a.effect?.getComputedTiming().progress ?? null,
            }))
            .filter((a) => a.progress !== null && a.progress < 0.999),
        )
        expect(short, `${String(width)} px`).toEqual([])
      }
    })
  }
}

test('R7, M5: with the filled configuration the licence box is first on the sheet, outside the first screen', async ({
  page,
}) => {
  for (const { path } of LANGS) {
    for (const [width, height] of [
      [360, 640],
      [1280, 800],
    ] as const) {
      await page.setViewportSize({ width, height })
      await load(page, `${baseUrl('filled')}${path}`)
      const box = page.locator('.sheet > .licence-slot')
      await expect(box).toHaveCount(1)
      expect(await page.locator('.sheet > :first-child').getAttribute('class')).toContain(
        'licence-slot',
      )
      const top = await box.evaluate((el) => el.getBoundingClientRect().top)
      expect(top).toBeGreaterThanOrEqual(height)
      await expect(box.locator('img')).toHaveCount(2)
    }
  }
})

test('M5: with the sample configuration nothing unset is rendered, and what is set appears', async ({
  page,
}) => {
  for (const { path } of LANGS) {
    await load(page, `${baseUrl('sample')}${path}`)
    await expect(page.locator('.licence-slot')).toHaveCount(0)
    // cr-1-3: the fellowship line is set in the sample now; it shows exactly when configured
    for (const variant of VARIANTS) {
      await load(page, `${baseUrl(variant)}${path}`)
      await expect(page.locator('.hero__fellow')).toHaveCount(
        testConfig(variant).doctor.fellowship_line === null ? 0 : 1,
      )
    }
  }
})

test('Motion "once per visit": with the seen key set the entrance does not run', async ({
  page,
}) => {
  const entrance = () =>
    page.evaluate(
      () =>
        document
          .getAnimations()
          .filter((a) => a.timeline === document.timeline && a.playState === 'running')
          .filter(
            (a) =>
              a instanceof CSSAnimation &&
              ['lid', 'settle', 'rise-clip', 'rise', 'fade'].includes(a.animationName),
          ).length,
    )
  await page.goto(`${baseUrl('sample')}/`)
  expect(await entrance()).toBeGreaterThan(0)
  await page.reload()
  expect(await page.evaluate(() => document.documentElement.classList.contains('seen'))).toBe(true)
  expect(await entrance()).toBe(0)
})

for (const [width, scale] of [
  [360, 2],
  [360, 3],
  [1280, 1],
] as const) {
  test(`architecture section 8, no-double-fetch: one portrait file and one font file at ${String(width)} px, ${String(scale)}x`, async ({
    browser,
  }) => {
    for (const { path } of LANGS) {
      const context = await browser.newContext({
        viewport: { width, height: width === 360 ? 640 : 800 },
        deviceScaleFactor: scale,
      })
      const page = await context.newPage()
      const requests: { url: string; bytes: Promise<number> }[] = []
      page.on('requestfinished', (req) => {
        requests.push({
          url: req.url(),
          bytes: req.sizes().then((s) => s.responseBodySize + s.responseHeadersSize),
        })
      })
      await page.goto(`${baseUrl('sample')}${path}`, { waitUntil: 'networkidle' })
      const urls = requests.map((r) => r.url)
      expect(
        urls.filter((u) => u.includes('/assets/portrait-')),
        path,
      ).toHaveLength(1)
      expect(
        urls.filter((u) => u.endsWith('.woff2')),
        path,
      ).toHaveLength(1)
      const total = (await Promise.all(requests.map((r) => r.bytes))).reduce((a, b) => a + b, 0)
      expect(total, `${path} transfer`).toBeLessThan(200_000)
      await context.close()
    }
  })
}

// D33 (cr-6-T4, bug cr-5-sit1-performance-1): on a 360 px phone at 3x, with the Dushanbe photograph
// consented (the sample configuration), the Tajik home takes the 480 px Dushanbe file, not 800, and
// stays within its 215 kB budget at rest (standards section 10), counted as the test above counts.
// The photo's drawn box is the one a 1x phone draws; /tg/abroad/ makes the same file choice.
test('D33, standards section 10: the Tajik home at 360 by 740, 3x, takes dushanbe-480 and stays within 215 000 bytes; same drawn box as 1x; /tg/abroad/ chooses the same', async ({
  browser,
}) => {
  const viewport = { width: 360, height: 740 }
  const drawn = (page: Page) =>
    page.locator('.dush__photo img').evaluate((img) => {
      const r = img.getBoundingClientRect()
      return { width: r.width, height: r.height }
    })
  const context = await browser.newContext({ viewport, deviceScaleFactor: 3, isMobile: true })
  const page = await context.newPage()
  const requests: { url: string; bytes: Promise<number> }[] = []
  page.on('requestfinished', (req) => {
    requests.push({
      url: req.url(),
      bytes: req.sizes().then((s) => s.responseBodySize + s.responseHeadersSize),
    })
  })
  await page.goto(`${baseUrl('sample')}/tg/`, { waitUntil: 'networkidle' })
  const urls = requests.map((r) => r.url)
  expect(urls.filter((u) => u.includes('/assets/dushanbe-480.'))).toHaveLength(1)
  expect(urls.filter((u) => u.includes('/assets/dushanbe-800.'))).toHaveLength(0)
  const total = (await Promise.all(requests.map((r) => r.bytes))).reduce((a, b) => a + b, 0)
  expect(total, '/tg/ transfer at rest').toBeLessThanOrEqual(215_000)
  const at3x = await drawn(page)
  await page.goto(`${baseUrl('sample')}/tg/abroad/`)
  const img = page.locator('.dush__photo img')
  await img.scrollIntoViewIfNeeded()
  await expect
    .poll(() => img.evaluate((i: HTMLImageElement) => i.complete && i.currentSrc))
    .toContain('/assets/dushanbe-480.')
  await context.close()

  const one = await browser.newContext({ viewport, deviceScaleFactor: 1, isMobile: true })
  const flat = await one.newPage()
  await flat.goto(`${baseUrl('sample')}/tg/`)
  expect(await drawn(flat)).toEqual(at3x)
  expect(at3x.width).toBeGreaterThan(0)
  await one.close()
})

test('criterion 3: on Slow 3G the name, role and call control are visible within 5 s', async ({
  browser,
}) => {
  for (const { path } of LANGS) {
    const context = await browser.newContext({ viewport: { width: 360, height: 640 } })
    const page = await context.newPage()
    const cdp = await context.newCDPSession(page)
    await cdp.send('Network.enable')
    await cdp.send('Network.emulateNetworkConditions', {
      offline: false,
      latency: 2000,
      downloadThroughput: 50_000,
      uploadThroughput: 50_000,
    })
    const start = Date.now()
    await page.goto(`${baseUrl('sample')}${path}`, { waitUntil: 'commit' })
    await page.waitForFunction(
      () =>
        ['.hero__name', '.hero__role', '.hero__actions a[href^="tel:"]'].every((sel) => {
          const el = document.querySelector(sel)
          if (el === null) return false
          const r = el.getBoundingClientRect()
          const settled = el.getAnimations().every((a) => a.playState !== 'running')
          return (
            r.width > 0 && r.top < innerHeight && settled && getComputedStyle(el).opacity === '1'
          )
        }),
      undefined,
      { timeout: 5_000, polling: 50 },
    )
    expect(Date.now() - start, path).toBeLessThan(5_000)
    await context.close()
  }
})

test('architecture section 0, font-delay: with the font 2 s late, layout shift stays at 0.1 or less', async ({
  browser,
}) => {
  for (const { path } of LANGS) {
    for (const [width, height] of [
      [360, 640],
      [1280, 800],
    ] as const) {
      const context = await browser.newContext({ viewport: { width, height } })
      const page = await context.newPage()
      await observeShift(page)
      await page.route('**/*.woff2', async (route) => {
        await new Promise((r) => setTimeout(r, 2_000))
        await route.continue()
      })
      await page.goto(`${baseUrl('sample')}${path}`)
      await page.evaluate(() => document.fonts.ready)
      await page.waitForTimeout(500)
      const cls = await page.evaluate(() => Number(Reflect.get(window, '__cls')))
      expect(cls, `${path} at ${String(width)} px`).toBeLessThanOrEqual(0.1)
      await context.close()
    }
  }
})

test('architecture section 0, font-delay companion: the shift measure sees a provoked shift', async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 640 })
  await observeShift(page)
  await page.goto(`${baseUrl('sample')}/`)
  await page.evaluate(() => document.fonts.ready)
  // A shift is counted against the frame before it: let the page be drawn before moving it.
  await page.evaluate(
    () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))),
  )
  await page.evaluate(() => {
    const block = document.createElement('p')
    block.textContent = 'shift'
    block.style.height = '400px'
    document.querySelector('main')?.prepend(block)
  })
  await page.waitForTimeout(500)
  expect(await page.evaluate(() => Number(Reflect.get(window, '__cls')))).toBeGreaterThan(0.1)
})

for (const { lang, path, book } of LANGS) {
  test(`design "Keyboard order" and "Focus": skip link, header, then the hero's book and call, each with a 3 px ring (${lang}, 360 px)`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 360, height: 640 })
    await load(page, `${baseUrl('sample')}${path}`)
    const stops: string[] = []
    for (let i = 0; i < 9; i++) {
      await page.keyboard.press('Tab')
      stops.push(
        await page.evaluate(() => {
          const el = document.activeElement
          if (el === null) return ''
          const outline = getComputedStyle(el).outlineWidth
          const where = el.closest('header, nav.bar, main')?.className ?? ''
          return `${where.split(' ')[0] ?? ''}|${el.textContent.trim().slice(0, 14)}|${outline}`
        }),
      )
    }
    // On the home page the action bar waits below the screen, hidden, until the hero's own call
    // and book have scrolled away (Motion 7), so the keyboard reaches the hero's pair instead.
    // (cr-4, DS-32) The header's stops are the four language names, then the menu button.
    const call = lang === 'fa' ? 'تماس با مطب' : 'Call the office'
    expect(stops.map((s) => s.split('|')[0])).toEqual([
      '',
      'top',
      'top',
      'top',
      'top',
      'top',
      '',
      '',
      '',
    ])
    expect(stops[0]).toContain(lang === 'fa' ? 'رفتن به متن' : 'Skip to the')
    const names: Record<string, string> = {
      fa: 'فارسی',
      en: 'English',
      ar: 'العربية',
      tg: 'Тоҷикӣ',
    }
    expect(stops.slice(1, 5).map((s) => s.split('|')[1])).toEqual(
      ['fa', 'en', 'ar', 'tg'].map((l) => names[l]),
    )
    expect(stops[6]).toContain(book)
    expect(stops[7]).toContain(call.slice(0, 10))
    for (const s of stops) expect(s.endsWith('|3px'), s).toBe(true)
  })
}
