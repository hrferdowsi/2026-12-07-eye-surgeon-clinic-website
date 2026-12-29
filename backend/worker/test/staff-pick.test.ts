// cr-11-T80: the phone visit takes a chosen patient (openapi.yaml Q16, StaffBookingForm; R106,
// BA-125, BA-126). Test data only.
import { PHONES, SLOT } from '@clinic/shared/fixtures'
import type { StaffBookingFormVM } from '@clinic/shared/core'
import { describe, expect, it } from 'vitest'
import { count, row, rows, run } from './helpers/forms.js'
import { insertPatient, portalAs } from './helpers/portal.js'
import { useLocalD1 } from './helpers/worker.js'

const d1 = useLocalD1()

const FORM = { slot: SLOT, child: 'no', reason: 'eyelids', note: 'keep me' }
const TYPED = { first: 'نگار', last: 'نمونه', tel: PHONES.landlineLocal }
const PATH = '/staff/bookings/'

type Signed = Awaited<ReturnType<typeof portalAs>>

const form = (t: Signed): StaffBookingFormVM => {
  const found = t.calls.filter((c) => c.name === 'staff.bookingForm').at(-1)
  if (found === undefined) throw new Error('no booking form')
  return found.vm as StaffBookingFormVM
}

async function setUp() {
  const s = await portalAs(d1(), 'assistant')
  const patient = await insertPatient(s.db, {
    number: '3900011',
    first: 'سارا',
    last: 'نمونه',
    key: 'سارانمونه',
    mobile: '+989120000041',
  })
  return { s, patient }
}

const opened = (s: Signed) =>
  rows(s.db, "SELECT patient_id FROM audit WHERE action = 'open' ORDER BY id")

describe('cr-11-T80: a phone visit for a chosen patient (BA-125)', () => {
  it('find lists the rows with four digits, chooses nobody, stores nothing and keeps what was typed', async () => {
    const { s, patient } = await setUp()
    const res = await s.post(PATH, { ...FORM, patient_q: 'سارا', find: 'patient' })
    expect(res.statusCode).toBe(200)
    expect(form(s)).toMatchObject({
      patient: null,
      pick: { q: 'سارا', chosen: null, more: false },
      form: { errors: [], problem: null, values: { note: 'keep me', reason: 'eyelids' } },
    })
    expect(form(s).pick?.results).toEqual([
      expect.objectContaining({ id: patient, number: '3900011', telEnd: '0041' }),
    ])
    expect(JSON.stringify(form(s))).not.toContain('9120000041')
    expect(await count(s.db, 'booking')).toBe(0)
    expect(await opened(s)).toEqual([])
  })

  it('text typed and nobody chosen is 422 `choose` with the rows and the rest kept', async () => {
    const { s } = await setUp()
    const res = await s.post(PATH, { ...FORM, ...TYPED, patient_q: 'سارا' })
    expect(res.statusCode).toBe(422)
    expect(form(s).form.errors).toEqual([{ field: 'patient', code: 'choose' }])
    const { first, last } = TYPED
    expect(form(s).form.values).toMatchObject({ first, last, note: 'keep me' })
    expect(form(s).pick?.results).toHaveLength(1)
    expect(await count(s.db, 'booking')).toBe(0)
  })

  it('an unknown, archived, merged or deleted record is refused, sent or picked', async () => {
    const { s } = await setUp()
    const make = (number: string, column: string, value: string) =>
      insertPatient(s.db, { number, first: 'A', last: 'B', key: 'ab' }).then(async (id) => {
        await run(s.db, `UPDATE patient SET ${column} = ${value} WHERE id = ${String(id)}`)
        return String(id)
      })
    const bad = [
      '999999',
      'abc',
      await make('3900012', 'archived_at', '1'),
      await make('3900013', 'merged_into', '1'),
      await make('3900014', 'deleted_at', '1'),
    ]
    for (const patient of bad) {
      for (const more of [{}, { pick: 'patient' }]) {
        const res = await s.post(PATH, { ...FORM, ...TYPED, patient, ...more })
        expect(res.statusCode, patient).toBe(422)
        expect(form(s).form.errors).toContainEqual({ field: 'patient', code: 'invalid' })
      }
    }
    expect(await count(s.db, 'booking')).toBe(0)
    expect(await opened(s)).toEqual([])
  })

  it('pick fills the name and phone from the record with one audit line; the visit takes them and is linked', async () => {
    const { s, patient } = await setUp()
    const picked = await s.post(PATH, {
      ...FORM,
      ...TYPED,
      patient: String(patient),
      pick: 'patient',
    })
    expect(picked.statusCode).toBe(200)
    expect(form(s)).toMatchObject({
      patient: { id: patient },
      pick: { chosen: { id: patient }, results: null },
      form: { values: { first: 'سارا', last: 'نمونه', tel: '+989120000041' } },
    })
    expect(await count(s.db, 'booking')).toBe(0)
    expect(await opened(s)).toEqual([{ patient_id: patient }])

    // What was sent beside the record is ignored.
    const res = await s.post(PATH, { ...FORM, ...TYPED, patient: String(patient) })
    expect(res.statusCode).toBe(303)
    expect(await row(s.db, 'SELECT patient_id, first_name, phone FROM booking')).toEqual({
      patient_id: patient,
      first_name: 'سارا',
      phone: '+989120000041',
    })
  })

  it('clear drops the choice and puts a typed name into empty name fields; a visit with no patient works as before', async () => {
    const { s, patient } = await setUp()
    const clear = { ...FORM, patient: String(patient), patient_q: 'علی رضایی', clear: 'patient' }
    expect((await s.post(PATH, clear)).statusCode).toBe(200)
    expect(form(s)).toMatchObject({
      patient: null,
      pick: { q: '', chosen: null, results: null },
      form: { values: { first: 'علی', last: 'رضایی' } },
    })
    expect(form(s).form.values).not.toHaveProperty('patient')
    await s.post(PATH, { ...clear, first: 'نگار', last: '' })
    expect(form(s).form.values).toMatchObject({ first: 'نگار' })
    expect(await count(s.db, 'booking')).toBe(0)

    expect((await s.post(PATH, { ...FORM, ...TYPED, patient: '', patient_q: '' })).statusCode).toBe(
      303,
    )
    expect(await row(s.db, 'SELECT patient_id FROM booking')).toEqual({ patient_id: null })
  })

  it('find has the plain search’s limit, not the look-up’s', async () => {
    const { s } = await setUp()
    const find = { ...FORM, patient_q: 'سارا', find: 'patient' }
    for (let i = 0; i < 30; i += 1) expect((await s.post(PATH, find)).statusCode).toBe(200)
    expect((await s.post(PATH, find)).statusCode).toBe(429)
    expect(form(s)).toMatchObject({
      pick: { results: null },
      form: { problem: 'search_limited', values: { note: 'keep me' } },
    })
  })
})
