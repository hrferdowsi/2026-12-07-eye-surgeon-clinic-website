// cr-8, design flows F12 and F13, the server side (patient records and links: R57, R59 to R61,
// R65, R66, R87, R88; BA-46, BA-50 to BA-53, BA-57, BA-58; contract rules P5 to P12). The record
// pages of this build are placeholders (their screens are cr-8-T15a and T15b), so these tests send
// the forms the screens will send and read the answers and the records. No widths here.
import { expect, test } from '@playwright/test'
import { must } from './cr2-support.js'
import {
  Actor,
  BASE,
  SEEDED,
  admin,
  assistant,
  doctor,
  faDigits,
  latinDigits,
  mobile,
  nationalCode,
  newPatient,
  otpIn,
  patientByLast,
  patientWithLogin,
  q,
  sql,
  tokenIn,
  word,
} from './cr8-support.js'

const BASIC_INSURERS = ['social-security', 'iran-health', 'armed-forces', 'other', 'none']

const form = (extra: Record<string, string> = {}) => ({
  first: 'Sample',
  last: word(),
  tel: mobile(),
  consent: 'on',
  anyway: 'yes',
  ...extra,
})
const details = (id: number) => `/staff/patients/${String(id)}/details/`
const links = (id: number) => `/staff/patients/${String(id)}/links/`
const linkedTo = (number: string) =>
  sql(
    `SELECT p.last_name AS last, x.relationship AS rel FROM login l JOIN login_patient x ON x.login_id = l.id JOIN patient p ON p.id = x.patient_id WHERE l.sign_in = ${q(number)} ORDER BY x.id`,
  )
const count = (table: string, where: string) =>
  Number(sql(`SELECT count(*) AS n FROM ${table} WHERE ${where}`)[0]?.n)

test('BA-50: two records get different 7-digit numbers that do not start with zero', async () => {
  const desk = await assistant()
  const a = await newPatient(desk)
  const b = await newPatient(desk)
  expect(a.number).toMatch(/^[1-9]\d{6}$/)
  expect(b.number).toMatch(/^[1-9]\d{6}$/)
  expect(a.number).not.toBe(b.number)
  await desk.close()
})

test('BA-51: a record needs only a name and a mobile or an email', async () => {
  const desk = await assistant()
  const byEmail = form({ tel: '', email: `${word()}@example.com` })
  expect((await desk.post('/staff/patients/new/', byEmail)).status()).toBe(303)
  expect(patientByLast(byEmail.last)).toHaveLength(1)

  const neither = form({ tel: '' })
  expect((await desk.post('/staff/patients/new/', neither)).status()).toBe(422)
  expect(patientByLast(neither.last)).toHaveLength(0)
  await desk.close()
})

test('BA-51: a wrong national code and a 9-digit postal code are refused; right ones are saved, in Persian digits too', async () => {
  const desk = await assistant()
  for (const extra of [{ nid: nationalCode(false) }, { postal: '123456789' }]) {
    const bad = form(extra)
    expect((await desk.post('/staff/patients/new/', bad)).status(), JSON.stringify(extra)).toBe(422)
    expect(patientByLast(bad.last)).toHaveLength(0)
  }
  const nid = nationalCode()
  const good = form({ nid: faDigits(nid), postal: faDigits('1234567890') })
  expect((await desk.post('/staff/patients/new/', good)).status()).toBe(303)
  expect(patientByLast(good.last)[0]).toMatchObject({
    national_code: nid,
    postal_code: '1234567890',
  })
  await desk.close()
})

test('BA-51: the basic insurer is one of the configured ones, "other" or "none"', async () => {
  const desk = await assistant()
  const unlisted = form({ insurer: 'no-such-insurer' })
  expect((await desk.post('/staff/patients/new/', unlisted)).status()).toBe(422)
  expect(patientByLast(unlisted.last)).toHaveLength(0)
  // The keys of config/site.yaml `portal.insurers.basic`, then the two the form always adds.
  for (const insurer of BASIC_INSURERS) {
    const listed = form({ insurer })
    expect((await desk.post('/staff/patients/new/', listed)).status(), insurer).toBe(303)
    expect(patientByLast(listed.last)[0]?.insurer, insurer).toBe(insurer)
  }
  await desk.close()
})

