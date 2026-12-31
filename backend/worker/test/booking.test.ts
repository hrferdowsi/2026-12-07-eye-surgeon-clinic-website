// Ported from backend/test/booking.test.ts (cr-7-T3): the same cases through the Worker's fetch
// handler on local D1. R39's "opens no socket" is "calls no fetch" on the Worker.
import { seconds } from '@clinic/backend/pure'
import type { BookingPageVM } from '@clinic/shared/core'
import {
  BODIES,
  FIXED_NOW,
  INVALID,
  NAMES,
  PHONES,
  SLOT,
  TOKEN,
  testConfig,
} from '@clinic/shared/fixtures'
import { describe, expect, it, vi } from 'vitest'
import { insertBookingGuarded, insertClosure } from '../src/db/index.js'
import type { BookingEvent, Notify } from '../src/http/notify.js'
import { count, lastVm, post, row, run } from './helpers/forms.js'
import { bookingRow } from './helpers/rows.js'
import { testWorker, useLocalD1, type TestWorkerOptions } from './helpers/worker.js'

const d1 = useLocalD1()
const testApp = (_extend?: undefined, options: TestWorkerOptions = {}) => testWorker(d1(), options)
const logText = (logs: string[]) => logs.join('\n')

const NOW = seconds(FIXED_NOW)
const SLOT_START = seconds('2026-12-14T12:45:00Z') // SLOT, 16:15 Tehran
const TICKET = /^\/booking\/done\/([A-Za-z0-9_-]{22})\/$/
const body = (over: Record<string, string> = {}) => ({ ...BODIES.booking, ...over })

function slotState(vm: BookingPageVM, value: string): string | undefined {
  return vm.weeks
    .flatMap((w) => w.days)
    .flatMap((d) => d.slots)
    .find((s) => s.value === value)?.state
}

function viewKeyOf(location: unknown): string {
  const m = TICKET.exec(String(location))
  if (!m?.[1]) throw new Error(`not a ticket address: ${String(location)}`)
  return m[1]
}

describe('booking: the page', () => {
  it('R20, D4: GET answers the page with every time and a fresh token on each form', async () => {
    const t = await testApp()
    for (const url of ['/booking/', '/en/booking/']) {
      const res = await t.app.inject({ url })
      expect(res.statusCode).toBe(200)
      expect(res.headers['cache-control']).toBe('no-store')
      expect(res.headers['content-type']).toBe('text/html; charset=utf-8')
    }
    expect(t.calls.map((c) => c.lang)).toEqual(['fa', 'en'])
    const vm = lastVm(t.calls, 'booking')
    expect(vm.mode).toBe('times')
    expect(slotState(vm, SLOT)).toBe('free')
    expect(vm.booking.token).toMatch(/^[A-Za-z0-9_-]{22}$/)
    // (cr-11-T13) The request form has its own page: none is built here.
    expect(vm.request.token).toBe('')
  })

  it('rule 3: another method answers 405 naming GET, HEAD and POST', async () => {
    const t = await testApp()
    const res = await t.app.inject({ method: 'PUT', url: '/booking/' })
    expect(res.statusCode).toBe(405)
    expect(res.headers.allow).toBe('GET, HEAD, POST')
  })
})

