// B10: the request list, the promise day, marks, and bookings taken by phone (R31, R32, R34).
import { BODIES, FIXED_NOW, NAMES, PHONES, SLOT, testConfig } from '@clinic/shared/fixtures'
import { describe, expect, it } from 'vitest'
import { insertBooking, insertClosure, type Db } from '../src/db/index.js'
import { seconds } from '../src/diary/index.js'
import { count, post } from './helpers/forms.js'
import { dayTimes } from './helpers/hours.js'
import { bookingRow } from './helpers/rows.js'
import { staffTest, staffVm } from './helpers/staff.js'
import { addRequest, tehran } from './helpers/staff-data.js'

const config = testConfig('sample')
const SLOT_START = tehran(SLOT)
const staffBody = (over: Record<string, string> = {}) => ({
  slot: SLOT,
  name: NAMES.fa2,
  tel: PHONES.landlineLocal,
  child: 'no',
  reason: 'orbit',
  note: '',
  ...over,
})

function closeDay(db: Db, date: string): void {
  insertClosure(db, {
    starts_at: tehran(`${date}T00:00`),
    ends_at: tehran(`${date}T00:00`) + 86_400,
    note: '',
    created_by: null,
    created_at: seconds(FIXED_NOW),
  })
}

describe('staff requests (R31, R32)', () => {
  it('R31: a request that arrives on a Monday at any hour is promised Saturday, or a later day when Wednesday or Saturday is closed in full', async () => {
    const early = { created_at: tehran('2026-12-14T00:01') }
    const late = { created_at: tehran('2026-12-14T23:59') }
    const promised = async (close: string[], hours = false) => {
      const s = await staffTest()
      const a = addRequest(s.db, early)
      const b = addRequest(s.db, late)
      for (const d of close) {
        if (hours) {
          insertClosure(s.db, {
            starts_at: tehran(`${d}T16:00`),
            ends_at: tehran(`${d}T17:00`),
            note: '',
            created_by: null,
            created_at: seconds(FIXED_NOW),
          })
        } else closeDay(s.db, d)
      }
      expect((await s.get('/staff/requests/')).statusCode).toBe(200)
      const items = staffVm(s.calls, 'staff.requests').items
      return [a, b].map((id) => items.find((i) => i.id === id)?.promiseDay)
    }
    expect(await promised([])).toEqual(['2026-12-19', '2026-12-19'])
    expect(await promised(['2026-12-16'])).toEqual(['2026-12-21', '2026-12-21'])
    expect(await promised(['2026-12-19'])).toEqual(['2026-12-21', '2026-12-21'])
    // A day closed for some hours only still counts.
    expect(await promised(['2026-12-16'], true)).toEqual(['2026-12-19', '2026-12-19'])
  })

  it('R31: a request from abroad has no promise day and carries its country and way to be reached', async () => {
    const s = await staffTest()
    addRequest(s.db, {
      kind: 'abroad',
      phone: PHONES.foreign2,
      country: 'OM',
      reach_by: 'whatsapp',
      preferred_days: '',
      lang: 'en',
    })
    addRequest(s.db, {
      kind: 'abroad',
      phone: PHONES.foreign,
      country: 'other',
      country_other: 'Sample Land',
      preferred_days: '',
    })
    await s.get('/staff/requests/')
    const items = staffVm(s.calls, 'staff.requests').items
    expect(items.map((i) => [i.abroad, i.promiseDay, i.country, i.via])).toEqual([
      [true, null, { code: 'OM' }, 'whatsapp'],
      [true, null, { other: 'Sample Land' }, 'call'],
    ])
  })

  it('the list shows 50 a page: new oldest first, then called, then closed newest first; a page past the end is 404', async () => {
    const s = await staffTest()
    const base = tehran('2026-12-01T09:00')
    const made: { id: number; status: string; at: number }[] = []
    for (let i = 0; i < 120; i++) {
      const status = (['new', 'called', 'closed'] as const)[i % 3] ?? 'new'
      const at = base + i * 3600
      const id = addRequest(s.db, { created_at: at, phone: null, email: `p${String(i)}@x.test` })
      s.db
        .prepare('UPDATE request SET status = ?, closed_at = ? WHERE id = ?')
        .run(status, status === 'closed' ? at + 60 : null, id)
      made.push({ id, status, at })
    }
    const expected = [
      ...made.filter((m) => m.status === 'new').sort((a, b) => a.at - b.at),
      ...made.filter((m) => m.status === 'called').sort((a, b) => b.at - a.at),
      ...made.filter((m) => m.status === 'closed').sort((a, b) => b.at - a.at),
    ].map((m) => m.id)
    const seen: number[] = []
    for (const n of [1, 2, 3]) {
      const res = await s.get(n === 1 ? '/staff/requests/' : `/staff/requests/page/${String(n)}/`)
      expect(res.statusCode).toBe(200)
      const vm = staffVm(s.calls, 'staff.requests')
      expect(vm).toMatchObject({ page: n, pages: 3, total: 120 })
      expect(vm.items).toHaveLength(n === 3 ? 20 : 50)
      seen.push(...vm.items.map((i) => i.id))
    }
    expect(seen).toEqual(expected)
    expect(staffVm(s.calls, 'staff.requests').chrome.newRequests).toBe(40)
    for (const bad of ['4', '0', '01', 'x']) {
      expect((await s.get(`/staff/requests/page/${bad}/`)).statusCode, bad).toBe(404)
    }
  })

  it('an empty list is one page; page 2 is 404', async () => {
    const s = await staffTest()
    await s.get('/staff/requests/page/1/')
    expect(staffVm(s.calls, 'staff.requests')).toMatchObject({
      page: 1,
      pages: 1,
      total: 0,
      items: [],
    })
    expect((await s.get('/staff/requests/page/2/')).statusCode).toBe(404)
  })

  it('R32: marking called or closed is idempotent; closed_at is set once; a closed request stays closed', async () => {
    const s = await staffTest()
    const id = addRequest(s.db)
    const row = () => s.db.prepare('SELECT status, closed_at FROM request').get()
    const res = await s.post(`/staff/requests/${String(id)}/called/`)
    expect(res.statusCode).toBe(303)
    expect(res.headers.location).toBe('/staff/requests/')
    expect(row()).toEqual({ status: 'called', closed_at: null })
    expect((await s.post(`/staff/requests/${String(id)}/called/`)).statusCode).toBe(303)
    expect((await s.post(`/staff/requests/${String(id)}/closed/`)).statusCode).toBe(303)
    const closedAt = seconds(FIXED_NOW)
    expect(row()).toEqual({ status: 'closed', closed_at: closedAt })
    s.setNow(Date.parse(FIXED_NOW) + 3_600_000)
    await s.post(`/staff/requests/${String(id)}/closed/`)
    await s.post(`/staff/requests/${String(id)}/called/`)
    expect(row()).toEqual({ status: 'closed', closed_at: closedAt })
    await s.get('/staff/requests/')
    expect(staffVm(s.calls, 'staff.requests').items[0]?.promiseDay).toBeNull()
    expect((await s.post('/staff/requests/999/closed/')).statusCode).toBe(404)
    expect((await s.post(`/staff/requests/${String(id)}/answered/`)).statusCode).toBe(404)
    expect((await s.get(`/staff/requests/${String(id)}/called/`)).headers.location).toBe(
      '/staff/requests/',
    )
  })
})

