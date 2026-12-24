// cr-8 test fix round 1 (cr-8-T46): one test for each bug of cr-8-T44 and cr-8-T45 that no other
// spec held (test/cr-8/triage-r1.md; cr-8-sit11-regression-1 is in cr8-sit11.spec.ts). Every test
// makes the records and bookings it changes.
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
  doctor,
  newPatient,
  officeBooking,
  patientByLast,
  patientWithLogin,
  sideways,
  sql,
  uiSignIn,
  word,
} from './cr8-support.js'

test.use({ baseURL: BASE, locale: 'en' })
test.beforeEach(async ({ page }) => {
  await page.setExtraHTTPHeaders({ 'X-Forwarded-For': clientAddress() })
})

async function signInStaff(page: Page, user: string) {
  await uiSignIn(page, user, SEED_PASSWORD, '/en')
  await expect(page).toHaveURL(/\/en\/staff\//)
}

/** An office booking moved to a day of the server's fixed week (its today is 2026-12-12). The
 *  time is early in the morning and made from the id, so no two tests share it. */
async function bookingOn(date: '2026-12-12' | '2026-12-13') {
  const b = await officeBooking()
  const at = Date.parse(`${date}T05:00:00+03:30`) / 1000 + b.id
  sql(
    `UPDATE booking SET starts_at = ${String(at)}, ends_at = ${String(at + 1)} WHERE id = ${String(b.id)}`,
  )
  return b
}

const visitOf = (booking: number) =>
  must(
    sql(`SELECT patient_id, visit_state, arrived_at FROM booking WHERE id = ${String(booking)}`)[0],
    'the booking',
  )

/** The last name the desk form takes from a booking's name. */
const lastOf = (name: string) => must(name.split(' ').at(-1), 'a last name')

async function openDeskForm(page: Page, booking: number) {
  await signInStaff(page, SEEDED.assistant)
  await page.goto(`/en/staff/bookings/${String(booking)}/new-patient/`)
  await expect(page.getByLabel('Last name')).not.toHaveValue('')
}

async function createRecord(page: Page) {
  await page.getByLabel(/The patient agrees/).check()
  await page.getByRole('button', { name: 'Create the record' }).click()
}

const slip = (page: Page) => page.getByRole('button', { name: 'Print the sign-in slip' })

for (const view of VIEWS) {
  for (const account of ['without an account', 'with a new account'] as const) {
    test(`bug cr-8-functional-p1-01, R70, BA-63: a new record ${account} for tomorrow's booking leaves it Booked, ${view.name}`, async ({
      page,
    }) => {
      const b = await bookingOn('2026-12-13')
      await page.setViewportSize(view.viewport)
      await openDeskForm(page, b.id)
      await page
        .getByRole('radio', {
          name: account === 'without an account' ? /No account for now/ : /Create an account/,
        })
        .check()
      await createRecord(page)
      if (account === 'with a new account') await expect(slip(page)).toBeVisible()
      else await expect(page.getByRole('status')).toContainText('until the patient arrives')
      const record = must(patientByLast(lastOf(b.name))[0], 'the new record')
      expect(visitOf(b.id).patient_id, 'the booking is linked').toBe(record.id)
      expect([null, 'booked']).toContain(visitOf(b.id).visit_state)
      expect(visitOf(b.id).arrived_at).toBeNull()
    })
  }

  test(`bug cr-8-functional-p1-01, R70: a new record for today's booking marks it arrived, ${view.name}`, async ({
    page,
  }) => {
    const b = await bookingOn('2026-12-12')
    await page.setViewportSize(view.viewport)
    await openDeskForm(page, b.id)
    await page.getByRole('radio', { name: /No account for now/ }).check()
    await createRecord(page)
    await expect(page.getByRole('status')).toBeVisible()
    expect(visitOf(b.id).visit_state).toBe('arrived')
    expect(visitOf(b.id).arrived_at).not.toBeNull()
  })

  test(`bug cr-8-audience-1-p1-1, R70: the desk new-record form has "make a new account" chosen, and saving shows the one-time password, ${view.name}`, async ({
    page,
  }) => {
    const b = await bookingOn('2026-12-12')
    await page.setViewportSize(view.viewport)
    await openDeskForm(page, b.id)
    await expect(page.getByRole('radio', { name: /Create an account/ })).toBeChecked()
    expect(await sideways(page)).toBe(0)
    await createRecord(page)
    await expect(slip(page)).toBeVisible()
    await expect(page.locator('[data-otp]').first()).toBeVisible()
    expect(await sideways(page)).toBe(0)
  })

  test(`bug cr-8-audience-2-p1-1, R95, DS-85: after an operation the patient's home shows the doctor's next check-up and line, and no past date, ${view.name}`, async ({
    page,
  }) => {
    const [desk, doc] = await Promise.all([assistant(), doctor()])
    const p = await patientWithLogin(desk)
    const path = `/en/staff/patients/${String(p.id)}/path/`
    // Operated two days before the server's today: the check-up proposed for a day later is past.
    const operated = await doc.post(path, {
      stage: 'operated',
      year: '2026',
      month: '12',
      day: '10',
    })
    expect(operated.status()).toBe(303)
    const line = `Line ${word()}`
    const next = await doc.post(`${path}next-step/`, {
      op: 'set',
      year: '2026',
      month: '12',
      day: '27',
      note: line,
    })
    expect(next.status()).toBe(303)
    await Promise.all([desk.close(), doc.close(), p.actor.close()])
    await page.setViewportSize(view.viewport)
    await uiSignIn(page, p.number, p.password, '/en')
    const step = page.getByRole('region', { name: 'Next step' })
    await expect(step).toContainText(line)
    await expect(step).toContainText('27 December 2026')
    await expect(page.getByRole('main')).not.toContainText(/\b(10|11) December/)
    expect(await sideways(page)).toBe(0)
  })

  test(`bug cr-8-sit11-functional-1, R63, BA-55: the merge compare shows each record's mobile and email, ${view.name}`, async ({
    page,
  }) => {
    const desk = await assistant()
    const emails = [`${word()}@example.com`, `${word()}@example.com`] as const
    const keep = await newPatient(desk, { email: emails[0] })
    const other = await newPatient(desk, { email: emails[1] })
    await desk.close()
    await page.setViewportSize(view.viewport)
    await signInStaff(page, SEEDED.admin)
    await page.goto('/en/staff/admin/merge/')
    await page.getByLabel('Record that stays (record number)').fill(keep.number)
    await page.getByLabel('Record merged into it (record number)').fill(other.number)
    await page.getByRole('button', { name: 'Show side by side' }).click()
    const cells = (name: string) =>
      page
        .getByRole('row')
        .filter({ has: page.getByRole('rowheader', { name, exact: true }) })
        .getByRole('cell')
    // The number as typed, however the page groups it or writes its country code.
    const digits = async (n: number) =>
      (await cells('Mobile number').nth(n).innerText()).replace(/\D/g, '')
    await expect(cells('Email')).toHaveText([emails[0], emails[1]])
    expect(await digits(0)).toContain(keep.tel.slice(1))
    expect(await digits(1)).toContain(other.tel.slice(1))
    expect(await sideways(page)).toBe(0)
  })

  test(`bug cr-8-sit11-functional-4, BA-55: after a merge the history shows both record numbers, and the old number finds its lines, ${view.name}`, async ({
    page,
  }) => {
    const [desk, boss] = await Promise.all([assistant(), admin()])
    const keep = await newPatient(desk)
    const old = await newPatient(desk)
    const merged = await boss.post('/en/staff/admin/merge/confirm/', {
      keep: String(keep.id),
      other: String(old.id),
      sure: 'yes',
    })
    expect(merged.status()).toBe(303)
    await Promise.all([desk.close(), boss.close()])
    await page.setViewportSize(view.viewport)
    await signInStaff(page, SEEDED.admin)
    const shown = (number: string) => `${number.slice(0, 3)} ${number.slice(3)}`
    const table = page.getByRole('table')
    const line = (action: string) => table.getByRole('row').filter({ hasText: action })
    const find = async (number: string) => {
      await page.goto('/en/staff/admin/audit/')
      await page.getByLabel('Record number').fill(number)
      await page.getByRole('button', { name: 'Show', exact: true }).click()
      await expect(line('Records merged').first()).toBeVisible()
    }
    await find(old.number)
    await expect(line('Record created')).toContainText(shown(old.number))
    await expect(line('Records merged').filter({ hasText: shown(old.number) })).not.toHaveCount(0)
    expect(await sideways(page)).toBe(0)
    await find(keep.number)
    await expect(line('Records merged').filter({ hasText: shown(keep.number) })).not.toHaveCount(0)
  })

  test(`bug cr-8-sit11-mobile-3, DS-84, R91: "Book" on a check-up keeps "Check-up after an operation" chosen, and saves that reason, ${view.name}`, async ({
    page,
  }) => {
    const [desk, doc] = await Promise.all([assistant(), doctor()])
    const p = await newPatient(desk)
    const set = await doc.post(`/en/staff/patients/${String(p.id)}/path/`, {
      stage: 'operated',
      year: '2026',
      month: '12',
      day: '12',
    })
    expect(set.status()).toBe(303)
    await Promise.all([desk.close(), doc.close()])
    await page.setViewportSize(view.viewport)
    await signInStaff(page, SEEDED.assistant)
    const reason = page.getByLabel(/^Reason/)
    // Another test can take the chosen time first; then the check-up is opened again.
    await expect(async () => {
      await page.goto('/en/staff/follow-ups/')
      const row = page.getByRole('listitem').filter({ hasText: p.last }).first()
      await row.getByRole('link', { name: 'Book' }).click({ timeout: 5_000 })
      await expect(reason.locator('option:checked')).toHaveText(/^Check-up after an operation/, {
        timeout: 5_000,
      })
      await page
        .getByRole('group', { name: 'Is this booking for a child?' })
        .getByRole('radio', { name: 'No' })
        .check()
      expect(await sideways(page)).toBe(0)
      await page.getByRole('button', { name: 'Save the booking' }).click()
      await expect(page).not.toHaveURL(/\/follow-ups\/\d+\/book\/$|\/staff\/bookings\/$/, {
        timeout: 5_000,
      })
    }).toPass({ timeout: 60_000 })
    expect(sql(`SELECT reason FROM booking WHERE patient_id = ${String(p.id)}`)).toEqual([
      { reason: 'post-op' },
    ])
  })
}
