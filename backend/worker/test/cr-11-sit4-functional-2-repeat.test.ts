// Bugs cr-11-sit4-functional-2-01, -04 and -05 (openapi.yaml 1.27.11 Q20; BA-148, R25, R26b): a
// form whose token was accepted is answered as the same repeat while the service is on, also with
// the service off and with the list of services unreadable. Test data only.
import { BODIES } from '@clinic/shared/fixtures'
import { describe, expect, it } from 'vitest'
import type { D1Database } from '../src/bindings.js'
import { count, lastVm, post } from './helpers/forms.js'
import { insertPatient, link, portalAs, vm } from './helpers/portal.js'
import { testWorker, useLocalD1, type Injected, type TestWorker } from './helpers/worker.js'

const d1 = useLocalD1()

/** D1 in which only the list of online services cannot be read. */
function listUnreadable(db: D1Database): D1Database {
  return new Proxy(db, {
    get(target, name) {
      if (name === 'prepare') {
        return (sql: string) => {
          if (sql.includes('FROM site_switch') && !sql.includes('INSERT'))
            throw new Error('no list')
          return target.prepare(sql)
        }
      }
      const value = Reflect.get(target, name) as unknown
      return typeof value === 'function' ? (value.bind(target) as unknown) : value
    },
  })
}

async function turnOff(t: TestWorker, place: 'public' | 'portal'): Promise<void> {
  await t.db
    .prepare(
      `INSERT OR REPLACE INTO site_switch (feature, place, lang, is_on, changed_at, changed_by)
       VALUES ('booking', ?1, 'fa', 0, 0, (SELECT id FROM login LIMIT 1))`,
    )
    .bind(place)
    .run()
}

const STATES = ['off', 'unreadable'] as const
type State = (typeof STATES)[number]

async function put(t: TestWorker, state: State, place: 'public' | 'portal'): Promise<void> {
  if (state === 'off') await turnOff(t, place)
  else t.env.DB = listUnreadable(t.env.DB)
}

async function portalPatient() {
  const login = await portalAs(d1(), 'patient')
  const self = await insertPatient(login.db, {
    number: '3200021',
    first: 'مریم',
    last: 'نمونه',
    key: 'مریمنمونه',
    mobile: '+989120000052',
  })
  await link(login.db, login.loginId, self)
  await login.post('/portal/book/', { who: [String(self)], reason: 'eyelids' })
  const slot =
    vm(login.calls, 'portal.book')
      .weeks.flatMap((w) => w.days)
      .flatMap((d) => d.slots)
      .find((s) => s.state === 'free')?.value ?? ''
  const body = {
    who: [String(self)],
    reason: 'eyelids',
    op: 'no',
    slot: [slot],
    form_token: 'portal-repeat-token-01',
  }
  return { login, self, body }
}

/** The status and the model drawn, without what is new on every page; of the switches only the
 *  booking's, since an unreadable list leaves the call requests unknown (contract 1.27.12). */
function answerOf(t: TestWorker, res: Injected) {
  const page = vm(t.calls, 'portal.book')
  return {
    status: res.statusCode,
    page: { ...page, form: { ...page.form, token: '' }, switches: page.switches?.booking },
  }
}

