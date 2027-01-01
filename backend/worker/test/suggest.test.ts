// cr-11-T77: patient suggestions for staff (openapi.yaml Q15; R106, BA-123, BA-124, BA-130).
// Test data only.
import type { SuggestVM } from '@clinic/shared/core'
import { describe, expect, it } from 'vitest'
import { rows, run } from './helpers/forms.js'
import { insertPatient, link, PORTAL_HASH, portalAs } from './helpers/portal.js'
import { FORM, insertAccount } from './helpers/staff.js'
import { useLocalD1 } from './helpers/worker.js'

const d1 = useLocalD1()
const PATH = '/staff/suggest/patients/'
type Signed = Awaited<ReturnType<typeof portalAs>>
type Patients = Extract<SuggestVM, { kind: 'patients' }>

const answer = (t: Signed): Patients => {
  const found = t.calls.filter((c) => c.name === 'staffPortal.suggest').at(-1)
  if (found === undefined) throw new Error('no suggestion rendered')
  return found.vm as Patients
}

async function ask(t: Signed, q: string, more: Record<string, string> = {}) {
  const res = await t.post(PATH, { q, place: 'find', ...more })
  return { status: res.statusCode, ...(res.statusCode === 200 ? answer(t) : {}) }
}

const numbers = async (t: Signed, q: string, more: Record<string, string> = {}) =>
  (await ask(t, q, more)).items?.map((p) => p.number) ?? []

/** A marker in every column that no suggestion may show. */
const MARKERS = [
  '+989120004567',
  '+982188884321',
  'marker@example.com',
  '0012345679',
  'P9988776',
  'MarkerAddress',
  'MarkerProvince',
  'MarkerCity',
  '1234509876',
  'MarkerFather',
  'MarkerInsurance',
  'MarkerContact',
  'MarkerAllergy',
  'MarkerRefName',
  'surgery_booked',
]

/** BA-124's seed: the Arabic name, 09120004567, number 1234567; and one archived, one merged, one
 *  sealed (deleted). */
async function seed(t: Signed) {
  const amina = await insertPatient(t.db, {
    number: '1234567',
    first: '\u0623\u0645\u064A\u0646\u0629',
    last: '\u0627\u0644\u0637\u0627\u0626\u064A',
    key: 'امینهالطائی',
    mobile: '+989120004567',
    email: 'marker@example.com',
    nid: '0012345679',
  })
  await run(
    t.db,
    `UPDATE patient SET first_name_en = 'Amina', last_name_en = 'Altaei',
       name_key_en = 'aminaaltaei', birth_date = '1987-03-04', landline = '+982188884321',
       passport_no = 'P9988776', address = 'MarkerAddress', province = 'MarkerProvince',
       city = 'MarkerCity', postal_code = '1234509876', father_name = 'MarkerFather',
       insurance_no = 'MarkerInsurance', em_name = 'MarkerContact',
       referral_name = 'MarkerRefName', pathway_stage = 'surgery_booked'
     WHERE id = ${String(amina)}`,
  )
  await run(
    t.db,
    `INSERT INTO note (patient_id, kind, heading, text, author, created_at)
     VALUES (${String(amina)}, 'general', 'allergies', 'MarkerAllergy', ${String(t.loginId)}, 0)`,
  )
  const other = (number: string, mobile: string) =>
    insertPatient(t.db, { number, first: 'Amina', last: 'Sample', key: 'aminasample', mobile })
  const archived = await other('2234567', '+989120000201')
  await run(t.db, `UPDATE patient SET archived_at = 1 WHERE id = ${String(archived)}`)
  const merged = await other('3234567', '+989120000202')
  await run(t.db, `UPDATE patient SET merged_into = ${String(amina)} WHERE id = ${String(merged)}`)
  // Its number is an alias of the kept record now.
  await run(
    t.db,
    `UPDATE issued_number SET patient_id = ${String(amina)}, alias_since = 1
     WHERE number = '3234567'`,
  )
  const sealed = await other('4234567', '+989120000203')
  await run(t.db, `UPDATE patient SET deleted_at = 1 WHERE id = ${String(sealed)}`)
  return { amina, archived }
}

