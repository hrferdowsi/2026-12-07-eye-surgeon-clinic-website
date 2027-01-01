// cr-11-T17 (R20b; DS-104, DS-152, DS-158, DS-159; BA-96, BA-139, BA-140) in a browser: the phone
// field in three parts, on the gallery's forms. What a form sends is read with the contract's own
// readers (the backend is built at the same time), with the script and without it.
import {
  abroadForm,
  bookingForm,
  callingCodeOf,
  checkForm,
  paths,
  phoneCountries,
  requestForm,
  signUpForm,
  type FormResult,
  type Lang,
} from '@clinic/shared'
import { PHONES, testConfig } from '@clinic/shared/fixtures'
import { expect, test, type Browser, type Page } from '@playwright/test'
import { PERSON } from '../dist/fixtures/states.js'
import { countryName } from '../dist/format.js'
import { dict } from '../dist/i18n/index.js'
import { baseUrl } from './support/env.js'
import * as fill from './support/fill.js'
import { reachingPast } from './support/page-check.js'

const config = testConfig('sample')
const LANGS = ['fa', 'en', 'ar', 'tg'] as const
const gallery = (lang: Lang, id: string) =>
  `${baseUrl('sample')}${lang === 'fa' ? '' : `/${lang}`}/_gallery/${id}/`
const parts = (page: Page, prefix = 'b') => ({
  country: page.locator(`#${prefix}-tel_country`),
  code: page.locator(`#${prefix}-tel_cc`),
  number: page.locator(`#${prefix}-tel`),
  line: page.locator(`#${prefix}-tel-s`),
})
const at = (lang: Lang, code: string) =>
  `${countryName(code, lang)}${dict(lang).forms.phone.sep}+${callingCodeOf(code) ?? ''}`

/** Step 2 of the booking form. */
async function details(page: Page, lang: Lang = 'fa'): Promise<void> {
  await page.goto(gallery(lang, 'booking'))
  await page.locator('label.slot').first().click()
  await page.locator('[data-continue]').click()
}
/** Types a pasted text, as the browser reports a paste. */
const paste = (page: Page, id: string, text: string) =>
  page.locator(id).evaluate((el, value) => {
    const input = el as HTMLInputElement
    input.focus()
    input.value = value
    input.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertFromPaste' }))
  }, text)

const FORMS: {
  name: string
  id: string
  url: (lang: Lang) => string
  prefix: string
  langs: readonly Lang[]
  fill: (page: Page) => Promise<void>
  send: string
  read: (body: Record<string, string | string[]>) => FormResult<unknown>
}[] = [
  {
    name: 'booking',
    id: 'booking',
    url: (l) => gallery(l, 'booking'),
    prefix: 'b',
    langs: LANGS,
    fill: async (page) => {
      await page.locator('label.slot').first().click()
      const next = page.locator('[data-continue]')
      if (await page.locator('#details').isHidden()) await next.click()
      await fill.fillBooking(page, { ...PERSON.fa, tel: '' })
    },
    send: '#details button[type="submit"]',
    read: (body) => bookingForm(config, body),
  },
  {
    name: 'request',
    id: 'request',
    url: (l) => gallery(l, 'request'),
    prefix: 'r',
    langs: ['fa', 'en'],
    fill: (page) => fill.fillRequest(page, { ...PERSON.en, tel: '' }),
    send: '[data-form-region="request"] button[type="submit"]',
    read: (body) => requestForm(config, body),
  },
  {
    name: 'abroad',
    id: 'abroad',
    url: (l) => `${baseUrl('sample')}${paths.abroad(l)}`,
    prefix: 'a',
    langs: LANGS,
    fill: (page) => fill.fillAbroad(page, { ...PERSON.en, tel: '' }),
    send: '[data-form-region="abroad"] button[type="submit"]',
    read: (body) => abroadForm(config, body),
  },
  {
    name: 'check',
    id: 'check',
    url: (l) => gallery(l, 'check'),
    prefix: 'c',
    langs: LANGS,
    fill: (page) => page.locator('#c-ref').fill('48291735'),
    send: 'main form button[type="submit"]',
    read: (body) => checkForm(body, config),
  },
  {
    name: 'sign-up',
    id: 'portal-signup',
    url: (l) => gallery(l, 'portal-signup'),
    prefix: 'u',
    langs: ['fa', 'en'],
    fill: async (page) => {
      await fill.fillName(page, 'u', PERSON.fa)
      await page.locator('#u-consent').check()
    },
    send: 'form[action$="/sign-up/"] button[type="submit"]',
    read: (body) => signUpForm(body, config),
  },
]

