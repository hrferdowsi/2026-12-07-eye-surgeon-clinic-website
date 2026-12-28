// cr-11-T31: the phone in three parts (BA-95, BA-96, BA-139, BA-140; R20b), on the Worker.
import { expect, test, type Page } from '@playwright/test'
import { BASE, assistant, clientAddress, freeSlot, q, sql, visitor, word } from './cr8-support.js'
import {
  ALL_LANGS,
  fixtureMobile,
  handBackRequestPlace,
  pre,
  refusal,
  sendBooking,
  sendRequest,
  stored,
  textOf,
  valueIn,
  type AllLang,
  type Fields,
} from './cr11-support.js'
import { must } from './cr2-support.js'

test.use({ baseURL: BASE })

const FIRST_ELEVEN = ['IR', 'IQ', 'AF', 'TJ', 'TR', 'AE', 'SA', 'KW', 'QA', 'BH', 'OM']
const NAMES: Record<AllLang, { iran: string; other: string }> = {
  fa: { iran: 'ایران', other: 'کشور دیگر' },
  en: { iran: 'Iran', other: 'Another country' },
  ar: { iran: 'إ\u064Aران', other: 'بلد آخر' },
  tg: { iran: 'Эрон', other: 'Кишвари дигар' },
}
/** Every public page with a phone field, and the prefix of its ids. */
const PAGES = [
  ...ALL_LANGS.flatMap((lang) => [
    { lang, path: `${pre(lang)}/booking/`, id: 'b' },
    { lang, path: `${pre(lang)}/abroad/`, id: 'a' },
    { lang, path: `${pre(lang)}/check/`, id: 'c' },
  ]),
  { lang: 'fa', path: '/request/', id: 'r' },
  { lang: 'en', path: '/en/request/', id: 'r' },
  { lang: 'fa', path: '/sign-up/', id: 'u' },
  { lang: 'en', path: '/en/sign-up/', id: 'u' },
] as const

const parts = (page: Page, id: string) => ({
  country: page.locator(`#${id}-tel_country`),
  code: page.locator(`#${id}-tel_cc`),
  number: page.locator(`#${id}-tel`),
  line: page.locator(`#${id}-tel-s`),
})

/** The page with its phone field in view: on the booking page, step 2. */
async function open(page: Page, path: string, id: string) {
  await page.goto(path)
  if (id !== 'b') return
  const slot = freeSlot(await page.content())
  const label = page.locator(`label.slot:has(input[value="${slot}"])`)
  while (!(await label.isVisible())) await page.locator('[data-pager="next"]:visible').click()
  await label.click()
  const next = page.locator('[data-continue]')
  if (await next.isVisible()) await next.click()
}

/** Pasted text as the browser reports a paste. */
const paste = (page: Page, id: string, text: string) =>
  page.locator(id).evaluate((el, value) => {
    const input = el as HTMLInputElement
    input.focus()
    input.value = value
    input.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertFromPaste' }))
  }, text)

test('BA-95, BA-139: every public phone field opens with Iran and 98, in the order country, code, number, each named, with the line under it', async ({
  page,
}) => {
  for (const { lang, path, id } of PAGES) {
    await open(page, path, id)
    const p = parts(page, id)
    await expect(p.country, path).toHaveValue('IR')
    await expect(p.code, path).toHaveValue('98')
    await expect(p.line, path).toContainText(NAMES[lang].iran)
    await expect(p.line, path).toContainText('+98')
    const names: string[] = []
    for (const control of [p.country, p.code, p.number]) {
      await expect(control, path).toBeVisible()
      names.push(
        await control.evaluate((el) => (el as HTMLInputElement).labels?.[0]?.textContent ?? ''),
      )
      await expect(control).toHaveAccessibleName(/\S/)
    }
    expect(new Set(names).size, `${path}: three different labels`).toBe(3)
    await expect(p.number).toHaveAttribute('inputmode', 'numeric')
  }
})

