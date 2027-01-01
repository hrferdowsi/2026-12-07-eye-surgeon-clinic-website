// cr-11, build cycle 14: the tests of what the fixes of rounds 5 and 6 changed (cr-11 T61).
// Deletion with check-ups (bugs cr-11-sit6-functional-01, -03, T170, T171), the figures after each
// kind of deletion (sit6-functional-02), the requests filter (sit6-functional-2-01), the history of
// the patient's own cancel and answer (sit5-pen-01), the link of a missed visit (sit5-functional-02),
// the plain search's ways (sit5-functional-3-01), two people's times (DS-196) and the birth date
// (BA-166). Every test makes its own records. Back after booking and Safari's engine are in
// cr11-retests-webkit.spec.ts.
import { expect, test, type Page } from '@playwright/test'
import { must } from './cr2-support.js'
import {
  BASE,
  DESKTOP_VIEW,
  PHONE_VIEW,
  SEEDED,
  SEED_PASSWORD,
  assistant,
  clientAddress,
  doctor,
  faDigits,
  handBackSearches,
  loginIdOf,
  mobile,
  newPatient,
  officeBooking,
  onToday,
  patientByLast,
  patientWithLogin,
  sideways,
  sql,
  uiSignIn,
  word,
  type Patient,
} from './cr8-support.js'
import {
  desk as siteDesk,
  freeSlots,
  newChild,
  newPatient as sitePatient,
  post,
  signInPage,
  upcoming,
  type Patient as SitePatient,
} from './cr11-patient-support.js'
import { test as siteTest, type Site } from './cr11-switches-support.js'

test.beforeEach(async ({ page }) => {
  await page.setExtraHTTPHeaders({ 'X-Forwarded-For': clientAddress() })
})

const recordPath = (pid: number) => `/en/staff/patients/${String(pid)}/details/`

