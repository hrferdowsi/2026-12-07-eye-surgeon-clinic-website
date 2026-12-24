// cr-8-T41 part 3: the admin's record actions and the figures route (cr-8-T34, cr-8-T39; R63, R64,
// R85, R97; BA-55, BA-56, BA-77, BA-88), by direct request. Merge and archive themselves are held by
// cr8-sit9.spec.ts; here are delete as a tombstone, the kept record's number after a merge, and who
// may ask for figures and for how long a period. The figures page is not built, so no figure is read
// from it (the backend's own tests hold the numbers). Every test makes its own records.
import { expect, test } from '@playwright/test'
import {
  BASE,
  Actor,
  admin,
  assistant,
  csrfIn,
  doctor,
  loginIdOf,
  newPatient,
  newStaff,
  officeBooking,
  patientWithLogin,
  sql,
  word,
} from './cr8-support.js'

test.use({ baseURL: BASE })

const SECTIONS = [
  'details',
  'visits',
  'care',
  'private',
  'messages',
  'talk',
  'path',
  'links',
] as const
const recordPath = (id: number, rest = 'details/') => `/en/staff/patients/${String(id)}/${rest}`
const actionPath = (id: number, op: string) => `/en/staff/admin/patients/${String(id)}/${op}/`
const YES = { sure: 'yes', reason: 'Sample: made by mistake' }

const patientRow = (id: number) => sql(`SELECT * FROM patient WHERE id = ${String(id)}`)[0]
const numbersOf = (id: number) =>
  sql(
    `SELECT number, alias_since FROM issued_number WHERE patient_id = ${String(id)} ORDER BY number`,
  )

/** The number as a page writes it may be grouped 3+4 (contract P17). */
const written = (number: string) => new RegExp(`${number.slice(0, 3)}\\D{0,8}${number.slice(3)}`)

async function linkTo(desk: Actor, booking: number, patient: number) {
  const linked = await desk.post(`/staff/bookings/${String(booking)}/link/`, {
    patient: String(patient),
  })
  expect(linked.status(), 'the booking is linked').toBe(303)
}

test('BA-56, R64: a record with a checked-in visit or a note cannot be deleted (409), and stays', async () => {
  const [desk, doc, boss] = await Promise.all([assistant(), doctor(), admin()])
  const b = await officeBooking()
  const visited = await newPatient(desk, { tel: b.tel })
  await linkTo(desk, b.id, visited.id)
  const state = () => sql(`SELECT visit_state FROM booking WHERE id = ${String(b.id)}`)[0]
  if (state()?.visit_state === null) {
    expect((await desk.post(`/staff/bookings/${String(b.id)}/check-in/`)).status()).toBe(303)
  }
  expect(state()?.visit_state).toBe('arrived')
  const noted = await newPatient(desk)
  const note = await doc.post(recordPath(noted.id, 'care/'), { heading: 'visit', text: word() })
  expect(note.status()).toBe(303)

  for (const p of [visited, noted]) {
    const answer = await boss.post(actionPath(p.id, 'delete'), YES)
    expect(answer.status(), p === visited ? 'checked-in visit' : 'note').toBe(409)
    expect(patientRow(p.id)).toMatchObject({ last_name: p.last, deleted_at: null })
    expect((await desk.get(recordPath(p.id))).status()).toBe(200)
  }
  await Promise.all([desk.close(), doc.close(), boss.close()])
})