describe('staff bookings taken by phone (R34, criterion 7)', () => {
  it('R34: the form from a free row has the time set; a taken or closed time shows that day; anything else is 404', async () => {
    const s = await staffTest()
    expect((await s.get('/staff/bookings/new/2026-12-14/1615/')).statusCode).toBe(200)
    expect(staffVm(s.calls, 'staff.bookingForm')).toMatchObject({
      fixedSlot: { value: SLOT, state: 'free' },
      choices: [],
      requestId: null,
      form: { problem: null },
    })
    insertBooking(s.db, bookingRow(SLOT_START))
    expect((await s.get('/staff/bookings/new/2026-12-14/1615/')).statusCode).toBe(200)
    const taken = staffVm(s.calls, 'staff.bookingForm')
    expect(taken).toMatchObject({ fixedSlot: null, form: { problem: 'taken' } })
    expect(taken.choices.map((d) => d.date)).toEqual(['2026-12-14'])
    expect(taken.choices[0]?.slots).toHaveLength(dayTimes(config).length - 1)
    expect(taken.choices[0]?.slots.map((x) => x.value)).not.toContain(SLOT)
    for (const bad of [
      '2026-12-14/1610', // not a grid time
      '2026-12-15/1600', // not an office day
      '2026-12-07/1600', // past
      '2027-02-01/1600', // beyond 45 days
      '2026-02-30/1600',
      '2026-12-14/2960',
      '2026-12-14/16:15',
    ]) {
      expect((await s.get(`/staff/bookings/new/${bad}/`)).statusCode, bad).toBe(404)
    }
  })

  it('R34: a staff booking takes its time as a web booking does; a patient POST for it then answers 409', async () => {
    const s = await staffTest()
    const res = await s.post('/staff/bookings/', staffBody({ child: 'yes', age: '۳' }))
    expect(res.statusCode).toBe(303)
    expect(res.headers.location).toBe('/staff/day/2026-12-14/')
    expect(
      s.db.prepare('SELECT starts_at, source, phone, is_child, age, lang FROM booking').get(),
    ).toEqual({
      starts_at: SLOT_START,
      source: 'staff',
      phone: PHONES.landline,
      is_child: 1,
      age: 3,
      lang: 'fa',
    })
    expect((await post(s.app, '/booking/', BODIES.booking)).statusCode).toBe(409)
    expect(count(s.db, 'booking')).toBe(1)
  })

  it('R34: the 2-hour rule and the per-number limit do not apply; the past and closed times do', async () => {
    const s = await staffTest()
    s.setNow(Date.parse('2026-12-12T11:00:00Z')) // 14:30 Tehran
    const soon = '2026-12-12T16:00'
    expect((await post(s.app, '/booking/', { ...BODIES.booking, slot: soon })).statusCode).toBe(409)
    expect((await s.post('/staff/bookings/', staffBody({ slot: soon }))).statusCode).toBe(303)
    for (const slot of ['2026-12-12T16:15', '2026-12-12T16:30']) {
      expect((await s.post('/staff/bookings/', staffBody({ slot }))).statusCode).toBe(303)
    }
    s.setNow(Date.parse('2026-12-12T13:00:00Z')) // 16:30 Tehran
    expect(
      (await s.post('/staff/bookings/', staffBody({ slot: '2026-12-12T16:15' }))).statusCode,
    ).toBe(409)
    expect(
      (await s.post('/staff/bookings/', staffBody({ slot: '2026-12-12T16:20' }))).statusCode,
    ).toBe(409)
  })

  it('R34: made from a request, the request is closed and points to the booking in the same transaction', async () => {
    const s = await staffTest()
    const id = addRequest(s.db, { lang: 'en', phone: PHONES.mobile3, reason: 'eyelids', note: 'n' })
    expect((await s.get(`/staff/requests/${String(id)}/book/`)).statusCode).toBe(200)
    const vm = staffVm(s.calls, 'staff.bookingForm')
    expect(vm).toMatchObject({
      fixedSlot: null,
      requestId: id,
      form: { values: { name: NAMES.fa2, tel: PHONES.mobile3, reason: 'eyelids', note: 'n' } },
    })
    expect(vm.choices.length).toBeGreaterThan(10)
    expect((await s.get('/staff/requests/999/book/')).statusCode).toBe(404)

    const res = await s.post('/staff/bookings/', staffBody({ request_id: String(id) }))
    expect(res.statusCode).toBe(303)
    const booking = s.db
      .prepare<[], { id: number; lang: string }>('SELECT id, lang FROM booking')
      .get()
    expect(booking?.lang).toBe('en')
    expect(s.db.prepare('SELECT status, closed_at, booking_id FROM request').get()).toEqual({
      status: 'closed',
      closed_at: seconds(FIXED_NOW),
      booking_id: booking?.id,
    })
    expect(
      (await s.post('/staff/bookings/', staffBody({ request_id: '999', slot: '2026-12-14T16:30' })))
        .statusCode,
    ).toBe(404)
    expect(count(s.db, 'booking')).toBe(1)
  })

  it('R34: a time taken meanwhile answers 409 with the entries kept and the free times of that day; field errors answer 422', async () => {
    const s = await staffTest()
    const id = addRequest(s.db)
    insertBooking(s.db, bookingRow(SLOT_START))
    const res = await s.post(
      '/staff/bookings/',
      staffBody({ note: 'kept', request_id: String(id) }),
    )
    expect(res.statusCode).toBe(409)
    const vm = staffVm(s.calls, 'staff.bookingForm')
    expect(vm).toMatchObject({
      fixedSlot: null,
      requestId: id,
      form: { problem: 'taken', values: { name: NAMES.fa2, note: 'kept', slot: SLOT } },
    })
    expect(vm.choices.map((d) => d.date)).toEqual(['2026-12-14'])
    expect(s.db.prepare('SELECT status FROM request').get()).toEqual({ status: 'new' })
    expect(count(s.db, 'booking')).toBe(1)

    const bad = await s.post(
      '/staff/bookings/',
      staffBody({ slot: '2026-12-14T16:30', name: '', tel: '12' }),
    )
    expect(bad.statusCode).toBe(422)
    const refused = staffVm(s.calls, 'staff.bookingForm')
    expect(refused.form.errors).toEqual([
      { field: 'name', code: 'required' },
      { field: 'tel', code: 'invalid' },
    ])
    expect(refused.fixedSlot?.value).toBe('2026-12-14T16:30')
    const noSlot = await s.post('/staff/bookings/', staffBody({ slot: '' }))
    expect(noSlot.statusCode).toBe(422)
    expect(staffVm(s.calls, 'staff.bookingForm').choices.length).toBeGreaterThan(10)
    expect((await s.get('/staff/bookings/')).headers.location).toBe('/staff/day/')
  })
})
