// cr-8, design flow F15, the patient portal's pages on the server (cr-8-T23): BA-47, BA-65,
// BA-75, BA-78, BA-80 (R57, R72, R82, R86, R90), DS-65, DS-83, DS-87. The first tests read the
// status of each page and form and the records; the tests from "on screen" down use the pages of
// cr-8-T27. A test that changes something makes its own patient and bookings; the seeded logins
// are only signed in to.
import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'
import { must } from './cr2-support.js'
import {
  Actor,
  BASE,
  SEEDED,
  SEED_PASSWORD,
  VIEWS,
  assistant,
  clientAddress,
  officeBooking,
  newPatient,
  patientWithLogin,
  q,
  sideways,
  sql,
  uiSignIn,
  word,
  settled,
} from './cr8-support.js'

test.use({ baseURL: BASE })

const GUARDIAN = SEEDED.guardianNumber

const PAGES = ['/portal/', '/portal/visits/', '/portal/details/', '/portal/details/change/']
const visit = (id: number) =>
  must(sql(`SELECT status, visit_state, patient_id FROM booking WHERE id = ${String(id)}`)[0], 'b')
const requests = (patient: number) =>
  sql(
    `SELECT * FROM admin_request WHERE kind = 'detail_change' AND patient_id = ${String(patient)}`,
  )

async function booked(patient: number) {
  const b = await officeBooking()
  sql(`UPDATE booking SET patient_id = ${String(patient)} WHERE id = ${String(b.id)}`)
  return b
}

test('BA-78, BA-80: the portal pages open for a patient in fa and en with the test-portal line, and staff and strangers are not let in', async () => {
  const desk = await assistant()
  const p = await patientWithLogin(desk)
  for (const prefix of ['', '/en']) {
    for (const path of PAGES) {
      const res = await p.actor.get(`${prefix}${path}`)
      expect(res.status(), `${prefix}${path}`).toBe(200)
      expect(await res.text(), `${prefix}${path}`).toContain(prefix === '' ? 'آزمایشی' : 'test')
    }
  }
  for (const path of PAGES) {
    // P8: a refused GET goes to the session's own home.
    const res = await desk.get(path)
    expect([res.status(), res.headers().location], `staff ${path}`).toEqual([303, '/staff/'])
  }
  await Promise.all([desk.close(), p.actor.close()])
})

test('BA-47: another patient’s booking is not found for cancel, and another record cannot be opened', async () => {
  const desk = await assistant()
  const mine = await patientWithLogin(desk)
  const theirs = await newPatient(desk)
  const b = await booked(theirs.id)
  const cancel = await mine.actor.post('/portal/visits/cancel/', {
    booking: String(b.id),
    confirm: 'yes',
  })
  expect(cancel.status()).toBe(404)
  expect(visit(b.id).status).toBe('booked')
  const swap = await mine.actor.post('/portal/switch/', {
    patient: String(theirs.id),
    back: 'details',
  })
  expect(swap.status()).toBe(404)
  const details = await (await mine.actor.get('/portal/details/')).text()
  expect(details).not.toContain(theirs.last)
  await Promise.all([desk.close(), mine.actor.close()])
})

test('BA-47: a login with two records opens both and no third; a removed link closes that record', async () => {
  const desk = await assistant()
  const a = await patientWithLogin(desk)
  const b = await newPatient(desk)
  const c = await newPatient(desk)
  const links = `/staff/patients/${String(b.id)}/links/`
  const linked = await desk.post(links, { op: 'add', login: a.number, rel: 'child' })
  expect(linked.status()).toBe(303)
  const visits = {
    a: await booked(a.id),
    b: await booked(b.id),
    c: await booked(c.id),
  }
  // "Opens" is read from the two requests that
  // name a record or its booking: the switcher, and the "cancel this visit?" question.
  const switchTo = async (patient: number) =>
    (await a.actor.post('/portal/switch/', { patient: String(patient) })).status()
  const askCancel = async (id: number) =>
    (await a.actor.post('/portal/visits/cancel/', { booking: String(id) })).status()

  expect([await switchTo(a.id), await switchTo(b.id), await switchTo(c.id)]).toEqual([
    303, 303, 404,
  ])
  expect([
    await askCancel(visits.a.id),
    await askCancel(visits.b.id),
    await askCancel(visits.c.id),
  ]).toEqual([200, 200, 404])

  const [login] = sql(`SELECT id FROM login WHERE sign_in = ${q(a.number)}`)
  const removed = await desk.post(links, { op: 'remove', login: String(login?.id) })
  expect(removed.status()).toBe(303)
  // The record that was open when the link went is closed too.
  expect((await a.actor.get('/portal/visits/')).status()).toBe(200)
  expect([await switchTo(a.id), await switchTo(b.id)]).toEqual([303, 404])
  expect([await askCancel(visits.a.id), await askCancel(visits.b.id)]).toEqual([200, 404])
  expect(visit(visits.b.id).status).toBe('booked')
  await Promise.all([desk.close(), a.actor.close()])
})

