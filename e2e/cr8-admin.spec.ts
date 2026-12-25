// cr-8-T41 part 1: requests to the admin and patients' change requests decided (cr-8-T33; R81 to
// R83; BA-74, BA-75 second half; P13), by direct request. The request pages are cr-8-T40's and are
// not drawn yet, so lists and filters are not read here; the patient's details page is. Every test
// makes the logins and records it changes.
import { expect, test } from '@playwright/test'
import {
  BASE,
  SEEDED,
  VIEWS,
  Actor,
  admin,
  assistant,
  clientAddress,
  csrfIn,
  loginIdOf,
  newPatient,
  newStaff,
  patientWithLogin,
  q,
  sql,
  uiSignIn,
  word,
} from './cr8-support.js'

test.use({ baseURL: BASE })

const requestBy = (reason: string) =>
  sql(`SELECT * FROM admin_request WHERE reason = ${q(reason)}`)[0]
const history = (id: number) =>
  sql(
    `SELECT action, author, acting_admin FROM admin_request_event WHERE request_id = ${String(id)} ORDER BY at, id`,
  )
const decide = (who: Actor, id: number, decision: string, reply = '') =>
  who.post(`/en/staff/admin-requests/${String(id)}/decide/`, { decision, reply })
const changeOf = (patient: number) =>
  Number(
    sql(
      `SELECT id FROM admin_request WHERE kind = 'detail_change' AND patient_id = ${String(patient)} ORDER BY id DESC`,
    )[0]?.id,
  )
const record = (patient: number) =>
  sql(`SELECT landline, insurer FROM patient WHERE id = ${String(patient)}`)[0]

test('BA-74, R81, R83: an assistant asks to archive, the admin declines only with a reason and then marks done, with the history of who did it', async () => {
  const [desk, boss] = await Promise.all([assistant(), admin()])
  const p = await newPatient(desk)
  const reason = `Sample archive ${word()}`
  const raised = await desk.post('/en/staff/admin-requests/', {
    kind: 'archive',
    patient: String(p.id),
    reason,
  })
  expect(raised.status()).toBe(303)
  const id = Number(requestBy(reason)?.id)
  expect(requestBy(reason)).toMatchObject({ kind: 'archive', status: 'open', patient_id: p.id })

  expect((await decide(desk, id, 'done')).status(), 'only the admin decides').toBe(403)
  expect((await decide(boss, id, 'declined')).status(), 'no reason').toBe(422)
  expect(requestBy(reason)?.status).toBe('open')
  expect((await decide(boss, id, 'done')).status()).toBe(303)
  expect(requestBy(reason)?.status).toBe('done')
  expect((await decide(boss, id, 'declined', 'Late')).status(), 'already closed').toBe(409)
  expect(history(id).map((e) => e.action)).toEqual(['raised', 'done'])
  expect(history(id)[1]?.author).toBe(loginIdOf(SEEDED.admin))

  // The admin's filter is taken, with nothing in the address.
  const filtered = await boss.post('/en/staff/admin-requests/filter/', {
    kind: 'archive',
    status: 'done',
    raised_by: '',
  })
  expect(filtered.status()).toBe(200)
  await Promise.all([desk.close(), boss.close()])
})

test('BA-74, R81: a doctor raises a general request only; delete and merge are an assistant’s; a patient raises none', async () => {
  const [desk, doc] = await Promise.all([assistant(), newStaff('doctor')])
  const p = await patientWithLogin(desk)
  const other = await newPatient(desk)
  const general = `Sample general ${word()}`
  expect(
    (await doc.actor.post('/staff/admin-requests/', { kind: 'general', reason: general })).status(),
  ).toBe(303)
  expect(requestBy(general)).toMatchObject({ raised_by: loginIdOf(doc.email), status: 'open' })

  for (const kind of ['archive', 'delete', 'merge']) {
    const reason = `Sample refused ${word()}`
    const answer = await doc.actor.post('/staff/admin-requests/', {
      kind,
      reason,
      patient: String(p.id),
      other_patient: other.number,
    })
    expect(answer.status(), kind).toBe(403)
    expect(requestBy(reason), kind).toBeUndefined()
  }
  for (const kind of ['delete', 'merge']) {
    const reason = `Sample ${kind} ${word()}`
    const answer = await desk.post('/staff/admin-requests/', {
      kind,
      reason,
      patient: String(p.id),
      other_patient: other.number,
    })
    expect(answer.status(), kind).toBe(303)
    expect(requestBy(reason)).toMatchObject({
      kind,
      other_patient_id: kind === 'merge' ? other.id : null,
    })
  }
  const mine = `Sample patient ${word()}`
  const refused = await p.actor.post('/staff/admin-requests/', { kind: 'general', reason: mine })
  expect(refused.status()).not.toBe(303)
  expect(requestBy(mine)).toBeUndefined()
  await Promise.all([desk.close(), doc.actor.close(), p.actor.close()])
})

