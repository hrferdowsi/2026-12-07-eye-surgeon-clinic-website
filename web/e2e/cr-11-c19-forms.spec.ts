// (build cycle 19) What a person sees after a press: the public form's messages on the screen (bugs
// cr-11-sit11-accessibility-2-1, -2-2; R25 b, BA-168), the day list after the cancel page (bug
// cr-11-sit5-accessibility-1); and whole words in the chosen-time bar, in the headings beside a drawing
// and in the record's row of tabs (DS-204, DS-205; bugs cr-11-sit11-mobile-2-3, -2-1, -1). In both
// engines where they are installed: most of these were WebKit's alone.
import { existsSync } from 'node:fs'
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import { expect, test, webkit, type Locator, type Page } from '@playwright/test'
import { BODIES, testConfig } from '@clinic/shared/fixtures'
import { galleryStates, PERSON } from '../dist/fixtures/states.js'
import { createRenderer } from '../dist/renderer.js'
import { baseUrl, outDir } from './support/env.js'
import * as fill from './support/fill.js'
import { gotoInWebFont } from './support/web-font.js'

const ENGINES = existsSync(webkit.executablePath())
  ? (['chromium', 'webkit'] as const)
  : (['chromium'] as const)
const LANGS = ['fa', 'en', 'ar', 'tg'] as const
type L = (typeof LANGS)[number]
const under = (lang: L, path: string, site = baseUrl('sample')) =>
  `${site}${lang === 'fa' ? '' : `/${lang}`}${path}`
const gallery = (lang: L, id: string, site?: string) => under(lang, `/_gallery/${id}/`, site)

/** The answer to a booking sent after the day's ceiling (429), by the site's own renderer. */
function paused(lang: L): string {
  const r = createRenderer(outDir('sample'))
  const state = galleryStates(testConfig('sample')).find((s) => s.id === 'paused')
  if (state === undefined) throw new Error('paused')
  return state.render(
    {
      ...r,
      booking: (vm, l) => r.booking({ ...vm, booking: { ...vm.booking, problem: 'paused' } }, l),
    },
    lang,
  )
}

/** The words of an element that stand on more than one line. */
const broken = (at: Locator) =>
  at.evaluate((el) => {
    const out: string[] = []
    const texts = document.createTreeWalker(el, NodeFilter.SHOW_TEXT)
    while (texts.nextNode()) {
      const text = texts.currentNode
      for (const m of (text.textContent ?? '').matchAll(/[\p{L}\p{M}]{2,}/gu)) {
        const word = document.createRange()
        word.setStart(text, m.index)
        word.setEnd(text, m.index + m[0].length)
        const tops = [...word.getClientRects()].filter((r) => r.width > 1).map((r) => r.top)
        if (tops.length > 1 && Math.max(...tops) - Math.min(...tops) > 8) out.push(m[0])
      }
    }
    return out
  })

/** The reader's text size, there before the page's own scripts run. */
const textSize = (page: Page, percent: number) =>
  page.addInitScript((x) => {
    document.addEventListener('readystatechange', () => {
      document.documentElement.style.fontSize = `${String(x)}%`
    })
  }, percent)

/** The staff's server for one question: its page, and a day list whose first GET takes the notice. */
async function office(lang: 'fa' | 'en', question: string, answers: boolean) {
  const gets: string[] = []
  let posts = 0
  let notice = false
  const answer = async (req: IncomingMessage, res: ServerResponse) => {
    const url = req.url ?? '/'
    if (req.method === 'POST') {
      posts += 1
      if (!answers) return
      notice = true
      res.writeHead(303, { location: '/after/' }).end()
      return
    }
    let from = url
    if (url === '/question/') from = gallery(lang, question, '')
    if (url === '/after/') {
      gets.push(req.headers['sec-fetch-dest']?.toString() ?? '')
      from = gallery(lang, notice ? 'portal-staff-visits-cancelled' : 'portal-staff-visits', '')
      notice = false
    }
    const real = await fetch(`${baseUrl('sample')}${from}`)
    res.writeHead(real.status, {
      'content-type': real.headers.get('content-type') ?? '',
      'cache-control': 'no-store',
    })
    res.end(Buffer.from(await real.arrayBuffer()))
  }
  const server = createServer((req, res) => void answer(req, res))
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done))
  const address = server.address()
  const port = typeof address === 'object' && address !== null ? address.port : 0
  return {
    gets,
    posts: () => posts,
    url: `http://127.0.0.1:${String(port)}`,
    close: () => {
      server.closeAllConnections()
      server.close()
    },
  }
}

