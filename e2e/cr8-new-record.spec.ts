// cr-8, design flows F12 and F14, the screens of a new record, the similar patient and the staff
// one-time password slip (cr-8-T15a): BA-50, BA-51, BA-53, BA-63 (R59 to R61, R70), DS-52, DS-57,
// DS-62; bugs cr-8-sit2-accessibility-3 and -mobile-3. (cr-11-T162) The form of T48: names in two
// fields, phones in three parts, no agreement tick, a refused form keeps every entry, and the
// Patients page that finds nobody offers a new record with the typed name: BA-91, BA-95, BA-110,
// BA-126, BA-139, DS-119. No test here books a visit. Every test makes its own records.
import { expect, test, type Page } from '@playwright/test'
import { must } from './cr2-support.js'
import {
  BASE,
  SEEDED,
  SEED_PASSWORD,
  VIEWS,
  admin,
  assistant,
  clientAddress,
  faDigits,
  handBackSearches,
  latinDigits,
  mobile,
  nationalCode,
  newPatient,
  patientByLast,
  sideways,
  uiSignIn,
  word,
} from './cr8-support.js'
import { gotoInSiteFont } from './site-font.js'

test.use({ baseURL: BASE, locale: 'fa' })
type Box = { x: number; y: number; width: number; height: number }
test.beforeEach(async ({ page }) => {
  await page.setExtraHTTPHeaders({ 'X-Forwarded-For': clientAddress() })
})

async function enlarge(page: Page) {
  await page.evaluate(() => {
    document.documentElement.style.fontSize = '200%'
    return document.fonts.ready
  })
}

async function newForm(page: Page, prefix = '/en') {
  await uiSignIn(page, SEEDED.assistant, SEED_PASSWORD, prefix)
  await expect(page).toHaveURL(new RegExp(`${prefix}/staff/$`))
  await gotoInSiteFont(page, `${prefix}/staff/day/`)
  await page.goto(`${prefix}/staff/patients/new/`)
}

async function fill(page: Page, last: string, tel = mobile()) {
  await page.getByLabel('First name', { exact: true }).fill('Sample')
  await page.getByLabel('Last name', { exact: true }).fill(last)
  await page.locator('#p-tel').fill(tel)
}
const submit = (page: Page) => page.getByRole('button', { name: 'Create the record' }).click()

