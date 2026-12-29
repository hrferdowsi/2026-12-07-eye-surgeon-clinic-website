// cr-8 SIT round 6: the doctors' hours form (R68, BA-60; contract 1.14.0), the admin's filters
// with dates (R84, R88; P16) and the audit of a call request corrected or deleted by staff (R88,
// BA-79), with the bug fixes of this promotion. Each test makes what it changes.
import { expect, test } from '@playwright/test'
import {
  Actor,
  BASE,
  SEEDED,
  SEED_PASSWORD,
  VIEWS,
  admin,
  assistant,
  clientAddress,
  csrfIn,
  mobile,
  newPatient,
  newStaff,
  q,
  sideways,
  sql,
  tokenIn,
  uiSignIn,
  word,
} from './cr8-support.js'

test.use({ baseURL: BASE, locale: 'fa' })
test.beforeEach(async ({ page }) => {
  await page.setExtraHTTPHeaders({ 'X-Forwarded-For': clientAddress() })
})

const lastAudit = () => Number(sql('SELECT coalesce(max(id), 0) AS n FROM audit')[0]?.n)

const hoursOf = (doctorId: number) =>
  sql(`SELECT opens, closes FROM doctor_hours WHERE doctor_id = ${String(doctorId)} ORDER BY opens`)

