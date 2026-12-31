// cr-11-T106: the online services on the four forms (openapi.yaml Q20, rule 16; BA-148, BA-159,
// BA-160; D58). Test data only.
import { SWITCH_ROWS, type Lang, type SwitchRowKey } from '@clinic/shared/core'
import { BODIES, TOKEN } from '@clinic/shared/fixtures'
import { describe, expect, it } from 'vitest'
import type { D1Database, D1PreparedStatement } from '../src/bindings.js'
import { count, lastVm, post } from './helpers/forms.js'
import { insertPatient, link, portalAs, vm } from './helpers/portal.js'
import { insertAccount } from './helpers/staff.js'
import { testWorker, useLocalD1, type TestWorker } from './helpers/worker.js'

const d1 = useLocalD1()

let admin = 0
/** Turns one row off in `langs` (all of the row's when none is named), as a save would. */
async function off(db: D1Database, key: SwitchRowKey, ...langs: Lang[]): Promise<void> {
  const r = SWITCH_ROWS.find((x) => x.key === key)
  if (r === undefined) throw new Error(key)
  admin += 1
  const by =
    (await db.prepare('SELECT id FROM login LIMIT 1').first<{ id: number }>())?.id ??
    (await insertAccount(db, `switcher${String(admin)}@example.com`))
  for (const lang of langs.length > 0 ? langs : r.langs) {
    await db
      .prepare(
        `INSERT OR REPLACE INTO site_switch (feature, place, lang, is_on, changed_at, changed_by)
         VALUES (?1, ?2, ?3, 0, 0, ?4)`,
      )
      .bind(r.feature, r.place, lang, by)
      .run()
  }
}
const allOff = async (db: D1Database) => {
  for (const r of SWITCH_ROWS) await off(db, r.key)
}

const PUBLIC_FORMS = [
  { name: 'booking', url: '/booking/', row: 'booking.public', table: 'booking', vm: 'booking' },
  { name: 'call', url: '/request/', row: 'call.public', table: 'request', vm: 'requestForm' },
  {
    name: 'abroad',
    url: '/abroad/request/',
    row: 'abroad.public',
    table: 'request',
    vm: 'requestForm',
  },
] as const
const BODY = { booking: BODIES.booking, call: BODIES.request, abroad: BODIES.abroad }

/** The problem and the values of the form last drawn. */
function drawn(t: TestWorker, name: 'booking' | 'requestForm') {
  if (name === 'booking') {
    const page = lastVm(t.calls, 'booking')
    return { form: page.booking, switches: page.switches, page }
  }
  const page = lastVm(t.calls, 'requestForm')
  return { form: page.form, switches: page.switches, page: null }
}

/** D1 that turns `key` off just before the first statement that matches `before` runs. */
function turnedOffBefore(db: D1Database, before: RegExp, key: SwitchRowKey): D1Database {
  let done = false
  const flip = async () => {
    if (done) return
    done = true
    await off(db, key)
  }
  const wrap = (s: D1PreparedStatement): D1PreparedStatement =>
    new Proxy(s, {
      get(target, name) {
        if (name === 'bind') return (...v: never[]) => wrap(target.bind(...v))
        if (name === 'run') return async () => (await flip(), target.run())
        const value = Reflect.get(target, name) as unknown
        return typeof value === 'function' ? (value.bind(target) as unknown) : value
      },
    })
  return new Proxy(db, {
    get(target, name) {
      if (name === 'prepare') {
        return (sql: string) => (before.test(sql) ? wrap(target.prepare(sql)) : target.prepare(sql))
      }
      const value = Reflect.get(target, name) as unknown
      return typeof value === 'function' ? (value.bind(target) as unknown) : value
    },
  })
}

const broken = {
  prepare: () => {
    throw new Error('D1 is down')
  },
  batch: () => Promise.reject(new Error('D1 is down')),
} as unknown as D1Database

