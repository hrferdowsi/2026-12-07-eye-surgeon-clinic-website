// (cr-11-T89; BA-125 to BA-130, DS-145, R70) The look-up at check-in, in a browser: by keyboard, with
// the likely records above it, without script, and at 320 px with text at 200%.
import { expect, test } from '@playwright/test'
import { portalDict } from '../dist/i18n/portal.js'
import { suggestStates } from '../dist/fixtures/combo.js'
import { staffEn, staffFa } from '../dist/i18n/staff.js'
import { LANGS, openLookUp, plang, posts, suggests, type L } from './support/look-up.js'
import { axe, reachingPast, type Problems } from './support/page-check.js'

const TYPED = { fa: 'نمونه', en: 'nemou' }
const state = (lang: L, id: string) => {
  const vm = suggestStates(lang)[id]
  if (vm === undefined) throw new Error(id)
  return vm
}

for (const lang of LANGS) {
  const w = portalDict(lang).combo
  const v = (lang === 'fa' ? staffFa : staffEn).visit

  test(`cr-11-T89, BA-125 (${lang}): a choice by keyboard fills the field and checks nobody in; "change" gives the field back; the button sends that patient`, async ({
    page,
  }) => {
    const asked = await suggests(page, state(lang, 'results'))
    const sent = await posts(page, '**/staff/bookings/*/link/')
    await openLookUp(page, lang, 'link')
    const field = page.getByRole('combobox', { name: w.pick.label, exact: true })
    const list = page.getByRole('listbox', { name: w.list.patients })
    await expect(field).toHaveValue('سارا نادری')
    await field.fill(TYPED[lang])
    await expect(list.getByRole('option')).toHaveCount(3)
    expect(asked[0]?.get('place')).toBe('check_in')
    await expect(field).toHaveAttribute('aria-expanded', 'true')
    const form = page.getByRole('search')
    const use = form.getByRole('button', { name: v.thisOne })
    await expect(use).toBeHidden()
    await page.keyboard.press('ArrowDown')
    await expect(field).toHaveAttribute('aria-activedescendant', 'ci-q-o1')
    await expect(field).toBeFocused()
    await page.keyboard.press('Enter')
    const change = form.getByRole('button', { name: w.changeName })
    await expect(change).toBeFocused()
    await expect(form.getByRole('group', { name: w.pick.label })).toContainText(
      lang === 'fa' ? '۲۰۰۰۰۱۱' : '2000011',
    )
    expect(sent).toHaveLength(0)
    await page.keyboard.press('Enter')
    await expect(field).toBeFocused()
    await expect(field).toHaveValue('')
    await expect(use).toBeHidden()
    await field.fill(TYPED[lang])
    await list.getByRole('option').first().click()
    await expect(change).toBeFocused()
    await page.keyboard.press('Tab')
    await expect(use).toBeFocused()
    await page.keyboard.press('Enter')
    await expect.poll(() => sent.length).toBe(1)
    expect([...(sent[0] ?? [])].filter(([k]) => k !== 'csrf')).toEqual([
      ['q', ''],
      ['patient', '11'],
    ])
  })

  test(`cr-11-T89, BA-125, BA-126 (${lang}): Enter with nothing marked searches; nobody found offers a new record, whose name goes by POST`, async ({
    page,
  }) => {
    await suggests(page, state(lang, 'create'))
    const searched = await posts(page, '**/staff/bookings/*/link/')
    const started = await posts(page, '**/staff/bookings/*/new-patient/')
    await openLookUp(page, lang, 'link')
    const field = page.getByRole('combobox', { name: w.pick.label, exact: true })
    await field.fill(TYPED[lang])
    await expect(page.getByRole('option', { name: w.offer.create })).toBeVisible()
    await page.keyboard.press('Enter')
    await expect.poll(() => searched.length).toBe(1)
    expect(searched[0]?.get('q')).toBe(TYPED[lang])
    expect(searched[0]?.has('patient')).toBe(false)
    expect(searched[0]?.has('start')).toBe(false)
    await page.keyboard.press('ArrowDown')
    await page.keyboard.press('Enter')
    await expect.poll(() => started.length).toBe(1)
    expect(started[0]?.get('q')).toBe(TYPED[lang])
    expect(started[0]?.get('start')).toBe('on')
    expect(page.url()).toContain(`${plang(lang)}/_gallery/link/`)
  })

  test(`cr-11-T89, BA-130 (${lang}): without script the field and its button search, and each record found has its own button`, async ({
    browser,
  }) => {
    const context = await browser.newContext({ javaScriptEnabled: false, serviceWorkers: 'block' })
    const page = await context.newPage()
    const sent = await posts(page, '**/staff/bookings/*/link/')
    await page.goto(`${process.env.E2E_SAMPLE ?? ''}${plang(lang)}/_gallery/link-results/`)
    const field = page.getByRole('textbox', { name: w.pick.label, exact: true })
    await field.fill(TYPED[lang])
    await field.press('Enter')
    await expect.poll(() => sent.length).toBe(1)
    expect([...(sent[0] ?? [])].filter(([k]) => k !== 'csrf')).toEqual([['q', TYPED[lang]]])
    await page
      .getByRole('region', { name: v.results })
      .getByRole('button', { name: v.thisOne })
      .first()
      .click()
    await expect.poll(() => sent.length).toBe(2)
    expect(sent[1]?.get('patient')).toMatch(/^\d+$/)
    const started = await posts(page, '**/staff/bookings/*/new-patient/')
    await page.getByRole('button', { name: v.create, exact: true }).click()
    await expect.poll(() => started.length).toBe(1)
    expect([...(started[0] ?? [])].filter(([k]) => k !== 'csrf')).toEqual([['start', 'on']])
    await context.close()
  })

  test(`cr-11-T89, BA-129 (${lang}): the list is as wide as the field, over what follows, and nothing scrolls sideways; axe with it open, a person chosen and nobody found`, async ({
    page,
  }) => {
    test.setTimeout(240_000)
    const problems: Problems = []
    await suggests(page, state(lang, 'more'))
    for (const [width, text] of [
      [320, '100%'],
      [320, '200%'],
      [360, '100%'],
      [1280, '100%'],
    ] as const) {
      await page.setViewportSize({ width, height: 700 })
      await openLookUp(page, lang, 'link')
      await page.evaluate((t) => (document.documentElement.style.fontSize = t), text)
      const field = page.getByRole('combobox', { name: w.pick.label, exact: true })
      const next = page.locator('#ci-n')
      const before = await next.evaluate((el) => el.getBoundingClientRect().top + scrollY)
      await field.fill(TYPED[lang])
      await expect(page.getByRole('option')).toHaveCount(8)
      expect(await next.evaluate((el) => el.getBoundingClientRect().top + scrollY)).toBe(before)
      const box = await field.boundingBox()
      const pop = await page.locator('.combo__pop').boundingBox()
      expect(Math.abs((pop?.width ?? 0) - (box?.width ?? 1))).toBeLessThanOrEqual(1)
      expect(await reachingPast(page)).toEqual([])
      if (text === '100%' && width !== 360)
        await axe(page, `${lang} ${String(width)} open`, problems)
      await page.getByRole('option').first().click()
      expect(await reachingPast(page)).toEqual([])
      if (width === 360) await axe(page, `${lang} chosen`, problems)
    }
    await page.unrouteAll()
    await suggests(page, state(lang, 'create'))
    await openLookUp(page, lang, 'link')
    await page.getByRole('combobox', { name: w.pick.label, exact: true }).fill(TYPED[lang])
    await expect(page.getByRole('option')).toHaveCount(1)
    await axe(page, `${lang} none`, problems)
    expect(problems).toEqual([])
  })
}