test('BA-57: a guardian with no record of their own signs in and opens only the linked record', async () => {
  // The seeded guardian-only login. Signing in and switching change nothing but its session.
  const own = sql(
    `SELECT l.sign_in AS signIn, x.patient_id AS patient, x.relationship AS rel FROM login l JOIN login_patient x ON x.login_id = l.id JOIN issued_number n ON n.number = l.sign_in WHERE l.sign_in = ${q(GUARDIAN)}`,
  )
  expect(own).toHaveLength(1)
  expect(own[0]?.rel).toBe('guardian')
  const desk = await assistant()
  const other = await newPatient(desk)
  const guardian = await Actor.signedIn(GUARDIAN, SEED_PASSWORD)
  expect((await guardian.get('/portal/')).status()).toBe(200)
  const switchTo = async (patient: number) =>
    (await guardian.post('/portal/switch/', { patient: String(patient) })).status()
  expect([await switchTo(Number(own[0]?.patient)), await switchTo(other.id)]).toEqual([303, 404])
  await Promise.all([desk.close(), guardian.close()])
})

test('BA-65: a patient cancels their own visit after confirming; within 2 hours it is refused', async () => {
  const desk = await assistant()
  const p = await patientWithLogin(desk)
  const b = await booked(p.id)
  const ask = await p.actor.post('/portal/visits/cancel/', { booking: String(b.id) })
  expect(ask.status()).toBe(200)
  expect(visit(b.id).status).toBe('booked')
  const done = await p.actor.post('/portal/visits/cancel/', {
    booking: String(b.id),
    confirm: 'yes',
  })
  expect([done.status(), done.headers().location]).toEqual([303, '/portal/visits/'])
  expect(visit(b.id).status).toBe('cancelled')

  const soon = await booked(p.id)
  // The server's clock is fixed at 2026-12-12 08:00 Tehran: the visit is moved to 09:00.
  const nine = Date.parse('2026-12-12T09:00:00+03:30') / 1000
  sql(
    `UPDATE booking SET starts_at = ${String(nine)} + ${String(soon.id)}, ends_at = ${String(nine + 900)} + ${String(soon.id)} WHERE id = ${String(soon.id)}`,
  )
  const late = await p.actor.post('/portal/visits/cancel/', {
    booking: String(soon.id),
    confirm: 'yes',
  })
  expect(late.status()).toBe(409)
  expect(visit(soon.id).status).toBe('booked')
  await Promise.all([desk.close(), p.actor.close()])
})

test('BA-75: a change of landline and insurer makes one request with those two fields; the record keeps the old values, and a second request waits', async () => {
  const desk = await assistant()
  const p = await patientWithLogin(desk)
  const landline = '02188000000'
  const sent = await p.actor.post('/portal/details/change/', {
    landline,
    insurer: 'other',
    number: '1234567',
  })
  expect([sent.status(), sent.headers().location]).toEqual([303, '/portal/details/'])
  const made = requests(p.id)
  expect(made).toHaveLength(1)
  const fields = (JSON.parse(String(made[0]?.proposed)) as { field: string }[]).map((r) => r.field)
  expect(fields.sort()).toEqual(['insurer', 'landline'])
  expect(sql(`SELECT landline, insurer FROM patient WHERE id = ${String(p.id)}`)[0]).toMatchObject({
    landline: null,
    insurer: '',
  })
  const again = await p.actor.post('/portal/details/change/', { city: word() })
  expect(again.status()).toBe(409)
  expect(requests(p.id)).toHaveLength(1)
  await Promise.all([desk.close(), p.actor.close()])
})