async function asAdmin(page: Page) {
  await uiSignIn(page, SEEDED.admin, SEED_PASSWORD, '/en')
  await expect(page).toHaveURL(/\/en\/staff\//)
}

/** The admin deletes a patient's information on its page, asked by phone. */
async function erase(page: Page, p: Patient) {
  await page.goto(`/en/staff/admin/patients/${String(p.id)}/erase/`)
  await page.getByRole('radio', { name: 'By phone', exact: true }).check()
  await page.getByRole('checkbox', { name: 'I have checked who is asking.', exact: true }).check()
  await page.getByLabel('To confirm, enter the patient number.', { exact: true }).fill(p.number)
  await page.getByRole('button', { name: 'Delete for good', exact: true }).click()
  await expect(page).toHaveURL(/\/en\/staff\/admin\/(#done)?$/)
}

/** The plain delete (R64), as the record page asks it. */
async function plainDelete(page: Page, pid: number) {
  await page.goto(recordPath(pid))
  await page.locator('#ad-delete > summary').click()
  const ask = page.getByRole('alertdialog')
  await ask.getByLabel('Reason', { exact: true }).fill('Sample duplicate')
  await ask.getByLabel('I am sure.').check()
  await ask.getByRole('button', { name: 'Delete it', exact: true }).click()
  return page.getByRole('region', { name: /actions on this record/ }).getByRole('alert')
}

// The tests of the portal's server. Those of a server of their own stand after this block.
test.describe(() => {
  test.use({ baseURL: BASE })

  // ---------------------------------------------------------------- deletion with check-ups

  for (const [name, viewport] of [
    ['phone', PHONE_VIEW],
    ['desktop', DESKTOP_VIEW],
  ] as const) {
    test(`R103, BA-104, R64, BA-56, DS-111 (${name}): a record with only a check-up is locked with it, is in no due list, and the plain delete refuses it (bugs cr-11-sit6-functional-01, -03)`, async ({
      page,
    }) => {
      await page.setViewportSize(viewport)
      const desk = await assistant()
      const doc = await doctor()
      const p = await patientWithLogin(desk)
      const note = `Sample next step ${word()}`
      const set = await doc.post(`/en/staff/patients/${String(p.id)}/path/next-step/`, {
        op: 'set',
        year: '2026',
        month: '12',
        day: '15',
        note,
      })
      expect(set.status(), 'the next step').toBe(303)
      // Before: the office's due list and the patient's home both have it.
      expect(await (await desk.get('/en/staff/follow-ups/')).text()).toContain(p.last)
      expect(await (await p.actor.get('/en/portal/')).text()).toContain(note)

      await asAdmin(page)
      const refusal = await plainDelete(page, p.id)
      await expect(refusal).toContainText('or a check-up, so it cannot be deleted')
      expect(sql(`SELECT deleted_at FROM patient WHERE id = ${String(p.id)}`)[0]).toEqual({
        deleted_at: null,
      })

      await page.goto(`/en/staff/admin/patients/${String(p.id)}/erase/`)
      const locked = page.getByRole('region', {
        name: 'Will be locked; only the admin can open it',
      })
      await expect(locked).toContainText('1 check-up or next step')
      await expect(page.getByRole('region', { name: 'Will be deleted' })).not.toContainText(
        'check-up',
      )
      expect(await sideways(page)).toBe(0)
      await erase(page, p)

      await page.goto(`/en/staff/admin/sealed/${String(p.id)}/`)
      await expect(page.getByRole('heading', { name: 'Check-ups and next steps' })).toBeVisible()
      await expect(page.getByRole('main')).toContainText(note)
      expect(await sideways(page)).toBe(0)
      for (const path of ['/en/staff/follow-ups/', '/en/staff/']) {
        await page.goto(path)
        await expect(page.getByRole('main'), path).not.toContainText(p.last)
      }
      expect((await desk.get('/en/staff/follow-ups/')).status()).toBe(200)
      expect(await (await desk.get('/en/staff/follow-ups/')).text()).not.toContain(p.last)
      const theirs = await p.actor.get('/en/portal/')
      expect([theirs.status(), theirs.headers().location]).toEqual([303, '/en/sign-in/'])
      await Promise.all([desk.close(), doc.close(), p.actor.close()])
    })
  }

  test('R103, BA-104, R64, BA-56: a record with only a stage of the surgical pathway is locked with it and the plain delete refuses it (bug cr-11-sit6-functional-01)', async ({
    page,
  }) => {
    const desk = await assistant()
    const doc = await doctor()
    const p = await newPatient(desk)
    expect(
      (
        await doc.post(`/en/staff/patients/${String(p.id)}/path/`, { stage: 'consultation' })
      ).status(),
    ).toBe(303)
    await asAdmin(page)
    await expect(await plainDelete(page, p.id)).toContainText('a surgical pathway or a check-up')
    await page.goto(`/en/staff/admin/patients/${String(p.id)}/erase/`)
    await expect(
      page.getByRole('region', { name: 'Will be locked; only the admin can open it' }),
    ).toContainText('surgical pathway')
    await erase(page, p)
    await page.goto(`/en/staff/admin/sealed/${String(p.id)}/`)
    await expect(page.getByRole('heading', { name: 'Surgical pathway' })).toBeVisible()
    await expect(page.getByRole('main')).not.toContainText('Was not on the surgical pathway.')
    await Promise.all([desk.close(), doc.close()])
  })

  // ---------------------------------------------------------------- the figures

  /** A month of the past that no other test writes into. */
  const MAY = { from: ['1', '5', '2024'], to: ['31', '5', '2024'] }
  const inMay = Date.parse('2024-05-10T08:00:00+03:30') / 1000

  async function figures(page: Page) {
    await page.goto('/en/staff/admin/figures/')
    for (const side of ['From', 'To'] as const) {
      const [day = '', month = '', year = ''] = side === 'From' ? MAY.from : MAY.to
      const group = page.getByRole('group', { name: side })
      await group.getByLabel('Day', { exact: true }).fill(day)
      await group.getByLabel('Month', { exact: true }).fill(month)
      await group.getByLabel('Year', { exact: true }).fill(year)
    }
    await page.getByRole('button', { name: 'Show', exact: true }).click()
    await expect(page.getByRole('main')).toContainText('May 2024')
    const cell = (row: string) =>
      page.getByRole('row').filter({ hasText: row }).getByRole('cell').first().innerText()
    return {
      newPatients: await cell('New patients'),
      advised: await cell('Operation advised'),
      dateSet: await cell('Operation date set'),
      due: await cell('Due in this period'),
    }
  }

  test('R103, BA-104, BA-77, BA-88: a past month’s figures stay after a patient’s information is deleted, sealed or not; only a record deleted as a mistake leaves them (bug cr-11-sit6-functional-02)', async ({
    page,
  }) => {
    const desk = await assistant()
    const doc = await doctor()
    const sealed = await newPatient(desk)
    const plain = await newPatient(desk)
    const mistake = await newPatient(desk)
    for (const stage of ['recommended', 'surgery_booked'] as const) {
      const answer = await doc.post(`/en/staff/patients/${String(sealed.id)}/path/`, {
        stage,
        ...(stage === 'surgery_booked'
          ? { year: '2024', month: '5', day: '25', place: 'other', procedure: 'Sample' }
          : {}),
      })
      expect(answer.status(), stage).toBe(303)
    }
    const due = await doc.post(`/en/staff/patients/${String(sealed.id)}/path/next-step/`, {
      op: 'set',
      year: '2024',
      month: '5',
      day: '20',
    })
    expect(due.status()).toBe(303)
    const ids = [sealed, plain, mistake].map((p) => String(p.id)).join(',')
    sql(`UPDATE patient SET created_at = ${String(inMay)} WHERE id IN (${ids})`)
    sql(`UPDATE pathway_event SET at = ${String(inMay)} WHERE patient_id = ${String(sealed.id)}`)

    await asAdmin(page)
    const before = await figures(page)
    expect(before).toEqual({ newPatients: '3', advised: '1', dateSet: '1', due: '1' })
    await erase(page, sealed)
    await erase(page, plain)
    expect(
      sql(`SELECT id, sealed_at IS NOT NULL AS locked FROM patient
         WHERE id IN (${String(sealed.id)}, ${String(plain.id)}) ORDER BY id`),
      'one kept sealed, one with nothing to keep',
    ).toEqual([
      { id: sealed.id, locked: 1 },
      { id: plain.id, locked: 0 },
    ])
    expect(await figures(page), 'after both deletions').toEqual(before)
    await plainDelete(page, mistake.id)
    await expect
      .poll(
        () => sql(`SELECT deleted_at FROM patient WHERE id = ${String(mistake.id)}`)[0]?.deleted_at,
      )
      .not.toBeNull()
    expect(await figures(page), 'after the mistake').toEqual({ ...before, newPatients: '2' })
    await Promise.all([desk.close(), doc.close()])
  })

  // ---------------------------------------------------------------- the filter

  test('R83, BA-74: the admin filters the requests by "Delete a patient’s information", apart from "Delete a record" (bug cr-11-sit6-functional-2-01)', async ({
    page,
  }) => {
    const desk = await assistant()
    const asked = await newPatient(desk)
    const duplicate = await newPatient(desk)
    for (const [p, extra] of [
      [asked, { erase: 'on' }],
      [duplicate, {}],
    ] as const) {
      const raised = await desk.post('/en/staff/admin-requests/', {
        kind: 'delete',
        patient: String(p.id),
        reason: `Sample ${p.last}`,
        ...extra,
      })
      expect(raised.status()).toBe(303)
    }
    await asAdmin(page)
    await page.goto('/en/staff/admin-requests/')
    const rows = page.getByRole('main').getByRole('region', { name: /, (Open|Done|Declined), / })
    for (const [kind, mine, other] of [
      ['Delete a patient’s information', asked, duplicate],
      ['Delete a record', duplicate, asked],
    ] as const) {
      await page.getByLabel('Kind', { exact: true }).selectOption({ label: kind })
      await page.getByRole('button', { name: 'Show', exact: true }).click()
      await expect(page.getByLabel('Kind', { exact: true }).locator('option:checked')).toHaveText(
        kind,
      )
      await expect(rows.filter({ hasText: mine.last })).toHaveCount(1)
      await expect(rows.filter({ hasText: other.last })).toHaveCount(0)
      for (const name of await rows.evaluateAll((all) =>
        all.map((r) =>
          (r.getAttribute('aria-labelledby') ?? '')
            .split(' ')
            .map((id) => document.getElementById(id)?.textContent ?? '')
            .join(' '),
        ),
      ))
        expect(name).toContain(kind)
    }
    await desk.close()
  })

  // ---------------------------------------------------------------- history lines (sit5-pen-01)

  /** The history lines of this action for these two records. */
  const linesOf = (action: string, a: number, b: number) =>
    sql(
      `SELECT patient_id FROM audit WHERE action = '${action}'
     AND patient_id IN (${String(a)}, ${String(b)})`,
    )

  /** While `send` runs, a write of `table` for this booking moves the booking to another record:
   *  the link changes after the route has read the visit and before its history line is written. */
  async function relinkedMeanwhile(
    table: string,
    event: string,
    when: string,
    booking: number,
    to: number,
    send: () => Promise<unknown>,
  ) {
    const trigger = `e2e_move_${String(booking)}`
    sql(
      `CREATE TRIGGER ${trigger} AFTER ${event} ON ${table} WHEN ${when}
     BEGIN UPDATE booking SET patient_id = ${String(to)} WHERE id = ${String(booking)}; END`,
    )
    try {
      await send()
    } finally {
      sql(`DROP TRIGGER ${trigger}`)
    }
  }

  test('R88, BA-79 (bug cr-11-sit5-pen-01): a patient’s cancel written while the visit is linked elsewhere stands in the history of the record the visit has', async () => {
    const desk = await assistant()
    const first = await patientWithLogin(desk)
    const second = await newPatient(desk)
    const booked = await officeBooking()
    expect(
      (
        await desk.post(`/staff/bookings/${String(booked.id)}/link/`, { patient: String(first.id) })
      ).status(),
    ).toBe(303)
    await relinkedMeanwhile(
      'booking',
      'UPDATE OF status',
      `NEW.id = ${String(booked.id)} AND NEW.status = 'cancelled'`,
      booked.id,
      second.id,
      // The answer is not looked at: D1 counts the trigger's write with the cancel's own.
      () =>
        first.actor.post('/en/portal/visits/cancel/', {
          booking: String(booked.id),
          confirm: 'yes',
        }),
    )
    expect(
      sql(`SELECT status, patient_id FROM booking WHERE id = ${String(booked.id)}`)[0],
    ).toEqual({
      status: 'cancelled',
      patient_id: second.id,
    })
    expect(linesOf('booking_cancel', first.id, second.id)).toEqual([{ patient_id: second.id }])
    await Promise.all([desk.close(), first.actor.close()])
  })

  test('R88, BA-79 (bug cr-11-sit5-pen-01): a satisfaction answer written while the visit is linked elsewhere stands in the history of the record the visit has', async () => {
    const desk = await assistant()
    const first = await patientWithLogin(desk)
    const second = await newPatient(desk)
    const visit = onToday(await officeBooking())
    expect(
      (
        await desk.post(`/staff/bookings/${String(visit.id)}/link/`, { patient: String(first.id) })
      ).status(),
    ).toBe(303)
    sql(
      `UPDATE booking SET visit_state = 'seen', seen_at = starts_at WHERE id = ${String(visit.id)}`,
    )
    await relinkedMeanwhile(
      'satisfaction',
      'INSERT',
      `NEW.booking_id = ${String(visit.id)}`,
      visit.id,
      second.id,
      () =>
        first.actor.post('/en/portal/satisfaction/', { booking: String(visit.id), answer: 'good' }),
    )
    expect(sql(`SELECT patient_id FROM booking WHERE id = ${String(visit.id)}`)[0]).toEqual({
      patient_id: second.id,
    })
    expect(linesOf('satisfaction_answer', first.id, second.id)).toEqual([{ patient_id: second.id }])
    await Promise.all([desk.close(), first.actor.close()])
  })

  // ---------------------------------------------------------------- a missed visit

  for (const [name, viewport] of [
    ['phone', PHONE_VIEW],
    ['desktop', DESKTOP_VIEW],
  ] as const) {
    test(`R70a, BA-143 (${name}): a visit marked "did not attend" can be linked, unlinked and linked again, and stays "did not attend" (bug cr-11-sit5-functional-02)`, async ({
      page,
    }) => {
      await page.setViewportSize(viewport)
      const desk = await assistant()
      const last = word()
      const tel = mobile()
      const p = await newPatient(desk, { first: 'Sample', last, tel })
      const visit = onToday(await officeBooking(`Sample ${last}`, tel))
      const missed = await desk.post(`/staff/bookings/${String(visit.id)}/state/`, {
        state: 'no_show',
      })
      expect(missed.status()).toBe(303)
      const stored = () =>
        sql(
          `SELECT patient_id, visit_state, arrived_at FROM booking WHERE id = ${String(visit.id)}`,
        )[0]
      const unlinked = { patient_id: null, visit_state: 'no_show', arrived_at: null }
      expect(stored()).toEqual(unlinked)

      await uiSignIn(page, SEEDED.assistant, SEED_PASSWORD, '/en')
      await expect(page).toHaveURL(/\/en\/staff\//)
      for (const turn of ['the first link', 'linked again after removing']) {
        await page.goto(`/en/staff/bookings/${String(visit.id)}/link/`)
        await expect(page.getByRole('main')).not.toContainText('already linked')
        await page
          .getByRole('listitem')
          .filter({ hasText: last })
          .getByRole('button', { name: 'It is this patient: link' })
          .click()
        await expect.poll(() => stored()?.patient_id, turn).toBe(p.id)
        expect(stored(), turn).toEqual({ ...unlinked, patient_id: p.id })
        expect(await sideways(page)).toBe(0)

        const removed = await desk.post(`/staff/bookings/${String(visit.id)}/unlink/`, {
          patient: String(p.id),
        })
        expect(removed.status()).toBe(303)
        expect(stored(), 'the link removed').toEqual(unlinked)
      }
      await desk.close()
    })
  }

  test('R70a, BA-143: the day list names the likely record beside a visit marked "did not attend" (contract Q23, bugs cr-11-sit5-functional-02, cr-11-T61-regression-3)', async ({
    page,
  }) => {
    const desk = await assistant()
    const last = word()
    const tel = mobile()
    await newPatient(desk, { first: 'Sample', last, tel })
    const visit = onToday(await officeBooking(`Sample ${last}`, tel))
    expect(
      (
        await desk.post(`/staff/bookings/${String(visit.id)}/state/`, { state: 'no_show' })
      ).status(),
    ).toBe(303)
    await uiSignIn(page, SEEDED.assistant, SEED_PASSWORD, '/en')
    await expect(page).toHaveURL(/\/en\/staff\//)
    await page.goto(`/en/staff/day/${visit.date}/`)
    await expect(page.getByRole('listitem').filter({ hasText: last }).first()).toContainText(
      /likely record/i,
    )
    await desk.close()
  })

  // ---------------------------------------------------------------- the search's ways

  test('BA-124, BA-130, R106: the Search button finds a record by every way its numbers are typed (bug cr-11-sit5-functional-3-01)', async ({
    page,
  }) => {
    const desk = await assistant()
    const rand = (n: number) => String(Math.floor(Math.random() * 10 ** n)).padStart(n, '0')
    const tail = rand(7)
    const land = rand(8)
    const abroad = rand(6)
    const p = await newPatient(desk, { tel: `0912${tail}` })
    const other = await newPatient(desk)
    sql(`UPDATE patient SET landline = '+9821${land}' WHERE id = ${String(p.id)}`)
    sql(`UPDATE patient SET mobile = '+447700${abroad}' WHERE id = ${String(other.id)}`)
    const typed: [string, Patient][] = [
      [`0912${tail}`, p],
      [`912${tail}`, p],
      [`+98912${tail}`, p],
      [`0098 912 ${tail}`, p],
      [`0912-${tail.slice(0, 3)}-${tail.slice(3)}`, p],
      [faDigits(`0912${tail}`), p],
      [tail, p],
      [`021${land}`, p],
      [`(021) ${land}`, p],
      [`021-${land.slice(0, 4)}`, p],
      [p.number, p],
      [`+447700${abroad}`, other],
      [`+447700${abroad.slice(0, 4)}`, other],
    ]
    await uiSignIn(page, SEEDED.assistant, SEED_PASSWORD, '/en')
    await expect(page).toHaveURL(/\/en\/staff\//)
    await page.goto('/en/staff/find/')
    const field = page.locator('#f-q')
    const button = page.getByRole('main').getByRole('button', { name: 'Search', exact: true })
    for (const [text, who] of typed) {
      handBackSearches()
      await page.goto('/en/staff/find/')
      await field.fill(text)
      await field.press('Escape')
      await button.click()
      await expect(
        page.getByRole('main').getByRole('listitem').filter({ hasText: who.last }),
        `typed ${text}`,
      ).toHaveCount(1)
      expect(page.url()).not.toContain(tail)
    }
    await desk.close()
  })

  // ---------------------------------------------------------------- the birth date (BA-166)

  /** The server's fixed today is 2026-12-12, which is 1405/9/21. */
  const DATES = {
    fa: { prefix: '', today: ['21', '9', '1405'], tomorrow: ['22', '9', '1405'] },
    en: { prefix: '/en', today: ['12', '12', '2026'], tomorrow: ['13', '12', '2026'] },
  } as const
  const REFUSED = {
    fa: 'این تاریخ وجود ندارد یا هنوز نرسیده است.',
    en: 'This date does not exist or is in the future.',
  }

  async function typeBirth(page: Page, [day, month, year]: readonly [string, string, string]) {
    await page.locator('input[name="birth_day"]').fill(day)
    await page.locator('select[name="birth_month"]').selectOption(month)
    await page.locator('input[name="birth_year"]').fill(year)
  }

  /** Sends tomorrow (refused beside the field, kept) and then today (taken). */
  async function birthRefusedThenTaken(
    page: Page,
    lang: 'fa' | 'en',
    send: () => Promise<void>,
    taken: () => unknown,
  ) {
    const d = DATES[lang]
    await typeBirth(page, d.tomorrow)
    await send()
    await expect(page.getByRole('main')).toContainText(REFUSED[lang])
    await expect(page.locator('input[name="birth_year"]')).toHaveAttribute('aria-invalid', 'true')
    await expect(page.locator('input[name="birth_day"]')).toHaveValue(d.tomorrow[0])
    await expect(page.locator('select[name="birth_month"]')).toHaveValue(d.tomorrow[1])
    await expect(page.locator('input[name="birth_year"]')).toHaveValue(d.tomorrow[2])
    await typeBirth(page, d.today)
    await send()
    await expect.poll(taken).toBe('2026-12-12')
  }

  const birthOf = (last: string) => () => patientByLast(last)[0]?.birth_date

  for (const lang of ['fa', 'en'] as const) {
    const { prefix } = DATES[lang]
    const W =
      lang === 'fa'
        ? { edit: 'اصلاح مشخصات', save: 'ثبت اصلاح' }
        : { edit: 'Edit details', save: 'Save changes' }

    test(`BA-166, R60 (${lang}): on a new record and on the record, tomorrow is refused beside the birth date and today is taken`, async ({
      page,
    }) => {
      await uiSignIn(page, SEEDED.assistant, SEED_PASSWORD, prefix)
      await expect(page).toHaveURL(/\/staff\//)
      const last = word()
      await page.goto(`${prefix}/staff/patients/new/`)
      await page.locator('input[name="first"]').fill('Sample')
      await page.locator('input[name="last"]').fill(last)
      await page.locator('input[name="tel"]').fill(mobile())
      await page.locator('input[name="login"]').last().check()
      const form = page.locator('form:has(input[name="birth_day"])')
      await birthRefusedThenTaken(
        page,
        lang,
        async () => {
          await form.locator('button[type="submit"]').last().click()
        },
        () => birthOf(last)(),
      )

      const desk = await assistant()
      const other = await newPatient(desk)
      await page.goto(`${prefix}/staff/patients/${String(other.id)}/details/`)
      await page.getByText(W.edit, { exact: true }).click()
      await birthRefusedThenTaken(
        page,
        lang,
        async () => {
          await page.getByRole('button', { name: W.save, exact: true }).click()
        },
        () => birthOf(other.last)(),
      )
      await desk.close()
    })

    test(`BA-166, R65 (${lang}): "add a person" and the patient’s change request refuse tomorrow and take today`, async ({
      page,
    }) => {
      await page.setViewportSize(PHONE_VIEW)
      const desk = await assistant()
      const me = await patientWithLogin(desk)
      await Promise.all([desk.close(), me.actor.close()])
      await uiSignIn(page, me.number, me.password, prefix)
      await expect(page).toHaveURL(/\/portal\/$/)

      await page.goto(`${prefix}/portal/details/change/`)
      const id = () =>
        sql(
          `SELECT proposed FROM admin_request WHERE kind = 'detail_change'
         AND raised_by = ${String(loginIdOf(me.number))}`,
        )[0]
      await birthRefusedThenTaken(
        page,
        lang,
        async () => {
          await page.locator('form:has(input[name="birth_day"]) button[type="submit"]').click()
        },
        () => /"new":"(\d{4}-\d\d-\d\d)"/.exec(String(id()?.proposed))?.[1],
      )

      const last = word()
      await page.goto(`${prefix}/portal/people/new/`)
      await page.locator('input[name="first"]').fill('Sample')
      await page.locator('input[name="last"]').fill(last)
      await page.locator('input[name="rel"][value="child"]').check()
      const add = page.locator('form:has(input[name="rel"]) button[type="submit"]')
      await birthRefusedThenTaken(
        page,
        lang,
        async () => {
          await add.click()
        },
        () => birthOf(last)(),
      )
      expect(await sideways(page)).toBe(0)
    })
  }
})

// ---------------------------------------------------------------- two people's times (DS-196)

/** A day closed for the office and another with no free time, both inside the 45 days. */
async function closedAndFull(site: Site) {
  const office = await siteDesk(site)
  const free = freeSlots(await (await office.get('/booking/')).text())
  const days = [...new Set(free.map((v) => v.slice(0, 10)))]
  const closed = must(days[2], 'a day to close')
  const full = must(days[3], 'a day to fill')
  const answer = await post(office, '/staff/closures/', {
    date: closed,
    to_date: closed,
    span: 'day',
    doctor: '',
  })
  expect(answer.status(), 'the day is closed').toBe(303)
  for (const slot of free.filter((v) => v.startsWith(full))) {
    const booked = await post(office, '/staff/bookings/', {
      slot,
      name: `Full ${word()}`,
      tel: mobile(),
      child: 'no',
      reason: 'orbit',
    })
    expect(booked.status(), slot).toBe(303)
  }
  return {
    office,
    async undo() {
      const id = site.sql(`SELECT MAX(id) AS id FROM closure`)[0]?.id
      await post(office, `/staff/closures/${String(id)}/reopen/`)
      site.sql(`DELETE FROM booking WHERE name LIKE 'Full %'`)
      await office.dispose()
    },
  }
}

for (const javaScriptEnabled of [true, false]) {
  siteTest.describe(javaScriptEnabled ? 'with script' : 'without script', () => {
    siteTest.use({ javaScriptEnabled })

    siteTest(
      `DS-196, BA-150, R67: two people each choose a time in a select that says which day is full or closed; an empty or repeated time books nothing (${javaScriptEnabled ? 'script' : 'no script'})`,
      async ({ page, site }) => {
        siteTest.setTimeout(300_000)
        await page.setExtraHTTPHeaders({ 'X-Forwarded-For': clientAddress() })
        const days = await closedAndFull(site)
        let made: SitePatient[] = []
        try {
          const parent = await sitePatient(site, days.office)
          const child = await newChild(site, days.office, parent)
          made = [parent, { ...child, password: '' }]
          await page.setViewportSize({ width: 320, height: 640 })
          await signInPage(page, parent, 'en')
          await page.goto('/en/portal/book/')
          for (const who of [parent, child])
            await page.getByRole('checkbox', { name: new RegExp(who.last) }).check()
          await page.getByRole('radio', { name: /^Something else/ }).check()
          await page.getByRole('button', { name: 'Continue: choose a time' }).click()

          const selects = page.getByRole('combobox', { name: /^Time for/ })
          await expect(selects).toHaveCount(2)
          for (const who of [parent, child])
            await expect(
              page.getByRole('combobox', { name: `Time for ${who.first} ${who.last}` }),
            ).toBeVisible()
          for (const select of await selects.all()) {
            const off = select.locator('option[disabled]')
            await expect(off.filter({ hasText: /: Closed$/i })).not.toHaveCount(0)
            await expect(off.filter({ hasText: /: No open time/i })).not.toHaveCount(0)
          }
          await expect(page.getByRole('main')).toContainText(/You can book online up to/)
          expect(await sideways(page)).toBe(0)
          await page.evaluate(() => {
            document.documentElement.style.fontSize = '200%'
          })
          expect(await sideways(page), 'at 200% text').toBe(0)

          const send = page.getByRole('button', { name: 'Book the visits', exact: true })
          const values = await selects
            .first()
            .locator('option:not([disabled])')
            .evaluateAll((all) =>
              all.map((o) => (o as HTMLOptionElement).value).filter((v) => v !== ''),
            )
          const one = must(values[0], 'a time')
          const two = must(values[1], 'another time')
          const refused = async (label: string, faulty: number[]) => {
            await send.click()
            // Without script: the next test (a page that loads with its summary).
            if (javaScriptEnabled)
              await expect(page.getByRole('alert').first(), label).toBeFocused()
            for (const i of [0, 1]) {
              const select = selects.nth(i)
              if (faulty.includes(i)) {
                await expect(select, label).toHaveAttribute('aria-invalid', 'true')
                await expect(select, label).toHaveAttribute('aria-describedby', 'bk-slot-e')
              } else await expect(select, label).not.toHaveAttribute('aria-invalid', 'true')
            }
            await expect(page.locator('#bk-slot-e'), label).toBeVisible()
            expect(upcoming(site, parent.id), label).toEqual([])
          }
          await selects.first().selectOption(one)
          await refused('one select empty', [1])
          await selects.first().selectOption(one)
          await selects.nth(1).selectOption(one)
          await refused('the same time twice', [0, 1])
          await selects.first().selectOption(one)
          await selects.nth(1).selectOption(two)
          await send.click()
          await expect(page).toHaveURL(/\/portal\/book\/done\/$/)
          expect(upcoming(site, parent.id).map((r) => r.slot)).toEqual([one])
          expect(upcoming(site, child.id).map((r) => r.slot)).toEqual([two])
        } finally {
          for (const who of made)
            site.sql(`DELETE FROM booking WHERE patient_id = ${String(who.id)}`)
          await days.undo()
        }
      },
    )
  })
}

siteTest.describe('without script, a refused send', () => {
  siteTest.use({ javaScriptEnabled: false })

  siteTest(
    'DS-196 (d, e), BA-150: with two selects left empty the summary takes the focus without script too (bugs cr-11-sit7-accessibility-2, cr-11-T61-regression-4)',
    async ({ page, site }) => {
      await page.setExtraHTTPHeaders({ 'X-Forwarded-For': clientAddress() })
      const office = await siteDesk(site)
      const parent = await sitePatient(site, office)
      const child = await newChild(site, office, parent)
      await office.dispose()
      await signInPage(page, parent, 'en')
      await page.goto('/en/portal/book/')
      for (const who of [parent, child])
        await page.getByRole('checkbox', { name: new RegExp(who.last) }).check()
      await page.getByRole('radio', { name: /^Something else/ }).check()
      await page.getByRole('button', { name: 'Continue: choose a time' }).click()
      await page.getByRole('button', { name: 'Book the visits', exact: true }).click()
      await expect(page.getByRole('alert').first()).toBeFocused()
    },
  )
})
