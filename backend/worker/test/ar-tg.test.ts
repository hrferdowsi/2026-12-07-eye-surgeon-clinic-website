// cr-2-T9: the dynamic routes under /ar and /tg hold every rule of openapi.yaml as under /en.
// Each case loops over the new prefixes; the call request is not registered there (R43).
// Ported from backend/test/ar-tg.test.ts (cr-7-T3): the same cases through the Worker's fetch
// handler on local D1, with the staff day and week halves of BA-13/17/18 (cr-7-T4).
import { langOf } from '@clinic/backend/pure'
import { BODIES, SLOT } from '@clinic/shared/fixtures'
import { describe, expect, it } from 'vitest'
import { count, lastVm, post, rows } from './helpers/forms.js'
import { staffTest, staffVm } from './helpers/staff.js'
import { testWorker, useLocalD1 } from './helpers/worker.js'

const d1 = useLocalD1()
const testApp = () => testWorker(d1())

const NEW = [
  ['/ar', 'ar'],
  ['/tg', 'tg'],
] as const
const FORM = 'application/x-www-form-urlencoded'
const KEY = 'A'.repeat(22)
const MONDAY = '2026-12-14'

describe('cr-2-T9: paths and methods on /ar and /tg', () => {
  it('langOf: the error page language is English under /en, /ar and /tg, Persian elsewhere', () => {
    for (const p of ['/en/x/', '/ar/', '/tg/x/y/', '/ar', '/tg']) expect(langOf(p), p).toBe('en')
    for (const p of ['/', '/artists/', '/tgx/', '/booking/']) expect(langOf(p), p).toBe('fa')
  })

  it('answers GET and HEAD with the prefix language, query strings ignored', async () => {
    const t = await testApp()
    for (const [pre, lang] of NEW) {
      for (const url of [`${pre}/booking/`, `${pre}/booking/?x=1`, `${pre}/check/`]) {
        for (const method of ['GET', 'HEAD'] as const) {
          const res = await t.app.inject({ method, url })
          expect(res.statusCode, `${method} ${url}`).toBe(200)
        }
      }
      expect(t.calls.filter((c) => c.name === 'booking').at(-1)?.lang).toBe(lang)
      expect(t.calls.filter((c) => c.name === 'check').at(-1)?.lang).toBe(lang)
    }
  })

  it('answers 405 with Allow for a method the path does not have', async () => {
    const t = await testApp()
    for (const [pre] of NEW) {
      const cases = [
        [`${pre}/booking/`, 'PUT', 'GET, HEAD, POST'],
        [`${pre}/check/`, 'DELETE', 'GET, HEAD, POST'],
        [`${pre}/check/cancel/`, 'PUT', 'GET, HEAD, POST'],
        [`${pre}/abroad/request/`, 'PUT', 'GET, HEAD, POST'],
      ] as const
      for (const [url, method, allow] of cases) {
        const res = await t.app.inject({ method, url, headers: { 'content-type': FORM } })
        expect(res.statusCode, `${method} ${url}`).toBe(405)
        expect(res.headers.allow, url).toBe(allow)
      }
    }
  })

  it('answers 308 to the path with its slash, dropping the query', async () => {
    const t = await testApp()
    for (const [pre] of NEW) {
      for (const path of ['/booking', '/check', '/check/cancel', '/abroad/request']) {
        const res = await t.app.inject({ url: `${pre}${path}?x=1` })
        expect(res.statusCode, path).toBe(308)
        expect(res.headers.location, path).toBe(`${pre}${path}/`)
      }
    }
  })

  it('answers 415 to a body that is not a form and 413 past 16 384 bytes, with the English page', async () => {
    const t = await testApp()
    for (const [pre] of NEW) {
      for (const path of ['/booking/', '/abroad/request/', '/check/', '/check/cancel/']) {
        const json = await t.app.inject({
          method: 'POST',
          url: pre + path,
          headers: { 'content-type': 'application/json' },
          payload: '{}',
        })
        expect(json.statusCode, path).toBe(415)
        expect(t.calls.at(-1)).toEqual({ name: 'error', vm: { status: 415 }, lang: 'en' })
        const big = await t.app.inject({
          method: 'POST',
          url: pre + path,
          headers: { 'content-type': FORM },
          payload: `a=${'x'.repeat(16_383)}`,
        })
        expect(big.statusCode, path).toBe(413)
        expect(t.calls.at(-1)).toEqual({ name: 'error', vm: { status: 413 }, lang: 'en' })
      }
    }
  })

  it('answers GET on a POST-only path with 303 to the page that holds its form', async () => {
    const t = await testApp()
    for (const [pre] of NEW) {
      const cancel = await t.app.inject({ url: `${pre}/check/cancel/` })
      expect(cancel.statusCode).toBe(303)
      expect(cancel.headers.location).toBe(`${pre}/check/`)
      const abroad = await t.app.inject({ url: `${pre}/abroad/request/` })
      expect(abroad.statusCode).toBe(303)
      expect(abroad.headers.location).toBe(`${pre}/abroad/`)
    }
  })

  it('R43: /ar/request/ and /tg/request/ answer 404 to GET, HEAD and POST; /en/request/ still exists', async () => {
    const t = await testApp()
    for (const [pre] of NEW) {
      for (const method of ['GET', 'HEAD', 'POST'] as const) {
        const res = await t.app.inject({
          method,
          url: `${pre}/request/`,
          headers: { 'content-type': FORM },
          payload: 'name=x',
        })
        expect(res.statusCode, `${method} ${pre}/request/`).toBe(404)
      }
      expect(t.calls.at(-1)).toEqual({ name: 'error', vm: { status: 404 }, lang: 'en' })
    }
    expect(await count(t.db, 'request')).toBe(0)
    expect((await t.app.inject({ url: '/en/request/' })).statusCode).toBe(200)
    expect((await t.app.inject({ url: '/request/' })).statusCode).toBe(200)
  })

  it("cr-2-sit2-pen-01: a call request's done page is 404 under /ar and /tg, 200 under / and /en; abroad is 200 in all four", async () => {
    const t = await testApp()
    const call = await post(t.app, '/request/', BODIES.request)
    expect(call.statusCode).toBe(303)
    const callKey = String(call.headers.location).split('/').at(-2) ?? ''
    const abroad = await post(t.app, '/abroad/request/', BODIES.abroad)
    expect(abroad.statusCode).toBe(303)
    const abroadKey = String(abroad.headers.location).split('/').at(-2) ?? ''

    for (const pre of ['', '/en']) {
      expect((await t.app.inject({ url: `${pre}/request/done/${callKey}/` })).statusCode, pre).toBe(
        200,
      )
    }
    for (const [pre] of NEW) {
      for (const method of ['GET', 'HEAD'] as const) {
        const res = await t.app.inject({ method, url: `${pre}/request/done/${callKey}/` })
        expect(res.statusCode, `${method} ${pre}`).toBe(404)
      }
      expect(t.calls.at(-1)).toEqual({ name: 'error', vm: { status: 404 }, lang: 'en' })
    }
    for (const pre of ['', '/en', '/ar', '/tg']) {
      expect(
        (await t.app.inject({ url: `${pre}/request/done/${abroadKey}/` })).statusCode,
        pre,
      ).toBe(200)
    }
    expect(t.logs.some((l) => l.includes('"level":50'))).toBe(false)
  })

  it('BA-5, rule 4: an unknown path under /ar/ or /tg/ answers 404 rendered in English', async () => {
    const t = await testApp()
    for (const [pre] of NEW) {
      for (const method of ['GET', 'POST'] as const) {
        const res = await t.app.inject({
          method,
          url: `${pre}/nothing/?q=1`,
          headers: { 'content-type': FORM },
        })
        expect(res.statusCode).toBe(404)
        expect(t.calls.at(-1)).toEqual({ name: 'error', vm: { status: 404 }, lang: 'en' })
      }
      // A ticket address that names nothing is the same unknown page.
      for (const url of [`${pre}/booking/done/${KEY}/`, `${pre}/request/done/${KEY}/`]) {
        expect((await t.app.inject({ url })).statusCode, url).toBe(404)
        expect(t.calls.at(-1)).toEqual({ name: 'error', vm: { status: 404 }, lang: 'en' })
      }
    }
  })

  it('BA-136 (in place of BA-5): the root follows the browser’s list when no country says', async () => {
    const t = await testApp()
    for (const [accept, lang] of [
      ['ar', 'ar'],
      ['tg', 'tg'],
      ['ar-IQ,ar;q=0.9', 'ar'],
    ] as const) {
      const res = await t.app.inject({ url: '/', headers: { 'accept-language': accept } })
      expect(res.statusCode).toBe(200)
      expect(res.body).toContain(`lang="${lang}"`)
    }
  })
})