describe('booking: POST', () => {
  it('criterion 6: a valid POST answers 303 to the ticket and the time is then taken', async () => {
    const t = await testApp()
    const res = await post(t.app, '/booking/', body())
    expect(res.statusCode).toBe(303)
    viewKeyOf(res.headers.location)
    await t.app.inject({ url: '/booking/' })
    expect(slotState(lastVm(t.calls, 'booking'), SLOT)).toBe('taken')

    const en = await post(
      t.app,
      '/en/booking/',
      body({ form_token: 'x'.repeat(20), slot: '2026-12-14T16:30', tel: PHONES.mobile2 }),
    )
    expect(String(en.headers.location)).toMatch(/^\/en\/booking\/done\/[A-Za-z0-9_-]{22}\/$/)
  })

  it('criterion 6: two simultaneous POSTs for one time give one 303 and one 409 with three nearest times', async () => {
    const t = await testApp()
    const [a, b] = await Promise.all([
      post(t.app, '/booking/', body({ form_token: 'a'.repeat(20) })),
      post(t.app, '/booking/', body({ form_token: 'b'.repeat(20), tel: PHONES.mobile2 })),
    ])
    expect([a.statusCode, b.statusCode].sort()).toEqual([303, 409])
    const vm = lastVm(t.calls, 'booking')
    expect(vm.booking.problem).toBe('taken')
    expect(vm.booking.nearest).toHaveLength(3)
    expect(vm.booking.nearest.map((s) => s.value)).not.toContain(SLOT)
    expect(await count(t.db, 'booking')).toBe(1)
  })

  it('criterion 6: a time outside hours, past or closed answers 409 taken', async () => {
    const t = await testApp()
    await insertClosure(t.db, {
      starts_at: SLOT_START,
      ends_at: SLOT_START + 900,
      note: '',
      created_by: null,
      created_at: NOW,
    })
    for (const slot of ['2026-12-14T20:00', '2026-12-05T16:00', SLOT, '2026-12-12T13:00']) {
      const res = await post(t.app, '/booking/', body({ slot }))
      expect(res.statusCode, slot).toBe(409)
      const vm = lastVm(t.calls, 'booking')
      expect(vm.booking.problem).toBe('taken')
      expect(vm.booking.values.slot).toBe(slot)
    }
    expect(await count(t.db, 'booking')).toBe(0)
  })
})