for (const view of VIEWS) {
  test(`BA-50, BA-63, DS-57: a record with an account shows the number and one-time password once, with a slip that prints in both languages without the name, ${view.name}`, async ({
    page,
  }) => {
    await page.setViewportSize(view.viewport)
    await newForm(page)
    const last = word()
    await fill(page, last)
    await expect(page.getByLabel(/Create an account for this patient/)).toBeChecked()
    await submit(page)
    await expect(page.getByRole('button', { name: 'Print the sign-in slip' })).toBeVisible()
    const record = patientByLast(last)[0]
    const number = String(record?.number)
    const main = page.getByRole('main')
    expect(latinDigits(await main.innerText())).toContain(number)
    expect(await sideways(page)).toBe(0)

    await page.emulateMedia({ media: 'print' })
    const printed = latinDigits(await page.locator('body').innerText())
    for (const words of ['Sign in at', 'One-time password', 'Call the office:', 'رمز']) {
      expect(printed).toContain(words)
    }
    expect(printed).not.toContain(last)
    await page.emulateMedia({ media: 'screen' })

    await page.goto('/en/staff/day/')
    await expect(page.getByRole('main')).not.toContainText(last)
  })

  test(`BA-53, DS-62: a similar record is shown before saving, with what matched and focus on the heading; "someone else" creates it, ${view.name}`, async ({
    page,
  }) => {
    await page.setViewportSize(view.viewport)
    const desk = await assistant()
    const old = await newPatient(desk)
    await desk.close()
    await newForm(page)
    const last = word()
    await fill(page, last, old.tel)
    await submit(page)
    await expect(
      page.getByRole('heading', { level: 1, name: /similar details already exists/ }),
    ).toBeFocused()
    // A warning, not an error (cr-11-T117).
    await expect(page.getByRole('main').getByRole('status')).toBeVisible()
    const row = page.getByRole('listitem').filter({ hasText: old.last })
    await expect(row).toContainText('Similar:')
    await expect(row).toContainText(old.number)
    await expect(row.getByRole('link', { name: /It is this patient/ })).toHaveAttribute(
      'href',
      `/en/staff/patients/${String(old.id)}/`,
    )
    expect(patientByLast(last)).toHaveLength(0)
    expect(await sideways(page)).toBe(0)
    await page.getByRole('button', { name: /It is someone else/ }).click()
    await expect(page.getByRole('button', { name: 'Print the sign-in slip' })).toBeVisible()
    expect(patientByLast(last)).toHaveLength(1)
  })

  test(`BA-51: neither mobile nor email, a wrong national code are refused beside the fields, keeping what was typed; then it saves, ${view.name}`, async ({
    page,
  }) => {
    await page.setViewportSize(view.viewport)
    await newForm(page)
    const last = word()
    await page.getByLabel('First name', { exact: true }).fill('Sample')
    await page.getByLabel('Last name', { exact: true }).fill(last)
    await page.getByLabel('National code').fill(nationalCode(false))
    await submit(page)
    await expect(page.getByRole('alert')).toBeFocused()
    await expect(page.locator('#p-tel')).toHaveAttribute('aria-invalid', 'true')
    await expect(page.getByLabel('National code')).toHaveAttribute('aria-invalid', 'true')
    await expect(page.getByLabel('Last name', { exact: true })).toHaveValue(last)
    expect(await sideways(page)).toBe(0)
    expect(patientByLast(last)).toHaveLength(0)

    await page.getByLabel('National code').fill(faDigits(nationalCode()))
    await page.getByLabel('Email', { exact: true }).fill(`${word()}@example.com`)
    await page.getByLabel(/No account for now/).check()
    await submit(page)
    await expect(page).toHaveURL(/\/en\/staff\/patients\/\d+\/details\/$/)
    expect(patientByLast(last)).toHaveLength(1)
  })
}

test('DS-62, BA-51: the form asks only first name, last name and one of mobile or email, and the agreement is not asked of the office', async ({
  page,
}) => {
  await newForm(page)
  await expect(page.getByRole('main')).toContainText('At least one of these two.')
  await expect(page.locator('input[name="consent"]')).toHaveCount(0)
  await page.getByLabel('First name', { exact: true }).fill('Sample')
  await page.getByLabel('Last name', { exact: true }).fill('Sample')
  await page.locator('#p-tel').fill(mobile())
  await submit(page)
  await expect(page).toHaveURL(/\/en\/staff\/patients\/new\/$/)
})

for (const width of [320, 360]) {
  for (const prefix of ['', '/en']) {
    const lang = prefix === '' ? 'fa' : 'en'
    test(`DS-52: the new-record form and the similar page (${lang}) do not scroll sideways at ${String(width)} px and 200% text`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 800 })
      const desk = await assistant()
      const old = await newPatient(desk)
      await desk.close()
      await newForm(page, prefix)
      await enlarge(page)
      expect.soft(await sideways(page), 'form').toBe(0)
      await page.locator('input[name="first"]').fill('Sample')
      await page.locator('input[name="last"]').fill(word())
      await page.locator('input[name="tel"]').fill(old.tel)
      await page.locator('form.new-record button[type="submit"]').click()
      await expect(page.locator('[data-focus="heading"]')).toBeVisible()
      await enlarge(page)
      expect(await sideways(page), 'similar').toBe(0)
    })

    test(`cr-8-sit2-accessibility-3, -mobile-3: the one-time password page after sign-up (${lang}) does not scroll sideways at ${String(width)} px and 200% text`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 800 })
      await gotoInSiteFont(page, `${prefix}/sign-up/`)
      await page.locator('input[name="first"]').fill('Sample')
      await page.locator('input[name="last"]').fill(word())
      await page.locator('input[name="tel"]').fill(mobile())
      await page.locator('input[name="consent"]').check()
      await page.locator('form:has(input[name="consent"]) button[type="submit"]').click()
      await expect(page.locator('[data-otp]').first()).toBeVisible()
      await enlarge(page)
      expect(await sideways(page)).toBe(0)
    })

    test(`cr-8-sit2-accessibility-3: the staff one-time password page (${lang}) does not scroll sideways at ${String(width)} px and 200% text`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 800 })
      await newForm(page, prefix)
      await page.locator('input[name="first"]').fill('Sample')
      await page.locator('input[name="last"]').fill(word())
      await page.locator('input[name="tel"]').fill(mobile())
      await page.locator('form.new-record button[type="submit"]').click()
      await expect(page.locator('[data-otp]').first()).toBeVisible()
      await enlarge(page)
      expect(await sideways(page)).toBe(0)
    })
  }
}

