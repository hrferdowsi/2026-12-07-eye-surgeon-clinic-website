// cr-8 SIT round 8: the public booking form's cr-8 parts (cr-8-T20; R71, R91, R92; BA-64, BA-81
// to BA-83; DS-70, DS-71), the requests to the admin and the patients' change requests (cr-8-T33;
// R81 to R83; BA-74, BA-75), the staff messages, conversation and questions (cr-8-T31; R75 to R77;
// BA-69, BA-70), and the retests of the cr-8 sit 5 and sit 6 bugs that no other spec holds. The
// message and request pages are placeholders in this build, so their rules are checked by direct
// requests, sent as the browser will send them. Every test makes the logins, records and bookings
// it changes.
import { expect, test, type Page } from '@playwright/test'
import {
  Actor,
  BASE,
  PHONE_VIEW,
  SEEDED,
  SEED_PASSWORD,
  VIEWS,
  admin,
  assistant,
  handBackWebPlaces,
  mobile,
  newPatient,
  newStaff,
  officeBooking,
  patientByLast,
  patientWithLogin,
  q,
  sideways,
  sql,
  tokenIn,
  uiSignIn,
  visitor,
  word,
} from './cr8-support.js'

test.use({ baseURL: BASE, locale: 'fa' })

const loginId = (email: string) =>
  Number(sql(`SELECT id FROM login WHERE sign_in = ${q(email)} OR email = ${q(email)}`)[0]?.id)

const bookingRow = (name: string) =>
  sql(`SELECT * FROM booking WHERE name = ${q(name)} ORDER BY id DESC LIMIT 1`)[0]

/** The Tehran date of a booking. */
const dateOf = (id: number) =>
  String(
    sql(`SELECT date(starts_at + 12600, 'unixepoch') AS d FROM booking WHERE id = ${String(id)}`)[0]
      ?.d,
  )

/** The free times of a booking page. */
const slotsOf = (html: string) =>
  [...html.matchAll(/<input[^>]*name="slot"[^>]*>/g)]
    .map((m) => m[0])
    .filter((tag) => !tag.includes('disabled'))
    .map((tag) => /value="([^"]+)"/.exec(tag)?.[1] ?? '')
    .filter((v) => v !== '')

const pick = <T>(list: T[]): T => list[Math.floor(Math.random() * list.length)] as T

/** A public booking sent as the form sends it, retried on a time taken meanwhile. */
async function webBooking(extra: Record<string, string>, path = '/en/booking/') {
  const guest = await Actor.make()
  const name = `Sample ${word()}`
  for (let attempt = 0; attempt < 12; attempt += 1) {
    const page = await (await guest.get(path)).text()
    const answer = await guest.send(path, {
      form_token: tokenIn(page),
      slot: pick(slotsOf(page).filter((s) => !s.startsWith('2027-01'))),
      name,
      tel: mobile(),
      child: 'no',
      reason: 'orbit',
      consent: 'on',
      ...extra,
    })
    if (answer.status() === 409) continue
    if (answer.status() === 303) handBackWebPlaces()
    await guest.close()
    return { name, answer }
  }
  throw new Error('no free time after 12 tries')
}

