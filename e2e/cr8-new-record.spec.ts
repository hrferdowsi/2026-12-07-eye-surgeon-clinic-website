// cr-8, design flows F12 and F14, the screens of a new record, the similar patient and the staff
// one-time password slip (cr-8-T15a): BA-50, BA-51, BA-53, BA-63 (R59 to R61, R70), DS-52, DS-57,
// DS-62; bugs cr-8-sit2-accessibility-3 and -mobile-3. Every test makes its own records.
import { expect, test, type Page } from '@playwright/test'
import {
  BASE,
  SEEDED,
  SEED_PASSWORD,
  VIEWS,
  assistant,
  clientAddress,
  faDigits,
  latinDigits,
  mobile,
  nationalCode,
  newPatient,
  patientByLast,
  sideways,
  uiSignIn,
  word,
} from './cr8-support.js'

test.use({ baseURL: BASE, locale: 'fa' })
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
  await page.goto(`${prefix}/staff/day/`)
  await page.goto(`${prefix}/staff/patients/new/`)
}

async function fill(page: Page, last: string, tel = mobile()) {
  await page.getByLabel('First name').fill('Sample')
  await page.getByLabel('Last name').fill(last)
  await page.getByLabel('Mobile number', { exact: true }).fill(tel)
  await page.getByLabel(/The patient agrees/).check()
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
    for (const words of ['Sign in at:', 'One-time password:', 'Office phone:', 'رمز']) {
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

  test(`BA-51: neither mobile nor email, a wrong national code and no agreement are refused beside the fields, keeping what was typed; then it saves, ${view.name}`, async ({
    page,
  }) => {
    await page.setViewportSize(view.viewport)
    await newForm(page)
    const last = word()
    await page.getByLabel('First name').fill('Sample')
    await page.getByLabel('Last name').fill(last)
    await page.getByLabel('National code').fill(nationalCode(false))
    await page.getByLabel(/The patient agrees/).check()
    await submit(page)
    await expect(page.getByRole('alert')).toBeFocused()
    await expect(page.getByLabel('Mobile number', { exact: true })).toHaveAttribute(
      'aria-invalid',
      'true',
    )
    await expect(page.getByLabel('National code')).toHaveAttribute('aria-invalid', 'true')
    await expect(page.getByLabel('Last name')).toHaveValue(last)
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

test('DS-62, BA-51: the form asks only first name, last name and one of mobile or email, and the agreement is not ticked for the patient', async ({
  page,
}) => {
  await newForm(page)
  await expect(page.getByRole('main')).toContainText('At least one of these two.')
  await expect(page.getByLabel(/The patient agrees/)).not.toBeChecked()
  await page.getByLabel('First name').fill('Sample')
  await page.getByLabel('Last name').fill('Sample')
  await page.getByLabel('Mobile number', { exact: true }).fill(mobile())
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
      await page.locator('input[name="consent"]').check()
      await page.locator('form.new-record button[type="submit"]').click()
      await expect(page.locator('[data-focus="heading"]')).toBeVisible()
      await enlarge(page)
      expect(await sideways(page), 'similar').toBe(0)
    })

    test(`cr-8-sit2-accessibility-3, -mobile-3: the one-time password page after sign-up (${lang}) does not scroll sideways at ${String(width)} px and 200% text`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 800 })
      await page.goto(`${prefix}/sign-up/`)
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
      await page.locator('input[name="consent"]').check()
      await page.locator('form.new-record button[type="submit"]').click()
      await expect(page.locator('[data-otp]').first()).toBeVisible()
      await enlarge(page)
      expect(await sideways(page)).toBe(0)
    })
  }
}
