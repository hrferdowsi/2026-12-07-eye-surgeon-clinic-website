// cr-8-T41 part 2: the surgical pathway, follow-ups and the next step (cr-8-T32; R93 to R95; BA-84
// to BA-86). The pathway section and the "check-ups due" list are placeholders until cr-8-T36, so
// their forms are sent as the browser will send them; the stage is read on the day list, the
// record's head and the search, which are built. Every test makes its own record and bookings.
import { expect, test } from '@playwright/test'
import {
  Actor,
  BASE,
  SEEDED,
  SEED_PASSWORD,
  VIEWS,
  assistant,
  clientAddress,
  doctor,
  freeSlot,
  newPatient,
  officeBooking,
  patientWithLogin,
  sideways,
  sql,
  uiSignIn,
  word,
  handBackSearches,
} from './cr8-support.js'
import { visitRow } from './portal-page.js'

test.use({ baseURL: BASE, locale: 'fa' })

const path = (id: number) => `/en/staff/patients/${String(id)}/path/`
const stageOf = (id: number) =>
  sql(`SELECT pathway_stage FROM patient WHERE id = ${String(id)}`)[0]?.pathway_stage as string
const events = (id: number) =>
  sql(
    `SELECT stage, surgery_date, place_key, at, author FROM pathway_event WHERE patient_id = ${String(id)} ORDER BY id`,
  )
const followUps = (id: number) =>
  sql(
    `SELECT id, due_on, booking_id FROM follow_up WHERE patient_id = ${String(id)} AND cleared_at IS NULL ORDER BY due_on`,
  )
/** The server's fixed day, as the English form takes it. */
const TODAY = { year: '2026', month: '12', day: '12' }
const hospital = () => ({ place: 'other', procedure: `Procedure ${word()}` })