const L = {
  fa: {
    prefix: '',
    first: 'نام',
    last: 'نام خانوادگی',
    mobile: 'شمارهٔ موبایل',
    country: 'کشور',
    code: 'کد کشور',
    number: 'شماره',
    iran: 'ایران، +98',
    iraq: 'عراق، +964',
    submit: 'ساختن پرونده',
    nid: 'کد ملی',
    father: 'نام پدر',
    email: 'ایمیل',
    city: 'شهر',
    address: 'نشانی',
    postal: 'کد پستی',
    passport: /^شمارهٔ گذرنامه/,
    emFirst: 'تماس ضروری: نام',
    emLast: 'تماس ضروری: نام خانوادگی',
    emRel: 'نسبت',
    emTel: 'تماس ضروری: شماره',
    landline: 'تلفن ثابت',
    day: 'روز',
    month: 'ماه',
    year: 'سال',
    female: 'زن',
    lang: 'زبان',
    insuranceNo: 'شمارهٔ بیمه',
    source: 'معرف',
    refName: 'نام پزشک یا بینایی‌سنج',
    noAccount: 'فعلاً بدون حساب',
    findLabel: 'جست‌وجوی بیمار',
    search: 'جست‌وجو',
    none: 'بیماری با این مشخصات پیدا نشد.',
    create: 'ساختن پروندهٔ تازه',
  },
  en: {
    prefix: '/en',
    first: 'First name',
    last: 'Last name',
    mobile: 'Mobile number',
    country: 'Country',
    code: 'Country code',
    number: 'Number',
    iran: 'Iran, +98',
    iraq: 'Iraq, +964',
    submit: 'Create the record',
    nid: 'National code',
    father: 'Father’s name',
    email: 'Email',
    city: 'City',
    address: 'Address',
    postal: 'Postal code',
    passport: /^Passport number/,
    emFirst: 'Emergency contact: first name',
    emLast: 'Emergency contact: last name',
    emRel: 'Relationship',
    emTel: 'Emergency contact: number',
    landline: 'Landline',
    day: 'Day',
    month: 'Month',
    year: 'Year',
    female: 'Female',
    lang: 'Language',
    insuranceNo: 'Insurance number',
    source: 'Referred by',
    refName: 'Name of the doctor or optometrist',
    noAccount: 'No account for now',
    findLabel: 'Find a patient',
    search: 'Search',
    none: 'No patient matches.',
    create: 'Create a new record',
  },
} as const

/** The three parts of one phone field, found by the field's own name. */
function phone(page: Page, t: (typeof L)['fa' | 'en'], legend: string) {
  const group = page.getByRole('group', { name: legend, exact: true })
  return {
    group,
    country: group.getByLabel(t.country, { exact: true }),
    code: group.getByLabel(t.code, { exact: true }),
    number: group.getByLabel(t.number, { exact: true }),
  }
}

