// Bugs cr-11-sit5-accessibility-2 (openapi P1 "Languages": every redirect keeps the prefix) and the
// server's part of cr-11-sit5-accessibility-1 (a staff cancel says nothing). Test data only.
import { describe, expect, it } from 'vitest'
import { portalAs } from './helpers/portal.js'
import { bookingRow } from './helpers/rows.js'
import { addRequest, insertBooking, staffVm, tehran } from './helpers/staff.js'
import { useLocalD1 } from './helpers/worker.js'

const d1 = useLocalD1()
const DAY = '2026-12-14'
const signed = () => portalAs(d1(), 'assistant')
const NAME = { first: 'Sample', last: 'Person', tel: '09120000011', note: '' }

describe('bug cr-11-sit5-accessibility-2: correct and delete keep the language', () => {
  it.each(['', '/en'])('a booking (prefix "%s")', async (prefix) => {
    const s = await signed()
    const id = await insertBooking(s.db, bookingRow(tehran(`${DAY}T16:00`)))
    const at = (act: string) => `${prefix}/staff/bookings/${String(id)}/${act}/`
    const saved = await s.post(at('edit'), { ...NAME, child: 'no' })
    expect(saved.statusCode).toBe(303)
    expect(saved.headers.location).toBe(`${prefix}/staff/day/${DAY}/`)
    const gone = await s.post(at('delete'), {})
    expect(gone.statusCode).toBe(303)
    expect(gone.headers.location).toBe(`${prefix}/staff/day/${DAY}/`)
  })

  it.each(['', '/en'])('a request (prefix "%s")', async (prefix) => {
    const s = await signed()
    const id = await addRequest(s.db)
    const res = await s.post(`${prefix}/staff/requests/${String(id)}/delete/`, {})
    expect(res.statusCode).toBe(303)
    expect(res.headers.location).toBe(`${prefix}/staff/requests/`)
  })
})

describe('bug cr-11-sit5-accessibility-1: after a staff cancel', () => {
  it.each(['', '/en'])('the day list says so once (prefix "%s")', async (prefix) => {
    const s = await signed()
    const id = await insertBooking(s.db, bookingRow(tehran(`${DAY}T16:00`)))
    const cancel = `${prefix}/staff/bookings/${String(id)}/cancel/`
    const res = await s.post(cancel, { free: 'open' })
    expect(res.statusCode).toBe(303)
    const day = String(res.headers.location)
    expect(day).toBe(`${prefix}/staff/day/${DAY}/`)
    await s.get(day)
    expect(staffVm(s.calls, 'staff.day').chrome.notice).toBe('cancelled')
    // A second send cancels nothing and says nothing.
    await s.post(cancel, { free: 'open' })
    await s.get(day)
    expect(staffVm(s.calls, 'staff.day').chrome.notice).toBeNull()
  })
})