describe('booking: refusals answer the page with what was sent, never the trap', () => {
  const sent = (vm: BookingPageVM) => {
    expect(vm.booking.values.name).toBe(NAMES.fa)
    expect(vm.booking.values).not.toHaveProperty('company_site')
    expect(vm.booking.token).not.toBe(TOKEN)
  }

  it('R20: invalid fields answer 422 with the field errors', async () => {
    const t = await testApp()
    for (const c of INVALID.filter((i) => i.form === 'booking')) {
      const res = await post(t.app, '/booking/', c.body)
      expect(res.statusCode).toBe(422)
      expect(lastVm(t.calls, 'booking').booking.errors).toEqual(c.errors)
    }
    const vm = lastVm(t.calls, 'booking')
    expect(vm.booking.values.name).toBe(NAMES.fa)
    expect(await count(t.db, 'booking')).toBe(0)
  })

  it('R13: under the configured age answers 422 under_age', async () => {
    const t = await testApp(undefined, { variant: 'minimumAge7' })
    const res = await post(t.app, '/booking/', body({ age: '5' }))
    expect(res.statusCode).toBe(422)
    const vm = lastVm(t.calls, 'booking')
    expect(vm.booking.problem).toBe('under_age')
    sent(vm)
  })

  it('R26: a third upcoming booking for one number answers 422 phone_limit', async () => {
    const t = await testApp()
    await insertBookingGuarded(t.db, bookingRow(SLOT_START + 3600), null)
    await insertBookingGuarded(t.db, bookingRow(SLOT_START + 4500), null)
    const res = await post(t.app, '/booking/', body())
    expect(res.statusCode).toBe(422)
    const vm = lastVm(t.calls, 'booking')
    expect(vm.booking.problem).toBe('phone_limit')
    sent(vm)
  })

  it('R26, rule 13: the trap answers 422 failed and stores nothing', async () => {
    const t = await testApp()
    const res = await post(t.app, '/booking/', body({ company_site: 'http://spam.example' }))
    expect(res.statusCode).toBe(422)
    const vm = lastVm(t.calls, 'booking')
    expect(vm.booking.problem).toBe('failed')
    sent(vm)
    expect(await count(t.db, 'booking')).toBe(0)
  })

  it('R25b, D5: a token reused for another time answers 409 with the earlier ticket', async () => {
    const t = await testApp()
    const first = await post(t.app, '/booking/', body())
    const again = await post(t.app, '/booking/', body())
    expect(again.statusCode).toBe(303)
    expect(again.headers.location).toBe(first.headers.location)
    const other = await post(t.app, '/booking/', body({ slot: '2026-12-14T17:00' }))
    expect(other.statusCode).toBe(409)
    const vm = lastVm(t.calls, 'booking')
    expect(vm.booking.problem).toBe('token_reused')
    expect(vm.booking.earlierViewKey).toBe(viewKeyOf(first.headers.location))
    sent(vm)
    expect(await count(t.db, 'booking')).toBe(1)
  })

  it('R26: over the per-client limit answers 429 failed', async () => {
    const t = await testApp()
    for (let i = 0; i < 30; i += 1) await post(t.app, '/booking/', {})
    const res = await post(t.app, '/booking/', body())
    expect(res.statusCode).toBe(429)
    const vm = lastVm(t.calls, 'booking')
    expect(vm.booking.problem).toBe('failed')
    sent(vm)
    const elsewhere = await post(t.app, '/booking/', body(), { remoteAddress: '198.51.100.9' })
    expect(elsewhere.statusCode).toBe(303)
  })

  it('R26a: past the daily ceiling answers 429 with the page in request_first mode, cause paused', async () => {
    const t = await testApp(undefined, { variant: 'ceiling2' })
    await post(t.app, '/booking/', body({ form_token: 'a'.repeat(20) }))
    await post(
      t.app,
      '/booking/',
      body({ form_token: 'b'.repeat(20), slot: '2026-12-14T17:00', tel: PHONES.mobile2 }),
    )
    const res = await post(
      t.app,
      '/booking/',
      body({ form_token: 'c'.repeat(20), slot: '2026-12-14T17:15', tel: PHONES.mobile3 }),
    )
    expect(res.statusCode).toBe(429)
    const vm = lastVm(t.calls, 'booking')
    expect(vm.mode).toBe('request_first')
    expect(vm.requestFirstCause).toBe('paused')
    // BA-168, bug cr-11-sit10-functional-2-01: a refused send says so; a page opened does not.
    expect(vm.booking.problem).toBe('paused')
    expect(vm.booking.values.slot).toBe('2026-12-14T17:15')
    expect(await count(t.db, 'booking')).toBe(2)

    for (const path of ['/booking/', '/en/booking/', '/ar/booking/', '/tg/booking/']) {
      const opened = await t.app.inject({ method: 'GET', url: path })
      const seen = lastVm(t.calls, 'booking')
      expect([path, opened.statusCode, seen.requestFirstCause, seen.booking.problem]).toEqual([
        path,
        200,
        'paused',
        null,
      ])
    }
  })
})

describe('booking: the shared phone rule', () => {
  it('cr-2-T1: a number starting 00 is stored as +, here +968 from "00968 9123 4567"', async () => {
    const t = await testApp()
    const res = await post(t.app, '/booking/', body({ tel: '00968 9123 4567' }))
    expect(res.statusCode).toBe(303)
    const stored = await row<{ phone: string }>(t.db, 'SELECT phone FROM booking')
    expect(stored?.phone).toBe('+96891234567')
  })
})