test('BA-56, R64: deleting an empty record erases it in place: 303, then 404 everywhere, the number stays issued and the booking is kept unlinked', async () => {
  const [desk, boss] = await Promise.all([assistant(), admin()])
  const p = await patientWithLogin(desk)
  // officeBooking() never takes today, so linking does not check it in.
  const b = await officeBooking()
  await linkTo(desk, b.id, p.id)

  const half: Record<string, string>[] = [{}, { sure: 'yes' }, { reason: 'Sample' }]
  for (const form of half) {
    expect((await boss.post(actionPath(p.id, 'delete'), form)).status(), JSON.stringify(form)).toBe(
      422,
    )
  }
  const gone = await boss.post(actionPath(p.id, 'delete'), YES)
  expect(gone.status()).toBe(303)
  expect(gone.headers().location).toBe('/en/staff/admin/')

  expect(patientRow(p.id)).toMatchObject({ first_name: '', last_name: '', mobile: null })
  expect(patientRow(p.id)?.deleted_at).not.toBeNull()
  expect(numbersOf(p.id).map((r) => r.number)).toEqual([p.number])
  expect(sql(`SELECT patient_id, status FROM booking WHERE id = ${String(b.id)}`)).toEqual([
    { patient_id: null, status: 'booked' },
  ])
  expect(sql(`SELECT * FROM login_patient WHERE patient_id = ${String(p.id)}`)).toHaveLength(0)

  for (const who of [desk, boss]) {
    for (const rest of ['', ...SECTIONS.map((s) => `${s}/`)]) {
      expect((await who.get(recordPath(p.id, rest))).status(), `GET ${rest}`).toBe(404)
    }
  }
  const edit = await desk.post(recordPath(p.id), { first: 'A', last: 'B', tel: p.tel })
  expect(edit.status()).toBe(404)
  expect((await desk.post(recordPath(p.id, 'verify/'))).status()).toBe(404)
  for (const op of ['archive', 'restore', 'delete']) {
    expect((await boss.post(actionPath(p.id, op), YES)).status(), op).toBe(404)
  }
  const found = await desk.post('/en/staff/find/', { q: p.number, archived: 'on' })
  expect(found.status()).toBe(200)
  expect(await found.text()).not.toContain(`/staff/patients/${String(p.id)}/`)
  await Promise.all([desk.close(), boss.close(), p.actor.close()])
})

test('R64, BA-56: archiving an archived record and restoring one that is not archived are 409', async () => {
  const [desk, boss] = await Promise.all([assistant(), admin()])
  const p = await newPatient(desk)
  expect((await boss.post(actionPath(p.id, 'restore'))).status()).toBe(409)
  expect((await boss.post(actionPath(p.id, 'archive'), YES)).status()).toBe(303)
  expect((await boss.post(actionPath(p.id, 'archive'), YES)).status()).toBe(409)
  expect((await boss.post(actionPath(p.id, 'restore'))).status()).toBe(303)
  expect((await boss.post(actionPath(p.id, 'restore'))).status()).toBe(409)
  await Promise.all([desk.close(), boss.close()])
})

test('BA-56, BA-46: only the admin, not acting, can delete', async () => {
  const [desk, doc, boss, staff] = await Promise.all([
    assistant(),
    doctor(),
    admin(),
    newStaff('assistant'),
  ])
  const p = await newPatient(desk)
  const owner = await patientWithLogin(desk)
  for (const [who, actor] of [
    ['assistant', desk],
    ['doctor', doc],
    ['patient', owner.actor],
  ] as const) {
    expect((await actor.post(actionPath(p.id, 'delete'), YES)).status(), who).toBe(403)
  }
  const acting = await boss.post('/staff/admin/act/', {
    login: String(loginIdOf(staff.email)),
    reason: 'Sample: trying a delete',
  })
  expect(acting.status()).toBe(303)
  const csrf = csrfIn(await (await boss.get('/en/staff/day/')).text())
  expect((await boss.send(actionPath(p.id, 'delete'), { csrf, ...YES })).status()).toBe(403)
  expect(patientRow(p.id)).toMatchObject({ last_name: p.last, deleted_at: null })
  await Promise.all([desk, doc, boss, staff.actor, owner.actor].map((a) => a.close()))
})