for (const engine of ENGINES) {
  const each = (
    name: string,
    body: (page: Page) => Promise<void>,
    options: { width?: number; height?: number; reducedMotion?: 'reduce' | 'no-preference' } = {},
  ) => {
    test(`${name} (${engine})`, async ({ playwright }) => {
      test.slow()
      const { width = 360, height = 640, reducedMotion = 'reduce' } = options
      const browser = await playwright[engine].launch()
      try {
        const page = await browser.newPage({
          locale: 'fa',
          viewport: { width, height },
          reducedMotion,
          serviceWorkers: 'block',
        })
        page.setDefaultTimeout(30_000)
        await body(page)
      } finally {
        await browser.close()
      }
    })
  }

  // ---------- cr-11-sit11-accessibility-2-2 and -2-1 ----------
  const SENDS = [
    ...LANGS.map((lang) => ['booking', lang] as const),
    ...(['fa', 'en'] as const).map((lang) => ['request', lang] as const),
  ]
  for (const [form, lang] of SENDS)
    for (const answer of ['none', 'failed', 'paused'] as const) {
      if (form === 'request' && answer === 'paused') continue
      for (const reducedMotion of ['reduce', 'no-preference'] as const)
        each(
          `R25, BA-168: the message after a send (${answer}) has the focus and is wholly on the screen: ${form}, ${lang}, motion ${reducedMotion}`,
          async (page) => {
            await page.clock.install()
            let sent = 0
            await page.route(
              (url) => url.pathname.endsWith(`/${form}/`),
              (route) => {
                if (route.request().method() !== 'POST') return route.continue()
                sent += 1
                if (answer === 'none') return
                return route.fulfill({
                  status: answer === 'paused' ? 429 : 500,
                  contentType: 'text/html; charset=utf-8',
                  body: answer === 'paused' ? paused(lang) : '<!doctype html><h1>500</h1>',
                })
              },
            )
            await page.goto(gallery(lang, form))
            await page.waitForLoadState('load')
            // Only opened, the page has not moved.
            expect(await page.evaluate(() => scrollY)).toBe(0)
            const region = page.locator(`[data-form-region="${form}"]`)
            if (form === 'booking') {
              await page.locator('label.slot').nth(1).click()
              await page.locator('[data-continue]').click()
              await fill.fillBooking(page, { ...PERSON.en, tel: BODIES.booking.tel })
            } else await fill.fillRequest(page, { ...PERSON.en, tel: BODIES.request.tel })
            await region.locator('button[type="submit"]:visible').last().click()
            await expect.poll(() => sent).toBe(1)
            if (answer === 'none') await page.clock.fastForward(15_000)
            const message = region.locator(
              answer === 'paused' ? '.notice[role="alert"]' : '[data-js-notice]',
            )
            await expect(message).toBeFocused()
            await expect(message).toBeInViewport({ ratio: 1 })
            await page.waitForTimeout(300)
            await expect(message).toBeInViewport({ ratio: 1 })
          },
          { reducedMotion },
        )
    }

  for (const lang of LANGS)
    each(
      `what the booking form gives the focus to is on the screen: weeks and steps (${lang})`,
      async (page) => {
        await page.goto(gallery(lang, 'booking'))
        const focused = async (what: string) => {
          await expect(page.locator('main :focus'), what).toHaveCount(1)
          await expect(page.locator(':focus'), what).toBeInViewport({ ratio: 1 })
        }
        await page.locator('[data-week]:not([hidden]) [data-pager="next"]').last().click()
        await expect(page.locator('#week-2-h')).toBeFocused()
        await focused('the next week')
        await page.locator('.weeks > summary').click()
        await page.locator('.weeks a').first().click()
        await expect(page.locator('#week-1-h')).toBeFocused()
        await focused('a week of the list')
        await page.locator('label.slot:visible').last().click()
        await page.locator('[data-continue]').click()
        await expect(page.locator('#details-h')).toBeFocused()
        await focused('the details')
        await page.locator('[data-change]').first().click()
        await expect(page.locator('[name="slot"]:checked')).toBeFocused()
        await expect(page.locator('label.slot:has(:focus)')).toBeInViewport({ ratio: 1 })
      },
    )

  // ---------- cr-11-sit5-accessibility-1: the question's own page ----------
  for (const lang of ['fa', 'en'] as const)
    for (const question of [
      'portal-staff-cancel',
      'portal-staff-delete-booking',
      'portal-staff-delete-request',
    ])
      each(
        `the answer to ${question} on its own page lands on the day list with its notice, once (${lang})`,
        async (page) => {
          const site = await office(lang, question, true)
          try {
            await page.goto(`${site.url}/question/`)
            await page.locator('[data-dialog] button[type="submit"]').click()
            await page.waitForURL('**/after/')
            await expect(page.locator('h1')).toBeFocused()
            await expect(page.locator('h1')).toBeInViewport()
            await expect(page.locator('main [role="status"], [role="status"]').first()).toHaveText(
              /\S/,
            )
            expect(site.posts()).toBe(1)
            expect(site.gets).toHaveLength(1)
          } finally {
            site.close()
          }
        },
      )

  each(
    'R32: the cancel page with no answer in 15 s says so, and can be sent again; offline it sends nothing',
    async (page) => {
      const site = await office('fa', 'portal-staff-cancel', false)
      try {
        await page.goto(`${site.url}/question/`)
        const button = page.locator('[data-dialog] button[type="submit"]')
        await page.context().setOffline(true)
        await expect(page.locator('[data-js-notice]')).toBeVisible()
        await button.click({ force: true })
        expect(site.posts()).toBe(0)
        await page.context().setOffline(false)
        await expect(page.locator('[data-js-notice]')).toHaveCount(0)
        // Real time: only the script's stop ends the navigation.
        await button.click({ timeout: 30_000 })
        const notice = page.locator('[data-js-notice][role="alert"]')
        await expect(notice).toBeFocused({ timeout: 20_000 })
        await expect(notice).toBeInViewport({ ratio: 1 })
        expect(site.posts()).toBe(1)
        expect(new URL(page.url()).pathname).toBe('/question/')
        await expect(button).not.toHaveAttribute('aria-disabled')
        await expect(page.locator('[data-dialog] form')).not.toHaveAttribute('data-busy')
      } finally {
        site.close()
      }
    },
  )

  // ---------- cr-11-sit11-mobile-2-3 ----------
  for (const lang of LANGS)
    each(
      `DS-205: the chosen-time bar breaks no word at the default text size (${lang})`,
      async (page) => {
        for (const width of [320, 360, 375, 390]) {
          await page.setViewportSize({ width, height: 800 })
          await gotoInWebFont(page, gallery(lang, 'booking'))
          const bar = page.locator('.sticky-next p')
          expect.soft(await broken(bar), `${String(width)}, before a time`).toEqual([])
          // One time of every day, and every month of the year in the first one's place.
          const days = await page.locator('[name="slot"]').evaluateAll((els) => {
            const byDay = new Map(els.map((el) => [el.getAttribute('value')?.slice(0, 10), el]))
            return [...byDay.values()].map((el) => el.getAttribute('value') ?? '')
          })
          expect(days.length).toBeGreaterThan(5)
          for (const value of days) {
            await page.locator(`[name="slot"][value="${value}"]`).evaluate((el) => {
              if (!(el instanceof HTMLInputElement)) return
              el.checked = true
              el.dispatchEvent(new Event('change', { bubbles: true }))
            })
            expect.soft(await broken(bar), `${String(width)} ${value}`).toEqual([])
          }
          if (lang === 'en')
            for (const say of ['Saturday 2 January, 16:30', 'Wednesday 30 September, 16:30']) {
              await page.locator('[data-chosen-time]').evaluate((el, text) => {
                el.textContent = text
              }, say)
              expect.soft(await broken(bar), `${String(width)} ${say}`).toEqual([])
            }
        }
      },
    )
  each('DS-26, DS-44: the chosen-time bar at 200% pushes nothing sideways', async (page) => {
    await textSize(page, 200)
    for (const lang of LANGS)
      for (const width of [320, 360, 390]) {
        await page.setViewportSize({ width, height: 800 })
        await gotoInWebFont(page, gallery(lang, 'booking'))
        for (const chosen of [false, true]) {
          if (chosen) await page.locator('label.slot:visible').first().click()
          const over = await page.evaluate(() => {
            const inside = [...document.querySelectorAll('.sticky-next, .sticky-next *')].filter(
              (el) => {
                const r = el.getBoundingClientRect()
                return r.width > 0 && (r.left < -1 || r.right > innerWidth + 1)
              },
            )
            return [document.documentElement.scrollWidth - innerWidth, inside.length]
          })
          expect.soft(over, `${lang} ${String(width)}`).toEqual([0, 0])
        }
      }
  })

  // ---------- cr-11-sit11-mobile-2-1 ----------
  const HEADS = [
    [
      'fa',
      '/office/',
      '/abroad/',
      '/strabismus/',
      '/strabismus/children/',
      '/articles/office-visit/',
    ],
    [
      'en',
      '/office/',
      '/abroad/',
      '/strabismus/',
      '/strabismus/children/',
      '/articles/office-visit/',
    ],
    ['ar', '/office/', '/abroad/', '/strabismus/'],
    ['tg', '/office/', '/abroad/', '/strabismus/'],
  ] as const
  for (const [lang, ...paths] of HEADS)
    each(
      `DS-205: at 1024 px and 200% no word of a heading beside a drawing is broken (${lang})`,
      async (page) => {
        await textSize(page, 200)
        for (const path of paths) {
          await gotoInWebFont(page, under(lang, path))
          const h1 = page.locator('h1')
          await expect(h1).toHaveCount(1)
          const columns = await h1.evaluate((el) => {
            const grid = el.parentElement
            return grid === null ? '' : getComputedStyle(grid).gridTemplateColumns
          })
          expect.soft(await broken(h1), `${path} ${columns}`).toEqual([])
        }
      },
      { width: 1024, height: 768 },
    )

  // ---------- cr-11-sit11-mobile-1 ----------
  for (const [lang, id, width, percent] of [
    ['fa', 'links', 360, 100],
    ['fa', 'path', 360, 100],
    ['en', 'links', 360, 100],
    ['en', 'path', 320, 200],
    ['fa', 'path', 320, 200],
  ] as const)
    each(
      `DS-204: the record's open section is whole when the font comes after the script (${lang}, ${id}, ${String(width)} px, ${String(percent)}%)`,
      async (page) => {
        await textSize(page, percent)
        await page.route(/\.woff2(\?|$)/, async (route) => {
          await new Promise((done) => setTimeout(done, 60))
          await route.continue()
        })
        for (let visit = 0; visit < 5; visit += 1) {
          await page.goto('about:blank')
          await page.goto(gallery(lang, `record-${id}`))
          await page.evaluate(() => document.fonts.ready.then(() => 0))
          await page.waitForTimeout(100)
          const at = await page.evaluate(() => {
            const tab = document.querySelector('.tabs--rec [aria-current]')
            const row = tab?.parentElement
            if (!tab || !row) throw new Error('no row of sections')
            const [t, r] = [tab.getBoundingClientRect(), row.getBoundingClientRect()]
            return {
              cut: Math.round(Math.max(r.left - t.left, t.right - r.right, 0)),
              page: scrollY,
              focus: document.activeElement?.tagName,
            }
          })
          expect(at, String(visit)).toEqual({ cut: 0, page: 0, focus: 'BODY' })
        }
      },
      { width },
    )
}
