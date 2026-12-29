// Ported from backend/test/http.test.ts (cr-7-T3): the rules that hold on every path, through the
// Worker's fetch handler. Not ported: the .br and .gz copies and per-request compression (rule 10),
// which on Cloudflare are the edge's own (plan section 1; standards 13f). Added: the host redirect,
// HSTS and the refusals of FAKE_NOW and DEV_CLIENT_HEADER in production.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { BODIES, NAMES, testConfig } from '@clinic/shared/fixtures'
import { describe, expect, it, vi } from 'vitest'
import { createWorker } from '../src/app.js'
import type { D1Database } from '../src/bindings.js'
import { answer } from '../src/http/respond.js'
import type { RouteTable } from '../src/http/routes.js'
import {
  FIXTURE_PUBLIC,
  fixtureManifest,
  stubRenderer,
  testWorker,
  useLocalD1,
  type TestWorkerOptions,
} from './helpers/worker.js'

const d1 = useLocalD1()
const manifest = fixtureManifest()
const style = manifest.csp.styleHashes[0] ?? ''
const script = manifest.csp.scriptHashes[0] ?? ''
const POLICY =
  `default-src 'none'; style-src 'sha256-${style}'; script-src 'self' 'sha256-${script}'; ` +
  "img-src 'self'; font-src 'self'; connect-src 'self'; form-action 'self'; base-uri 'none'; " +
  "frame-ancestors 'none'; worker-src 'self'"
const HOME = readFileSync(join(FIXTURE_PUBLIC, 'index.html'), 'utf8')
const FORM = 'application/x-www-form-urlencoded'

function expectCommonHeaders(headers: Record<string, unknown>): void {
  expect(headers['content-security-policy']).toBe(POLICY)
  expect(headers['referrer-policy']).toBe('same-origin')
  expect(headers['x-content-type-options']).toBe('nosniff')
}

const testApp = (options: TestWorkerOptions = {}) => testWorker(d1(), options)

/** A form route and a faulty route, standing in for the routes of later tasks. */
const testRoutes = (routes: RouteTable) => {
  routes.post('/test-form/', ({ body }) =>
    Promise.resolve(
      answer(200, JSON.stringify({ got: body }), { 'content-type': 'application/json' }),
    ),
  )
  routes.get('/test-fault/', () => {
    throw new Error('secret detail /var/data/clinic.db SELECT name FROM booking')
  })
}
const withTestRoutes = (options: TestWorkerOptions = {}) =>
  testApp({ ...options, extend: testRoutes })

describe('http: built files (rules 8 and 9)', () => {
  it('criterion 4: GET and HEAD answer 200 with the policy from the manifest, no-cache and an ETag', async () => {
    const { app } = await testApp()
    const get = await app.inject({ method: 'GET', url: '/fa/' })
    expect(get.statusCode).toBe(200)
    expectCommonHeaders(get.headers)
    expect(get.headers['content-type']).toBe('text/html; charset=utf-8')
    expect(get.headers['cache-control']).toBe('no-cache')
    expect(get.headers.etag).toBeTruthy()
    expect(get.body).toBe(HOME)

    const head = await app.inject({ method: 'HEAD', url: '/fa/' })
    expect(head.statusCode).toBe(200)
    expectCommonHeaders(head.headers)
    expect(head.headers['cache-control']).toBe('no-cache')
    expect(head.headers.etag).toBe(get.headers.etag)
    expect(head.body).toBe('')

    const again = await app.inject({
      method: 'GET',
      url: '/fa/',
      headers: { 'if-none-match': String(get.headers.etag) },
    })
    expect(again.statusCode).toBe(304)
  })

  it('marks fingerprinted assets immutable for a year', async () => {
    const { app } = await testApp()
    const res = await app.inject({ url: '/assets/site.0123abcd.js' })
    expect(res.statusCode).toBe(200)
    expect(res.headers['cache-control']).toBe('public, max-age=31536000, immutable')
    expectCommonHeaders(res.headers)
  })

  it('cr-4: the service worker is served as text/javascript, no-cache', async () => {
    const { app } = await testApp()
    const res = await app.inject({ url: '/sw.js' })
    expect(res.statusCode).toBe(200)
    expect(res.headers['content-type']).toBe('text/javascript; charset=utf-8')
    expect(res.headers['cache-control']).toBe('no-cache')
  })
})

