// Ported from backend/test/staff-day.test.ts (cr-7-T4): the staff guard on the decoded path, the day
// list, find, a booking's actions and the one-shot notice, through the Worker on local D1.
import { readFileSync } from 'node:fs'
import { seconds } from '@clinic/backend/pure'
import type { PortalChromeVM, StaffDayVM } from '@clinic/shared/core'
import { BODIES, FIXED_NOW, NAMES, PHONES, SLOT, testConfig } from '@clinic/shared/fixtures'
import { describe, expect, it, vi } from 'vitest'
import { addMinutes, dayTimes } from '../../test/helpers/hours.js'
import { logText } from '../../test/helpers/logs.js'
import { newSession } from '../src/auth/sessions.js'
import { isBookable } from '../src/diary/index.js'
import type { Notify } from '../src/http/notify.js'
import { count, lastVm, post, row, rows, run } from './helpers/forms.js'
import { portalAs } from './helpers/portal.js'
import { bookingRow } from './helpers/rows.js'
import {
  addRequest,
  FORM,
  insertAccount,
  insertBooking,
  insertClosure,
  SAME,
  signedIn,
  staffTest as staffOn,
  staffVm,
  tehran,
} from './helpers/staff.js'
import { testWorker, useLocalD1 } from './helpers/worker.js'

const d1 = useLocalD1()
const staffTest = (options: { notify?: Notify } = {}) => staffOn(d1(), options)
const testApp = () => testWorker(d1())

const config = testConfig('sample')
const MONDAY = '2026-12-14'
const SLOT_START = tehran(SLOT)
const at = (time: string) => tehran(`${MONDAY}T${time}`)
const NOW = seconds(FIXED_NOW)

function rowsOf(vm: StaffDayVM): string[] {
  return vm.rows.map((r) => {
    if (r.kind === 'booking') return `${r.booking.status}:${r.booking.startsAt}`
    if (r.kind === 'free') return `free:${r.startsAt}`
    return `closed:${r.startsAt}`
  })
}

describe('staff guard on the decoded path (criterion 7, standards 11 item 5)', () => {
  it('criterion 7: percent-encoded staff paths without a session answer 303 to sign-in with noindex, never 200', async () => {
    const t = await testApp()
    const urls = [
      '/%73taff/day/',
      '/st%61ff/day/2026-12-14/',
      '/%73taff/requests/',
      '/staff%2Fday/',
      '/%73taff%2Fday/',
      '/staff/%64ay/',
    ]
    for (const url of urls) {
      for (const method of ['GET', 'POST'] as const) {
        const res = await t.app.inject({
          method,
          url,
          headers: { ...SAME, 'content-type': FORM },
          ...(method === 'POST' ? { payload: 'csrf=x' } : {}),
        })
        // (1.20.0, P2) These paths take no POST: 405 before the session is looked at.
        expect(res.statusCode, `${method} ${url}`).toBe(method === 'GET' ? 303 : 405)
        expect(res.headers.location).toBe(method === 'GET' ? '/sign-in/' : undefined)
        expect(res.headers['x-robots-tag'], url).toBe('noindex')
      }
    }
  })

  it('criterion 7: a staff path that cannot be decoded answers 400 with noindex and never reaches a route', async () => {
    const t = await testApp()
    for (const url of ['/staff/%E0%A4%A/', '/%7staff/day/', '/staff/day/%']) {
      const res = await t.app.inject({ url })
      expect(res.statusCode, url).toBe(400)
      expect(res.headers['x-robots-tag']).toBe('noindex')
      expect(res.headers['content-type']).toBe('text/html; charset=utf-8')
      expect(res.headers['content-security-policy']).toContain("default-src 'none'")
      expect(t.calls.filter((c) => c.name.startsWith('staff.'))).toEqual([])
      expect(lastVm(t.calls, 'error')).toEqual({ status: 400 })
    }
  })

  it('criterion 7: with a session the encoded path reaches the same route, so the guard is what stopped it', async () => {
    const s = await staffTest()
    const res = await s.get('/%73taff/day/')
    expect(res.statusCode).toBe(200)
    expect(res.headers['x-robots-tag']).toBe('noindex')
    expect(staffVm(s.calls, 'staff.day').date).toBe('2026-12-12')
  })

  it('criterion 7: every staff POST of B9 and B10 refuses a wrong CSRF value with 403 and changes nothing', async () => {
    const s = await staffTest()
    const id = await insertBooking(s.db, bookingRow(SLOT_START))
    const request = await addRequest(s.db)
    const urls = [
      '/staff/find/',
      `/staff/bookings/${String(id)}/confirm/`,
      `/staff/bookings/${String(id)}/cancel/`,
      `/staff/bookings/${String(id)}/edit/`,
      `/staff/bookings/${String(id)}/delete/`,
      `/staff/requests/${String(request)}/edit/`,
      `/staff/requests/${String(request)}/delete/`,
      `/staff/requests/${String(request)}/closed/`,
      '/staff/bookings/',
      '/staff/closures/',
      '/staff/closures/1/reopen/',
    ]
    for (const url of urls) {
      expect((await s.post(url, { csrf: 'wrong', free: 'open' })).statusCode, url).toBe(403)
    }
    expect(await count(s.db, 'booking')).toBe(1)
    expect(await count(s.db, 'request')).toBe(1)
    expect(await row(s.db, 'SELECT status, confirmed_at FROM booking')).toEqual({
      status: 'booked',
      confirmed_at: null,
    })
  })

  it('rule 3: a staff path with parameters answers 405 with Allow for another method', async () => {
    const s = await staffTest()
    const res = await s.app.inject({
      method: 'PUT',
      url: '/staff/day/2026-12-14/',
      headers: s.headers,
    })
    expect(res.statusCode).toBe(405)
    expect(res.headers.allow).toBe('GET, HEAD')
    const post = await s.app.inject({
      method: 'DELETE',
      url: '/staff/bookings/1/cancel/',
      headers: s.headers,
    })
    expect(post.statusCode).toBe(405)
    expect(post.headers.allow).toBe('GET, HEAD, POST')
    expect(post.headers['x-robots-tag']).toBe('noindex')
  })
})

