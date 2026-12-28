// Ported from backend/test/check.test.ts (cr-7-T3): the same cases through the Worker's fetch
// handler on local D1.
import { seconds } from '@clinic/backend/pure'
import { BODIES, FIXED_NOW, PHONES, SLOT } from '@clinic/shared/fixtures'
import { describe, expect, it } from 'vitest'
import { insertBookingGuarded } from '../src/db/index.js'
import { count, lastVm, post, row } from './helpers/forms.js'
import { bookingRow } from './helpers/rows.js'
import { testWorker, useLocalD1, type TestWorker as TestApp } from './helpers/worker.js'

const d1 = useLocalD1()
const testApp = () => testWorker(d1())

const SLOT_START = seconds('2026-12-14T12:45:00Z')
const persian = (s: string) => s.replace(/\d/g, (d) => String.fromCharCode(0x06f0 + Number(d)))

async function booked(t: TestApp): Promise<string> {
  await post(t.app, '/booking/', BODIES.booking)
  const b = await row<{ reference: string }>(t.db, 'SELECT reference FROM booking')
  if (!b) throw new Error('not booked')
  return b.reference
}

function expectPrivate(res: { statusCode: number; headers: Record<string, unknown> }): void {
  expect(res.headers.location).toBeUndefined()
  expect(res.statusCode).not.toBe(303)
  expect(res.headers['cache-control']).toBe('no-store')
  expect(res.headers['x-robots-tag']).toBe('noindex')
}

const vmOf = (t: TestApp) => lastVm(t.calls, 'check')
const wrongRef = (ref: string) => (ref.startsWith('9') ? '1' : '9') + ref.slice(1)

describe('check: the pair', () => {
  it('R27: the right pair answers 200 with step result; Persian digits find the same booking', async () => {
    const t = await testApp()
    const ref = await booked(t)
    for (const body of [
      { ref, tel: '0912 000 0011' },
      { ref: persian(`${ref.slice(0, 4)} ${ref.slice(4)}`), tel: PHONES.mobileForms[0] },
    ]) {
      const res = await post(t.app, '/check/', body)
      expect(res.statusCode).toBe(200)
      expectPrivate(res)
      const vm = vmOf(t)
      if (vm.step !== 'result') throw new Error(`step ${vm.step}`)
      expect(vm.ticket.reference).toBe(ref)
      expect(vm.ticket.status).toBe('booked')
      expect(vm.canCancel).toBe(true)
      expect(vm.form.values).toEqual({ ref, tel: PHONES.mobile })
    }
  })

  it('R27, R34: a landline of a booking taken by phone finds it', async () => {
    const t = await testApp()
    await insertBookingGuarded(
      t.db,
      bookingRow(SLOT_START, { reference: '87654321', phone: PHONES.landline, source: 'staff' }),
      null,
    )
    const res = await post(t.app, '/en/check/', { ref: '8765 4321', tel: PHONES.landlineLocal })
    expect(res.statusCode).toBe(200)
    expect(vmOf(t).step).toBe('result')
  })

  it('R27: any wrong pair answers 404 not_found; a malformed field answers 422 and is not counted', async () => {
    const t = await testApp()
    const ref = await booked(t)
    for (const body of [
      { ref: wrongRef(ref), tel: PHONES.mobile },
      { ref, tel: PHONES.mobile2 },
      { ref: '12345678', tel: PHONES.foreign },
    ]) {
      const res = await post(t.app, '/check/', body)
      expect(res.statusCode).toBe(404)
      expectPrivate(res)
      expect(vmOf(t)).toMatchObject({ step: 'form', form: { problem: 'not_found', errors: [] } })
    }
    const attempts = await count(t.db, 'attempt')
    for (let i = 0; i < 6; i += 1) {
      const res = await post(t.app, '/check/', { ref: '0123', tel: '' })
      expect(res.statusCode).toBe(422)
      expectPrivate(res)
    }
    expect(vmOf(t)).toMatchObject({
      step: 'form',
      form: {
        errors: [
          { field: 'ref', code: 'invalid' },
          { field: 'tel', code: 'required' },
        ],
      },
    })
    expect(await count(t.db, 'attempt')).toBe(attempts)
    expect((await post(t.app, '/check/', { ref, tel: PHONES.mobile })).statusCode).toBe(200)
  })

  it('R27: after 5 wrong tries from one client the next answer is 429 limited, also for the right pair', async () => {
    const t = await testApp()
    const ref = await booked(t)
    for (let i = 0; i < 5; i += 1) {
      expect(
        (await post(t.app, '/check/', { ref: wrongRef(ref), tel: PHONES.mobile3 })).statusCode,
      ).toBe(404)
    }
    const res = await post(t.app, '/check/', { ref, tel: PHONES.mobile })
    expect(res.statusCode).toBe(429)
    expectPrivate(res)
    expect(vmOf(t)).toMatchObject({ step: 'form', form: { problem: 'limited' } })
    expect(
      (await post(t.app, '/check/cancel/', { ref, tel: PHONES.mobile, confirm: 'yes' })).statusCode,
    ).toBe(429)
    // Another client is not limited; 15 minutes later this one is not either.
    expect(
      (await post(t.app, '/check/', { ref, tel: PHONES.mobile }, { remoteAddress: '198.51.100.1' }))
        .statusCode,
    ).toBe(200)
    t.setNow(Date.parse(FIXED_NOW) + 15 * 60_000 + 1000)
    expect((await post(t.app, '/check/', { ref, tel: PHONES.mobile })).statusCode).toBe(200)
  })

  it('R27: after 5 wrong tries for one phone from several clients the right pair is refused 429', async () => {
    const t = await testApp()
    const ref = await booked(t)
    for (let i = 1; i <= 5; i += 1) {
      const res = await post(
        t.app,
        '/check/',
        { ref: wrongRef(ref), tel: PHONES.mobile },
        { remoteAddress: `198.51.100.${String(i)}` },
      )
      expect(res.statusCode).toBe(404)
    }
    const res = await post(
      t.app,
      '/check/',
      { ref, tel: '0912 000 0011' },
      { remoteAddress: '203.0.113.50' },
    )
    expect(res.statusCode).toBe(429)
    expect(vmOf(t)).toMatchObject({ step: 'form', form: { problem: 'limited' } })
  })
})