/** Fills a form, sets its phone, sends it, and gives what the contract's reader makes of it. */
async function sent(
  browser: Browser,
  form: (typeof FORMS)[number],
  lang: Lang,
  script: boolean,
  phone: (p: ReturnType<typeof parts>) => Promise<unknown>,
): Promise<{ result: FormResult<unknown>; body: Record<string, string | string[]> }> {
  const context = await browser.newContext({ javaScriptEnabled: script })
  const page = await context.newPage()
  const posts: string[] = []
  await page.route('**/*', (route) => {
    if (route.request().method() !== 'POST') return route.continue()
    posts.push(route.request().postData() ?? '')
    return route.fulfill({ status: 200, contentType: 'text/html', body: '<p>sent</p>' })
  })
  await page.goto(form.url(lang))
  await form.fill(page)
  await phone(parts(page, form.prefix))
  await page.locator(form.send).last().click()
  await expect.poll(() => posts.length).toBe(1)
  await context.close()
  const body: Record<string, string | string[]> = {}
  for (const [k, v] of new URLSearchParams(posts[0])) {
    const had = body[k]
    body[k] = had === undefined ? v : [...(Array.isArray(had) ? had : [had]), v]
  }
  return { result: form.read(body), body }
}
const e164 = (r: FormResult<unknown>) =>
  r.ok ? (r.data as { phone: { e164: string } | null }).phone?.e164 : r.errors

for (const script of [true, false])
  for (const form of FORMS)
    test(`request body, ${form.name}: the names and the phone as sent are what personName and readPhone take (script ${script ? 'on' : 'off'})`, async ({
      browser,
    }) => {
      for (const lang of form.langs) {
        const got = await sent(browser, form, lang, script, async (p) => {
          await p.country.selectOption('OM')
          await p.number.fill(PHONES.foreign.replace('+968 ', ''))
        })
        expect(e164(got.result), lang).toBe(PHONES.foreign.replace(/\s/g, ''))
        expect(got.body.tel_was).toBe('IR')
        expect(Object.keys(got.body)).toEqual(
          expect.arrayContaining(['tel', 'tel_cc', 'tel_country', 'tel_was']),
        )
        if (form.name !== 'check') expect(got.body.first).not.toBe('')
        expect(got.body).not.toHaveProperty('name')
      }
    })

test('BA-140: with JavaScript off the four lines give the stated answers, and with it on the same sends are whole', async ({
  browser,
}) => {
  const [booking] = FORMS
  if (booking === undefined) throw new Error('no form')
  const cases: [string, string | null, string | null, string, unknown][] = [
    ['Iraq chosen, the code left at 98', 'IQ', null, '0770 123 4567', '+9647701234567'],
    [
      'the code changed to 964, the country left at Iran',
      null,
      '964',
      '0770 123 4567',
      '+9647701234567',
    ],
    ['Iraq chosen and 992 typed', 'IQ', '992', '0770 123 4567', 'mismatch'],
    ['"another country" and 49', 'other', '49', '151 0000 0000', '+4915100000000'],
    ['a whole number with its code', null, null, '+964 770 123 4567', '+9647701234567'],
  ]
  for (const script of [false, true])
    for (const [name, country, code, tel, want] of cases) {
      const { result } = await sent(browser, booking, 'en', script, async (p) => {
        if (country !== null) await p.country.selectOption(country)
        if (code !== null) await p.code.fill(code)
        await p.number.fill(tel)
      })
      const got = e164(result)
      // With the script the two never disagree: typing 992 shows Tajikistan, whose numbers have
      // nine digits, and the refusal is about the number.
      if (want !== 'mismatch') expect(got, `${name}, script ${String(script)}`).toBe(want)
      else if (script) expect(got, name).toEqual([{ field: 'tel', code: 'invalid' }])
      else expect(got, name).toEqual([{ field: 'tel_cc', code: 'mismatch' }])
    }
})