describe('staff day (R31)', () => {
  it('R31: every grid time in order as booking, free or closed, bookings off the grid in place, cancelled after their time', async () => {
    const s = await staffTest()
    const T = dayTimes(config)
    const t = (i: number): string => T[i] ?? ''
    // Times of the grid used below: 1 and 2 booked (2 twice, one cancelled), 5 booked inside a
    // closure over times 4 to 7, and a booking at the closing time, which is off the grid.
    const closes = config.hours.closes
    await insertBooking(s.db, bookingRow(at(t(1)), { lang: 'en', source: 'web' }))
    await insertBooking(s.db, bookingRow(at(t(2))))
    await run(s.db, `UPDATE booking SET status = 'cancelled' WHERE starts_at = ${String(at(t(2)))}`)
    await insertBooking(s.db, bookingRow(at(t(2))))
    await insertBooking(s.db, bookingRow(at(t(5))))
    await insertBooking(s.db, bookingRow(at(closes)))
    const closure = await insertClosure(s.db, {
      starts_at: at(t(4)),
      ends_at: at(addMinutes(t(7), config.booking.slot_minutes)),
      note: 'x',
      created_by: null,
      created_at: NOW,
    })
    expect((await s.get(`/staff/day/${MONDAY}/`)).statusCode).toBe(200)
    const vm = staffVm(s.calls, 'staff.day')
    const iso = (time: string) => new Date(at(time) * 1000).toISOString().replace('.000', '')
    const expected: string[] = []
    T.forEach((time, i) => {
      if (i === 2) {
        expected.push(`booked:${iso(time)}`, `cancelled:${iso(time)}`)
      } else if (i === 1 || i === 5) {
        expected.push(`booked:${iso(time)}`)
      } else {
        expected.push(`${i >= 4 && i <= 7 ? 'closed' : 'free'}:${iso(time)}`)
      }
    })
    expected.push(`booked:${iso(closes)}`)
    expect(rowsOf(vm)).toEqual(expected)
    const closed = vm.rows.find((r) => r.kind === 'closed')
    expect(closed).toMatchObject({ closureId: closure, note: 'x', endsAt: iso(t(5)) })
    const en = vm.rows.find((r) => r.kind === 'booking' && r.booking.startsAt === iso(t(1)))
    expect(en?.kind === 'booking' ? en.booking.lang : null).toBe('en')
    expect(vm.counts).toEqual({ booked: 4, free: T.length - 6, unconfirmed: 4 })
    expect(vm).toMatchObject({
      date: MONDAY,
      today: '2026-12-12',
      previous: '2026-12-13',
      next: '2026-12-15',
      officeDay: true,
    })
    expect(vm.chrome).toMatchObject({ username: 'maryam', csrf: s.csrf, newRequests: 0 })
  })

  it('R31: a booking made on the English page has lang en', async () => {
    const s = await staffTest()
    const res = await post(s.app, '/en/booking/', { ...BODIES.booking, name: NAMES.en })
    expect(res.statusCode).toBe(303)
    await s.get(`/staff/day/${MONDAY}/`)
    const found = staffVm(s.calls, 'staff.day').rows.find((r) => r.kind === 'booking')
    expect(found?.kind === 'booking' ? found.booking : null).toMatchObject({
      lang: 'en',
      source: 'web',
      name: NAMES.en,
      phone: PHONES.mobile,
      confirmed: false,
      child: true,
      age: 8,
      heardFrom: 'search',
    })
  })

  it('R31: confirmed is false until any account confirms it, then true for every account', async () => {
    const s = await staffTest()
    const id = await insertBooking(s.db, bookingRow(SLOT_START))
    const other = await insertAccount(s.db, 'reza', 'x')
    const otherSession = await newSession(s.db, NOW, other)
    await otherSession.statement.run()
    const asOther = async () => {
      await s.app.inject({
        url: `/staff/day/${MONDAY}/`,
        headers: { cookie: `session=${otherSession.token}` },
      })
      const r = staffVm(s.calls, 'staff.day').rows.find((x) => x.kind === 'booking')
      return r?.kind === 'booking' ? r.booking.confirmed : null
    }
    expect(await asOther()).toBe(false)
    const res = await s.post(`/staff/bookings/${String(id)}/confirm/`)
    expect(res.statusCode).toBe(303)
    expect(res.headers.location).toBe(`/staff/day/${MONDAY}/`)
    expect(await asOther()).toBe(true)
    expect(staffVm(s.calls, 'staff.day').counts.unconfirmed).toBe(0)
    // Idempotent: the first moment stays.
    const first = await row(s.db, 'SELECT confirmed_at FROM booking')
    s.setNow(Date.parse(FIXED_NOW) + 60_000)
    expect((await s.post(`/staff/bookings/${String(id)}/confirm/`)).statusCode).toBe(303)
    expect(await row(s.db, 'SELECT confirmed_at FROM booking')).toEqual(first)
    expect((await s.post('/staff/bookings/999/confirm/')).statusCode).toBe(404)
    expect((await s.get(`/staff/bookings/${String(id)}/confirm/`)).headers.location).toBe(
      '/staff/day/',
    )
  })

  it('R31: today, a day with no office hours, the last day of the limit, a past day and a malformed date', async () => {
    const s = await staffTest()
    await s.get('/staff/day/')
    const today = staffVm(s.calls, 'staff.day')
    expect(today).toMatchObject({ date: '2026-12-12', today: '2026-12-12' })
    expect(today.rows.every((r) => r.kind === 'free' && r.bookable)).toBe(true)

    await s.get('/staff/day/2026-12-15/')
    expect(staffVm(s.calls, 'staff.day')).toMatchObject({ officeDay: false, rows: [] })

    // (cr-8-T18, R69; openapi /{plang}/staff/day/{date}/{doctor}/) Any date: the 45-day limit on
    // `next` is gone, with or without a later booking.
    await s.get('/staff/day/2027-01-26/')
    expect(staffVm(s.calls, 'staff.day').next).toBe('2027-01-27')
    await insertBooking(s.db, bookingRow(tehran('2027-02-01T16:00')))
    await s.get('/staff/day/2027-01-26/')
    expect(staffVm(s.calls, 'staff.day').next).toBe('2027-01-27')

    await s.get('/staff/day/2026-12-07/')
    const past = staffVm(s.calls, 'staff.day')
    expect(past.rows.length).toBe(dayTimes(config).length)
    expect(past.rows.some((r) => r.kind === 'free' && r.bookable)).toBe(false)

    for (const bad of ['2026-02-30', '2026-1-01', 'today', '2026-12-14x']) {
      expect((await s.get(`/staff/day/${bad}/`)).statusCode, bad).toBe(404)
    }
  })
})

