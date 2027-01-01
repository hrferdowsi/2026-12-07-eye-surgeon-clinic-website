// cr-8-T10: patient records through the fetch handler on local D1 (R59 to R62, BA-50 to BA-54;
// openapi.yaml /{plang}/staff/patients/..., /{plang}/staff/find/; P9, P14). Test data only.
import { NATIONAL_CODES } from '@clinic/shared/fixtures'
import { describe, expect, it } from 'vitest'
import { createPatient } from '../src/records/index.js'
import { count, row, rows } from './helpers/forms.js'
import { insertPatient, NOW, portalAs, vm } from './helpers/portal.js'
import { bookingRow } from './helpers/rows.js'
import { insertBooking, staffVm, tehran } from './helpers/staff.js'
import { useLocalD1 } from './helpers/worker.js'

const d1 = useLocalD1()

/** The fields of a new record: names and an email, the consent tick (R60). */
const BASE = { first: 'سارا', last: 'نمونه‌فر', email: 'sara.sample@example.com', consent: 'on' }

describe('cr-8-T10: numbers (R59, BA-50)', () => {
  it('R59: two records get different 7-digit numbers that do not start with 0', async () => {
    const s = await portalAs(d1(), 'assistant')
    expect((await s.post('/staff/patients/new/', BASE)).statusCode).toBe(303)
    const second = { ...BASE, first: 'نگار', email: 'negar.sample@example.com' }
    expect((await s.post('/staff/patients/new/', second)).statusCode).toBe(303)
    const numbers = await rows<{ number: string }>(
      s.db,
      'SELECT number FROM issued_number WHERE patient_id IS NOT NULL',
    )
    expect(numbers).toHaveLength(2)
    for (const { number } of numbers) expect(number).toMatch(/^[1-9]\d{6}$/)
    expect(numbers[0]?.number).not.toBe(numbers[1]?.number)
  })

  it('R59: a number issued before (a deleted record’s, still in issued_number) is never issued again: the next one is tried', async () => {
    const s = await portalAs(d1(), 'assistant')
    // A number that stays issued though its record is gone: held by a login (R50).
    await s.db
      .prepare('INSERT INTO issued_number (number, login_id, issued_at) VALUES (?1, ?2, ?3)')
      .bind('1234567', s.loginId, NOW)
      .run()
    const sequence = ['1234567', '7654321']
    const made = await createPatient(
      s.db,
      {
        first_name: 'Sample',
        last_name: 'Retry',
        name_key: 'sampleretry',
        first_name_en: '',
        last_name_en: '',
        name_key_en: '',
        father_name: '',
        national_code: null,
        passport_no: null,
        nationality: '',
        birth_date: null,
        sex: null,
        mobile: null,
        landline: null,
        email: 'retry.sample@example.com',
        province: '',
        city: '',
        address: '',
        postal_code: '',
        em_name: '',
        em_first: '',
        em_last: '',
        em_rel: '',
        em_tel: null,
        insurer: '',
        insurance_no: '',
        supp_insurer: '',
        supp_no: '',
        lang: null,
        referral_source: null,
        referral_name: '',
        verified: 1,
        possible_duplicate: 0,
        consent_at: NOW,
        consent_by: null,
        created_at: NOW,
        created_by: null,
        acting_admin: null,
      },
      () => [],
      () => sequence.shift() ?? '9999999',
    )
    expect(made.number).toBe('7654321')
    expect(await count(s.db, 'patient')).toBe(1)
    expect(await row(s.db, "SELECT login_id FROM issued_number WHERE number = '1234567'")).toEqual({
      login_id: s.loginId,
    })
  })
})

