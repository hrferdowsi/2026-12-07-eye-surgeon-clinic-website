// cr-8-T41 part 1: staff messages and the patient conversation (cr-8-T31; R75 to R77; BA-69,
// BA-70), moved by cr-11-T60 to the Messages page (R102): what a person can do there is done
// there, and what was stored and who is refused is read from the database and the status answers.
// Every test makes the logins and records it changes.
import { expect, test } from '@playwright/test'
import {
  Actor,
  BASE,
  VIEWS,
  admin,
  assistant,
  clientAddress,
  loginIdOf,
  newPatient,
  newStaff,
  patientWithLogin,
  q,
  sql,
  uiSignIn,
  word,
} from './cr8-support.js'
import { must } from './cr2-support.js'
import { bubble, conversation, conversationRows } from './portal-page.js'

test.use({ baseURL: BASE })

/** Records whose conversation a test dated after now: put a day back when it ends, so that they
 *  push nobody else's off the list's first page. */
const dated: number[] = []
test.afterEach(() => {
  const back = String(Date.parse('2026-12-11T08:00:00+03:30') / 1000)
  for (const id of dated.splice(0))
    sql(`UPDATE patient SET last_message_at = ${back} WHERE id = ${String(id)}`)
})

const messageId = (text: string) =>
  Number(sql(`SELECT id FROM staff_message WHERE text = ${q(text)}`)[0]?.id)
const talkId = (text: string) =>
  Number(sql(`SELECT id FROM patient_message WHERE text = ${q(text)}`)[0]?.id)
const readBy = (message: number, login: number) =>
  sql(
    `SELECT 1 AS n FROM message_read WHERE message_id = ${String(message)} AND login_id = ${String(login)}`,
  ).length

