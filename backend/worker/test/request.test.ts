// Ported from backend/test/request.test.ts (cr-7-T3): the same cases through the Worker's fetch
// handler on local D1.
import { seconds } from '@clinic/backend/pure'
import type { RequestDoneVM } from '@clinic/shared/core'
import { BODIES, FIXED_NOW, INVALID, NAMES, PHONES, TOKEN_2 } from '@clinic/shared/fixtures'
import { describe, expect, it } from 'vitest'
import { insertBookingGuarded } from '../src/db/index.js'
import { count, lastVm, post, rows as allRows } from './helpers/forms.js'
import { bookingRow } from './helpers/rows.js'
import {
  testWorker,
  useLocalD1,
  type TestWorker as TestApp,
  type TestWorkerOptions,
} from './helpers/worker.js'

const d1 = useLocalD1()
const testApp = (_extend?: undefined, options: TestWorkerOptions = {}) => testWorker(d1(), options)
const insertBooking = (db: TestApp['db'], b: ReturnType<typeof bookingRow>) =>
  insertBookingGuarded(db, b, null)

const NOW = seconds(FIXED_NOW)
const DONE = /^(\/en)?\/request\/done\/([A-Za-z0-9_-]{22})\/$/
const call = (over: Record<string, string | string[]> = {}) => ({ ...BODIES.request, ...over })
const abroad = (over: Record<string, string> = {}) => ({ ...BODIES.abroad, ...over })
const withoutTel = () => Object.fromEntries(Object.entries(abroad()).filter(([k]) => k !== 'tel'))

interface Row {
  kind: string
  cause: string
  phone: string | null
  email: string | null
  country: string | null
  country_other: string | null
  reach_by: string
  preferred_days: string
  lang: string
}
const rows = (t: TestApp) =>
  allRows<Row>(
    t.db,
    'SELECT kind, cause, phone, email, country, country_other, reach_by, preferred_days, lang FROM request ORDER BY id',
  )

async function done(t: TestApp, location: unknown): Promise<RequestDoneVM> {
  const m = DONE.exec(String(location))
  if (!m) throw new Error(`not a request address: ${String(location)}`)
  const res = await t.app.inject({ url: String(location) })
  expect(res.statusCode).toBe(200)
  expect(res.headers['cache-control']).toBe('no-store')
  expect(res.headers['x-robots-tag']).toBe('noindex')
  return lastVm(t.calls, 'requestDone')
}