describe('cr-8-T10: creating a record (R60, BA-51)', () => {
  it('R60, BA-110: saved with names and an email only; verified, no agreement date, audited by field name only', async () => {
    const s = await portalAs(d1(), 'assistant')
    const res = await s.post('/staff/patients/new/', BASE)
    expect(res.statusCode).toBe(303)
    const p = await row<{ id: number; verified: number; consent_by: number; email: string }>(
      s.db,
      'SELECT id, verified, consent_by, email FROM patient',
    )
    expect(res.headers.location).toBe(`/staff/patients/${String(p?.id)}/details/`)
    // (cr-11, Q8) A `consent` sent by an old page is ignored.
    expect(p).toMatchObject({ verified: 1, consent_by: null, email: BASE.email })
    expect(await row(s.db, 'SELECT consent_at, consent_source FROM patient')).toEqual({
      consent_at: null,
      consent_source: null,
    })
    const audit = await rows(
      s.db,
      "SELECT action, actor, patient_id, fields FROM audit WHERE action = 'patient_create'",
    )
    expect(audit).toEqual([
      { action: 'patient_create', actor: s.loginId, patient_id: p?.id, fields: '' },
    ])
    expect(JSON.stringify(await rows(s.db, 'SELECT * FROM audit'))).not.toContain(BASE.email)
  })

  it('R60: refused with neither phone nor email; a bad national code is `checksum`; a 9-digit postal code is `invalid`', async () => {
    const s = await portalAs(d1(), 'assistant')
    const none = await s.post('/staff/patients/new/', { ...BASE, email: '' })
    expect(none.statusCode).toBe(422)
    expect(vm(s.calls, 'staffPortal.newPatient').form.errors).toEqual(
      expect.arrayContaining([
        { field: 'tel', code: 'required' },
        { field: 'email', code: 'required' },
      ]),
    )
    await s.post('/staff/patients/new/', { ...BASE, nid: NATIONAL_CODES.wrongCheck })
    expect(vm(s.calls, 'staffPortal.newPatient').form.errors).toContainEqual({
      field: 'nid',
      code: 'checksum',
    })
    await s.post('/staff/patients/new/', { ...BASE, postal: '123456789' })
    expect(vm(s.calls, 'staffPortal.newPatient').form.errors).toContainEqual({
      field: 'postal',
      code: 'invalid',
    })
    expect(await count(s.db, 'patient')).toBe(0)
  })

  it('a doctor and a patient may not create a record (R87): GET goes home, POST is 403', async () => {
    for (const role of ['doctor', 'patient'] as const) {
      const s = await portalAs(d1(), role)
      const home = role === 'patient' ? '/portal/' : '/staff/'
      expect((await s.get('/staff/patients/new/')).headers.location).toBe(home)
      expect((await s.post('/staff/patients/new/', BASE)).statusCode).toBe(403)
      expect(await count(s.db, 'patient')).toBe(0)
    }
  })
})

describe('cr-8-T10: the similar-patient step (R61, BA-53)', () => {
  /** An archived record named علی نمونه‌رضائی with mobile 0912 000 0002. */
  async function withArchived() {
    const s = await portalAs(d1(), 'assistant')
    const id = await insertPatient(s.db, {
      number: '2345678',
      first: 'علی',
      last: 'نمونه‌رضائی',
      key: 'علینمونهرضایی', // nameKey folds ئ to ی (BA-53)
      mobile: '+989120000002',
      archived: true,
    })
    return { s, id }
  }

  it('R61: the name written with an Arabic yeh and another phone gets the similar page listing the record, archived marked', async () => {
    const { s, id } = await withArchived()
    const res = await s.post('/staff/patients/new/', {
      ...BASE,
      first: '\u0639\u0644\u064A',
      last: 'نمونه رضائی',
      tel: '0912 000 0009',
    })
    expect(res.statusCode).toBe(200)
    const similar = vm(s.calls, 'staffPortal.similar')
    // (1.27.8) No booking: nothing to check in.
    expect(similar.arrives).toBeUndefined()
    expect(similar.similar).toEqual([
      expect.objectContaining({ id, number: '2345678', archived: true, matched: ['name'] }),
    ])
    // The fields ride along, so "create anyway" sends them again.
    expect(similar.form.values).toMatchObject({ first: '\u0639\u0644\u064A', tel: '0912 000 0009' })
    expect(await count(s.db, 'patient')).toBe(1)
  })

  it('R61: anyone with 09120000002 gets the similar page; anyway=yes creates', async () => {
    const { s, id } = await withArchived()
    const body = { ...BASE, first: 'Sample', last: 'Other', tel: '09120000002' }
    expect((await s.post('/staff/patients/new/', body)).statusCode).toBe(200)
    expect(vm(s.calls, 'staffPortal.similar').similar).toEqual([
      expect.objectContaining({ id, matched: ['tel'] }),
    ])
    expect((await s.post('/staff/patients/new/', { ...body, anyway: 'yes' })).statusCode).toBe(303)
    expect(await count(s.db, 'patient')).toBe(2)
  })

  it('cr-8-sit3-functional-1 (P16, R60): a similar row carries the birth date as well as the year', async () => {
    const { s, id } = await withArchived()
    await s.db.prepare("UPDATE patient SET birth_date = '1988-04-02' WHERE id = ?1").bind(id).run()
    const body = { ...BASE, first: 'Sample', last: 'Other', tel: '09120000002' }
    expect((await s.post('/staff/patients/new/', body)).statusCode).toBe(200)
    expect(vm(s.calls, 'staffPortal.similar').similar).toEqual([
      expect.objectContaining({ id, birthYear: 1988, birth: '1988-04-02' }),
    ])
  })

  it('cr-8-sit3-functional-4: the same anyway=yes form sent twice makes one record; the repeat is token_reused (409)', async () => {
    const { s } = await withArchived()
    const body = {
      ...BASE,
      first: 'Sample',
      last: 'Twice',
      tel: '09120000002',
      anyway: 'yes',
      form_token: 'anyway-token-0001',
    }
    expect((await s.post('/staff/patients/new/', body)).statusCode).toBe(303)
    const again = await s.post('/staff/patients/new/', body)
    expect(again.statusCode).toBe(409)
    expect(vm(s.calls, 'staffPortal.newPatient').form.problem).toBe('token_reused')
    expect(await count(s.db, 'patient')).toBe(2)
    // Without login=new too: a plain form sent twice is one record.
    const plain = {
      ...BASE,
      first: 'Sample',
      last: 'Plain',
      email: 'plain.sample@example.com',
      form_token: 'plain-token-00001',
    }
    expect((await s.post('/staff/patients/new/', plain)).statusCode).toBe(303)
    expect((await s.post('/staff/patients/new/', plain)).statusCode).toBe(409)
    expect(await count(s.db, 'patient')).toBe(3)
  })
})