test('BA-75: a form that changes nothing makes no request', async () => {
  const desk = await assistant()
  const p = await patientWithLogin(desk)
  const none = await p.actor.post('/portal/details/change/', {})
  expect(none.status()).toBe(409)
  expect(requests(p.id)).toHaveLength(0)
  await Promise.all([desk.close(), p.actor.close()])
})

test('BA-57: a patient adds a person, who becomes the open record; a second "self" is refused', async () => {
  const desk = await assistant()
  const p = await patientWithLogin(desk)
  const last = word()
  const birth = { birth_year: '1395', birth_month: '2', birth_day: '10' }
  const form = { first: 'Sample', last, rel: 'child', ...birth }
  const added = await p.actor.post('/portal/people/new/', form)
  expect([added.status(), added.headers().location]).toEqual([303, '/portal/'])
  const child = must(sql(`SELECT id, verified FROM patient WHERE last_name = ${q(last)}`)[0], 'c')
  expect(child.verified).toBe(0)
  const self = await p.actor.post('/portal/people/new/', { ...form, last: word(), rel: 'self' })
  expect(self.status()).toBe(409)
  await Promise.all([desk.close(), p.actor.close()])
})

// ---------- On screen (cr-8-T27) ----------

const WORDS = {
  fa: {
    prefix: '',
    home: 'خانه',
    openRecord: 'پروندهٔ باز',
    visits: 'نوبت‌های ',
    details: 'مشخصات ',
    change: 'درخواست تغییر مشخصات ',
    addHeading: 'افزودن یک نفر به این حساب',
    addPerson: 'افزودن فرزند یا عضو دیگر خانواده',
    people: 'افراد این حساب',
    open: '(این پرونده باز است)',
    changeAsk: 'درخواست تغییر مشخصات',
    send: 'فرستادن درخواست',
    landline: 'تلفن ثابت',
    email: 'ایمیل',
    waiting: 'منتظر تأیید مطب:',
    waitingTag: 'تغییر در انتظار تأیید',
    alreadyWaiting: 'یک درخواست تغییر هنوز منتظر تأیید مطب است.',
    nothing: 'چیزی تغییر نکرده است.',
    badLandline: 'تلفن ثابت را با کد شهر بنویسید.',
    safety: 'منتظر پاسخ نمانید',
    cancel: 'لغو این نوبت',
    cancelDo: 'لغو نوبت',
    keep: 'نوبت بماند',
    cancelled: 'نوبت لغو شد.',
    noVisit: 'نوبتی ثبت نشده است.',
    tooLate: 'کمتر از ۲ ساعت به این نوبت مانده است.',
    visited: 'مراجعه کردید',
    noPast: 'هنوز مراجعه‌ای ثبت نشده است.',
    first: 'نام',
    last: 'نام خانوادگی',
    day: 'روز',
    month: 'ماه',
    year: 'سال',
    birthYear: '1395',
    child: 'فرزند',
    add: 'افزودن',
    unverified: 'مطب هنوز مشخصات را بررسی نکرده است',
    firstRequired: 'نام را بنویسید.',
  },
  en: {
    prefix: '/en',
    home: 'Home',
    openRecord: 'Open record',
    visits: 'Visits: ',
    details: 'Details: ',
    change: 'Ask to change the details: ',
    addHeading: 'Add a person to this account',
    addPerson: 'Add a child or another family member',
    people: 'People on this account',
    open: '(this record is open)',
    changeAsk: 'Ask to change your details',
    send: 'Send the request',
    landline: 'Landline',
    email: 'Email',
    waiting: 'Waiting for the office:',
    waitingTag: 'Change waiting for approval',
    alreadyWaiting: 'A change request is still waiting for the office.',
    nothing: 'Nothing has changed.',
    badLandline: 'Enter the landline with its area code.',
    safety: 'do not wait for a reply',
    cancel: 'Cancel this visit',
    cancelDo: 'Cancel the visit',
    keep: 'Keep the visit',
    cancelled: 'The visit is cancelled.',
    noVisit: 'No visit is booked.',
    tooLate: 'The visit is less than 2 hours away.',
    visited: 'Visited',
    noPast: 'No visit to the office is recorded yet.',
    first: 'First name',
    last: 'Last name',
    day: 'Day',
    month: 'Month',
    year: 'Year',
    birthYear: '2016',
    child: 'Child',
    add: 'Add',
    unverified: 'The office has not checked the details yet',
    firstRequired: 'Enter the first name.',
  },
} as const

