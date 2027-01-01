// (cr-11-T38; R98, R99, R58; BA-106, BA-111, BA-113, DS-52, DS-113, DS-120, DS-121; standards 13h;
// bug cr-11-T34-regression-1) The homes of cards, the profile and the acting pages in the browser:
// keyboard, focus, names and axe, 320 px with 200% text, columns, and the script off.
import { expect, test, type Page } from '@playwright/test'
import { baseUrl } from './support/env.js'
import { axe, settle, type Problems } from './support/page-check.js'

const LANGS = ['fa', 'en'] as const
const url = (lang: 'fa' | 'en', id: string) =>
  `${baseUrl('sample')}${lang === 'en' ? '/en' : ''}/_gallery/${id}/`
const HOMES = ['admin-home', 'assistant-home', 'doctor-home', 'portal-patient-home'] as const
const PAGES = [
  ...HOMES,
  'admin-home-empty',
  'portal-patient-home-empty',
  'portal-profile-staff',
  'portal-profile-patient',
  'admin-act',
  'admin-act-found',
  'admin-act-none',
  'admin-act-refused',
  'admin-act-limited',
  'admin-profile',
  'admin-profile-refused',
  'admin-profile-admin',
  'admin-profile-closed',
] as const

const over = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)

for (const lang of LANGS) {
  test(`13h ${lang}: names and contrast (axe) on every page of T38`, async ({ page }) => {
    test.setTimeout(120_000)
    const problems: Problems = []
    for (const id of PAGES) {
      await page.goto(url(lang, id))
      await settle(page)
      await axe(page, id, problems)
    }
    expect(problems).toEqual([])
  })

  test(`DS-52 ${lang}: no page scrolls sideways at 320 px, at 100% and 200% text`, async ({
    page,
  }) => {
    test.setTimeout(120_000)
    await page.setViewportSize({ width: 320, height: 640 })
    const wide: string[] = []
    for (const id of PAGES) {
      await page.goto(url(lang, id))
      if ((await over(page)) > 0) wide.push(id)
      await page.evaluate(async () => {
        document.documentElement.style.fontSize = '200%'
        await document.fonts.ready
      })
      if ((await over(page)) > 0) wide.push(`${id} 200%`)
    }
    expect(wide).toEqual([])
  })

  test(`DS-113 ${lang}: one, two, three and four columns of cards, every card at least 44 px and in the page's direction`, async ({
    page,
  }) => {
    for (const [width, columns] of [
      [320, 1],
      [480, 2],
      [960, 3],
      [1280, 4],
    ] as const) {
      await page.setViewportSize({ width, height: 900 })
      await page.goto(url(lang, 'admin-home'))
      const boxes = await page.locator('.cards > li').evaluateAll((els) =>
        els.map((e) => {
          const b = e.getBoundingClientRect()
          return { x: Math.round(b.x), y: Math.round(b.y), h: b.height }
        }),
      )
      const first = boxes.filter((b) => b.y === boxes[0]?.y)
      expect(first.length, String(width)).toBe(columns)
      for (const b of boxes) expect(b.h).toBeGreaterThanOrEqual(44)
      // the icon stands beside the words on every home, the patient's too, and a card fills its cell
      await page.goto(url(lang, 'portal-patient-home'))
      const beside = await page.locator('.card').evaluateAll((els) =>
        els.every((e) => {
          const [icon, name] = [e.querySelector('.card__ic'), e.querySelector('b')].map((x) =>
            x?.getBoundingClientRect(),
          )
          const cell = e.parentElement?.getBoundingClientRect().width ?? 0
          return (
            icon != null &&
            name != null &&
            name.top < icon.bottom &&
            Math.abs(cell - e.getBoundingClientRect().width) < 1
          )
        }),
      )
      expect(beside, 'icon beside the name').toBe(true)
      if (columns > 1)
        expect((first[1]?.x ?? 0) > (first[0]?.x ?? 0), 'reading order').toBe(lang === 'en')
    }
  })

  test(`keyboard ${lang}: Tab goes through the cards in order, each with a visible focus; Enter opens`, async ({
    page,
  }) => {
    await page.goto(url(lang, 'admin-home'))
    const cards = page.locator('.cards .card')
    await cards.first().focus()
    for (let i = 0; i < (await cards.count()); i += 1) {
      await expect(cards.nth(i)).toBeFocused()
      const outline = await cards.nth(i).evaluate((e) => getComputedStyle(e).outlineWidth)
      expect(parseFloat(outline)).toBeGreaterThanOrEqual(2)
      await page.keyboard.press('Tab')
    }
    const to = (await cards.last().getAttribute('href')) ?? ''
    let asked = ''
    await page.route(`**${to}`, async (route) => {
      asked = new URL(route.request().url()).pathname
      await route.fulfill({ contentType: 'text/html', body: '<title>x</title>' })
    })
    await cards.last().focus()
    await page.keyboard.press('Enter')
    await expect.poll(() => asked).toBe(to)
  })

  for (const script of [true, false])
    test(`R58, BA-111 ${lang}, script ${script ? 'on' : 'off'}: the look-up and the start are plain POST forms, sent with Enter and with the button`, async ({
      browser,
    }) => {
      const context = await browser.newContext({ javaScriptEnabled: script })
      const page = await context.newPage()
      const sent: string[] = []
      await page.route('**/staff/admin/act/**', async (route) => {
        const r = route.request()
        sent.push(`${r.method()} ${new URL(r.url()).pathname} ${r.postData() ?? ''}`)
        await route.fulfill({ status: 200, contentType: 'text/html', body: '<title>x</title>' })
      })
      const act = `${lang === 'en' ? '/en' : ''}/staff/admin/act/`
      await page.goto(url(lang, 'admin-act'))
      await page.locator('#af-q').fill('sample')
      await page.locator('#af-q').press('Enter')
      await expect.poll(() => sent.length).toBe(1)
      expect(sent[0]).toContain(`POST ${act} `)
      expect(sent[0]).toMatch(/q=sample|name="q"\s+sample/)
      await page.goto(url(lang, 'admin-profile'))
      await page.locator('#as-reason').fill('Test reason for the office')
      await page.locator('form.write button[type=submit]').click()
      await expect.poll(() => sent.length).toBe(2)
      expect(sent[1]).toContain(`POST ${act}41/ `)
      expect(sent[1]).toMatch(/reason/)
      await context.close()
    })

  test(`focus ${lang}: a refusal, the limit and the results are where the focus goes`, async ({
    page,
  }) => {
    for (const [id, sel] of [
      ['admin-act-refused', '.errsum'],
      ['admin-act-limited', 'main .notice[role=status]'],
      ['admin-act-found', '#af-h'],
      ['admin-profile-refused', '.errsum'],
    ] as const) {
      await page.goto(url(lang, id))
      await expect(page.locator(sel), id).toBeFocused()
    }
    await page.goto(url(lang, 'portal-patient-home'))
    await page.locator('.card[href="#people"]').press('Enter')
    await expect(page.locator('#people')).toBeFocused()
  })
}