test('BA-139: the three parts stand in one row from left to right at 320, 360 and 1280 px in all four languages', async ({
  page,
}) => {
  for (const width of [320, 360, 1280]) {
    await page.setViewportSize({ width, height: 800 })
    for (const lang of ALL_LANGS) {
      await page.goto(`${pre(lang)}/abroad/`)
      await expect(page.locator('#a-tel_country')).toBeVisible()
      // Read in one call: the boxes are of one moment.
      const [country, code, number] = await page.evaluate(() =>
        ['#a-tel_country', '#a-tel_cc', '#a-tel'].map((s) => {
          const r = document.querySelector(s)?.getBoundingClientRect()
          return {
            left: r?.left ?? 0,
            right: r?.right ?? 0,
            top: r?.top ?? 0,
            bottom: r?.bottom ?? 0,
          }
        }),
      )
      const where = `${lang} at ${String(width)}`
      expect(must(country, 'country').right, where).toBeLessThanOrEqual(must(code, 'code').left + 1)
      expect(must(code, 'code').right, where).toBeLessThanOrEqual(must(number, 'number').left + 1)
      for (const b of [code, number])
        expect(Math.abs(must(b, 'box').top - must(country, 'country').top), where).toBeLessThan(2)
    }
  }
})

test('BA-139: the list holds the eleven countries first, every country of the abroad form but no removed one, and "another country" last', async ({
  page,
}) => {
  for (const lang of ALL_LANGS) {
    await page.goto(`${pre(lang)}/abroad/`)
    const values = (selector: string) =>
      page
        .locator(`${selector} option`)
        .evaluateAll((all) => all.map((o) => (o as HTMLOptionElement).value))
    const phone = (await values('#a-tel_country')).filter((v) => v !== '')
    // The abroad form's countries that have a calling code; its separator and "other" have none.
    const abroad = await page
      .locator('#a-country option[data-cc]')
      .evaluateAll((all) => all.map((o) => (o as HTMLOptionElement).value))
    expect(abroad.length, lang).toBeGreaterThan(150)
    expect(phone.slice(0, 11), lang).toEqual(FIRST_ELEVEN)
    expect(phone.at(-1), lang).toBe('other')
    await expect(page.locator('#a-tel_country option').last()).toHaveText(NAMES[lang].other)
    expect(
      abroad.filter((c) => !phone.includes(c)),
      `${lang}: countries of the abroad form missing from the phone list`,
    ).toEqual([])
    for (const list of [phone, abroad]) expect(list, lang).not.toContain('IL')
  }
})

test('BA-139: on the Arabic page the four short names stand in the phone list, the line and the abroad list, and the long forms nowhere', async ({
  page,
}) => {
  await page.goto('/ar/abroad/')
  const short: [string, string][] = [
    ['SA', 'السعود\u064Aة'],
    ['AE', 'الإمارات'],
    ['HK', 'هونغ \u0643ونغ'],
    ['MO', 'ما\u0643او'],
  ]
  for (const [code, name] of short) {
    await expect(page.locator(`#a-tel_country option[value="${code}"]`)).toHaveText(name)
    await expect(page.locator(`#a-country option[value="${code}"]`)).toHaveText(name)
    await page.locator('#a-tel_country').selectOption(code)
    await expect(page.locator('#a-tel-s')).toContainText(name)
  }
  const text = await page.locator('main').innerText()
  const listed = await page.locator('main select').allInnerTexts()
  for (const long of [
    'الممل\u0643ة العرب\u064Aة السعود\u064Aة',
    'الإمارات العرب\u064Aة المتحدة',
    'الص\u064Aن\u064Aة',
    'المنطقة الإدار\u064Aة',
  ])
    expect(`${text}\n${listed.join('\n')}`).not.toContain(long)
})