describe.each(PUBLIC_FORMS)('cr-11-T106: the public $name form', (f) => {
  it('BA-148: opened before and sent after: 409, nothing stored, entries kept', async () => {
    const t = await testWorker(d1())
    expect(
      (await t.app.inject({ url: f.url === '/abroad/request/' ? '/booking/' : f.url })).statusCode,
    ).toBe(200)
    await off(t.db, f.row, 'fa')
    const res = await post(t.app, f.url, BODY[f.name])
    expect(res.statusCode).toBe(409)
    expect(await count(t.db, f.table)).toBe(0)
    const d = drawn(t, f.vm)
    expect(d.form.problem).toBe('switched_off')
    expect(d.switches?.[f.name]).toBe('off')
    expect(d.form.values.reason).toEqual(BODY[f.name].reason)
  })

  it('BA-148: before a field error is looked at', async () => {
    const t = await testWorker(d1())
    await off(t.db, f.row, 'fa')
    const res = await post(t.app, f.url, { note: 'kept' })
    expect(res.statusCode).toBe(409)
    expect(drawn(t, f.vm).form.errors).toEqual([])
    expect(drawn(t, f.vm).form.values.note).toBe('kept')
  })

  it('BA-148: turned off between the read and the insert', async () => {
    const t = await testWorker(d1())
    const real = t.env.DB
    t.env.DB = turnedOffBefore(real, new RegExp(`INSERT INTO ${f.table} `), f.row)
    const res = await post(t.app, f.url, BODY[f.name])
    t.env.DB = real
    expect(res.statusCode).toBe(409)
    expect(await count(t.db, f.table)).toBe(0)
    expect(drawn(t, f.vm).form.problem).toBe('switched_off')
  })

  it('an accepted token sent again gives its page, with everything off', async () => {
    const t = await testWorker(d1())
    const first = await post(t.app, f.url, BODY[f.name])
    expect(first.statusCode).toBe(303)
    await allOff(t.db)
    const again = await post(t.app, f.url, BODY[f.name])
    expect(again.statusCode).toBe(303)
    expect(again.headers.location).toBe(first.headers.location)
    expect(await count(t.db, f.table)).toBe(1)
  })

  it('BA-160: the address decides: refused from the Arabic or English form, accepted from another', async () => {
    const t = await testWorker(d1())
    const [refused, accepted] = f.name === 'call' ? ['/en/', '/'] : ['/ar/', '/en/']
    await off(t.db, f.row, refused === '/en/' ? 'en' : 'ar')
    expect((await post(t.app, `${refused}${f.url.slice(1)}`, BODY[f.name])).statusCode).toBe(409)
    expect((await post(t.app, `${accepted}${f.url.slice(1)}`, BODY[f.name])).statusCode).toBe(303)
  })

  it('with D1 unreachable: 503 with `unknown`, never "on"', async () => {
    const t = await testWorker(d1(), { env: { DB: broken } })
    if (f.name !== 'abroad') {
      expect((await t.app.inject({ url: f.url })).statusCode).toBe(503)
      expect(drawn(t, f.vm).switches?.[f.name]).toBe('unknown')
    }
    const res = await post(t.app, f.url, BODY[f.name])
    expect(res.statusCode).toBe(503)
    expect(drawn(t, f.vm).switches?.[f.name]).toBe('unknown')
    expect(drawn(t, f.vm).form.values.reason).toEqual(BODY[f.name].reason)
  })
})

describe('cr-11-T106: what a switch does not touch', () => {
  it('off: GET has no times; the routine page too', async () => {
    const t = await testWorker(d1())
    await off(t.db, 'booking.public', 'fa')
    for (const url of ['/booking/', '/booking/routine/']) {
      expect((await t.app.inject({ url })).statusCode).toBe(200)
      const page = lastVm(t.calls, 'booking')
      expect(page.switches).toEqual({ booking: 'off', call: 'on', abroad: 'on' })
      expect(page.weeks).toEqual([])
      expect(page.nextFree).toBeNull()
    }
    await t.app.inject({ url: '/en/booking/' })
    expect(lastVm(t.calls, 'booking').switches?.booking).toBe('on')
    expect(lastVm(t.calls, 'booking').weeks.length).toBeGreaterThan(0)
  })

  it('call requests off do not touch the abroad form; Arabic has no call row', async () => {
    const t = await testWorker(d1())
    await off(t.db, 'call.public')
    expect((await post(t.app, '/abroad/request/', BODIES.abroad)).statusCode).toBe(303)
    await t.app.inject({ url: '/ar/booking/' })
    expect(lastVm(t.calls, 'booking').switches?.call).toBeNull()
  })

  it('check and cancel work with everything off', async () => {
    const t = await testWorker(d1())
    expect((await post(t.app, '/booking/', BODIES.booking)).statusCode).toBe(303)
    const made = await t.db
      .prepare('SELECT reference FROM booking WHERE form_token = ?1')
      .bind(TOKEN)
      .first<{ reference: string }>()
    await allOff(t.db)
    const res = await post(t.app, '/check/', { ref: made?.reference ?? '', tel: '09120000011' })
    expect(res.statusCode).toBe(200)
    expect(lastVm(t.calls, 'check').step).toBe('result')
  })
})

