// cr-11-T35: which calendar a new doctor login uses (R56, BA-105). Test data only.
import { describe, expect, it } from 'vitest'
import { rows, run } from './helpers/forms.js'
import { portalAs, vm } from './helpers/portal.js'
import { bookingRow } from './helpers/rows.js'
import { insertBooking, tehran } from './helpers/staff.js'
import { useLocalD1 } from './helpers/worker.js'

const d1 = useLocalD1()

const doctor = {
  role: 'doctor',
  first_fa: 'مینا',
  last_fa: 'نمونه',
  first_en: 'Mina',
  last_en: 'Sample',
  email: 'mina.sample@example.com',
}

describe('cr-11-T35: the calendar question (BA-105)', () => {
  it('shows each calendar’s upcoming bookings; a doctor sent without a choice is refused (422), a direct POST included', async () => {
    const admin = await portalAs(d1(), 'admin')
    await insertBooking(admin.db, bookingRow(tehran('2026-12-14T16:00'), {}))
    await insertBooking(admin.db, bookingRow(tehran('2026-12-14T16:15'), {}))
    await insertBooking(admin.db, bookingRow(tehran('2026-12-07T16:00'), {}))
    await run(admin.db, "UPDATE booking SET status = 'cancelled' WHERE id = 2")
    await admin.get('/staff/admin/users/new/')
    const page = vm(admin.calls, 'admin.newUser')
    expect(page.calendarsWithoutLogin.map((c) => [c.id, c.upcoming])).toEqual([[1, 1]])

    const refused = await admin.post('/staff/admin/users/new/', doctor)
    expect(refused.statusCode).toBe(422)
    expect(vm(admin.calls, 'admin.newUser').form.errors).toEqual([
      { field: 'doctor', code: 'required' },
    ])
    expect(await rows(admin.db, "SELECT id FROM login WHERE role = 'doctor'")).toEqual([])
    // With other faults, both are named at once.
    await admin.post('/staff/admin/users/new/', { ...doctor, email: 'x' })
    expect(vm(admin.calls, 'admin.newUser').form.errors.map((e) => e.field)).toEqual([
      'email',
      'doctor',
    ])
    // An assistant is asked nothing.
    const res = await admin.post('/staff/admin/users/new/', { ...doctor, role: 'assistant' })
    expect(res.statusCode).toBe(200)
  })

  it('a new calendar or the existing one is accepted', async () => {
    const admin = await portalAs(d1(), 'admin')
    const made = await admin.post('/staff/admin/users/new/', { ...doctor, doctor: '1' })
    expect(made.statusCode).toBe(200)
    expect(await rows(admin.db, 'SELECT id FROM doctor WHERE login_id IS NOT NULL')).toEqual([
      { id: 1 },
    ])
  })
})