test('BA-139: choosing, typing and pasting keep the country, the code and the line together, and focus stays', async ({
  page,
}) => {
  await page.goto('/en/abroad/')
  const p = parts(page, 'a')
  await p.country.focus()
  await p.country.selectOption('IQ')
  await expect(p.code).toHaveValue('964')
  await expect(p.line).toContainText('Iraq, +964')
  await expect(p.country).toBeFocused()

  for (const typed of ['992', '۹۹۲', '+992', '00992']) {
    await p.code.fill('')
    await p.code.pressSequentially(typed)
    await expect(p.country, typed).toHaveValue('TJ')
    await expect(p.line, typed).toContainText('Tajikistan, +992')
    await expect(p.code, typed).toBeFocused()
  }
  await p.code.fill('99')
  await expect(p.country).toHaveValue('')
  await expect(p.line).not.toContainText('+99')
  await p.code.fill('')
  await expect(p.country).toHaveValue('')
  await expect(p.line).toHaveText('')

  await p.country.selectOption('CA')
  await expect(p.code).toHaveValue('1')
  await expect(p.line).toContainText('Canada, +1')
  await p.code.fill('')
  await p.code.fill('1')
  await expect(p.country).toHaveValue('US')
  await p.code.fill('7')
  await expect(p.country).toHaveValue('RU')
  await p.country.selectOption('KZ')
  await expect(p.code).toHaveValue('7')
  await expect(p.line).toContainText('Kazakhstan, +7')

  await paste(page, '#a-tel', '+964 770 000 0011')
  await expect(p.country).toHaveValue('IQ')
  await expect(p.code).toHaveValue('964')
  await expect(p.number).toHaveValue('770 000 0011')
  await expect(p.line).toContainText('Iraq, +964')
  await expect(p.line).toHaveAttribute('role', 'status')

  await p.country.selectOption('GB')
  await expect(p.line).toContainText('United Kingdom, +44')
  await p.country.selectOption('other')
  await expect(p.code).toHaveValue('')
  await p.code.fill('49')
  await expect(p.country).toHaveValue('DE')
})

test('BA-139: at 320 px with text at 200% the longest country name of each language is whole under the row and nothing scrolls sideways', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 640 })
  for (const lang of ALL_LANGS) {
    await page.goto(`${pre(lang)}/abroad/`)
    await page.evaluate(() => (document.documentElement.style.fontSize = '200%'))
    const longest = await page
      .locator('#a-tel_country option')
      .evaluateAll(
        (all) =>
          (all as HTMLOptionElement[])
            .filter((o) => o.value !== '' && o.value !== 'other')
            .reduce((a, b) => (b.text.length > a.text.length ? b : a)).value,
      )
    await page.locator('#a-tel_country').selectOption(longest)
    const line = page.locator('#a-tel-s')
    const name = await page.locator(`#a-tel_country option[value="${longest}"]`).innerText()
    await expect(line).toContainText(name)
    const seen = await line.evaluate((el) => ({
      cut: el.scrollWidth - el.clientWidth,
      page: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    }))
    expect(seen.cut, `${lang}: the line is whole`).toBeLessThanOrEqual(1)
    expect(seen.page, `${lang}: no sideways scroll`).toBeLessThanOrEqual(0)
  }
})

test('BA-96: letters and marks typed into a phone field are left out and said; Persian and Arabic digits are taken', async ({
  page,
}) => {
  for (const [lang, said] of [
    ['fa', 'اینجا فقط عدد بنویسید.'],
    ['en', 'Digits only.'],
  ] as const) {
    await page.goto(`${pre(lang)}/abroad/`)
    const p = parts(page, 'a')
    await p.number.pressSequentially('09a1-2')
    await expect(p.number).toHaveValue('0912')
    await expect(p.line).toContainText(said)
    for (const typed of ['۰۹۱۲۰۰۰۰۰۱۱', '٠٩١٢٠٠٠٠٠١١']) {
      await p.number.fill('')
      await p.number.pressSequentially(typed)
      await expect(p.number).toHaveValue('09120000011')
    }
  }
})

test('BA-96: letters in a number sent straight to the server are refused', async () => {
  const answer = await sendBooking({
    tel_country: 'IR',
    tel_cc: '98',
    tel_was: 'IR',
    tel: '0912000a011',
  })
  expect(answer.status).toBe(422)
  expect(refusal(answer.html, 'b-tel')).toContain('فقط عدد')
  expect(valueIn(answer.html, 'b-tel')).toBe('0912000a011')
})

