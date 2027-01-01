// cr-11-T34: the profile page and the admin's look-up and view of a login (openapi.yaml /profile/,
// /staff/admin/act/; R58, R99, BA-111, BA-113). Test data only.
import type { AdminProfileVM, ProfileVM } from '@clinic/shared/core'
import { describe, expect, it } from 'vitest'
import { row, rows, run } from './helpers/forms.js'
import { insertPatient, link, portalAs, vm } from './helpers/portal.js'
import { useLocalD1, type TestWorker } from './helpers/worker.js'

const d1 = useLocalD1()

const last = (t: TestWorker, name: string): unknown => {
  const found = t.calls.filter((c) => c.name === name).at(-1)
  if (found === undefined) throw new Error(`nothing rendered with ${name}`)
  return found.vm
}
const own = (t: TestWorker) => (last(t, 'account.profile') as ProfileVM).profile
const shown = (t: TestWorker) => (last(t, 'admin.profile') as AdminProfileVM).profile
const found = (t: TestWorker) => vm(t.calls, 'admin.act').users.map((u) => u.id)

/** An admin, a patient with their own record, an assistant and an optometrist. */
async function office() {
  const admin = await portalAs(d1(), 'admin')
  const patient = await portalAs(d1(), 'patient', admin)
  const assistant = await portalAs(d1(), 'assistant', admin)
  const doctor = await portalAs(d1(), 'doctor', admin)
  const record = await insertPatient(admin.db, {
    number: '3400011',
    first: 'مریم',
    last: 'کریمی',
    key: 'مریمکریمی',
  })
  await run(
    admin.db,
    `UPDATE patient SET first_name_en = 'Maryam', last_name_en = 'Karimi',
       name_key_en = 'maryamkarimi', mobile = '+989120000011' WHERE id = ${String(record)}`,
  )
  await link(admin.db, patient.loginId, record)
  await run(
    admin.db,
    `UPDATE login SET name_fa = 'سارا نمونه', name_en = 'Sara Sample',
       email = 'sara.sample@example.com' WHERE id = ${String(assistant.loginId)}`,
  )
  await run(
    admin.db,
    `INSERT INTO doctor (login_id, title, created_at)
     VALUES (${String(doctor.loginId)}, 'optometrist', 0)`,
  )
  return { admin, patient, assistant, doctor, record }
}

describe('cr-11-T34: my profile (BA-113)', () => {
  it('a patient: the own record’s names and phone, the sign-in number and the linked records', async () => {
    const { patient, record } = await office()
    expect((await patient.get('/portal/profile/')).statusCode).toBe(200)
    expect(own(patient)).toMatchObject({
      id: patient.loginId,
      nameFa: { first: 'مریم', last: 'کریمی' },
      nameEn: { first: 'Maryam', last: 'Karimi' },
      role: 'patient',
      title: null,
      signIn: patient.signIn,
      phone: { e164: '+989120000011', cc: '98' },
      linked: [{ id: record, number: '3400011', firstEn: 'Maryam' }],
    })
  })

  it('bug cr-11-sit3-functional-4 (BA-111, BA-113): a guardian with no record of its own has the login’s name, on the profile, to the admin and in the plain search', async () => {
    const { admin } = await office()
    const guardian = await portalAs(d1(), 'patient', admin)
    const child = await insertPatient(admin.db, {
      number: '3400012',
      first: 'کیان',
      last: 'نمونه‌پور',
      key: 'کیاننمونهپور',
    })
    await link(admin.db, guardian.loginId, child, 'guardian')
    await run(
      admin.db,
      `UPDATE login SET name_fa = 'حسین نمونه‌پور', name_en = 'Hossein Sample'
       WHERE id = ${String(guardian.loginId)}`,
    )
    const names = {
      nameFa: { first: 'حسین', last: 'نمونه‌پور' },
      nameEn: { first: 'Hossein', last: 'Sample' },
    }
    await guardian.get('/portal/profile/')
    expect(own(guardian)).toMatchObject(names)
    await admin.get(`/staff/admin/act/${String(guardian.loginId)}/`)
    expect(shown(admin)).toMatchObject(names)
    // One result goes to its profile.
    for (const q of ['Hossein', 'Hossein Sample', 'حسین']) {
      const res = await admin.post('/staff/admin/act/', { q, role: '' })
      expect(res.headers.location, q).toBe(`/staff/admin/act/${String(guardian.loginId)}/`)
    }
  })

  it('staff: the login’s own names and title; no id in the address opens another', async () => {
    const { assistant, doctor } = await office()
    await assistant.get('/en/staff/profile/')
    expect(own(assistant)).toMatchObject({
      nameFa: { first: 'سارا', last: 'نمونه' },
      nameEn: { first: 'Sara', last: 'Sample' },
      email: 'sara.sample@example.com',
      phone: null,
      linked: [],
    })
    await doctor.get('/staff/profile/')
    expect(own(doctor).title).toBe('optometrist')
    expect((await doctor.get(`/staff/profile/${String(assistant.loginId)}/`)).statusCode).toBe(404)
  })

  it('while the admin acts, it is the acted-as login’s', async () => {
    const { admin, assistant } = await office()
    await admin.post(`/staff/admin/act/${String(assistant.loginId)}/`, {
      reason: 'Sample: checking the profile',
    })
    await admin.get('/staff/profile/')
    expect(own(admin).id).toBe(assistant.loginId)
  })
})