describe('http: paths and methods (rules 1 to 4)', () => {
  it('answers a page path without its slash with 308 to the path with it, dropping the query', async () => {
    const { app } = await testApp()
    for (const [url, location] of [
      ['/about', '/about/'],
      ['/en', '/en/'],
      ['/en/about?x=1', '/en/about/'],
      ['/booking', '/booking/'],
    ] as const) {
      const res = await app.inject({ url })
      expect(res.statusCode, url).toBe(308)
      expect(res.headers.location, url).toBe(location)
      expect(res.headers['cache-control']).toBe('no-store')
      expectCommonHeaders(res.headers)
    }
  })

  it('answers the moved LASIK/PRK page, with or without its slash, with 308 to the new path (cr-6-4)', async () => {
    const { app } = await testApp()
    for (const [url, location] of [
      ['/cataract-lasik-glaucoma/lasik-prk/', '/laser-vision/lasik-prk/'],
      ['/cataract-lasik-glaucoma/lasik-prk', '/laser-vision/lasik-prk/'],
      ['/en/cataract-lasik-glaucoma/lasik-prk/?x=1', '/en/laser-vision/lasik-prk/'],
      ['/en/cataract-lasik-glaucoma/lasik-prk', '/en/laser-vision/lasik-prk/'],
    ] as const) {
      const res = await app.inject({ url })
      expect(res.statusCode, url).toBe(308)
      expect(res.headers.location, url).toBe(location)
      expectCommonHeaders(res.headers)
    }
  })

  it('never redirects to another host', async () => {
    const { app } = await testApp()
    for (const url of ['//evil.example', '/\\evil.example']) {
      const res = await app.inject({ url })
      expect(res.statusCode, url).not.toBe(308)
      expect(res.headers.location).toBeUndefined()
    }
  })

  it('answers POST and OPTIONS on a built page with 405, Allow and the error model', async () => {
    const { app, calls } = await testApp()
    for (const method of ['POST', 'OPTIONS', 'PUT', 'DELETE'] as const) {
      const res = await app.inject({
        method,
        url: '/about/',
        headers: { 'content-type': FORM },
        payload: 'a=1',
      })
      expect(res.statusCode, method).toBe(405)
      expect(res.headers.allow).toBe('GET, HEAD')
      expect(res.headers['cache-control']).toBe('no-store')
    }
    expect(calls.at(-1)).toEqual({ name: 'error', vm: { status: 405 }, lang: 'fa' })
    const health = await app.inject({
      method: 'POST',
      url: '/healthz',
      headers: { 'content-type': FORM },
    })
    expect(health.statusCode).toBe(405)
  })

  it('R19: an unknown path under /en/ renders the English 404 model, elsewhere the Persian one', async () => {
    const { app, calls } = await testApp()
    const en = await app.inject({ url: '/en/no-such-page/?q=1' })
    expect(en.statusCode).toBe(404)
    expect(calls.at(-1)).toEqual({ name: 'error', vm: { status: 404 }, lang: 'en' })
    expectCommonHeaders(en.headers)
    expect(en.headers['cache-control']).toBe('no-store')
    expect(en.headers['content-type']).toBe('text/html; charset=utf-8')
    const fa = await app.inject({ url: '/no-such-page/' })
    expect(fa.statusCode).toBe(404)
    expect(calls.at(-1)).toEqual({ name: 'error', vm: { status: 404 }, lang: 'fa' })
    const post = await app.inject({
      method: 'POST',
      url: '/en/no-such-page/',
      headers: { 'content-type': FORM },
    })
    expect(post.statusCode).toBe(404)
    expect(calls.at(-1)?.lang).toBe('en')
  })

  it('does not serve files outside the public directory', async () => {
    const { app } = await testApp()
    for (const url of ['/../manifest.json', '/%2e%2e/manifest.json', '/..%2fsite.config.json']) {
      expect((await app.inject({ url })).statusCode, url).toBe(404)
    }
  })

  it('rule 4: a malformed percent-encoding answers 400 with the error page, noindex', async () => {
    const { app, calls } = await testApp()
    const res = await app.inject({ url: '/en/booking/%E0%A4%A/' })
    expect(res.statusCode).toBe(400)
    expect(res.headers['x-robots-tag']).toBe('noindex')
    expectCommonHeaders(res.headers)
    expect(calls.at(-1)).toEqual({ name: 'error', vm: { status: 400 }, lang: 'en' })
  })

  it('rule 4: paths are matched decoded (/%62ooking/ is /booking/)', async () => {
    const { app, calls } = await testApp()
    expect((await app.inject({ url: '/%62ooking/' })).statusCode).toBe(200)
    expect(calls.at(-1)?.name).toBe('booking')
  })
})