for (const view of VIEWS) {
  test(`BA-84: a doctor sets every stage, each dated; the stage shows on the day list, the record and the search, ${view.name}`, async ({
    page,
  }) => {
    const desk = await assistant()
    const doc = await doctor()
    const booking = await officeBooking()
    const p = await newPatient(desk, { tel: booking.tel })
    expect(
      (
        await desk.post(`/staff/bookings/${String(booking.id)}/link/`, { patient: String(p.id) })
      ).status(),
    ).toBe(303)
    for (const [stage, extra] of [
      ['consultation', {}],
      ['recommended', {}],
      ['surgery_booked', { ...TODAY, ...hospital() }],
    ] as const) {
      expect((await doc.post(path(p.id), { stage, ...extra })).status(), stage).toBe(303)
      expect(stageOf(p.id)).toBe(stage)
    }

    await page.setViewportSize(view.viewport)
    await page.setExtraHTTPHeaders({ 'X-Forwarded-For': clientAddress() })
    await uiSignIn(page, SEEDED.assistant, SEED_PASSWORD, '/en')
    await expect(page).toHaveURL(/\/en\/staff\//)
    const shown = 'Surgical pathway: Operation date set'
    await page.goto(`/en/staff/day/${booking.date}/`)
    // On the list it is a term and its value, among the visit's facts (DS-115).
    await expect(visitRow(page, p.last)).toContainText(/Surgical pathway\s*Operation date set/)
    await page.goto(`/en/staff/patients/${String(p.id)}/`)
    await expect(page.getByRole('main')).toContainText(shown)
    handBackSearches()
    await page.goto('/en/staff/find/')
    await page.getByRole('searchbox').first().fill(p.last)
    await page.getByRole('search').getByRole('button', { name: 'Find' }).click()
    await expect(
      page.getByRole('main').getByRole('listitem').filter({ hasText: p.last }),
    ).toContainText(shown)
    expect(await sideways(page)).toBe(0)

    for (const [stage, extra] of [
      ['operated', TODAY],
      ['follow_up_done', {}],
    ] as const) {
      expect((await doc.post(path(p.id), { stage, ...extra })).status(), stage).toBe(303)
    }
    const history = events(p.id)
    expect(history.map((e) => e.stage)).toEqual([
      'consultation',
      'recommended',
      'surgery_booked',
      'operated',
      'follow_up_done',
    ])
    for (const e of history) expect(Number(e.at), String(e.stage)).toBeGreaterThan(0)
    expect(history[2]).toMatchObject({ surgery_date: '2026-12-12', place_key: 'other' })
    await Promise.all([desk.close(), doc.close()])
  })
}

test('BA-84: "operation date set" needs a date and a configured place; an assistant and a patient change nothing', async () => {
  const desk = await assistant()
  const doc = await doctor()
  const p = await patientWithLogin(desk)
  for (const [why, form] of [
    ['no date', { stage: 'surgery_booked', place: 'other' }],
    ['no place', { stage: 'surgery_booked', ...TODAY }],
    ['a place not in the list', { stage: 'surgery_booked', ...TODAY, place: 'elsewhere' }],
    ['no stage', {}],
  ] as const) {
    expect((await doc.post(path(p.id), form)).status(), why).toBe(422)
  }
  expect((await desk.post(path(p.id), { stage: 'consultation' })).status()).toBe(403)
  expect((await p.actor.post(path(p.id), { stage: 'consultation' })).status()).toBe(403)
  expect((await desk.get(path(p.id))).status(), 'the assistant reads the section').toBe(200)
  expect(stageOf(p.id)).toBe('none')
  expect(events(p.id)).toEqual([])
  await Promise.all([desk.close(), doc.close(), p.actor.close()])
})

test('BA-85: "operated" today proposes check-ups after 1, 7, 30 and 90 days; booking one from the list marks it booked', async () => {
  const desk = await assistant()
  const doc = await doctor()
  const p = await newPatient(desk)
  expect((await doc.post(path(p.id), { stage: 'operated', ...TODAY })).status()).toBe(303)
  const proposed = followUps(p.id)
  expect(proposed.map((f) => f.due_on)).toEqual([
    '2026-12-13',
    '2026-12-19',
    '2027-01-11',
    '2027-03-12',
  ])
  expect((await desk.get('/en/staff/follow-ups/')).status()).toBe(200)

  const first = proposed[0]
  const other = await newPatient(desk)
  const book = async (patient: number) => {
    const slot = freeSlot(await (await desk.get('/booking/')).text())
    return desk.post('/staff/bookings/', {
      slot,
      patient: String(patient),
      follow_up: String(first?.id),
      child: 'no',
      reason: 'orbit',
    })
  }
  expect((await book(other.id)).status(), 'another record’s check-up').toBe(404)
  await expect(async () => {
    expect((await book(p.id)).status()).toBe(303)
  }).toPass()
  const [after] = followUps(p.id)
  expect(after?.booking_id).not.toBeNull()
  const [made] = sql(`SELECT patient_id, name FROM booking WHERE id = ${String(after?.booking_id)}`)
  expect(made?.patient_id).toBe(p.id)
  expect(String(made?.name)).toContain(p.last)
  await Promise.all([desk.close(), doc.close()])
})

for (const view of VIEWS) {
  for (const prefix of ['', '/en']) {
    test(`BA-86: the next check-up and its line show on the patient's home, and nothing shows before or after (${prefix === '' ? 'fa' : 'en'}, ${view.name})`, async ({
      page,
    }) => {
      const desk = await assistant()
      const doc = await doctor()
      const p = await patientWithLogin(desk)
      await Promise.all([desk.close(), p.actor.close()])
      await page.setViewportSize(view.viewport)
      await page.setExtraHTTPHeaders({ 'X-Forwarded-For': clientAddress() })
      await uiSignIn(page, p.number, p.password, prefix)
      const step = page.getByRole('region', {
        name: prefix === '' ? /قدم بعد|گام بعد/ : 'Next step',
      })
      // The home names whose record is open beside its heading (DS-114).
      await expect(page.getByRole('main')).toContainText(
        new RegExp(`${prefix === '' ? 'پروندهٔ باز' : 'Open record'}: .*${p.last}`),
      )
      await expect(step).toHaveCount(0)

      const note = `Note ${word()}`
      const next = `/en/staff/patients/${String(p.id)}/path/next-step/`
      expect(
        (await doc.post(next, { op: 'set', year: '2027', month: '1', day: '20', note })).status(),
      ).toBe(303)
      await page.reload()
      await expect(page.getByRole('main')).toContainText(note)
      expect(await sideways(page)).toBe(0)

      expect((await doc.post(next, { op: 'clear' })).status()).toBe(303)
      await page.reload()
      await expect(page.getByRole('main')).not.toContainText(note)
      await doc.close()
    })
  }
}

test('BA-86, R95: a check-up date that is missing is refused, and only a doctor or the admin sets one', async () => {
  const desk = await assistant()
  const doc: Actor = await doctor()
  const p = await newPatient(desk)
  const next = `/en/staff/patients/${String(p.id)}/path/next-step/`
  expect((await doc.post(next, { op: 'set' })).status()).toBe(422)
  expect((await desk.post(next, { op: 'set', ...TODAY })).status()).toBe(403)
  expect(followUps(p.id)).toEqual([])
  await Promise.all([desk.close(), doc.close()])
})