describe('cr-2-T9: bookings and requests made on /ar and /tg', () => {
  it('BA-13, BA-17, BA-18: +964 and 00992 numbers are stored as E.164 with the prefix language, and staff see them', async () => {
    const s = await staffTest(d1())
    const ar = await post(s.app, '/ar/booking/', { ...BODIES.booking, tel: '+964 770 123 4567' })
    expect(ar.statusCode).toBe(303)
    expect(ar.headers.location).toMatch(/^\/ar\/booking\/done\/[A-Za-z0-9_-]{22}\/$/)
    const tg = await post(s.app, '/tg/booking/', {
      ...BODIES.booking,
      tel: '00992 93 123 4567',
      slot: '2026-12-14T17:15',
      form_token: 'z'.repeat(22),
    })
    expect(tg.statusCode).toBe(303)
    expect(tg.headers.location).toMatch(/^\/tg\/booking\/done\//)

    expect(
      await rows<{ phone: string; lang: string }>(
        s.db,
        'SELECT phone, lang FROM booking ORDER BY id',
      ),
    ).toEqual([
      { phone: '+9647701234567', lang: 'ar' },
      { phone: '+992931234567', lang: 'tg' },
    ])

    // The ticket and the calendar file answer under the same prefix.
    const ticket = await s.app.inject({ url: String(ar.headers.location) })
    expect(ticket.statusCode).toBe(200)
    const ics = await s.app.inject({ url: `${String(ar.headers.location)}visit.ics` })
    expect(ics.statusCode).toBe(200)
    expect(String(ics.headers['content-type'])).toBe('text/calendar; charset=utf-8')

    await s.get(`/staff/day/${MONDAY}/`)
    const people = staffVm(s.calls, 'staff.day')
      .rows.flatMap((r) => (r.kind === 'booking' ? [r.booking] : []))
      .map((b) => ({ phone: b.phone, lang: b.lang }))
    expect(people).toEqual(
      expect.arrayContaining([
        { phone: '+9647701234567', lang: 'ar' },
        { phone: '+992931234567', lang: 'tg' },
      ]),
    )

    await s.get('/staff/week/')
    const week = staffVm(s.calls, 'staff.week')
    expect(week.byLang).toMatchObject({ ar: 1, tg: 1 })
    expect(SLOT.startsWith(MONDAY)).toBe(true)
  })

  it('BA-5: an abroad request on /tg/abroad/request/ stores lang tg and redirects to /tg/request/done/', async () => {
    const t = await testApp()
    for (const [pre, lang] of NEW) {
      const res = await post(t.app, `${pre}/abroad/request/`, {
        ...BODIES.abroad,
        form_token: `t${lang}`.padEnd(22, 'k'),
        tel: lang === 'ar' ? '+964 770 123 4567' : '+992 93 123 4567',
      })
      expect(res.statusCode, pre).toBe(303)
      expect(res.headers.location).toMatch(new RegExp(`^${pre}/request/done/[A-Za-z0-9_-]{22}/$`))
      const done = await t.app.inject({ url: String(res.headers.location) })
      expect(done.statusCode).toBe(200)
      expect(lastVm(t.calls, 'requestDone').promise).toBe('abroad_answer')
    }
    const langs = await rows<{ lang: string }>(t.db, 'SELECT lang FROM request ORDER BY id')
    expect(langs.map((r) => r.lang)).toEqual(['ar', 'tg'])
  })

  it('check and cancel answer on the new prefixes with their own language', async () => {
    const t = await testApp()
    for (const [pre, lang] of NEW) {
      const res = await post(t.app, `${pre}/check/`, { ref: '12345678', tel: '+9647701234567' })
      expect(res.statusCode).toBe(404)
      expect(t.calls.filter((c) => c.name === 'check').at(-1)?.lang).toBe(lang)
    }
  })
})