describe('cr-8-T10: search (R62, BA-54)', () => {
  async function seeded() {
    const s = await portalAs(d1(), 'doctor')
    const id = await insertPatient(s.db, {
      number: '3456789',
      first: 'مریم',
      last: 'نمونه‌زاده',
      key: 'مریمنمونهزاده',
      mobile: '+989120000011',
      nid: NATIONAL_CODES.valid,
    })
    await insertPatient(s.db, {
      number: '4567890',
      first: 'بایگانی',
      last: 'نمونه',
      key: 'بایگانینمونه',
      mobile: '+989120000013',
      archived: true,
    })
    return { s, id }
  }

  it('R62: found by Persian digits, the +98 form, the number, the national code and the loose name', async () => {
    const { s, id } = await seeded()
    for (const q of [
      '۰۹۱۲۰۰۰۰۰۱۱',
      '+98 912 000 0011',
      '۳۴۵ ۶۷۸۹',
      NATIONAL_CODES.valid,
      '\u0645\u0631\u064A\u0645',
      'نمونه زاده',
    ]) {
      const res = await s.post('/staff/find/', { q })
      expect(res.statusCode, q).toBe(200)
      expect(
        staffVm(s.calls, 'staff.find').patients?.map((p) => p.id),
        q,
      ).toEqual([id])
    }
  })

  it('R62: archived records only with archived=on, and marked', async () => {
    const { s } = await seeded()
    await s.post('/staff/find/', { q: 'بایگانی' })
    expect(staffVm(s.calls, 'staff.find').patients).toEqual([])
    await s.post('/staff/find/', { q: 'بایگانی', archived: 'on' })
    const found = staffVm(s.calls, 'staff.find')
    expect(found.archived).toBe(true)
    expect(found.patients?.map((p) => p.archived)).toEqual([true])
  })

  it('R62: no search term in any address or log line', async () => {
    const { s } = await seeded()
    const terms = ['09120000011', NATIONAL_CODES.valid, '3456789', 'نمونه زاده']
    for (const q of terms) {
      const res = await s.post('/staff/find/', { q })
      expect(res.headers.location).toBeUndefined()
    }
    const log = s.logs.join('\n')
    for (const q of [...terms, '9120000011', 'مریم']) expect(log, q).not.toContain(q)
  })
})

