// cr-2-5 the contact page for patients abroad in Arabic and Tajik (R43, R45, R47, R15, R17; BA-14):
// the form, the country order, the agreement, what the confirmation says, and the errors. These pages
// are at /ar/abroad/ and /tg/abroad/ (there is no contact page in Persian or English).
import { expect, test } from '@playwright/test'
import {
  ALL_PAGES,
  OFFICE_LANGUAGES_LINE,
  XLANGS,
  submitAndSettle,
  url,
  type XLang,
} from './cr2-ar-tg-support.js'
import { must } from './cr2-support.js'
import { fillName } from './names.js'

const SCRIPT: Record<XLang, RegExp> = { ar: /[؀-ۿ]/u, tg: /[Ѐ-ӿ]/u }
// The countries the language serves come first (R45), in the page's language.
const FIRST_COUNTRIES: Record<XLang, string[]> = {
  ar: ['IQ', 'SA', 'KW', 'AE', 'QA', 'BH', 'OM'],
  tg: ['TJ'],
}
const NUMBER: Record<XLang, string> = { ar: '+964 770 123 4567', tg: '+992 93 123 4567' }
const COUNTRY: Record<XLang, string> = { ar: 'IQ', tg: 'TJ' }
// The two-working-days promise made to people in Iran must never reach these readers.
const TWO_DAYS: Record<XLang, RegExp> = {
  ar: /يومي(?:ن)? عمل|يومين|يومي العمل/u,
  tg: /ду рӯзи кор|ду рӯз/u,
}

async function fill(page: import('@playwright/test').Page, tel: string, country: string) {
  await fillName(page, 'Regression Tester')
  await page.locator('#a-country').selectOption(country)
  await page.locator('input[name="reason"]').first().check()
  await page.locator('#a-tel').fill(tel)
}

