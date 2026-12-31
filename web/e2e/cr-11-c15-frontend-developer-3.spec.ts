// (build cycle 15) Bugs cr-11-sit8-accessibility-2-1, cr-11-sit8-mobile-1, cr-11-c15-tech-lead-1,
// cr-11-sit5-mobile-2 and cr-11-sit8-mobile-2-01. The root's font size stands for the reader's own text
// size. Safari's engine runs where it is installed; CI has Chromium only.
import { existsSync } from 'node:fs'
import { expect, test, webkit, type Page } from '@playwright/test'
import { baseUrl } from './support/env.js'
import { LANGS, plang } from './support/look-up.js'
import { reachingPast } from './support/page-check.js'

const ENGINES = existsSync(webkit.executablePath())
  ? (['chromium', 'webkit'] as const)
  : (['chromium'] as const)

const open = async (page: Page, path: string, width: number, text: string) => {
  await page.setViewportSize({ width, height: 700 })
  await page.goto(`${baseUrl('sample')}${path}`)
  await page.evaluate((x) => (document.documentElement.style.fontSize = x), text)
  await page.evaluate(() => document.fonts.ready)
}

/** The drawn selects of the bug, one of each kind: the time of a person, the requests filter, the doctor
 *  of the staff's pages, a country, a phone's country. */
const SELECTS = [
  ['/_gallery/portal-patient-book-time-two/', 'slot'],
  ['/_gallery/admin-requests/', 'kind'],
  ['/_gallery/admin-figures/', 'doctor'],
  ['/abroad/', 'country'],
  ['/abroad/', 'tel_country'],
] as const

for (const engine of ENGINES)
  for (const lang of LANGS)
    test(`bug cr-11-sit8-accessibility-2-1 (${engine}, ${lang}): at 320 px and 200% text every choice of a drawn select is read whole, in the list and once chosen`, async ({
      playwright,
    }) => {
      test.slow()
      const browser = await playwright[engine].launch()
      const page = await browser.newPage({ locale: 'fa', reducedMotion: 'reduce' })
      for (const [path, name] of SELECTS) {
        await open(page, `${plang(lang)}${path}`, 320, '200%')
        const select = page.locator(`select[name="${name}"]`).first()
        await select.evaluate((el) => {
          for (let p = el.parentElement; p; p = p.parentElement)
            if (p instanceof HTMLDetailsElement) p.open = true
          if (!(el instanceof HTMLSelectElement)) throw new Error('not a select')
          const all = [...el.options]
          el.selectedIndex = all.reduce(
            (best, o, i) => (o.text.length > (all[best]?.text.length ?? 0) ? i : best),
            0,
          )
        })
        // The phone's country may be cut while closed: the line under the field gives it in full.
        if (name !== 'tel_country') {
          const closed = await select.evaluate((el) => {
            const s = getComputedStyle(el)
            const inner =
              el.clientHeight - Number.parseFloat(s.paddingTop) - Number.parseFloat(s.paddingBottom)
            return {
              wraps: s.whiteSpace,
              lines: Math.round(inner / Number.parseFloat(s.lineHeight)),
              past: el.scrollHeight - el.clientHeight,
            }
          })
          expect.soft(closed.wraps, `${name}: closed`).toBe('normal')
          expect.soft(closed.lines, `${name}: closed`).toBeGreaterThan(1)
          expect.soft(closed.past, `${name}: closed`).toBeLessThanOrEqual(1)
        }
        await select.click()
        await expect.poll(() => select.evaluate((el) => el.matches(':open'))).toBe(true)
        const list = await select.evaluate((el) => {
          if (!(el instanceof HTMLSelectElement)) throw new Error('not a select')
          const cut: string[] = []
          let seen = 0
          for (const o of el.options) {
            const range = document.createRange()
            range.selectNodeContents(o)
            const words = range.getBoundingClientRect()
            const box = o.getBoundingClientRect()
            if (words.width > 0) seen++
            if (
              Math.min(words.left, box.left) < -0.5 ||
              Math.max(words.right, box.right) > innerWidth + 0.5 ||
              words.left < box.left - 1 ||
              words.right > box.right + 1
            )
              cut.push(o.text)
          }
          return { seen, cut: cut.slice(0, 3) }
        })
        expect.soft(list.seen, `${name}: open`).toBeGreaterThan(2)
        expect.soft(list.cut, `${name}: open`).toEqual([])
      }
      await browser.close()
    })