describe('request: to be called', () => {
  it('R23, R28: a valid request answers 303; its page carries a reference and two_working_days', async () => {
    const t = await testApp()
    const res = await post(t.app, '/request/', call())
    expect(res.statusCode).toBe(303)
    const vm = await done(t, res.headers.location)
    expect(vm.kind).toBe('call')
    expect(vm.promise).toBe('two_working_days')
    expect(vm.reference).toMatch(/^[1-9]\d{7}$/)
    expect(Object.keys(vm).sort()).toEqual(['kind', 'promise', 'reference'])
    expect(await rows(t)).toEqual([
      expect.objectContaining({
        kind: 'call',
        cause: 'chosen',
        phone: PHONES.landline,
        preferred_days: 'sat,wed',
        reach_by: 'call',
        lang: 'fa',
      }),
    ])
  })

  it('R23: the same request with +968 carries abroad_answer', async () => {
    const t = await testApp()
    const res = await post(t.app, '/en/request/', call({ tel: '+968 9000 0011' }))
    expect(String(res.headers.location)).toMatch(/^\/en\/request\/done\//)
    expect((await done(t, res.headers.location)).promise).toBe('abroad_answer')
  })

  it('R25b: a repeat by token returns the first and stores nothing; the same phone with a new token is a new request (security-1)', async () => {
    const t = await testApp()
    const first = await post(t.app, '/request/', call())
    const byToken = await post(t.app, '/request/', call({ name: NAMES.fa }))
    expect(byToken.statusCode).toBe(303)
    expect(byToken.headers.location).toBe(first.headers.location)
    expect(await count(t.db, 'request')).toBe(1)

    // A stranger who knows the phone must not be given the first request's page.
    const samePhone = await post(t.app, '/request/', call({ form_token: 'z'.repeat(20) }))
    expect(samePhone.statusCode).toBe(303)
    expect(samePhone.headers.location).not.toBe(first.headers.location)
    expect(await count(t.db, 'request')).toBe(2)
  })

  it('R17: without the agreement the request is refused with a field error, values kept', async () => {
    const t = await testApp()
    const res = await post(t.app, '/request/', call({ consent: '' }))
    expect(res.statusCode).toBe(422)
    const vm = lastVm(t.calls, 'requestForm')
    expect(vm.kind).toBe('call')
    expect(vm.form.errors).toEqual([{ field: 'consent', code: 'required' }])
    expect(vm.form.values.name).toBe(NAMES.fa2)
    expect(vm.form.token).not.toBe(TOKEN_2)
    for (const c of INVALID.filter((i) => i.form === 'request')) {
      expect((await post(t.app, '/request/', c.body)).statusCode).toBe(422)
      expect(lastVm(t.calls, 'requestForm').form.errors).toEqual(c.errors)
    }
    expect(await count(t.db, 'request')).toBe(0)
  })

  it('rule 13: the trap answers 422 failed and is not sent back', async () => {
    const t = await testApp()
    const res = await post(t.app, '/request/', call({ company_site: 'x' }))
    expect(res.statusCode).toBe(422)
    const vm = lastVm(t.calls, 'requestForm')
    expect(vm.form.problem).toBe('failed')
    expect(vm.form.values).not.toHaveProperty('company_site')
    expect(await count(t.db, 'request')).toBe(0)
  })

  it('R17, D12: over the per-client limit the answer is 429 failed', async () => {
    const t = await testApp()
    for (let i = 0; i < 30; i += 1) await post(t.app, '/request/', {})
    const res = await post(t.app, '/request/', call())
    expect(res.statusCode).toBe(429)
    expect(lastVm(t.calls, 'requestForm').form.problem).toBe('failed')
    // The booking form's limit is a separate count.
    expect((await post(t.app, '/booking/', {})).statusCode).toBe(422)
  })

  it('D12: past the daily request ceiling the answer is 429 failed; staff bookings do not count', async () => {
    const t = await testApp(undefined, { variant: 'ceiling2' })
    for (const n of [1, 2, 3]) {
      await insertBooking(t.db, bookingRow(NOW + n * 86_400, { source: 'staff', created_at: NOW }))
    }
    expect((await post(t.app, '/request/', call())).statusCode).toBe(303)
    const second = abroad({ form_token: 'q'.repeat(20), tel: PHONES.foreign2 })
    expect((await post(t.app, '/abroad/request/', second)).statusCode).toBe(303)
    const third = await post(
      t.app,
      '/request/',
      call({ form_token: 'r'.repeat(20), tel: PHONES.mobile3 }),
    )
    expect(third.statusCode).toBe(429)
    expect(lastVm(t.calls, 'requestForm').form.problem).toBe('failed')
    // A repeat is not refused: it stores nothing (rule 16, token repeat before ceiling).
    expect(
      (await post(t.app, '/request/', call({ form_token: BODIES.request.form_token }))).statusCode,
    ).toBe(303)
    t.setNow(Date.parse(FIXED_NOW) + 86_400_000)
    expect(
      (await post(t.app, '/request/', call({ form_token: 's'.repeat(20), tel: PHONES.mobile3 })))
        .statusCode,
    ).toBe(303)
  })

  it('the cause is set from the diary: paused when the booking ceiling is reached', async () => {
    const t = await testApp(undefined, { variant: 'ceiling2' })
    for (const n of [1, 2]) {
      await insertBooking(t.db, bookingRow(NOW + n * 86_400, { created_at: NOW }))
    }
    await post(t.app, '/request/', call())
    expect((await rows(t))[0]?.cause).toBe('paused')
  })

  it('rule 3: GET answers 303 to the request form on the booking page', async () => {
    const t = await testApp()
    const res = await t.app.inject({ url: '/en/request/' })
    expect(res.statusCode).toBe(303)
    expect(res.headers.location).toBe('/en/booking/#request')
  })
})

describe('request: from abroad', () => {
  it('R15: by default a request without a phone is refused, and a sent email is not stored', async () => {
    const t = await testApp()
    const noPhone = withoutTel()
    expect(
      (await post(t.app, '/abroad/request/', { ...noPhone, email: 'a@example.org' })).statusCode,
    ).toBe(422)
    const vm = lastVm(t.calls, 'requestForm')
    expect(vm.kind).toBe('abroad')
    expect(vm.form.errors).toEqual([{ field: 'tel', code: 'required' }])

    const res = await post(t.app, '/en/abroad/request/', abroad({ email: 'a@example.org' }))
    expect(res.statusCode).toBe(303)
    expect(await rows(t)).toEqual([
      expect.objectContaining({
        kind: 'abroad',
        phone: PHONES.foreign,
        email: null,
        country: 'OM',
        reach_by: 'call',
        lang: 'en',
      }),
    ])
    expect((await done(t, res.headers.location)).promise).toBe('abroad_answer')
  })

  it('R15: with email configured as a way, an email and no phone is accepted', async () => {
    const t = await testApp(undefined, { variant: 'emailWay' })
    const noPhone = withoutTel()
    const res = await post(t.app, '/abroad/request/', {
      ...noPhone,
      via: 'email',
      email: 'a@example.org',
    })
    expect(res.statusCode).toBe(303)
    expect((await rows(t))[0]).toMatchObject({
      phone: null,
      email: 'a@example.org',
      reach_by: 'email',
    })
    // security-1: the same email with a new token is a new request, never the first one's page.
    const again = await post(t.app, '/abroad/request/', {
      ...noPhone,
      form_token: 'w'.repeat(20),
      via: 'email',
      email: 'a@example.org',
    })
    expect(again.statusCode).toBe(303)
    expect(again.headers.location).not.toBe(res.headers.location)
    expect(await count(t.db, 'request')).toBe(2)
  })

  it('R25b: an abroad repeat by token returns the first; the same phone with a new token is a new request (security-1)', async () => {
    const t = await testApp()
    const first = await post(t.app, '/abroad/request/', abroad())
    const byToken = await post(t.app, '/abroad/request/', abroad({ name: NAMES.fa }))
    expect(byToken.headers.location).toBe(first.headers.location)
    expect(await count(t.db, 'request')).toBe(1)
    const samePhone = await post(t.app, '/abroad/request/', abroad({ form_token: 'v'.repeat(20) }))
    expect(samePhone.statusCode).toBe(303)
    expect(samePhone.headers.location).not.toBe(first.headers.location)
    expect(await count(t.db, 'request')).toBe(2)
  })

  it('R15: country=other needs country_other', async () => {
    const t = await testApp()
    expect((await post(t.app, '/abroad/request/', abroad({ country: 'other' }))).statusCode).toBe(
      422,
    )
    expect(lastVm(t.calls, 'requestForm').form.errors).toEqual([
      { field: 'country_other', code: 'required' },
    ])
    const res = await post(
      t.app,
      '/abroad/request/',
      abroad({ country: 'other', country_other: 'Atlantis' }),
    )
    expect(res.statusCode).toBe(303)
    expect((await rows(t))[0]).toMatchObject({ country: 'other', country_other: 'Atlantis' })
  })

  it('R15a: switched off, POST and GET on /abroad/request/ answer 404; on, GET answers 303', async () => {
    const off = await testApp(undefined, { variant: 'abroadOff' })
    for (const url of ['/abroad/request/', '/en/abroad/request/']) {
      expect((await off.app.inject({ url })).statusCode).toBe(404)
      expect((await post(off.app, url, abroad())).statusCode).toBe(404)
    }
    expect(await count(off.db, 'request')).toBe(0)
    const on = await testApp()
    const res = await on.app.inject({ url: '/abroad/request/' })
    expect(res.statusCode).toBe(303)
    expect(res.headers.location).toBe('/abroad/')
  })

  it('rule 4: an unknown view key answers 404', async () => {
    const t = await testApp()
    expect((await t.app.inject({ url: '/request/done/AAAAAAAAAAAAAAAAAAAAAA/' })).statusCode).toBe(
      404,
    )
  })
})
