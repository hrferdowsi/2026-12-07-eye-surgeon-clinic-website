// cr-11-T137 (R20e, BA-138, DS-160): the required fields first and the optional ones behind one
// line, on the pages the Worker serves; the booking page at 320 px with text at 200%, with axe and
// by weight. The order field by field is web/e2e/cr-11-optional.spec.ts's, on the gallery.
import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Browser, type Locator, type Page } from '@playwright/test'
import { WCAG_TAGS } from '../web/e2e/support/page-check.js'
import { BASE, freeSlot, handBackWebPlaces, q, sql, visitor, word } from './cr8-support.js'
import { ALL_LANGS, fixtureMobile, pre, type AllLang } from './cr11-support.js'
import { gotoInSiteFont } from './site-font.js'

/** The tech lead's limits and their way of counting (tools/perf-budgets.mjs, which has no types). */
interface Budgets {
  countedBytes: (contentType: string | undefined, body: Buffer) => number
  limitsFor: (
    type: 'booking',
    lang: AllLang,
  ) => { html: number; scripts: number; everything: number }
}
const budgetsFile = ['..', 'tools', 'perf-budgets.mjs'].join('/')

test.use({ baseURL: BASE })
test.afterEach(() => {
  handBackWebPlaces()
})

async function device(browser: Browser, script: boolean, width = 360) {
  const context = await browser.newContext({
    ...visitor(),
    javaScriptEnabled: script,
    viewport: { width, height: 800 },
  })
  return { context, page: await context.newPage() }
}

/** A free time of the booking page, chosen; with the script, on to the details (without it the
 *  page is one long form). */
async function toDetails(page: Page, lang: AllLang, script = true): Promise<void> {
  await page.goto(`${pre(lang)}/booking/`)
  const slot = freeSlot(await page.content())
  const label = page.locator(`label.slot:has(input[value="${slot}"])`)
  while (script && !(await label.isVisible()))
    await page.locator('[data-pager="next"]:visible').click()
  await label.click()
  if (!script) return
  await page.locator('[data-continue]:visible').first().click()
  await expect(page.locator('#details')).toBeVisible()
}