describe('booking: the ticket and the calendar file', () => {
  it('R22, criterion 5: the addresses hold only the view key and the ticket no patient detail', async () => {
    const t = await testApp()
    const res = await post(t.app, '/booking/', body({ note: 'note text' }))
    const key = viewKeyOf(res.headers.location)
    const ticket = await t.app.inject({ url: `/booking/done/${key}/` })
    expect(ticket.statusCode).toBe(200)
    expect(ticket.headers['cache-control']).toBe('no-store')
    expect(ticket.headers['x-robots-tag']).toBe('noindex')
    const vm = lastVm(t.calls, 'ticket')
    expect(Object.keys(vm).sort()).toEqual(
      [
        ...['abroad', 'createdAt', 'details', 'endsAt', 'reference', 'startsAt', 'status'],
        ...['viewKey', 'whom', 'whomName', 'mustChange'],
      ].sort(),
    )
    // (cr-11, Q6) This request carries no cookie.
    expect(vm.details).toBeNull()
    expect(vm).toMatchObject({
      viewKey: key,
      startsAt: '2026-12-14T12:45:00Z',
      endsAt: '2026-12-14T13:00:00Z',
      status: 'booked',
      createdAt: FIXED_NOW,
      abroad: false,
    })
    expect(vm.reference).toMatch(/^[1-9]\d{7}$/)
    const text = JSON.stringify(vm)
    for (const detail of [NAMES.fa, PHONES.mobile, 'strabismus', 'note text']) {
      expect(text).not.toContain(detail)
    }

    const head = await t.app.inject({ method: 'HEAD', url: `/en/booking/done/${key}/` })
    expect(head.statusCode).toBe(200)
  })

  it('R22: a number starting +968 gives abroad: true', async () => {
    const t = await testApp()
    const res = await post(t.app, '/booking/', body({ tel: '+968 9000 0011' }))
    await t.app.inject({ url: `/en/booking/done/${viewKeyOf(res.headers.location)}/` })
    const call = t.calls.at(-1)
    expect(call?.lang).toBe('en')
    expect(lastVm(t.calls, 'ticket').abroad).toBe(true)
  })

  it('R22a: the calendar file is inline with the Tehran date, no-store and noindex; cancelled answers 404', async () => {
    const t = await testApp()
    const res = await post(t.app, '/booking/', body())
    const key = viewKeyOf(res.headers.location)
    const ics = await t.app.inject({ url: `/booking/done/${key}/visit.ics` })
    expect(ics.statusCode).toBe(200)
    expect(ics.headers['content-type']).toBe('text/calendar; charset=utf-8')
    expect(ics.headers['content-disposition']).toBe('inline; filename="visit-2026-12-14.ics"')
    expect(ics.headers['cache-control']).toBe('no-store')
    expect(ics.headers['x-robots-tag']).toBe('noindex')
    expect(lastVm(t.calls, 'visitIcs').viewKey).toBe(key)

    await run(t.db, "UPDATE booking SET status = 'cancelled'")
    const ticket = await t.app.inject({ url: `/booking/done/${key}/` })
    expect(ticket.statusCode).toBe(200)
    expect(lastVm(t.calls, 'ticket').status).toBe('cancelled')
    expect((await t.app.inject({ url: `/booking/done/${key}/visit.ics` })).statusCode).toBe(404)
  })

  it('rule 4: an unknown or malformed view key answers 404', async () => {
    const t = await testApp()
    for (const url of [
      '/booking/done/AAAAAAAAAAAAAAAAAAAAAA/',
      '/booking/done/short/',
      '/en/booking/done/AAAAAAAAAAAAAAAAAAAAA!/visit.ics',
    ]) {
      const res = await t.app.inject({ url })
      expect(res.statusCode, url).toBe(404)
      expect(res.headers['x-robots-tag']).toBe('noindex')
    }
  })
})

