// cr-11-T172 (BA-166) and bug cr-11-sit6-functional-3-03 (BA-163), through the server: the four
// forms take the server's Tehran day, so a birth date of tomorrow is 422 beside the field and what
// was typed stays; a landline from abroad is stored. FIXED_NOW is 12 December 2026 in Tehran.
// Test data only.
import { describe, expect, it } from 'vitest'
import type { D1Database } from '../src/bindings.js'
import { row } from './helpers/forms.js'
import { insertPatient, link, portalAs, vm } from './helpers/portal.js'
import { useLocalD1, type Rendered } from './helpers/worker.js'

const d1 = useLocalD1()
let numbers = 0

const record = (db: D1Database) => {
  numbers += 1
  return insertPatient(db, {
    number: String(2_140_000 + numbers),
    first: 'Sample',
    last: `Dates`,
    key: `sampledates${String(numbers)}`,
    mobile: '+989120000011',
  })
}

const born = (day: number) => ({ birth_year: '2026', birth_month: '12', birth_day: String(day) })
const TODAY = born(12)
const TOMORROW = born(13)
const GERMAN = {
  landline_country: 'DE',
  landline_cc: '49',
  landline_was: 'DE',
  landline: '030 1234567',
}
const person = { first: 'Sample', last: 'Added', tel: '09120000012', lang: 'en', anyway: 'yes' }

interface Form {
  values: Record<string, string>
  errors: { field: string; code: string }[]
}

const form = (calls: Rendered[], name: 'staffPortal.record') =>
  (vm(calls, name) as unknown as { form: Form }).form

const count = async (db: D1Database, sql: string) =>
  (await row<{ n: number }>(db, `SELECT count(*) AS n FROM ${sql}`))?.n

describe('cr-11-T172, BA-166: no birth date in the future; BA-163: a landline from abroad', () => {
  it('the record’s details', async () => {
    const s = await portalAs(d1(), 'assistant')
    const id = await record(s.db)
    const url = `/en/staff/patients/${String(id)}/details/`
    const body = { first: 'Sample', last: 'Dates', tel: '09120000011' }
    expect((await s.post(url, { ...body, ...TOMORROW })).statusCode).toBe(422)
    const refused = (vm(s.calls, 'staffPortal.record').body as unknown as { form: Form }).form
    expect(refused.errors).toEqual([{ field: 'birth', code: 'invalid' }])
    expect(refused.values).toMatchObject(TOMORROW)
    expect((await s.post(url, { ...body, ...TODAY, ...GERMAN })).statusCode).toBe(303)
    expect(
      await row(s.db, `SELECT birth_date, landline FROM patient WHERE id = ${String(id)}`),
    ).toEqual({ birth_date: '2026-12-12', landline: '+49301234567' })
  })

  it('a new record', async () => {
    const s = await portalAs(d1(), 'assistant')
    const before = await count(s.db, 'patient')
    const res = await s.post('/en/staff/patients/new/', { ...person, ...TOMORROW })
    expect(res.statusCode).toBe(422)
    const refused = form(s.calls, 'staffPortal.newPatient' as 'staffPortal.record')
    expect(refused.errors).toEqual([{ field: 'birth', code: 'invalid' }])
    expect(refused.values).toMatchObject(TOMORROW)
    expect(await count(s.db, 'patient')).toBe(before)
    const saved = await s.post('/en/staff/patients/new/', { ...person, ...TODAY, ...GERMAN })
    expect(saved.statusCode).toBe(303)
    expect(
      await count(s.db, `patient WHERE birth_date = '2026-12-12' AND landline = '+49301234567'`),
    ).toBe(1)
  })

  it('the patient’s change request', async () => {
    const s = await portalAs(d1(), 'patient')
    const id = await record(s.db)
    await link(s.db, s.loginId, id)
    const url = '/en/portal/details/change/'
    expect((await s.post(url, TOMORROW)).statusCode).toBe(422)
    const refused = form(s.calls, 'portal.change' as 'staffPortal.record')
    expect(refused.errors).toEqual([{ field: 'birth', code: 'invalid' }])
    expect(refused.values).toMatchObject(TOMORROW)
    expect((await s.post(url, { ...TODAY, ...GERMAN })).statusCode).toBe(303)
    const request = await row<{ proposed: string }>(
      s.db,
      `SELECT proposed FROM admin_request WHERE patient_id = ${String(id)}`,
    )
    expect(JSON.parse(request?.proposed ?? '[]')).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ field: 'landline', new: '+49301234567' }),
        expect.objectContaining({ new: '2026-12-12' }),
      ]),
    )
  })

  it('a person the patient adds', async () => {
    const s = await portalAs(d1(), 'patient')
    const own = await record(s.db)
    await link(s.db, s.loginId, own)
    const url = '/en/portal/people/new/'
    const body = { first: 'Sample', last: 'Child', rel: 'child' }
    expect((await s.post(url, { ...body, ...TOMORROW })).statusCode).toBe(422)
    const refused = form(s.calls, 'portal.addPerson' as 'staffPortal.record')
    expect(refused.errors).toEqual([{ field: 'birth', code: 'invalid' }])
    expect(refused.values).toMatchObject(TOMORROW)
    expect((await s.post(url, { ...body, ...TODAY })).statusCode).toBe(303)
    expect(await count(s.db, `patient WHERE birth_date = '2026-12-12'`)).toBeGreaterThan(0)
  })
})
