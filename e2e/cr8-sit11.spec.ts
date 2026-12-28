// cr-8 SIT round 11: the admin's requests, change requests, merge, record, history and figures
// screens (cr-8-T40 part 2; BA-55, BA-56, BA-74, BA-75, BA-77, BA-79, BA-88, DS-78, DS-79, DS-81),
// the thanks state (DS-86, BA-87), "Book" on a follow-up (BA-85), a refused payment (BA-72) and
// the sit 9 fixes that no other spec holds. Every test makes the records it changes.
import { expect, test, type Page } from '@playwright/test'
import { must } from './cr2-support.js'
import {
  Actor,
  BASE,
  SEEDED,
  SEED_PASSWORD,
  VIEWS,
  admin,
  assistant,
  clientAddress,
  doctor,
  loginIdOf,
  newPatient,
  newStaff,
  officeBooking,
  patientWithLogin,
  q,
  sideways,
  sql,
  uiSignIn,
  word,
} from './cr8-support.js'

test.use({ baseURL: BASE, locale: 'en' })
test.beforeEach(async ({ page }) => {
  await page.setExtraHTTPHeaders({ 'X-Forwarded-For': clientAddress() })
})

const PHONE = must(VIEWS[0], 'the phone view')

async function signInStaff(page: Page, user: string, password = SEED_PASSWORD) {
  await uiSignIn(page, user, password, '/en')
  await expect(page).toHaveURL(/\/en\/staff\//)
}

async function signInPatient(page: Page, p: { number: string; password: string }) {
  await uiSignIn(page, p.number, p.password, '/en')
  await expect(page).toHaveURL(/\/en\/portal\/$/)
}

async function patientOnly(desk: Actor) {
  const p = await patientWithLogin(desk)
  await p.actor.close()
  return p
}

async function bookedFor(patient: number) {
  const b = await officeBooking()
  sql(`UPDATE booking SET patient_id = ${String(patient)} WHERE id = ${String(b.id)}`)
  return b
}

/** A visit marked "seen" two days before the server's fixed clock. */
async function seenVisit(patient: number) {
  const b = await bookedFor(patient)
  const at = Date.parse('2026-12-10T10:00:00+03:30') / 1000 + (b.id % 900)
  sql(
    `UPDATE booking SET starts_at = ${String(at)}, ends_at = ${String(at + 900)}, visit_state = 'seen', arrived_at = ${String(at)}, seen_at = ${String(at + 900)} WHERE id = ${String(b.id)}`,
  )
  return b
}

/** DS-64: the one button of the record's page that asks "archive" or "delete" once more (a
 *  disclosure's summary, so it has no button role in every browser). */
const askButton = (page: Page, name: string) =>
  page.locator('summary').filter({ hasText: new RegExp(`^${name}$`) })

const requestBy = (reason: string) =>
  sql(`SELECT id, status FROM admin_request WHERE reason = ${q(reason)}`)[0]

// ---- cr-8-T40 part 2: requests to the admin ----

for (const view of VIEWS) {
  test(`BA-74, DS-79: the admin filters the requests, cannot decline without a reason, archives the record from the request and the assistant reads "done", ${view.name}`, async ({
    page,
  }) => {
    const desk = await assistant()
    const p = await newPatient(desk)
    const reason = `Sample ${word()}`
    const raised = await desk.post('/staff/admin-requests/', {
      kind: 'archive',
      reason,
      patient: String(p.id),
    })
    expect(raised.status()).toBe(303)
    await page.setViewportSize(view.viewport)
    await signInStaff(page, SEEDED.admin)
    await page.goto('/en/staff/admin-requests/')
    await page.getByLabel('Kind').selectOption({ label: 'Archive a record' })
    await page.getByRole('button', { name: 'Show', exact: true }).click()
    const entry = page.getByRole('listitem').filter({ hasText: reason })
    await expect(entry).toContainText('Archive a record')
    expect(page.url()).not.toContain('archive')
    expect(await sideways(page)).toBe(0)

    await entry.getByRole('link', { name: 'Archive or delete' }).click()
    await expect(page).toHaveURL(/\/details\//)
    // DS-64: one button, which asks once more in a dialog (the page's script, so wait for it)
    await page.waitForLoadState('load')
    await askButton(page, 'Archive the record').click()
    const dialog = page.getByRole('alertdialog')
    await dialog.getByRole('button', { name: 'Archive it' }).click()
    await expect(page.getByRole('alert')).toContainText('Write the reason.')
    await dialog.getByLabel('Reason').fill('Sample: asked by the office')
    await dialog.getByLabel('I am sure.').check()
    await dialog.getByRole('button', { name: 'Archive it' }).click()
    await expect(page.getByRole('button', { name: 'Restore the record' })).toBeVisible()
    await expect(askButton(page, 'Archive the record')).toHaveCount(0)
    expect(
      sql(`SELECT archived_at IS NOT NULL AS archived FROM patient WHERE id = ${String(p.id)}`),
    ).toEqual([{ archived: 1 }])
    expect(await sideways(page)).toBe(0)

    await page.goto('/en/staff/admin-requests/')
    await entry.getByRole('button', { name: 'Done', exact: true }).click()
    await expect(entry).toContainText('Done')
    expect(requestBy(reason)?.status).toBe('done')

    const own = await (await desk.get('/en/staff/admin-requests/')).text()
    expect(own).toContain(reason)
    expect(own).toContain(': done.')
    expect(own).toContain('sent the request.')
    await desk.close()
  })

  test(`BA-75, DS-78: the patient asks for a new landline, the assistant compares old and new and approves, ${view.name}`, async ({
    page,
  }) => {
    const desk = await assistant()
    const p = await patientOnly(desk)
    await desk.close()
    await page.setViewportSize(view.viewport)
    await signInPatient(page, p)
    await page.goto('/en/portal/details/change/')
    await page.getByLabel(/^Landline/).fill('02188000111')
    await page.getByRole('button', { name: 'Send the request' }).click()
    await expect(page.getByRole('main')).toContainText('Waiting for the office')

    await page.context().clearCookies()
    await signInStaff(page, SEEDED.assistant)
    await page.goto('/en/staff/change-requests/')
    const card = page.getByRole('region', { name: new RegExp(p.last) }).first()
    const table = card.getByRole('table')
    await expect(table.getByRole('columnheader')).toHaveText(['Detail', 'Now', 'Patient asks for'])
    await expect(table.getByRole('row', { name: /Landline/ })).toContainText('Not recorded')
    expect(await sideways(page)).toBe(0)
    await card.getByRole('button', { name: 'Approve: change the details' }).click()
    await expect(page.getByRole('main')).not.toContainText(p.last)
    expect(
      String(sql(`SELECT landline FROM patient WHERE id = ${String(p.id)}`)[0]?.landline),
    ).toContain('2188000111')
  })

  test(`BA-55, DS-64: the admin compares two records, must tick the box, and merges them, ${view.name}`, async ({
    page,
  }) => {
    const desk = await assistant()
    const keep = await newPatient(desk)
    const other = await newPatient(desk)
    await desk.close()
    await page.setViewportSize(view.viewport)
    await signInStaff(page, SEEDED.admin)
    await page.goto('/en/staff/admin/merge/')
    await page.getByLabel('Record that stays (patient number)').fill(keep.number)
    await page.getByLabel('Record merged into it (patient number)').fill(other.number)
    await page.getByRole('button', { name: 'Show side by side' }).click()
    const main = page.getByRole('main')
    await expect(main).toContainText('This cannot be undone.')
    await expect(main).toContainText('What moves: 0 visits, 0 notes, 0 messages, 0 payments')
    await expect(main.getByRole('table')).toContainText(other.last)
    expect(await sideways(page)).toBe(0)
    await page.getByRole('button', { name: 'Merge them' }).click()
    await expect(page.getByRole('alert')).toContainText(
      'confirm that you have checked both records',
    )
    await expect(page.getByRole('alert')).toBeFocused()
    await page.getByRole('checkbox', { name: /checked both records/ }).check()
    await page.getByRole('button', { name: 'Merge them' }).click()
    await expect(page).toHaveURL(new RegExp(`/en/staff/patients/${String(keep.id)}/`))
    expect(sql(`SELECT merged_into FROM patient WHERE id = ${String(other.id)}`)[0]).toEqual({
      merged_into: keep.id,
    })
  })

  test(`BA-56, DS-64: the admin restores and deletes on the record; delete asks for a reason and a tick; an assistant has neither, ${view.name}`, async ({
    page,
  }) => {
    const [desk, boss] = await Promise.all([assistant(), admin()])
    const p = await newPatient(desk)
    const archived = await boss.post(`/staff/admin/patients/${String(p.id)}/archive/`, {
      sure: 'yes',
      reason: 'Sample',
    })
    expect(archived.status()).toBe(303)
    const seenByDesk = await (await desk.get(`/en/staff/patients/${String(p.id)}/details/`)).text()
    expect(seenByDesk).not.toContain('Delete the record')
    expect(seenByDesk).not.toContain('Restore the record')
    await Promise.all([desk.close(), boss.close()])
    await page.setViewportSize(view.viewport)
    await signInStaff(page, SEEDED.admin)
    await page.goto(`/en/staff/patients/${String(p.id)}/details/`)
    await page.getByRole('button', { name: 'Restore the record' }).click()
    await expect(askButton(page, 'Archive the record')).toBeVisible()
    await expect(page.getByRole('button', { name: 'Restore the record' })).toHaveCount(0)
    expect(sql(`SELECT archived_at FROM patient WHERE id = ${String(p.id)}`)).toEqual([
      { archived_at: null },
    ])
    expect(await sideways(page)).toBe(0)
    await page.waitForLoadState('load')
    await askButton(page, 'Delete the record').click()
    const dialog = page.getByRole('alertdialog')
    await expect(dialog).toContainText('A deletion cannot be undone.')
    expect(await sideways(page)).toBe(0)
    await dialog.getByRole('button', { name: 'Delete it' }).click()
    await expect(page.getByRole('alert')).toContainText('Confirm that you are sure.')
    await expect(page.getByRole('alert')).toBeFocused()
    await dialog.getByLabel('Reason').fill('Sample: made by mistake')
    await dialog.getByLabel('I am sure.').check()
    await dialog.getByRole('button', { name: 'Delete it' }).click()
    await expect(page).toHaveURL(/\/en\/staff\/admin\/$/)
    const gone = await page.goto(`/en/staff/patients/${String(p.id)}/details/`)
    expect(gone?.status()).toBe(404)
  })

  test(`BA-79, R88: the history filters by record number, keeps it out of the address and offers no way to change a line, ${view.name}`, async ({
    page,
  }) => {
    const desk = await assistant()
    const p = await newPatient(desk)
    await desk.close()
    await page.setViewportSize(view.viewport)
    await signInStaff(page, SEEDED.admin)
    await page.goto('/en/staff/admin/audit/')
    await page.getByLabel('Record number').fill(p.number)
    await page.getByRole('button', { name: 'Show', exact: true }).click()
    const table = page.getByRole('table')
    await expect(table.getByRole('row')).toHaveCount(2)
    await expect(table).toContainText('Record created')
    await expect(table).toContainText('(Assistant)')
    expect(page.url()).not.toContain(p.number)
    expect(await sideways(page)).toBe(0)
    await expect(table.getByRole('button')).toHaveCount(0)
    await expect(table.getByRole('textbox')).toHaveCount(0)
  })
}

// A test of its own, so the flows above stay checked while the bug is open.
for (const view of VIEWS) {
  test(`bug cr-8-sit11-regression-1, BA-74, BA-75, WCAG 3.3.1: "Not done" and "Decline" without a reason say what to do, ${view.name}`, async ({
    page,
  }) => {
    const desk = await assistant()
    const p = await patientWithLogin(desk)
    const reason = `Sample ${word()}`
    expect((await desk.post('/staff/admin-requests/', { kind: 'general', reason })).status()).toBe(
      303,
    )
    const sent = await p.actor.post('/en/portal/details/change/', {
      tel: p.tel,
      landline: '02188000222',
    })
    expect(sent.status()).toBe(303)
    await Promise.all([desk.close(), p.actor.close()])
    await page.setViewportSize(view.viewport)
    await signInStaff(page, SEEDED.admin)
    for (const [path, holder, button] of [
      [
        '/en/staff/admin-requests/',
        page.getByRole('listitem').filter({ hasText: reason }),
        'Not done',
      ],
      [
        '/en/staff/change-requests/',
        page.getByRole('region', { name: new RegExp(p.last) }).first(),
        'Decline',
      ],
    ] as const) {
      await page.goto(path)
      await holder.getByRole('button', { name: button }).click()
      await expect(page.getByRole('alert'), path).toContainText('why it is not done')
      await expect(page.getByRole('alert'), path).toBeFocused()
    }
  })
}

// ---- cr-8-T40 part 2: figures (R85, R97) ----

// A past year nothing else uses: the figures count new patients of every doctor in the period.
for (const [view, first] of [
  [must(VIEWS[0], 'phone'), 1950],
  [must(VIEWS[1], 'desktop'), 1985],
] as const) {
  test(`BA-77, BA-88, DS-81: the figures of one doctor and period equal the rows made for them, ${view.name}`, async ({
    page,
  }) => {
    const year = first + Math.floor(Math.random() * 30)
    const [doc, desk] = await Promise.all([newStaff('doctor'), assistant()])
    const login = loginIdOf(doc.email)
    const dr = Number(
      must(sql(`SELECT id FROM doctor WHERE login_id = ${String(login)}`)[0], 'doctor').id,
    )
    const p = await newPatient(desk)
    await desk.close()
    const at = (day: number, hour: number) =>
      Date.parse(`${String(year)}-03-${String(day).padStart(2, '0')}T${String(hour)}:00:00+03:30`) /
      1000
    sql(`UPDATE patient SET created_at = ${String(at(5, 10))} WHERE id = ${String(p.id)}`)
    const add = (day: number, hour: number, status: string, state: string | null) => {
      const start = at(day, hour)
      const b = sql(
        `INSERT INTO booking (reference, view_key, starts_at, ends_at, name, phone, is_child, reason, lang, status, source, created_at, doctor_id, patient_id, visit_state, arrived_at, in_exam_at)
         SELECT CAST(10000000 + abs(random() % 89999999) AS TEXT), ${q(word() + word())}, ${String(start)}, ${String(start + 900)}, name, phone, is_child, reason, lang, ${q(status)}, source, ${String(start)}, ${String(dr)}, ${String(p.id)}, ${state === null ? 'NULL' : q(state)},
           ${state === 'seen' ? String(start) : 'NULL'}, ${state === 'seen' ? String(start + 600) : 'NULL'}
         FROM booking LIMIT 1 RETURNING id`,
      )[0]
      return Number(must(b, 'the booking').id)
    }
    await officeBooking() // a row to copy the plain columns from
    const seen = add(5, 10, 'booked', 'seen')
    add(5, 11, 'booked', 'seen')
    add(6, 10, 'booked', 'no_show')
    add(6, 11, 'cancelled', null)
    sql(
      `INSERT INTO payment (booking_id, state, amount, method, author, created_at) VALUES (${String(seen)}, 'paid', 1500000, 'cash', ${String(login)}, ${String(at(5, 12))})`,
    )
    sql(
      `INSERT INTO satisfaction (booking_id, doctor_id, answer, comment, at) VALUES (${String(seen)}, ${String(dr)}, 'good', 'Sample comment', ${String(at(5, 13))})`,
    )

    await page.setViewportSize(view.viewport)
    await signInStaff(page, SEEDED.admin)
    await page.goto('/en/staff/admin/figures/')
    const range = async (name: 'From' | 'To', day: string, month: string, y: number) => {
      const set = page.getByRole('group', { name, exact: true })
      await set.getByLabel('Day').fill(day)
      await set.getByLabel('Month').fill(month)
      await set.getByLabel('Year').fill(String(y))
    }
    await range('From', '1', '3', year)
    await range('To', '28', '2', year)
    await page.getByRole('button', { name: 'Show', exact: true }).click()
    await expect(page.getByRole('alert')).toContainText('after "From"')
    await expect(page.getByRole('alert')).toBeFocused()
    await expect(page.getByRole('group', { name: 'To' }).getByLabel('Day')).toHaveValue('28')

    await range('To', '31', '3', year)
    await page.getByLabel('Doctor').selectOption(String(dr))
    await page.getByRole('button', { name: 'Show', exact: true }).click()
    const table = (name: RegExp) => page.getByRole('table', { name })
    const row = (name: RegExp, head: string | RegExp) =>
      table(name)
        .getByRole('row')
        .filter({ has: page.getByRole('rowheader', { name: head }) })
        .getByRole('cell')
    await expect(row(/^Bookings by status/, doc.name)).toHaveText(['3', '2', '1', '1'])
    await expect(row(/surgical pathway/, 'Seen, routine visit')).toHaveText(['2 (100%)'])
    await expect(row(/surgical pathway/, 'New patients')).toHaveText(['1'])
    await expect(row(/surgical pathway/, /Average wait/)).toHaveText(['10 minutes'])
    await expect(row(/^Payments by method/, 'Cash')).toHaveText(['1,500,000'])
    await expect(page.getByRole('main')).toContainText('Sample comment')
    expect(await sideways(page)).toBe(0)
    sql(`DELETE FROM payment WHERE booking_id = ${String(seen)}`)
  })
}

// ---- DS-86, BA-87: the thanks state ----

test(`DS-86, BA-87: after the answer the home thanks the patient and the question is gone, ${PHONE.name}`, async ({
  page,
}) => {
  const desk = await assistant()
  const p = await patientOnly(desk)
  await desk.close()
  await seenVisit(p.id)
  await page.setViewportSize(PHONE.viewport)
  await signInPatient(page, p)
  await page.getByRole('radio', { name: 'Good', exact: true }).check()
  await page.getByRole('button', { name: 'Send answer' }).click()
  await expect(page.getByRole('status')).toContainText('The office has your answer.')
  await expect(page.getByRole('button', { name: 'Send answer' })).toHaveCount(0)
  expect(await sideways(page)).toBe(0)
  await page.reload()
  await expect(page.getByRole('button', { name: 'Send answer' })).toHaveCount(0)
})

// ---- contract 1.17.0 web parts ----

test('BA-85, R94: "Book" on a follow-up opens the booking form for that patient', async ({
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
  await signInStaff(page, SEEDED.assistant)
  await page.goto('/en/staff/follow-ups/')
  const row = page.getByRole('listitem').filter({ hasText: p.last }).first()
  await row.getByRole('link', { name: 'Book' }).click()
  await expect(page).toHaveURL(/\/follow-ups\/\d+\/book\/$/)
  await expect(page.getByRole('main').getByRole('textbox', { name: /name/i }).first()).toHaveValue(
    new RegExp(p.last),
  )
})

test('BA-72, DS-85: a refused payment is reported on the visit it was sent for, with what was typed', async ({
  page,
}) => {
  const desk = await assistant()
  const p = await newPatient(desk)
  await desk.close()
  await seenVisit(p.id)
  await seenVisit(p.id)
  await signInStaff(page, SEEDED.assistant)
  await page.goto(`/en/staff/patients/${String(p.id)}/visits/`)
  const summaries = page.locator('summary').filter({ hasText: /payment/i })
  await expect(summaries).toHaveCount(2)
  await summaries.nth(1).click()
  const form = page.locator('details[open]')
  await form.getByLabel(/receipt/i).fill('R-77')
  await form.getByRole('button', { name: /save|record/i }).click()
  await expect(page.getByRole('alert')).toBeFocused()
  await expect(page.locator('details[open]')).toHaveCount(1)
  await expect(page.locator('details[open]').getByLabel(/receipt/i)).toHaveValue('R-77')
})

// ---- sit 9 retests ----

for (const script of [true, false]) {
  test.describe(`script ${script ? 'on' : 'off'}`, () => {
    test.use({ javaScriptEnabled: script })
    test(`bugs cr-8-sit9-accessibility-1, -mobile-1: a refused message from a record names the error and keeps the text, script ${script ? 'on' : 'off'}`, async ({
      page,
    }) => {
      const desk = await assistant()
      const p = await newPatient(desk)
      await desk.close()
      await page.setViewportSize(PHONE.viewport)
      await signInStaff(page, SEEDED.doctor)
      await page.goto(`/en/staff/patients/${String(p.id)}/messages/`)
      const text = `Sample ${word()}`
      await page.getByRole('textbox').fill(text)
      await page.getByRole('button', { name: 'Send message' }).click()
      await expect(page.getByRole('alert')).toBeVisible()
      await expect(page.getByRole('textbox')).toHaveValue(text)
      await expect(page.getByRole('combobox')).toHaveAttribute('aria-invalid', 'true')
      await expect(page.getByRole('main')).not.toContainText('not built yet')
    })
  })
}

test('bug cr-8-sit9-accessibility-2: a blank edit of a note or of a talk message opens that edit with its error', async ({
  page,
}) => {
  const [desk, doc] = await Promise.all([assistant(), doctor()])
  const p = await newPatient(desk)
  await desk.close()
  for (const rest of ['care', 'talk']) {
    const made = await doc.post(`/en/staff/patients/${String(p.id)}/${rest}/`, {
      heading: 'visit',
      text: `Sample ${word()}`,
    })
    expect(made.status(), rest).toBe(303)
  }
  await doc.close()
  await signInStaff(page, SEEDED.doctor)
  for (const rest of ['care', 'talk']) {
    await page.goto(`/en/staff/patients/${String(p.id)}/${rest}/`)
    await page.locator('summary').filter({ hasText: /^Edit/ }).click()
    const edit = page.locator('details[open]')
    await edit.getByRole('textbox').fill('   ')
    await edit.getByRole('button', { name: 'Save the change' }).click()
    await expect(page.getByRole('alert'), rest).toBeFocused()
    await expect(page.locator('details[open]').getByRole('textbox'), rest).toHaveAttribute(
      'aria-invalid',
      'true',
    )
  }
})

test('bug cr-8-sit9-accessibility-5: focus stays on the entry after "Show to the patient"', async ({
  page,
}) => {
  const [desk, doc] = await Promise.all([assistant(), doctor()])
  const p = await newPatient(desk)
  const made = await doc.post(`/en/staff/patients/${String(p.id)}/care/`, {
    heading: 'visit',
    text: `Sample ${word()}`,
  })
  expect(made.status()).toBe(303)
  await Promise.all([desk.close(), doc.close()])
  await signInStaff(page, SEEDED.doctor)
  await page.goto(`/en/staff/patients/${String(p.id)}/care/`)
  await page.getByRole('button', { name: 'Show to the patient' }).press('Enter')
  await expect(page.getByRole('status')).toContainText('Saved')
  await expect
    .poll(() => page.evaluate(() => document.activeElement?.closest('li') !== null))
    .toBe(true)
})

test(`bugs cr-8-sit9-accessibility-3, -4, -mobile-3: the time step takes focus on its heading and a send without a time points at the times, ${PHONE.name}`, async ({
  page,
}) => {
  const desk = await assistant()
  const p = await patientOnly(desk)
  await desk.close()
  await page.setViewportSize(PHONE.viewport)
  await signInPatient(page, p)
  await page.goto('/en/portal/book/')
  await page.getByRole('radio', { name: 'Something else, or not sure' }).check()
  await page.getByRole('button', { name: 'Continue: choose a time' }).press('Enter')
  await expect(page.getByRole('heading', { level: 1 })).toBeFocused()
  await page.getByRole('button', { name: 'Book the chosen time' }).click()
  const alert = page.getByRole('alert')
  await expect(alert).toBeFocused()
  await expect(alert).not.toContainText('each person')
  const target = must(await alert.getByRole('link').first().getAttribute('href'), 'the link')
  await expect(page.locator(target)).toHaveCount(1)
  await expect(page.locator(target)).toContainText(/Choose a/)
})

test(`bug cr-8-sit9-functional-3: two people and no time chosen asks for a time for each, ${PHONE.name}`, async ({
  page,
}) => {
  const desk = await assistant()
  const p = await patientOnly(desk)
  const child = await newPatient(desk)
  const linked = await desk.post(`/staff/patients/${String(child.id)}/links/`, {
    op: 'add',
    login: p.number,
    rel: 'child',
  })
  expect(linked.status()).toBe(303)
  await desk.close()
  await page.setViewportSize(PHONE.viewport)
  await signInPatient(page, p)
  await page.goto('/en/portal/book/')
  for (const who of await page.getByRole('checkbox').all()) await who.check()
  await page.getByRole('radio', { name: 'Something else, or not sure' }).check()
  await page.getByRole('button', { name: 'Continue: choose a time' }).click()
  await page.getByRole('button', { name: 'Book the visits' }).click()
  const alert = page.getByRole('alert')
  await expect(alert).toContainText('Choose a time for each person.')
  await expect(alert).not.toContainText('cannot have the same time')
})

test('bugs cr-8-sit9-functional-1, -mobile-2: the home names the latest shared entry in words, and none leaves no empty part', async ({
  page,
}) => {
  const [desk, doc] = await Promise.all([assistant(), doctor()])
  const p = await patientOnly(desk)
  const made = await doc.post(`/en/staff/patients/${String(p.id)}/care/`, {
    heading: 'medicines',
    text: `Sample ${word()}`,
  })
  expect(made.status()).toBe(303)
  await Promise.all([desk.close(), doc.close()])
  sql(
    `UPDATE note SET shared_at = unixepoch(), shared_by = author WHERE patient_id = ${String(p.id)}`,
  )
  await signInPatient(page, p)
  const main = page.getByRole('main')
  await expect(main).toContainText(/Latest: (Medications|Medicines),/)
  sql(`UPDATE note SET heading = '' WHERE patient_id = ${String(p.id)}`)
  await page.reload()
  await expect(main).toContainText(/Latest: Dr /)
})

test('bug cr-8-sit9-pen-01: archive, delete and merge leave a request of another case open', async () => {
  const [desk, boss] = await Promise.all([assistant(), admin()])
  const [p, other] = [await newPatient(desk), await newPatient(desk)]
  const reason = `Sample ${word()}`
  expect((await desk.post('/staff/admin-requests/', { kind: 'general', reason })).status()).toBe(
    303,
  )
  const request = String(must(requestBy(reason), 'the request').id)
  const yes = { sure: 'yes', reason: 'Sample', request }
  const state = () => sql(`SELECT archived_at, deleted_at FROM patient WHERE id = ${String(p.id)}`)
  for (const op of ['archive', 'delete']) {
    const answer = await boss.post(`/staff/admin/patients/${String(p.id)}/${op}/`, yes)
    expect(answer.status(), op).toBe(422)
    expect(state(), op).toEqual([{ archived_at: null, deleted_at: null }])
  }
  const merged = await boss.post('/staff/admin/merge/confirm/', {
    keep: String(p.id),
    other: String(other.id),
    sure: 'yes',
    request,
  })
  expect(merged.status()).toBe(422)
  expect(requestBy(reason)?.status).toBe('open')
  await Promise.all([desk.close(), boss.close()])
})