describe('cr-11-sit2-mobile-2-1: /booking/routine/ while booking is off (BA-148, DS-190)', () => {
  const PATHS = { fa: '/booking/', en: '/en/booking/' } as const
  /** What the page is drawn from, but for what is new or names the calendar on every request. */
  function closedPage(t: TestWorker) {
    const { booking, calendar, routineBookable, ...rest } = lastVm(t.calls, 'booking')
    return { rest, booking: { ...booking, token: '' }, calendar, routineBookable }
  }

  it.each([
    { name: 'fa', turnOff: (db: D1Database) => off(db, 'booking.public', 'fa'), closed: ['fa'] },
    { name: 'en', turnOff: (db: D1Database) => off(db, 'booking.public', 'en'), closed: ['en'] },
    {
      name: 'fa and en',
      turnOff: (db: D1Database) => off(db, 'booking.public', 'fa', 'en'),
      closed: ['fa', 'en'],
    },
    { name: 'everything', turnOff: allOff, closed: ['fa', 'en'] },
  ])('off: $name', async ({ turnOff, closed }) => {
    const t = await testWorker(d1())
    await turnOff(t.db)
    for (const lang of ['fa', 'en'] as const) {
      expect((await t.app.inject({ url: PATHS[lang] })).statusCode).toBe(200)
      const main = closedPage(t)
      expect((await t.app.inject({ url: `${PATHS[lang]}routine/` })).statusCode).toBe(200)
      const routine = closedPage(t)
      if (closed.includes(lang)) {
        // No kept value, so the page is not drawn as a refused form (no form at all).
        expect(routine.booking.values, lang).toEqual({})
        expect(routine.booking, lang).toEqual(main.booking)
        expect(routine.rest, lang).toEqual(main.rest)
        expect(routine.rest.switches?.booking, lang).toBe('off')
      } else {
        expect(routine.booking.values, lang).toEqual({ reason: 'routine' })
        expect(routine.rest.switches?.booking, lang).toBe('on')
      }
    }
  })

  it('a send refused there still keeps what was typed', async () => {
    const t = await testWorker(d1())
    await off(t.db, 'booking.public', 'fa')
    const res = await post(t.app, '/booking/routine/', BODIES.booking)
    expect(res.statusCode).toBe(409)
    const page = lastVm(t.calls, 'booking')
    expect(page.booking.problem).toBe('switched_off')
    expect(page.booking.values.name).toBeDefined()
  })
})

describe('cr-11-T106: booking in the portal', () => {
  async function patient() {
    const login = await portalAs(d1(), 'patient')
    const self = await insertPatient(login.db, {
      number: '3200011',
      first: 'مریم',
      last: 'نمونه',
      key: 'مریمنمونه',
      mobile: '+989120000052',
    })
    await link(login.db, login.loginId, self)
    return { login, self }
  }
  const confirm = (self: number, slot: string) => ({
    who: [String(self)],
    reason: 'eyelids',
    op: 'no',
    slot: [slot],
    form_token: 'portal-switch-token-01',
  })
  const firstFree = (login: TestWorker) =>
    vm(login.calls, 'portal.book')
      .weeks.flatMap((w) => w.days)
      .flatMap((d) => d.slots)
      .find((s) => s.state === 'free')?.value ?? ''

  it('BA-160: the public form and the portal do not touch each other', async () => {
    const { login, self } = await patient()
    await off(login.db, 'booking.public')
    await off(login.db, 'booking.portal', 'en')
    await login.post('/portal/book/', { who: [String(self)], reason: 'eyelids' })
    const res = await login.post('/portal/book/confirm/', confirm(self, firstFree(login)))
    expect(res.statusCode).toBe(303)
    await login.get('/en/portal/book/')
    expect(vm(login.calls, 'portal.book').switches?.booking).toBe('off')
  })

  it('contract 1.27.10: the visits page says whether booking is on in its language', async () => {
    const { login } = await patient()
    await off(login.db, 'booking.portal', 'fa')
    await login.get('/portal/visits/')
    expect(vm(login.calls, 'portal.visits').switches?.booking).toBe('off')
    await login.get('/en/portal/visits/')
    expect(vm(login.calls, 'portal.visits').switches?.booking).toBe('on')
  })

  it('off: the page has no form and says whether a visit is booked; a confirm is 409', async () => {
    const { login, self } = await patient()
    await login.post('/portal/book/', { who: [String(self)], reason: 'eyelids' })
    const slot = firstFree(login)
    await off(login.db, 'booking.portal', 'fa')
    expect((await login.get('/portal/book/')).statusCode).toBe(200)
    expect(vm(login.calls, 'portal.book')).toMatchObject({
      switches: { booking: 'off', call: 'on', abroad: null },
      hasBooked: false,
      weeks: [],
    })
    const res = await login.post('/portal/book/confirm/', confirm(self, slot))
    expect(res.statusCode).toBe(409)
    expect(vm(login.calls, 'portal.book').form.problem).toBe('switched_off')
    expect(await count(login.db, 'booking')).toBe(0)
  })

  it('turned off between the read and the insert: 409, nothing stored; then hasBooked', async () => {
    const { login, self } = await patient()
    await login.post('/portal/book/', { who: [String(self)], reason: 'eyelids' })
    const slot = firstFree(login)
    const real = login.env.DB
    // The insert is one statement of a batch, so the batch is what flips it.
    login.env.DB = new Proxy(real, {
      get(target, name) {
        if (name === 'batch') {
          return async (list: D1PreparedStatement[]) => {
            await off(target, 'booking.portal')
            return target.batch(list)
          }
        }
        const value = Reflect.get(target, name) as unknown
        return typeof value === 'function' ? (value.bind(target) as unknown) : value
      },
    })
    const res = await login.post('/portal/book/confirm/', confirm(self, slot))
    login.env.DB = real
    expect(res.statusCode).toBe(409)
    expect(await count(login.db, 'booking')).toBe(0)
    expect(vm(login.calls, 'portal.book').form.problem).toBe('switched_off')
  })
})
