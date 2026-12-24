// cr-8-T38: the admin's users table, its export and the audit log (R84, R88; BA-76, BA-79). The
// two pages are placeholders until cr-8-T40, so the filtered rows are read from the export, which
// holds exactly the filtered rows, and the audit lines from the database. Every test makes the
// logins it looks for.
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
  doctor,
  mobile,
  newPatient,
  newStaff,
  newStaffOtp,
  patientWithLogin,
  q,
  sideways,
  sql,
  uiSignIn,
  word,
} from './cr8-support.js'

test.use({ baseURL: BASE, locale: 'fa' })

const EN_HEAD = [
  'Name',
  'Role',
  'Title',
  'Sign-in',
  'Email',
  'Status',
  'Linked records',
  'Created',
  'Last sign-in',
]

/** The export as its bytes say: every field quoted, lines ended by CRLF. */
function rowsOf(csv: string): string[][] {
  return csv
    .replace(/^\uFEFF/, '')
    .split('\r\n')
    .filter((line) => line !== '')
    .map((line) =>
      [...line.matchAll(/"((?:[^"]|"")*)"/g)].map((m) => (m[1] ?? '').replace(/""/g, '"')),
    )
}

async function exported(boss: Actor, filter: Record<string, string> = {}, prefix = '/en') {
  const answer = await boss.post(`${prefix}/staff/admin/users/export/`, filter)
  expect(answer.status(), 'the export').toBe(200)
  const bytes = await answer.body()
  const [head = [], ...rows] = rowsOf(bytes.toString('utf8'))
  return { answer, bytes, head, rows }
}

const lastAudit = () => Number(sql('SELECT coalesce(max(id), 0) AS n FROM audit')[0]?.n)
const loginId = (signIn: string) =>
  Number(sql(`SELECT id FROM login WHERE sign_in = ${q(signIn)}`)[0]?.id)

test('BA-76: the export lists the logins with R84’s columns, opens as UTF-8 with Persian readable, and is audited', async () => {
  const boss = await admin()
  const before = lastAudit()
  const en = await exported(boss)
  expect(en.answer.headers()['content-type']).toBe('text/csv; charset=utf-8')
  expect(en.answer.headers()['content-disposition']).toMatch(
    /^attachment; filename="users-\d{4}-\d{2}-\d{2}\.csv"$/,
  )
  expect(en.answer.headers()['cache-control']).toBe('no-store')
  expect([...en.bytes.subarray(0, 3)]).toEqual([0xef, 0xbb, 0xbf])
  expect(en.head).toEqual(EN_HEAD)
  for (const signIn of [SEEDED.admin, SEEDED.doctor, SEEDED.assistant, '2000011', '2000013']) {
    expect(
      en.rows.map((r) => r[3]),
      signIn,
    ).toContain(signIn)
  }
  const mother = en.rows.find((r) => r[3] === '2000011')
  expect(mother?.[1]).toBe('Patient')
  expect(mother?.[6]).toBe('2000011 2000012')

  const fa = await exported(boss, {}, '')
  expect(fa.head[0]).toBe('نام')
  expect(fa.rows.find((r) => r[3] === SEEDED.assistant)?.[1]).toBe('منشی')
  expect(
    sql(`SELECT id FROM audit WHERE action = 'users_export' AND id > ${String(before)}`),
  ).not.toHaveLength(0)
  await boss.close()
})

test('BA-76: role "doctor" with status "must change password" gives only those; the audit line names the filters, not what was typed', async () => {
  const made = await newStaffOtp('doctor')
  const boss = await admin()
  const both = await exported(boss, { role: 'doctor', status: 'must_change' })
  expect(both.rows.map((r) => r[3])).toContain(made.email)
  expect(both.rows.map((r) => r[3])).not.toContain(SEEDED.doctor)
  for (const row of both.rows) {
    expect([row[1], row[5]]).toEqual(['Doctor', 'Must change password'])
  }
  const before = lastAudit()
  const one = await exported(boss, { role: 'doctor', q: made.email })
  expect(one.rows.map((r) => r[3])).toEqual([made.email])
  const [line] = sql(
    `SELECT fields FROM audit WHERE action = 'users_export' AND id > ${String(before)} AND fields = 'role,q'`,
  )
  expect(line?.fields).toBe('role,q')
  expect((await exported(boss, { q: made.name })).rows.map((r) => r[3])).toContain(made.email)
  await boss.close()
})