test('BA-139, DS-159: a choice fills the code, a typed code shows its country and focus stays, "99" names none, sharers keep their code', async ({
  page,
}) => {
  await details(page)
  const p = parts(page)
  await expect(p.line).toHaveText('ایران، +98')
  await p.country.selectOption('IQ')
  await expect(p.code).toHaveValue('964')
  await expect(p.line).toHaveText('عراق، +964')
  await expect(page.locator('#b-tel-h')).toContainText('شماره را بدون کد کشور بنویسید.')
  for (const typed of ['992', '۹۹۲', '+992', '00992']) {
    await p.code.fill('')
    await expect(p.country).toHaveValue('')
    await p.code.pressSequentially(typed.slice(0, -1))
    await expect(p.country, typed).toHaveValue('')
    await p.code.pressSequentially(typed.slice(-1))
    await expect(p.country, typed).toHaveValue('TJ')
    await expect(p.code).toHaveValue('992')
    await expect(p.code).toBeFocused()
  }
  await expect(p.line).toHaveText('تاجیکستان، +992')
  await p.country.selectOption('CA')
  await expect(p.code).toHaveValue('1')
  await p.code.focus()
  await p.code.press('End')
  await expect(p.country).toHaveValue('CA')
  await p.code.fill('1')
  await expect(p.country).toHaveValue('CA')
  await p.code.fill('')
  await p.code.fill('1')
  await expect(p.country).toHaveValue('US')
  await p.code.fill('7')
  await expect(p.country).toHaveValue('RU')
  await p.country.selectOption('KZ')
  await expect(p.code).toHaveValue('7')
  await expect(p.line).toHaveText('قزاقستان، +7')
  // A code of nobody, or of a country the list does not name: "another country".
  await p.code.fill('999')
  await expect(p.country).toHaveValue('')
  await p.number.focus()
  await expect(p.country).toHaveValue('other')
  await expect(p.line).toHaveText('کشور دیگر، +999')
  await p.country.selectOption('other')
  await p.country.selectOption('IR')
  await p.country.selectOption('other')
  await expect(p.code).toHaveValue('')
  await expect(p.line).toHaveText('کد کشور را بنویسید، مثل ۹۸.')
  await p.code.fill('49')
  await expect(p.country).toHaveValue('DE')
})

test('BA-139: a whole number pasted into the number is taken apart; the change is said once', async ({
  page,
}) => {
  await details(page, 'en')
  const p = parts(page)
  await p.line.evaluate((el) => {
    const w = window as unknown as { said: string[] }
    w.said = []
    new MutationObserver(() => w.said.push(el.textContent)).observe(el, { childList: true })
  })
  await paste(page, '#b-tel', '+964 770 123 4567')
  await expect(p.country).toHaveValue('IQ')
  await expect(p.code).toHaveValue('964')
  await expect(p.number).toHaveValue('770 123 4567')
  await expect(p.number).toBeFocused()
  await page.waitForTimeout(700)
  expect(await page.evaluate(() => (window as unknown as { said: string[] }).said)).toEqual([
    'Iraq, +964',
  ])
  await paste(page, '#b-tel', '+98 912 000 1234')
  await expect(p.country).toHaveValue('IR')
  await expect(p.number).toHaveValue('912 000 1234')
  await paste(page, '#b-tel', '0098 (912) 000-1234')
  await expect(p.number).toHaveValue('912 0001234')
  // Nine Tajik digits may begin with 00: a whole number of its own.
  await p.country.selectOption('TJ')
  await paste(page, '#b-tel', '001 23 45 67')
  await expect(p.number).toHaveValue('001 23 45 67')
  await expect(p.code).toHaveValue('992')
  // (bug cr-11-sit7-functional-3-02) A code the list does not have is set too, as when it is typed;
  // the server says whether anybody uses it.
  for (const [text, code, rest] of [
    ['+870 772 123456', '870', '772 123456'],
    ['00870772123456', '870', '772123456'],
    ['+۸۷۰ ۷۷۲ ۱۲۳۴۵۶', '870', '772 123456'],
    ['+999 770 123 4567', '999', '770 123 4567'],
  ] as const) {
    await p.country.selectOption('IR')
    await paste(page, '#b-tel', text)
    await expect(p.country, text).toHaveValue('other')
    await expect(p.code).toHaveValue(code)
    await expect(p.number).toHaveValue(rest)
    await expect(p.number).toBeFocused()
    await expect(p.line).toHaveText(`Another country, +${code}`)
  }
  // Typed whole, it is taken apart as the field is left.
  await p.country.selectOption('IR')
  await p.number.fill('')
  await p.number.pressSequentially('+870772123456')
  await p.code.focus()
  await expect(p.code).toHaveValue('870')
  await expect(p.line).toHaveText('Another country, +870')
  // Neither a code nor a whole number: left for the server, as before.
  await p.country.selectOption('IR')
  await paste(page, '#b-tel', '000 123 456 789')
  await expect(p.country).toHaveValue('IR')
  await expect(p.code).toHaveValue('98')
})