describe('cr-11-T34: the look-up for acting (BA-111)', () => {
  it('finds a login by name in either script, email and number, alone or with the role; one match goes to the profile', async () => {
    const { admin, patient, assistant, doctor } = await office()
    const to = async (fields: Record<string, string>) => {
      const res = await admin.post('/staff/admin/act/', fields)
      return [res.statusCode, res.headers.location]
    }
    const one = (id: number) => [303, `/staff/admin/act/${String(id)}/`]
    // Arabic yeh and kaf are read as the Persian letters.
    expect(await to({ q: '\u0643\u0631\u064A\u0645\u064A' })).toEqual(one(patient.loginId))
    expect(await to({ q: 'karimi' })).toEqual(one(patient.loginId))
    expect(await to({ q: patient.signIn })).toEqual(one(patient.loginId))
    expect(await to({ q: 'SARA.sample@example.com' })).toEqual(one(assistant.loginId))
    expect(await to({ q: 'سارا نم', role: 'assistant' })).toEqual(one(assistant.loginId))
    expect(await to({ q: 'sara', role: 'patient' })).toEqual([200, undefined])
    expect(vm(admin.calls, 'admin.act')).toMatchObject({
      users: [],
      searched: true,
      form: { values: { q: 'sara', role: 'patient' } },
    })
    expect(await to({ q: '', role: 'optometrist' })).toEqual(one(doctor.loginId))
    await admin.post('/staff/admin/act/', { q: '', role: 'doctor' })
    expect(found(admin)).not.toContain(doctor.loginId)
    await admin.post('/en/staff/admin/act/', { q: 'ar' })
    expect(found(admin)).toContain(assistant.loginId)
  })

  it('lists no record without a login', async () => {
    const { admin } = await office()
    await insertPatient(admin.db, {
      number: '3400029',
      first: 'Nologin',
      last: 'Sample',
      key: 'nologinsample',
    })
    const res = await admin.post('/staff/admin/act/', { q: 'nologin' })
    expect(res.statusCode).toBe(200)
    expect(found(admin)).toEqual([])
  })

  it('refuses an empty, short or long search and an unknown role (422); nothing typed is in the audit log', async () => {
    const { admin } = await office()
    for (const [fields, error] of [
      [
        { q: '', role: '' },
        { field: 'q', code: 'required' },
      ],
      [{ q: 'a' }, { field: 'q', code: 'too_short' }],
      [{ q: 'a'.repeat(81) }, { field: 'q', code: 'too_long' }],
      [
        { q: 'karimi', role: 'nurse' },
        { field: 'role', code: 'invalid' },
      ],
    ] as const) {
      expect((await admin.post('/staff/admin/act/', fields)).statusCode).toBe(422)
      expect(vm(admin.calls, 'admin.act').form.errors).toEqual([error])
    }
    const before = await rows(admin.db, 'SELECT id FROM audit')
    await admin.post('/staff/admin/act/', { q: 'karimi' })
    expect(await rows(admin.db, 'SELECT id FROM audit')).toEqual(before)
  })
})

describe('cr-11-T34: a login’s whole profile (R58, Q12)', () => {
  it('each opening is audited with the login only; the role decides who may', async () => {
    const { admin, patient, assistant } = await office()
    await admin.get(`/staff/admin/act/${String(patient.loginId)}/`)
    expect(shown(admin).nameEn).toEqual({ first: 'Maryam', last: 'Karimi' })
    expect(
      await row(
        admin.db,
        "SELECT actor, target_login, fields FROM audit WHERE action = 'profile_open'",
      ),
    ).toEqual({ actor: admin.loginId, target_login: patient.loginId, fields: '' })
    expect((await assistant.get(`/staff/admin/act/${String(patient.loginId)}/`)).statusCode).toBe(
      303,
    )
  })
})