/** The controls of a form in the order Tab meets them, a group of radios once. */
const controls = (form: Locator) =>
  form.evaluate((el) => {
    const seen: { name: string; required: boolean; after: boolean; grouped: boolean }[] = []
    const group = el.querySelector('details.optgroup, details.addname')
    for (const i of el.querySelectorAll<HTMLInputElement>('input, select, textarea')) {
      if (i.type === 'hidden' || i.name === 'slot' || i.name === 'company_site') continue
      if (seen.some((s) => s.name === i.name)) continue
      const grouped = group?.contains(i) ?? false
      const after =
        group !== null &&
        !grouped &&
        (group.compareDocumentPosition(i) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0
      seen.push({ name: i.name, required: i.required, after, grouped })
    }
    return seen
  })

const FORMS = [
  ...ALL_LANGS.map((lang) => ({ lang, path: 'booking', region: 'booking' })),
  ...(['fa', 'en'] as const).map((lang) => ({ lang, path: 'request', region: 'request' })),
  // Sign-up and, in Persian, the abroad form keep the English spelling behind one closed line
  // (design decision 66). The Persian abroad form is the one of these two that has it.
  { lang: 'fa' as const, path: 'sign-up', region: '' },
  { lang: 'fa' as const, path: 'abroad', region: 'abroad' },
]

for (const script of [true, false])
  for (const { lang, path, region } of FORMS)
    test(`BA-138 (${lang} ${path}, script ${script ? 'on' : 'off'}): required first, the optional ones behind one closed line that opens by keyboard`, async ({
      browser,
    }) => {
      const { context, page } = await device(browser, script)
      if (path === 'booking') await toDetails(page, lang, script)
      else await page.goto(`${pre(lang)}/${path}/`)
      const form =
        region === ''
          ? page.locator('form[action$="/sign-up/"]')
          : page.locator(`[data-form-region="${region}"]`)
      const group = form.locator('details.optgroup, details.addname')
      await expect(group).toHaveCount(1)
      await expect(group).not.toHaveAttribute('open')
      const all = await controls(form)
      const inside = all.filter((c) => c.grouped)
      expect(inside.length).toBeGreaterThan(0)
      expect(inside.filter((c) => c.required)).toEqual([])
      // After the group only the agreement, and on the abroad form its own note, are left.
      expect(all.filter((c) => c.after && !['consent', 'note'].includes(c.name))).toEqual([])
      expect(all.filter((c) => c.after && c.name === 'consent')).toHaveLength(1)

      const line = group.locator('summary')
      await expect(line).toBeVisible()
      const field = group.locator('input, textarea, select').first()
      await expect(field).toBeHidden()
      await line.focus()
      await page.keyboard.press('Enter')
      await expect(group).toHaveAttribute('open')
      await expect(field).toBeVisible()
      await page.keyboard.press('Enter')
      await expect(group).not.toHaveAttribute('open')
      await context.close()
    })

async function fillRequired(page: Page, last: string) {
  await page.locator('#b-first').fill('Sample')
  await page.locator('#b-last').fill(last)
  await page.locator('#b-tel').fill(fixtureMobile())
  await page.locator('input[name="child"][value="no"]').check()
  await page.locator('input[name="reason"][value="orbit"]').check()
  await page.locator('#b-consent').check()
}

const send = (page: Page) =>
  page.locator('[data-form-region="booking"] button[type="submit"]').click()

for (const lang of ['fa', 'en'] as const)
  test(`BA-138 (${lang}): an adult books with the group closed`, async ({ browser }) => {
    const { context, page } = await device(browser, true)
    const last = `Order${word()}`
    await expect(async () => {
      await toDetails(page, lang)
      await fillRequired(page, last)
      await expect(page.locator('details.optgroup')).not.toHaveAttribute('open')
      await send(page)
      await expect(
        page.locator('.ticket__when').or(page.locator('[data-focus="taken"]')),
      ).toBeVisible()
      expect(page.url()).toMatch(/\/booking\/done\//)
    }).toPass({ timeout: 90_000 })
    expect(sql(`SELECT id FROM booking WHERE last_name = ${q(last)}`)).toHaveLength(1)
    await context.close()
  })

for (const script of [true, false])
  test(`BA-138: a wrong email inside comes back with the group open and the message beside the field (script ${script ? 'on' : 'off'})`, async ({
    browser,
  }) => {
    const { context, page } = await device(browser, script)
    for (const [path, id] of [
      ['booking', 'b'],
      ['request', 'r'],
    ] as const) {
      if (path === 'booking') await toDetails(page, 'en', script)
      else await page.goto('/en/request/')
      await page.locator(`#${id}-first`).fill('Sample')
      await page.locator(`#${id}-last`).fill('Tester')
      await page.locator(`#${id}-tel`).fill(fixtureMobile())
      if (path === 'booking') await page.locator('input[name="child"][value="no"]').check()
      await page.locator('input[name="reason"][value="orbit"]').check()
      await page.locator(`#${id}-consent`).check()
      await page.locator('details.optgroup > summary').click()
      await page.locator(`#${id}-email`).fill('wrong@example')
      await page.locator(`[data-form-region="${path}"] button[type="submit"]`).click()
      await expect(page.locator(`#${id}-email-e`)).toBeVisible()
      await expect(page.locator('details.optgroup')).toHaveAttribute('open')
      await expect(page.locator(`#${id}-email`)).toHaveValue('wrong@example')
      await expect(page.locator(`#${id}-email`)).toHaveAttribute('aria-invalid', 'true')
    }
    await context.close()
  })

test('BA-138: with a remembered patient number the group is open at first, with the number in it', async ({
  browser,
}) => {
  const { context, page } = await device(browser, true)
  await context.addCookies([{ name: 'number', value: '1000014', url: BASE }])
  for (const lang of ['fa', 'en'] as const) {
    await toDetails(page, lang)
    await expect(page.locator('details.optgroup')).toHaveAttribute('open')
    await expect(page.locator('#b-patient_no')).toBeVisible()
    await expect(page.locator('#b-patient_no')).not.toHaveValue('')
  }
  await context.close()
})

for (const lang of ALL_LANGS)
  test(`BA-138, BA-150 (${lang}): axe finds nothing with the group open and with the list of weeks open, and at 320 px with text at 200% nothing scrolls sideways`, async ({
    browser,
  }) => {
    const { context, page } = await device(browser, true, 320)
    const sideways = () =>
      page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      )
    const axe = async () =>
      (await new AxeBuilder({ page }).withTags(WCAG_TAGS).analyze()).violations.map(
        (v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`,
      )
    const enlarge = () =>
      page.evaluate(async () => {
        document.documentElement.style.fontSize = '200%'
        await document.fonts.ready
      })
    const settle = () =>
      page.evaluate(async () => {
        await Promise.all(
          document
            .getAnimations()
            .filter((a) => a.timeline === document.timeline)
            .map((a) => a.finished.catch(() => undefined)),
        )
      })

    await gotoInSiteFont(page, `${pre(lang)}/booking/`)
    await page.locator('.weeks > summary:visible').click()
    await expect(page.locator('.weeks__list').first()).toBeVisible()
    await settle()
    expect(await axe(), 'the list of weeks').toEqual([])
    await enlarge()
    expect(await sideways(), 'the list of weeks at 200%').toBeLessThanOrEqual(0)

    await toDetails(page, lang)
    await page.locator('details.optgroup > summary').click()
    await settle()
    expect(await axe(), 'the group').toEqual([])
    await enlarge()
    expect(await sideways(), 'the group at 200%').toBeLessThanOrEqual(0)
    await context.close()
  })

for (const lang of ALL_LANGS)
  test(`Scope criterion 3 (${lang}): the booking page is within its budget: HTML with CSS, scripts, everything`, async ({
    browser,
  }) => {
    const { countedBytes, limitsFor } = (await import(budgetsFile)) as Budgets
    const { context, page } = await device(browser, true)
    const seen: { kind: string; bytes: Promise<number> }[] = []
    page.on('response', (r) => {
      seen.push({
        kind: r.request().resourceType(),
        bytes: r.body().then((body) => countedBytes(r.headers()['content-type'], body)),
      })
    })
    await page.goto(`${pre(lang)}/booking/`)
    await page.waitForLoadState('networkidle')
    const sizes = await Promise.all(seen.map(async (s) => ({ kind: s.kind, n: await s.bytes })))
    const sum = (...kinds: string[]) =>
      sizes.filter((s) => kinds.includes(s.kind)).reduce((total, s) => total + s.n, 0)
    const limit = limitsFor('booking', lang)
    expect(sum('document', 'stylesheet'), 'HTML with CSS').toBeLessThanOrEqual(limit.html)
    expect(sum('script'), 'scripts').toBeLessThanOrEqual(limit.scripts)
    expect(
      sizes.reduce((total, s) => total + s.n, 0),
      'everything',
    ).toBeLessThanOrEqual(limit.everything)
    await context.close()
  })