test('R84: the statuses "disabled" and "locked" each list their logins', async () => {
  const off = await newStaff('assistant')
  const locked = await newStaff('assistant')
  const boss = await admin()
  expect(
    (await boss.post(`/staff/admin/users/${String(loginId(off.email))}/disable/`)).status(),
  ).toBe(303)
  // R55: twenty wrong passwords from different clients pause the login for every client.
  for (let attempt = 0; attempt < 20; attempt += 1) {
    const stranger = await Actor.make()
    await stranger.signIn(locked.email, 'not-the-password')
    await stranger.close()
  }
  const disabled = (await exported(boss, { status: 'disabled' })).rows
  expect(disabled.map((r) => r[3])).toContain(off.email)
  expect(new Set(disabled.map((r) => r[5]))).toEqual(new Set(['Disabled']))
  const paused = (await exported(boss, { status: 'locked' })).rows
  expect(paused.map((r) => r[3])).toContain(locked.email)
  expect(new Set(paused.map((r) => r[5]))).toEqual(new Set(['Locked']))
  expect((await exported(boss, { status: 'active', q: locked.email })).rows).toEqual([])
  await Promise.all([boss.close(), off.actor.close(), locked.actor.close()])
})

test('R84, BA-76: an account made by sign-up or at the desk is listed with the patient’s name and found by it', async () => {
  const signedUp = word()
  const guest = await Actor.make()
  const sent = await guest.send('/en/sign-up/', {
    first: 'Sample',
    last: signedUp,
    tel: mobile(),
    consent: 'on',
  })
  expect(sent.status()).toBe(200)
  const desk = await assistant()
  const made = await newPatient(desk, { login: 'new' })
  const boss = await admin()
  for (const last of [signedUp, made.last]) {
    const found = (await exported(boss, { q: last })).rows
    expect
      .soft(found, `search by the surname of ${last === signedUp ? 'a sign-up' : 'a desk account'}`)
      .toHaveLength(1)
    expect.soft(found[0]?.[0] ?? '', 'the name column').toContain(last)
  }
  await Promise.all([guest.close(), desk.close(), boss.close()])
})

test('BA-76: a cell that a spreadsheet would read as a formula is prefixed with an apostrophe', async () => {
  const name = `=HYPERLINK("x") ${word()}`
  const made = await newStaff('assistant', { name_fa: name, name_en: name })
  const boss = await admin()
  const [row] = (await exported(boss, { q: made.email })).rows
  expect(row?.[0]).toBe(`'${name}`)
  await Promise.all([boss.close(), made.actor.close()])
})

test('R84: a filter value the form does not offer, or an over-long search, is refused', async () => {
  const boss = await admin()
  for (const filter of [{ role: 'owner' }, { status: 'gone' }, { q: 'x'.repeat(81) }]) {
    for (const path of ['/en/staff/admin/users/', '/en/staff/admin/users/export/']) {
      expect(
        (await boss.post(path, filter)).status(),
        `${path} ${Object.keys(filter)[0] ?? ''}`,
      ).toBe(422)
    }
  }
  expect((await boss.post('/en/staff/admin/users/', { role: 'patient' })).status()).toBe(200)
  expect((await boss.get('/en/staff/admin/users/page/999/')).status()).toBe(404)
  expect((await boss.get('/en/staff/admin/users/page/0/')).status()).toBe(404)
  await boss.close()
})

test('BA-76, BA-79: only the admin opens the users table, its export and the audit log, by page or by direct request', async () => {
  const desk = await assistant()
  const patient = await patientWithLogin(desk)
  const acting = await admin()
  const staff = await newStaff('assistant')
  expect(
    (
      await acting.post('/staff/admin/act/', {
        login: String(loginId(staff.email)),
        reason: 'Checking the reports',
      })
    ).status(),
  ).toBe(303)
  const others = {
    doctor: await doctor(),
    assistant: desk,
    patient: patient.actor,
    'the admin acting as an assistant': acting,
  }
  for (const [who, actor] of Object.entries(others)) {
    // P8: a GET of another area's page is refused or sent to the session's own home; never shown.
    for (const path of ['/en/staff/admin/users/', '/en/staff/admin/audit/']) {
      const answer = await actor.get(path)
      expect([303, 403], `${who} GET ${path}`).toContain(answer.status())
      if (answer.status() === 303) {
        expect(answer.headers().location, `${who} GET ${path}`).toMatch(/^\/en\/(staff|portal)\/$/)
      }
    }
    for (const path of [
      '/en/staff/admin/users/',
      '/en/staff/admin/users/export/',
      '/en/staff/admin/audit/',
    ]) {
      // The csrf value from a page this login may open.
      const page = await actor.get(who === 'patient' ? '/en/portal/' : '/en/staff/day/')
      const csrf = /name="csrf" value="([^"]+)"/.exec(await page.text())?.[1] ?? ''
      const answer = await actor.send(path, { csrf })
      expect(answer.status(), `${who} POST ${path}`).toBe(403)
      expect(await answer.text()).not.toContain('Linked records')
    }
  }
  const nobody = await Actor.make()
  for (const path of ['/en/staff/admin/users/', '/en/staff/admin/audit/']) {
    const answer = await nobody.get(path)
    expect(answer.status(), `no session ${path}`).toBe(303)
    expect(answer.headers().location).toContain('/en/sign-in/')
  }
  await Promise.all([...Object.values(others), nobody, staff.actor].map((actor) => actor.close()))
})