describe('staff find (R36)', () => {
  it('R36: find by reference or by phone in any digit form returns the booking and the request', async () => {
    const s = await staffTest()
    expect((await post(s.app, '/booking/', BODIES.booking)).statusCode).toBe(303)
    expect((await post(s.app, '/request/', BODIES.request)).statusCode).toBe(303)
    const ref = await row<{ reference: string }>(s.db, 'SELECT reference FROM booking')
    const persian = (ref?.reference ?? '').replace(/\d/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[Number(d)] ?? d)
    for (const q of [
      ...PHONES.mobileForms,
      ref?.reference ?? '',
      `${persian.slice(0, 4)} ${persian.slice(4)}`,
    ]) {
      const res = await s.post('/staff/find/', { q })
      expect(res.statusCode, q).toBe(200)
      const vm = staffVm(s.calls, 'staff.find')
      expect(vm.searched).toBe(true)
      expect(
        vm.bookings.map((b) => b.reference),
        q,
      ).toEqual([ref?.reference])
    }
    await s.post('/staff/find/', { q: PHONES.landlineLocal })
    const byLandline = staffVm(s.calls, 'staff.find')
    expect(byLandline.bookings).toEqual([])
    expect(byLandline.requests.map((r) => r.name)).toEqual([NAMES.fa2])
    expect(byLandline.requests[0]?.promiseDay).toBe('2026-12-16')
  })

  it('R36: an empty or one-letter value answers 422; the typed value appears in no address and no log', async () => {
    const s = await staffTest()
    await post(s.app, '/booking/', BODIES.booking)
    const ref = await row<{ reference: string }>(s.db, 'SELECT reference FROM booking')
    expect((await s.post('/staff/find/', { q: '' })).statusCode).toBe(422)
    expect(staffVm(s.calls, 'staff.find').form.errors).toEqual([{ field: 'q', code: 'required' }])
    // cr-8 (R62, openapi.yaml /{plang}/staff/find/): any other text is a name; one letter is short.
    expect((await s.post('/staff/find/', { q: 'a' })).statusCode).toBe(422)
    expect(staffVm(s.calls, 'staff.find').form.errors).toEqual([{ field: 'q', code: 'too_short' }])
    expect((await s.post('/staff/find/', { q: 'abc' })).statusCode).toBe(200)
    const found = await s.post('/staff/find/', { q: '0912 000 0011' })
    expect(found.headers.location).toBeUndefined()
    await s.post('/staff/find/', { q: ref?.reference ?? '' })
    const log = logText(s.logs)
    for (const v of ['0912', '9120000011', ref?.reference ?? '', NAMES.fa]) {
      expect(log, v).not.toContain(v)
    }
    expect(log).toContain('"route":"/staff/find/"')
  })

  it('cr-8-sit3-accessibility-3 (openapi 1.11.0): GET /staff/find/ is the Patients page for every staff role: searched false, no rows, the usual chrome', async () => {
    const admin = await portalAs(d1(), 'admin')
    for (const role of ['admin', 'doctor', 'assistant'] as const) {
      const who = role === 'admin' ? admin : await portalAs(d1(), role, admin)
      for (const [url, lang] of [
        ['/staff/find/', 'fa'],
        ['/en/staff/find/', 'en'],
      ] as const) {
        const res = await who.get(url)
        expect(res.statusCode, `${role} ${url}`).toBe(200)
        const found = staffVm(who.calls, 'staff.find')
        expect(found).toMatchObject({ searched: false, bookings: [], requests: [], patients: [] })
        // The cr-7 staff pages carry the portal chrome (the section bar, the acting banner).
        const chrome = found.chrome as unknown as PortalChromeVM
        expect(chrome).toMatchObject({ lang, me: { role } })
      }
    }
  })
})

