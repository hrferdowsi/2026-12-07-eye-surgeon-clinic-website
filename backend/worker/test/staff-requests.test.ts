// Ported from backend/test/staff-requests.test.ts (cr-7-T4): the request list, the promise day,
// marks, and bookings taken by phone (R31, R32, R34), through the Worker on local D1.
import { seconds } from '@clinic/backend/pure'
import { jalaliOf } from '@clinic/shared/core'
import { BODIES, FIXED_NOW, NAMES, PHONES, SLOT, testConfig } from '@clinic/shared/fixtures'
import { describe, expect, it } from 'vitest'
import { dayTimes } from '../../test/helpers/hours.js'
import type { D1Database } from '../src/bindings.js'
import { insertStaffBooking } from '../src/db/index.js'
import { count, post, row, rows } from './helpers/forms.js'
import { bookingRow } from './helpers/rows.js'
import {
  addRequest,
  insertBooking,
  insertClosure,
  signedIn,
  staffTest as staffOn,
  staffVm,
  tehran,
} from './helpers/staff.js'
import { useLocalD1 } from './helpers/worker.js'

const d1 = useLocalD1()
const staffTest = () => staffOn(d1())

const config = testConfig('sample')
const SLOT_START = tehran(SLOT)
const NOW = seconds(FIXED_NOW)
const staffBody = (over: Record<string, string> = {}) => ({
  slot: SLOT,
  name: NAMES.fa2,
  tel: PHONES.landlineLocal,
  child: 'no',
  reason: 'orbit',
  note: '',
  ...over,
})

async function closeDay(db: D1Database, date: string): Promise<void> {
  await insertClosure(db, {
    starts_at: tehran(`${date}T00:00`),
    ends_at: tehran(`${date}T00:00`) + 86_400,
    note: '',
    created_by: null,
    created_at: NOW,
  })
}