describe('http: bodies and faults (rules 5 and 15)', () => {
  it('answers a JSON body with 415 through the error model', async () => {
    const { app, calls } = await withTestRoutes()
    const json = await app.inject({
      method: 'POST',
      url: '/test-form/',
      headers: { 'content-type': 'application/json' },
      payload: '{"a":1}',
    })
    expect(json.statusCode).toBe(415)
    expect(json.headers['cache-control']).toBe('no-store')
    expect(calls.at(-1)?.vm).toEqual({ status: 415 })
  })

  it('answers a POST without a content type and an empty body with 415', async () => {
    const { app } = await withTestRoutes()
    const res = await app.inject({ method: 'POST', url: '/test-form/' })
    expect(res.statusCode).toBe(415)
    const text = await app.inject({
      method: 'POST',
      url: '/test-form/',
      headers: { 'content-type': 'text/plain' },
      payload: 'a=1',
    })
    expect(text.statusCode).toBe(415)
  })

  it('accepts a form body of 16 384 bytes, with a charset, and answers 16 385 with 413', async () => {
    const { app, calls } = await withTestRoutes()
    const at = (n: number) => `a=${'x'.repeat(n - 2)}`
    const ok = await app.inject({
      method: 'POST',
      url: '/test-form/',
      headers: { 'content-type': `${FORM}; charset=utf-8` },
      payload: at(16_384),
    })
    expect(ok.statusCode).toBe(200)
    const big = await app.inject({
      method: 'POST',
      url: '/test-form/',
      headers: { 'content-type': FORM },
      payload: at(16_385),
    })
    expect(big.statusCode).toBe(413)
    expect(calls.at(-1)?.vm).toEqual({ status: 413 })
  })

  it('parses a field sent twice as a list', async () => {
    const { app } = await withTestRoutes()
    const res = await app.inject({
      method: 'POST',
      url: '/test-form/',
      headers: { 'content-type': FORM },
      payload: 'days=sat&days=wed&name=a',
    })
    expect(res.json()).toEqual({ got: { days: ['sat', 'wed'], name: 'a' } })
  })

  it('answers a thrown fault with 500 and no stack, SQL or path in the body', async () => {
    const { app, calls, logs } = await withTestRoutes()
    const res = await app.inject({ url: '/test-fault/' })
    expect(res.statusCode).toBe(500)
    expect(calls.at(-1)).toEqual({ name: 'error', vm: { status: 500 }, lang: 'fa' })
    expect(res.body).not.toMatch(/secret|SELECT|clinic\.db|at .*\.ts/)
    expect(res.headers['cache-control']).toBe('no-store')
    expect(logs.join('')).toMatch(/"level":50.*secret detail/)
  })
})

describe('http: logging (R37a)', () => {
  it('R37a: logs method, route, status and duration, and no path, query, address or body value', async () => {
    const { app, logs } = await withTestRoutes()
    const payload = new URLSearchParams(Object.entries(BODIES.booking)).toString()
    const res = await app.inject({
      method: 'POST',
      url: '/test-form/?ref=12345678&tel=09120000011',
      headers: { 'content-type': FORM },
      payload,
      remoteAddress: '203.0.113.77',
    })
    expect(res.statusCode).toBe(200)
    await app.inject({
      url: '/en/booking/done/AAAAAAAAAAAAAAAAAAAAAA/',
      remoteAddress: '203.0.113.77',
    })
    const lines = logs.map((l): unknown => JSON.parse(l))
    const requests = lines.filter(
      (l) => typeof l === 'object' && l !== null && 'msg' in l && l.msg === 'request',
    )
    expect(requests).toHaveLength(2)
    expect(requests[0]).toMatchObject({ method: 'POST', route: '/test-form/', status: 200 })
    const first: unknown = requests[0]
    expect(first && typeof first === 'object' && 'ms' in first ? typeof first.ms : null).toBe(
      'number',
    )
    expect(first && typeof first === 'object' && 'reqId' in first ? typeof first.reqId : null).toBe(
      'string',
    )
    // An unknown view key: the route pattern is logged, never the key.
    expect(requests[1]).toMatchObject({
      method: 'GET',
      route: '/en/booking/done/:viewKey/',
      status: 404,
    })
    const all = logs.join('\n')
    for (const secret of [
      '203.0.113.77',
      '?ref',
      '12345678',
      'AAAAAAAAAAAAAAAAAAAAAA',
      NAMES.fa,
      '0912',
      '09120000011',
      BODIES.booking.form_token,
      BODIES.booking.slot,
      'strabismus',
    ]) {
      expect(all, secret).not.toContain(secret)
    }
  })
})