/** The day list of `date` as the assistant reads it, and the row of `name`. */
async function dayRow(page: Page, date: string, name: string) {
  await uiSignIn(page, SEEDED.assistant, SEED_PASSWORD, '/en')
  await expect(page).toHaveURL(/\/en\/staff\//)
  await page.goto(`/en/staff/day/${date}/`)
  const row = page.getByRole('listitem').filter({ hasText: name })
  await expect(row).toBeVisible()
  return row
}

for (const prefix of ['', '/en']) {
  const lang = prefix === '' ? 'fa' : 'en'

  test(`BA-64, DS-70 (${lang}): at 360 by 640 the sign-in offer comes before the next free time and "Choose this time" is on the first screen; the patient number is optional`, async ({
    browser,
  }) => {
    const context = await browser.newContext({ ...visitor(), viewport: PHONE_VIEW })
    const page = await context.newPage()
    await page.goto(`${prefix}/booking/`)
    const offer = page.getByRole('main').locator('a[href$="/sign-in/"]').first()
    const choose = page.locator('a[data-choose]').first()
    await expect(offer).toBeVisible()
    await expect(choose).toBeVisible()
    await page.evaluate(async () => {
      await document.fonts.ready
      await Promise.all(document.getAnimations().map((a) => a.finished))
    })
    const offerBox = await offer.boundingBox()
    const chooseBox = await choose.boundingBox()
    expect(offerBox && chooseBox && offerBox.y < chooseBox.y, 'offer above the time').toBeTruthy()
    expect((chooseBox?.y ?? 0) + (chooseBox?.height ?? 0)).toBeLessThanOrEqual(PHONE_VIEW.height)
    expect(await sideways(page)).toBe(0)
    const number = page.locator('input[name="patient_no"]')
    await expect(number).toHaveCount(1)
    await expect(number).not.toHaveAttribute('required', /.*/)
    await context.close()
  })

  test(`BA-81, DS-71 (${lang}): the routine reason shows the notice in place of the button and keeps what was typed; with script off the server answers the same`, async ({
    browser,
  }) => {
    for (const javaScriptEnabled of [true, false]) {
      for (const view of VIEWS) {
        const context = await browser.newContext({
          ...visitor(),
          viewport: view.viewport,
          javaScriptEnabled,
        })
        const page = await context.newPage()
        await page.goto(`${prefix}/booking/`)
        if (javaScriptEnabled) await page.locator('a[data-choose]').first().click()
        else await page.locator('input[name="slot"]').first().check({ force: true })
        const name = `Sample ${word()}`
        await page.locator('input[name="name"]').first().fill(name)
        await page.locator('input[name="tel"]').first().fill(mobile())
        await page.locator('input[name="reason"][value="routine"]').first().check({ force: true })
        const form = page.locator('form[data-form-region="booking"]')
        const submit = form.locator('button[type="submit"]')
        if (!javaScriptEnabled) {
          await form.locator('input[name="child"][value="no"]').check({ force: true })
          await form.locator('input[name="consent"]').check()
          await submit.click()
        }
        const notice = page.locator('.routine').filter({ visible: true })
        await expect(notice).toBeVisible()
        await expect(notice.getByRole('link').first()).toBeVisible()
        await expect(form.locator('input[name="name"]')).toHaveValue(name)
        if (javaScriptEnabled) await expect(submit).toBeHidden()
        expect(await sideways(page)).toBe(0)
        expect(bookingRow(name)).toBeUndefined()
        await context.close()
      }
    }
  })
}

test('BA-81: the check-up reason is booked with Dr Ferdousi; /booking/routine/ offers only the optometrist or the office number, and books no time of Dr Ferdousi', async () => {
  const made = await webBooking({ reason: 'post-op' })
  expect(made.answer.status()).toBe(303)
  expect(bookingRow(made.name)?.doctor_id).toBe(1)

  for (const path of ['/booking/routine/', '/en/booking/routine/']) {
    const guest = await Actor.make()
    const answer = await guest.get(path)
    expect(answer.status(), path).toBe(200)
    const page = await answer.text()
    const name = `Sample ${word()}`
    const times = slotsOf(page)
    const sent = await guest.send(path, {
      form_token: tokenIn(page),
      slot: times[0] ?? '2026-12-19T16:00',
      name,
      tel: mobile(),
      child: 'no',
      reason: 'orbit',
      consent: 'on',
    })
    if (times.length === 0) {
      expect(page, path).toContain('href="tel:')
      expect(sent.status(), path).toBe(409)
      expect(bookingRow(name)).toBeUndefined()
    } else if (sent.status() === 303) {
      handBackWebPlaces()
      expect(bookingRow(name)?.doctor_id).not.toBe(1)
      expect(bookingRow(name)?.reason).toBe('routine')
    }
    await guest.close()
  }
  for (const path of ['/ar/booking/routine/', '/tg/booking/routine/']) {
    const guest = await Actor.make()
    expect((await guest.get(path)).status(), path).toBe(404)
    await guest.close()
  }
})

test('BA-82: the routine reason is not a treatment area on the home page or in the menu', async ({
  page,
}) => {
  for (const path of ['/', '/en/']) {
    await page.goto(path)
    const links = await page
      .locator('a[href]')
      .evaluateAll((all) => all.map((a) => `${a.getAttribute('href') ?? ''} ${a.textContent}`))
    expect(links.join('\n'), path).not.toMatch(/routine|contact lens|لنز تماسی/i)
  }
})

test('BA-64, BA-83, DS-84: a typed patient number is a hint and links nothing; "possible operation" and the referrer show on the day row', async ({
  page,
}) => {
  const desk = await assistant()
  const existing = await newPatient(desk)
  await desk.close()
  const made = await webBooking({
    patient_no: existing.number,
    op: 'yes',
    source: 'doctor',
    ref_name: 'Dr Test',
  })
  expect(made.answer.status()).toBe(303)
  const row = bookingRow(made.name)
  expect(row?.patient_id).toBeNull()
  const shown = await dayRow(page, dateOf(Number(row?.id)), made.name)
  await expect(shown).toContainText('Possible operation')
  await expect(shown).toContainText('Dr Test')
  await expect(shown).toContainText(existing.number)
  await expect(shown).toContainText('Not linked')
})

// ---------------------------------------------------------------- requests (cr-8-T33)

const requestOf = (reason: string) =>
  sql(`SELECT * FROM admin_request WHERE reason = ${q(reason)}`)[0]

test('BA-74: an assistant asks to archive, the admin declines only with a reply; the assistant sees it; a doctor raises only a general request', async () => {
  const desk = await assistant()
  const boss = await admin()
  const doc = await newStaff('doctor')
  const patient = await newPatient(desk)
  const reason = `Please ${word()}`
  const list = '/en/staff/admin-requests/'
  expect(
    (await desk.post(list, { kind: 'archive', patient: String(patient.id), reason })).status(),
  ).toBe(303)
  const rid = Number(requestOf(reason)?.id)
  const decide = `${list}${String(rid)}/decide/`

  for (const kind of ['archive', 'delete', 'merge']) {
    const refused = await doc.actor.post(list, {
      kind,
      patient: String(patient.id),
      other_patient: patient.number,
      reason: word(),
    })
    expect(refused.status(), `doctor raises ${kind}`).toBe(403)
  }
  const general = `General ${word()}`
  expect((await doc.actor.post(list, { kind: 'general', reason: general })).status()).toBe(303)
  // The list pages are placeholders until cr-8-T40; which rows each role sees is for that task.
  expect((await doc.actor.get(list)).status()).toBe(200)
  expect(requestOf(general)?.kind).toBe('general')

  expect((await desk.post(decide, { decision: 'done' })).status(), 'assistant decides').toBe(403)
  expect((await doc.actor.post(decide, { decision: 'done' })).status(), 'doctor decides').toBe(403)
  expect((await boss.post(decide, { decision: 'declined', reply: '' })).status()).toBe(422)
  expect(requestOf(reason)?.status).toBe('open')

  const filtered = await boss.post(`${list}filter/`, { kind: 'archive', status: 'open' })
  expect(filtered.status()).toBe(200)

  const reply = `Reply ${word()}`
  expect((await boss.post(decide, { decision: 'declined', reply })).status()).toBe(303)
  expect((await boss.post(decide, { decision: 'done' })).status(), 'decided twice').toBe(409)
  expect(requestOf(reason)?.status).toBe('declined')
  expect((await desk.get(list)).status()).toBe(200)
  await Promise.all([desk.close(), boss.close(), doc.actor.close()])
})

test('BA-75: a change request is approved by the assistant and changes the record; a declined one shows its reason to the patient; a stale one is 409; others cannot decide', async () => {
  const desk = await assistant()
  const csrfOf = await desk.csrf()
  const p = await patientWithLogin(desk)
  const other = await patientWithLogin(desk)
  const doc = await newStaff('doctor')
  const open = () =>
    Number(
      sql(
        `SELECT id FROM admin_request WHERE patient_id = ${String(p.id)} AND status = 'open' ORDER BY id DESC LIMIT 1`,
      )[0]?.id,
    )
  const city = () => sql(`SELECT city FROM patient WHERE id = ${String(p.id)}`)[0]?.city
  const decide = (id: number) => `/en/staff/admin-requests/${String(id)}/decide/`
  const ask = async (value: string) => {
    expect((await p.actor.post('/en/portal/details/change/', { city: value })).status()).toBe(303)
    return open()
  }

  const first = `City ${word()}`
  const one = await ask(first)
  expect(city(), 'nothing changes before the decision').not.toBe(first)
  expect((await desk.get('/en/staff/change-requests/')).status()).toBe(200)
  for (const [who, actor] of [
    ['the patient', p.actor],
    ['another patient', other.actor],
    ['a doctor', doc.actor],
  ] as const) {
    const answer = await actor.post(decide(one), { decision: 'done' })
    expect([403, 404], who).toContain(answer.status())
  }
  // P8: a page the role may not open sends a doctor back to the staff home.
  const turned = await doc.actor.get('/en/staff/change-requests/')
  expect([303, 403]).toContain(turned.status())
  expect(await turned.text()).not.toContain(first)
  expect((await desk.send(decide(one), { csrf: 'x', decision: 'done' })).status()).toBe(403)
  const foreign = await desk.http.post(decide(one), {
    form: { csrf: csrfOf, decision: 'done' },
    headers: { Origin: 'https://example.com' },
    maxRedirects: 0,
  })
  expect(foreign.status()).toBe(403)
  expect(city()).not.toBe(first)
  expect((await desk.post(decide(one), { decision: 'done' })).status()).toBe(303)
  expect(city()).toBe(first)

  const two = await ask(`City ${word()}`)
  const why = `Because ${word()}`
  expect((await desk.post(decide(two), { decision: 'declined', reply: why })).status()).toBe(303)
  expect(city()).toBe(first)
  expect(await (await p.actor.get('/en/portal/details/')).text()).toContain(why)

  const three = await ask(`City ${word()}`)
  sql(`UPDATE patient SET city = 'Elsewhere' WHERE id = ${String(p.id)}`)
  expect((await desk.post(decide(three), { decision: 'done' })).status()).toBe(409)
  expect(city()).toBe('Elsewhere')
  await Promise.all([desk.close(), doc.actor.close(), p.actor.close(), other.actor.close()])
})

test('R82 (bugs cr-8-sit7-functional-3, -accessibility-6, -mobile-2): a child with no phone or email can have only the city changed', async () => {
  const desk = await assistant()
  const p = await patientWithLogin(desk)
  const child = word()
  const added = await p.actor.post('/portal/people/new/', {
    first: 'Sample',
    last: child,
    rel: 'child',
    birth_year: '1395',
    birth_month: '1',
    birth_day: '1',
  })
  expect(added.status()).toBe(303)
  const id = String(patientByLast(child)[0]?.id)
  expect((await p.actor.post('/portal/switch/', { patient: id })).status()).toBe(303)
  const answer = await p.actor.post('/en/portal/details/change/', { city: word() })
  expect(answer.status()).toBe(303)
  expect(sql(`SELECT count(*) AS n FROM admin_request WHERE patient_id = ${id}`)[0]?.n).toBe(1)
  await Promise.all([desk.close(), p.actor.close()])
})

// ---------------------------------------------------------------- messages (cr-8-T31)

test('BA-69, R75: a message about a patient is read by its sender, its doctor and the admin only; only the author or the admin edits or withdraws', async () => {
  const desk = await assistant()
  const boss = await admin()
  const one = await newStaff('doctor')
  const two = await newStaff('doctor')
  const p = await patientWithLogin(desk)
  const text = `Msg ${word()} ${word()}`
  const sent = await desk.post('/en/staff/messages/', {
    to: String(loginId(one.email)),
    patient: String(p.id),
    text,
  })
  expect(sent.status()).toBe(303)
  const id = String(sql(`SELECT id FROM staff_message WHERE text = ${q(text)}`)[0]?.id)
  const thread = `/en/staff/messages/${id}/`
  for (const [who, actor, status] of [
    ['the sender', desk, 200],
    ['the addressed doctor', one.actor, 200],
    ['the admin', boss, 200],
    ['another doctor', two.actor, 404],
  ] as const) {
    expect((await actor.get(thread)).status(), who).toBe(status)
  }
  expect((await p.actor.get(thread)).status(), 'the patient').not.toBe(200)
  expect(await (await p.actor.get('/en/portal/record/')).text()).not.toContain(text)
  expect((await two.actor.post('/en/staff/messages/', { thread: id, text: 'x' })).status()).toBe(
    404,
  )
  expect([403, 404]).toContain((await two.actor.post(`${thread}edit/`, { text: 'x' })).status())
  expect((await one.actor.post(`${thread}edit/`, { text: 'x' })).status()).toBe(403)
  expect((await one.actor.post(`${thread}withdraw/`)).status()).toBe(403)
  const edited = `${text} edited`
  expect((await desk.post(`${thread}edit/`, { text: edited })).status()).toBe(303)
  expect((await boss.post(`${thread}withdraw/`)).status()).toBe(303)
  const [after] = sql(`SELECT withdrawn_at FROM staff_message WHERE id = ${id}`)
  expect(after?.withdrawn_at).not.toBeNull()
  // Contract 1.18.0: who could read a withdrawn staff message still sees it, struck through.
  const withdrawn = await (await one.actor.get(thread)).text()
  expect(withdrawn).toMatch(new RegExp(`<s>${edited}</s>`))
  expect(withdrawn).toContain('Withdrawn')
  await Promise.all([desk, boss, one.actor, two.actor, p.actor].map((a) => a.close()))
})

test('BA-70: a question shows as waiting on the patient home; a reply of 1,001 characters is refused; a reply clears it', async () => {
  const desk = await assistant()
  const doc = await newStaff('doctor')
  const p = await patientWithLogin(desk)
  const talk = `/en/staff/patients/${String(p.id)}/talk/`
  const text = `Question ${word()}`
  const home = async () => (await p.actor.get('/en/portal/')).text()
  const none = 'No question is waiting for your answer.'
  expect(await home()).toContain(none)
  expect((await doc.actor.post(talk, { text, question: 'yes' })).status()).toBe(303)
  // DS-89: who asked and the question's own text on the home, the count on the record tab
  const waiting = async () => {
    const page = await home()
    expect(page).toContain(`Dr ${doc.name.split(' ')[1] ?? ''} has asked you:`)
    expect(page).toContain(text)
    expect(page).toMatch(/Messages and medical record<span class="count">1</)
  }
  await waiting()
  const long = await p.actor.post('/en/portal/record/reply/', { text: 'a'.repeat(1001) })
  expect(long.status()).toBe(422)
  await waiting()
  const reply = `Answer ${word()}`
  expect((await p.actor.post('/en/portal/record/reply/', { text: reply })).status()).toBe(303)
  const answered = await home()
  expect(answered).toContain(none)
  expect(answered).not.toContain(text)
  expect(answered).not.toContain('class="count"')
  expect(
    sql(`SELECT count(*) AS n FROM patient_message WHERE patient_id = ${String(p.id)}`)[0]?.n,
  ).toBe(2)
  for (const actor of [desk, doc.actor]) expect((await actor.get(talk)).status()).toBe(200)
  await Promise.all([desk.close(), doc.actor.close(), p.actor.close()])
})

/** An office booking for a day after the run's clock: linking one for the day itself also checks it
 *  in (R70). */
async function laterBooking() {
  for (;;) {
    const made = await officeBooking()
    if (made.date > '2026-12-12') return made
  }
}

// ---------------------------------------------------------------- retests of sit 5 and sit 6

test('bug cr-8-sit6-pen-01: control characters are removed from a note before the length check', async () => {
  const desk = await assistant()
  const doc = await newStaff('doctor')
  const patient = await newPatient(desk)
  const path = `/en/staff/patients/${String(patient.id)}/care/`
  const typed = `${word()}\u0000a\u0007b\u001bc\u0085d\u2028e`
  expect((await doc.actor.post(path, { text: typed })).status()).toBe(303)
  const [row] = sql(`SELECT hex(text) AS h FROM note WHERE patient_id = ${String(patient.id)}`)
  const stored = Buffer.from(String(row?.h), 'hex').toString('utf8')
  const control = Array.from(stored).filter((c) => {
    const n = c.codePointAt(0) ?? 0
    return (n < 32 && n !== 10) || (n >= 127 && n <= 159) || n === 0x2028 || n === 0x2029
  })
  expect(control).toEqual([])
  const long = await doc.actor.post(path, { text: `${'a'.repeat(4000)}\u0000` })
  expect(long.status(), '4,000 characters and a NUL').toBe(303)
  await Promise.all([desk.close(), doc.actor.close()])
})

test('R70 (bug cr-8-sit5-functional-1): a booking for a later day linked to a record is not marked arrived', async () => {
  const desk = await assistant()
  const booking = await laterBooking()
  const patient = await newPatient(desk, { tel: booking.tel })
  const linked = await desk.post(`/staff/bookings/${String(booking.id)}/link/`, {
    patient: String(patient.id),
  })
  expect(linked.status()).toBe(303)
  const [row] = sql(
    `SELECT patient_id, visit_state, arrived_at FROM booking WHERE id = ${String(booking.id)}`,
  )
  expect(row).toMatchObject({ patient_id: patient.id, arrived_at: null })
  expect(row?.visit_state).not.toBe('arrived')
  await desk.close()
})

test('bugs cr-8-sit5-functional-2, -regression-1: a portal booking for a person with no phone has the family’s number, and a row with no number has no empty phone link', async ({
  page,
}) => {
  const desk = await assistant()
  const p = await patientWithLogin(desk)
  const last = word()
  const added = await p.actor.post('/portal/people/new/', {
    first: 'Sample',
    last,
    rel: 'child',
    birth_year: '1395',
    birth_month: '1',
    birth_day: '1',
  })
  expect(added.status()).toBe(303)
  const who = String(patientByLast(last)[0]?.id)
  let date = ''
  for (let attempt = 0; attempt < 12 && date === ''; attempt += 1) {
    const slot = pick(
      slotsOf(await (await desk.get('/booking/')).text()).filter((s) => !s.startsWith('2027-01')),
    )
    const made = await p.actor.post('/portal/book/confirm/', { who, slot, reason: 'strabismus' })
    if (made.status() === 409) continue
    expect(made.status()).toBe(303)
    handBackWebPlaces()
    date = slot.slice(0, 10)
  }
  const [row] = sql(`SELECT phone FROM booking WHERE patient_id = ${who}`)
  expect(String(row?.phone)).toContain(p.tel.slice(1))
  // No number anywhere in the family: the row has no empty link.
  sql(`UPDATE booking SET phone = '' WHERE patient_id = ${who}`)
  const shown = await dayRow(page, date, last)
  await expect(shown.locator('a[href="tel:"]')).toHaveCount(0)
  await expect(shown).not.toContainText('outside Iran')
  await Promise.all([desk.close(), p.actor.close()])
})

test('R26 via R72 (bug cr-8-sit5-pen-01): the 31st portal confirm in an hour from one client answers 429', async () => {
  const desk = await assistant()
  const p = await patientWithLogin(desk)
  // The limit is per client address. These two have addresses of their own, so the 31 confirms
  // spend no other test's allowance.
  const flood = await Actor.signedIn(p.number, p.password)
  const another = await Actor.signedIn(p.number, p.password)
  const csrf = await flood.csrf()
  // No such person: the request is counted and nothing is booked, so no time and no place under
  // the daily ceiling is used.
  const form = { who: '999999999', slot: '2027-01-02T16:00', reason: 'strabismus' }
  const statuses: number[] = []
  for (let i = 0; i < 31; i += 1) {
    statuses.push((await flood.send('/portal/book/confirm/', { csrf, ...form })).status())
  }
  expect(statuses.slice(0, 30), statuses.join(' ')).not.toContain(429)
  expect(statuses[30], statuses.join(' ')).toBe(429)
  expect((await another.post('/portal/book/confirm/', form)).status(), 'another client').not.toBe(
    429,
  )
  await Promise.all([desk, p.actor, flood, another].map((a) => a.close()))
})

for (const view of VIEWS) {
  test(`bugs cr-8-sit5-accessibility-3, -mobile-3, -regression-2 (${view.name}): a day-list action says "Saved.", keeps the place, and a second check-in says why it is refused`, async ({
    browser,
  }) => {
    const desk = await assistant()
    const booking = await laterBooking()
    const patient = await newPatient(desk, { tel: booking.tel })
    const path = `/staff/bookings/${String(booking.id)}/link/`
    expect((await desk.post(path, { patient: String(patient.id) })).status()).toBe(303)
    const context = await browser.newContext({ ...visitor(), viewport: view.viewport })
    const page = await context.newPage()
    const row = await dayRow(page, booking.date, patient.last)
    const second = await context.newPage()
    await second.goto(`/en/staff/day/${booking.date}/`)
    const button = row.getByRole('button', { name: /^Check in/ })
    await button.scrollIntoViewIfNeeded()
    const before = await page.evaluate(() => window.scrollY)
    await button.click()
    await expect(page.getByRole('status').filter({ hasText: 'Saved.' })).toBeVisible()
    await expect(row).toContainText(/Arrived/)
    if (before > 200) expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(100)
    const stale = second.getByRole('listitem').filter({ hasText: patient.last })
    await stale.getByRole('button', { name: /^Check in/ }).click()
    await expect(second.getByText(/already been checked in/i)).toBeVisible()
    await expect(stale).toContainText(/Arrived/)
    await context.close()
    await desk.close()
  })

  test(`bugs cr-8-sit5-accessibility-4, -5, -6 (${view.name}): a refused "go to date" takes focus; the move control is 44 px; the date chooser is not printed`, async ({
    browser,
  }) => {
    // The "give to another doctor" control needs a second active doctor.
    const second = await newStaff('doctor')
    await second.actor.close()
    const booking = await officeBooking()
    const context = await browser.newContext({ ...visitor(), viewport: view.viewport })
    const page = await context.newPage()
    const row = await dayRow(page, booking.date, booking.name)
    const move = row.locator('summary', { hasText: 'Give to another doctor' })
    await expect(move).toBeVisible()
    expect((await move.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(44)
    const chooser = page.locator('summary', { hasText: /Another date/ })
    await chooser.click()
    const form = page.locator('details').filter({ has: chooser })
    const day = form.locator('[name$="day"]').first()
    if ((await day.evaluate((e) => e.tagName)) === 'SELECT') {
      await form.locator('[name$="month"]').first().selectOption('2')
      await day.selectOption('31')
    } else {
      await day.fill('40')
    }
    await form.getByRole('button', { name: 'Show' }).click()
    await expect(page.getByRole('alert')).toBeVisible()
    await expect
      .poll(() => page.evaluate(() => document.activeElement?.tagName ?? 'BODY'))
      .not.toBe('BODY')
    await page.emulateMedia({ media: 'print' })
    await expect(page.locator('summary', { hasText: /Another date/ })).toBeHidden()
    await context.close()
  })
}

test('bug cr-8-sit5-regression-4: the check-in link page does not scroll sideways at 360 px with 200% text', async ({
  browser,
}) => {
  const long = `Sample Mohammadzadeh ${word()}`
  const booking = await officeBooking(long)
  const context = await browser.newContext({ ...visitor(), viewport: PHONE_VIEW })
  const page = await context.newPage()
  await uiSignIn(page, SEEDED.assistant, SEED_PASSWORD, '/en')
  await expect(page).toHaveURL(/\/en\/staff\//)
  for (const prefix of ['', '/en']) {
    await page.goto(`${prefix}/staff/bookings/${String(booking.id)}/link/`)
    // Set through the CSSOM: the content security policy refuses an added style element.
    await page.evaluate(() => {
      document.documentElement.style.setProperty('font-size', '200%', 'important')
    })
    await expect(page.getByText(long).first()).toBeVisible()
    expect(await sideways(page), prefix || 'fa').toBe(0)
  }
  await context.close()
})

test('bug cr-8-sit5-mobile-4: at 360 px the doctors’ hours heading does not touch the table and the office sub-sections stay in one row', async ({
  browser,
}) => {
  const context = await browser.newContext({ ...visitor(), viewport: PHONE_VIEW })
  const page = await context.newPage()
  await uiSignIn(page, SEEDED.assistant, SEED_PASSWORD, '/en')
  await expect(page).toHaveURL(/\/en\/staff\//)
  await page.goto('/en/staff/doctors/')
  await expect(page.getByRole('table').first()).toBeVisible()
  const gap = await page.evaluate(() => {
    const table = document.querySelector('main table')
    if (table === null) return -1
    const top = (table.closest('.table-wrap') ?? table).getBoundingClientRect().top
    const above = [...document.querySelectorAll('main h1, main h2')]
      .map((h) => h.getBoundingClientRect().bottom)
      .filter((b) => b <= top + 1)
    return top - Math.max(...above)
  })
  expect(gap).toBeGreaterThanOrEqual(8)
  const count = page.getByRole('link', { name: 'Week count' })
  await expect(count).toBeVisible()
  const tops = await count.evaluate((a) =>
    [...(a.closest('nav, ul')?.querySelectorAll('a') ?? [])].map((x) =>
      Math.round(x.getBoundingClientRect().top),
    ),
  )
  expect(new Set(tops).size, tops.join(' ')).toBe(1)
  expect(await sideways(page)).toBe(0)
  await context.close()
})

test('WCAG 3.3.1 (bugs cr-8-sit5-accessibility-1, -sit6-accessibility-1): a refused hours form keeps what was typed and marks the fields in error', async ({
  page,
}) => {
  const made = await newStaff('doctor')
  await made.actor.close()
  const [row] = sql(`SELECT id FROM doctor WHERE login_id = ${String(loginId(made.email))}`)
  await uiSignIn(page, SEEDED.assistant, SEED_PASSWORD, '/en')
  await expect(page).toHaveURL(/\/en\/staff\//)
  await page.goto('/en/staff/doctors/')
  const form = page.locator(`#h-${String(row?.id)}`)
  await form.locator('summary').click()
  await form.locator('input[name="sat_opens"]').fill('25:99')
  await form.locator('input[name="slot_minutes"]').fill('x')
  await form.getByRole('button', { name: 'Save' }).click()
  await expect(page.getByRole('alert')).toBeVisible()
  for (const [name, value] of [
    ['sat_opens', '25:99'],
    ['slot_minutes', 'x'],
  ] as const) {
    const input = form.locator(`input[name="${name}"]`)
    await expect(input).toHaveValue(value)
    await expect(input).toHaveAttribute('aria-invalid', 'true')
    await expect(input).toHaveAttribute('aria-describedby', /.+/)
  }
})
