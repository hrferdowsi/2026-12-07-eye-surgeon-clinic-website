// cr-2-5 booking in Arabic and Tajik (cr-2-T7, cr-2-T9): choose a time, give details, the ticket, check
// and cancel, and the errors. Each test books its own day and time, cancels what it booked and leaves
// nothing behind. The suite's clock is 2026-12-12; the office takes visits on Saturday, Monday and
// Wednesday (12, 14 and 16 December).
import { expect, test } from '@playwright/test'
import { PERSIAN_DIGITS, ARABIC_INDIC_DIGITS } from './cr2-ar-tg-support.js'
import {
  ARABIC_MONTHS,
  OFFICE_LANGUAGES_LINE,
  TEHRAN_TIME,
  TAJIK_DECEMBER,
  bookAt,
  cancelShownVisit,
  checkVisit,
  submitAndSettle,
  uniqueDigits,
} from './cr2-ar-tg-support.js'
import { DECEMBER_AR, JALALI_AR, STREET_NAME_AR, WHEN_AR } from './ar.js'
import { must, ownClient } from './cr2-support.js'
import { fillName } from './names.js'

// Monday 14 December, Arabic; Wednesday 16 December, Tajik.
const DAY = { ar: '2026-12-14', tg: '2026-12-16' }
const WHEN = {
  ar: WHEN_AR,
  tg: /Чоршанбе, 16 Декабр 2026,? 16:00 бо вақти Теҳрон/,
}
const JALALI = {
  ar: JALALI_AR,
  tg: /Бо тақвими эронӣ: чоршанбе, 25 Озар 1405/,
}
const PHONE = { ar: '+964', tg: '+992' }
// The operator before seven digits: a Tajik number has nine digits (BA-140).
const OPERATOR = { ar: '770', tg: '93' }