describe('cr-11-T77: what finds a record (BA-124)', () => {
  it('two letters or four digits; a name in either script, the number, the phone, the national code', async () => {
    const t = await portalAs(d1(), 'assistant')
    await seed(t)
    for (const q of [
      'امی',
      'amin',
      'ALTAEI',
      '1234',
      '۱۲۳۴',
      '4567',
      '۴۵۶۷',
      '0912000456',
      '+98912000456',
      '0098912000456',
      '1234567',
      '0012345679',
      'P9988776',
      'marker@example.com',
      '4321',
      '8888 4321',
      // A merged number finds the kept record.
      '3234567',
    ]) {
      expect(await numbers(t, q), q).toEqual(['1234567'])
    }
    for (const q of ['0912', '001234567', 'marker@', 'zzqx']) {
      expect(await ask(t, q), q).toMatchObject({ status: 200, state: 'none', items: [] })
    }
    for (const q of ['ا', '123', ' ', 'x'.repeat(81)]) {
      const res = await t.post(PATH, { q, place: 'find' })
      expect([res.statusCode, res.body], q).toEqual([422, '<div data-suggest="none"></div>'])
    }
    const res = await t.post(PATH, { q: 'amina', place: 'elsewhere' })
    expect(res.statusCode).toBe(422)
  })

  it('archived only on the Patients page with the tick and in a merge; merged and sealed never; `except`', async () => {
    const t = await portalAs(d1(), 'admin')
    await seed(t)
    expect(await numbers(t, 'amina')).toEqual(['1234567'])
    expect(await numbers(t, 'amina', { archived: 'on' })).toEqual(['2234567', '1234567'])
    expect(await numbers(t, 'amina', { place: 'message', archived: 'on' })).toEqual(['1234567'])
    expect(await numbers(t, 'amina', { place: 'merge' })).toEqual(['2234567', '1234567'])
    expect(await numbers(t, 'amina', { place: 'merge', except: '1234567' })).toEqual(['2234567'])
    // `except` is a merge's only.
    expect(await numbers(t, 'amina', { except: '1234567' })).toEqual(['1234567'])
  })

  it('at most 8, names that begin with the letters first, then newest; a ninth sets `more`', async () => {
    const t = await portalAs(d1(), 'assistant')
    for (let i = 0; i < 12; i += 1) {
      const begins = i === 0
      await insertPatient(t.db, {
        number: String(5_000_000 + i),
        first: begins ? 'Kimia' : 'Nokim',
        last: 'Sample',
        key: begins ? 'kimiasample' : 'nokimsample',
      })
    }
    const found = await ask(t, 'kim')
    expect(found.items?.map((p) => p.number)).toEqual([
      '5000000',
      '5000011',
      '5000010',
      '5000009',
      '5000008',
      '5000007',
      '5000006',
      '5000005',
    ])
    expect(found.more).toBe(true)
  })

  it('BA-123: a suggestion holds nothing else', async () => {
    const t = await portalAs(d1(), 'assistant')
    const { amina } = await seed(t)
    const res = await ask(t, 'امی')
    expect(res.items).toEqual([
      {
        id: amina,
        number: '1234567',
        first: '\u0623\u0645\u064A\u0646\u0629',
        last: '\u0627\u0644\u0637\u0627\u0626\u064A',
        firstEn: 'Amina',
        lastEn: 'Altaei',
        birthYear: 1987,
        birth: '1987-03-04',
        telEnd: '4567',
        verified: false,
        possibleDuplicate: false,
        archived: false,
      },
    ])
    const text = JSON.stringify(answer(t))
    for (const marker of MARKERS) expect(text, marker).not.toContain(marker)
  })
})

