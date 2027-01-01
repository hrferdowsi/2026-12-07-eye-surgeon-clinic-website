// cr-11-T105: `__Host-prefs` and POST /preferences/ (openapi.yaml Q19; R1b, BA-137, MK-96, D57).
import { BODIES, FIXED_NOW } from '@clinic/shared/fixtures'
import { describe, expect, it } from 'vitest'
import { count, lastVm, post } from './helpers/forms.js'
import { STAFF_KEY } from './helpers/staff.js'
import { testWorker, useLocalD1, type TestWorker } from './helpers/worker.js'

const d1 = useLocalD1()
// Sign-up stores a one-time password.
const env = { STAFF_PASSWORD_KEY: STAFF_KEY }
const testApp = (production = false) => testWorker(d1(), { production, env })

const AGE = 'Max-Age=15552000; Path=/; HttpOnly'
const prefs = (value: string) => `prefs=${value}; ${AGE}; SameSite=Lax`
const DROPPED = 'prefs=; Max-Age=0; Path=/; HttpOnly; SameSite=Lax'
const SAME = { 'sec-fetch-site': 'same-origin' }

const preferences = (t: TestWorker, body: Record<string, string>, cookie?: string) =>
  post(t.app, '/preferences/', body, {
    headers: { ...SAME, ...(cookie === undefined ? {} : { cookie }) },
  })

/** The prefs line of an answer, or undefined. */
const prefsLine = (res: { headers: Record<string, string | undefined> }): string | undefined =>
  res.headers['set-cookie']?.split('\n').find((l) => /^(__Host-)?prefs=/.test(l))

const IRAQ = {
  tel_country: 'IQ',
  tel_cc: '964',
  tel_was: 'IR',
  tel: '770 000 0011',
  remember_country: 'on',
}

describe('cr-11-T105: POST /preferences/ (Q19)', () => {
  it('BA-137: a language picked is kept, and the country beside it; 204 and no body', async () => {
    const t = await testApp()
    const res = await preferences(t, { lang: 'en' })
    expect(res.statusCode).toBe(204)
    expect(res.body).toBe('')
    expect(res.headers['set-cookie']).toBe(prefs('1.en'))
    const both = await preferences(t, { lang: 'fa' }, 'prefs=1.en.CA')
    expect(both.headers['set-cookie']).toBe(prefs('1.fa.CA'))
  })

  it('Q6: number=off clears the remembered number, also when there is none', async () => {
    const t = await testApp()
    const res = await preferences(t, { number: 'off' }, 'number=2000011; prefs=1.en')
    expect(res.statusCode).toBe(204)
    expect(res.headers['set-cookie']).toBe('number=; Max-Age=0; Path=/; HttpOnly; SameSite=Lax')
    expect((await preferences(t, { number: 'off' })).statusCode).toBe(204)
  })

  it('Origin missing or foreign is 403; a value not listed is 422; nothing is set', async () => {
    const t = await testApp()
    for (const headers of [{}, { origin: 'https://example.com' }]) {
      const res = await post(t.app, '/preferences/', { lang: 'en' }, { headers })
      expect(res.statusCode).toBe(403)
      expect(res.headers['set-cookie']).toBeUndefined()
    }
    for (const body of [
      {},
      { lang: 'de' },
      { lang: '' },
      { number: 'on' },
      { lang: 'en', number: 'yes' },
    ] as Record<string, string>[]) {
      const res = await preferences(t, body)
      expect(res.statusCode, JSON.stringify(body)).toBe(422)
      expect(res.body).toBe('')
      expect(res.headers['set-cookie']).toBeUndefined()
    }
    const get = await t.app.inject({ url: '/preferences/' })
    expect(get.statusCode).toBe(303)
    expect(get.headers.location).toBe('/')
  })

  it('Q19: in production __Host-prefs, Secure', async () => {
    const t = await testApp(true)
    const res = await post(t.app, '/preferences/', { lang: 'ar' }, { headers: SAME })
    expect(res.headers['set-cookie']).toBe(
      '__Host-prefs=1.ar; Max-Age=15552000; Path=/; HttpOnly; Secure; SameSite=Lax',
    )
  })
})

