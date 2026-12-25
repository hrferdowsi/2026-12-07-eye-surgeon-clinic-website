import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { brotliDecompressSync, gunzipSync } from 'node:zlib'
import { BODIES, NAMES } from '@clinic/shared/fixtures'
import { describe, expect, it } from 'vitest'
import { closeDatabase } from '../src/db/index.js'
import { readManifest } from '../src/http/manifest.js'
import { logText } from './helpers/logs.js'
import { testApp } from './helpers/app.js'
import { FIXTURE_OUT } from './helpers/fixture-out.js'

const manifest = readManifest(FIXTURE_OUT)
const style = manifest.styleHashes[0] ?? ''
const script = manifest.scriptHashes[0] ?? ''
const POLICY =
  `default-src 'none'; style-src 'sha256-${style}'; script-src 'self' 'sha256-${script}'; ` +
  "img-src 'self'; font-src 'self'; connect-src 'self'; form-action 'self'; base-uri 'none'; " +
  "frame-ancestors 'none'; worker-src 'self'"
const HOME = readFileSync(join(FIXTURE_OUT, 'public', 'index.html'), 'utf8')
const FORM = 'application/x-www-form-urlencoded'

function expectCommonHeaders(headers: Record<string, unknown>): void {
  expect(headers['content-security-policy']).toBe(POLICY)
  expect(headers['referrer-policy']).toBe('same-origin')
  expect(headers['x-content-type-options']).toBe('nosniff')
}

/** A form route and a faulty route, standing in for the routes of later tasks. */
const withTestRoutes = testApp.bind(null, (app) => {
  app.post('/test-form/', (request) => Promise.resolve({ got: request.body }))
  app.get('/test-fault/', () => {
    throw new Error('secret detail /var/data/clinic.db SELECT name FROM booking')
  })
  app.get('/test-page/', (_request, reply) =>
    reply.type('text/html; charset=utf-8').send(`<!doctype html><p>${'x'.repeat(4000)}</p>`),
  )
})

describe('http: built files (rules 8 to 10)', () => {
  it('criterion 4: GET and HEAD answer 200 with the policy from the manifest, no-cache and an ETag', async () => {
    const { app } = await testApp()
    const get = await app.inject({ method: 'GET', url: '/' })
    expect(get.statusCode).toBe(200)
    expectCommonHeaders(get.headers)
    expect(get.headers['content-type']).toBe('text/html; charset=utf-8')
    expect(get.headers['cache-control']).toBe('no-cache')
    expect(get.headers.etag).toBeTruthy()
    expect(get.body).toBe(HOME)

    const head = await app.inject({ method: 'HEAD', url: '/' })
    expect(head.statusCode).toBe(200)
    expectCommonHeaders(head.headers)
    expect(head.headers['cache-control']).toBe('no-cache')
    expect(head.headers.etag).toBe(get.headers.etag)
    expect(head.body).toBe('')

    const again = await app.inject({
      method: 'GET',
      url: '/',
      headers: { 'if-none-match': String(get.headers.etag) },
    })
    expect(again.statusCode).toBe(304)
  })

  it('serves the .br or .gz copy as Accept-Encoding asks', async () => {
    const { app } = await testApp()
    const br = await app.inject({ url: '/about/', headers: { 'accept-encoding': 'br, gzip' } })
    expect(br.headers['content-encoding']).toBe('br')
    expect(br.headers.vary).toMatch(/accept-encoding/i)
    expect(brotliDecompressSync(br.rawPayload).toString()).toContain('about fa')
    const gz = await app.inject({ url: '/about/', headers: { 'accept-encoding': 'gzip' } })
    expect(gz.headers['content-encoding']).toBe('gzip')
    expect(gunzipSync(gz.rawPayload).toString()).toContain('about fa')
    const plain = await app.inject({ url: '/about/', headers: { 'accept-encoding': 'identity' } })
    expect(plain.headers['content-encoding']).toBeUndefined()
  })

  it('marks fingerprinted assets immutable for a year', async () => {
    const { app } = await testApp()
    const res = await app.inject({ url: '/assets/site.0123abcd.js' })
    expect(res.statusCode).toBe(200)
    expect(res.headers['cache-control']).toBe('public, max-age=31536000, immutable')
    expectCommonHeaders(res.headers)
  })

  it('compresses dynamic HTML per request and marks it no-store', async () => {
    const { app } = await withTestRoutes()
    const res = await app.inject({ url: '/test-page/', headers: { 'accept-encoding': 'br' } })
    expect(res.headers['content-encoding']).toBe('br')
    expect(res.headers['cache-control']).toBe('no-store')
    expect(brotliDecompressSync(res.rawPayload).toString()).toContain('xxxx')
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
    const all = logText(logs)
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
    const { app, db, logs } = await testApp()
    const ok = await app.inject({ url: '/healthz' })
    expect(ok.statusCode).toBe(200)
    expect(ok.body).toBe('ok')
    expect(ok.headers['content-type']).toBe('text/plain; charset=utf-8')
    expect(ok.headers['cache-control']).toBe('no-store')
    expectCommonHeaders(ok.headers)
    closeDatabase(db)
    const down = await app.inject({ url: '/healthz' })
    expect(down.statusCode).toBe(503)
    expect(down.body).toBe('unavailable')
    expect(logs.filter((l) => l.includes('"route":"/healthz"'))).toEqual([])
  })
})

describe('http: form fields named like Object members (cr-7-sit1-functional-2)', () => {
  // The answers the Worker must give too (backend/worker/test/form-fields.test.ts).
  it('rule 5: constructor, __proto__, toString and valueOf are ignored as unknown fields', async () => {
    const { app } = await testApp()
    const paths: [string, number][] = [
      ['/booking/', 422],
      ['/request/', 422],
      ['/en/check/', 422],
      ['/staff/sign-in/', 401],
    ]
    for (const [url, status] of paths) {
      for (const payload of [
        'constructor=a',
        '__proto__=a',
        'toString=a&toString=b',
        'valueOf=1',
      ]) {
        const res = await app.inject({
          method: 'POST',
          url,
          headers: {
            'content-type': 'application/x-www-form-urlencoded',
            host: 'clinic.test',
            origin: 'https://clinic.test',
          },
          payload,
        })
        expect(res.statusCode, `${url} ${payload}`).toBe(status)
      }
    }
  })
})