describe('check: cancel', () => {
  it('R27: without confirm the step is confirm and nothing changes; with confirm=yes it is cancelled and the time is free', async () => {
    const t = await testApp()
    const ref = await booked(t)
    const ask = await post(t.app, '/check/cancel/', { ref, tel: PHONES.mobile })
    expect(ask.statusCode).toBe(200)
    expectPrivate(ask)
    expect(vmOf(t)).toMatchObject({
      step: 'confirm',
      canCancel: true,
      form: { values: { ref, tel: PHONES.mobile } },
    })
    const status = () =>
      row<{ status: string; cancelled_by: string | null }>(
        t.db,
        'SELECT status, cancelled_by FROM booking',
      )
    expect((await status())?.status).toBe('booked')

    const yes = await post(t.app, '/en/check/cancel/', { ref, tel: PHONES.mobile, confirm: 'yes' })
    expect(yes.statusCode).toBe(200)
    expectPrivate(yes)
    expect(vmOf(t)).toMatchObject({
      step: 'cancelled',
      canCancel: false,
      ticket: { status: 'cancelled' },
    })
    expect(await status()).toEqual({ status: 'cancelled', cancelled_by: 'patient' })

    await t.app.inject({ url: '/booking/' })
    const free = lastVm(t.calls, 'booking')
      .weeks.flatMap((w) => w.days)
      .flatMap((d) => d.slots)
      .find((s) => s.value === SLOT)
    expect(free?.state).toBe('free')
    const again = await post(t.app, '/booking/', { ...BODIES.booking, form_token: 'n'.repeat(20) })
    expect(again.statusCode).toBe(303)

    const twice = await post(t.app, '/check/cancel/', { ref, tel: PHONES.mobile, confirm: 'yes' })
    expect(twice.statusCode).toBe(200)
    expect(vmOf(t).step).toBe('cancelled')
  })

  it('R27: inside 2 hours the answer is 409 with canCancel false and nothing changes', async () => {
    const t = await testApp()
    const ref = await booked(t)
    t.setNow((SLOT_START - 3600) * 1000)
    for (const body of [
      { ref, tel: PHONES.mobile },
      { ref, tel: PHONES.mobile, confirm: 'yes' },
    ]) {
      const res = await post(t.app, '/check/cancel/', body)
      expect(res.statusCode).toBe(409)
      expectPrivate(res)
      expect(vmOf(t)).toMatchObject({ step: 'result', canCancel: false })
    }
    await post(t.app, '/check/', { ref, tel: PHONES.mobile })
    expect(vmOf(t)).toMatchObject({ step: 'result', canCancel: false })
    expect((await row<{ status: string }>(t.db, 'SELECT status FROM booking'))?.status).toBe(
      'booked',
    )
  })

  it('rules 3 and 9: GET /check/ is the form, noindex; GET on cancel answers 303 to it', async () => {
    const t = await testApp()
    const res = await t.app.inject({ url: '/en/check/' })
    expect(res.statusCode).toBe(200)
    expect(res.headers['x-robots-tag']).toBe('noindex')
    expect(vmOf(t)).toEqual({
      step: 'form',
      form: { token: '', values: {}, errors: [], problem: null },
      phoneCountry: { country: 'IR', remembered: false },
    })
    const get = await t.app.inject({ url: '/en/check/cancel/' })
    expect(get.statusCode).toBe(303)
    expect(get.headers.location).toBe('/en/check/')
  })
})