const WCAG = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']

/** No axe violation and no sideways scroll on the page as it stands. */
async function sound(page: Page, where: string) {
  await settled(page)
  const found = await new AxeBuilder({ page }).withTags(WCAG).analyze()
  expect(
    found.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`),
    where,
  ).toEqual([])
  expect(await sideways(page), where).toBe(0)
}

const h1 = (page: Page) => page.getByRole('heading', { level: 1 })

async function signedIn(page: Page, user: string, password: string, prefix: string) {
  await page.setExtraHTTPHeaders({ 'X-Forwarded-For': clientAddress() })
  await uiSignIn(page, user, password, prefix)
  await expect(page).toHaveURL(new RegExp(`${prefix}/portal/$`))
}

for (const [lang, w] of Object.entries(WORDS)) {
  for (const view of VIEWS) {
    const where = `${lang}, ${view.name}`
    test.describe(where, () => {
      test.use({ viewport: view.viewport })

      test(`BA-78, DS-65: the seeded mother's home, visits, details, change and add-person pages, and switching to her son keeps the page (${where})`, async ({
        page,
      }) => {
        await signedIn(page, SEEDED.mother, SEED_PASSWORD, w.prefix)
        const people = page.getByRole('navigation', { name: w.people })
        const openCard = people.locator('[aria-current="true"]')
        for (const [path, heading] of [
          ['/portal/', w.home],
          ['/portal/visits/', w.visits],
          ['/portal/details/', w.details],
          ['/portal/details/change/', w.change],
          ['/portal/people/new/', w.addHeading],
        ] as const) {
          await page.goto(`${w.prefix}${path}`)
          await expect(h1(page), path).toContainText(heading)
          await expect(openCard, path).toContainText('مریم')
          await expect(openCard, path).toContainText(w.open)
          // BA-78: no payment, private note, staff message or unshared note.
          await expect(page.getByRole('main'), path).not.toContainText(
            /1,500,000|۱٬۵۰۰٬۰۰۰|private note of the second doctor|staff message about a record|یادداشت نمونهٔ منشی/,
          )
          await sound(page, path)
        }

        await page.goto(`${w.prefix}/portal/visits/`)
        await people.getByRole('button', { name: /علی/ }).click()
        await expect(page).toHaveURL(new RegExp(`${w.prefix}/portal/visits/$`))
        await expect(h1(page)).toContainText('علی')
        await expect(openCard).toContainText('علی')
        await expect(people.getByRole('button', { name: /مریم/ })).toBeVisible()
      })

      test(`BA-65: cancel a visit on screen: keep it, then cancel it; within 2 hours only the office can (${where})`, async ({
        page,
      }) => {
        const desk = await assistant()
        const p = await patientWithLogin(desk)
        const b = await booked(p.id)
        await signedIn(page, p.number, p.password, w.prefix)
        await page.goto(`${w.prefix}/portal/visits/`)
        await page.getByRole('button', { name: w.cancel }).click()
        await expect(h1(page)).toContainText(p.last)
        await sound(page, 'the question')
        await page.getByRole('link', { name: w.keep }).click()
        await expect(page.getByRole('button', { name: w.cancel })).toBeVisible()
        expect(visit(b.id).status).toBe('booked')

        await page.getByRole('button', { name: w.cancel }).click()
        await page.getByRole('button', { name: w.cancelDo }).click()
        await expect(page).toHaveURL(new RegExp(`${w.prefix}/portal/visits/#done$`))
        await expect(page.getByRole('main')).toContainText(w.noVisit)
        await expect(page.getByText(w.cancelled)).toBeVisible()
        expect(visit(b.id).status).toBe('cancelled')

        const soon = await booked(p.id)
        // The server's clock is fixed at 2026-12-12 08:00 Tehran: the visit is moved to 09:00.
        const nine = Date.parse('2026-12-12T09:00:00+03:30') / 1000 + soon.id
        sql(
          `UPDATE booking SET starts_at = ${String(nine)}, ends_at = ${String(nine + 900)} WHERE id = ${String(soon.id)}`,
        )
        await page.goto(`${w.prefix}/portal/visits/`)
        await expect(page.getByRole('main')).toContainText(w.tooLate)
        await expect(page.getByRole('button', { name: w.cancel })).toHaveCount(0)
        await desk.close()
      })

      test(`DS-87: past visits list only checked-in ones, marked as visited (${where})`, async ({
        page,
      }) => {
        const desk = await assistant()
        const p = await patientWithLogin(desk)
        await signedIn(page, p.number, p.password, w.prefix)
        await page.goto(`${w.prefix}/portal/visits/`)
        await expect(page.getByRole('main')).toContainText(w.noPast)

        // Two visits before the servers' fixed clock: one checked in, one not.
        const seen = await booked(p.id)
        const missed = await booked(p.id)
        for (const [b, state] of [
          [seen, "'seen'"],
          [missed, 'NULL'],
        ] as const) {
          const then = Date.parse('2026-12-05T16:00:00+03:30') / 1000 + b.id
          sql(
            `UPDATE booking SET starts_at = ${String(then)}, ends_at = ${String(then + 900)}, visit_state = ${state} WHERE id = ${String(b.id)}`,
          )
        }
        await page.reload()
        await expect(page.getByRole('main')).not.toContainText(w.noPast)
        await expect(
          page.getByRole('listitem').filter({ has: page.getByText(w.visited, { exact: true }) }),
        ).toHaveCount(1)
        await sound(page, 'past visits')
        await desk.close()
      })

      test(`BA-75, DS-78, DS-83: a change request on screen: refused, sent, shown as waiting, and no second one (${where})`, async ({
        page,
      }) => {
        const desk = await assistant()
        const p = await patientWithLogin(desk)
        await signedIn(page, p.number, p.password, w.prefix)
        await page.goto(`${w.prefix}/portal/details/`)
        await page.getByRole('link', { name: w.changeAsk }).click()
        await expect(h1(page)).toContainText(w.change)
        await expect(page.getByRole('main')).toContainText(w.safety)
        const send = page.getByRole('button', { name: w.send })
        // (cr-11-T56, DS-158) The number's own box, in the group that carries the name.
        const landline = page
          .getByRole('group', { name: w.landline })
          .locator('input[name="landline"]')

        await send.click()
        await expect(page.getByRole('alert')).toContainText(w.nothing)
        await landline.fill('12')
        await send.click()
        await expect(page.getByRole('alert').getByRole('link')).toHaveText(w.badLandline)
        await expect(landline).toHaveValue('12')
        await expect(landline).toHaveAttribute('aria-invalid', 'true')
        await sound(page, 'the refused form')
        expect(requests(p.id)).toHaveLength(0)

        await landline.fill('')
        const email = page.getByRole('textbox', { name: w.email })
        const address = `${word()}@example.com`
        await email.fill(address)
        await send.click()
        await expect(page).toHaveURL(new RegExp(`${w.prefix}/portal/details/#done$`))
        await expect(page.getByRole('main')).toContainText(w.waiting)
        await expect(page.getByRole('main')).toContainText(w.waitingTag)
        await expect(page.getByRole('main')).not.toContainText(address)
        await sound(page, 'waiting')
        expect(requests(p.id)).toHaveLength(1)

        await page.getByRole('link', { name: w.changeAsk }).click()
        await email.fill(`${word()}@example.com`)
        await send.click()
        await expect(page.getByRole('alert')).toContainText(w.alreadyWaiting)
        expect(requests(p.id)).toHaveLength(1)
        await desk.close()
      })

      test(`BA-57: add a child on screen: an empty form names what is missing, and the new record opens (${where})`, async ({
        page,
      }) => {
        const desk = await assistant()
        const p = await patientWithLogin(desk)
        await signedIn(page, p.number, p.password, w.prefix)
        await page.getByRole('link', { name: w.addPerson }).click()
        const add = page.getByRole('button', { name: w.add, exact: true })
        await add.click()
        await expect(page.getByRole('alert')).toContainText(w.firstRequired)
        await sound(page, 'the empty form')

        const last = word()
        await page.getByRole('textbox', { name: w.first, exact: true }).fill('Sample')
        await page.getByRole('textbox', { name: w.last, exact: true }).fill(last)
        await page.getByRole('textbox', { name: w.day, exact: true }).fill('10')
        await page.getByRole('combobox', { name: w.month, exact: true }).selectOption('2')
        await page.getByRole('textbox', { name: w.year, exact: true }).fill(w.birthYear)
        await page.getByRole('radio', { name: w.child, exact: true }).check()
        await add.click()
        await expect(page).toHaveURL(new RegExp(`${w.prefix}/portal/#done$`))
        // The home names whose record is open beside its heading (DS-114).
        await expect(page.getByRole('main')).toContainText(new RegExp(`${w.openRecord}: .*${last}`))
        await expect(page.getByRole('navigation', { name: w.people })).toContainText(w.unverified)
        await sound(page, 'the new record’s home')
        await desk.close()
      })
    })
  }
}