test('BA-95: the Iranian forms of one number, and a pasted one, are stored as one number with code 98', async () => {
  for (const tel of ['9120000011', '09120000011', '۰۹۱۲۰۰۰۰۰۱۱', '+98 912 000 0011']) {
    const row = stored('request', await sendRequest({ tel }))
    expect([row.phone, row.phone_cc], tel).toEqual(['+989120000011', '98'])
  }
})

test('BA-95: a pasted 00964 number sets Iraq, a German number goes under "another country", and 0812 is no Iranian mobile', async ({
  page,
}) => {
  await page.goto('/en/abroad/')
  await paste(page, '#a-tel', '00964 770 000 0011')
  await expect(page.locator('#a-tel_country')).toHaveValue('IQ')
  await expect(page.locator('#a-tel_cc')).toHaveValue('964')

  const german = stored(
    'booking',
    await sendBooking({ tel_country: 'other', tel_cc: '49', tel_was: 'IR', tel: '151 0000 0011' }),
  )
  expect([german.phone, german.phone_cc]).toEqual(['+4915100000011', '49'])

  const refused = await sendBooking({ tel: '0812 000 0011' })
  expect(refused.status).toBe(422)
  expect(refusal(refused.html, 'b-tel')).toContain('شماره')
})

test('BA-95: the office’s day list and the found booking show a foreign and an Iranian number with the code, left to right', async ({
  browser,
}) => {
  // A number of this test's own: one number may hold only two coming visits.
  const iranian = fixtureMobile()
  const iraqi = `0770 ${iranian.slice(-7, -4)} ${iranian.slice(-4)}`
  const cases: [Fields, string][] = [
    [{ tel: iranian }, `+98${iranian.slice(1)}`],
    [
      { tel_country: 'IQ', tel_cc: '964', tel_was: 'IR', tel: iraqi },
      `+964${iraqi.slice(1).replace(/ /g, '')}`,
    ],
  ]
  const context = await browser.newContext(visitor())
  const page = await context.newPage()
  const desk = await assistant()
  for (const [fields, e164] of cases) {
    const last = `Shown${word()}`
    const row = stored('booking', await sendBooking({ last, ...fields }))
    const found = await (await desk.post('/en/staff/find/', { q: String(row.reference) })).text()
    await page.setContent(found, { waitUntil: 'domcontentloaded' })
    const tel = page.locator(`a[href="tel:${e164}"]`).first()
    await expect(tel).toBeAttached()
    expect((await tel.innerText()).replace(/\s/g, '')).toBe(e164)
    expect(await tel.evaluate((el) => el.closest('[dir]')?.getAttribute('dir'))).toBe('ltr')
  }
  await desk.close()
  await context.close()
})