test('BA-75, R82: an approved change reaches the record and the patient’s page; a doctor and the patient cannot decide it; the patient number is no part of it', async ({
  page,
}) => {
  const [desk, doc] = await Promise.all([assistant(), newStaff('doctor')])
  const p = await patientWithLogin(desk)
  const before = record(p.id)
  const sent = await p.actor.post('/en/portal/details/change/', {
    tel: p.tel,
    landline: '02188000000',
    insurer: 'social-security',
    number: '9999999',
  })
  expect(sent.status()).toBe(303)
  const id = changeOf(p.id)
  const proposed = sql(`SELECT proposed FROM admin_request WHERE id = ${String(id)}`)[0]?.proposed
  expect((JSON.parse(String(proposed)) as { field: string }[]).map((r) => r.field).sort()).toEqual([
    'insurer',
    'landline',
  ])

  expect((await decide(doc.actor, id, 'done')).status()).toBe(403)
  expect((await decide(p.actor, id, 'done')).status()).not.toBe(303)
  expect(record(p.id)).toEqual(before)

  expect((await decide(desk, id, 'done')).status()).toBe(303)
  expect(record(p.id)).toMatchObject({ insurer: 'social-security' })
  expect(String(record(p.id)?.landline)).toContain('2188000000')
  // The patient's change is the request itself: its history holds the decision.
  expect(history(id).map((e) => e.action)).toEqual(['done'])

  await page.setExtraHTTPHeaders({ 'X-Forwarded-For': clientAddress() })
  await uiSignIn(page, p.number, p.password, '/en')
  await expect(page).toHaveURL(/\/en\/portal\/$/)
  for (const view of VIEWS) {
    await page.setViewportSize(view.viewport)
    await page.goto('/en/portal/details/')
    await expect(page.getByRole('main'), view.name).toContainText('Social Security')
    await expect(page.getByRole('main'), view.name).not.toContainText('Waiting for the office')
  }
  await Promise.all([desk.close(), doc.actor.close(), p.actor.close()])
})

test('BA-75, R82: a declined change needs a reason, which the patient reads, and a change overtaken by the record is not applied', async ({
  page,
}) => {
  const desk = await assistant()
  const p = await patientWithLogin(desk)
  const ask = (landline: string) =>
    p.actor.post('/en/portal/details/change/', { tel: p.tel, landline })
  expect((await ask('02188000001')).status()).toBe(303)
  const first = changeOf(p.id)
  expect((await decide(desk, first, 'declined')).status()).toBe(422)
  const reason = `Sample reason ${word()}`
  expect((await decide(desk, first, 'declined', reason)).status()).toBe(303)
  expect(record(p.id)?.landline).toBeNull()
  await page.setExtraHTTPHeaders({ 'X-Forwarded-For': clientAddress() })
  await uiSignIn(page, p.number, p.password, '/en')
  await expect(page).toHaveURL(/\/en\/portal\/$/)
  await page.goto('/en/portal/details/')
  await expect(page.getByRole('main')).toContainText(reason)

  expect((await ask('02188000002')).status()).toBe(303)
  const second = changeOf(p.id)
  sql(`UPDATE patient SET landline = '+982188000009' WHERE id = ${String(p.id)}`)
  expect((await decide(desk, second, 'done')).status()).toBe(409)
  expect(record(p.id)?.landline).toBe('+982188000009')
  expect(sql(`SELECT status FROM admin_request WHERE id = ${String(second)}`)[0]?.status).toBe(
    'open',
  )
  await Promise.all([desk.close(), p.actor.close()])
})

test('P13, BA-48, R58: a change decided while the admin acts as an assistant is kept under both names', async () => {
  const [desk, boss, staff] = await Promise.all([assistant(), admin(), newStaff('assistant')])
  const p = await patientWithLogin(desk)
  const sent = await p.actor.post('/portal/details/change/', {
    tel: p.tel,
    landline: '02188000003',
  })
  expect(sent.status()).toBe(303)
  const id = changeOf(p.id)
  const acting = await boss.post('/staff/admin/act/', {
    login: String(loginIdOf(staff.email)),
    reason: 'Sample: deciding a change',
  })
  expect(acting.status()).toBe(303)
  // While acting, the password page is refused, so the csrf value is read from the day list.
  const csrf = csrfIn(await (await boss.get('/staff/day/')).text())
  const decided = await boss.send(`/staff/admin-requests/${String(id)}/decide/`, {
    csrf,
    decision: 'done',
    reply: '',
  })
  expect(decided.status()).toBe(303)
  const both = { author: loginIdOf(staff.email), acting_admin: loginIdOf(SEEDED.admin) }
  expect(history(id)).toEqual([{ action: 'done', ...both }])
  expect(
    sql(
      `SELECT actor, acting_admin FROM audit WHERE action = 'admin_request_decide' AND patient_id = ${String(p.id)}`,
    ),
  ).toEqual([{ actor: both.author, acting_admin: both.acting_admin }])
  await Promise.all([desk, boss, staff.actor, p.actor].map((a) => a.close()))
})
