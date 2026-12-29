// cr-11-T14: names, phone codes and email on the staff's booking, correction and request forms,
// sent straight to the Worker's handlers. Test data only.
import { PHONES, SLOT } from '@clinic/shared/fixtures'
import { describe, expect, it } from 'vitest'
import { count, row, run } from './helpers/forms.js'
import { addRequest, staffTest, staffVm, type StaffTest } from './helpers/staff.js'
import { useLocalD1 } from './helpers/worker.js'

const d1 = useLocalD1()

const NAME = { first: 'علی', last: 'رضایی', first_en: 'Ali', last_en: 'Rezaei' }
const IRAN = { tel: '0912 000 0011', tel_country: 'IR', tel_cc: '98', tel_was: 'IR' }
const FORM = { slot: SLOT, child: 'no', reason: 'eyelids', note: '' }

interface Stored {
  id: number
  name: string
  first_name: string
  last_name: string
  first_name_en: string
  last_name_en: string
  name_check: number
  phone: string
  phone_cc: string | null
  email: string | null
}
const booking = (s: StaffTest) =>
  row<Stored>(s.db, 'SELECT * FROM booking ORDER BY id DESC LIMIT 1')

/** A request as the public form of cr-11 stores it. */
async function splitRequest(s: StaffTest, whom = 'doctor'): Promise<number> {
  const id = await addRequest(s.db, {
    name: 'علی رضایی نژاد',
    phone: PHONES.mobile,
  })
  await run(
    s.db,
    `UPDATE request SET first_name = 'علی', last_name = 'رضایی نژاد', first_name_en = 'Ali',
       last_name_en = 'Rezaei', email = 'sample@example.com', whom = '${whom}'
     WHERE id = ${String(id)}`,
  )
  return id
}

describe('cr-11-T14: the staff booking form', () => {
  it('BA-91: a new body stores the split name and the code; an old body keeps the old rule', async () => {
    const s = await staffTest(d1())
    const res = await s.post('/staff/bookings/', { ...FORM, ...NAME, ...IRAN })
    expect(res.statusCode).toBe(303)
    expect(await booking(s)).toMatchObject({
      name: 'علی رضایی',
      first_name: 'علی',
      last_name: 'رضایی',
      first_name_en: 'Ali',
      last_name_en: 'Rezaei',
      phone: PHONES.mobile,
      phone_cc: '98',
    })
    const old = { ...FORM, slot: '2026-12-14T16:00', name: 'سارا نمونه', tel: '+968 9000 0011' }
    expect((await s.post('/staff/bookings/', old)).statusCode).toBe(303)
    expect(await booking(s)).toMatchObject({
      name: 'سارا نمونه',
      first_name: '',
      last_name: '',
      phone_cc: '968',
    })
  })

  it('BA-91, BA-95: a refused name or number is named beside its field and nothing is booked', async () => {
    const s = await staffTest(d1())
    const res = await s.post('/staff/bookings/', {
      ...FORM,
      ...NAME,
      ...IRAN,
      first: 'Ali2',
      tel_cc: '999',
      tel_country: 'other',
    })
    expect(res.statusCode).toBe(422)
    expect(staffVm(s.calls, 'staff.bookingForm').form.errors).toEqual(
      expect.arrayContaining([
        { field: 'first', code: 'chars' },
        { field: 'tel_cc', code: 'invalid' },
      ]),
    )
    expect(await count(s.db, 'booking')).toBe(0)
  })

  it.each(['the new page', 'the page from before cr-11'])(
    'a request turned into a booking carries names, code and email (%s)',
    async (page) => {
      const s = await staffTest(d1())
      const id = await splitRequest(s)
      expect((await s.get(`/staff/requests/${String(id)}/book/`)).statusCode).toBe(200)
      const values = staffVm(s.calls, 'staff.bookingForm').form.values
      expect(values).toMatchObject({
        name: 'علی رضایی نژاد',
        first: 'علی',
        last: 'رضایی نژاد',
        first_en: 'Ali',
        last_en: 'Rezaei',
        tel: PHONES.mobile,
      })
      const sent =
        page === 'the new page'
          ? { first: 'علی', last: 'رضایی نژاد', first_en: 'Ali', last_en: 'Rezaei' }
          : { name: 'علی رضایی نژاد' }
      const res = await s.post('/staff/bookings/', {
        ...FORM,
        ...sent,
        tel: PHONES.mobile,
        request_id: String(id),
      })
      expect(res.statusCode).toBe(303)
      expect(await booking(s)).toMatchObject({
        first_name: 'علی',
        last_name: 'رضایی نژاد',
        first_name_en: 'Ali',
        phone_cc: '98',
        email: 'sample@example.com',
      })
    },
  )

  it('a request for the optometrist opens on their times', async () => {
    const s = await staffTest(d1())
    await run(
      s.db,
      "INSERT INTO doctor (id, title, active, created_at) VALUES (2, 'optometrist', 1, 0)",
    )
    await run(
      s.db,
      `INSERT INTO doctor_hours (doctor_id, weekday, opens, closes, slot_minutes)
       VALUES (2, 'mon', '10:00', '11:00', 30)`,
    )
    const id = await splitRequest(s, 'optometrist')
    await s.get(`/staff/requests/${String(id)}/book/`)
    const vm = staffVm(s.calls, 'staff.bookingForm')
    expect(vm.doctor?.id).toBe(2)
    expect(vm.form.values.doctor).toBe('2')
    await s.get('/staff/requests/')
    expect(staffVm(s.calls, 'staff.requests').items[0]).toMatchObject({
      whom: 'optometrist',
      person: { first: 'علی', last: 'رضایی نژاد', firstEn: 'Ali', lastEn: 'Rezaei' },
      phoneCc: '98',
      nameCheck: false,
      email: 'sample@example.com',
    })
  })
})