describe('cr-11-T105: the country of the phone field (BA-137)', () => {
  const forms = [
    ['/booking/', BODIES.booking],
    ['/request/', BODIES.request],
    ['/sign-up/', { first: 'سارا', last: 'نمونه‌فر', consent: 'on' }],
  ] as const

  it('an accepted form with the tick keeps it; without the tick it is removed', async () => {
    for (const [url, body] of forms) {
      const t = await testApp()
      const res = await post(t.app, url, { ...body, ...IRAQ }, { headers: SAME })
      expect([200, 303], url).toContain(res.statusCode)
      expect(prefsLine(res), url).toBe(prefs('1.-.IQ'))
    }
    for (const [url, body] of forms) {
      const t = await testApp()
      const sent = { ...body, ...IRAQ, remember_country: '' }
      const headers = { ...SAME, cookie: 'prefs=1.en.IQ' }
      expect(prefsLine(await post(t.app, url, sent, { headers })), url).toBe(prefs('1.en'))
    }
  })

  it('Iran is never stored, and a cookie with neither part is deleted', async () => {
    const t = await testApp()
    const sent = { ...BODIES.booking, remember_country: 'on' }
    const res = await post(t.app, '/booking/', sent, { headers: { cookie: 'prefs=1.-.IQ' } })
    expect(res.statusCode).toBe(303)
    expect(prefsLine(res)).toBe(DROPPED)
    const none = await post(t.app, '/request/', BODIES.request)
    expect(none.statusCode).toBe(303)
    expect(prefsLine(none)).toBeUndefined()
  })

  it('the abroad form without the tick changes nothing; with it the country is kept', async () => {
    const t = await testApp()
    const abroad = {
      ...BODIES.abroad,
      ...IRAQ,
      first: 'Sample',
      last: 'Abroad',
      name: '',
      country: 'IQ',
      via: 'call',
    }
    const headers = { cookie: 'prefs=1.en.CA' }
    const without = await post(
      t.app,
      '/abroad/request/',
      { ...abroad, remember_country: '' },
      { headers },
    )
    expect(without.statusCode).toBe(303)
    expect(without.headers['set-cookie']).toBeUndefined()
    const kept = await post(
      t.app,
      '/abroad/request/',
      { ...abroad, form_token: 'fixture-token-0000000009' },
      { headers },
    )
    expect(prefsLine(kept)).toBe(prefs('1.en.IQ'))
  })

  it('a refused form writes nothing', async () => {
    const t = await testApp()
    for (const [url, body] of forms) {
      const res = await post(t.app, url, { ...body, ...IRAQ, consent: '' }, { headers: SAME })
      expect(res.statusCode).toBe(422)
      expect(prefsLine(res)).toBeUndefined()
    }
    expect(await count(t.db, 'booking')).toBe(0)
  })

  it('the remembered country opens the four phone fields, and Iran without it', async () => {
    const t = await testApp()
    for (const [url, name] of [
      ['/booking/', 'booking'],
      ['/request/', 'requestForm'],
      ['/check/', 'check'],
    ] as const) {
      await t.app.inject({ url, headers: { cookie: 'prefs=1.-.IQ' } })
      expect(lastVm(t.calls, name)).toMatchObject({
        phoneCountry: { country: 'IQ', remembered: true },
      })
      await t.app.inject({ url })
      expect(lastVm(t.calls, name)).toMatchObject({
        phoneCountry: { country: 'IR', remembered: false },
      })
    }
    await t.app.inject({ url: '/sign-up/', headers: { cookie: 'prefs=1.-.IQ' } })
    expect(t.calls.at(-1)?.vm).toMatchObject({
      phoneCountry: { country: 'IQ', remembered: true },
    })
  })
})

describe('cr-11-T105: renewed, never set by itself (BA-137)', () => {
  const PAGES = [
    '/booking/',
    '/en/booking/routine/',
    '/request/',
    '/en/request/optometrist/',
    '/check/',
    '/sign-in/',
    '/sign-up/',
    '/en/sign-up/',
  ]

  it('after 100 days a public page sends the same bytes for another 180', async () => {
    const t = await testApp()
    t.setNow(Date.parse(FIXED_NOW) + 100 * 86_400_000)
    for (const url of PAGES) {
      const res = await t.app.inject({ url, headers: { cookie: 'prefs=1.tg.CA' } })
      expect(res.statusCode, url).toBe(200)
      expect(res.headers['set-cookie'], url).toBe(prefs('1.tg.CA'))
    }
  })

  it('opening pages sets nothing, and a malformed or unknown value is no cookie', async () => {
    const t = await testApp()
    for (const url of PAGES) {
      expect((await t.app.inject({ url })).headers['set-cookie'], url).toBeUndefined()
      const res = await t.app.inject({ url, headers: { cookie: 'prefs=2.fa.IQ' } })
      expect(res.headers['set-cookie'], url).toBeUndefined()
    }
  })

  it('no staff or portal answer sets it', async () => {
    const t = await testApp()
    for (const url of ['/staff/day/', '/portal/', '/password/']) {
      const res = await t.app.inject({ url, headers: { cookie: 'prefs=1.en' } })
      expect(res.headers['set-cookie'], url).toBeUndefined()
    }
  })
})