describe('cr-11-T21: the details after the pair matched (R27, BA-101)', () => {
  const EMAIL = 'sara.sample@example.com'
  const person = {
    name: '',
    first: 'سارا',
    last: 'نمونه‌فر',
    email: EMAIL,
    note: 'note text',
  }

  async function bookedWithEmail(t: TestApp) {
    await post(t.app, '/booking/', { ...BODIES.booking, ...person })
    const b = await row<{ reference: string }>(t.db, 'SELECT reference FROM booking')
    if (!b) throw new Error('not booked')
    return { ref: b.reference, tel: PHONES.mobile }
  }

  it('BA-101: result, confirm and cancelled show them, the email masked and nowhere else', async () => {
    const t = await testApp()
    const pair = await bookedWithEmail(t)
    for (const [url, body, step] of [
      ['/check/', pair, 'result'],
      ['/check/cancel/', pair, 'confirm'],
      ['/check/cancel/', { ...pair, confirm: 'yes' }, 'cancelled'],
      ['/check/cancel/', pair, 'cancelled'],
      ['/check/', pair, 'result'],
    ] as const) {
      const res = await post(t.app, url, body)
      const vm = vmOf(t)
      if (vm.step === 'form') throw new Error('not matched')
      expect(vm.step).toBe(step)
      expect(vm.ticket.details).toEqual({
        name: { first: 'سارا', last: 'نمونه‌فر', firstEn: '', lastEn: '' },
        phone: { e164: PHONES.mobile, cc: '98' },
        email: 's•••@example.com',
        emailMasked: true,
      })
      expect(vm.ticket.whom).toBe('doctor')
      const all = res.body + JSON.stringify(vm)
      expect(all).not.toContain(EMAIL)
      expect(all).not.toContain('note text')
    }
  })

  it('a wrong pair and the limited answer hold no detail', async () => {
    const t = await testApp()
    const pair = await bookedWithEmail(t)
    let last = 0
    for (let i = 0; i < 6; i += 1) {
      const res = await post(t.app, '/check/', { ...pair, ref: wrongRef(pair.ref) })
      last = res.statusCode
      const vm = JSON.stringify(vmOf(t))
      for (const detail of ['نمونه‌فر', EMAIL, 's•••', 'details']) expect(vm).not.toContain(detail)
    }
    expect(last).toBe(429)
    const res = await post(t.app, '/check/', pair)
    expect(res.statusCode).toBe(429)
    expect(JSON.stringify(vmOf(t))).not.toContain('نمونه‌فر')
  })
})
