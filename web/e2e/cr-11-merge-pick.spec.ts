// (cr-11-T92; DS-145, BA-125, BA-127, BA-130) The choose step of a merge in a browser, from the
// gallery: the page checks, the two look-ups by keyboard, the record chosen in one kept out of the
// other, what is sent, the same without script, and the sizes.
import { expect, test, type Page } from '@playwright/test'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { Suggestions } from '../dist/components/combo.js'
import { suggestStates } from '../dist/fixtures/combo.js'
import { admin2Dict } from '../dist/i18n/admin-2.js'
import { baseUrl, outDir, readManifest } from './support/env.js'
import { checkPage } from './support/page-check.js'

const LANGS = ['fa', 'en'] as const
type L = (typeof LANGS)[number]
const gallery = (lang: L, id: string) =>
  `${baseUrl('sample')}${lang === 'fa' ? '' : '/en'}/_gallery/${id}/`
const STATES = [
  'admin-merge',
  'admin-merge-pick',
  'admin-merge-pick-unchosen',
  'admin-merge-pick-none',
  'admin-merge-pick-limited',
  'admin-merge-same',
]

for (const lang of LANGS)
  for (const id of STATES)
    test(`cr-11-T92, standards 13h: the page checks pass on ${id} (${lang})`, async ({
      browser,
    }) => {
      expect(await checkPage(browser, gallery(lang, id))).toEqual([])
    })

/** The look-up's script on a page whose document does not load it yet (renderer-core.ts). */
async function withCombo(page: Page): Promise<void> {
  const script = Object.values(readManifest(outDir('sample')).assets).find((a) =>
    /combo[^/]*\.js$/.test(a),
  )
  if (script === undefined) throw new Error('no combo.js in the build')
  if ((await page.locator('script[src*="combo"]').count()) === 0)
    await page.addScriptTag({ url: script })
}
/** What the form sends to the compare step, without its CSRF field. */
async function sent(page: Page) {
  const bodies: Record<string, string>[] = []
  await page.route('**/staff/admin/merge/compare/', (route) => {
    const form = new URLSearchParams(route.request().postData() ?? '')
    form.delete('csrf')
    bodies.push(Object.fromEntries(form))
    return route.fulfill({ status: 204 })
  })
  return bodies
}

for (const lang of LANGS)
  test(`DS-145, BA-125 (${lang}): both records by keyboard; the first is left out of the second's search; Tab goes field, search, field, search, compare`, async ({
    page,
  }) => {
    const vm = suggestStates(lang).results
    if (vm?.kind !== 'patients') throw new Error('no patients answer')
    const asked: URLSearchParams[] = []
    await page.route('**/staff/suggest/**', (route) => {
      asked.push(new URLSearchParams(route.request().postData() ?? ''))
      return route.fulfill({
        contentType: 'text/html; charset=utf-8',
        body: renderToStaticMarkup(
          createElement(Suggestions, { vm: { ...vm, place: 'merge' as const } }),
        ),
      })
    })
    const bodies = await sent(page)
    await page.goto(gallery(lang, 'admin-merge'))
    await withCombo(page)
    const w = admin2Dict(lang).merge
    const [first, second] = [page.locator('#mg-keep'), page.locator('#mg-other')]
    const find = (k: string) => page.locator(`button[name=find][value=${k}]`)
    const compare = page.getByRole('button', { name: w.compare, exact: true })
    await expect(first).toHaveAttribute('role', 'combobox')
    await expect(first).toHaveAccessibleName(w.keep)
    await expect(second).toHaveAccessibleName(w.other)

    await first.focus()
    for (const next of [find('keep'), second, find('other'), compare]) {
      await page.keyboard.press('Tab')
      await expect(next).toBeFocused()
    }

    const options = page.getByRole('option').filter({ visible: true })
    const typed = lang === 'fa' ? 'نمونه' : 'sample'
    await first.fill(typed)
    await expect(options.first()).toBeVisible()
    expect(Object.fromEntries(asked[0] ?? [])).toMatchObject({ q: typed, place: 'merge' })
    expect(asked[0]?.has('except')).toBe(false)
    await page.keyboard.press('ArrowDown')
    await page.keyboard.press('Enter')
    const chosen = page.locator('input[type=hidden][name=keep]')
    const [a, b] = [vm.items[0]?.number, vm.items[1]?.number]
    await expect(chosen).toHaveValue(a ?? '?')
    await expect(first).toBeHidden()

    await second.fill(typed)
    await expect(options.first()).toBeVisible()
    expect(asked[1]?.get('except')).toBe(a)
    await page.keyboard.press('ArrowDown')
    await page.keyboard.press('ArrowDown')
    await page.keyboard.press('Enter')
    await expect(page.locator('input[type=hidden][name=other]')).toHaveValue(b ?? '?')
    expect(bodies, 'choosing sends nothing').toEqual([])
    await compare.click()
    await expect.poll(() => bodies.length).toBe(1)
    expect(bodies[0]).toMatchObject({ keep: a, other: b })
  })

test('DS-145, Q16: without script each Search, each Change and the comparison is one form’s own button', async ({
  browser,
}) => {
  const context = await browser.newContext({ javaScriptEnabled: false })
  const page = await context.newPage()
  const bodies = await sent(page)
  for (const lang of LANGS) {
    bodies.length = 0
    await page.goto(gallery(lang, 'admin-merge'))
    await page.locator('#mg-keep').fill('2000011')
    await page.locator('button[name=find][value=keep]').click()
    await expect.poll(() => bodies.length).toBe(1)
    expect(bodies[0]).toEqual({ keep_q: '2000011', find: 'keep', other_q: '' })
    await page.goto(gallery(lang, 'admin-merge-pick'))
    // Enter in a field compares, as the form's own button does; it does not press Search
    await page.locator('input[type=radio][name=other]').check()
    await page.locator('#mg-other').press('Enter')
    await expect.poll(() => bodies.length).toBe(2)
    expect(bodies[1]).toMatchObject({ keep: '2000011', other: '2000012' })
    expect(bodies[1]).not.toHaveProperty('find')
    await page.locator('button[name=clear][value=keep]').click()
    await expect.poll(() => bodies.length).toBe(3)
    expect(bodies[2]).toMatchObject({ clear: 'keep' })
  }
  await context.close()
})

test('DS-52, WCAG 2.5.8: targets of 44 px; no sideways scroll at 320, 360, 768 and 1280 px with 200% text', async ({
  page,
}) => {
  test.setTimeout(120_000)
  const wrong: string[] = []
  for (const width of [320, 360, 768, 1280])
    for (const lang of LANGS)
      for (const id of STATES) {
        await page.setViewportSize({ width, height: 800 })
        await page.goto(gallery(lang, id))
        const small = await page
          .locator('main :is(label.choice, button:not(.vh), .btn, input.input)')
          .evaluateAll((els) =>
            els
              .filter((el) => el.checkVisibility())
              .map((el) => Math.round(el.getBoundingClientRect().height))
              .filter((h) => h < 44),
          )
        if (small.length > 0) wrong.push(`${String(width)} ${lang}/${id}: ${small.join(' ')} px`)
        const over = await page.evaluate(async () => {
          document.documentElement.style.fontSize = '200%'
          await document.fonts.ready
          return document.documentElement.scrollWidth - document.documentElement.clientWidth
        })
        if (over > 0) wrong.push(`${String(width)} ${lang}/${id}: ${String(over)} px over`)
      }
  expect(wrong).toEqual([])
})
