// Bug cr-11-sit10-functional-3 (R2b, BA-92, BA-167; openapi 1.27.17 Q25; cr-11-T175): English pages
// named a patient who has an English spelling in Persian, since the routes left `firstEn` and
// `lastEn` out. Every view model is walked: each name of a person carries both, and a name sent as
// one string follows the page's language. Test data only.
import { tehranDate, toInstant, type AdminUsersVM } from '@clinic/shared/core'
import { describe, expect, it } from 'vitest'
import { bookingRow } from './helpers/rows.js'
import { insertPatient, link, NOW, portalAs } from './helpers/portal.js'
import { insertBooking } from './helpers/staff.js'
import { useLocalD1, type Rendered } from './helpers/worker.js'

const d1 = useLocalD1()

const A = { first: 'آرمان', last: 'تستی', en: 'Arman Testi' }
const B = { first: 'سارا', last: 'نادری', typed: 'سارا نادری' }

interface Named {
  id?: number
  first: string
  last: string
  firstEn?: unknown
  lastEn?: unknown
}

/** Every object of a view model that names a person, but for the values a form holds. */
function names(value: unknown, out: Named[] = []): Named[] {
  if (typeof value !== 'object' || value === null) return out
  const v = value as Record<string, unknown>
  if (typeof v.first === 'string' && typeof v.last === 'string') out.push(v as unknown as Named)
  for (const [key, child] of Object.entries(v)) if (key !== 'form') names(child, out)
  return out
}

/** Every string under a `name` key that belongs to a patient's author or actor. */
function patientAuthors(value: unknown, out: string[] = []): string[] {
  if (typeof value !== 'object' || value === null) return out
  const v = value as Record<string, unknown>
  if (v.patient === true && typeof v.name === 'string') out.push(v.name)
  for (const child of Object.values(v)) patientAuthors(child, out)
  return out
}

async function seed() {
  const admin = await portalAs(d1(), 'admin')
  const db = admin.db
  const run = (sql: string, ...values: (string | number)[]) =>
    db
      .prepare(sql)
      .bind(...values)
      .run()
  const a = await insertPatient(db, {
    number: '3870101',
    first: A.first,
    last: A.last,
    key: 'armantesti',
  })
  await run("UPDATE patient SET first_name_en = 'Arman', last_name_en = 'Testi' WHERE id = ?1", a)
  const b = await insertPatient(db, {
    number: '3870102',
    first: B.first,
    last: B.last,
    key: 'saranaderi',
  })
  const patient = await portalAs(d1(), 'patient', admin)
  await run("UPDATE login SET name_fa = '', name_en = '' WHERE id = ?1", patient.loginId)
  await link(db, patient.loginId, a)
  await link(db, patient.loginId, b, 'mother')

  const booking = await insertBooking(
    db,
    bookingRow(NOW + 86_400, { name: `${A.first} ${A.last}` }),
  )
  await run(
    `UPDATE booking SET patient_id = ?2, booked_by = ?3, first_name = ?4, last_name = ?5,
       first_name_en = 'Arman', last_name_en = 'Testi'
     WHERE id = ?1`,
    booking,
    a,
    patient.loginId,
    A.first,
    A.last,
  )
  await run(
    `INSERT INTO patient_message (patient_id, author, is_question, text, created_at)
     VALUES (?1, ?2, 1, 'Sample question', ?3)`,
    a,
    patient.loginId,
    NOW,
  )
  await run(
    `INSERT INTO staff_message (patient_id, sender, text, created_at)
     VALUES (?1, ?2, 'Sample note to all', ?3)`,
    a,
    admin.loginId,
    NOW,
  )
  await run(
    `INSERT INTO admin_request (kind, raised_by, patient_id, other_patient_id, reason, created_at)
     VALUES ('merge', ?1, ?2, ?3, 'Sample reason', ?4)`,
    admin.loginId,
    a,
    b,
    NOW,
  )
  return { admin, patient, a, b, run }
}

const after = async (
  t: { calls: Rendered[]; get: (path: string) => Promise<{ statusCode: number }> },
  path: string,
): Promise<unknown[]> => {
  const before = t.calls.length
  const res = await t.get(path)
  expect([path, res.statusCode]).toEqual([path, 200])
  const made = t.calls.slice(before)
  expect(made.length).toBeGreaterThan(0)
  return made.map((c) => c.vm)
}

/** Each name of the two records carries the spelling, or `''` without one. */
function expectSpelled(path: string, vms: unknown[], a: number) {
  for (const n of names(vms)) {
    if (n.first === A.first) {
      expect([path, n.firstEn, n.lastEn]).toEqual([path, 'Arman', 'Testi'])
    } else if (n.first === B.first) expect([path, n.firstEn, n.lastEn]).toEqual([path, '', ''])
  }
  // Where a record is referred to by its id, it is named at all.
  for (const n of names(vms)) if (n.id === a && n.first !== '') expect(n.firstEn).toBe('Arman')
}

