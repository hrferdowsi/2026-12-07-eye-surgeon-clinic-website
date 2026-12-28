// cr-11-T16 (DS-100, MK-52, BA-91, BA-92, R2b) in a browser: the two name fields of every form that
// asks for a name, the closed English spelling on the Persian forms, with the script and without
// it; and what each form really sends, read with the contract's own reader (the backend is built
// at the same time).
import { personName, type Lang } from '@clinic/shared'
import { expect, test, type Page } from '@playwright/test'
import { dict } from '../dist/i18n/index.js'
import { baseUrl } from './support/env.js'
import { fillName } from './support/fill.js'

const LANGS = ['fa', 'en', 'ar', 'tg'] as const
const at = (lang: Lang) => `${baseUrl('sample')}${lang === 'fa' ? '' : `/${lang}`}`
/** The forms with a name: the page, the prefix of its ids and the form's selector. */
const FORMS = [
  ['booking', '/_gallery/booking/', 'b', 'form.booking', LANGS],
  ['request', '/_gallery/request/', 'r', '[data-form-region="request"]', ['fa', 'en']],
  ['abroad', '/abroad/', 'a', '[data-form-region="abroad"]', LANGS],
  ['signup', '/_gallery/portal-signup/', 'u', 'form[action$="/sign-up/"]', ['fa', 'en']],
] as const

async function open(page: Page, lang: Lang, path: string): Promise<void> {
  await page.goto(`${at(lang)}${path}`)
  if (path.includes('booking')) {
    await page.locator('label.slot').first().click()
    const next = page.locator('[data-continue]')
    if (await next.isVisible()) await next.click()
  }
}

/** What the browser would post: the form's own entries, as they stand. */
const entries = (page: Page, form: string) =>
  page
    .locator(form)
    .first()
    .evaluate((f) => {
      const el = f.closest('form') ?? f.querySelector('form') ?? f
      return Object.fromEntries(
        [...new FormData(el as HTMLFormElement)].map(([k, v]) => [
          k,
          typeof v === 'string' ? v : '',
        ]),
      )
    })

for (const [name, path, prefix, form, langs] of FORMS)
  for (const lang of langs)
    test(`DS-100, MK-52: ${name} asks for a first and a last name with their autofill names, 44 px high (${lang})`, async ({
      page,
    }) => {
      await open(page, lang, path)
      const t = dict(lang).forms.person
      for (const [field, fill, label] of [
        ['first', 'given-name', t[name === 'signup' ? 'own' : 'patient'][0]],
        ['last', 'family-name', t[name === 'signup' ? 'own' : 'patient'][1]],
      ] as const) {
        const input = page.locator(`#${prefix}-${field}`)
        await expect(input).toHaveAttribute('autocomplete', fill)
        await expect(input).toHaveAccessibleName(label)
        expect((await input.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(44)
        // MK-52: the Tajik forms say before typing which letters are read, on both fields.
        if (t.hint !== undefined) await expect(input).toHaveAccessibleDescription(t.hint)
      }
      await fillName(page, prefix, { first: ' Sara', last: 'van der Berg' })
      const sent = await entries(page, form)
      expect(sent.name).toBeUndefined()
      expect(personName(sent.first ?? '')).toEqual({ ok: true, value: 'Sara', script: 'latin' })
      expect(personName(sent.last ?? '')).toMatchObject({ ok: true, value: 'van der Berg' })
      await expect(page.locator(form).first().locator('[data-english]')).toHaveCount(
        lang === 'fa' ? 1 : 0,
      )
    })

for (const script of [true, false])
  for (const [name, path, prefix, form] of FORMS)
    test(`BA-92: the Persian ${name} form has the English spelling behind one closed control, by keyboard (script ${script ? 'on' : 'off'})`, async ({
      browser,
    }) => {
      const context = await browser.newContext({ javaScriptEnabled: script })
      const page = await context.newPage()
      if (script) await open(page, 'fa', path)
      else await page.goto(`${at('fa')}${path}`)
      // (cr-11-T119) in the booking and the call request it stands in the one optional group
      const grouped = name === 'booking' || name === 'request'
      const control = page
        .locator(form)
        .first()
        .locator(grouped ? '.optgroup > summary' : '.addname > summary')
      const offer = page.locator(form).first().locator('[data-english]')
      const first = page.locator(`#${prefix}-first_en`)
      const last = page.locator(`#${prefix}-last_en`)
      await expect(first).toBeHidden()
      if (!grouped) await expect(control).toHaveText('افزودن نام به انگلیسی (اختیاری)')
      expect((await control.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(44)
      await control.focus()
      await page.keyboard.press('Enter')
      await expect(first).toBeVisible()
      if (!grouped) {
        await page.keyboard.press('Tab')
        await expect(first).toBeFocused()
      }
      await expect(first).toHaveAttribute('lang', 'en')
      await expect(first).toHaveAccessibleName('نام به انگلیسی')
      await expect(last).toHaveAccessibleName('نام خانوادگی به انگلیسی')
      await expect(last).toHaveAccessibleDescription(
        'اگر گذرنامه دارید، مثل گذرنامه بنویسید. اگر ندارید، خالی بگذارید.',
      )
      expect(await last.evaluate((i) => (i as HTMLInputElement).required)).toBe(false)
      if (!script) return context.close()

      await first.fill('Maryam')
      await last.fill('Nemuneh')
      const sent = await entries(page, form)
      for (const k of ['first_en', 'last_en'])
        expect(personName(sent[k] ?? '')).toMatchObject({ ok: true, script: 'latin' })
      // Typed in Latin letters the offer goes; an English spelling already written stays.
      await page.locator(`#${prefix}-first`).fill('Maryam')
      await expect(offer).toBeVisible()
      await first.fill('')
      await last.fill('')
      await page.locator(`#${prefix}-first`).fill('Marya')
      await expect(offer).toBeHidden()
      await page.locator(`#${prefix}-first`).fill('مریم')
      await page.locator(`#${prefix}-last`).fill('')
      await expect(offer).toBeVisible()
      return context.close()
    })