test('BA-95 (fa): the day list, the found booking, the record and the similar-record page show a patient’s number with its country code, left to right (bug cr-11-T31-regression-1)', async ({
  page,
}) => {
  await page.context().setExtraHTTPHeaders({ 'X-Forwarded-For': clientAddress() })
  const desk = await assistant()
  const iranian = fixtureMobile()
  const omani = `9000 ${iranian.slice(-4)}`
  const cases: [Fields, string][] = [
    [{ tel: iranian }, `+98${iranian.slice(1)}`],
    [
      { tel_country: 'OM', tel_cc: '968', tel_was: 'IR', tel: omani },
      `+968${omani.replace(/ /g, '')}`,
    ],
  ]
  /** Every link to the number shows it with its code, in Latin digits, left to right. */
  const expectShown = async (html: string, e164: string, where: string) => {
    await page.setContent(html, { waitUntil: 'domcontentloaded' })
    const tel = page.locator(`a[href="tel:${e164}"]`)
    expect(await tel.count(), `${where}: ${e164}`).toBeGreaterThan(0)
    for (const link of await tel.all()) {
      expect((await link.textContent())?.replace(/\s/g, ''), where).toBe(e164)
      // The number's own isolate is inside the link.
      expect(
        await link.evaluate(
          (el) => (el.querySelector<HTMLElement>('[dir]') ?? el.closest<HTMLElement>('[dir]'))?.dir,
        ),
        where,
      ).toBe('ltr')
    }
  }
  for (const [fields, e164] of cases) {
    const last = `Persian${word()}`
    const row = stored('booking', await sendBooking({ last, ...fields }))
    const found = await (await desk.post('/staff/find/', { q: String(row.reference) })).text()
    await expectShown(found, e164, 'the found booking')

    const [day] = sql(
      `SELECT date(starts_at + 12600, 'unixepoch') AS date FROM booking WHERE reference = ${q(String(row.reference))}`,
    )
    const list = await (await desk.get(`/staff/day/${String(day?.date)}/`)).text()
    await expectShown(list, e164, 'the day list')

    const made = await desk.post(`/staff/bookings/${String(row.id)}/new-patient/`, {
      first: 'Sample',
      last,
      tel: e164,
      anyway: 'yes',
    })
    expect(made.status(), 'the record from the booking').toBe(303)
    const [record] = sql(`SELECT id FROM patient WHERE last_name = ${q(last)}`)
    const details = await desk.get(`/staff/patients/${String(record?.id)}/details/`)
    await page.setContent(await details.text(), { waitUntil: 'domcontentloaded' })
    const shown = page.getByRole('main').locator('bdi[dir="ltr"], a[href^="tel:"]')
    expect(
      (await shown.allTextContents()).map((t) => t.replace(/\s/g, '')),
      'the record',
    ).toContain(e164)

    // A second record with the same number: the warning names the first one's phone or this one.
    const similar = await desk.post('/staff/patients/new/', {
      first: 'Sample',
      last: `Other${word()}`,
      tel: e164,
    })
    expect(similar.status(), 'the similar-record page').toBe(200)
    await page.setContent(await similar.text(), { waitUntil: 'domcontentloaded' })
    const words = (await page.getByRole('main').innerText()).replace(/\s/g, '')
    expect(words, 'the similar-record page').toContain(e164)
  }
  await desk.close()
})

test('BA-140: an empty code and code 999 are refused beside the code, and every entry stays', async () => {
  for (const cc of ['999', '']) {
    const answer = await sendBooking({
      first: 'Sample',
      last: 'Kept',
      tel_country: 'other',
      tel_cc: cc,
      tel_was: 'IR',
      tel: '151 0000 0011',
    })
    expect(answer.status, `code "${cc}"`).toBe(422)
    expect(refusal(answer.html, 'b-tel_cc'), `code "${cc}"`).toContain('کد کشور')
    expect(valueIn(answer.html, 'b-tel')).toBe('151 0000 0011')
    expect(valueIn(answer.html, 'b-last')).toBe('Kept')
    expect(valueIn(answer.html, 'b-tel_cc')).toBe(cc)
  }
})

test('BA-140: a code in use that no listed country has is "another country" and is stored whole; Canada and the United States keep code 1', async ({
  page,
}) => {
  // 870 (a satellite service) is in the server's table of codes and names no country.
  await page.goto('/en/abroad/')
  await page.locator('#a-tel_cc').fill('870')
  await page.locator('#a-tel').focus()
  await expect(page.locator('#a-tel_country')).toHaveValue('other')
  await expect(page.locator('#a-tel-s')).toContainText('Another country, +870')

  const sent: Fields[] = [
    { tel_country: 'other', tel_cc: '870', tel_was: 'IR', tel: '301 000 011' },
    { tel: '+870 301 000 011' },
  ]
  for (const fields of sent) {
    const row = stored('booking', await sendBooking(fields))
    expect([row.phone, row.phone_cc]).toEqual(['+870301000011', '870'])
  }
  for (const country of ['CA', 'US']) {
    const row = stored(
      'booking',
      await sendBooking({ tel_country: country, tel_cc: '1', tel_was: 'IR', tel: '201 555 0111' }),
    )
    expect([row.phone, row.phone_cc], country).toEqual(['+12015550111', '1'])
  }
})