test('BA-52, BA-46: a self sign-up record is unverified until an assistant ticks "details checked", which is audited; a doctor cannot', async () => {
  const guest = await Actor.make()
  const page = await (await guest.get('/sign-up/')).text()
  const last = word()
  const made = await guest.send('/sign-up/', {
    form_token: tokenIn(page),
    first: 'Sample',
    last,
    tel: mobile(),
    consent: 'on',
  })
  expect(made.status()).toBe(200)
  const record = must(patientByLast(last)[0], 'the record')
  const id = Number(record.id)
  expect(record.verified).toBe(0)

  const doc = await doctor()
  expect((await doc.post(`${details(id)}verify/`)).status()).toBe(403)
  expect(patientByLast(last)[0]?.verified).toBe(0)

  const desk = await assistant()
  expect((await desk.post(`${details(id)}verify/`)).status()).toBe(303)
  expect(patientByLast(last)[0]?.verified).toBe(1)
  expect(count('audit', `action = 'patient_verify' AND patient_id = ${String(id)}`)).toBe(1)
  await Promise.all([guest, doc, desk].map((a) => a.close()))
})

test('BA-53: a similar record (Arabic yeh, or the same mobile, or an archived one) stops the save until "create anyway"', async () => {
  const desk = await assistant()
  // Persian letters only: a name in two scripts is refused (R2b).
  const latin = 'bcdfghklmnprstvz'
  const stem = Array.from(word(), (c) => 'بپتجدرزسشفقگلمنه'.charAt(latin.indexOf(c))).join('')
  const old = await newPatient(desk, { first: 'علی', last: `${stem}ی` })
  const attempts = [
    // the same name with the Arabic yeh (U+064A) and another phone
    { first: 'عل\u064A', last: `${stem}\u064A` },
    // the same mobile and another name
    { first: 'Other', last: word(), tel: old.tel },
  ]
  for (const extra of attempts) {
    const same = form({ ...extra, anyway: '' })
    const answer = await desk.post('/staff/patients/new/', same)
    expect(answer.status(), 'the similar step').toBe(200)
    expect(patientByLast(same.last).filter((r) => Number(r.id) !== old.id)).toHaveLength(0)
    expect((await desk.post('/staff/patients/new/', { ...same, anyway: 'yes' })).status()).toBe(303)
  }
  const gone = await newPatient(desk)
  sql(`UPDATE patient SET archived_at = 1797000000 WHERE id = ${String(gone.id)}`)
  const again = form({ tel: gone.tel, anyway: '' })
  const similar = await desk.post('/staff/patients/new/', again)
  expect(similar.status()).toBe(200)
  // Listed with its name, and marked archived.
  const listed = await similar.text()
  expect(listed).toContain(gone.last)
  expect(listed).toContain('بایگانی شده')
  expect(patientByLast(again.last)).toHaveLength(0)
  await desk.close()
})

test('BA-46, contract P6, P8, P10: record pages and forms are refused without a session, to a patient, to a doctor, and without the CSRF value or Origin', async ({
  playwright,
}) => {
  const desk = await assistant()
  const p = await patientWithLogin(desk)
  const doc = await doctor()
  const nobody = await Actor.make()

  const out = await nobody.get(details(p.id))
  expect([out.status(), out.headers().location]).toEqual([303, '/sign-in/'])
  const sent = await nobody.send(details(p.id), { first: 'Changed', last: p.last, tel: p.tel })
  expect([sent.status(), sent.headers().location]).toEqual([303, '/sign-in/'])

  // A patient, even for their own record, is sent home and cannot post.
  const own = await p.actor.get(details(p.id))
  expect([own.status(), own.headers().location]).toEqual([303, '/portal/'])
  const change = { first: 'Changed', last: p.last, tel: p.tel }
  expect((await p.actor.post(details(p.id), change)).status()).toBe(403)

  // A doctor opens a record and changes nothing: details, new record, links.
  expect((await doc.get(details(p.id))).status()).toBe(200)
  expect((await doc.post(details(p.id), change)).status()).toBe(403)
  const fresh = form()
  expect((await doc.post('/staff/patients/new/', fresh)).status()).toBe(403)
  expect((await doc.post(links(p.id), { op: 'own_login' })).status()).toBe(403)
  expect(patientByLast(fresh.last)).toHaveLength(0)

  // Without the CSRF value, or from another origin.
  expect((await desk.send(details(p.id), change)).status()).toBe(403)
  const csrf = await desk.csrf()
  const state = await desk.http.storageState()
  const foreign = await playwright.request.newContext({
    baseURL: BASE,
    storageState: state,
    extraHTTPHeaders: { Origin: 'http://evil.example' },
  })
  const cross = await foreign.post(details(p.id), { form: { csrf, ...change }, maxRedirects: 0 })
  expect(cross.status()).toBe(403)
  expect(patientByLast(p.last)[0]?.first_name).toBe('Sample')

  // An unknown record is 404.
  expect((await desk.get(details(99999999))).status()).toBe(404)
  await Promise.all([desk, doc, nobody, p.actor].map((a) => a.close()))
  await foreign.dispose()
})