test('R68 (bugs cr-8-sit5-mobile-2, -regression-3): times without a colon are saved, and a refused form keeps every value, at 360 and 1280', async ({
  page,
}) => {
  const boss = await admin()
  // A doctor of the test's own, so no other test's hours change.
  const made = await newStaff('doctor')
  await made.actor.close()
  const [row] = sql(
    `SELECT d.id FROM doctor d JOIN login l ON l.id = d.login_id WHERE l.sign_in = ${q(made.email)}`,
  )
  const id = Number(row?.id)
  expect(id, 'the new doctor’s calendar').toBeGreaterThan(1)
  const send = (form: Record<string, string>) =>
    boss.post(`/en/staff/doctors/${String(id)}/hours/`, form)

  for (const [typed, stored] of [
    [
      ['1600', '1900'],
      ['16:00', '19:00'],
    ],
    [
      ['930', '12.30'],
      ['09:30', '12:30'],
    ],
    [
      ['۱۶۰۰', '۱۹۳۰'],
      ['16:00', '19:30'],
    ],
    [
      ['16:15', '17:15'],
      ['16:15', '17:15'],
    ],
  ] as const) {
    const answer = await send({
      sat_opens: typed[0],
      sat_closes: typed[1],
      slot_minutes: '15',
    })
    expect(answer.status(), typed.join(' ')).toBe(303)
    expect(JSON.stringify(hoursOf(id)), typed.join(' ')).toContain(stored[0].slice(0, 2))
  }
  for (const bad of ['2400', '1660', '16', 'abc', '16000']) {
    expect(
      (await send({ sat_opens: bad, sat_closes: '2000', slot_minutes: '15' })).status(),
      bad,
    ).toBe(422)
  }
  const before = JSON.stringify(hoursOf(id))

  for (const view of VIEWS) {
    await page.setViewportSize(view.viewport)
    await page.context().clearCookies()
    await uiSignIn(page, SEEDED.assistant, SEED_PASSWORD, '/en')
    await expect(page).toHaveURL(/\/en\/staff\//)
    await page.goto('/en/staff/doctors/')
    const form = page.locator(`#h-${String(id)}`)
    await form.locator('summary').click()
    await form.locator('input[name="sat_opens"]').fill('1600')
    await form.locator('input[name="sat_closes"]').fill('')
    await form.locator('input[name="sun_opens"]').fill('2599')
    await form.locator('input[name="sun_closes"]').fill('930')
    await form.locator('input[name="slot_minutes"]').fill('7')
    await form.getByRole('button', { name: 'Save' }).click()
    await expect(page.getByRole('alert')).toBeVisible()
    for (const [name, value] of [
      ['sat_opens', '1600'],
      ['sat_closes', ''],
      ['sun_opens', '2599'],
      ['sun_closes', '930'],
      ['slot_minutes', '7'],
    ] as const) {
      await expect(form.locator(`input[name="${name}"]`), name).toHaveValue(value)
    }
    expect(await sideways(page)).toBe(0)
  }
  expect(JSON.stringify(hoursOf(id))).toBe(before)
  await boss.close()
})

test('R68 (bugs cr-8-sit6-accessibility-1, -mobile-1): a refused hours form leaves another doctor’s form as it was', async ({
  page,
}) => {
  const ids: number[] = []
  for (let i = 0; i < 2; i += 1) {
    const made = await newStaff('doctor')
    await made.actor.close()
    const [row] = sql(
      `SELECT d.id FROM doctor d JOIN login l ON l.id = d.login_id WHERE l.sign_in = ${q(made.email)}`,
    )
    ids.push(Number(row?.id))
  }
  const [mine = 0, theirs = 0] = ids
  const desk = await assistant()
  expect(
    (
      await desk.post(`/en/staff/doctors/${String(theirs)}/hours/`, {
        mon_opens: '10:00',
        mon_closes: '12:00',
        slot_minutes: '30',
      })
    ).status(),
  ).toBe(303)
  await uiSignIn(page, SEEDED.assistant, SEED_PASSWORD, '/en')
  await expect(page).toHaveURL(/\/en\/staff\//)
  await page.goto('/en/staff/doctors/')
  const form = page.locator(`#h-${String(mine)}`)
  await form.locator('summary').click()
  await form.locator('input[name="sat_opens"]').fill('1600')
  await form.locator('input[name="slot_minutes"]').fill('15')
  await form.getByRole('button', { name: 'Save' }).click()
  await expect(page.getByRole('alert')).toBeVisible()
  const other = page.locator(`#h-${String(theirs)}`)
  await expect(other.locator('input[name="sat_opens"]')).toHaveValue('')
  await expect(other.locator('input[name="mon_opens"]')).toHaveValue('10:00')
  await expect(other.locator('input[name="slot_minutes"]')).toHaveValue('30')
  await desk.close()
})

const EN_EXPORT = '/en/staff/admin/users/export/'

async function emails(boss: Actor, filter: Record<string, string>, path = EN_EXPORT) {
  const answer = await boss.post(path, filter)
  expect(answer.status(), JSON.stringify(filter)).toBe(200)
  return (await answer.body()).toString('utf8')
}

const day = (side: 'from' | 'to', y: string, m: string, d: string) => ({
  [`${side}_year`]: y,
  [`${side}_month`]: m,
  [`${side}_day`]: d,
})

test('R84, P16: the users table filters by the dates a login was created, Gregorian in English and Jalali in Persian; a date that is no date is 422', async () => {
  const boss = await admin()
  const made = await newStaff('assistant')
  await made.actor.close()
  // The servers' clock is fixed at 2026-12-12 (1405/9/21).
  const q1 = { q: made.email }
  expect(
    await emails(boss, {
      ...q1,
      ...day('from', '2026', '12', '12'),
      ...day('to', '2026', '12', '12'),
    }),
  ).toContain(made.email)
  expect(await emails(boss, { ...q1, ...day('from', '2026', '12', '13') })).not.toContain(
    made.email,
  )
  expect(await emails(boss, { ...q1, ...day('to', '2026', '12', '11') })).not.toContain(made.email)
  expect(
    await emails(
      boss,
      { ...q1, ...day('from', '۱۴۰۵', '۹', '۲۱'), ...day('to', '۱۴۰۵', '۹', '۲۱') },
      '/staff/admin/users/export/',
    ),
  ).toContain(made.email)
  expect(
    await emails(boss, { ...q1, ...day('from', '۱۴۰۵', '۹', '۲۲') }, '/staff/admin/users/export/'),
  ).not.toContain(made.email)

  for (const path of ['/en/staff/admin/users/', EN_EXPORT, '/en/staff/admin/audit/']) {
    for (const bad of [day('from', '2026', '2', '30'), day('to', '2026', '13', '1')]) {
      expect((await boss.post(path, bad)).status(), `${path} ${JSON.stringify(bad)}`).toBe(422)
    }
  }
  await boss.close()
})

test('R84 (bugs cr-8-sit4-functional-1, -pen-01): a search of 80 characters, Persian or with %, _ and \\, answers 200, and 81 is refused', async () => {
  const boss = await admin()
  for (const term of [
    'محمدرضا سیدحسینی‌نژاد اصفهانی',
    'ب'.repeat(80),
    'a'.repeat(80),
    '%'.repeat(40),
    '_'.repeat(80),
    '\\'.repeat(40),
  ]) {
    for (const path of ['/en/staff/admin/users/', EN_EXPORT]) {
      expect((await boss.post(path, { q: term })).status(), `${path} ${term.slice(0, 12)}`).toBe(
        200,
      )
    }
  }
  for (const path of ['/en/staff/admin/users/', EN_EXPORT]) {
    expect((await boss.post(path, { q: 'ب'.repeat(81) })).status()).toBe(422)
  }
  // No wildcard is left: "%" is a character like any other.
  const rows = (await emails(boss, { q: '%%' })).trim().split('\r\n')
  expect(rows).toHaveLength(1)
  await boss.close()
})

test('R84, R58 (bugs cr-8-sit4-functional-2, -regression-1): a login made at the desk is found by the person’s name and named in the acting banner', async () => {
  const desk = await assistant()
  const p = await newPatient(desk, { login: 'new', first: `F${word()}` })
  const boss = await admin()
  const csv = await emails(boss, { q: p.first })
  expect(csv).toContain(`"${p.first} ${p.last}"`)
  const id = Number(sql(`SELECT id FROM login WHERE sign_in = ${q(p.number)}`)[0]?.id)
  expect(
    (await boss.post(`/en/staff/admin/act/${String(id)}/`, { reason: 'Checking' })).status(),
  ).toBe(303)
  expect(await (await boss.get('/en/portal/')).text()).toContain(`${p.first} ${p.last}`)
  await Promise.all([desk.close(), boss.close()])
})

/** A call request from the public page. */
async function callRequest() {
  const guest = await Actor.make()
  const name = `Sample ${word()}`
  const page = await (await guest.get('/booking/')).text()
  const answer = await guest.send('/request/', {
    form_token: tokenIn(page),
    name,
    tel: mobile(),
    reason: 'orbit',
    consent: 'on',
  })
  expect(answer.status(), 'the call request').toBe(303)
  await guest.close()
  const [row] = sql(`SELECT id FROM request WHERE name = ${q(name)}`)
  return { id: Number(row?.id), name }
}

for (const acting of [false, true]) {
  test(`R88, BA-79: a call request corrected and then deleted writes one audit line each, with no value in it${acting ? ', naming the admin while acting' : ''}`, async () => {
    const r = await callRequest()
    // An assistant of the test's own: its audit lines are then this test's alone.
    const own = await newStaff('assistant')
    let who = own.actor
    const desks = Number(sql(`SELECT id FROM login WHERE sign_in = ${q(own.email)}`)[0]?.id)
    let adminId: number | null = null
    if (acting) {
      await who.close()
      who = await admin()
      adminId = Number(sql(`SELECT id FROM login WHERE sign_in = ${q(SEEDED.admin)}`)[0]?.id)
      expect(
        (await who.post(`/en/staff/admin/act/${String(desks)}/`, { reason: 'Tidying' })).status(),
      ).toBe(303)
    }
    const before = lastAudit()
    const phone = mobile()
    const lines = () =>
      sql(
        `SELECT action, fields, actor, acting_admin FROM audit WHERE id > ${String(before)}
         AND action LIKE 'request_%' AND actor = ${String(desks)} ORDER BY id`,
      )
    const note = `Note ${word()}`
    // Acting, the password page is refused: the csrf value is read from the staff's own page.
    const csrf = csrfIn(await (await who.get('/staff/day/')).text())
    const edit = await who.send(`/staff/requests/${String(r.id)}/edit/`, {
      csrf,
      name: r.name,
      tel: phone,
      note,
    })
    expect(edit.status()).toBe(303)
    expect(lines()).toMatchObject([{ action: 'request_edit', acting_admin: adminId }])
    const gone = await who.send(`/staff/requests/${String(r.id)}/delete/`, { csrf, confirm: 'yes' })
    expect(gone.status()).toBe(303)
    // By name: another spec's next request may be given the deleted row's id.
    expect(sql(`SELECT id FROM request WHERE name = ${q(r.name)}`)).toHaveLength(0)
    expect(lines().map((l) => l.action)).toEqual(
      expect.arrayContaining(['request_edit', 'request_delete']),
    )
    const all = JSON.stringify(sql(`SELECT * FROM audit WHERE id > ${String(before)}`))
    expect(all).not.toContain(phone.slice(1))
    expect(all).not.toContain(note)
    await who.close()
  })
}