for (const lang of LANGS)
  test(`BA-96: letters put nothing in the number, the caret stays, and the line says digits only (${lang})`, async ({
    page,
  }) => {
    await details(page, lang)
    const p = parts(page)
    await p.number.pressSequentially('09a1-2')
    await expect(p.number).toHaveValue('0912')
    await expect(p.line).toContainText(dict(lang).forms.phone.digits)
    await expect(p.line).toContainText(at(lang, 'IR'))
    await expect(p.number).toHaveAttribute('inputmode', 'numeric')
    await p.number.evaluate((i) => {
      ;(i as HTMLInputElement).setSelectionRange(1, 1)
    })
    await p.number.pressSequentially('x۷')
    await expect(p.number).toHaveValue('07912')
    expect(await p.number.evaluate((i) => (i as HTMLInputElement).selectionStart)).toBe(2)
    await expect(p.line).toHaveText(at(lang, 'IR'))
  })

test('DS-152: the list opens by keyboard, reaches its last entry, and Escape keeps the value', async ({
  page,
}) => {
  await details(page, 'en')
  const p = parts(page)
  await p.country.focus()
  await page.keyboard.press('Space')
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('Escape')
  await expect(p.country).toHaveValue('IR')
  await page.keyboard.press('Space')
  await page.keyboard.press('End')
  await page.keyboard.press('Enter')
  await expect(p.country).toHaveValue('other')
  await expect(p.country).toBeFocused()
  await page.keyboard.press('Tab')
  await expect(p.code).toBeFocused()
  await page.keyboard.press('Tab')
  await expect(p.number).toBeFocused()
})

test('R20b: on the form for patients abroad the phone opens with the country the visitor lives in, until they touch it', async ({
  page,
}) => {
  await page.goto(`${baseUrl('sample')}${paths.abroad('ar')}`)
  const p = parts(page, 'a')
  await page.locator('#a-country').selectOption('SA')
  await expect(p.country).toHaveValue('SA')
  await expect(p.line).toHaveText('السعود\u064aة، +966')
  await page.locator('#a-country').selectOption('AE')
  await expect(p.code).toHaveValue('971')
  await p.country.selectOption('IQ')
  await page.locator('#a-country').selectOption('SA')
  await expect(p.country).toHaveValue('IQ')
})

