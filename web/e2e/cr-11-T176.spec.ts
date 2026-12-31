// cr-11-T176 (BA-167, DS-202): the two names on the English staff pages, in Chromium's engine and
// Safari's: how the typed one looks beside the English one, at 320, 360 and 1280 px and with text at
// 200%. The pages are the gallery's, drawn with BA-167's patient A.
import { existsSync } from 'node:fs'
import { testConfig } from '@clinic/shared/fixtures'
import { expect, test, webkit, type Page } from '@playwright/test'
import { portalStaffStates } from '../dist/fixtures/staff.js'
import { createRenderer } from '../dist/renderer.js'
import { ARMAN, withPatient } from '../test/support/named-patient.js'
import { baseUrl, outDir } from './support/env.js'
import { axe, reachingPast, settle } from './support/page-check.js'

const ENGINES = existsSync(webkit.executablePath())
  ? (['webkit', 'chromium'] as const)
  : (['chromium'] as const)

/** The page, and the soft line whose first item is the typed name. */
const PAGES: [string, string][] = [
  ['portal-staff-patients', '.row__meta'],
  ['link-results', '.row__meta'],
  ['record-similar', '.row__meta'],
  ['record-details', '.rechead__meta'],
  ['portal-staff-booking-chosen', '.combo__meta'],
  ['portal-staff-booking-found', '.combo__meta'],
  ['portal-staff-visits-match', '.match__head'],
]

async function open(page: Page, lang: 'fa' | 'en', id: string, width: number, text = '100%') {
  const state = portalStaffStates(testConfig('sample'), lang).find((s) => s.id === id)
  if (state === undefined) throw new Error(`no gallery state ${id}`)
  const body = state.render(withPatient(createRenderer(outDir('sample')), ARMAN))
  const url = `${baseUrl('sample')}${lang === 'fa' ? '' : '/en'}/_gallery/${id}/`
  await page.unrouteAll()
  await page.route(url, (route) => route.fulfill({ body, contentType: 'text/html; charset=utf-8' }))
  await page.setViewportSize({ width, height: 800 })
  await page.goto(url)
  await page.evaluate((x) => (document.documentElement.style.fontSize = x), text)
  // The names in the opened part of a visit.
  await page.evaluate(() => {
    for (const d of document.querySelectorAll<HTMLDetailsElement>('.visit details:not(.vmenu)'))
      d.open = true
  })
  await page.evaluate(() => document.fonts.ready)
  await settle(page)
}

for (const engine of ENGINES)
  test(`DS-202 (${engine}): the typed name is on the soft line, whole, and nothing scrolls sideways`, async ({
    playwright,
  }) => {
    const browser = await playwright[engine].launch()
    const page = await browser.newPage()
    for (const [id, line] of PAGES)
      for (const [width, text] of [
        [320, '200%'],
        [320, '100%'],
        [360, '100%'],
        [1280, '100%'],
      ] as const) {
        const at = `${id}, ${String(width)} px, ${text}`
        await open(page, 'en', id, width, text)
        const names = page.locator(`${line} > bdi[lang=fa][dir=rtl]:visible`)
        expect(await names.count(), at).toBeGreaterThan(0)
        const seen = await names.evaluateAll((all) =>
          all.map((el) => {
            const style = getComputedStyle(el)
            const node = el.firstChild
            const broken = [...el.textContent.matchAll(/\S+/g)].filter((m) => {
              if (node === null) return true
              const range = document.createRange()
              range.setStart(node, m.index)
              range.setEnd(node, m.index + m[0].length)
              const tops = [...range.getClientRects()].filter((r) => r.width > 1).map((r) => r.top)
              return Math.max(...tops) - Math.min(...tops) > 4
            })
            const ink = document.createElement('span')
            // The soft line's own size on these pages, and its colour.
            ink.style.color = 'var(--ink-2)'
            ink.style.fontSize = 'var(--t-small)'
            el.after(ink)
            const { color, fontSize } = getComputedStyle(ink)
            ink.remove()
            return {
              text: el.textContent,
              weight: style.fontWeight,
              soft: style.color === color && style.fontSize === fontSize,
              cut: style.textOverflow === 'ellipsis' || broken.length > 0,
            }
          }),
        )
        for (const x of seen)
          expect(x, at).toEqual({
            text: 'آرمان تستی',
            weight: '400',
            soft: true,
            cut: false,
          })
        expect(await reachingPast(page), at).toEqual([])
      }
    await browser.close()
  })

test('DS-202: axe finds nothing on the pages with both names; the Persian pages have one', async ({
  page,
}) => {
  const problems: string[] = []
  for (const [id] of PAGES) {
    await open(page, 'en', id, 360)
    await axe(page, id, problems)
    await open(page, 'fa', id, 360)
    await expect(page.locator('main bdi[lang=fa][dir=rtl]'), id).toHaveCount(0)
    await expect(page.locator('main'), id).toContainText('آرمان تستی')
  }
  expect(problems).toEqual([])
})