describe('http: /healthz', () => {
  it('answers ok while the database is readable and 503 when it is not, without an info line', async () => {
    const { app, logs } = await testApp()
    const ok = await app.inject({ url: '/healthz' })
    expect(ok.statusCode).toBe(200)
    expect(ok.body).toBe('ok')
    expect(ok.headers['content-type']).toBe('text/plain; charset=utf-8')
    expect(ok.headers['cache-control']).toBe('no-store')
    expectCommonHeaders(ok.headers)
    const broken: D1Database = {
      prepare: () => {
        throw new Error('D1_ERROR: unavailable')
      },
      batch: () => Promise.reject(new Error('D1_ERROR: unavailable')),
    }
    const down = await (await testApp({ env: { DB: broken } })).app.inject({ url: '/healthz' })
    expect(down.statusCode).toBe(503)
    expect(down.body).toBe('unavailable')
    expect(logs.filter((l) => l.includes('"route":"/healthz"'))).toEqual([])
  })
})

describe('http: production (plan section 1; standards 13f)', () => {
  it('another host or http answers 301 to https://drferdousi.com with the path and no query', async () => {
    const t = await testApp({ production: true })
    expect((await t.app.inject({ url: '/' })).statusCode).toBe(200)
    for (const origin of [
      'https://www.drferdousi.com',
      'http://drferdousi.com',
      'https://clinic.example.workers.dev',
    ]) {
      const res = await t.app.inject({ url: '/en/about/?x=1', origin })
      expect(res.statusCode, origin).toBe(301)
      expect(res.headers.location).toBe('https://drferdousi.com/en/about/')
      expectCommonHeaders(res.headers)
    }
  })

  it('HSTS on every response in production, and not outside it', async () => {
    const prod = await testApp({ production: true })
    for (const url of ['/', '/booking/', '/no-such-page/']) {
      const res = await prod.app.inject({ url })
      expect(res.headers['strict-transport-security'], url).toBe(
        'max-age=31536000; includeSubDomains',
      )
    }
    const dev = await testApp()
    expect(
      (await dev.app.inject({ url: '/' })).headers['strict-transport-security'],
    ).toBeUndefined()
  })

  it('FAKE_NOW and DEV_CLIENT_HEADER are refused in production: 500, and the log names the variable', async () => {
    for (const env of [
      { FAKE_NOW: '2026-12-14T10:00:00+03:30' },
      { DEV_CLIENT_HEADER: 'x-forwarded-for' },
    ]) {
      const t = await testApp({ production: true, env })
      const res = await t.app.inject({ url: '/booking/' })
      expect(res.statusCode).toBe(500)
      expect(t.logs.join('')).toContain(`${Object.keys(env)[0] ?? ''}: refused in production`)
    }
  })

  it('without CLIENT_HASH_KEY in production a form POST is a fault, and the pages still answer', async () => {
    const t = await testApp({ production: true, env: { CLIENT_HASH_KEY: '' } })
    expect((await t.app.inject({ url: '/' })).statusCode).toBe(200)
    expect((await t.app.inject({ url: '/booking/' })).statusCode).toBe(200)
    const res = await t.app.inject({
      method: 'POST',
      url: '/booking/',
      headers: { 'content-type': FORM },
      payload: 'name=x',
    })
    expect(res.statusCode).toBe(500)
    expect(t.logs.join('')).toContain('CLIENT_HASH_KEY: required in production')
  })

  it('rule 3: HEAD on a dynamic page has the headers of GET and no body', async () => {
    const { app } = await testApp()
    const head = await app.inject({ method: 'HEAD', url: '/booking/' })
    expect(head.statusCode).toBe(200)
    expect(head.headers['content-type']).toBe('text/html; charset=utf-8')
    expect(head.body).toBe('')
  })
})

describe('http: the isolate (Workers rules)', () => {
  it('createWorker draws no random value and does no I/O when the module loads (workerd refuses both)', () => {
    const random = vi.spyOn(crypto, 'getRandomValues').mockImplementation(() => {
      throw new Error('random value at module scope')
    })
    const fetched = vi.spyOn(globalThis, 'fetch')
    try {
      expect(() =>
        createWorker({
          renderer: stubRenderer([]),
          config: testConfig('sample'),
          manifest,
          sink: () => undefined,
        }),
      ).not.toThrow()
      expect(random).not.toHaveBeenCalled()
      expect(fetched).not.toHaveBeenCalled()
    } finally {
      random.mockRestore()
      fetched.mockRestore()
    }
  })
})