test('a country chosen before the script came: the line does not name another, then the script brings the code after it; a refused field stays as sent', async ({
  page,
}) => {
  let release = (): void => undefined
  const gate = new Promise<void>((r) => (release = r))
  await page.route(/\/assets\/fields\.[0-9a-f]+\.js$/, async (route) => {
    await gate
    await route.continue()
  })
  await page.goto(`${baseUrl('sample')}${paths.abroad('en')}`, { waitUntil: 'commit' })
  const p = parts(page, 'a')
  await expect(p.line).toHaveText('Iran, +98')
  await p.country.selectOption('IQ')
  await expect(p.line).toBeHidden()
  release()
  await expect(p.code).toHaveValue('964')
  await expect(p.line).toHaveText('Iraq, +964')
  await page.unrouteAll()

  await page.goto(gallery('en', 'phone-mismatch'))
  const b = parts(page)
  await expect(b.country).toHaveValue('IQ')
  await expect(b.code).toHaveValue('992')
  await expect(page.locator('#b-tel_cc-e')).toBeVisible()
  await b.country.selectOption('TJ')
  await expect(page.locator('#b-tel_cc-e')).toHaveCount(0)
  await expect(b.code).not.toHaveAttribute('aria-invalid', 'true')
})

test('BA-139: without the script the line, which could name a country no longer set, is not shown; the three parts are', async ({
  browser,
}) => {
  const context = await browser.newContext({ javaScriptEnabled: false })
  const page = await context.newPage()
  await page.goto(gallery('fa', 'booking'))
  const p = parts(page)
  await expect(p.line).toBeHidden()
  for (const x of [p.country, p.code, p.number]) await expect(x).toBeVisible()
  await context.close()
})

/** The names of the list by their width as the line sets them, the widest first. */
const longest = (page: Page) =>
  page.locator('#b-tel_country').evaluate((s) => {
    const probe = document.createElement('canvas').getContext('2d')
    if (probe === null) return ''
    probe.font = `600 15px ${getComputedStyle(document.body).fontFamily}`
    const width = (o: HTMLOptionElement) => probe.measureText(o.textContent).width
    return (
      [...(s as HTMLSelectElement).options]
        .filter((o) => o.dataset.cc !== undefined)
        .sort((a, b) => width(b) - width(a))[0]?.value ?? ''
    )
  })

for (const lang of LANGS)
  for (const width of [320, 360, 1280])
    for (const big of [false, true])
      test(`DS-158, BA-139: country, code and number in order from the left at ${String(width)} px${big ? ' with 200% text' : ', in one row'}; the longest name is whole under them (${lang})`, async ({
        page,
      }) => {
        await page.setViewportSize({ width, height: 800 })
        await details(page, lang)
        if (big)
          await page.evaluate(() => {
            document.documentElement.style.fontSize = '200%'
          })
        await page.evaluate(() => document.fonts.ready)
        const p = parts(page)
        const code = await longest(page)
        expect(phoneCountries(config)).toContain(code)
        await p.country.selectOption(code)
        await expect(p.line).toHaveText(at(lang, code))
        // One reading for all four: read one after the other, a page still settling moves between them.
        const country = await p.country.evaluateHandle((x) => x)
        const cc = await p.code.evaluateHandle((x) => x)
        const number = await p.number.evaluateHandle((x) => x)
        const [c, k, n, line] = await p.line.evaluate(
          (l, others) => [...others, l].map((x) => x.getBoundingClientRect().toJSON() as DOMRect),
          [country, cc, number],
        )
        if (!c || !k || !n || !line) throw new Error('a part is not shown')
        for (const box of [c, k, n]) expect(box.height).toBeGreaterThanOrEqual(44)
        expect(k.x).toBeGreaterThanOrEqual(c.x + c.width)
        if (!big || width === 1280) {
          expect(Math.abs(c.y - n.y)).toBeLessThan(1)
          expect(Math.abs(k.y - n.y)).toBeLessThan(1)
          expect(n.x).toBeGreaterThanOrEqual(k.x + k.width)
        }
        // Whole: nothing of the line is cut, and nothing on the page reaches past its sides.
        expect(
          await p.line.evaluate(
            (el) => el.scrollWidth - el.clientWidth <= 1 && el.scrollHeight - el.clientHeight <= 1,
          ),
        ).toBe(true)
        expect(await reachingPast(page)).toEqual([])
        // Twelve digits with their spaces are read whole in the number.
        await p.number.fill('912 000 1234')
        expect(
          await p.number.evaluate((i) => i.scrollWidth - i.clientWidth),
          'the number is cut',
        ).toBeLessThanOrEqual(1)
      })