/** [country, code sent, number typed, stored] */
const ZERO: [string, string, string, string][] = [
  ['IQ', '964', '0770 000 0011', '+9647700000011'],
  ['TR', '90', '0532 000 0011', '+905320000011'],
  ['AE', '971', '050 000 0011', '+971500000011'],
  ['TJ', '992', '001 00 00 11', '+992001000011'],
  ['IT', '39', '06 0000 0011', '+390600000011'],
  ['IT', '39', '333 000 0011', '+393330000011'],
  ['KW', '965', '5000 0011', '+96550000011'],
  ['RU', '7', '8 900 000 00 11', '+79000000011'],
]

test('BA-140: the leading 0 is dropped or kept as each country needs, and a ten-digit Tajik number is refused', async () => {
  for (const [country, cc, tel, e164] of ZERO) {
    const row = stored(
      'request',
      await sendRequest({ tel_country: country, tel_cc: cc, tel_was: 'IR', tel }),
    )
    expect(row.phone, `${country} ${tel}`).toBe(e164)
  }
  const refused = await sendRequest({
    tel_country: 'TJ',
    tel_cc: '992',
    tel_was: 'IR',
    tel: '0 93 000 0011',
  })
  expect(refused.status).toBe(422)
  expect(refusal(refused.html, 'r-tel')).toContain('شماره')
})

for (const script of [true, false])
  test(`BA-140: a country and a code that disagree give the stated answers when the form is sent by the browser (script ${script ? 'on' : 'off'})`, async ({
    browser,
  }) => {
    const context = await browser.newContext({ ...visitor(), javaScriptEnabled: script })
    const page = await context.newPage()
    const cases: [string | null, string | null, string, string | null][] = [
      ['IQ', null, '0770 000 0011', '+9647700000011'],
      [null, '964', '0770 000 0011', '+9647700000011'],
      ['IQ', '992', '0770 000 0011', null],
      ['other', '49', '151 0000 0011', '+4915100000011'],
    ]
    for (const [country, code, tel, want] of cases) {
      // With the script the two are kept in step as they are set; the disagreement case is the
      // one a browser without script can send.
      if (script && country === 'IQ' && code === '992') continue
      const last = `Typed${word()}`
      await page.goto('/en/request/')
      await page.locator('#r-first').fill('Sample')
      await page.locator('#r-last').fill(last)
      if (country !== null) await page.locator('#r-tel_country').selectOption(country)
      if (code !== null) await page.locator('#r-tel_cc').fill(code)
      await page.locator('#r-tel').fill(tel)
      await page.locator('input[name="reason"][value="orbit"]').check()
      await page.locator('#r-consent').check()
      await page.locator('[data-form-region="request"] button[type="submit"]').click()
      if (want === null) {
        await expect(page.locator('#r-tel_cc-e')).toContainText('do not match')
        expect(sql(`SELECT id FROM request WHERE last_name = ${q(last)}`)).toEqual([])
      } else {
        await expect(page).toHaveURL(/\/request\/done\//)
        handBackRequestPlace(page.url())
        expect(sql(`SELECT phone FROM request WHERE last_name = ${q(last)}`)).toEqual([
          { phone: want },
        ])
      }
    }
    await context.close()
  })

test('BA-140: the office sees a number of an unnamed code as it was stored', async () => {
  const last = `Satellite${word()}`
  const row = stored(
    'booking',
    await sendBooking({
      last,
      tel_country: 'other',
      tel_cc: '870',
      tel_was: 'IR',
      tel: '301 000 012',
    }),
  )
  const desk = await assistant()
  const found = await desk.post('/en/staff/find/', { q: String(row.reference) })
  const html = await found.text()
  expect(html).toContain('tel:+870301000012')
  expect(textOf(html)).toContain('+870301000012')
  await desk.close()
})