describe('cr-11-T77: access, limits and what is recorded (BA-124, BA-130)', () => {
  it('what none offers; a doctor and an assistant get no names for a place that is not theirs', async () => {
    const assistant = await portalAs(d1(), 'assistant')
    const doctor = await portalAs(d1(), 'doctor', assistant)
    await seed(assistant)
    const offers = async (t: Signed, place: string) => (await ask(t, 'zzqx', { place })).offer
    expect(await offers(assistant, 'find')).toBe('create')
    expect(await offers(assistant, 'check_in')).toBe('create')
    expect(await offers(assistant, 'visit')).toBe('continue')
    expect(await offers(assistant, 'message')).toBeNull()
    expect(await offers(doctor, 'find')).toBeNull()
    for (const [t, place] of [
      [doctor, 'visit'],
      [doctor, 'check_in'],
      [assistant, 'merge'],
    ] as const) {
      const before = t.calls.length
      expect((await t.post(PATH, { q: 'amina', place })).statusCode, place).toBe(403)
      expect(t.calls.slice(before).map((c) => c.name)).not.toContain('staffPortal.suggest')
    }
    const patient = await portalAs(d1(), 'patient', assistant)
    expect((await patient.post(PATH, { q: 'amina', place: 'find' })).statusCode).toBe(403)
    const stranger = await assistant.app.inject({
      method: 'POST',
      url: PATH,
      headers: { 'content-type': FORM, origin: assistant.headers.origin ?? '' },
      payload: 'q=amina&place=find',
    })
    expect(stranger.statusCode).toBe(303)
    const get = await assistant.get(`/en${PATH}`)
    expect([get.statusCode, get.headers.location]).toEqual([303, '/en/staff/find/'])
  })

  it('BA-124: an admin acting as an assistant gets the assistant’s answer, on the admin’s own count', async () => {
    const admin = await portalAs(d1(), 'admin')
    const assistant = await portalAs(d1(), 'assistant', admin)
    await seed(admin)
    await admin.post(`/staff/admin/act/${String(assistant.loginId)}/`, { reason: 'Sample reason' })
    expect((await admin.post(PATH, { q: 'amina', place: 'merge' })).statusCode).toBe(403)
    expect(await numbers(admin, 'amina')).toEqual(['1234567'])
    expect(await rows(admin.db, "SELECT subject FROM attempt WHERE kind = 'suggest'")).toEqual([
      { subject: String(admin.loginId) },
    ])
  })

  it('BA-130: the 61st in a minute and the 601st in an hour answer 429 without names; one audit line a minute; nothing typed is kept', async () => {
    const t = await portalAs(d1(), 'assistant')
    await seed(t)
    for (let i = 0; i < 60; i += 1) expect((await ask(t, 'amina')).status).toBe(200)
    const searches = () => rows(t.db, "SELECT count(*) AS n FROM attempt WHERE kind = 'search'")
    for (let i = 0; i < 2; i += 1) {
      expect((await t.post(PATH, { q: 'amina', place: 'find' })).statusCode).toBe(429)
      expect(answer(t)).toMatchObject({ state: 'paused', items: [], offer: null, more: false })
    }
    expect(await rows(t.db, "SELECT actor, fields FROM audit WHERE action <> 'sign_in'")).toEqual([
      // BA-130, R106: who, when and where.
      { actor: t.loginId, fields: 'place=find' },
    ])
    expect(JSON.stringify(t.logs)).not.toContain('amina')
    // The Search button's limit is its own.
    expect(await searches()).toEqual([{ n: 0 }])
    expect((await t.post('/staff/find/', { q: 'amina' })).statusCode).toBe(200)
    await run(t.db, "UPDATE attempt SET at = at - 61 WHERE kind = 'suggest'")
    expect((await ask(t, 'amina')).status).toBe(200)

    const u = await portalAs(d1(), 'assistant', t)
    await run(
      u.db,
      `INSERT INTO attempt (kind, subject, at)
       WITH RECURSIVE q(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM q WHERE i < 600)
       SELECT 'suggest', '${String(u.loginId)}', 1797064200 - 3000 FROM q`,
    )
    expect((await u.post(PATH, { q: 'amina', place: 'find' })).statusCode).toBe(429)
  })
})

type Logins = Extract<SuggestVM, { kind: 'logins' | 'users' }>

async function askLogins(
  t: Signed,
  kind: 'logins' | 'users',
  q: string,
  more: Record<string, string> = {},
) {
  const res = await t.post(`/staff/suggest/${kind}/`, { q, ...more })
  const vm =
    res.statusCode === 200
      ? (t.calls.filter((c) => c.name === 'staffPortal.suggest').at(-1)?.vm as Logins)
      : undefined
  return { status: res.statusCode, ...vm }
}

const signIns = async (
  t: Signed,
  kind: 'logins' | 'users',
  q: string,
  more: Record<string, string> = {},
) => (await askLogins(t, kind, q, more)).items?.map((l) => l.signIn) ?? []

/** A guardian with no record, a patient login with its own record, a record without a login, a
 *  disabled doctor and an emptied (erased) login. */
async function seedLogins(t: Signed) {
  const login = async (signIn: string, role: 'patient' | 'doctor', email: string, name: string) => {
    const id = await insertAccount(t.db, signIn, PORTAL_HASH, { role, email })
    await run(
      t.db,
      `UPDATE login SET name_fa = '${name}', name_en = '${name}' WHERE id = ${String(id)}`,
    )
    return id
  }
  const guardian = await login('6100001', 'patient', 'guardian@example.com', 'Parvin Guardian')
  const own = await login('6200002', 'patient', 'own@example.com', '')
  const record = await insertPatient(t.db, {
    number: '6200002',
    first: 'Parisa',
    last: 'Sample',
    key: 'parisasample',
  })
  await link(t.db, own, record)
  await insertPatient(t.db, { number: '6300003', first: 'Parto', last: 'Nologin', key: 'parto' })
  const doctor = await login('doc@example.com', 'doctor', 'doc@example.com', 'Parsa Doctor')
  await run(t.db, `UPDATE login SET status = 'disabled' WHERE id = ${String(doctor)}`)
  await login('erased-0000', 'patient', 'gone@example.com', 'Parviz Gone')
  return { guardian, own, doctor }
}

