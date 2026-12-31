// cr-8 SIT round 9: booking in the portal and the patient's record page (cr-8-T28; DS-66, DS-72,
// BA-59, BA-65), the record's writing sections and the versions pages (cr-8-T35; DS-73 to DS-75,
// BA-68), message versions (cr-8-T31), the surgical pathway and follow-ups (cr-8-T32; BA-84 to
// BA-86), merge, archive and restore (cr-8-T34; BA-55, BA-56), the question after a visit (cr-8-T39;
// BA-87) and the sit 7 fixes no other spec holds. Every test makes the records it changes.
import { expect, test, type Page } from '@playwright/test'
import { must } from './cr2-support.js'
import {
  anyTime,
  Actor,
  BASE,
  SEEDED,
  SEED_PASSWORD,
  VIEWS,
  admin,
  assistant,
  clientAddress,
  doctor,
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

// A booking made in the portal counts towards the site's daily ceiling of web bookings (R26a, 24),
// which every spec on this server shares: one over it and /booking/ offers no time to anyone. So
// these tests run one at a time and remove their own rows as they end.
test.describe.configure({ mode: 'default' })
const bookedHere: number[] = []
test.afterEach(() => {
  const ids = bookedHere.splice(0)
  if (ids.length > 0) sql(`DELETE FROM booking WHERE patient_id IN (${ids.join(',')})`)
})

async function patientOnly(desk: Actor) {
  const p = await patientWithLogin(desk)
  await p.actor.close()
  return p
}

async function signInPatient(page: Page, p: { number: string; password: string }) {
  await uiSignIn(page, p.number, p.password, '/en')
  await expect(page).toHaveURL(/\/en\/portal\/$/)
}

async function signInStaff(page: Page, user: string, password = SEED_PASSWORD) {
  await uiSignIn(page, user, password, '/en')
  await expect(page).toHaveURL(/\/en\/staff\//)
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

const visitsOf = (patient: number) =>
  sql(`SELECT starts_at, status FROM booking WHERE patient_id = ${String(patient)}`)

/** Ticks one of the free times of step 2 at random: parallel tests take times too. */
async function pickTime(page: Page) {
  const times = page.getByRole('group').getByRole('radio')
  // A long run of the whole suite can fill the first week shown.
  await expect(page.getByRole('heading', { name: /^Or choose another time/ }).first()).toBeVisible()
  if ((await times.count()) === 0) await page.getByRole('link', { name: 'Later week' }).click()
  await expect(times.first()).toBeVisible()
  const values = await times.evaluateAll((all) => all.map((i) => (i as HTMLInputElement).value))
  // (cr-11-T56) The time's own words lie over its radio button, as on the public page.
  await times.nth(values.indexOf(anyTime(values))).check({ force: true })
}

/** Picks a time and books it. Specs run side by side on one diary, so the time may be taken by
 *  another test in between: the page then says so and offers the times again, and one is picked. */
async function bookATime(page: Page) {
  const taken = page.getByText('This time was taken a moment ago.')
  for (let attempt = 0; attempt < 3; attempt += 1) {
    await pickTime(page)
    await Promise.all([
      page.waitForEvent('load'),
      page.getByRole('button', { name: 'Book the chosen time' }).click(),
    ])
    if (!(await taken.isVisible())) return
  }
}

// ---- cr-8-T28: booking in the portal ----

for (const view of VIEWS) {
  test(`DS-72, BA-65: booking asks who, reason and time, never a name or phone, and the confirmation names the person, ${view.name}`, async ({
    page,
  }) => {
    const desk = await assistant()
    const p = await patientOnly(desk)
    await desk.close()
    await page.setViewportSize(view.viewport)
    bookedHere.push(p.id)
    await signInPatient(page, p)
    await page.goto('/en/portal/book/')
    const main = page.getByRole('main')
    await expect(main.getByRole('textbox')).toHaveCount(0)
    await expect(page.getByRole('checkbox', { name: new RegExp(p.last) })).toBeChecked()
    expect(await sideways(page)).toBe(0)
    await page.getByRole('button', { name: 'Continue: choose a time' }).click()
    await expect(page.getByRole('alert')).toContainText('Choose the reason for the visit.')
    await expect(page.getByRole('alert')).toBeFocused()
    await page.getByRole('radio', { name: 'Something else, or not sure' }).check()
    await page.getByRole('button', { name: 'Continue: choose a time' }).click()
    await expect(page.getByRole('heading', { level: 1 })).toContainText(p.last)
    await expect(main.getByRole('textbox')).toHaveCount(0)
    expect(await sideways(page)).toBe(0)
    await bookATime(page)
    await expect(page).toHaveURL(/\/en\/portal\/book\/done\/$/)
    await expect(page.getByRole('heading', { level: 1 })).toContainText(
      new RegExp(`The visit for .*${p.last} is booked`),
    )
    await expect(main).not.toContainText(/keep this page/i)
    expect(await sideways(page)).toBe(0)
    expect(visitsOf(p.id)).toHaveLength(1)
    // P12: shown once.
    await page.reload()
    await expect(page).toHaveURL(/\/en\/portal\/visits\/$/)
  })

  test(`DS-66, BA-59: two people are offered the nearest times in a row as one button and each gets a visit, ${view.name}`, async ({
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
    bookedHere.push(p.id, child.id)
    await page.setViewportSize(view.viewport)
    await signInPatient(page, p)
    await page.goto('/en/portal/book/')
    await page.getByRole('checkbox', { name: new RegExp(child.last) }).check()
    await page.getByRole('radio', { name: 'Something else, or not sure' }).check()
    await page.getByRole('button', { name: 'Continue: choose a time' }).click()
    await expect(page.getByLabel(new RegExp(`^Time for .*${p.last}`))).toBeVisible()
    await expect(page.getByLabel(new RegExp(`^Time for .*${child.last}`))).toBeVisible()
    expect(await sideways(page)).toBe(0)
    // Another test may take the pair first: the page then offers the next one.
    await expect(async () => {
      if (!page.url().endsWith('/done/')) {
        await page.getByRole('button', { name: 'Book these times' }).click()
      }
      await expect(page).toHaveURL(/\/en\/portal\/book\/done\/$/, { timeout: 5_000 })
    }).toPass({ timeout: 40_000 })
    await expect(page.getByRole('heading', { level: 1 })).toContainText('are booked')
    const [a, b] = [visitsOf(p.id), visitsOf(child.id)]
    expect(a).toHaveLength(1)
    expect(b).toHaveLength(1)
    expect(a[0]?.starts_at).not.toBe(b[0]?.starts_at)
  })
}

test('DS-72, BA-78: booking in the portal works with script off', async ({ browser }) => {
  const desk = await assistant()
  const p = await patientOnly(desk)
  await desk.close()
  const context = await browser.newContext({
    baseURL: BASE,
    javaScriptEnabled: false,
    viewport: PHONE.viewport,
    extraHTTPHeaders: { 'X-Forwarded-For': clientAddress() },
  })
  const page = await context.newPage()
  bookedHere.push(p.id)
  await signInPatient(page, p)
  await page.goto('/en/portal/book/')
  await page.getByRole('radio', { name: 'Something else, or not sure' }).check()
  await page.getByRole('button', { name: 'Continue: choose a time' }).click()
  await bookATime(page)
  await expect(page.getByRole('heading', { level: 1 })).toContainText('is booked')
  await context.close()
})

test('BA-47: the portal booking takes no record that is not linked, and no staff or signed-out booking', async () => {
  const desk = await assistant()
  const [p, other] = [await patientWithLogin(desk), await newPatient(desk)]
  const form = { who: String(other.id), reason: 'other', slot: '2026-12-15T10:00' }
  for (const path of ['/en/portal/book/', '/en/portal/book/confirm/']) {
    expect((await p.actor.post(path, { ...form, form_token: word() })).status(), path).toBe(404)
    expect((await desk.post(path, form)).status(), `staff ${path}`).toBe(403)
    const guest = await Actor.make()
    expect([303, 401, 403], `signed out ${path}`).toContain((await guest.send(path, form)).status())
    await guest.close()
  }
  expect(visitsOf(other.id)).toHaveLength(0)
  await Promise.all([desk.close(), p.actor.close()])
})

// ---- cr-8-T28: the patient's messages and medical record ----

for (const view of VIEWS) {
  test(`R77, R78, DS-83: the record page shows the question and what was shared, takes the answer, and holds no private note or staff message, ${view.name}`, async ({
    page,
  }) => {
    const desk = await assistant()
    const doc = await newStaff('doctor')
    const p = await patientOnly(desk)
    const base = `/en/staff/patients/${String(p.id)}`
    const [shared, priv, colleague, question] = [word(), word(), word(), word()]
    await doc.actor.post(`${base}/care/`, { heading: 'visit', text: shared })
    const note = Number(sql(`SELECT id FROM note WHERE text = ${q(shared)}`)[0]?.id)
    expect((await doc.actor.post(`/en/staff/notes/${String(note)}/share/`)).status()).toBe(303)
    expect((await doc.actor.post(`${base}/private/`, { text: priv })).status()).toBe(303)
    const message = { patient: String(p.id), to: 'all', text: colleague }
    expect((await doc.actor.post('/en/staff/messages/', message)).status()).toBe(303)
    const asked = await doc.actor.post(`${base}/talk/`, { text: question, question: 'yes' })
    expect(asked.status()).toBe(303)
    await Promise.all([desk.close(), doc.actor.close()])

    await page.setViewportSize(view.viewport)
    await signInPatient(page, p)
    // DS-82, bug cr-8-sit7-functional-5: the home names the latest shared entry's author.
    await expect(page.getByRole('main')).toContainText(doc.name)
    await page.goto('/en/portal/record/')
    const main = page.getByRole('main')
    await expect(main).toContainText(shared)
    await expect(main).toContainText(question)
    await expect(main).toContainText('Question: waiting for your answer')
    await expect(main).not.toContainText(priv)
    await expect(main).not.toContainText(colleague)
    const box = page.getByRole('textbox')
    await expect(box).toHaveAccessibleDescription(/Who sees this: the office staff\./)
    await expect(main).toContainText('do not wait for a reply')
    await page.getByRole('button', { name: 'Send the answer' }).click()
    await expect(page.getByRole('alert')).toBeFocused()
    const answer = `Sample answer ${word()}`
    await box.fill(answer)
    await page.getByRole('button', { name: 'Send the answer' }).click()
    await expect(main).toContainText(answer)
    await expect(main).not.toContainText('waiting for your answer')
    expect(await sideways(page)).toBe(0)
  })
}

// ---- cr-8-T35: the record's writing sections and the versions pages ----

const SECTIONS = [
  { path: 'care', save: 'Save note', sees: /all office staff\. The patient does not/ },
  { path: 'private', save: 'Save private note', sees: /only you, and the site admin/ },
  { path: 'messages', save: 'Send message', sees: /the person you send it to/ },
  { path: 'talk', save: 'Send to the patient', sees: /the patient \(and anyone who signs in/ },
]

for (const view of VIEWS) {
  test(`DS-73, DS-75: each writing box says who sees it; a saved entry shows in its own section only, ${view.name}`, async ({
    page,
  }) => {
    const desk = await assistant()
    const p = await newPatient(desk)
    await desk.close()
    await page.setViewportSize(view.viewport)
    await signInStaff(page, SEEDED.assistant)
    const written: string[] = []
    for (const s of SECTIONS) {
      await page.goto(`/en/staff/patients/${String(p.id)}/${s.path}/`)
      const save = page.getByRole('button', { name: s.save, exact: true })
      const box = page.locator('form').filter({ has: save }).getByRole('textbox')
      await expect(box, s.path).toHaveAccessibleDescription(s.sees)
      // A refused staff message is answered with the messages page (cr-8-T35, its second part),
      // so the empty send is checked on the three sections that answer with themselves.
      if (s.path !== 'messages') {
        await save.click()
        await expect(page.getByRole('alert'), `${s.path}: empty send`).toBeFocused()
        expect(await sideways(page), s.path).toBe(0)
      }
      const text = `Sample ${s.path} ${word()}`
      if (s.path === 'messages') await page.getByLabel('To', { exact: true }).selectOption('all')
      await box.fill(text)
      await save.click()
      await expect(page.getByRole('listitem').filter({ hasText: text }), s.path).toHaveCount(1)
      for (const earlier of written) {
        await expect(page.getByRole('main'), `${s.path} shows no other kind`).not.toContainText(
          earlier,
        )
      }
      expect(await sideways(page), s.path).toBe(0)
      written.push(text)
    }
  })

  test(`DS-74, BA-68: an edited note says so and keeps its earlier words; a withdrawn one stays struck through, ${view.name}`, async ({
    page,
  }) => {
    const desk = await assistant()
    const p = await newPatient(desk)
    await desk.close()
    await page.setViewportSize(view.viewport)
    await signInStaff(page, SEEDED.assistant)
    await page.goto(`/en/staff/patients/${String(p.id)}/care/`)
    const first = `Sample first ${word()}`
    const second = `Sample second ${word()}`
    await page.getByLabel('Care team note').fill(first)
    await page.getByRole('button', { name: 'Save note' }).click()
    const entry = page.getByRole('listitem').filter({ hasText: first })
    await entry.locator('summary', { hasText: 'Edit' }).click()
    await entry.getByRole('textbox').fill(second)
    await entry.getByRole('button', { name: 'Save the change' }).click()
    const changed = page.getByRole('listitem').filter({ hasText: second })
    await expect(changed).toContainText('Edited')
    await changed.getByRole('link', { name: 'Earlier versions' }).click()
    await expect(page.getByRole('heading', { level: 1 })).toContainText(
      'Earlier versions of the note',
    )
    await expect(page.getByRole('main')).toContainText(first)
    expect(await sideways(page)).toBe(0)
    await page.getByRole('link', { name: 'Back to the record' }).click()
    await changed.getByRole('button', { name: 'Withdraw' }).click()
    await expect(changed).toContainText('Withdrawn')
    await expect(changed.locator('s')).toHaveText(second)
    await expect(changed.getByRole('button', { name: 'Withdraw' })).toHaveCount(0)
  })
}

test('R75, BA-68: message versions and record sections are refused to everyone who may not read or change them', async ({
  page,
}) => {
  const desk = await assistant()
  const [one, two] = [await newStaff('doctor'), await newStaff('doctor')]
  const p = await patientWithLogin(desk)
  const base = `/en/staff/patients/${String(p.id)}`
  const [toAll, ask] = [word(), word()]
  await desk.post('/en/staff/messages/', { patient: String(p.id), to: 'all', text: toAll })
  const mid = Number(sql(`SELECT id FROM staff_message WHERE text = ${q(toAll)}`)[0]?.id)
  await desk.post(`/en/staff/messages/${String(mid)}/edit/`, { text: `${toAll} changed` })
  await desk.post(`${base}/talk/`, { text: ask })
  const tid = Number(sql(`SELECT id FROM patient_message WHERE text = ${q(ask)}`)[0]?.id)
  await desk.post(`/en/staff/talk/${String(tid)}/edit/`, { text: `${ask} changed` })
  const boss = await admin()
  for (const [path, words] of [
    [`/en/staff/messages/${String(mid)}/versions/`, toAll],
    [`/en/staff/talk/${String(tid)}/versions/`, ask],
  ] as const) {
    for (const [who, actor, status] of [
      ['the author', desk, 200],
      ['the admin', boss, 200],
      ['another doctor', two.actor, 403],
      ['the patient', p.actor, 303],
    ] as const) {
      const res = await actor.get(path)
      expect(res.status(), `${who} ${path}`).toBe(status)
      const body = await res.text()
      if (status === 200) expect(body).toContain(words)
      else expect(body).not.toContain(words)
    }
  }
  for (const s of ['care', 'private', 'messages', 'talk', 'path']) {
    const res = await p.actor.get(`${base}/${s}/`)
    expect(res.status(), `patient ${s}`).toBe(303)
    expect(res.headers().location, `patient ${s}`).toBe('/en/portal/')
  }
  // The page offers another doctor no control on the assistant's message.
  await signInStaff(page, one.email, one.password)
  await page.goto(`${base}/messages/`)
  const entry = page.getByRole('listitem').filter({ hasText: `${toAll} changed` })
  await expect(entry).toHaveCount(1)
  await expect(entry.getByRole('button', { name: 'Withdraw' })).toHaveCount(0)
  await expect(entry.getByRole('link', { name: 'Earlier versions' })).toHaveCount(0)
  await Promise.all([desk.close(), boss.close(), one.actor.close(), two.actor.close()])
  await p.actor.close()
})

// ---- cr-8-T32: pathway, next step, follow-ups ----

test('BA-84, BA-85: a doctor sets every stage with its date and place; operated proposes four follow-ups; assistant and patient cannot set it', async () => {
  const [desk, doc] = await Promise.all([assistant(), doctor()])
  const p = await patientWithLogin(desk)
  const path = `/en/staff/patients/${String(p.id)}/path/`
  const stage = () =>
    sql(
      `SELECT stage FROM pathway_event WHERE patient_id = ${String(p.id)} ORDER BY id DESC LIMIT 1`,
    )[0]?.stage
  for (const who of [desk, p.actor]) {
    expect((await who.post(path, { stage: 'consultation' })).status()).toBe(403)
  }
  expect(stage()).toBeUndefined()
  for (const s of ['consultation', 'recommended']) {
    expect((await doc.post(path, { stage: s })).status(), s).toBe(303)
  }
  expect((await doc.post(path, { stage: 'surgery_booked' })).status()).toBe(422)
  const date = { year: '2026', month: '12', day: '20' }
  expect((await doc.post(path, { stage: 'surgery_booked', ...date })).status()).toBe(422)
  const elsewhere = { stage: 'surgery_booked', ...date, place: 'nowhere' }
  expect((await doc.post(path, elsewhere)).status()).toBe(422)
  expect(stage()).toBe('recommended')
  expect((await doc.post(path, { ...elsewhere, place: 'negah' })).status()).toBe(303)
  const operated = { stage: 'operated', year: '2026', month: '12', day: '12' }
  expect((await doc.post(path, operated)).status()).toBe(303)
  expect(
    sql(`SELECT due_on FROM follow_up WHERE patient_id = ${String(p.id)} ORDER BY due_on`).map(
      (r) => r.due_on,
    ),
  ).toEqual(['2026-12-13', '2026-12-19', '2027-01-11', '2027-03-12'])
  expect((await doc.post(path, { stage: 'follow_up_done' })).status()).toBe(303)
  expect((await desk.get(path)).status()).toBe(200)
  expect((await p.actor.get('/en/staff/follow-ups/')).status()).toBe(303)
  await Promise.all([desk.close(), doc.close(), p.actor.close()])
})

for (const view of VIEWS) {
  test(`R95, BA-86: the doctor's next check-up date and line show on the patient's home and its button opens the booking of a check-up, ${view.name}`, async ({
    page,
  }) => {
    const [desk, doc] = await Promise.all([assistant(), doctor()])
    const p = await patientOnly(desk)
    const note = `Sample line ${word()}`
    const res = await doc.post(`/en/staff/patients/${String(p.id)}/path/next-step/`, {
      op: 'set',
      year: '2027',
      month: '1',
      day: '20',
      note,
    })
    expect(res.status()).toBe(303)
    await Promise.all([desk.close(), doc.close()])
    await page.setViewportSize(view.viewport)
    await signInPatient(page, p)
    const card = page.getByRole('region', { name: 'Next step' })
    await expect(card).toContainText(note)
    await expect(card).toContainText('2027')
    expect(await sideways(page)).toBe(0)
    await card.getByRole('button', { name: 'Book this check-up' }).click()
    await expect(page.getByRole('main')).toContainText('Check-up after an operation')
  })
}

test('bug cr-8-sit9-regression-1, BA-86: a patient at "surgery booked" sees the date and the place on the home page', async ({
  page,
}) => {
  const [desk, doc] = await Promise.all([assistant(), doctor()])
  const p = await patientOnly(desk)
  const res = await doc.post(`/en/staff/patients/${String(p.id)}/path/`, {
    stage: 'surgery_booked',
    year: '2027',
    month: '1',
    day: '20',
    place: 'negah',
  })
  expect(res.status()).toBe(303)
  await Promise.all([desk.close(), doc.close()])
  await signInPatient(page, p)
  await expect(page.getByRole('main')).toContainText('Negah Eye Hospital')
  await expect(page.getByRole('main')).toContainText('20 January 2027')
})

// ---- cr-8-T34: merge, archive, restore ----

test('BA-55: only the admin merges; visits and notes move to the kept record', async () => {
  const [desk, doc, boss] = await Promise.all([assistant(), doctor(), admin()])
  const keep = await newPatient(desk)
  const other = await patientWithLogin(desk)
  await bookedFor(other.id)
  const note = word()
  await doc.post(`/en/staff/patients/${String(other.id)}/care/`, { heading: 'visit', text: note })
  const form = { keep: String(keep.id), other: String(other.id), sure: 'yes' }
  const confirm = '/en/staff/admin/merge/confirm/'
  for (const [who, actor] of [
    ['assistant', desk],
    ['doctor', doc],
    ['patient', other.actor],
  ] as const) {
    expect((await actor.post(confirm, form)).status(), who).toBe(403)
  }
  expect((await boss.post(confirm, { ...form, sure: '' })).status()).toBe(422)
  expect((await boss.post(confirm, { ...form, other: String(keep.id) })).status()).toBe(409)
  expect(visitsOf(other.id)).toHaveLength(1)
  expect((await boss.post(confirm, form)).status()).toBe(303)
  expect(visitsOf(keep.id)).toHaveLength(1)
  expect(visitsOf(other.id)).toHaveLength(0)
  expect(sql(`SELECT patient_id FROM note WHERE text = ${q(note)}`)[0]?.patient_id).toBe(keep.id)
  // The merged record's sign-in now opens the kept record.
  const again = await Actor.signedIn(other.number, other.password)
  expect(await (await again.get('/en/portal/')).text()).toContain(keep.last)
  expect((await boss.post(confirm, form)).status(), 'a second merge').toBe(409)
  await Promise.all([desk.close(), doc.close(), boss.close(), again.close(), other.actor.close()])
})

test('BA-56: an archived record needs a reason, is hidden from its patient, and comes back on restore', async ({
  page,
}) => {
  const [desk, boss] = await Promise.all([assistant(), admin()])
  const p = await patientWithLogin(desk)
  const at = (op: string) => `/en/staff/admin/patients/${String(p.id)}/${op}/`
  expect((await desk.post(at('archive'), { sure: 'yes', reason: 'x' })).status()).toBe(403)
  expect((await boss.post(at('archive'), { sure: 'yes', reason: '' })).status()).toBe(422)
  expect((await boss.post(at('archive'), { sure: 'yes', reason: 'Sample' })).status()).toBe(303)
  expect((await boss.post(at('archive'), { sure: 'yes', reason: 'Sample' })).status()).toBe(409)
  const booking = await p.actor.post('/en/portal/book/', { who: String(p.id), reason: 'other' })
  expect(booking.status()).toBe(404)
  await signInPatient(page, p)
  await expect(page.getByRole('main')).not.toContainText(p.last)
  expect((await boss.post(at('restore'))).status()).toBe(303)
  await page.reload()
  await expect(page.getByRole('main')).toContainText(p.last)
  await Promise.all([desk.close(), boss.close(), p.actor.close()])
})

// ---- cr-8-T39 part 1: the question after a visit ----

test('BA-87: one answer for a seen visit of a linked record; a long comment, a second answer and another patient are refused', async () => {
  const desk = await assistant()
  const [p, other] = [await patientWithLogin(desk), await patientWithLogin(desk)]
  const b = await seenVisit(p.id)
  const path = '/en/portal/satisfaction/'
  const form = { booking: String(b.id), answer: 'good' }
  const rows = () => sql(`SELECT answer FROM satisfaction WHERE booking_id = ${String(b.id)}`)
  expect((await other.actor.post(path, form)).status()).toBe(404)
  expect((await desk.post(path, form)).status()).toBe(403)
  expect((await p.actor.post(path, { ...form, comment: 'a'.repeat(301) })).status()).toBe(422)
  expect((await p.actor.post(path, { booking: String(b.id) })).status()).toBe(422)
  expect(rows()).toHaveLength(0)
  expect((await p.actor.post(path, { ...form, comment: 'a'.repeat(300) })).status()).toBe(303)
  expect((await p.actor.post(path, form)).status()).toBe(409)
  expect(rows()).toHaveLength(1)
  await Promise.all([desk.close(), p.actor.close(), other.actor.close()])
})

// ---- sit 7 fixes not held elsewhere ----

for (const view of VIEWS) {
  test(`bugs cr-8-sit7-accessibility-3, -4, mobile-1: a refused account form on the record takes the focus and says why, ${view.name}`, async ({
    page,
  }) => {
    const desk = await assistant()
    const p = await patientOnly(desk)
    await desk.close()
    await page.setViewportSize(view.viewport)
    await signInStaff(page, SEEDED.assistant)
    await page.goto(`/en/staff/patients/${String(p.id)}/links/`)
    const alert = page.getByRole('alert').first()
    // The account to link is chosen on a page of its own (cr-11-T90).
    await page.getByRole('link', { name: 'Link to another account' }).click()
    const field = page.locator('#lk-login')
    await page.getByRole('button', { name: 'Link', exact: true }).click()
    await expect(field).toBeFocused()
    await expect(field).toBeInViewport()
    await field.fill('9999999')
    await page.getByRole('button', { name: 'Link', exact: true }).click()
    await expect(field).toBeFocused()
    await expect(page.getByRole('main')).not.toContainText('This page was not found')
    await expect(field).toHaveValue('9999999')
    await page.goto(`/en/staff/patients/${String(p.id)}/links/`)
    await page.getByText('New one-time password').click()
    await page.getByRole('button', { name: 'Make a one-time password' }).click()
    await expect(alert).toBeFocused()
    await expect(alert).toBeInViewport()
  })

  test(`bugs cr-8-sit7-accessibility-2, -7, functional-4: the cancel question takes the focus and the details page has a line for every field, ${view.name}`, async ({
    page,
  }) => {
    const desk = await assistant()
    const p = await patientOnly(desk)
    await desk.close()
    await bookedFor(p.id)
    await page.setViewportSize(view.viewport)
    await signInPatient(page, p)
    await page.goto('/en/portal/visits/')
    await page.getByRole('button', { name: 'Cancel this visit' }).click()
    await expect(page.getByRole('heading', { level: 1 })).toBeFocused()
    await page.goto('/en/portal/details/')
    for (const term of ['Landline', 'Passport number', 'Nationality', 'Sex']) {
      await expect(page.getByRole('term').filter({ hasText: term }), term).toHaveCount(1)
    }
    await page.getByRole('link', { name: 'Ask to change your details' }).click()
    await page.locator('input[name="landline"]').fill('021 8800 0000')
    await page.getByRole('button', { name: 'Send the request' }).click()
    await expect(page).toHaveURL(/\/en\/portal\/details\/#done$/)
    const line = page.getByRole('term').filter({ hasText: 'Landline' }).locator('..')
    await expect(line).toContainText('Change waiting for approval')
    expect(await sideways(page)).toBe(0)
  })
}