describe('cr-11-T14: correcting a booking or a request', () => {
  it('a row the old Worker wrote is shown with its name and number; saving it splits and clears "check the name"', async () => {
    const s = await staffTest(d1())
    const id = await addRequest(s.db, { name: 'سارا نمونه', phone: PHONES.mobile })
    await run(s.db, `UPDATE request SET name_check = 1 WHERE id = ${String(id)}`)
    await s.get(`/staff/requests/${String(id)}/edit/`)
    const vm = staffVm(s.calls, 'staff.edit')
    expect(vm.form.values).toMatchObject({ name: 'سارا نمونه', first: 'سارا', last: 'نمونه' })
    if (vm.target.kind !== 'request') throw new Error('not a request')
    expect(vm.target.request).toMatchObject({
      name: 'سارا نمونه',
      phone: PHONES.mobile,
      phoneCc: '98',
      nameCheck: true,
      whom: 'doctor',
    })
    expect(vm.target.request.person).toBeUndefined()

    const res = await s.post(`/staff/requests/${String(id)}/edit/`, { ...NAME, ...IRAN, note: '' })
    expect(res.statusCode).toBe(303)
    expect(await row<Stored>(s.db, `SELECT * FROM request WHERE id = ${String(id)}`)).toMatchObject(
      {
        name: 'علی رضایی',
        first_name: 'علی',
        last_name_en: 'Rezaei',
        name_check: 0,
        phone_cc: '98',
      },
    )
  })

  it('a booking: a new body writes the pair; an old body keeps the split only while the name stands', async () => {
    const s = await staffTest(d1())
    await s.post('/staff/bookings/', { ...FORM, ...NAME, ...IRAN })
    const id = (await booking(s))?.id ?? 0
    await run(s.db, `UPDATE booking SET name_check = 1 WHERE id = ${String(id)}`)
    const url = `/staff/bookings/${String(id)}/edit/`
    const old = { name: 'علی رضایی', tel: PHONES.foreign, child: 'no', note: '' }
    expect((await s.post(url, old)).statusCode).toBe(303)
    expect(await booking(s)).toMatchObject({
      first_name: 'علی',
      name_check: 0,
      phone: PHONES.foreign,
      phone_cc: '968',
    })
    expect((await s.post(url, { ...old, name: 'سارا نمونه' })).statusCode).toBe(303)
    expect(await booking(s)).toMatchObject({
      name: 'سارا نمونه',
      first_name: '',
      last_name: '',
      first_name_en: '',
    })
    const pair = { first: 'سارا', last: 'نمونه', ...IRAN, child: 'no', note: '' }
    expect((await s.post(url, pair)).statusCode).toBe(303)
    expect(await booking(s)).toMatchObject({ first_name: 'سارا', last_name: 'نمونه' })
  })
})