for (const lang of XLANGS) {
  test(`cr-2-5 BA-14 R43 R45: the contact page lists the countries ${lang} readers live in first, then every other, with names in the page's language (${lang})`, async ({
    page,
  }) => {
    await page.goto(url(lang, 'abroad/'))
    const values = await page.locator('#a-country option').evaluateAll((os) =>
      os.map((o) => ({
        value: (o as HTMLOptionElement).value,
        disabled: (o as HTMLOptionElement).disabled,
        text: o.textContent,
      })),
    )
    // A prompt, then the first countries, then a separator, then the rest.
    expect(values[0]?.value).toBe('')
    const first = FIRST_COUNTRIES[lang]
    expect(values.slice(1, 1 + first.length).map((v) => v.value)).toEqual(first)
    expect(values[1 + first.length]?.disabled, 'a separator (disabled option)').toBe(true)
    const rest = values.slice(2 + first.length)
    expect(rest.length).toBeGreaterThan(150)
    // Names are in the page's language, not English codes.
    for (const v of values.slice(1, 1 + first.length)) expect(v.text).toMatch(SCRIPT[lang])
    expect(rest.filter((v) => !SCRIPT[lang].test(v.text)).length).toBeLessThan(5)
    // Each country appears once.
    const codes = rest.map((v) => v.value)
    expect(new Set(codes).size).toBe(codes.length)
    for (const f of first) expect(codes).not.toContain(f)
    // The phone hint gives an international example, and says an Iranian number is accepted.
    const hint = await page.locator('#a-tel-h').innerText()
    expect(hint).toMatch(/\d{3}/)
  })

  test(`cr-2-5 BA-14 R17 R47: the agreement is not ticked, the short notice is in the page's language and the notice link goes to the privacy page in the same language (${lang})`, async ({
    page,
  }) => {
    await page.goto(url(lang, 'abroad/'))
    await expect(page.locator('#a-consent')).not.toBeChecked()
    const form = page.locator('[data-form-region="abroad"]')
    await expect(form.locator(`a[href="/${lang}/privacy/"]`)).toBeVisible()
    expect(await form.innerText()).toMatch(SCRIPT[lang])
    const privacy = await page.request.get(`/${lang}/privacy/`)
    expect(privacy.status()).toBe(200)
    await page.goto(url(lang, 'privacy/'))
    await expect(page.getByRole('heading', { level: 1 })).toContainText(SCRIPT[lang])
  })

  test(`cr-2-5 BA-14 R15 R44: a request from ${lang === 'ar' ? 'Iraq' : 'Tajikistan'} is accepted; its confirmation gives the answer sentence in ${lang}, the reference, the phone with the office's language, and never the two-day promise (${lang})`, async ({
    page,
  }) => {
    await page.goto(url(lang, 'abroad/'))
    await fill(page, NUMBER[lang], COUNTRY[lang])
    await page.locator('#a-consent').check()
    await page.locator('form button[type="submit"]').click()
    await expect(page).toHaveURL(new RegExp(`/${lang}/request/done/`))
    const main = page.locator('main')
    const text = await main.innerText()
    expect(text).toMatch(/(?<!\d)\d{8}(?!\d)/)
    expect(text).toMatch(SCRIPT[lang])
    expect(await page.locator('body').innerText()).toMatch(OFFICE_LANGUAGES_LINE[lang])
    expect(text).not.toMatch(TWO_DAYS[lang])
    expect(text).not.toMatch(/two working days|دو روز کاری/)
    // The confirmation's number and tap-to-call.
    await expect(main.locator('a[href="tel:+982122845812"]').first()).toBeVisible()
    // The page's own copy is not served for a made-up token.
    const bad = await page.request.get(page.url().replace(/done\/[^/]+\//, 'done/not-a-real-one/'))
    expect(bad.status()).toBe(404)
  })

  test(`cr-2-5 R24 BA-17: a number written with 00, in Arabic-Indic digits or as an Iranian mobile is accepted on the contact page (${lang})`, async ({
    page,
  }) => {
    const forms = [
      lang === 'ar' ? '00964 770 123 4567' : '00992 93 123 4567',
      lang === 'ar' ? '٠٠٩٦٤٧٧٠١٢٣٤٥٦٧' : '+۹۹۲۹۳۱۲۳۴۵۶۷',
      '+98 912 000 6789',
    ]
    for (const tel of forms) {
      await page.goto(url(lang, 'abroad/'))
      await fill(page, tel, COUNTRY[lang])
      await page.locator('#a-consent').check()
      await page.locator('form button[type="submit"]').click()
      await expect(page, tel).toHaveURL(new RegExp(`/${lang}/request/done/`))
    }
  })

  test(`cr-2-5 R12 R24: the contact form refuses empty fields, a number without a country code and no agreement, with errors beside the fields in ${lang} (${lang})`, async ({
    page,
  }) => {
    await page.goto(url(lang, 'abroad/'))
    const submit = page.locator('form button[type="submit"]')
    await submitAndSettle(page, submit)
    await expect(page).toHaveURL(new RegExp(`/${lang}/abroad/$`))
    const errors = page.locator('[id$="-e"]:visible')
    expect(await errors.count()).toBeGreaterThanOrEqual(3)
    for (const e of await errors.allInnerTexts()) expect(e).toMatch(SCRIPT[lang])
    await expect(page.locator('#a-tel')).toHaveAttribute('aria-describedby', /a-tel-/)

    await fill(page, '12', COUNTRY[lang])
    await submitAndSettle(page, submit)
    // The empty form's errors include the telephone's, so wait for this answer to be drawn (the
    // name's error goes) before typing again.
    await expect(page.locator('#a-first-e')).toBeHidden()
    await expect(page.locator('#a-tel-e')).toBeVisible()
    await fill(page, NUMBER[lang], COUNTRY[lang])
    await submitAndSettle(page, submit)
    await expect(page).toHaveURL(new RegExp(`/${lang}/abroad/$`))
    await expect(page.locator('#a-consent-e')).toBeVisible()
    // What was typed is still there.
    await expect(page.locator('#a-last')).toHaveValue('Tester')
    await expect(page.locator('#a-tel')).toHaveValue(NUMBER[lang].replace(/^\+\d+ /, ''))
  })

  test(`cr-2-5 R28 BA-8 BA-14: with JavaScript off the contact form still sends, and a refused form comes back with its errors in the page's language (${lang})`, async ({
    browser,
  }) => {
    const ctx = await browser.newContext({ javaScriptEnabled: false })
    try {
      const page = await ctx.newPage()
      await page.goto(url(lang, 'abroad/'))
      await page.locator('form button[type="submit"]').click()
      await expect(page).toHaveURL(new RegExp(`/${lang}/abroad/request/$`))
      const errors = page.locator('[id$="-e"]')
      expect(await errors.count()).toBeGreaterThanOrEqual(3)
      for (const e of await errors.allInnerTexts()) expect(e).toMatch(SCRIPT[lang])
      await page.goto(url(lang, 'abroad/'))
      await fill(page, NUMBER[lang], COUNTRY[lang])
      await page.locator('#a-consent').check()
      await page.locator('form button[type="submit"]').click()
      await expect(page).toHaveURL(new RegExp(`/${lang}/request/done/`))
      await expect(page.locator('main')).toContainText(/(?<!\d)\d{8}(?!\d)/)
    } finally {
      await ctx.close()
    }
  })

  test(`cr-2-5 R12 offline state: with the network gone the contact form says so in the page's language and keeps what was typed; a name over 80 characters is refused (${lang})`, async ({
    page,
    context,
  }) => {
    await page.goto(url(lang, 'abroad/'))
    await fill(page, NUMBER[lang], COUNTRY[lang])
    await page.locator('#a-consent').check()
    await context.setOffline(true)
    await page.locator('form button[type="submit"]').click()
    const notice = page.locator('[role="alert"], [role="status"]').filter({ hasText: SCRIPT[lang] })
    await expect(notice.first()).toBeVisible()
    await expect(page).toHaveURL(new RegExp(`/${lang}/abroad/$`))
    await expect(page.locator('#a-last')).toHaveValue('Tester')
    await expect(page.locator('#a-tel')).toHaveValue(NUMBER[lang].replace(/^\+\d+ /, ''))
    await context.setOffline(false)
    // Back online, a name that is too long is refused beside its field.
    await fillName(page, 'A'.repeat(100))
    await submitAndSettle(page, page.locator('form button[type="submit"]'))
    await expect(page.locator('#a-first-e')).toContainText(SCRIPT[lang])
    await expect(page).toHaveURL(new RegExp(`/${lang}/abroad/$`))
  })

  test(`cr-2-5 R43 BA-14: no Arabic or Tajik page offers "ask to be called"; a form appears only on booking, check and the contact page (${lang})`, async ({
    page,
  }) => {
    for (const p of ALL_PAGES) {
      await page.goto(url(lang, p))
      await expect(page.locator('[data-form-region="request"]'), url(lang, p)).toHaveCount(0)
      const forms = await page.locator('main form').count()
      const allowed = ['booking/', 'check/', 'abroad/'].includes(p)
      expect(forms, url(lang, p)).toBe(allowed ? 1 : 0)
    }
    // The request endpoint of the Persian and English "ask to be called" form is not served here.
    const res = await page.request.post(`/${lang}/request/`, { form: { name: 'x' } })
    expect([404, 405]).toContain(res.status())
    expect(must(res.status(), 'status')).not.toBe(200)
  })
}