for (const lang of ['fa', 'en'] as const) {
  const t = L[lang]
  for (const view of VIEWS) {
    test(`BA-91, BA-95, BA-110, BA-139, DS-119: the new-record form (${lang}, ${view.name}) has two name fields, phones in three parts opening with Iran +98, and no agreement tick`, async ({
      page,
    }) => {
      await page.setViewportSize(view.viewport)
      await newForm(page, t.prefix)
      await expect(page.getByLabel(t.first, { exact: true })).toBeVisible()
      await expect(page.getByLabel(t.last, { exact: true })).toBeVisible()
      for (const legend of [t.mobile, t.landline, t.emTel]) {
        const p = phone(page, t, legend)
        await expect(p.country).toHaveValue('IR')
        await expect(p.code).toHaveValue('98')
        await expect(p.number).toHaveValue('')
        await expect(p.group.getByRole('status')).toContainText(t.iran)
        // Country, code, number from left to right, in one row, in both languages.
        const boxes = await Promise.all(
          [p.country, p.code, p.number].map(async (f) => must(await f.boundingBox(), legend)),
        )
        const [a, b, c] = boxes as [Box, Box, Box]
        expect(a.x, legend).toBeLessThan(b.x)
        expect(b.x, legend).toBeLessThan(c.x)
        expect(Math.abs(a.y - c.y), legend).toBeLessThan(8)
      }
      // The only ticks on the form are none: the office never agrees for the patient.
      await expect(page.getByRole('main').getByRole('checkbox')).toHaveCount(0)
      await expect(page.getByRole('main').getByRole('link', { name: /privacy/ })).toHaveAttribute(
        'href',
        `${t.prefix}/privacy/`,
      )
      expect(await sideways(page)).toBe(0)
    })

    test(`BA-91, BA-95: a refused new-record form (${lang}, ${view.name}) keeps every entry, the phone's country included, and saves nothing`, async ({
      page,
    }) => {
      await page.setViewportSize(view.viewport)
      await newForm(page, t.prefix)
      const last = word()
      const wrong = nationalCode(false)
      const tel = phone(page, t, t.mobile)
      const emergency = phone(page, t, t.emTel)
      const typed: [string | RegExp, string][] = [
        [t.first, 'Anne-Marie'],
        [t.last, last],
        [t.email, `${word()}@example.com`],
        [t.father, 'Sample'],
        [t.nid, wrong],
        [t.passport, 'X1234567'],
        [t.city, 'Sample city'],
        [t.address, 'Sample street 1'],
        [t.postal, '1234567890'],
        [t.emFirst, 'Sample'],
        [t.emLast, word()],
        [t.emRel, 'sister'],
        [t.insuranceNo, '42'],
        [t.refName, 'Sample referrer'],
      ]
      for (const [label, value] of typed) {
        await page.getByLabel(label, { exact: true }).fill(value)
      }
      // The referring name is kept with the "doctor or optometrist" source only (R92).
      await page.getByLabel(t.source, { exact: true }).selectOption('doctor')
      await tel.country.selectOption('IQ')
      await expect(tel.code).toHaveValue('964')
      await expect(tel.group.getByRole('status')).toContainText(t.iraq)
      await tel.number.fill('7701234567')
      await emergency.number.fill('09120001234')
      await phone(page, t, t.landline).number.fill('02122334455')
      await page.getByLabel(t.day, { exact: true }).fill('5')
      await page.getByLabel(t.month, { exact: true }).selectOption('2')
      await page.getByLabel(t.year, { exact: true }).fill(lang === 'fa' ? '1360' : '1981')
      await page.getByLabel(t.female, { exact: true }).check()
      await page.getByLabel(t.lang, { exact: true }).selectOption('ar')
      await page.getByLabel(t.noAccount, { exact: true }).check()
      await page.getByRole('button', { name: t.submit, exact: true }).click()

      await expect(page.getByRole('alert')).toBeFocused()
      await expect(page.getByLabel(t.nid, { exact: true })).toHaveAttribute('aria-invalid', 'true')
      for (const [label, value] of typed) {
        await expect(page.getByLabel(label, { exact: true }), String(label)).toHaveValue(value)
      }
      await expect(tel.country).toHaveValue('IQ')
      await expect(tel.code).toHaveValue('964')
      await expect(tel.number).toHaveValue('7701234567')
      await expect(emergency.number).toHaveValue('09120001234')
      await expect(phone(page, t, t.landline).number).toHaveValue('02122334455')
      await expect(page.getByLabel(t.day, { exact: true })).toHaveValue('5')
      await expect(page.getByLabel(t.month, { exact: true })).toHaveValue('2')
      await expect(page.getByLabel(t.female, { exact: true })).toBeChecked()
      await expect(page.getByLabel(t.lang, { exact: true })).toHaveValue('ar')
      await expect(page.getByLabel(t.source, { exact: true })).toHaveValue('doctor')
      await expect(page.getByLabel(t.noAccount, { exact: true })).toBeChecked()
      expect(await sideways(page)).toBe(0)
      expect(patientByLast(last)).toHaveLength(0)
    })
  }

  test(`BA-91: a digit, a Cyrillic letter or a mix of scripts in a name is refused beside the field (${lang}) and what was typed stays`, async ({
    page,
  }) => {
    await newForm(page, t.prefix)
    for (const [first, last, bad] of [
      ['Ali2', word(), t.first],
      ['Алишер', word(), t.first],
      ['علی', word(), t.last],
    ] as const) {
      await page.goto(`${t.prefix}/staff/patients/new/`)
      await page.getByLabel(t.first, { exact: true }).fill(first)
      await page.getByLabel(t.last, { exact: true }).fill(last)
      await phone(page, t, t.mobile).number.fill(mobile())
      await page.getByRole('button', { name: t.submit, exact: true }).click()
      await expect(page.getByRole('alert')).toBeFocused()
      await expect(page.getByLabel(bad, { exact: true })).toHaveAttribute('aria-invalid', 'true')
      await expect(page.getByLabel(t.first, { exact: true })).toHaveValue(first)
      await expect(page.getByLabel(t.last, { exact: true })).toHaveValue(last)
      expect(patientByLast(last)).toHaveLength(0)
    }
  })

  test(`BA-95: an Iraqi number typed on the new record (${lang}) is stored with its code and shown with it`, async ({
    page,
  }) => {
    await newForm(page, t.prefix)
    const last = word()
    const rest = mobile().slice(4)
    await page.getByLabel(t.first, { exact: true }).fill('Sample')
    await page.getByLabel(t.last, { exact: true }).fill(last)
    const tel = phone(page, t, t.mobile)
    await tel.country.selectOption('IQ')
    await tel.number.fill(`770${rest}`)
    await page.getByLabel(t.noAccount, { exact: true }).check()
    await page.getByRole('button', { name: t.submit, exact: true }).click()
    await expect(page).toHaveURL(new RegExp(`${t.prefix}/staff/patients/\\d+/details/$`))
    expect(String(patientByLast(last)[0]?.mobile)).toBe(`+964770${rest}`)
    const shown = latinDigits(await page.getByRole('main').innerText()).replace(/\s/g, '')
    expect(shown).toContain(`+964770${rest}`)
  })

  for (const view of VIEWS) {
    test(`BA-126: the Patients page (${lang}, ${view.name}) finds nobody and offers a new record with the typed name, which stays out of the address`, async ({
      page,
    }) => {
      await page.setViewportSize(view.viewport)
      await newForm(page, t.prefix)
      await page.goto(`${t.prefix}/staff/find/`)
      const [first, last] = [word(), word()]
      handBackSearches()
      await page.getByRole('combobox', { name: t.findLabel }).fill(`${first} ${last}`)
      await page.getByRole('button', { name: t.search, exact: true }).click()
      await expect(page.getByRole('main').getByText(t.none, { exact: true })).toBeVisible()
      await page.getByRole('button', { name: t.create }).click()
      await expect(page.getByLabel(t.first, { exact: true })).toHaveValue(first)
      await expect(page.getByLabel(t.last, { exact: true })).toHaveValue(last)
      expect(page.url()).toContain(`${t.prefix}/staff/patients/new/`)
      expect(page.url()).not.toContain(last)
      expect(patientByLast(last)).toHaveLength(0)
    })
  }
}

