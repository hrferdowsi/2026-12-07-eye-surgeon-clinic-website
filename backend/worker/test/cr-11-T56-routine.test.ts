// cr-11-T56 (contract 1.27.12): a sent routine booking is known again after the optometrist's
// hours are gone (R25b, R91), on the public page and in the portal; and the portal's booking page
// says whether a call can be asked for (switches.call; R20d, BA-99). Test data only.
import { BODIES } from '@clinic/shared/fixtures'
import { describe, expect, it } from 'vitest'
import type { D1Database } from '../src/bindings.js'
import { count, lastVm, post } from './helpers/forms.js'
import { insertPatient, link, portalAs, vm } from './helpers/portal.js'
import { testWorker, useLocalD1, type TestWorker } from './helpers/worker.js'

const d1 = useLocalD1()

async function optometrist(db: D1Database): Promise<void> {
  const made = await db
    .prepare(
      `INSERT INTO doctor (title, name_fa, name_en, active, created_at)
       VALUES ('optometrist', 'نمونه', 'Sample', 1, 0) RETURNING id`,
    )
    .first<{ id: number }>()
  await db
    .prepare(
      `INSERT INTO doctor_hours (doctor_id, weekday, opens, closes, slot_minutes)
       VALUES (?1, 'sun', '10:00', '11:00', 30)`,
    )
    .bind(made?.id ?? 0)
    .run()
}

const noHours = (db: D1Database) => db.prepare('DELETE FROM doctor_hours').run()

const freeTimes = (t: TestWorker) =>
  lastVm(t.calls, 'booking')
    .weeks.flatMap((w) => w.days)
    .flatMap((d) => d.slots)
    .filter((s) => s.state === 'free')
    .map((s) => s.value)

describe('cr-11-T56: a routine form sent again after the hours are gone', () => {
  it('/booking/routine/: the same form gives its confirmation, another time token_reused', async () => {
    const t = await testWorker(d1())
    await optometrist(t.db)
    await t.app.inject({ url: '/booking/routine/' })
    const [first = '', second = ''] = freeTimes(t)
    const body = { ...BODIES.booking, slot: first }
    const booked = await post(t.app, '/booking/routine/', body)
    expect(booked.statusCode).toBe(303)
    await noHours(t.db)

    const again = await post(t.app, '/booking/routine/', body)
    expect(again.statusCode).toBe(303)
    expect(again.headers.location).toBe(booked.headers.location)

    const other = await post(t.app, '/booking/routine/', { ...body, slot: second })
    expect(other.statusCode).toBe(409)
    expect(lastVm(t.calls, 'booking').booking.problem).toBe('token_reused')

    // A form never accepted is still told to call.
    const fresh = { ...body, form_token: 'routine-fresh-token-01' }
    expect((await post(t.app, '/booking/routine/', fresh)).statusCode).toBe(409)
    expect(lastVm(t.calls, 'booking').booking.problem).toBe('routine_by_phone')
    expect(await count(t.db, 'booking')).toBe(1)
  })

  it('the portal confirm: the same form is token_reused, a new one routine_by_phone', async () => {
    const login = await portalAs(d1(), 'patient')
    const self = await insertPatient(login.db, {
      number: '3200031',
      first: 'Sample',
      last: 'Routine',
      key: 'sampleroutine',
      mobile: '+989120000052',
    })
    await link(login.db, login.loginId, self)
    await optometrist(login.db)
    await login.post('/portal/book/', { who: [String(self)], reason: 'routine' })
    const slot =
      vm(login.calls, 'portal.book')
        .weeks.flatMap((w) => w.days)
        .flatMap((d) => d.slots)
        .find((s) => s.state === 'free')?.value ?? ''
    const body = {
      who: [String(self)],
      reason: 'routine',
      op: 'no',
      slot: [slot],
      form_token: 'portal-routine-token-01',
    }
    expect((await login.post('/portal/book/confirm/', body)).statusCode).toBe(303)
    await noHours(login.db)

    expect((await login.post('/portal/book/confirm/', body)).statusCode).toBe(409)
    expect(vm(login.calls, 'portal.book').form.problem).toBe('token_reused')

    const fresh = { ...body, form_token: 'portal-routine-token-02' }
    expect((await login.post('/portal/book/confirm/', fresh)).statusCode).toBe(409)
    expect(vm(login.calls, 'portal.book').form.problem).toBe('routine_by_phone')
    expect(await count(login.db, 'booking')).toBe(1)
  })
})

describe('cr-11-T56: switches.call on the portal’s booking page (contract 1.27.12)', () => {
  it.each([
    ['/portal/book/', 'fa'],
    ['/en/portal/book/', 'en'],
  ])('%s: the state of the public pages’ call requests in %s', async (url, lang) => {
    const login = await portalAs(d1(), 'patient')
    const self = await insertPatient(login.db, {
      number: '3200032',
      first: 'Sample',
      last: 'Call',
      key: 'samplecall',
    })
    await link(login.db, login.loginId, self)
    await login.get(url)
    expect(vm(login.calls, 'portal.book').switches?.call).toBe('on')

    await login.db
      .prepare(
        `INSERT INTO site_switch (feature, place, lang, is_on, changed_at, changed_by)
         VALUES ('call', 'public', ?1, 0, 0, ?2)`,
      )
      .bind(lang, login.loginId)
      .run()
    await login.get(url)
    expect(vm(login.calls, 'portal.book').switches).toMatchObject({ booking: 'on', call: 'off' })
    // The answer that sends the patient to the office says the same.
    await login.post(url, { who: [String(self)], reason: 'routine' })
    expect(vm(login.calls, 'portal.book').form.problem).toBe('routine_by_phone')
    expect(vm(login.calls, 'portal.book').switches?.call).toBe('off')
  })
})