test('BA-79: an assistant opens a record and changes its phone and the admin exports: three lines, the field named and the number nowhere', async () => {
  const desk = await assistant()
  const p = await newPatient(desk)
  const before = lastAudit()
  const details = `/staff/patients/${String(p.id)}/details/`
  const phone = mobile()
  expect((await desk.get(details)).status()).toBe(200)
  expect((await desk.post(details, { first: p.first, last: p.last, tel: phone })).status()).toBe(
    303,
  )
  const boss = await admin()
  await exported(boss)
  const desks = loginId(SEEDED.assistant)
  const lines = sql(
    `SELECT action, fields, actor, at, patient_id FROM audit WHERE id > ${String(before)} AND (patient_id = ${String(p.id)} OR action = 'users_export') ORDER BY id`,
  )
  expect(lines.map((l) => l.action)).toEqual(
    expect.arrayContaining(['open', 'patient_edit', 'users_export']),
  )
  const edit = lines.find((l) => l.action === 'patient_edit')
  expect(edit?.actor).toBe(desks)
  expect(String(edit?.fields)).toMatch(/tel|mobile|phone/)
  const everything = JSON.stringify(sql(`SELECT * FROM audit WHERE id > ${String(before)}`))
  expect(everything).not.toContain(phone.slice(1))
  await Promise.all([desk.close(), boss.close()])
})

test('BA-79: no request changes or removes an audit line; the filter refuses a bad date or patient number and takes a good one', async () => {
  const boss = await admin()
  const [first] = sql('SELECT min(id) AS id FROM audit')
  const id = String(first?.id)
  const csrf = await boss.csrf()
  for (const path of ['/en/staff/admin/audit/', `/en/staff/admin/audit/${id}/`]) {
    for (const method of ['PUT', 'PATCH', 'DELETE']) {
      const answer = await boss.http.fetch(path, { method, form: { csrf }, maxRedirects: 0 })
      expect([404, 405], `${method} ${path}`).toContain(answer.status())
    }
  }
  expect((await boss.post(`/en/staff/admin/audit/${id}/delete/`)).status()).toBe(404)
  expect(sql(`SELECT id FROM audit WHERE id = ${id}`)).toHaveLength(1)

  const filter = (form: Record<string, string>, prefix = '/en') =>
    boss.post(`${prefix}/staff/admin/audit/`, form).then((a) => a.status())
  expect(await filter({ from_year: '2026', from_month: '2', from_day: '30' })).toBe(422)
  expect(await filter({ to_year: '9999', to_month: '12', to_day: '31' })).toBe(422)
  expect(await filter({ patient_no: '12' })).toBe(422)
  expect(
    await filter({
      login: SEEDED.assistant,
      action: 'open',
      patient_no: '2000011',
      from_year: '2026',
      from_month: '12',
      from_day: '1',
    }),
  ).toBe(200)
  // Persian pages read Jalali dates in Persian digits (contract P16).
  expect(await filter({ from_year: '۱۴۰۵', from_month: '۹', from_day: '۱' }, '')).toBe(200)
  expect((await boss.get('/en/staff/admin/audit/page/999999/')).status()).toBe(404)
  await boss.close()
})

for (const view of VIEWS) {
  test(`BA-76, BA-79, DS-51: the admin opens the users and audit pages in fa and en, ${view.name}`, async ({
    page,
  }) => {
    await page.setViewportSize(view.viewport)
    await page.setExtraHTTPHeaders({ 'X-Forwarded-For': clientAddress() })
    await uiSignIn(page, SEEDED.admin, SEED_PASSWORD, '/en')
    await expect(page).toHaveURL(/\/en\/staff\/admin\/$/)
    for (const [path, heading] of [
      ['/en/staff/admin/users/', 'Users'],
      ['/staff/admin/users/', 'کاربران'],
      ['/en/staff/admin/audit/', 'Access and change history'],
      ['/staff/admin/audit/', 'سابقهٔ دسترسی و تغییرات'],
    ] as const) {
      const answer = await page.goto(path)
      expect(answer?.status(), path).toBe(200)
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(heading)
      expect(await sideways(page), path).toBe(0)
    }
  })
}