describe('staff cancel (R32)', () => {
  function counting(): { notify: Notify; cancelled: ReturnType<typeof vi.fn> } {
    const cancelled = vi.fn()
    return { notify: { bookingCreated: () => undefined, bookingCancelled: cancelled }, cancelled }
  }

  it('R32: the question is a page; free=open makes the time bookable again and notify is called once', async () => {
    const { notify, cancelled } = counting()
    const s = await staffTest({ notify })
    const id = await insertBooking(s.db, bookingRow(SLOT_START))
    expect((await s.get(`/staff/bookings/${String(id)}/cancel/`)).statusCode).toBe(200)
    expect(staffVm(s.calls, 'staff.confirm')).toMatchObject({
      action: 'cancel',
      target: { kind: 'booking', booking: { id } },
    })
    expect((await s.post(`/staff/bookings/${String(id)}/cancel/`)).statusCode).toBe(422)
    expect(staffVm(s.calls, 'staff.confirm').form.errors).toEqual([
      { field: 'free', code: 'required' },
    ])
    expect(
      (await s.post(`/staff/bookings/${String(id)}/cancel/`, { free: 'later' })).statusCode,
    ).toBe(422)

    const res = await s.post(`/staff/bookings/${String(id)}/cancel/`, { free: 'open' })
    expect(res.statusCode).toBe(303)
    expect(res.headers.location).toBe(`/staff/day/${MONDAY}/`)
    expect(await row(s.db, 'SELECT status, cancelled_by FROM booking')).toEqual({
      status: 'cancelled',
      cancelled_by: 'staff',
    })
    expect(await isBookable(s.db, testConfig(), NOW, SLOT_START)).toBe(true)
    expect((await post(s.app, '/booking/', BODIES.booking)).statusCode).toBe(303)
    // Cancelling again changes nothing and tells nobody again.
    expect(
      (await s.post(`/staff/bookings/${String(id)}/cancel/`, { free: 'closed' })).statusCode,
    ).toBe(303)
    expect(cancelled).toHaveBeenCalledTimes(1)
    expect(cancelled.mock.calls[0]?.[0]).toMatchObject({ bookingId: id, by: 'staff' })
    expect(await row(s.db, 'SELECT count(*) AS n FROM closure')).toEqual({ n: 0 })
    expect((await s.post('/staff/bookings/999/cancel/', { free: 'open' })).statusCode).toBe(404)
    expect((await s.get('/staff/bookings/999/cancel/')).statusCode).toBe(404)
  })

  it('R32: free=closed writes a closure over the span and the time stays unbookable', async () => {
    const { notify, cancelled } = counting()
    const s = await staffTest({ notify })
    const id = await insertBooking(s.db, bookingRow(SLOT_START))
    expect(
      (await s.post(`/staff/bookings/${String(id)}/cancel/`, { free: 'closed' })).statusCode,
    ).toBe(303)
    expect(await rows(s.db, 'SELECT starts_at, ends_at, created_by FROM closure')).toEqual([
      { starts_at: SLOT_START, ends_at: SLOT_START + 900, created_by: s.accountId },
    ])
    expect((await post(s.app, '/booking/', BODIES.booking)).statusCode).toBe(409)
    expect(cancelled).toHaveBeenCalledTimes(1)
  })

  it('R32 (one batch): two concurrent cancels with free=closed cancel once and write one closure', async () => {
    const { notify, cancelled } = counting()
    const s = await staffTest({ notify })
    const id = await insertBooking(s.db, bookingRow(SLOT_START))
    const answers = await Promise.all(
      Array.from({ length: 6 }, () =>
        s.post(`/staff/bookings/${String(id)}/cancel/`, { free: 'closed' }),
      ),
    )
    expect(answers.map((a) => a.statusCode)).toEqual(Array<number>(6).fill(303))
    expect(await row(s.db, 'SELECT count(*) AS n FROM closure')).toEqual({ n: 1 })
    expect(cancelled).toHaveBeenCalledTimes(1)
  })
})

