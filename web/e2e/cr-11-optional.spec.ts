// cr-11-T119 (R20e; BA-138, DS-160) in a browser: on every form that asks a patient for details the
// required fields come first and the optional ones stand behind one line, by keyboard, with the
// script and without it.
import type { Lang } from '@clinic/shared'
import { expect, test, type Locator, type Page } from '@playwright/test'
import { coreDict, dict } from '../dist/i18n/index.js'
import { baseUrl } from './support/env.js'
import { fillBooking } from './support/fill.js'

const LANGS = ['fa', 'en', 'ar', 'tg'] as const
const at = (lang: Lang, id: string) =>
  `${baseUrl('sample')}${lang === 'fa' ? '' : `/${lang}`}/_gallery/${id}/`

async function details(page: Page): Promise<void> {
  await page.locator('label.slot').first().click()
  const next = page.locator('[data-continue]')
  if ((await next.getAttribute('href')) !== null && (await next.isVisible())) await next.click()
}

/** The names of the form's controls in the order Tab meets them, each group of radios once. */
const order = (form: Locator) =>
  form.evaluate((el) => {
    const seen: { name: string; required: boolean; grouped: boolean }[] = []
    for (const i of el.querySelectorAll<HTMLInputElement>('input, select, textarea')) {
      if (i.type === 'hidden' || i.name === 'slot' || i.name === 'company_site') continue
      if (seen.some((s) => s.name === i.name)) continue
      seen.push({ name: i.name, required: i.required, grouped: i.closest('.optgroup') !== null })
    }
    return seen
  })

const BOOKING: Record<Lang, string[]> = {
  fa: ['patient_no', 'op', 'email', 'first_en', 'last_en', 'note', 'source', 'ref_name'],
  en: ['patient_no', 'op', 'email', 'note', 'source', 'ref_name'],
  ar: ['email', 'note', 'source'],
  tg: ['email', 'note', 'source'],
}
const REQUEST: Partial<Record<Lang, string[]>> = {
  fa: ['email', 'first_en', 'last_en', 'days', 'note'],
  en: ['email', 'days', 'note'],
}

for (const lang of LANGS)
  for (const [id, want] of [
    ['booking', BOOKING[lang]],
    ['request', REQUEST[lang]],
  ] as const) {
    if (want === undefined) continue
    test(`BA-138: ${id} has its required fields, then one closed group, then the tick (${lang})`, async ({
      page,
    }) => {
      await page.goto(at(lang, id))
      const form = page.locator(`[data-form-region="${id}"]`)
      const all = await order(form)
      const from = all.findIndex((c) => c.grouped)
      expect(all.filter((c) => c.grouped).map((c) => c.name)).toEqual(want)
      expect(all.slice(from, from + want.length).every((c) => c.grouped && !c.required)).toBe(true)
      expect(all.slice(from + want.length).map((c) => c.name)).toEqual(['consent'])
      const before = all
        .slice(0, from)
        .filter((c) => !c.required)
        .map((c) => c.name)
      // Part of a question that is asked: the phone's country and whom to see always hold an
      // answer, and the age is needed for a child. (cr-11-T121) "Remember my country" is a tick
      // beside that country.
      expect(before).toEqual(['tel_country', 'remember_country', id === 'booking' ? 'age' : 'whom'])
      const group = form.locator('details.optgroup')
      await expect(group).toHaveCount(1)
      await expect(group).not.toHaveAttribute('open')
      // The list of weeks (cr-11-T120) is the only other thing that opens.
      await expect(form.locator('details:not(.weeks)')).toHaveCount(1)
    })
  }

for (const lang of ['fa', 'en'] as const)
  test(`BA-138: sign-up and the abroad form ask for what they need first (${lang})`, async ({
    page,
  }) => {
    for (const [path, sel, tail] of [
      [
        at(lang, 'portal-signup'),
        'form[action$="/sign-up/"]',
        ['tel', 'remember_country', 'email'],
      ],
      [
        `${baseUrl('sample')}${lang === 'fa' ? '' : '/en'}/abroad/`,
        '[data-form-region="abroad"]',
        ['tel', 'remember_country'],
      ],
    ] as const) {
      await page.goto(path)
      const names = (await order(page.locator(sel).first())).map((c) => c.name)
      const english = lang === 'fa' ? ['first_en', 'last_en'] : []
      const note = sel.includes('abroad') ? ['note'] : []
      expect(names.slice(-1 - note.length - english.length - tail.length)).toEqual([
        ...tail,
        ...english,
        ...note,
        'consent',
      ])
    }
  })