describe.each(STATES)('the portal confirm sent again, the service %s', (state) => {
  it('2-01, 2-04: an accepted form is answered as while the service is on', async () => {
    const { login, body } = await portalPatient()
    expect((await login.post('/portal/book/confirm/', body)).statusCode).toBe(303)
    const whileOn = answerOf(login, await login.post('/portal/book/confirm/', body))
    expect(whileOn.status).toBe(409)
    expect(whileOn.page.form.problem).toBe('token_reused')

    await put(login, state, 'portal')
    const after = answerOf(login, await login.post('/portal/book/confirm/', body))
    expect(after).toEqual(whileOn)
    expect(await count(login.db, 'booking')).toBe(1)
  })

  it('a form never accepted is still refused, and nothing is booked', async () => {
    const { login, body } = await portalPatient()
    await put(login, state, 'portal')
    const res = await login.post('/portal/book/confirm/', body)
    expect(res.statusCode).toBe(state === 'off' ? 409 : 503)
    expect(vm(login.calls, 'portal.book').switches?.booking).toBe(
      state === 'off' ? 'off' : 'unknown',
    )
    expect(await count(login.db, 'booking')).toBe(0)
  })

  it('2-05: the page says that a booked visit can still be seen', async () => {
    const { login, self, body } = await portalPatient()
    expect((await login.post('/portal/book/confirm/', body)).statusCode).toBe(303)
    await put(login, state, 'portal')
    const fresh = { ...body, form_token: 'portal-repeat-token-02' }
    for (const send of [
      () => login.get('/portal/book/'),
      () => login.post('/portal/book/', { who: [String(self)], reason: 'eyelids' }),
      () => login.post('/portal/book/confirm/', fresh),
    ]) {
      await send()
      expect(vm(login.calls, 'portal.book').hasBooked).toBe(true)
    }
  })
})

describe.each(STATES)('the public forms sent again, the service %s', (state) => {
  const booking = async () => {
    const t = await testWorker(d1())
    const first = await post(t.app, '/booking/', BODIES.booking)
    expect(first.statusCode).toBe(303)
    return { t, first }
  }
  // A login for the switch row's `changed_by`.
  const withLogin = async (t: TestWorker) => {
    await t.db
      .prepare(
        `INSERT INTO login (sign_in, password_hash, created_at, role, name_fa, name_en, status)
         VALUES ('switcher@example.com', 'x', 0, 'admin', '', '', 'active')`,
      )
      .run()
  }

  it('/booking/: the same form gives its confirmation', async () => {
    const { t, first } = await booking()
    await withLogin(t)
    await put(t, state, 'public')
    const again = await post(t.app, '/booking/', BODIES.booking)
    expect(again.statusCode).toBe(303)
    expect(again.headers.location).toBe(first.headers.location)
    expect(await count(t.db, 'booking')).toBe(1)
  })

  it('/booking/: the form used again for another time is answered as while on', async () => {
    const { t } = await booking()
    await withLogin(t)
    const other = { ...BODIES.booking, slot: '2026-12-20T17:00' }
    const answer = async () => {
      const res = await post(t.app, '/booking/', other)
      const page = lastVm(t.calls, 'booking')
      return {
        status: res.statusCode,
        page: {
          ...page,
          booking: { ...page.booking, token: '' },
          switches: page.switches?.booking,
        },
      }
    }
    const whileOn = await answer()
    expect(whileOn.page.booking.problem).toBe('token_reused')
    await put(t, state, 'public')
    const after = await answer()
    // Unreadable: the other services stay unknown, so only the booking's own parts are compared.
    expect(after).toEqual(whileOn)
  })

  it.each([
    { url: '/request/', body: BODIES.request },
    { url: '/abroad/request/', body: BODIES.abroad },
  ])('$url: the same form gives its confirmation', async ({ url, body }) => {
    const t = await testWorker(d1())
    const first = await post(t.app, url, body)
    expect(first.statusCode).toBe(303)
    if (state === 'off') {
      await withLogin(t)
      await t.db
        .prepare(
          `INSERT INTO site_switch (feature, place, lang, is_on, changed_at, changed_by)
           SELECT ?1, 'public', 'fa', 0, 0, id FROM login`,
        )
        .bind(url === '/request/' ? 'call' : 'abroad')
        .run()
    } else t.env.DB = listUnreadable(t.env.DB)
    const again = await post(t.app, url, body)
    expect(again.statusCode).toBe(303)
    expect(again.headers.location).toBe(first.headers.location)
    expect(await count(t.db, 'request')).toBe(1)
  })
})