for (const lang of ['ar', 'tg'] as const) {
  test(`cr-2-5 BA-13 R42 BA-17: a time booked in ${lang} shows the Gregorian date with the weekday and month in the page's language, the time in Latin digits with the Tehran-time label and the Jalali date; check finds it by +, by 00 and by other digits; cancel frees the time`, async ({
    page,
  }) => {
    await ownClient(page)
    const digits = uniqueDigits()
    const phone = `${PHONE[lang]} ${OPERATOR[lang]} ${digits.slice(0, 3)} ${digits.slice(3)}`
    const { reference, doneUrl } = await bookAt(page, lang, {
      day: DAY[lang],
      time: '16:00',
      phone,
    })
    const main = page.locator('main')
    await expect(main).toContainText(WHEN[lang])
    await expect(main).toContainText(JALALI[lang])
    const text = await main.innerText()
    expect(text).toContain(TEHRAN_TIME[lang])
    expect(text).toMatch(OFFICE_LANGUAGES_LINE[lang])
    expect(text).not.toMatch(PERSIAN_DIGITS)
    expect(text).not.toMatch(ARABIC_INDIC_DIGITS)
    if (lang === 'ar') expect(ARABIC_MONTHS).toContain(DECEMBER_AR)
    else expect(text).toContain(TAJIK_DECEMBER)
    // The address once, in the body; the footer carries only the link (cr-2-4a, R22).
    await expect(page.getByRole('contentinfo')).not.toContainText(
      lang === 'ar' ? STREET_NAME_AR : 'Шариатӣ',
    )
    await expect(main).toContainText(lang === 'ar' ? STREET_NAME_AR : 'Шариатӣ')
    // The reference is eight Latin digits.
    expect(reference).toMatch(/^\d{8}$/)
    // BA-11: the reference and the phone number read left to right, whatever the page's direction.
    const directions = await page.evaluate(() => {
      const out: string[] = []
      const w = document.createTreeWalker(
        document.querySelector('main') as Node,
        NodeFilter.SHOW_TEXT,
      )
      while (w.nextNode()) {
        const n = w.currentNode
        const holder = n.parentElement
        if (holder && /^\+?\d[\d ]{6,}\d$/.test((n.textContent ?? '').trim()))
          out.push(`${(n.textContent ?? '').trim()}:${getComputedStyle(holder).direction}`)
      }
      return out
    })
    expect(directions.length, 'the reference and the number were found').toBeGreaterThanOrEqual(2)
    for (const d of directions) expect(d, 'direction').toMatch(/:ltr$/)

    // The calendar file: the visit at 16:00 Tehran time.
    const ics = await page.request.get(
      must(await main.locator('a[href$="visit.ics"]').getAttribute('href'), 'calendar link'),
    )
    expect(ics.status()).toBe(200)
    expect(ics.headers()['content-type']).toContain('text/calendar')
    expect(await ics.text()).toMatch(/DTSTART[^:]*:20261(?:214|216)T(?:160000|123000Z)/)

    // The same number in three spellings: with +, with 00, and (Arabic) in Arabic-Indic digits.
    const tail = `${OPERATOR[lang]} ${digits.slice(0, 3)} ${digits.slice(3)}`
    const forms = [
      `00${PHONE[lang].slice(1)} ${tail}`,
      ...(lang === 'ar'
        ? [phone.replace(/\d/g, (d) => String.fromCharCode(0x0660 + Number(d)))]
        : []),
    ]
    for (const f of forms) {
      await checkVisit(page, lang, reference, f)
      await expect(page.locator('main'), f).toContainText(WHEN[lang])
    }
    // A different number does not show it.
    await checkVisit(page, lang, reference, `${PHONE[lang]} 700 000 0000`)
    await expect(page.locator('main')).not.toContainText(WHEN[lang])
    await expect(page.locator('#c-ref')).toBeVisible()

    // Cancel through the page; the time is offered again.
    await checkVisit(page, lang, reference, phone)
    await cancelShownVisit(page)
    await expect(page.locator('main')).not.toContainText(/booked|محجوز|сабт шудааст/i)
    await page.goto(`/${lang}/booking/`)
    await expect(
      page.locator(`[data-form-region="booking"] input[value="${DAY[lang]}T16:00"]`),
    ).toBeEnabled()
    // The ticket address stays readable only with its secret link; an invented one is not found.
    const bad = await page.request.get(doneUrl.replace(/done\/[^/]+\//, 'done/not-a-real-ticket/'))
    expect(bad.status()).toBe(404)
  })

  test(`cr-2-5 R22 BA-17: a number outside Iran gets the ticket without the call-to-change sentence an Iranian number gets (${lang})`, async ({
    page,
  }) => {
    // The lookups below must not share the wrong-try limit of every other test on this address.
    await ownClient(page)
    const iranPhone = `0912 345 ${uniqueDigits().slice(0, 4)}`
    const iran = await bookAt(page, lang, { day: DAY[lang], time: '16:15', phone: iranPhone })
    const iranText = await page.locator('main').innerText()
    await checkVisit(page, lang, iran.reference, iranPhone)
    await cancelShownVisit(page)
    const digits = uniqueDigits()
    const foreign = await bookAt(page, lang, {
      day: DAY[lang],
      time: '16:30',
      // 00 for the country code is read as +.
      phone: `00968 9${digits.slice(0, 3)} ${digits.slice(3)}`,
    })
    const foreignText = await page.locator('main').innerText()
    const strip = (t: string) => t.replace(/\d/g, '#')
    expect(strip(foreignText)).not.toEqual(strip(iranText))
    expect(foreignText).toContain(TEHRAN_TIME[lang])
    for (const [ref, phone] of [
      [foreign.reference, `+968 9${digits.slice(0, 3)} ${digits.slice(3)}`],
    ] as const) {
      await checkVisit(page, lang, ref, phone)
      await cancelShownVisit(page)
    }
  })

  test(`cr-2-5 R43 BA-14: the booking page offers the contact page and no "ask to be called" form, with and without JavaScript (${lang})`, async ({
    page,
    browser,
  }) => {
    await page.goto(`/${lang}/booking/`)
    await expect(page.locator('[data-form-region="request"]')).toHaveCount(0)
    await expect(page.locator('form')).toHaveCount(1)
    await expect(page.locator('main a[href^="/' + lang + '/abroad/"]').first()).toBeVisible()
    const ctx = await browser.newContext({ javaScriptEnabled: false })
    try {
      const nojs = await ctx.newPage()
      await nojs.goto(`/${lang}/booking/`)
      await expect(nojs.getByRole('heading', { level: 1 })).toBeVisible()
      await expect(nojs.locator('main a[href="tel:+982122845812"]:visible').first()).toBeVisible()
      await expect(nojs.locator('main a[href^="/' + lang + '/abroad/"]').first()).toBeVisible()
      await expect(nojs.locator('main')).toContainText('16:00')
      await expect(nojs.locator('[data-form-region="request"]')).toHaveCount(0)
    } finally {
      await ctx.close()
    }
  })

  test(`cr-2-5 R12 R24: empty, wrong-number and no-consent submissions stay on the form with errors in the page's language, beside the fields (${lang})`, async ({
    page,
  }) => {
    await page.goto(`/${lang}/booking/`)
    await page
      .locator(`[data-form-region="booking"] label.slot:has(input[value="${DAY[lang]}T16:45"])`)
      .click()
    const next = page.locator('[data-continue]')
    if (await next.isVisible()) await next.click()
    const submit = page.locator('[data-form-region="booking"] button[type="submit"]')
    await submitAndSettle(page, submit)
    await expect(page).toHaveURL(new RegExp(`/${lang}/booking/$`))
    const errors = page.locator('[id$="-e"]:visible')
    await expect(errors.first()).toBeVisible()
    expect(await errors.count()).toBeGreaterThanOrEqual(4)
    const script = lang === 'ar' ? /[؀-ۿ]/u : /[Ѐ-ӿ]/u
    for (const e of await errors.allInnerTexts()) expect(e).toMatch(script)
    await expect(page.locator('#b-tel')).toHaveAttribute('aria-describedby', /b-tel-e/)

    await fillName(page, 'Regression Tester')
    await page.locator('#b-tel').fill('12345')
    await page.locator('#details input[name="child"][value="no"]').check()
    await page.locator('#details input[name="reason"]').first().check()
    await submitAndSettle(page, submit)
    await expect(page.locator('#b-tel-e')).toBeVisible()
    await expect(page.locator('#b-tel-e')).toContainText(script)
    // A valid number, still no agreement: the consent error remains and nothing is booked.
    await page.locator('#b-tel').fill('+968 9123 4567')
    await submitAndSettle(page, submit)
    await expect(page).toHaveURL(new RegExp(`/${lang}/booking/$`))
    await expect(page.locator('#b-consent-e')).toBeVisible()
    await expect(page.locator('#b-consent')).not.toBeChecked()
  })

  test(`cr-2-5 R12 offline state: with the network gone the booking form says so in the page's language, keeps what was typed, and books once the network is back (${lang})`, async ({
    page,
    context,
  }) => {
    const digits = uniqueDigits()
    const phone = `${PHONE[lang]} ${OPERATOR[lang]} ${digits.slice(0, 3)} ${digits.slice(3)}`
    await page.goto(`/${lang}/booking/`)
    await page
      .locator(`[data-form-region="booking"] label.slot:has(input[value="${DAY[lang]}T17:15"])`)
      .click()
    const next = page.locator('[data-continue]')
    if (await next.isVisible()) await next.click()
    await fillName(page, 'Regression Tester')
    await page.locator('#b-tel').fill(phone)
    await page.locator('#details input[name="child"][value="no"]').check()
    await page.locator('#details input[name="reason"]').first().check()
    await page.locator('#b-consent').check()
    const submit = page.locator('[data-form-region="booking"] button[type="submit"]')
    await context.setOffline(true)
    await submit.click()
    const script = lang === 'ar' ? /[\u0600-\u06ff]/u : /[\u0400-\u04ff]/u
    await expect(
      page.locator('[role="alert"], [role="status"]').filter({ hasText: script }).first(),
    ).toBeVisible()
    await expect(page).toHaveURL(new RegExp(`/${lang}/booking/$`))
    await expect(page.locator('#b-tel')).toHaveValue(phone.replace(/^\+\d+ /, ''))
    await context.setOffline(false)
    await submit.click()
    await expect(page).toHaveURL(new RegExp(`/${lang}/booking/done/`))
    const reference = must(
      /(?<!\d)(\d{4})(\d{4})(?!\d)/.exec(await page.locator('main').innerText()),
      'reference',
    )
      .slice(1, 3)
      .join('')
    await checkVisit(page, lang, reference, phone)
    await cancelShownVisit(page)
  })

  test(`cr-2-5 R12: two visitors who choose the same time: the second is told it is taken, in the page's language (${lang})`, async ({
    page,
    browser,
  }) => {
    const digits = uniqueDigits()
    const phone = `${PHONE[lang]} ${OPERATOR[lang]} ${digits.slice(0, 3)} ${digits.slice(3)}`
    // The second visitor opens the booking page before the first books.
    const ctx = await browser.newContext()
    try {
      const other = await ctx.newPage()
      await other.goto(`/${lang}/booking/`)
      await other
        .locator(`[data-form-region="booking"] label.slot:has(input[value="${DAY[lang]}T17:00"])`)
        .click()
      const first = await bookAt(page, lang, { day: DAY[lang], time: '17:00', phone })
      const next = other.locator('[data-continue]')
      if (await next.isVisible()) await next.click()
      await fillName(other, 'Second Visitor')
      await other
        .locator('#b-tel')
        .fill(`${PHONE[lang]} 771 ${digits.slice(0, 3)} ${digits.slice(3)}`)
      await other.locator('#details input[name="child"][value="no"]').check()
      await other.locator('#details input[name="reason"]').first().check()
      await other.locator('#b-consent').check()
      await other.locator('[data-form-region="booking"] button[type="submit"]').click()
      await expect(other).not.toHaveURL(/done/)
      await expect(other).toHaveURL(new RegExp(`/${lang}/booking/`))
      const script = lang === 'ar' ? /[؀-ۿ]/u : /[Ѐ-ӿ]/u
      await expect(
        other.locator('main [role="alert"], main [id$="-e"], main .notice').first(),
      ).toContainText(script)
      await checkVisit(page, lang, first.reference, phone)
      await cancelShownVisit(page)
    } finally {
      await ctx.close()
    }
  })

  test(`cr-2-5 R27: check or cancel with a wrong or malformed reference says so in the page's language and shows no booking (${lang})`, async ({
    page,
  }) => {
    await ownClient(page)
    await page.goto(`/${lang}/check/`)
    await page.locator('#c-ref').fill('123')
    await page.locator('#c-tel').fill('+968 9123 4567')
    await page.locator('main form button[type="submit"]').click()
    await expect(page.locator('#c-ref-e')).toBeVisible()
    await page.locator('#c-ref').fill('00000000')
    await page.locator('main form button[type="submit"]').click()
    await expect(page.locator('main')).not.toContainText(WHEN[lang])
    await expect(page.locator('main')).toContainText(lang === 'ar' ? /[؀-ۿ]/u : /[Ѐ-ӿ]/u)
    await expect(page).toHaveURL(new RegExp(`/${lang}/check/`))
  })
}