test('BA-47: by direct request, no session and a staff session reach no patient form', async () => {
  const desk = await assistant()
  const p = await patientWithLogin(desk)
  const b = await booked(p.id)
  const stranger = await Actor.make()
  for (const path of [...PAGES, '/portal/people/new/', '/portal/record/']) {
    for (const prefix of ['', '/en']) {
      const res = await stranger.get(`${prefix}${path}`)
      expect([303, 401], `${prefix}${path}`).toContain(res.status())
      expect(await res.text(), `${prefix}${path}`).not.toContain(p.last)
    }
  }
  const forms: [string, Record<string, string>][] = [
    ['/portal/visits/cancel/', { booking: String(b.id), confirm: 'yes' }],
    ['/portal/details/change/', { landline: '02188000000' }],
    ['/portal/people/new/', { first: 'Sample', last: word(), rel: 'other' }],
    ['/portal/switch/', { patient: String(p.id) }],
  ]
  for (const [path, form] of forms) {
    expect([303, 401, 403], `stranger ${path}`).toContain(
      (await stranger.send(path, { csrf: 'x', ...form })).status(),
    )
    expect((await desk.post(path, form)).status(), `staff ${path}`).toBe(403)
    expect((await p.actor.send(path, { csrf: 'x', ...form })).status(), `forged ${path}`).toBe(403)
  }
  expect(visit(b.id).status).toBe('booked')
  expect(requests(p.id)).toHaveLength(0)
  await Promise.all([desk.close(), stranger.close(), p.actor.close()])
})

test('BA-75, DS-78 (bug cr-8-T37-regression-1): landline, passport number, nationality and sex each have a line, "Not given" when empty, and a waiting change is marked', async ({
  page,
}) => {
  const desk = await assistant()
  const p = await patientWithLogin(desk)
  await signedIn(page, p.number, p.password, '/en')
  await page.goto('/en/portal/details/')
  /** The value of a term: the definition that follows it. */
  const line = (term: string) =>
    page
      .getByRole('term')
      .filter({ hasText: new RegExp(`^${term}$`) })
      .locator('xpath=following-sibling::*[1]')
  for (const term of ['Landline', 'Passport number', 'Nationality', 'Sex']) {
    await expect(line(term), term).toHaveText('Not given')
  }
  expect(
    (await p.actor.post('/portal/details/change/', { landline: '02188000000' })).status(),
  ).toBe(303)
  await page.reload()
  await expect(line('Landline')).toContainText('Change waiting for approval')
  await expect(line('Sex')).toHaveText('Not given')
  await Promise.all([desk.close(), p.actor.close()])
})