// The one test of the suite that sends to all staff: its unread counts would not be its own
// if another test did so at the same time.
test('BA-69, R76: a message on a record is for its sender, addressee and the admin only; unread until opened; a reply goes back; a message to all reaches every staff login', async ({
  page,
}) => {
  const [desk, boss, one, two] = await Promise.all([
    assistant(),
    admin(),
    newStaff('doctor'),
    newStaff('doctor'),
  ])
  const patient = await patientWithLogin(desk)
  const oneId = loginIdOf(one.email)
  const text = `Sample message ${word()}`
  const sent = await desk.post('/en/staff/messages/', {
    to: String(oneId),
    patient: String(patient.id),
    text,
  })
  expect(sent.status()).toBe(303)
  const id = messageId(text)
  const thread = `/en/staff/messages/${String(id)}/`

  await page.setExtraHTTPHeaders({ 'X-Forwarded-For': clientAddress() })
  await uiSignIn(page, one.email, one.password, '/en')
  await expect(page).toHaveURL(/\/en\/staff\//)
  const link = page.getByRole('link', { name: /^Messages/ }).first()
  // The badge also counts every patient's unread reply (R77), which other tests write: the exact
  // number is not this test's own, so it is read for this message in the database.
  for (const view of VIEWS) {
    await page.setViewportSize(view.viewport)
    await page.goto('/en/staff/day/')
    await expect(link, view.name).toHaveText(/^Messages\s*[1-9]\d* new$/)
  }
  expect(readBy(id, oneId)).toBe(0)
  await page.goto('/en/staff/messages/colleagues/')
  const row = conversationRows(page, text)
  await expect(row).toContainText('Unread')
  await row.click()
  const open = conversation(page, /./)
  await expect(bubble(open, text)).toBeVisible()
  expect(readBy(id, oneId)).toBe(1)

  expect((await desk.get(thread)).status()).toBe(200)
  expect((await boss.get(thread)).status()).toBe(200)
  expect((await two.actor.get(thread)).status()).toBe(404)
  expect(
    (await two.actor.post('/en/staff/messages/', { thread: String(id), text: 'No' })).status(),
  ).toBe(404)
  // The patient of the record never sees it.
  expect((await patient.actor.get(thread)).status()).not.toBe(200)
  expect(await (await patient.actor.get('/en/portal/record/')).text()).not.toContain(text)

  const reply = `Sample reply ${word()}`
  await open.getByRole('textbox').last().fill(reply)
  await open.getByRole('button', { name: 'Send', exact: true }).click()
  await expect(bubble(open, reply)).toBeVisible()
  expect(sql(`SELECT thread_id, patient_id FROM staff_message WHERE text = ${q(reply)}`)).toEqual([
    { thread_id: id, patient_id: patient.id },
  ])

  // With no patient, doctor to doctor.
  const plain = `Sample between doctors ${word()}`
  expect(
    (await two.actor.post('/en/staff/messages/', { to: String(oneId), text: plain })).status(),
  ).toBe(303)
  const plainThread = `/en/staff/messages/${String(messageId(plain))}/`
  expect((await one.actor.get(plainThread)).status()).toBe(200)
  expect((await desk.get(plainThread)).status()).toBe(404)

  const everyone = `Sample to all ${word()}`
  expect((await boss.post('/en/staff/messages/', { to: 'all', text: everyone })).status()).toBe(303)
  const all = `/en/staff/messages/${String(messageId(everyone))}/`
  for (const [who, actor] of [
    ['assistant', desk],
    ['doctor one', one.actor],
    ['doctor two', two.actor],
  ] as const) {
    expect((await actor.get(all)).status(), who).toBe(200)
  }
  expect(readBy(messageId(everyone), oneId)).toBe(1)
  expect((await patient.actor.get(all)).status()).not.toBe(200)
  await Promise.all([desk, boss, one.actor, two.actor, patient.actor].map((a) => a.close()))
})

test('BA-69, R75: only the sender or the admin changes a message; the earlier words are kept and a withdrawn one stays', async ({
  page,
}) => {
  const [desk, boss, doc] = await Promise.all([assistant(), admin(), newStaff('doctor')])
  const text = `Sample first ${word()}`
  expect(
    (await desk.post('/en/staff/messages/', { to: String(loginIdOf(doc.email)), text })).status(),
  ).toBe(303)
  const id = messageId(text)
  const path = `/en/staff/messages/${String(id)}`
  expect((await doc.actor.post(`${path}/edit/`, { text: 'Changed by another' })).status()).toBe(403)
  expect((await doc.actor.post(`${path}/withdraw/`)).status()).toBe(403)
  const changed = `Sample changed ${word()}`
  expect((await desk.post(`${path}/edit/`, { text: changed })).status()).toBe(303)
  expect((await boss.post(`${path}/withdraw/`)).status()).toBe(303)
  const [row] = sql(
    `SELECT text, edited_at, withdrawn_at FROM staff_message WHERE id = ${String(id)}`,
  )
  expect(row?.text).toBe(changed)
  expect(row?.edited_at).not.toBeNull()
  expect(row?.withdrawn_at).not.toBeNull()
  expect(
    sql(
      `SELECT text FROM entry_version WHERE entry_type = 'staff_message' AND entry_id = ${String(id)} ORDER BY version`,
    )[0],
  ).toEqual({ text })
  await page.setExtraHTTPHeaders({ 'X-Forwarded-For': clientAddress() })
  await uiSignIn(page, doc.email, doc.password, '/en')
  await expect(page).toHaveURL(/\/en\/staff\//)
  await page.goto(`/en/staff/messages/${String(id)}/`)
  // The addressee reads the withdrawn words struck through, and has no way to change them.
  const said = bubble(conversation(page, /./), changed)
  await expect(said).toContainText('Withdrawn')
  await expect(said.getByText(changed)).toHaveCSS('text-decoration-line', 'line-through')
  await expect(said.getByLabel('Actions for this message')).toHaveCount(0)
  await Promise.all([desk.close(), boss.close(), doc.actor.close()])
})

test('BA-70, R77: a question is counted on the patient’s home until the reply; a reply over 1,000 characters is refused; the reply is unread until staff open the conversation', async ({
  page,
}) => {
  const [desk, doc] = await Promise.all([assistant(), newStaff('doctor')])
  const patient = await patientWithLogin(desk)
  const talk = `/en/staff/patients/${String(patient.id)}/talk/`
  const question = `Sample question ${word()}`
  expect((await doc.actor.post(talk, { text: question, question: 'yes' })).status()).toBe(303)

  await page.setExtraHTTPHeaders({ 'X-Forwarded-For': clientAddress() })
  await uiSignIn(page, patient.number, patient.password, '/en')
  await expect(page).toHaveURL(/\/en\/portal\/$/)
  // DS-89: the home quotes the question and says who asked; the record tab carries the count
  const asked = `Dr ${must(doc.name.split(' ')[1], 'the surname')} has asked you:`
  const tab = page
    .getByRole('navigation')
    .getByRole('link', { name: /Messages and medical record/ })
  for (const view of VIEWS) {
    await page.setViewportSize(view.viewport)
    await page.goto('/en/portal/')
    await expect(page.getByRole('main'), view.name).toContainText(asked)
    await expect(page.getByRole('main'), view.name).toContainText(question)
    await expect(tab, view.name).toHaveAccessibleName(/record\s*1\b/)
  }

  const reply = '/en/portal/record/reply/'
  expect((await patient.actor.post(reply, { text: '' })).status()).toBe(422)
  expect((await patient.actor.post(reply, { text: 'a'.repeat(1001) })).status()).toBe(422)
  const answer = `Sample answer ${word()}`
  expect((await patient.actor.post(reply, { text: answer })).status()).toBe(303)
  await page.goto('/en/portal/')
  await expect(page.getByRole('main')).toContainText('Nothing new')
  await expect(page.getByRole('main')).not.toContainText(question)
  await expect(tab).toHaveAccessibleName('Messages and medical record')

  const unread = () =>
    sql(`SELECT staff_read_at FROM patient_message WHERE id = ${String(talkId(answer))}`)[0]
      ?.staff_read_at
  expect(unread()).toBeNull()
  await page.context().clearCookies()
  await uiSignIn(page, doc.email, doc.password, '/en')
  await expect(page).toHaveURL(/\/en\/staff\//)
  await page.goto('/en/staff/messages/patients/')
  // The reply's time is the server's fixed now, as every other test's is: it is put a little
  // later, so that the row is on the list's first page however many conversations there are.
  const later = String(Date.parse('2026-12-12T08:00:00+03:30') / 1000 + 5)
  sql(`UPDATE patient SET last_message_at = ${later} WHERE id = ${String(patient.id)}`)
  dated.push(patient.id)
  await page.reload()
  const row = conversationRows(page, answer)
  await expect(row).toContainText('Patient')
  await expect(row).toContainText('Unread')
  await row.click()
  const open = conversation(page, new RegExp(patient.last))
  await expect(bubble(open, question)).toBeVisible()
  await expect(bubble(open, answer)).toBeVisible()
  await expect(open).toContainText('Who sees this')
  expect(unread()).not.toBeNull()
  expect(
    sql(`SELECT count(*) AS n FROM patient_message WHERE patient_id = ${String(patient.id)}`),
  ).toEqual([{ n: 2 }])
  await Promise.all([desk.close(), doc.actor.close(), patient.actor.close()])
})

test('BA-70, R77: a guardian replies on the linked record; another patient, a signed-out visitor and staff cannot write there', async () => {
  const desk = await assistant()
  const parent = await patientWithLogin(desk)
  const child = await newPatient(desk)
  const other = await patientWithLogin(desk)
  const linked = await desk.post(`/staff/patients/${String(child.id)}/links/`, {
    op: 'add',
    login: parent.number,
    rel: 'child',
  })
  expect(linked.status()).toBe(303)
  const guardian = await Actor.signedIn(parent.number, parent.password)
  expect((await guardian.post('/portal/switch/', { patient: String(child.id) })).status()).toBe(303)
  const answer = `Sample guardian ${word()}`
  expect((await guardian.post('/en/portal/record/reply/', { text: answer })).status()).toBe(303)
  expect(sql(`SELECT patient_id FROM patient_message WHERE text = ${q(answer)}`)).toEqual([
    { patient_id: child.id },
  ])

  const count = () =>
    sql(`SELECT count(*) AS n FROM patient_message WHERE patient_id = ${String(child.id)}`)[0]?.n
  // Another patient can neither open the record nor write through the staff route.
  expect((await other.actor.post('/portal/switch/', { patient: String(child.id) })).status()).toBe(
    404,
  )
  const staffRoute = `/en/staff/patients/${String(child.id)}/talk/`
  expect((await other.actor.post(staffRoute, { text: 'No' })).status()).not.toBe(303)
  const stranger = await Actor.make()
  await stranger.send(staffRoute, { text: 'No' })
  await stranger.send('/en/portal/record/reply/', { text: 'No' })
  expect((await desk.post('/en/portal/record/reply/', { text: 'No' })).status()).not.toBe(303)
  expect(count()).toBe(1)
  await Promise.all([desk, guardian, other.actor, stranger, parent.actor].map((a) => a.close()))
})