describe('cr-11-sit10-functional-3 (Q25, BA-167): the names of the portal pages', () => {
  it('carry the English spelling', async () => {
    const { patient, a } = await seed()
    let seen = 0
    for (const path of [
      '/en/portal/',
      '/en/portal/visits/',
      '/en/portal/record/',
      '/en/portal/details/',
      '/en/portal/book/',
    ]) {
      const vms = await after(patient, path)
      expectSpelled(path, vms, a)
      seen += names(vms).filter((n) => n.firstEn === 'Arman').length
      for (const name of patientAuthors(vms)) expect([path, name]).toEqual([path, A.en])
    }
    expect(seen).toBeGreaterThan(4)
  })

  it('name a patient author as typed on the Persian page', async () => {
    const { patient } = await seed()
    const authors = patientAuthors(await after(patient, '/portal/record/'))
    expect(authors.length).toBeGreaterThan(0)
    for (const name of authors) expect(name).toBe(`${A.first} ${A.last}`)
  })
})

describe('cr-11-sit10-functional-3 (Q25, BA-167): the names of the staff and admin pages', () => {
  it('carry the English spelling', async () => {
    const { admin, a, b } = await seed()
    for (const path of [
      `/en/staff/patients/${String(a)}/details/`,
      `/en/staff/patients/${String(a)}/visits/`,
      `/en/staff/patients/${String(a)}/links/`,
      `/en/staff/patients/${String(b)}/details/`,
      '/en/staff/messages/',
      `/en/staff/messages/patient/${String(a)}/`,
      '/en/staff/admin/',
      '/en/staff/admin/users/',
    ]) {
      const vms = await after(admin, path)
      expectSpelled(path, vms, a)
      for (const name of patientAuthors(vms)) {
        if (name !== '') expect([A.en, B.typed]).toContain(name)
      }
    }
    const talk = await after(admin, `/en/staff/messages/patient/${String(a)}/`)
    expect(patientAuthors(talk)).toContain(A.en)
    expect(names(talk).map((n) => n.firstEn)).toContain('Arman')
  })

  it('the day list and the home of an assistant carry it for a visit of the record', async () => {
    const { admin, a, run } = await seed()
    const assistant = await portalAs(d1(), 'assistant', admin)
    // The home lists today's visits only.
    await run('UPDATE booking SET starts_at = ?1, ends_at = ?2', NOW + 600, NOW + 1500)
    const day = tehranDate(toInstant(new Date(NOW * 1000)))
    for (const path of ['/en/staff/', `/en/staff/day/${day}/`]) {
      const vms = await after(assistant, path)
      expectSpelled(path, vms, a)
      expect([path, names(vms).map((n) => n.firstEn)]).toEqual([
        path,
        expect.arrayContaining(['Arman']),
      ])
    }
  })

  it('the users table names a patient login in English, with the typed name beside it', async () => {
    const { admin, patient } = await seed()
    const rowOf = (vms: unknown[]) =>
      (vms.at(-1) as AdminUsersVM).rows.find((r) => r.id === patient.loginId)
    const en = rowOf(await after(admin, '/en/staff/admin/users/'))
    expect([en?.name, en?.typed]).toEqual([A.en, `${A.first} ${A.last}`])
    expect(en?.linkedRecords?.map((r) => [r.firstEn, r.lastEn])).toEqual([
      ['Arman', 'Testi'],
      ['', ''],
    ])
    const fa = rowOf(await after(admin, '/staff/admin/users/'))
    expect([fa?.name, fa?.typed]).toEqual([`${A.first} ${A.last}`, ''])
    const file = await admin.post('/en/staff/admin/users/export/', {})
    expect(file.statusCode).toBe(200)
    // (Q25) An export keeps the name as typed.
    expect(file.body).toContain(`${A.first} ${A.last}`)
    expect(file.body).not.toContain(A.en)
  })

  it('a record that is locked keeps both names', async () => {
    const { admin, a, run } = await seed()
    await run('UPDATE patient SET sealed_at = ?2 WHERE id = ?1', a, NOW)
    for (const path of ['/en/staff/admin/sealed/', `/en/staff/admin/sealed/${String(a)}/`]) {
      const vms = await after(admin, path)
      expectSpelled(path, vms, a)
      expect(names(vms).map((n) => n.firstEn)).toContain('Arman')
    }
  })

  it('an admin acting as the patient is shown their English name', async () => {
    const { admin, patient } = await seed()
    await admin.post(`/en/staff/admin/act/${String(patient.loginId)}/`, { reason: 'Sample reason' })
    const vms = await after(admin, '/en/portal/')
    const chrome = (vms.at(-1) as { chrome: { me: { name: string }; acting: { as: string } } })
      .chrome
    expect([chrome.me.name, chrome.acting.as]).toEqual([A.en, A.en])
  })
})