for (const lang of LANGS)
  test(`bug cr-11-sit8-mobile-1 (${lang}): on the pathway page the doctor's words stand across the column, under the check-up's name`, async ({
    page,
  }) => {
    for (const width of [1024, 1280, 1920]) {
      await open(page, `${plang(lang)}/_gallery/record-path/`, width, '100%')
      const row = await page
        .locator('.row__main')
        .first()
        .evaluate((main) => {
          const words = document.createElement('p')
          words.className = 'row__meta'
          words.innerHTML =
            '<bdi dir="auto">Come fasting and bring the drops you use at home, both bottles.</bdi>'
          main.querySelector('.row__meta')?.remove()
          main.append(words)
          return { column: main.clientWidth, words: words.clientWidth, height: words.clientHeight }
        })
      expect.soft(row.words, String(width)).toBe(row.column)
      expect.soft(row.height, String(width)).toBeLessThan(80)
      expect.soft(await reachingPast(page), String(width)).toEqual([])
    }
    // A list across the page keeps the name and the facts beside each other.
    await open(page, `${plang(lang)}/_gallery/record-visits/`, 1280, '100%')
    const wide = page.locator('.staff-main .row__main:has(> .row__meta)').first()
    const [name, meta] = await wide.evaluate((x) =>
      ['.row__name', '.row__meta'].map((s) => x.querySelector(s)?.getBoundingClientRect().left),
    )
    expect(name).not.toBe(meta)
  })

for (const engine of ENGINES)
  test(`bug cr-11-c15-tech-lead-1, DS-30 (${engine}): the home page's call button keeps its icon beside its words and the number whole`, async ({
    playwright,
  }) => {
    const browser = await playwright[engine].launch()
    const page = await browser.newPage({ locale: 'fa', reducedMotion: 'reduce' })
    for (const lang of ['fa', 'en', 'ar', 'tg'])
      for (const text of ['100%', '200%'])
        for (const width of [320, 360, 390, 414]) {
          await open(page, `/${lang}/`, width, text)
          const what = `${lang} ${String(width)} ${text}`
          const seen = await page.locator('.hero__actions .btn--line').evaluate((el) => {
            const [icon, words, number] = [...el.children]
            if (!icon || !words || !number) throw new Error('not the three parts')
            const [a, b, c, box] = [icon, words, number, el].map((x) => x.getBoundingClientRect())
            if (!a || !b || !c || !box) throw new Error('no boxes')
            const range = document.createRange()
            range.selectNodeContents(number)
            const tops = [...range.getClientRects()].filter((r) => r.width > 1).map((r) => r.top)
            return {
              gap: Math.round(Math.max(b.left - a.right, a.left - b.right)),
              iconBesideWords: a.top >= b.top - 2 && a.bottom <= b.bottom + 2,
              numberLines: Math.max(...tops) - Math.min(...tops) > 4 ? 2 : 1,
              numberInside: c.left >= box.left && c.right <= box.right,
              numberApart: c.top >= b.bottom - 1 || c.left >= b.right || c.right <= b.left,
            }
          })
          expect.soft(seen, what).toEqual({
            gap: 8,
            iconBesideWords: true,
            numberLines: 1,
            numberInside: true,
            numberApart: true,
          })
          expect.soft(await reachingPast(page), what).toEqual([])
        }
    await browser.close()
  })