describe('staff requests (R31, R32)', () => {
  it('R31: a request that arrives on a Monday at any hour is promised Saturday, or a later day when Wednesday or Saturday is closed in full', async () => {
    const early = { created_at: tehran('2026-12-14T00:01') }
    const late = { created_at: tehran('2026-12-14T23:59') }
    const promised = async (close: string[], hours = false) => {
      const s = await staffTest()
      const a = await addRequest(s.db, early)
      const b = await addRequest(s.db, late)
      for (const d of close) {
        if (hours) {
          await insertClosure(s.db, {
            starts_at: tehran(`${d}T16:00`),
            ends_at: tehran(`${d}T17:00`),
            note: '',
            created_by: null,
            created_at: NOW,
          })
        } else await closeDay(s.db, d)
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
    await addRequest(s.db, {
      kind: 'abroad',
      phone: PHONES.foreign2,
      country: 'OM',
      reach_by: 'whatsapp',
      preferred_days: '',
      lang: 'en',
    })
    await addRequest(s.db, {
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
      const id = await addRequest(s.db, {
        created_at: at,
        phone: null,
        email: `p${String(i)}@x.test`,
      })
      await s.db
        .prepare('UPDATE request SET status = ?1, closed_at = ?2 WHERE id = ?3')
        .bind(status, status === 'closed' ? at + 60 : null, id)
        .run()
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
    const id = await addRequest(s.db)
    const current = () => row(s.db, 'SELECT status, closed_at FROM request')
    const res = await s.post(`/staff/requests/${String(id)}/called/`)
    expect(res.statusCode).toBe(303)
    expect(res.headers.location).toBe('/staff/requests/')
    expect(await current()).toEqual({ status: 'called', closed_at: null })
    expect((await s.post(`/staff/requests/${String(id)}/called/`)).statusCode).toBe(303)
    expect((await s.post(`/staff/requests/${String(id)}/closed/`)).statusCode).toBe(303)
    expect(await current()).toEqual({ status: 'closed', closed_at: NOW })
    s.setNow(Date.parse(FIXED_NOW) + 3_600_000)
    await s.post(`/staff/requests/${String(id)}/closed/`)
    await s.post(`/staff/requests/${String(id)}/called/`)
    expect(await current()).toEqual({ status: 'closed', closed_at: NOW })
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
    await insertBooking(s.db, bookingRow(SLOT_START))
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
      '2027-12-13/1600', // (cr-11, Q24) after 12 months // beyond 45 days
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
      await row(s.db, 'SELECT starts_at, source, phone, is_child, age, lang FROM booking'),
    ).toEqual({
      starts_at: SLOT_START,
      source: 'staff',
      phone: PHONES.landline,
      is_child: 1,
      age: 3,
      lang: 'fa',
    })
    expect((await post(s.app, '/booking/', BODIES.booking)).statusCode).toBe(409)
    expect(await count(s.db, 'booking')).toBe(1)
  })

  it('R34: the 2-hour rule and the per-number limit do not apply; the past and closed times do', async () => {
    const first = await staffTest()
    first.setNow(Date.parse('2026-12-12T11:00:00Z')) // 14:30 Tehran
    // (cr-8, R55) signed in at 14:30, as the session from 12:00 has been idle 2.5 hours.
    const s = await signedIn(first)
    const soon = '2026-12-12T16:00'
    expect((await post(s.app, '/booking/', { ...BODIES.booking, slot: soon })).statusCode).toBe(409)
    expect((await s.post('/staff/bookings/', staffBody({ slot: soon }))).statusCode).toBe(303)
    for (const slot of ['2026-12-12T16:15', '2026-12-12T16:30']) {
      expect((await s.post('/staff/bookings/', staffBody({ slot }))).statusCode).toBe(303)
    }
    // (cr-8, R55) a staff session ends after 2 idle hours: a page in between keeps it.
    s.setNow(Date.parse('2026-12-12T12:00:00Z'))
    await s.get('/staff/day/')
    s.setNow(Date.parse('2026-12-12T13:00:00Z')) // 16:30 Tehran
    expect(
      (await s.post('/staff/bookings/', staffBody({ slot: '2026-12-12T16:15' }))).statusCode,
    ).toBe(409)
    expect(
      (await s.post('/staff/bookings/', staffBody({ slot: '2026-12-12T16:20' }))).statusCode,
    ).toBe(409)
  })

  it('R34: made from a request, the request is closed and points to the booking in the same batch', async () => {
    const s = await staffTest()
    const id = await addRequest(s.db, {
      lang: 'en',
      phone: PHONES.mobile3,
      reason: 'eyelids',
      note: 'n',
    })
    expect((await s.get(`/staff/requests/${String(id)}/book/`)).statusCode).toBe(200)
    const vm = staffVm(s.calls, 'staff.bookingForm')
    expect(vm).toMatchObject({
      fixedSlot: null,
      requestId: id,
      form: { values: { name: NAMES.fa2, tel: PHONES.mobile3, reason: 'eyelids', note: 'n' } },
    })
    // (cr-11-T115, Q24) The free times of one month, the month of today, of thirteen.
    expect(vm.choices.length).toBeGreaterThan(0)
    expect(new Set(vm.choices.map((d) => jalaliOf(d.date).month))).toEqual(new Set([9]))
    expect(vm.months).toHaveLength(13)
    expect((await s.get('/staff/requests/999/book/')).statusCode).toBe(404)

    const res = await s.post('/staff/bookings/', staffBody({ request_id: String(id) }))
    expect(res.statusCode).toBe(303)
    const booking = await row<{ id: number; lang: string }>(s.db, 'SELECT id, lang FROM booking')
    expect(booking?.lang).toBe('en')
    expect(await row(s.db, 'SELECT status, closed_at, booking_id FROM request')).toEqual({
      status: 'closed',
      closed_at: NOW,
      booking_id: booking?.id,
    })
    expect(
      (await s.post('/staff/bookings/', staffBody({ request_id: '999', slot: '2026-12-14T16:30' })))
        .statusCode,
    ).toBe(404)
    expect(await count(s.db, 'booking')).toBe(1)
  })

  it('R34 (one batch): concurrent bookings of one request for two times make one booking, and the request points to it', async () => {
    const s = await staffTest()
    const id = await addRequest(s.db)
    const answers = await Promise.all(
      ['2026-12-14T16:15', '2026-12-14T16:15', '2026-12-14T16:15', '2026-12-14T16:15'].map((slot) =>
        s.post('/staff/bookings/', staffBody({ slot, request_id: String(id) })),
      ),
    )
    expect(answers.map((a) => a.statusCode).sort()).toEqual([303, 409, 409, 409])
    const made = await rows<{ id: number }>(s.db, 'SELECT id FROM booking')
    expect(made).toHaveLength(1)
    expect(await row(s.db, 'SELECT status, booking_id FROM request')).toEqual({
      status: 'closed',
      booking_id: made[0]?.id,
    })
  })

  it('R34 (guarded in the batch): the insert itself refuses a request that is gone, and the request is closed only with its booking', async () => {
    const s = await staffTest()
    const id = await addRequest(s.db)
    const row1 = bookingRow(SLOT_START, { source: 'staff', created_at: NOW })
    expect(await insertStaffBooking(s.db, row1, id + 1)).toEqual({ kind: 'refused' })
    expect(await count(s.db, 'booking')).toBe(0)
    expect(await row(s.db, 'SELECT status, booking_id FROM request')).toEqual({
      status: 'new',
      booking_id: null,
    })
    // A taken time refuses the insert, so the request stays new.
    await insertBooking(s.db, bookingRow(SLOT_START))
    const row2 = bookingRow(SLOT_START, { source: 'staff', created_at: NOW })
    expect(await insertStaffBooking(s.db, row2, id)).toEqual({ kind: 'refused' })
    expect(await row(s.db, 'SELECT status, booking_id FROM request')).toEqual({
      status: 'new',
      booking_id: null,
    })
    const row3 = bookingRow(SLOT_START + 900, { source: 'staff', created_at: NOW })
    const made = await insertStaffBooking(s.db, row3, id)
    expect(made.kind).toBe('inserted')
    expect(await row(s.db, 'SELECT status, closed_at, booking_id FROM request')).toEqual({
      status: 'closed',
      closed_at: NOW,
      booking_id: made.kind === 'inserted' ? made.id : null,
    })
  })

  it('R34: a time taken meanwhile answers 409 with the entries kept and the free times of that day; field errors answer 422', async () => {
    const s = await staffTest()
    const id = await addRequest(s.db)
    await insertBooking(s.db, bookingRow(SLOT_START))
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
    expect(await row(s.db, 'SELECT status FROM request')).toEqual({ status: 'new' })
    expect(await count(s.db, 'booking')).toBe(1)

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
    expect(staffVm(s.calls, 'staff.bookingForm').choices.length).toBeGreaterThan(0)
    expect((await s.get('/staff/bookings/')).headers.location).toBe('/staff/day/')
  })
})