test('BA-126: the admin who finds nobody is offered a new record, and a doctor is not', async ({
  page,
}) => {
  const boss = await admin()
  const csrf = await boss.csrf()
  handBackSearches()
  const answer = await boss.send('/en/staff/find/', { csrf, q: `${word()} ${word()}` })
  const html = await answer.text()
  expect(html).toContain('No patient matches.')
  expect(html).toContain('name="start"')
  await boss.close()

  await uiSignIn(page, SEEDED.doctor, SEED_PASSWORD, '/en')
  await expect(page).toHaveURL(/\/en\/staff\/$/)
  await page.goto('/en/staff/find/')
  handBackSearches()
  await page.getByRole('combobox', { name: 'Find a patient' }).fill(`${word()} ${word()}`)
  await page.getByRole('button', { name: 'Search', exact: true }).click()
  await expect(
    page.getByRole('main').getByText('No patient matches.', { exact: true }),
  ).toBeVisible()
  await expect(page.getByRole('button', { name: 'Create a new record' })).toHaveCount(0)
  await expect(page.getByRole('link', { name: 'Create a new record' })).toHaveCount(0)
})

// (cr-11-T70, R105, DS-130) What the similar page offers for an email. That the button adds it, and
// that opening a record changes nothing, is cr11-email.spec.ts's (BA-115).
for (const [prefix, button] of [
  ['', 'باز کردن پرونده و افزودن ایمیل'],
  ['/en', 'Open the record and add the email'],
] as const) {
  const lang = prefix === '' ? 'fa' : 'en'
  test(`BA-115: with no email typed, or one that is not an address, no record offers to add it (${lang})`, async ({
    page,
  }) => {
    const desk = await assistant()
    const old = await newPatient(desk)
    await desk.close()
    await newForm(page, prefix)
    for (const typed of ['', 'sample@']) {
      await page.goto(`${prefix}/staff/patients/new/`)
      await page.locator('input[name="first"]').fill('Sample')
      await page.locator('input[name="last"]').fill(word())
      await page.locator('input[name="tel"]').fill(old.tel)
      await page.locator('input[name="email"]').fill(typed)
      await page.locator('form.new-record button[type="submit"]').click()
      if (typed === '') {
        await expect(page.getByRole('listitem').filter({ hasText: old.last })).toBeVisible()
      } else {
        // The form comes back with the address refused; there is no similar page yet.
        await expect(page.getByRole('alert')).toBeFocused()
      }
      await expect(page.getByRole('button', { name: button })).toHaveCount(0)
    }
  })

  test(`DS-130: a 36-character email on the similar page wraps at 320 px and 200% text (${lang})`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 800 })
    const email = `${word()}.${word()}.${word().slice(0, 6)}@example.com`
    expect(email).toHaveLength(36)
    const desk = await assistant()
    const old = await newPatient(desk, { email })
    await desk.close()
    await newForm(page, prefix)
    await page.locator('input[name="first"]').fill('Sample')
    await page.locator('input[name="last"]').fill(word())
    await page.locator('input[name="tel"]').fill(old.tel)
    await page.locator('input[name="email"]').fill(`x${email.slice(1)}`)
    await page.locator('form.new-record button[type="submit"]').click()
    await expect(page.getByRole('listitem').filter({ hasText: old.last })).toContainText(email)
    await enlarge(page)
    expect(await sideways(page)).toBe(0)
  })
}