describe('cr-8-T10: details and verify (P9, P14, BA-52)', () => {
  it('every GET of the details page is audited `open`; an unknown record is 404', async () => {
    const s = await portalAs(d1(), 'doctor')
    const id = await insertPatient(s.db, {
      number: '5678901',
      first: 'Sample',
      last: 'Open',
      key: 'sampleopen',
    })
    expect((await s.get(`/staff/patients/${String(id)}/`)).headers.location).toBe(
      `/staff/patients/${String(id)}/details/`,
    )
    const page = await s.get(`/en/staff/patients/${String(id)}/details/`)
    expect(page.statusCode).toBe(200)
    const record = vm(s.calls, 'staffPortal.record')
    expect(record.patient).toMatchObject({ id, number: '5678901', archived: false })
    expect(record.body.section).toBe('details')
    expect(record.chrome.lang).toBe('en')
    if (record.body.section === 'details') expect(record.body.canEdit).toBe(false)
    expect(await rows(s.db, "SELECT actor, patient_id FROM audit WHERE action = 'open'")).toEqual([
      { actor: s.loginId, patient_id: id },
    ])
    expect((await s.get('/staff/patients/999999/details/')).statusCode).toBe(404)
    expect((await s.get('/staff/patients/0/details/')).statusCode).toBe(404)
  })

  it('R60: an assistant saves details; the audit line names the fields, never the values', async () => {
    const s = await portalAs(d1(), 'assistant')
    const id = await insertPatient(s.db, {
      number: '6789012',
      first: 'Sample',
      last: 'Edit',
      key: 'sampleedit',
      email: 'edit.sample@example.com',
    })
    const res = await s.post(`/staff/patients/${String(id)}/details/`, {
      first: 'Sample',
      last: 'Edited',
      email: 'edit.sample@example.com',
      tel: '0912 000 0021',
    })
    expect(res.statusCode).toBe(303)
    expect(await row(s.db, 'SELECT last_name, mobile FROM patient')).toEqual({
      last_name: 'Edited',
      mobile: '+989120000021',
    })
    const line = await row<{ fields: string }>(
      s.db,
      "SELECT fields FROM audit WHERE action = 'patient_edit'",
    )
    expect(line?.fields.split(',').sort()).toEqual(['last', 'tel'])
    expect(JSON.stringify(await rows(s.db, 'SELECT * FROM audit'))).not.toContain('9120000021')
    // A doctor may not change details (P8: 403, nothing saved).
    const doctor = await portalAs(d1(), 'doctor', s)
    expect(
      (
        await doctor.post(`/staff/patients/${String(id)}/details/`, {
          first: 'X',
          last: 'Y',
          email: 'x@example.com',
        })
      ).statusCode,
    ).toBe(403)
  })

  it('BA-52: verify sets verified and clears the possible-duplicate mark', async () => {
    const s = await portalAs(d1(), 'assistant')
    const id = await insertPatient(s.db, {
      number: '7890123',
      first: 'Sample',
      last: 'Duplicate',
      key: 'sampleduplicate',
      duplicate: true,
    })
    expect((await s.post(`/staff/patients/${String(id)}/details/verify/`)).statusCode).toBe(303)
    expect(await row(s.db, 'SELECT verified, possible_duplicate FROM patient')).toEqual({
      verified: 1,
      possible_duplicate: 0,
    })
    expect((await s.get(`/staff/patients/${String(id)}/details/verify/`)).statusCode).toBe(303)
  })
})

describe('cr-11-T82: a new record started from what was typed (BA-126)', () => {
  const START = { start: 'on' }
  const values = (s: Awaited<ReturnType<typeof portalAs>>) =>
    vm(s.calls, 'staffPortal.newPatient').form

  it('a name splits at its last space, one word is the last name, a phone goes to the phone; nothing is saved', async () => {
    const s = await portalAs(d1(), 'assistant')
    for (const [q, expected] of [
      ['سارا نمونه فر', { first: 'سارا نمونه', last: 'فر' }],
      ['Sample', { first: '', last: 'Sample' }],
      ['۰۹۱۲ ۰۰۰ ۰۰۵۱', { tel: '0912 000 0051' }],
      ['1234567', {}],
      ['sample@example.com', {}],
      ['', {}],
    ] as const) {
      const res = await s.post('/staff/patients/new/', { ...START, q })
      expect(res.statusCode, q).toBe(200)
      expect(values(s), q).toMatchObject({ errors: [], problem: null, values: expected })
      expect(Object.keys(values(s).values), q).toEqual(Object.keys(expected))
    }
    expect(await count(s.db, 'patient')).toBe(0)
    expect(await rows(s.db, "SELECT action FROM audit WHERE action <> 'sign_in'")).toEqual([])
    expect(JSON.stringify(s.logs)).not.toContain('Sample')
  })

  it('at the desk it goes over what the booking gives; a doctor is refused', async () => {
    const s = await portalAs(d1(), 'assistant')
    const id = await insertBooking(s.db, bookingRow(tehran('2026-12-14T16:00'), {}))
    const path = `/staff/bookings/${String(id)}/new-patient/`
    expect((await s.post(path, { ...START, q: 'Typed Sample' })).statusCode).toBe(200)
    expect(values(s).values).toMatchObject({
      first: 'Typed',
      last: 'Sample',
      login: 'new',
      tel: expect.any(String) as string,
    })
    expect(await count(s.db, 'patient')).toBe(0)
    const doctor = await portalAs(d1(), 'doctor', s)
    for (const target of [path, '/staff/patients/new/']) {
      expect((await doctor.post(target, { ...START, q: 'Sample' })).statusCode).toBe(403)
    }
  })
})