for (const script of [true, false])
  for (const lang of LANGS)
    test(`DS-160: the group opens by keyboard and says it is open; its line is 44 px or more (${lang}, script ${script ? 'on' : 'off'})`, async ({
      browser,
    }) => {
      const context = await browser.newContext({
        javaScriptEnabled: script,
        viewport: { width: 360, height: 640 },
      })
      const page = await context.newPage()
      for (const id of lang === 'fa' || lang === 'en' ? ['booking', 'request'] : ['booking']) {
        await page.goto(at(lang, id))
        if (id === 'booking' && script) await details(page)
        const words =
          id === 'booking'
            ? dict(lang).forms.booking.group
            : coreDict(lang === 'en' ? 'en' : 'fa').forms.request.group
        const line = page.locator('.optgroup > summary')
        await expect(line).toHaveText(words.join(''))
        expect((await line.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(44)
        const inside = page.locator('.optgroup__in')
        await expect(inside).toBeHidden()
        await line.focus()
        await page.keyboard.press('Shift+Tab')
        await page.keyboard.press('Tab')
        await expect(line).toBeFocused()
        await expect(line).toHaveCSS('outline-style', 'solid')
        await page.keyboard.press('Enter')
        await expect(inside).toBeVisible()
        await expect(page.locator('details.optgroup')).toHaveAttribute('open')
        // R92: with the script the referring name waits for its answer; without it, it is there
        const ref = page.locator('[data-ref]')
        if ((await ref.count()) > 0) await expect(ref).toBeVisible({ visible: !script })
        await page.keyboard.press('Tab')
        expect(await inside.evaluate((el) => el.contains(document.activeElement))).toBe(true)
      }
      await context.close()
    })

for (const lang of LANGS)
  test(`DS-160: at 360 px with the group closed the send button is within three screens of 640 px (${lang})`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 360, height: 640 })
    for (const [id, first] of [
      ['booking', '#b-first'],
      ['request', '#r-first'],
    ] as const) {
      if (id === 'request' && lang !== 'fa' && lang !== 'en') continue
      await page.goto(at(lang, id))
      if (id === 'booking') await details(page)
      const top = (await page.locator(first).boundingBox())?.y ?? Infinity
      const send = await page
        .locator(`[data-form-region="${id}"] button[type=submit]`)
        .boundingBox()
      expect((send?.y ?? Infinity) + (send?.height ?? 0) - top).toBeLessThanOrEqual(3 * 640)
    }
  })

test('BA-138: an adult books without opening the group', async ({ page }) => {
  await page.goto(at('fa', 'booking'))
  await details(page)
  await fillBooking(page, { first: 'مریم', last: 'نمونه', tel: '09120000001' })
  await expect(page.locator('details.optgroup')).not.toHaveAttribute('open')
  let body = ''
  await page.route('**/booking/', (route) => {
    body = route.request().postData() ?? ''
    return route.fulfill({ status: 500, body: '' })
  })
  await page.locator('#details button[type=submit]').click()
  await expect.poll(() => body).toContain('consent=on')
  expect(new URLSearchParams(body).get('email')).toBe('')
})

for (const script of [true, false])
  test(`BA-138: a wrong email inside comes back with the group open and the message beside the field (script ${script ? 'on' : 'off'})`, async ({
    browser,
  }) => {
    const context = await browser.newContext({ javaScriptEnabled: script })
    const page = await context.newPage()
    for (const [id, field] of [
      ['booking-optional-error', '#b-email'],
      ['request-optional-error', '#r-email'],
    ] as const) {
      await page.goto(at('fa', id))
      const input = page.locator(field)
      await expect(input).toBeVisible()
      await expect(input).toHaveAttribute('aria-invalid', 'true')
      await expect(page.locator(`${field}-e`)).toBeVisible()
      // The summary's link leads to it, also when the reader has closed the group.
      await page.locator('.optgroup > summary').click()
      await page.locator(`.errsum a[href="${field}"]`).click()
      await expect(input).toBeInViewport()
    }
    await context.close()
  })

test('BA-138: a remembered patient number stands in the open group, and the page still opens on the times', async ({
  page,
}) => {
  for (const lang of ['fa', 'en'] as const) {
    await page.goto(at(lang, 'booking-remembered'))
    await expect(page.locator('#time')).toBeVisible()
    await expect(page.locator('#details')).toBeHidden()
    await details(page)
    await expect(page.locator('#b-patient_no')).toHaveValue('1000014')
    await expect(page.locator('#b-patient_no')).toBeVisible()
  }
})

test('a group opened before the script came keeps the page as it was: one long form', async ({
  page,
}) => {
  let release = (): void => undefined
  const wait = new Promise<void>((r) => (release = r))
  await page.route('**/*.js', async (route) => {
    await wait
    await route.continue()
  })
  await page.goto(at('fa', 'booking'), { waitUntil: 'commit' })
  const group = page.locator('details.optgroup')
  await group.locator('summary').click()
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur())
  release()
  await page.waitForLoadState('load')
  await expect(page.locator('#time')).toBeVisible()
  await expect(group).toBeVisible()
  await expect(group).toHaveAttribute('open')
})