test('R88 (contract P14): every opening of a record is audited, and a change names the fields, not the values', async () => {
  const doc = await doctor()
  const desk = await assistant()
  const p = await newPatient(desk)
  const opened = () => count('audit', `action = 'open' AND patient_id = ${String(p.id)}`)
  const before = opened()
  const seen = await doc.get(details(p.id))
  expect(seen.status()).toBe(200)
  expect(seen.headers()['cache-control']).toBe('no-store')
  expect(seen.headers()['x-robots-tag']).toContain('noindex')
  expect(opened()).toBe(before + 1)
  const father = word()
  const saved = await desk.post(details(p.id), {
    first: p.first,
    last: p.last,
    tel: p.tel,
    father,
  })
  expect(saved.status()).toBe(303)
  const [line] = sql(
    `SELECT fields FROM audit WHERE action = 'patient_edit' AND patient_id = ${String(p.id)}`,
  )
  expect(String(line?.fields)).toContain('father')
  expect(String(line?.fields)).not.toContain(father)
  await Promise.all([doc.close(), desk.close()])
})

test('BA-57: a guardian login links a child with its own number; a second "self" link is refused; a removed link is gone', async () => {
  const desk = await assistant()
  const mother = await patientWithLogin(desk)
  const child = await newPatient(desk)
  const add = { op: 'add', login: faDigits(mother.number), rel: 'mother' }
  expect((await desk.post(links(child.id), add)).status()).toBe(303)
  expect(child.number).not.toBe(mother.number)
  expect(linkedTo(mother.number)).toEqual([
    { last: mother.last, rel: 'self' },
    { last: child.last, rel: 'mother' },
  ])
  const other = await newPatient(desk)
  const second = await desk.post(links(other.id), { op: 'add', login: mother.number, rel: 'self' })
  expect(second.status()).toBe(409)
  const [login] = sql(`SELECT id FROM login WHERE sign_in = ${q(mother.number)}`)
  const removed = await desk.post(links(child.id), { op: 'remove', login: String(login?.id) })
  expect(removed.status()).toBe(303)
  expect(linkedTo(mother.number)).toEqual([{ last: mother.last, rel: 'self' }])
  // A staff login cannot be linked to a record.
  const staff = await desk.post(links(child.id), {
    op: 'add',
    login: SEEDED.doctor,
    rel: 'guardian',
  })
  // 404 before contract 1.15.0's route change, 422 with it; either way nothing is linked.
  expect([404, 422]).toContain(staff.status())
  expect(linkedTo(SEEDED.doctor)).toEqual([])
  await Promise.all([desk.close(), mother.actor.close()])
})

test('BA-58: "give own login" shows the patient number and a one-time password that opens that record only, once', async () => {
  const desk = await assistant()
  const mother = await patientWithLogin(desk)
  const child = await newPatient(desk)
  await desk.post(links(child.id), { op: 'add', login: mother.number, rel: 'mother' })
  const page = await (await desk.get(links(child.id))).text()
  const send = { op: 'own_login', form_token: tokenIn(page) || word() + word() }
  const given = await desk.post(links(child.id), send)
  expect(given.status()).toBe(200)
  const html = await given.text()
  const otp = otpIn(html)
  expect(otp.signIn).toBe(child.number)
  expect(linkedTo(child.number)).toEqual([{ last: child.last, rel: 'self' }])
  // The mother keeps her link until staff remove it.
  expect(linkedTo(mother.number).map((r) => r.last)).toContain(child.last)

  // Sent again: no password.
  const again = await desk.post(links(child.id), send)
  expect(again.status()).toBe(409)
  expect(await again.text()).not.toContain('data-otp=""')

  const own = await Actor.make()
  const signedIn = await own.signIn(child.number, otp.password)
  expect([signedIn.status(), signedIn.headers().location]).toEqual([303, '/password/'])
  await Promise.all([desk, mother.actor, own].map((a) => a.close()))
})

test('BA-40: an English one-time password page shows the number in Latin digits, and GET on the path shows nothing', async () => {
  const desk = await assistant()
  const answer = await desk.post('/en/staff/patients/new/', form({ login: 'new' }))
  expect(answer.status()).toBe(200)
  const html = await answer.text()
  const shown = /<dd[^>]*data-otp-number=""[^>]*>(.*?)<\/dd>/s.exec(html)?.[1] ?? ''
  const text = shown.replace(/<[^>]+>/g, '')
  expect(text).toBe(latinDigits(text))
  expect(answer.headers()['cache-control']).toBe('no-store')
  const got = await desk.get('/staff/logins/1/password/')
  expect(got.status()).toBe(303)
  await desk.close()
})

test('BA-46: the admin has the assistant\u2019s record functions', async () => {
  const boss = await admin()
  const p = await newPatient(boss)
  expect((await boss.get(details(p.id))).status()).toBe(200)
  expect((await boss.get(links(p.id))).status()).toBe(200)
  await boss.close()
})