describe('booking: notify (R39) and the log (R37a)', () => {
  it('R39: creating and cancelling a booking calls notify once each and calls no fetch', async () => {
    const connect = vi.spyOn(globalThis, 'fetch').mockImplementation(() => {
      throw new Error('network access denied in this test')
    })
    const created: BookingEvent[] = []
    const cancelled: BookingEvent[] = []
    const notify: Notify = {
      bookingCreated: (e) => created.push(e),
      bookingCancelled: (e) => cancelled.push(e),
    }
    try {
      const t = await testApp(undefined, { notify })
      await post(t.app, '/booking/', body())
      await post(t.app, '/booking/', body()) // a repeat creates nothing
      expect(created).toHaveLength(1)
      expect(created[0]?.startsAt).toBe('2026-12-14T12:45:00Z')
      const reference = created[0]?.reference ?? ''
      const cancel = { ref: reference, tel: PHONES.mobile, confirm: 'yes' }
      expect((await post(t.app, '/check/cancel/', cancel)).statusCode).toBe(200)
      expect((await post(t.app, '/check/cancel/', cancel)).statusCode).toBe(200)
      expect(cancelled).toHaveLength(1)
      expect(cancelled[0]).toMatchObject({ reference, by: 'patient' })
      expect(connect).not.toHaveBeenCalled()
    } finally {
      connect.mockRestore()
    }
  })

  it('R39: the default notifier does nothing and a failing one never undoes the booking', async () => {
    const failing: Notify = {
      bookingCreated: () => {
        throw new Error('message service down')
      },
      bookingCancelled: () => undefined,
    }
    const t = await testApp(undefined, { notify: failing })
    const res = await post(t.app, '/booking/', body())
    expect(res.statusCode).toBe(303)
    expect(await count(t.db, 'booking')).toBe(1)
    expect(t.logs.join('')).toContain('notify failed')
  })

  it('R37a: a posted booking leaves none of its values in the log', async () => {
    const t = await testApp()
    await post(t.app, '/booking/', body({ note: 'a private note' }))
    const all = logText(t.logs)
    for (const v of [
      NAMES.fa,
      '0912',
      PHONES.mobile,
      'strabismus',
      'a private note',
      TOKEN,
      SLOT,
    ]) {
      expect(all, v).not.toContain(v)
    }
  })
})

describe('booking: concurrency through the fetch handler (plan section 1, "Transactions", item 4)', () => {
  it('criterion 6: 20 concurrent POSTs for one time from 20 clients give exactly 1 booked', async () => {
    const t = await testApp()
    const results = await Promise.all(
      Array.from({ length: 20 }, (_, i) =>
        post(
          t.app,
          '/booking/',
          body({
            form_token: `race${String(i)}`.padEnd(20, 'x'),
            tel: `0912000${String(1000 + i)}`,
          }),
          { remoteAddress: `198.51.100.${String(i + 1)}` },
        ),
      ),
    )
    expect(results.filter((r) => r.statusCode === 303)).toHaveLength(1)
    expect(results.filter((r) => r.statusCode === 409)).toHaveLength(19)
    expect(await count(t.db, 'booking')).toBe(1)
  })

  it('rule 14: 10 concurrent POSTs from one client against a limit of 5 let exactly 5 through', async () => {
    const t = await testApp()
    const window = 5
    // Fill the hour up to five places short of the configured limit, then race ten.
    const limit = testConfig('sample').booking.per_client_hour
    for (let i = 0; i < limit - window; i += 1) await post(t.app, '/booking/', {})
    const results = await Promise.all(
      Array.from({ length: 10 }, () => post(t.app, '/booking/', {})),
    )
    expect(results.filter((r) => r.statusCode === 422)).toHaveLength(window)
    expect(results.filter((r) => r.statusCode === 429)).toHaveLength(10 - window)
  })
})