describe('cr-11-T79: suggestions of logins (Q15, R65, R106)', () => {
  it('linking: patient logins by name, whole email and sign-in number, a guardian with no record too', async () => {
    const t = await portalAs(d1(), 'assistant')
    const { guardian, own } = await seedLogins(t)
    expect(await signIns(t, 'logins', 'par')).toEqual(['6200002', '6100001'])
    for (const q of ['guardian', 'guardian@example.com', '6100', '۶۱۰۰۰۰۱']) {
      expect(await signIns(t, 'logins', q), q).toEqual(['6100001'])
    }
    expect((await askLogins(t, 'logins', 'parvin')).items).toEqual([
      {
        id: guardian,
        name: 'Parvin Guardian',
        role: 'patient',
        title: null,
        signIn: '6100001',
        disabled: false,
      },
    ])
    expect((await askLogins(t, 'logins', 'parisa')).items?.[0]).toMatchObject({
      id: own,
      name: 'Parisa Sample',
    })
    for (const q of ['parto', 'parsa', 'doc@example.com', 'parviz', 'guardian@', 'zzqx']) {
      expect(await askLogins(t, 'logins', q), q).toMatchObject({
        status: 200,
        state: 'none',
        items: [],
      })
    }
    // `role` belongs to the acting page only.
    expect(await signIns(t, 'logins', 'par', { role: 'doctor' })).toHaveLength(2)
    expect(await askLogins(t, 'logins', 'p')).toEqual({ status: 422 })
  })

  it('acting: every login, kept to a role when one is sent; disabled marked; never an email', async () => {
    const t = await portalAs(d1(), 'admin')
    await seedLogins(t)
    expect(await signIns(t, 'users', 'par')).toEqual(['doc@example.com', '6200002', '6100001'])
    expect(await signIns(t, 'users', 'par', { role: 'patient' })).toEqual(['6200002', '6100001'])
    expect(await signIns(t, 'users', 'par', { role: 'optometrist' })).toEqual([])
    const found = await askLogins(t, 'users', 'parsa', { role: 'doctor' })
    expect(found.items?.[0]).toMatchObject({ disabled: true, role: 'doctor' })
    expect(JSON.stringify(found.items)).not.toContain('email')
    expect((await askLogins(t, 'users', 'par', { role: 'owner' })).status).toBe(422)
  })

  it.each([
    ['patients', 'visit', 'place=visit'],
    ['patients', 'check_in', 'place=check_in'],
    ['logins', '', 'place=logins'],
    ['users', '', 'place=users'],
  ] as const)('BA-130: the limit line says where (%s %s)', async (kind, place, fields) => {
    const t = await portalAs(d1(), 'admin')
    await run(
      t.db,
      `INSERT INTO attempt (kind, subject, at)
       WITH RECURSIVE q(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM q WHERE i < 60)
       SELECT 'suggest', '${String(t.loginId)}', 1797064200 - 10 FROM q`,
    )
    if (kind === 'patients') await t.post(PATH, { q: 'par', place })
    else await askLogins(t, kind, 'par')
    expect(await rows(t.db, "SELECT fields FROM audit WHERE action = 'suggest_limit'")).toEqual([
      { fields },
    ])
  })

  it('an acting admin may link and not act; the two lists and the patients share one count', async () => {
    const admin = await portalAs(d1(), 'admin')
    const assistant = await portalAs(d1(), 'assistant', admin)
    await seedLogins(admin)
    await run(
      admin.db,
      `INSERT INTO attempt (kind, subject, at)
       WITH RECURSIVE q(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM q WHERE i < 58)
       SELECT 'suggest', '${String(admin.loginId)}', 1797064200 - 10 FROM q`,
    )
    expect((await askLogins(admin, 'users', 'par')).status).toBe(200)
    await admin.post(`/staff/admin/act/${String(assistant.loginId)}/`, { reason: 'Sample reason' })
    expect((await askLogins(admin, 'users', 'par')).status).toBe(403)
    expect((await askLogins(admin, 'logins', 'par')).status).toBe(200)
    expect((await admin.post(PATH, { q: 'par', place: 'find' })).statusCode).toBe(429)
    expect((await askLogins(admin, 'logins', 'par')).status).toBe(429)
    expect(JSON.stringify(admin.logs)).not.toContain('parvin')
  })
})
