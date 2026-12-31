// cr-11-T61, deleting a patient's information because the patient asked (R103, BA-104; DS-111).
// Every test makes its own records, logins and visits (the seed's records for this, 9100001 to
// 9100004, would be gone after one run). Not here: "medical records may be deleted" turned on
// (backend/worker/test/erase-pages.test.ts has it; the portal server runs with it off), and what
// else starts from a sealed record's messages, versions, requests and visits (bugs
// cr-11-sit3-pen-01 and -03, the backend's tests), and the privacy notice (cr-11-T62, not placed yet).
import { expect, test, type Page } from '@playwright/test'
import { must } from './cr2-support.js'
import {
  Actor,
  BASE,
  DESKTOP_VIEW,
  PHONE_VIEW,
  SEED_PASSWORD,
  SEEDED,
  admin,
  assistant,
  clientAddress,
  csrfIn,
  doctor,
  faDigits,
  latinDigits,
  loginIdOf,
  nationalCode,
  newPatient,
  officeBooking,
  patientWithLogin,
  q,
  sideways,
  sql,
  uiSignIn,
  word,
  type Booking,
  type Patient,
} from './cr8-support.js'

test.use({ baseURL: BASE })
test.beforeEach(async ({ page }) => {
  await page.setExtraHTTPHeaders({ 'X-Forwarded-For': clientAddress() })
})

const erasePath = (pid: number, p = '/en') => `${p}/staff/admin/patients/${String(pid)}/erase/`
const sealedPath = (pid: number) => `/en/staff/admin/sealed/${String(pid)}/`
const recordPath = (pid: number) => `/en/staff/patients/${String(pid)}/details/`
/** The hidden `shown` of a record's erase page as the admin is given it: a post carries it. */
const shownOn = async (who: Actor, pid: number) => {
  const answer = await who.get(erasePath(pid))
  return must(/name="shown" value="([^"]+)"/.exec(await answer.text())?.[1], "the page's shown")
}
/** Three days before the server's fixed today: nobody else's visits are moved there by id. */
const PAST_DAY = '2026-12-09'

/** A visit of this record that the office booked and linked. */
async function visitOf(desk: Actor, p: Patient): Promise<Booking> {
  const b = await officeBooking(`Sample ${p.last}`, p.tel)
  const linked = await desk.post(`/staff/bookings/${String(b.id)}/link/`, { patient: String(p.id) })
  expect(linked.status(), 'the visit is linked').toBe(303)
  return b
}

/** A visit that was seen three days ago, and a doctor's note: the record's medical part. */
async function medicalPart(desk: Actor, p: Patient) {
  const b = await visitOf(desk, p)
  const at = Date.parse(`${PAST_DAY}T05:00:00+03:30`) / 1000 + b.id
  sql(
    `UPDATE booking SET starts_at = ${String(at)}, ends_at = ${String(at + 1)}, visit_state = 'seen',
       arrived_at = ${String(at)}, in_exam_at = ${String(at)}, seen_at = ${String(at)}
     WHERE id = ${String(b.id)}`,
  )
  const note = `Sample note ${word()}`
  const doc = await doctor()
  const written = await doc.post(`/en/staff/patients/${String(p.id)}/care/`, { text: note })
  expect(written.status(), 'the note').toBe(303)
  await doc.close()
  return { past: b, note }
}

/** What the look-up's plain search answers this login for these words: is the record linked? */
async function finds(actor: Actor, words: string, pid: number): Promise<boolean> {
  const answer = await actor.post('/en/staff/find/', { q: words, archived: 'on' })
  expect(answer.status(), `the search for ${words}`).toBe(200)
  return (await answer.text()).includes(`/en/staff/patients/${String(pid)}/`)
}