describe('cr-11-T20: the details on the confirmation (R22, BA-100, Q6)', () => {
  const PERSON = {
    name: '',
    first: 'سارا',
    last: 'نمونه‌فر',
    first_en: 'Sara',
    last_en: 'Sample',
    email: 'sara.sample@example.com',
    note: 'note text',
  }

  async function bookOne(
    t: Awaited<ReturnType<typeof testApp>>,
    over: Record<string, string> = {},
  ) {
    const res = await post(t.app, '/booking/', body({ ...PERSON, ...over }))
    expect(res.statusCode).toBe(303)
    const set = res.headers['set-cookie'] ?? ''
    const value =
      /^visit=([A-Za-z0-9_-]{43}); Max-Age=3600; Path=\/; HttpOnly; SameSite=Strict/.exec(set)?.[1]
    if (value === undefined) throw new Error('no visit cookie')
    return { key: viewKeyOf(res.headers.location), cookie: `visit=${value}`, set }
  }

  async function ticket(t: Awaited<ReturnType<typeof testApp>>, key: string, cookie?: string) {
    const res = await t.app.inject({
      url: `/booking/done/${key}/`,
      ...(cookie === undefined ? {} : { headers: { cookie } }),
    })
    expect(res.statusCode).toBe(200)
    return lastVm(t.calls, 'ticket')
  }

  it('BA-100: the browser that booked sees them, a repeat of the token included; never the reason or note', async () => {
    const t = await testApp()
    const first = await bookOne(t)
    const vm = await ticket(t, first.key, first.cookie)
    expect(vm.details).toEqual({
      name: { first: 'سارا', last: 'نمونه‌فر', firstEn: 'Sara', lastEn: 'Sample' },
      phone: { e164: PHONES.mobile, cc: '98' },
      email: 'sara.sample@example.com',
      emailMasked: false,
    })
    expect(vm.whom).toBe('doctor')
    expect(JSON.stringify(vm)).not.toContain('note text')
    expect(JSON.stringify(vm)).not.toContain('strabismus')
    const again = await bookOne(t)
    expect(again).toMatchObject({ key: first.key, cookie: first.cookie })
    expect(await count(t.db, 'booking')).toBe(1)
    // Nothing of the cookie, the name, the number or the address reaches a log line.
    for (const secret of [first.cookie.slice(6), 'نمونه‌فر', '9120000011', 'sara.sample']) {
      expect(logText(t.logs)).not.toContain(secret)
    }
  })

  it('BA-100: another browser, and the same one after an hour, see no detail', async () => {
    const t = await testApp()
    const { key, cookie } = await bookOne(t)
    expect((await ticket(t, key)).details).toBeNull()
    t.setNow(Date.parse(FIXED_NOW) + 3_599_000)
    expect((await ticket(t, key, cookie)).details).not.toBeNull()
    t.setNow(Date.parse(FIXED_NOW) + 3_600_000)
    expect((await ticket(t, key, cookie)).details).toBeNull()
  })

  it('a forged, truncated or other booking’s cookie shows none, nor does a cancelled booking', async () => {
    const t = await testApp()
    const one = await bookOne(t)
    const two = await bookOne(t, {
      form_token: 'fixture-token-0000000009',
      slot: '2026-12-14T16:30',
      tel: '0912 000 0012',
    })
    const forged = `visit=${'A'.repeat(43)}`
    for (const cookie of [forged, one.cookie.slice(0, -1), 'visit=', two.cookie]) {
      expect((await ticket(t, one.key, cookie)).details).toBeNull()
    }
    await run(t.db, "UPDATE booking SET status = 'cancelled'")
    expect((await ticket(t, one.key, one.cookie)).details).toBeNull()
  })

  it('Q6: in production the cookie is __Host-visit and Secure', async () => {
    const t = await testApp(undefined, { production: true })
    const res = await post(t.app, '/booking/', body(PERSON))
    expect(res.headers['set-cookie']).toMatch(
      /^__Host-visit=[A-Za-z0-9_-]{43}; Max-Age=3600; Path=\/; HttpOnly; Secure; SameSite=Strict$/,
    )
  })

  it('Q6, cr-11-T23: a valid __Host-number cookie is on the page; a malformed one is absent', async () => {
    const t = await testApp()
    for (const [cookie, number] of [
      ['number=2000011', '2000011'],
      ['number=12', null],
      ['number=2000011x', null],
      ['number=۲۰۰۰۰۱۱', null],
    ] as const) {
      // A header value is bytes: the Persian digits go percent-encoded.
      await t.app.inject({ url: '/booking/', headers: { cookie: encodeURI(cookie) } })
      expect(lastVm(t.calls, 'booking').rememberedNumber, cookie).toBe(number)
    }
  })
})