describe('staff edit and delete (R32a, R37)', () => {
  it('R32a: an edit changes name, phone, age or note and never the time or the reference', async () => {
    const s = await staffTest()
    const id = await insertBooking(s.db, bookingRow(SLOT_START, { is_child: 1, age: 5 }))
    const before = await row(s.db, 'SELECT reference, starts_at, ends_at FROM booking')
    expect((await s.get(`/staff/bookings/${String(id)}/edit/`)).statusCode).toBe(200)
    expect(staffVm(s.calls, 'staff.edit').form.values).toMatchObject({
      name: NAMES.fa,
      tel: PHONES.mobile,
      child: 'yes',
      age: '5',
    })
    const res = await s.post(`/staff/bookings/${String(id)}/edit/`, {
      name: NAMES.fa2,
      tel: PHONES.landlineLocal,
      child: 'yes',
      age: '۷',
      note: 'line one\nline two',
      slot: '2026-12-16T16:00',
      reference: '99999999',
    })
    expect(res.statusCode).toBe(303)
    expect(res.headers.location).toBe(`/staff/day/${MONDAY}/`)
    expect(await row(s.db, 'SELECT name, phone, is_child, age, note FROM booking')).toEqual({
      name: NAMES.fa2,
      phone: PHONES.landline,
      is_child: 1,
      age: 7,
      note: 'line one\nline two',
    })
    expect(await row(s.db, 'SELECT reference, starts_at, ends_at FROM booking')).toEqual(before)
    expect(
      (await s.post(`/staff/bookings/${String(id)}/edit/`, { name: 'x', tel: '1', child: 'no' }))
        .statusCode,
    ).toBe(422)
    expect(staffVm(s.calls, 'staff.edit').form.errors).toEqual([
      { field: 'name', code: 'too_short' },
      { field: 'tel', code: 'invalid' },
    ])
    expect((await s.post('/staff/bookings/999/edit/', { name: NAMES.fa })).statusCode).toBe(404)
  })

  it('R32a: a request keeps no phone only when it has an email', async () => {
    const s = await staffTest()
    const call = await addRequest(s.db)
    const abroad = await addRequest(s.db, {
      kind: 'abroad',
      phone: PHONES.foreign2,
      email: 'parent@example.test',
      country: 'OM',
      preferred_days: '',
      reach_by: 'email',
    })
    expect(
      (await s.post(`/staff/requests/${String(call)}/edit/`, { name: NAMES.fa, tel: '' }))
        .statusCode,
    ).toBe(422)
    const res = await s.post(`/staff/requests/${String(abroad)}/edit/`, {
      name: NAMES.en,
      tel: '',
      note: 'n',
    })
    expect(res.statusCode).toBe(303)
    expect(res.headers.location).toBe('/staff/requests/')
    expect(
      await row(s.db, `SELECT name, phone, note FROM request WHERE id = ${String(abroad)}`),
    ).toEqual({ name: NAMES.en, phone: null, note: 'n' })
  })

  it('R37: a deleted booking is gone from the day, from find and from /check/, and its time is free', async () => {
    const s = await staffTest()
    expect((await post(s.app, '/booking/', BODIES.booking)).statusCode).toBe(303)
    const b = await row<{ id: number; reference: string }>(
      s.db,
      'SELECT id, reference FROM booking',
    )
    const id = b?.id ?? 0
    expect((await s.get(`/staff/bookings/${String(id)}/delete/`)).statusCode).toBe(200)
    expect(staffVm(s.calls, 'staff.confirm')).toMatchObject({
      action: 'delete',
      target: { kind: 'booking' },
    })
    const res = await s.post(`/staff/bookings/${String(id)}/delete/`)
    expect(res.statusCode).toBe(303)
    expect(res.headers.location).toBe(`/staff/day/${MONDAY}/`)
    await s.get(`/staff/day/${MONDAY}/`)
    expect(staffVm(s.calls, 'staff.day').rows.some((r) => r.kind === 'booking')).toBe(false)
    await s.post('/staff/find/', { q: b?.reference ?? '' })
    expect(staffVm(s.calls, 'staff.find').bookings).toEqual([])
    const check = await post(s.app, '/check/', { ref: b?.reference ?? '', tel: '09120000011' })
    expect(check.statusCode).toBe(404)
    expect(lastVm(s.calls, 'check')).toMatchObject({ step: 'form' })
    expect((await s.post(`/staff/bookings/${String(id)}/delete/`)).statusCode).toBe(404)
    const again = await post(s.app, '/booking/', {
      ...BODIES.booking,
      form_token: 'fixture-token-another-01',
    })
    expect(again.statusCode).toBe(303)
  })

  it('R37 (bug cr-8-sit6-regression-4): a booking with a fee mark is deleted (303), and the mark with it', async () => {
    const s = await staffTest()
    expect((await post(s.app, '/booking/', BODIES.booking)).statusCode).toBe(303)
    const id = (await row<{ id: number }>(s.db, 'SELECT id FROM booking'))?.id ?? 0
    await run(
      s.db,
      `INSERT INTO fee_adjustment (booking_id, kind, reason, author, created_at)
       SELECT ${String(id)}, 'free', 'x', id, ${String(NOW)} FROM login LIMIT 1`,
    )
    expect(await count(s.db, 'fee_adjustment')).toBe(1)
    const res = await s.post(`/staff/bookings/${String(id)}/delete/`)
    expect(res.statusCode).toBe(303)
    expect(await count(s.db, 'booking')).toBe(0)
    expect(await count(s.db, 'fee_adjustment')).toBe(0)
  })

  it('R37: a deleted request is gone; a request made into a booking keeps the booking', async () => {
    const s = await staffTest()
    const id = await addRequest(s.db)
    expect((await s.get(`/staff/requests/${String(id)}/delete/`)).statusCode).toBe(200)
    const res = await s.post(`/staff/requests/${String(id)}/delete/`)
    expect(res.headers.location).toBe('/staff/requests/')
    expect(await count(s.db, 'request')).toBe(0)
    expect((await s.get(`/staff/requests/${String(id)}/edit/`)).statusCode).toBe(404)
  })
})