test('BA-55, R63: merging the older record into the newer keeps the kept number; the other number finds and signs in to it', async () => {
  const [desk, boss] = await Promise.all([assistant(), admin()])
  const older = await patientWithLogin(desk)
  const kept = await newPatient(desk)
  const merged = await boss.post('/en/staff/admin/merge/confirm/', {
    keep: String(kept.id),
    other: String(older.id),
    sure: 'yes',
  })
  expect(merged.status()).toBe(303)
  expect(merged.headers().location).toBe(recordPath(kept.id, ''))

  const numbers = new Map(numbersOf(kept.id).map((r) => [r.number, r.alias_since]))
  expect([...numbers.keys()].sort()).toEqual([kept.number, older.number].sort())
  expect(numbers.get(kept.number), 'the kept number is no alias').toBeNull()
  expect(numbers.get(older.number), 'the other number is one').not.toBeNull()

  const header = await (await desk.get(recordPath(kept.id))).text()
  expect(header).toMatch(written(kept.number))
  expect(header).toMatch(written(older.number))
  expect(header.search(written(kept.number))).toBeLessThan(header.search(written(older.number)))

  for (const number of [kept.number, older.number]) {
    const found = await desk.post('/en/staff/find/', { q: number })
    expect(found.status(), number).toBe(200)
    expect(await found.text(), number).toContain(`/staff/patients/${String(kept.id)}/`)
  }
  const again = await Actor.signedIn(older.number, older.password)
  expect(await (await again.get('/en/portal/')).text()).toContain(kept.last)
  await Promise.all([desk.close(), boss.close(), again.close(), older.actor.close()])
})

/** The figures form: two dates, as three fields each. */
function period(from: string, to: string) {
  const form: Record<string, string> = {}
  for (const [side, date] of [
    ['from', from],
    ['to', to],
  ] as const) {
    const [year = '', month = '', day = ''] = date.split('-')
    Object.assign(form, { [`${side}_year`]: year, [`${side}_month`]: month, [`${side}_day`]: day })
  }
  return form
}
const FIGURES = '/en/staff/admin/figures/'

test('R85, BA-77: figures are given for up to 366 days; a longer, backward, impossible or missing period is 422', async () => {
  const boss = await admin()
  expect((await boss.get(FIGURES)).status()).toBe(200)
  const ask = async (form: Record<string, string>) => (await boss.post(FIGURES, form)).status()
  expect(await ask(period('2027-01-01', '2027-01-01')), 'one day').toBe(200)
  expect(await ask(period('2027-01-01', '2028-01-01')), '366 days').toBe(200)
  expect(await ask(period('2027-01-01', '2028-01-02')), '367 days').toBe(422)
  expect(await ask(period('2027-01-02', '2027-01-01')), 'to before from').toBe(422)
  expect(await ask(period('2027-02-30', '2027-03-01')), 'no such day').toBe(422)
  expect(await ask({}), 'no dates').toBe(422)
  // A Persian page reads Jalali dates (contract P16).
  const jalali = await boss.post('/staff/admin/figures/', period('۱۴۰۵-۹-۱', '۱۴۰۵-۹-۳۰'))
  expect(jalali.status()).toBe(200)
  await boss.close()
})

test('R85, R97, BA-46: figures are refused to a doctor, an assistant, a patient, an acting admin and a stranger', async () => {
  const [desk, doc, boss, staff] = await Promise.all([
    assistant(),
    doctor(),
    admin(),
    newStaff('assistant'),
  ])
  const owner = await patientWithLogin(desk)
  const form = period('2027-01-01', '2027-01-31')
  for (const [who, actor] of [
    ['assistant', desk],
    ['doctor', doc],
    ['patient', owner.actor],
  ] as const) {
    expect((await actor.post(FIGURES, form)).status(), who).toBe(403)
    expect([303, 403], `${who} GET`).toContain((await actor.get(FIGURES)).status())
  }
  const acting = await boss.post('/staff/admin/act/', {
    login: String(loginIdOf(staff.email)),
    reason: 'Sample: trying the figures',
  })
  expect(acting.status()).toBe(303)
  const csrf = csrfIn(await (await boss.get('/en/staff/day/')).text())
  expect((await boss.send(FIGURES, { csrf, ...form })).status(), 'acting').toBe(403)
  const stranger = await Actor.make()
  expect((await stranger.get(FIGURES)).headers().location).toContain('/en/sign-in/')
  expect((await stranger.send(FIGURES, form)).status()).not.toBe(200)
  await Promise.all([desk, doc, boss, staff.actor, owner.actor, stranger].map((a) => a.close()))
})