/** The visit is cancelled and another patient can be booked at its time. */
async function cancelledAndFree(desk: Actor, b: Booking) {
  const row = must(sql(`SELECT * FROM booking WHERE id = ${String(b.id)}`)[0], 'the visit')
  expect(row.status, 'the upcoming visit').toBe('cancelled')
  const slot = `${b.date}T${b.time}`
  const again = await desk.post('/staff/bookings/', {
    slot,
    name: `Sample ${word()}`,
    tel: `0912000${String(b.id % 10_000).padStart(4, '0')}`,
    child: 'no',
    reason: 'orbit',
  })
  if (again.status() === 303) return
  // Another test booked the time in between: then it is that booking that holds it.
  expect(again.status(), 'the freed time').toBe(409)
  expect(
    sql(
      `SELECT id FROM booking WHERE status = 'booked' AND id <> ${String(b.id)}
       AND starts_at = ${String(row.starts_at)} AND doctor_id = ${String(row.doctor_id)}`,
    ),
    'who holds the freed time',
  ).toHaveLength(1)
}

/** The words of the page that answers a sign-in with these two. */
async function signInAnswer(page: Page, user: string, password: string): Promise<string> {
  await page.context().clearCookies()
  await uiSignIn(page, user, password, '/en')
  await expect(page.getByRole('alert')).toBeVisible()
  await expect(page).toHaveURL(/\/en\/sign-in\//)
  return page.getByRole('main').innerText()
}

/** A sign-in number that no login and no record uses. */
function unknownNumber(): string {
  for (;;) {
    const n = String(8_000_000 + Math.floor(Math.random() * 999_999))
    const used = sql(
      `SELECT 1 FROM login WHERE sign_in = ${q(n)} UNION SELECT 1 FROM issued_number WHERE number = ${q(n)}`,
    )
    if (used.length === 0) return n
  }
}

const gone = (page: Page, lang: 'fa' | 'en') =>
  page.getByRole('region', { name: lang === 'fa' ? 'پاک می‌شود' : 'Will be deleted' })

const EN = {
  way: (name: 'From the patient’s page' | 'By phone' | 'In person') => name,
  tick: 'I have checked who is asking.',
  number: 'To confirm, enter the patient number.',
  button: 'Delete for good',
}

/** The admin's three answers and the button, on the English page that is open. */
async function confirm(page: Page, way: 'From the patient’s page' | 'By phone', number: string) {
  await page.getByRole('radio', { name: way, exact: true }).check()
  await page.getByRole('checkbox', { name: EN.tick, exact: true }).check()
  await page.getByLabel(EN.number, { exact: true }).fill(number)
  await page.getByRole('button', { name: EN.button, exact: true }).click()
}

test('BA-104, BA-74 (fa, 360 px): a patient with nothing medical asks from "my details"; the admin is shown what goes, needs the way, the tick and the number, and then the record is in no search, list or export', async ({
  page,
  browser,
}) => {
  const desk = await assistant()
  const boss = await admin()
  const made = await patientWithLogin(desk)
  const email = `${word()}@example.com`
  const nid = nationalCode()
  // The details a deletion has to take, written on the record.
  sql(
    `UPDATE patient SET email = ${q(email)}, national_code = ${q(nid)} WHERE id = ${String(made.id)}`,
  )
  const upcoming = await visitOf(desk, made)
  const words = [made.number, `${made.first} ${made.last}`, made.tel, email, nid]
  for (const w of words) expect(await finds(desk, w, made.id), `before: ${w}`).toBe(true)

  // The patient asks, in their own browser, which stays signed in.
  const theirs = await browser.newContext({
    baseURL: BASE,
    viewport: PHONE_VIEW,
    extraHTTPHeaders: { 'X-Forwarded-For': clientAddress() },
  })
  const patient = await theirs.newPage()
  await uiSignIn(patient, made.number, made.password)
  await expect(patient).toHaveURL(/\/portal\/$/)
  await patient.goto('/portal/details/')
  await patient.getByText('درخواست پاک کردن اطلاعات من', { exact: true }).click()
  await patient.getByRole('button', { name: 'فرستادن درخواست پاک کردن', exact: true }).click()
  const waiting = patient.getByText('درخواست پاک کردن اطلاعات فرستاده شده و منتظر مطب است.')
  await expect(waiting).toBeVisible()
  expect(await sideways(patient)).toBe(0)
  await patient.reload()
  await expect(waiting).toBeVisible()
  expect(
    sql(`SELECT deleted_at FROM patient WHERE id = ${String(made.id)}`)[0]?.deleted_at,
    'asking deletes nothing',
  ).toBeNull()

  // The admin reaches the page from the request.
  await page.setViewportSize(PHONE_VIEW)
  await uiSignIn(page, SEEDED.admin, SEED_PASSWORD)
  await expect(page).toHaveURL(/\/staff\//)
  await page.goto('/staff/admin-requests/')
  await page
    .getByRole('listitem')
    .filter({ hasText: made.last })
    .getByRole('link', { name: 'پاک کردن اطلاعات', exact: true })
    .click()
  await expect(
    page.getByRole('heading', { level: 1, name: `پاک کردن اطلاعات ${made.first} ${made.last}؟` }),
  ).toBeVisible()
  const goes = gone(page, 'fa')
  // (cr-11-T171) always the last line, whatever the record holds
  await expect(goes.getByRole('listitem').last()).toContainText('متن درخواست‌های قبلی به مدیر')
  await expect(goes).toContainText('شمارهٔ موبایل')
  await expect(goes).toContainText('ایمیل')
  await expect(goes).toContainText('کد ملی')
  await expect(goes).toContainText(`${faDigits('1')} نوبت پیش رو`)
  await expect(page.getByRole('main')).toContainText('درخواست از صفحهٔ بیمار')
  await expect(page.getByRole('region', { name: /قفل می‌شود/ })).toHaveCount(0)
  // All of it goes: the sentence of a record whose medical part is locked is not on the page.
  await expect(page.getByRole('main')).not.toContainText('بخش پزشکی آن پاک نمی‌شود')
  await expect(page.getByRole('main')).toContainText('این کار برگشت ندارد.')
  expect(await sideways(page)).toBe(0)

  // Each of the three answers is required.
  const button = page.getByRole('button', { name: 'پاک کردن برای همیشه', exact: true })
  const tick = page.getByRole('checkbox', { name: 'هویت درخواست‌کننده را بررسی کرده‌ام.' })
  const number = page.getByLabel('برای تأیید، شمارهٔ پرونده را بنویسید.', { exact: true })
  await button.click()
  await expect(
    page.getByText('هویت درخواست‌کننده را بررسی کنید و این را علامت بزنید.').first(),
  ).toBeVisible()
  await expect(page.getByText('شمارهٔ پرونده را بنویسید.').first()).toBeVisible()
  await tick.check()
  await number.fill(faDigits(String(Number(made.number) + 1)))
  await button.click()
  await expect(
    page.getByText('این شمارهٔ این پرونده نیست. شماره را دوباره ببینید.').first(),
  ).toBeVisible()
  await expect(tick).toBeChecked()
  expect(
    sql(`SELECT deleted_at FROM patient WHERE id = ${String(made.id)}`)[0]?.deleted_at,
  ).toBeNull()

  // The patient's own request is chosen already as the way it was asked.
  await expect(page.getByRole('radio', { name: 'از صفحهٔ بیمار', exact: true })).toBeChecked()
  await number.fill(faDigits(made.number))
  await button.click()
  await expect(page).toHaveURL(/\/staff\/admin\/(#done)?$/)
  await expect(page.getByRole('main')).toContainText('پاک شد.')

  // Gone: in no search, list, locked list or export, and no detail in the row.
  const doc = await doctor()
  for (const who of [desk, doc, boss])
    for (const w of words) expect(await finds(who, w, made.id), `after: ${w}`).toBe(false)
  const row = must(sql(`SELECT * FROM patient WHERE id = ${String(made.id)}`)[0], 'the row')
  for (const value of [made.last, email, nid, made.tel.slice(1)])
    expect(JSON.stringify(row), 'nothing of it is stored').not.toContain(value)
  expect((await boss.get(recordPath(made.id))).status()).toBe(404)
  expect((await boss.get(sealedPath(made.id))).status(), 'nothing is locked').toBe(404)
  expect(await (await boss.get('/en/staff/admin/sealed/')).text()).not.toContain(made.last)
  const csv = (await (await boss.post('/en/staff/admin/users/export/')).body()).toString('utf8')
  expect(csv).not.toContain(made.number)
  expect(csv).not.toContain(made.last)
  expect(await (await boss.get('/en/staff/admin-requests/')).text()).not.toContain(made.last)
  await cancelledAndFree(desk, upcoming)

  // The open session is over, and the old sign-in is answered like a number nobody has.
  await patient.goto('/portal/details/')
  await expect(patient).toHaveURL(/\/sign-in\//)
  const known = await signInAnswer(patient, made.number, made.password)
  const unknown = await signInAnswer(patient, unknownNumber(), made.password)
  expect(known).toBe(unknown)

  // The number is not given again.
  const next = await newPatient(desk)
  expect(next.number).not.toBe(made.number)
  expect(sql(`SELECT 1 FROM issued_number WHERE number = ${q(made.number)}`)).toHaveLength(1)
  await theirs.close()
  await Promise.all([desk.close(), doc.close(), boss.close()])
})

test('BA-104 (en, 1280 px): a record with a seen visit and a note, asked by phone: the counts, then every search finds nothing and only the admin reads the locked record, with no contact detail; the history says how it was asked and every opening', async ({
  page,
}) => {
  const desk = await assistant()
  const doc = await doctor()
  const boss = await admin()
  const made = await patientWithLogin(desk)
  const email = `${word()}@example.com`
  const nid = nationalCode()
  const address = `Sample street ${word()}`
  const insurer = `INS${word()}`
  const emergency = `Contact${word()}`
  sql(
    `UPDATE patient SET email = ${q(email)}, national_code = ${q(nid)}, address = ${q(address)},
       insurance_no = ${q(insurer)}, em_first = ${q(emergency)} WHERE id = ${String(made.id)}`,
  )
  const { note } = await medicalPart(desk, made)
  const upcoming = await visitOf(desk, made)
  // The office raises the request (R81, R103): the contract's `erase` mark on a delete request.
  const raised = await desk.post('/en/staff/admin-requests/', {
    kind: 'delete',
    erase: 'on',
    patient: String(made.id),
    reason: `Sample asked by phone ${made.last}`,
  })
  expect(raised.status(), 'the request').toBe(303)
  const words = [made.number, `${made.first} ${made.last}`, made.tel, email, nid]
  for (const w of words) expect(await finds(doc, w, made.id), `before: ${w}`).toBe(true)

  await page.setViewportSize(DESKTOP_VIEW)
  await uiSignIn(page, SEEDED.admin, SEED_PASSWORD, '/en')
  await expect(page).toHaveURL(/\/en\/staff\//)
  await page.goto('/en/staff/admin-requests/')
  await page
    .getByRole('listitem')
    .filter({ hasText: made.last })
    .getByRole('link', { name: 'Delete the information', exact: true })
    .click()
  await expect(page.getByRole('main')).toContainText('This record has 1 past visit and 1 note.')
  const goes = gone(page, 'en')
  await expect(goes).toContainText(/mobile number/i)
  await expect(goes).toContainText(/national code/i)
  await expect(goes).toContainText(/emergency contact/i)
  await expect(goes).toContainText('1 upcoming visit')
  await expect(goes).toContainText(made.number)
  await expect(goes).not.toContainText(/date of birth/i)
  const locked = page.getByRole('region', { name: 'Will be locked; only the admin can open it' })
  await expect(locked).toContainText('1 note')
  await expect(locked).toContainText('past visit')
  await expect(page.getByRole('main')).toContainText(
    'The medical part is not deleted: it is locked, and only the admin can open it.',
  )
  expect(await sideways(page)).toBe(0)
  await confirm(page, 'By phone', made.number)
  await expect(page).toHaveURL(/\/en\/staff\/admin\/(#done)?$/)
  await expect(page.getByRole('main')).toContainText('Deleted.')

  for (const who of [desk, doc, boss])
    for (const w of words) expect(await finds(who, w, made.id), `after: ${w}`).toBe(false)
  for (const who of [desk, doc, boss]) {
    const day = await who.get(`/en/staff/day/${PAST_DAY}/`)
    expect(day.status()).toBe(200)
    expect(await day.text(), 'the day of the past visit').not.toContain(made.last)
  }
  expect((await boss.get(recordPath(made.id))).status()).toBe(404)
  expect((await doc.get(`/en/staff/patients/${String(made.id)}/care/`)).status()).toBe(404)
  await cancelledAndFree(desk, upcoming)

  // The patient's open session is over; the old number and email answer like unknown ones.
  const theirs = await made.actor.get('/en/portal/')
  expect([theirs.status(), theirs.headers().location]).toEqual([303, '/en/sign-in/'])
  const visitorPage = await page
    .context()
    .browser()
    ?.newPage({
      baseURL: BASE,
      extraHTTPHeaders: { 'X-Forwarded-For': clientAddress() },
    })
  const signedOut = must(visitorPage, 'a second browser page')
  const known = await signInAnswer(signedOut, made.number, made.password)
  expect(known).toBe(await signInAnswer(signedOut, unknownNumber(), made.password))
  await signedOut.close()

  // The locked list and record, from the admin's side.
  const opened = () =>
    sql(`SELECT id FROM audit WHERE action = 'sealed_open' AND patient_id = ${String(made.id)}`)
      .length
  await page.goto('/en/staff/admin/sealed/')
  await expect(page.getByRole('heading', { level: 1, name: 'Locked records' })).toBeVisible()
  expect(opened(), 'the list opens no record').toBe(0)
  await page.getByRole('link', { name: `${made.first} ${made.last}` }).click()
  await expect(page.getByRole('heading', { level: 1 })).toContainText(made.last)
  const main = page.getByRole('main')
  await expect(main).toContainText(made.number)
  await expect(main).toContainText(note)
  const shown = latinDigits(await main.innerText())
  for (const value of [made.tel.slice(1), email, nid, address, insurer, emergency])
    expect(shown, 'no contact detail on a locked record').not.toContain(value)
  // Read only: nothing to write with.
  await expect(main.getByRole('textbox')).toHaveCount(0)
  await expect(main.getByRole('button')).toHaveCount(0)
  expect(opened()).toBe(1)
  await page.reload()
  await expect(main).toContainText(note)
  expect(opened(), 'each opening is written').toBe(2)

  // The history, as the admin reads it: one line of the deletion, with no name.
  await page.goto('/en/staff/admin/audit/')
  await page.getByLabel('Patient number', { exact: true }).fill(made.number)
  await page.getByRole('button', { name: 'Show', exact: true }).click()
  const history = page.getByRole('table', { name: /Who did what/ })
  const deletion = history.getByRole('row').filter({ hasText: 'Patient’s information erased' })
  await expect(deletion).toHaveCount(1)
  await expect(deletion).toContainText('asked by phone')
  await expect(deletion).toContainText(made.number)
  await expect(deletion).not.toContainText(made.last)
  await expect(history.getByRole('row').filter({ hasText: 'Locked record opened' })).toHaveCount(2)
  await Promise.all([desk.close(), doc.close(), boss.close(), made.actor.close()])
})

test('BA-104: a login linked to a second record loses only the deleted one and still opens the other', async ({
  page,
}) => {
  const desk = await assistant()
  const made = await patientWithLogin(desk)
  const other = await newPatient(desk, { first: `Kin${word()}` })
  sql(
    `INSERT INTO login_patient (login_id, patient_id, relationship, created_at)
     VALUES (${String(loginIdOf(made.number))}, ${String(other.id)}, 'guardian', unixepoch())`,
  )

  await page.setViewportSize(PHONE_VIEW)
  await uiSignIn(page, SEEDED.admin, SEED_PASSWORD, '/en')
  await expect(page).toHaveURL(/\/en\/staff\//)
  await page.goto(erasePath(made.id))
  await expect(gone(page, 'en')).toContainText(`The link of sign-in ${made.number}`)
  // (cr-11-sit4-functional-05) by name as soon as the server sends the records it still opens
  await expect(page.getByRole('main')).toContainText(
    new RegExp(
      `It is linked to another record too|The record of ${other.first} .* \\(child\\) is linked to it`,
    ),
  )
  expect(await sideways(page)).toBe(0)
  await confirm(page, 'By phone', made.number)
  await expect(page).toHaveURL(/\/en\/staff\/admin\/(#done)?$/)

  await page.context().clearCookies()
  await uiSignIn(page, made.number, made.password, '/en')
  await expect(page).toHaveURL(/\/en\/portal\//)
  await page.goto('/en/portal/details/')
  const main = page.getByRole('main')
  await expect(main).toContainText(other.first)
  await expect(main).not.toContainText(made.last)
  await desk.close()
})

test('BA-104: a second press, from a page opened before the deletion, says it was already deleted and offers no button', async ({
  page,
  context,
}) => {
  const desk = await assistant()
  const made = await newPatient(desk)
  await uiSignIn(page, SEEDED.admin, SEED_PASSWORD, '/en')
  await expect(page).toHaveURL(/\/en\/staff\//)
  await page.goto(erasePath(made.id))
  const second = await context.newPage()
  await second.goto(erasePath(made.id))

  await confirm(page, 'By phone', made.number)
  await expect(page).toHaveURL(/\/en\/staff\/admin\/(#done)?$/)
  await confirm(second, 'By phone', made.number)
  await expect(second.getByRole('alert')).toContainText(
    `The information of record ${made.number} has already been deleted. There is nothing left to do.`,
  )
  await expect(second.getByRole('button', { name: EN.button })).toHaveCount(0)
  await expect(second.getByRole('main')).not.toContainText(made.last)
  expect(
    sql(`SELECT id FROM audit WHERE action = 'patient_erase' AND patient_id = ${String(made.id)}`),
  ).toHaveLength(1)
  await desk.close()
})

test('BA-104: the deletion, the locked list and a locked record are refused to everybody but the admin, and to an admin who is acting; nothing changes', async () => {
  const desk = await assistant()
  const doc = await doctor()
  const boss = await admin()
  const live = await patientWithLogin(desk)
  const sealed = await newPatient(desk)
  await medicalPart(desk, sealed)
  const full = (number: string) => ({ asked_by: 'desk', checked: 'yes', patient_no: number })
  const first = { ...full(sealed.number), shown: await shownOn(boss, sealed.id) }
  expect((await boss.post(erasePath(sealed.id), first)).status()).toBe(303)
  // The live record's post is the whole form, so that only who sends it can be why it is refused.
  const whole = { ...full(live.number), shown: await shownOn(boss, live.id) }

  const pages = [erasePath(live.id), '/en/staff/admin/sealed/', sealedPath(sealed.id)]
  // P8: a page of another area is refused or sent to the session's own home; never shown.
  const refused = async (who: Actor, label: string) => {
    for (const path of pages) {
      const answer = await who.get(path)
      expect([303, 403], `${label} GET ${path}`).toContain(answer.status())
      if (answer.status() === 303) {
        expect(answer.headers().location).toMatch(/^\/en\/(staff|portal)\/$/)
      }
      expect(await answer.text()).not.toContain(sealed.last)
    }
  }
  const sends = async (who: Actor, label: string, csrf: string) => {
    for (const [path, body] of [
      [erasePath(live.id), whole],
      [sealedPath(sealed.id), { sure: 'yes', patient_no: sealed.number }],
    ] as const) {
      const answer = await who.send(path, { csrf, ...body })
      expect(answer.status(), `${label} POST ${path}`).toBe(403)
    }
  }
  for (const [who, label] of [
    [desk, 'the assistant'],
    [doc, 'the doctor'],
    [live.actor, 'the patient'],
  ] as const) {
    await refused(who, label)
    await sends(who, label, await who.csrf())
  }
  // Nobody signed in is sent to sign in.
  const nobody = await Actor.make()
  for (const path of pages) {
    const answer = await nobody.get(path)
    expect(answer.status(), `nobody GET ${path}`).toBe(303)
    expect(answer.headers().location).toContain('sign-in')
  }
  // The admin acting as the patient (Q10), the patient's own request included.
  const acting = await boss.post(`/en/staff/admin/act/${String(loginIdOf(live.number))}/`, {
    reason: 'Sample check',
  })
  expect(acting.status(), 'the act starts').toBe(303)
  const csrf = csrfIn(await (await boss.get('/en/portal/details/')).text())
  await refused(boss, 'the acting admin')
  await sends(boss, 'the acting admin', csrf)
  const asked = await boss.send('/en/portal/erase/', { csrf, sure: 'yes' })
  expect(asked.status(), 'the acting admin asks').toBe(403)

  expect(sql(`SELECT deleted_at, sealed_at FROM patient WHERE id = ${String(live.id)}`)[0]).toEqual(
    { deleted_at: null, sealed_at: null },
  )
  expect(
    sql(`SELECT sealed_at FROM patient WHERE id = ${String(sealed.id)}`)[0]?.sealed_at,
  ).not.toBeNull()
  expect(sql(`SELECT id FROM admin_request WHERE patient_id = ${String(live.id)}`)).toHaveLength(0)
  await Promise.all([desk.close(), doc.close(), boss.close(), nobody.close(), live.actor.close()])
})

test('BA-104, BA-74: an assistant asks the admin, from the record, for the patient’s information to be deleted; the admin finds it by the patient’s name, with the way to the page (bug cr-11-T61-regression-2, cr-11-sit4-functional-01, cr-11-sit4-accessibility-2)', async ({
  page,
}) => {
  const desk = await assistant()
  const made = await newPatient(desk)
  await uiSignIn(page, SEEDED.assistant, SEED_PASSWORD, '/en')
  await expect(page).toHaveURL(/\/en\/staff\//)
  await page.goto(recordPath(made.id))
  // A request of its own, apart from "Delete a record" (R64, a mistake or a duplicate), which
  // names it.
  await page.getByText('Ask the admin to delete', { exact: true }).click()
  await expect(page.getByRole('form', { name: 'Ask the admin to delete' })).toContainText(
    'use “Ask to delete the patient’s information” instead',
  )
  const label = 'Ask to delete the patient’s information'
  await page.getByText(label, { exact: true }).press('Enter')
  const form = page.getByRole('form', { name: label })
  // No reason: refused, and it is still the same request.
  await form.getByRole('button', { name: 'Send to the admin', exact: true }).click()
  await expect(page.getByRole('alert')).toContainText('Write the reason.')
  await expect(form).toContainText(made.last)
  await form.getByLabel('Reason (required)', { exact: true }).fill(`Sample asked ${made.last}`)
  await form.getByRole('button', { name: 'Send to the admin', exact: true }).click()
  await expect(page.getByRole('status').filter({ hasText: /sent/i })).toBeVisible()
  expect(
    sql(`SELECT kind, erase FROM admin_request WHERE patient_id = ${String(made.id)}`),
  ).toEqual([{ kind: 'delete', erase: 1 }])

  await page.context().clearCookies()
  await uiSignIn(page, SEEDED.admin, SEED_PASSWORD, '/en')
  await expect(page).toHaveURL(/\/en\/staff\//)
  await page.goto('/en/staff/admin-requests/')
  const row = page.getByRole('region', {
    name: new RegExp(`^Delete a patient’s information, Open, ${made.first} ${made.last}, `),
  })
  await expect(row).toHaveCount(1)
  await row.getByRole('link', { name: 'Delete the information', exact: true }).click()
  await expect(page).toHaveURL(new RegExp(`${erasePath(made.id)}$`))
  await desk.close()
})

test('R64, R103: the plain delete of a record whose patient asked is refused with the reason and the way to the right page (bug cr-11-sit4-functional-02)', async ({
  page,
}) => {
  const desk = await assistant()
  const made = await newPatient(desk)
  const raised = await desk.post('/en/staff/admin-requests/', {
    kind: 'delete',
    erase: 'on',
    patient: String(made.id),
    reason: `Sample asked ${made.last}`,
  })
  expect(raised.status()).toBe(303)
  await uiSignIn(page, SEEDED.admin, SEED_PASSWORD, '/en')
  await expect(page).toHaveURL(/\/en\/staff\//)
  await page.goto(recordPath(made.id))
  await page.locator('#ad-delete > summary').click()
  // With script the question is a dialog, and a refusal opens it again.
  const ask = page.getByRole('alertdialog')
  await ask.getByLabel('Reason', { exact: true }).fill('Sample duplicate')
  await ask.getByLabel('I am sure.').check()
  await ask.getByRole('button', { name: 'Delete it', exact: true }).click()
  await expect(page.locator('#ad-delete-request')).toContainText(
    'The patient has asked for their information to be deleted, and that request is still open.',
  )
  await expect(ask.locator('.errsum')).toBeFocused()
  await expect(ask).not.toContainText('has already been answered')
  await page
    .locator('#ad-delete-request')
    .getByRole('link', { name: 'Delete the information', exact: true })
    .click()
  await expect(page).toHaveURL(new RegExp(`${erasePath(made.id)}$`))
  await desk.close()
})