describe('B15: the notice after a correction or deletion, and closing from the day list', () => {
  type S = Awaited<ReturnType<typeof staffTest>>
  const doneOf = (s: S, name: 'staff.day' | 'staff.requests') => staffVm(s.calls, name).chrome.done

  it('B15 criterion 1: after an edit the next staff page has done=corrected and the one after it null; never in an address, a cookie or the log', async () => {
    const s = await staffTest()
    const id = await insertBooking(s.db, bookingRow(SLOT_START))
    await s.get(`/staff/day/${MONDAY}/`)
    expect(doneOf(s, 'staff.day')).toBeNull()
    const res = await s.post(`/staff/bookings/${String(id)}/edit/`, {
      name: NAMES.fa2,
      tel: PHONES.mobile,
      child: 'no',
    })
    expect(res.statusCode).toBe(303)
    expect(res.headers.location).toBe(`/staff/day/${MONDAY}/`)
    expect(res.headers['set-cookie']).toBeUndefined()
    // A HEAD does not take it: it has no page to show it on.
    expect(
      (await s.app.inject({ method: 'HEAD', url: `/staff/day/${MONDAY}/`, headers: s.headers }))
        .statusCode,
    ).toBe(200)
    await s.get(`/staff/day/${MONDAY}/`)
    expect(doneOf(s, 'staff.day')).toBe('corrected')
    await s.get(`/staff/day/${MONDAY}/`)
    expect(doneOf(s, 'staff.day')).toBeNull()

    const request = await addRequest(s.db, { email: 'a@example.com' })
    await s.post(`/staff/requests/${String(request)}/edit/`, {
      name: NAMES.fa,
      tel: PHONES.mobile2,
    })
    await s.get('/staff/requests/')
    expect(doneOf(s, 'staff.requests')).toBe('corrected')
    await s.get('/staff/requests/')
    expect(doneOf(s, 'staff.requests')).toBeNull()
    expect(logText(s.logs)).not.toMatch(/corrected|deleted/)
  })

  it('B15 criterion 1: after a delete, deleted; a failed edit or another session sets nothing', async () => {
    const s = await staffTest()
    const id = await insertBooking(s.db, bookingRow(SLOT_START))
    expect(
      (await s.post(`/staff/bookings/${String(id)}/edit/`, { name: 'x', tel: '1', child: 'no' }))
        .statusCode,
    ).toBe(422)
    expect(staffVm(s.calls, 'staff.edit').chrome.done).toBeNull()
    await s.get(`/staff/day/${MONDAY}/`)
    expect(doneOf(s, 'staff.day')).toBeNull()

    const res = await s.post(`/staff/bookings/${String(id)}/delete/`)
    expect(res.headers.location).toBe(`/staff/day/${MONDAY}/`)
    // A second session of the same account does not see it.
    const other = await signedIn(s)
    await other.get(`/staff/day/${MONDAY}/`)
    expect(doneOf(other, 'staff.day')).toBeNull()
    await s.get(`/staff/day/${MONDAY}/`)
    expect(doneOf(s, 'staff.day')).toBe('deleted')
    await s.get(`/staff/day/${MONDAY}/`)
    expect(doneOf(s, 'staff.day')).toBeNull()

    const request = await addRequest(s.db)
    await s.post(`/staff/requests/${String(request)}/delete/`)
    await s.get('/staff/requests/')
    expect(doneOf(s, 'staff.requests')).toBe('deleted')
    expect((await s.post(`/staff/requests/${String(request)}/delete/`)).statusCode).toBe(404)
    await s.get('/staff/requests/')
    expect(doneOf(s, 'staff.requests')).toBeNull()
  })

  it('B15 (Worker): the notice is a row of staff_notice, taken by the next GET and gone with its session', async () => {
    const s = await staffTest()
    const id = await insertBooking(s.db, bookingRow(SLOT_START))
    await s.post(`/staff/bookings/${String(id)}/edit/`, {
      name: NAMES.fa2,
      tel: PHONES.mobile,
      child: 'no',
    })
    expect(await rows(s.db, 'SELECT notice FROM staff_notice')).toEqual([{ notice: 'corrected' }])
    // Another isolate on the same D1 (no shared memory) shows it.
    const second = await staffOn(d1(), { keepDb: true })
    const shown = await second.app.inject({ url: `/staff/day/${MONDAY}/`, headers: s.headers })
    expect(shown.statusCode).toBe(200)
    expect(staffVm(second.calls, 'staff.day').chrome.done).toBe('corrected')
    expect(await rows(s.db, 'SELECT notice FROM staff_notice')).toEqual([])
    // Signing out deletes the session and, with it, a notice not yet shown.
    await s.post(`/staff/bookings/${String(id)}/delete/`)
    expect(await rows(s.db, 'SELECT notice FROM staff_notice')).toEqual([{ notice: 'deleted' }])
    expect((await s.post('/sign-out/')).statusCode).toBe(303)
    expect(await rows(s.db, 'SELECT notice FROM staff_notice')).toEqual([])
  })

  it('B15 criterion 2: POST /staff/closures/ with back=day and a valid hours span answers 303 to that day; any other back is ignored', async () => {
    const s = await staffTest()
    const hours = { date: MONDAY, span: 'hours', from: '16:00', to: '17:00' }
    const res = await s.post('/staff/closures/', { ...hours, back: 'day' })
    expect(res.statusCode).toBe(303)
    expect(res.headers.location).toBe(`/staff/day/${MONDAY}/`)
    for (const back of ['week', '/evil/', 'https://example.com/', 'DAY', '']) {
      const other = await s.post('/staff/closures/', { ...hours, back })
      expect(other.statusCode, back).toBe(303)
      expect(other.headers.location, back).toBe(`/staff/closures/${MONDAY}/office/`)
    }
    // An invalid span with back=day is still 422 on the closures page.
    const bad = await s.post('/staff/closures/', { ...hours, to: '15:00', back: 'day' })
    expect(bad.statusCode).toBe(422)
    expect(await row(s.db, 'SELECT count(*) AS n FROM closure')).toEqual({ n: 6 })
  })

  it('B15 criterion 3: a closure posted with Persian digits is stored with no backend wrapper', async () => {
    const source = readFileSync(new URL('../src/http/staff-closures.ts', import.meta.url), 'utf8')
    expect(source).not.toMatch(/normaliseDigits|withLatinDigits/)
    const s = await staffTest()
    const res = await s.post('/staff/closures/', {
      date: '۲۰۲۶-۱۲-۱۴',
      span: 'hours',
      from: '۱۶:۰۰',
      to: '١٧:٠٠',
      back: 'day',
    })
    expect(res.headers.location).toBe(`/staff/day/${MONDAY}/`)
    expect(await rows(s.db, 'SELECT starts_at, ends_at FROM closure')).toEqual([
      { starts_at: at('16:00'), ends_at: at('17:00') },
    ])
  })
})

describe('cr-8-sit2-pen-01: the day page at the end of the calendar (openapi components/parameters/date)', () => {
  it('cr-8-T18: 9999-12-31 has no next day: 404 (not 500), also for one doctor and on /en; 9999-12-30 is 200', async () => {
    const s = await portalAs(d1(), 'doctor')
    expect((await s.get('/staff/day/9999-12-30/')).statusCode).toBe(200)
    for (const url of [
      '/staff/day/9999-12-31/',
      '/staff/day/9999-12-31/1/',
      '/en/staff/day/9999-12-31/',
    ]) {
      expect((await s.get(url)).statusCode, url).toBe(404)
    }
  })
})
