// (cr-11-T39, T72; R100, BA-108, BA-117, DS-115, MK-58; standards 13h) The visits list in the
// browser: one drawing of each booking at a time, one list item for each, the compact row and the
// menu by keyboard, the toolbar, paper, 320 px with 200% text, and the script off.
import { expect, test, type Page } from '@playwright/test'
import { baseUrl } from './support/env.js'
import { axe, settle, type Problems } from './support/page-check.js'

const LANGS = ['fa', 'en'] as const
const url = (lang: 'fa' | 'en', id = 'portal-staff-visits') =>
  `${baseUrl('sample')}${lang === 'en' ? '/en' : ''}/_gallery/${id}/`
const PAGES = [
  'portal-staff-visits',
  'portal-staff-visits-busy',
  'portal-staff-visits-problem',
  'portal-staff-visits-go-invalid',
  'portal-doctor-visits',
]
const over = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
const openAll = (page: Page) =>
  page.evaluate(() => {
    document.querySelectorAll<HTMLDetailsElement>('.vlist details:not(.vmenu)').forEach((d) => {
      d.open = true
    })
  })

for (const lang of LANGS) {
  test(`13h ${lang}: names and contrast (axe), closed and with every row open, narrow and wide`, async ({
    page,
  }) => {
    test.setTimeout(120_000)
    const problems: Problems = []
    for (const width of [360, 1280]) {
      await page.setViewportSize({ width, height: 800 })
      for (const id of PAGES) {
        await page.goto(url(lang, id))
        await settle(page)
        await axe(page, `${id} ${String(width)}`, problems)
        await openAll(page)
        await axe(page, `${id} ${String(width)} open`, problems)
      }
    }
    expect(problems).toEqual([])
  })

  test(`DS-52 ${lang}: nothing scrolls sideways, every row open, at 320 px (also at 200% text), 1024 px and 1280 px`, async ({
    page,
  }) => {
    test.setTimeout(120_000)
    const wide: string[] = []
    for (const width of [320, 1024, 1280]) {
      await page.setViewportSize({ width, height: 720 })
      for (const id of PAGES) {
        await page.goto(url(lang, id))
        await openAll(page)
        if ((await over(page)) > 0) wide.push(`${id} ${String(width)}`)
        // A reader's larger text moves 64rem too, so above it the rows are the compact ones.
        if (width > 320) continue
        await page.evaluate(async () => {
          document.documentElement.style.fontSize = '200%'
          await document.fonts.ready
        })
        if ((await over(page)) > 0) wide.push(`${id} ${String(width)} 200%`)
      }
    }
    expect(wide).toEqual([])
  })

  test(`BA-117 ${lang}: one drawing at 1023 px and the other at 1024 px, and one list item a booking for a screen reader`, async ({
    page,
  }) => {
    for (const [width, shown, hidden] of [
      [1023, '.v--narrow', '.v--wide'],
      [1024, '.v--wide', '.v--narrow'],
    ] as const) {
      await page.setViewportSize({ width, height: 800 })
      await page.goto(url(lang))
      await expect(page.locator(`li.visit > ${shown}`)).toHaveCount(7)
      for (const v of await page.locator(`li.visit > ${shown}`).all()) await expect(v).toBeVisible()
      for (const v of await page.locator(`li.visit > ${hidden}`).all()) await expect(v).toBeHidden()
      // Seven bookings and the folded free time.
      const list = page.locator('main .vlist').first()
      await expect(list.getByRole('listitem')).toHaveCount(8)
      await expect(list.getByText('سارا نادری').filter({ visible: true })).toHaveCount(1)
    }
  })

  test(`DS-115 ${lang}: below 64rem the row is at least 56 px, opens from the keyboard, and what was closed is not in the Tab order`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 800 })
    await page.goto(url(lang))
    const rows = page.locator('.v--narrow > summary')
    for (const r of await rows.all())
      expect((await r.boundingBox())?.height).toBeGreaterThanOrEqual(56)
    const row = page.locator('.v--narrow', { hasText: 'سارا نادری' })
    await row.locator('.v__sum').focus()
    await expect(row.locator('.v__body')).toBeHidden()
    await page.keyboard.press('Enter')
    await expect(row.locator('.v__body')).toBeVisible()
    // The first stop inside is the phone, then the main button, then the menu.
    await page.keyboard.press('Tab')
    await expect(row.locator('.v__tel a')).toBeFocused()
    // (cr-11-T129) Then the likely record: link, open, find another.
    for (const control of ['form button', '.btn-row > a >> nth=0', '.btn-row > a >> nth=1']) {
      await page.keyboard.press('Tab')
      await expect(row.locator('.match').locator(control)).toBeFocused()
    }
    await page.keyboard.press('Tab')
    await expect(row.locator('.v__act > form button').first()).toBeFocused()
    await page.keyboard.press('Tab')
    await expect(row.locator('.vmenu > summary')).toBeFocused()
    await page.keyboard.press('Enter')
    const panel = row.locator('.me__panel')
    await expect(panel).toBeVisible()
    const box = await panel.boundingBox()
    expect(box?.x).toBeGreaterThanOrEqual(0)
    expect((box?.x ?? 0) + (box?.width ?? 0)).toBeLessThanOrEqual(390)
    await page.keyboard.press('Escape')
    await expect(panel).toBeHidden()
    await expect(row.locator('.vmenu > summary')).toBeFocused()
  })

  test(`DS-115 ${lang}: every control of the list and the toolbar is at least 44 px high or an inline link of 24`, async ({
    page,
  }) => {
    for (const width of [360, 1280]) {
      await page.setViewportSize({ width, height: 800 })
      await page.goto(url(lang))
      const small = await page.evaluate(() =>
        [
          ...document.querySelectorAll(
            '.vbar :is(a, button, input, select), .vlist :is(a, button, summary)',
          ),
        ]
          .filter(
            (e) =>
              e.getClientRects().length > 0 && !(e as HTMLInputElement).matches('[type=hidden]'),
          )
          .map((e) => ({
            what: `${e.tagName} ${e.className} ${e.textContent.slice(0, 20)}`,
            h: e.getBoundingClientRect().height,
            min: e.closest('.v__name, .v__tel') ? 24 : e.matches('.more > summary') ? 36 : 44,
          }))
          .filter((e) => e.h < e.min - 0.5),
      )
      expect(small).toEqual([])
    }
  })

  test(`script off ${lang}: rows, menu, "More" and the move form work, and the labels name the shown drawing's fields`, async ({
    browser,
  }) => {
    const context = await browser.newContext({ javaScriptEnabled: false })
    const page = await context.newPage()
    for (const [width, pre] of [
      [390, 'n'],
      [1280, 'w'],
    ] as const) {
      await page.setViewportSize({ width, height: 900 })
      await page.goto(url(lang))
      const row = page.locator('li.visit', { hasText: 'سارا نادری' })
      const d = row.locator(pre === 'n' ? '.v--narrow' : '.v--wide')
      if (pre === 'n') await d.locator('.v__sum').click()
      else {
        await d.locator('.more > summary').click()
        await expect(d.locator('.v__more')).toBeVisible()
      }
      await d.locator('.vmenu > summary').click()
      await d.locator('.move > summary').click()
      const select = d.locator('.move select')
      await expect(select).toBeVisible()
      await expect(select).toHaveAttribute('id', new RegExp(`^${pre}-mv-`))
      await expect(
        d.getByRole('combobox', { name: lang === 'fa' ? /./ : 'New doctor' }),
      ).toHaveAttribute('id', new RegExp(`^${pre}-mv-`))
      expect(await over(page)).toBeLessThanOrEqual(0)
    }
    await context.close()
  })

  test(`R36 ${lang}: paper has the plain line with "More" open, and no control`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 720, height: 1000 })
    await page.goto(url(lang))
    await page.emulateMedia({ media: 'print' })
    for (const v of await page.locator('li.visit > .v--wide').all()) await expect(v).toBeVisible()
    await expect(page.locator('li.visit > .v--narrow').first()).toBeHidden()
    const more = page.locator('.v--wide', { hasText: 'سارا نادری' }).locator('.v__more')
    expect((await more.boundingBox())?.height).toBeGreaterThan(5)
    for (const sel of ['.vctl', '.v__act', '.tagkey', '.vfold'])
      await expect(page.locator(sel).first()).toBeHidden()
  })
}

test('DS-115: after a row action the focus goes on in the drawing that is shown', async ({
  page,
}) => {
  for (const width of [390, 1280]) {
    await page.setViewportSize({ width, height: 800 })
    await page.goto(url('en'))
    const saved = await (await page.request.get(url('en', 'portal-staff-visits-saved'))).text()
    await page.route('**/staff/bookings/*/state/', (r) =>
      r.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: saved }),
    )
    const d = page.locator(width < 1024 ? '.v--narrow' : '.v--wide', { hasText: 'In the office' })
    if (width < 1024) await d.locator('.v__sum').click()
    await d.getByRole('button', { name: 'Start examination' }).click()
    await expect(page.getByRole('status').filter({ visible: true }).first()).toBeVisible()
    await expect
      .poll(() =>
        page.evaluate(() => {
          const a = document.activeElement
          return a !== null && a !== document.body && a.getClientRects().length > 0
        }),
      )
      .toBe(true)
  }
})