/** Every day of 2027 as the heading writes it, and the lines that stand under it. */
const DAYS = Array.from({ length: 365 }, (_, i) => new Date(Date.UTC(2027, 0, 1 + i)))
const part = (locale: string, day: Date, options: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat(locale, { timeZone: 'UTC', ...options }).format(day)
const EN = 'en-GB'
const FA = 'fa-IR-u-ca-persian'
const HEADINGS = {
  en: DAYS.map(
    (d) =>
      `Visits on ${part(EN, d, { weekday: 'long' })} ${part(EN, d, { day: 'numeric', month: 'long', year: 'numeric' })} `,
  ),
  fa: DAYS.map((d) => {
    const year = part(FA, d, { year: 'numeric' }).replace(/[^۰-۹]/g, '')
    return `نوبت‌های ${part(FA, d, { weekday: 'long' })} ${part(FA, d, { day: 'numeric' })} ${part(FA, d, { month: 'long' })} ${year} `
  }),
}
const UNDER = {
  en: [
    ['12 booked, 14 free', ''],
    ['12 booked, 14 free · ', 'Dr Ahmad Reza Mohammadi'],
  ],
  fa: [
    ['۱۲ نوبت، ۱۴ وقت خالی', ''],
    ['۱۲ نوبت، ۱۴ وقت خالی · ', 'دکتر احمدرضا محمدی'],
  ],
}

test('bug cr-11-sit5-mobile-2: on a phone the heading of the day list has one height on every day of a year, in any font', async ({
  browser,
}) => {
  test.slow()
  // The web font, then the page's fallback faces as served, narrower and wider.
  const heights: Record<string, number>[] = []
  for (const by of [0, 1, 0.93, 1.07]) {
    const page = await browser.newPage({ bypassCSP: true })
    if (by > 0) {
      await page.route(/\.woff2(\?|$)/, (route) => route.abort())
      await page.route(/\/_gallery\//, async (route) => {
        const answer = await route.fetch()
        const body = (await answer.text()).replace(
          /size-adjust:([\d.]+)%/g,
          (_, n: string) => `size-adjust:${String(Number(n) * by)}%`,
        )
        await route.fulfill({ response: answer, body })
      })
    }
    const seen: Record<string, number> = {}
    for (const lang of LANGS) {
      await open(page, `${plang(lang)}/_gallery/portal-staff-visits/`, 320, '100%')
      for (const width of [320, 340, 360, 375, 390, 414, 430, 460]) {
        await page.setViewportSize({ width, height: 740 })
        Object.assign(
          seen,
          await page.locator('.vbar h1').evaluate(
            (h1, [days, under, at]) => {
              const small = h1.querySelector('small')
              const date = h1.firstChild
              if (!small || !(date instanceof Text)) throw new Error('not the heading')
              const out: Record<string, number> = {}
              for (const [counts, name] of under) {
                small.textContent = counts ?? ''
                if (name) {
                  const bdi = document.createElement('bdi')
                  bdi.textContent = name
                  small.append(bdi)
                }
                for (const day of days) {
                  date.data = day
                  out[`${at} ${day}${name ?? ''}`] = h1.getBoundingClientRect().height
                }
              }
              return out
            },
            [HEADINGS[lang], UNDER[lang], String(width)] as const,
          ),
        )
      }
    }
    await page.close()
    heights.push(seen)
  }
  const [web = {}, ...others] = heights
  expect(Object.keys(web).length).toBe(2 * 8 * 2 * 365)
  const moved = Object.entries(web).filter(([at, height]) =>
    others.some((o) => Math.abs((o[at] ?? 0) - height) > 2),
  )
  expect(moved.slice(0, 5)).toEqual([])
})

for (const engine of ENGINES)
  test(`bug cr-11-sit8-mobile-2-01 (${engine}): on the patient's visits no weekday breaks at 320 px and 200% text`, async ({
    playwright,
  }) => {
    const browser = await playwright[engine].launch()
    const page = await browser.newPage({ locale: 'fa' })
    for (const width of [320, 360]) {
      await open(page, '/en/_gallery/portal-patient-visits/', width, '200%')
      const lines = await page.locator('.row__name > span:first-child').evaluateAll((all) =>
        all.map((span) => {
          const text = span.firstChild
          if (!(text instanceof Text)) throw new Error('no date')
          text.data = 'Wednesday 30 December 2026'
          const range = document.createRange()
          range.setStart(text, 0)
          range.setEnd(text, 'Wednesday'.length)
          return range.getClientRects().length
        }),
      )
      expect(lines.length).toBeGreaterThan(1)
      expect(new Set(lines), String(width)).toEqual(new Set([1]))
      expect(await reachingPast(page), String(width)).toEqual([])
    }
    await browser.close()
  })
